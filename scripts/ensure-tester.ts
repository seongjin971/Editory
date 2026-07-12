import "dotenv/config";

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { isAcceptablePassword } from "../src/lib/password-policy";

const prisma = new PrismaClient();

type TesterAccount = {
  email: string;
  password: string;
};

async function main() {
  const accounts = getTesterAccounts();
  const users: Array<{ email: string; id: string }> = [];

  for (const account of accounts) {
    const passwordHash = await bcrypt.hash(account.password, 12);
    const user = await prisma.user.upsert({
      where: { email: account.email },
      update: {
        passwordHash,
        sessionVersion: { increment: 1 },
        role: "tester",
      },
      create: {
        email: account.email,
        passwordHash,
        role: "tester",
      },
    });

    users.push(user);
  }

  await prisma.project.updateMany({
    where: { ownerId: null },
    data: { ownerId: users[0].id },
  });

  console.log(`Tester accounts are ready (${users.length}):`);
  users.forEach((user) => console.log(`- ${user.email}`));
}

function getTesterAccounts(): TesterAccount[] {
  const accountsJson = process.env.TESTER_ACCOUNTS_JSON?.trim();

  if (accountsJson) {
    let parsed: unknown;

    try {
      parsed = JSON.parse(accountsJson);
    } catch {
      throw new Error("TESTER_ACCOUNTS_JSON must be valid JSON.");
    }

    if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new Error("TESTER_ACCOUNTS_JSON must contain at least one account.");
    }

    const accounts = parsed.map((account, index) => {
      if (
        !account ||
        typeof account !== "object" ||
        !("email" in account) ||
        !("password" in account) ||
        typeof account.email !== "string" ||
        typeof account.password !== "string"
      ) {
        throw new Error(
          `TESTER_ACCOUNTS_JSON account ${index + 1} needs email and password strings.`,
        );
      }

      const email = account.email.trim().toLowerCase();
      const password = account.password;

      if (!email || !email.includes("@") || !isAcceptablePassword(password)) {
        throw new Error(
          `TESTER_ACCOUNTS_JSON account ${index + 1} has an invalid email or a password outside the 12-72 character / 72-byte limit.`,
        );
      }

      return { email, password };
    });
    const uniqueEmails = new Set(accounts.map((account) => account.email));

    if (uniqueEmails.size !== accounts.length) {
      throw new Error("TESTER_ACCOUNTS_JSON contains duplicate emails.");
    }

    return accounts;
  }

  const email = (process.env.TESTER_EMAIL ?? "test@test.com").toLowerCase();
  const password = process.env.TESTER_PASSWORD;

  if (!password) {
    throw new Error(
      "Set TESTER_ACCOUNTS_JSON or TESTER_PASSWORD before creating tester accounts.",
    );
  }

  if (!isAcceptablePassword(password)) {
    throw new Error(
      "TESTER_PASSWORD must be 12-72 characters and at most 72 UTF-8 bytes.",
    );
  }

  return [{ email, password }];
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
