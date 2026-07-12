import "dotenv/config";

import { PrismaClient } from "@prisma/client";
import {
  isOperationalFeatureKey,
  OPERATIONAL_FEATURE_KEYS,
  type OperationalFeatureKey,
} from "../src/lib/operational-feature-keys";

const prisma = new PrismaClient();

const [command = "status", featureInput, ...rest] = process.argv.slice(2);

async function main() {
  if (command === "status") {
    const stored = await prisma.operationalFeatureFlag.findMany({
      orderBy: { key: "asc" },
    });
    const byKey = new Map(stored.map((flag) => [flag.key, flag]));
    const states = OPERATIONAL_FEATURE_KEYS.map((key) => {
      const flag = byKey.get(key);

      return {
        enabled: flag?.enabled ?? true,
        key,
        reason: flag?.reason ?? "",
        updatedAt: flag?.updatedAt ?? null,
        updatedBy: flag?.updatedBy ?? null,
      };
    });

    for (const state of states) {
      console.log(
        JSON.stringify({
          enabled: state.enabled,
          feature: state.key,
          reason: state.reason || undefined,
          updatedAt: state.updatedAt?.toISOString(),
          updatedBy: state.updatedBy ?? undefined,
        }),
      );
    }

    return;
  }

  if (command !== "enable" && command !== "disable") {
    throw new Error(`지원하지 않는 명령입니다: ${command}\n${usage()}`);
  }

  if (!featureInput || !isOperationalFeatureKey(featureInput)) {
    throw new Error(`기능 키가 올바르지 않습니다: ${featureInput ?? "(없음)"}\n${usage()}`);
  }

  const reason = readOption(rest, "--reason");
  const actor =
    readOption(rest, "--actor") ?? process.env.OPERATOR_ID?.trim() ?? "operator";

  if (!reason) {
    throw new Error(`--reason은 필수입니다.\n${usage()}`);
  }

  await setFeatureState(featureInput, command === "enable", reason, actor);
  console.log(
    JSON.stringify({
      actor,
      enabled: command === "enable",
      feature: featureInput,
      ok: true,
    }),
  );
}

async function setFeatureState(
  key: OperationalFeatureKey,
  enabled: boolean,
  reason: string,
  actor: string,
) {
  await prisma.$transaction(async (transaction) => {
    await transaction.operationalFeatureFlag.upsert({
      where: { key },
      create: {
        enabled,
        key,
        reason: reason.slice(0, 500),
        updatedBy: actor.slice(0, 120),
      },
      update: {
        enabled,
        reason: reason.slice(0, 500),
        updatedBy: actor.slice(0, 120),
      },
    });
    await transaction.operationalEvent.create({
      data: {
        actorId: actor.slice(0, 120),
        deploymentVersion: releaseVersion(),
        eventType: enabled ? "feature_recall_released" : "feature_recalled",
        featureKey: key,
        outcome: "success",
      },
    });
  });
}

function readOption(values: string[], option: string) {
  const index = values.indexOf(option);

  if (index === -1) {
    return null;
  }

  return values[index + 1]?.trim() || null;
}

function releaseVersion() {
  return (
    process.env.RELEASE_SHA?.trim() ||
    process.env.DEPLOYMENT_VERSION?.trim() ||
    "unknown"
  ).slice(0, 120);
}

function usage() {
  return [
    "사용법:",
    "  npm run ops:features -- status",
    `  npm run ops:features -- disable <${OPERATIONAL_FEATURE_KEYS.join("|")}> --reason \"사유\" --actor \"운영자\"`,
    `  npm run ops:features -- enable <${OPERATIONAL_FEATURE_KEYS.join("|")}> --reason \"해제 사유\" --actor \"운영자\"`,
  ].join("\n");
}

main()
  .catch((error) => {
    console.error(
      error instanceof Error ? error.message : "기능 플래그 변경에 실패했습니다.",
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
