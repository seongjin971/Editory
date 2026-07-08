import "dotenv/config";

import { PrismaClient } from "@prisma/client";

process.env.DATABASE_URL = "file:./dev.db?connection_limit=1";

const USER_COUNT = 10;
const DURATION_MS = 30_000;
const WRITE_PAUSE_MS = 25;
const RUN_ID = `concurrency-smoke-${Date.now()}`;
const EMAIL_DOMAIN = "concurrency-smoke.local";

type SmokeTarget = {
  email: string;
  manuscriptId: string;
  projectId: string;
  userId: string;
};

type WorkerResult = {
  failures: number;
  manuscriptId: string;
  successes: number;
};

async function main() {
  console.log(`Using DATABASE_URL=${process.env.DATABASE_URL}`);
  console.log(
    `Starting SQLite concurrency smoke: ${USER_COUNT} users, ${DURATION_MS / 1000}s`,
  );

  const setupClient = new PrismaClient();
  let targets: SmokeTarget[] = [];

  try {
    await applySqlitePragmas(setupClient);
    targets = await createTargets(setupClient);

    const deadline = Date.now() + DURATION_MS;
    const results = await Promise.all(
      targets.map((target, index) => runWorker(target, index + 1, deadline)),
    );
    const successes = results.reduce((sum, result) => sum + result.successes, 0);
    const failures = results.reduce((sum, result) => sum + result.failures, 0);

    console.log(`Successful updates: ${successes}`);
    console.log(`Failed updates: ${failures}`);

    if (failures > 0) {
      process.exitCode = 1;
    }
  } finally {
    await cleanup(setupClient);
    await setupClient.$disconnect();
  }
}

async function createTargets(prisma: PrismaClient) {
  const targets: SmokeTarget[] = [];

  for (let index = 1; index <= USER_COUNT; index += 1) {
    const padded = String(index).padStart(2, "0");
    const email = `${RUN_ID}-${padded}@${EMAIL_DOMAIN}`;
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: "not-for-login",
        role: "tester",
      },
    });
    const project = await prisma.project.create({
      data: {
        description: "Temporary project for SQLite concurrency smoke.",
        genre: "smoke",
        ownerId: user.id,
        targetAudience: "internal",
        title: `${RUN_ID} project ${padded}`,
      },
    });
    const manuscript = await prisma.manuscript.create({
      data: {
        body: "initial smoke body",
        chapterNumber: 1,
        memo: "",
        projectId: project.id,
        title: `${RUN_ID} manuscript ${padded}`,
      },
    });

    targets.push({
      email,
      manuscriptId: manuscript.id,
      projectId: project.id,
      userId: user.id,
    });
  }

  return targets;
}

async function runWorker(
  target: SmokeTarget,
  workerNumber: number,
  deadline: number,
): Promise<WorkerResult> {
  const prisma = new PrismaClient();
  let failures = 0;
  let successes = 0;
  let iteration = 0;

  try {
    await applySqlitePragmas(prisma);

    while (Date.now() < deadline) {
      iteration += 1;

      try {
        await prisma.manuscript.update({
          where: { id: target.manuscriptId },
          data: {
            body: `worker ${workerNumber} update ${iteration} at ${new Date().toISOString()}`,
            memo: `${RUN_ID}:${workerNumber}:${iteration}`,
          },
        });
        successes += 1;
      } catch (error) {
        failures += 1;
        console.error(
          `Worker ${workerNumber} update failed: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }

      await sleep(WRITE_PAUSE_MS);
    }
  } finally {
    await prisma.$disconnect();
  }

  return {
    failures,
    manuscriptId: target.manuscriptId,
    successes,
  };
}

async function applySqlitePragmas(prisma: PrismaClient) {
  await prisma.$queryRawUnsafe("PRAGMA journal_mode=WAL;");
  await prisma.$queryRawUnsafe("PRAGMA busy_timeout=5000;");
}

async function cleanup(prisma: PrismaClient) {
  await prisma.user.deleteMany({
    where: {
      email: {
        endsWith: `@${EMAIL_DOMAIN}`,
        startsWith: RUN_ID,
      },
    },
  });
  console.log("Temporary smoke data cleaned up.");
}

function sleep(ms: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

main().catch(async (error) => {
  console.error(error);
  process.exit(1);
});
