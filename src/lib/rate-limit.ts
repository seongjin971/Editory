import "server-only";

import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";

type RateLimitPolicy = {
  dimension: "account" | "global" | "ip";
  limit: number;
  windowMs: number;
};

type RateLimitResult = {
  limited: boolean;
  remaining: number;
  resetAt: number;
};

type AuthRateLimitKind = "login" | "signup";

const AUTH_WINDOW_MS = 10 * 60 * 1000;
const authPolicies: Record<AuthRateLimitKind, RateLimitPolicy[]> = {
  login: [
    { dimension: "global", limit: 500, windowMs: AUTH_WINDOW_MS },
    { dimension: "ip", limit: 60, windowMs: AUTH_WINDOW_MS },
    { dimension: "account", limit: 10, windowMs: AUTH_WINDOW_MS },
  ],
  signup: [
    { dimension: "global", limit: 100, windowMs: AUTH_WINDOW_MS },
    { dimension: "ip", limit: 20, windowMs: AUTH_WINDOW_MS },
    { dimension: "account", limit: 5, windowMs: AUTH_WINDOW_MS },
  ],
};

/**
 * Persists rate-limit buckets in the application database so restarts cannot
 * reset authentication protection. Account and global limits are always
 * enforced. IP limits are added only when a trusted reverse proxy is enabled.
 */
export async function checkAuthRateLimit(
  kind: AuthRateLimitKind,
  email: string,
): Promise<RateLimitResult> {
  const normalizedEmail = email.trim().toLowerCase();
  const clientIp = await getTrustedClientIp();
  const applicablePolicies = authPolicies[kind].filter(
    (policy) => policy.dimension !== "ip" || Boolean(clientIp),
  );
  const now = new Date();
  const buckets = await Promise.all(
    applicablePolicies.map(async (policy) => ({
      key: await hashBucketKey(
        `${kind}:${policy.dimension}:${getDimensionValue(
          policy.dimension,
          normalizedEmail,
          clientIp,
        )}`,
      ),
      policy,
    })),
  );

  const results = await prisma.$transaction(async (tx) => {
    await tx.authRateLimitBucket.deleteMany({
      where: { resetAt: { lte: now } },
    });

    const checked: RateLimitResult[] = [];

    // Evaluate broad limits first. Once one is exceeded, do not create more
    // attacker-controlled account buckets. This bounds database growth during
    // a distributed flood while still counting every attempt globally.
    for (const { key, policy } of buckets) {
      const resetAt = new Date(now.getTime() + policy.windowMs);
      const bucket = await tx.authRateLimitBucket.upsert({
        where: { key },
        create: { count: 1, key, resetAt },
        update: { count: { increment: 1 } },
      });
      const result = {
        limited: bucket.count > policy.limit,
        remaining: Math.max(0, policy.limit - bucket.count),
        resetAt: bucket.resetAt.getTime(),
      };
      checked.push(result);

      if (result.limited) {
        break;
      }
    }

    return checked;
  });

  const limited = results.filter((result) => result.limited);
  const strictest = (limited.length > 0 ? limited : results).reduce(
    (current, result) =>
      result.remaining < current.remaining ? result : current,
  );

  return {
    limited: limited.length > 0,
    remaining: strictest.remaining,
    resetAt: strictest.resetAt,
  };
}

function getDimensionValue(
  dimension: RateLimitPolicy["dimension"],
  email: string,
  clientIp: string | null,
) {
  if (dimension === "account") {
    return email;
  }

  if (dimension === "ip") {
    return clientIp ?? "unavailable";
  }

  return "all";
}

async function getTrustedClientIp() {
  if (process.env.AUTH_TRUST_PROXY?.trim().toLowerCase() !== "true") {
    return null;
  }

  const headerStore = await headers();
  const forwardedFor = headerStore.get("x-forwarded-for");

  if (!forwardedFor) {
    return null;
  }

  // A trusted proxy appends the address it observed. Reading the final value
  // prevents a client-supplied left-most entry from bypassing throttling.
  const clientIp = forwardedFor
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .at(-1);

  return clientIp?.slice(0, 64) ?? null;
}

async function hashBucketKey(value: string) {
  const key = await getRateLimitHashKey();
  const digest = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(value),
  );

  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

async function getRateLimitHashKey() {
  const dedicatedSecret = process.env.AUTH_RATE_LIMIT_SECRET?.trim();
  const secret = dedicatedSecret || process.env.SESSION_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error(
      "AUTH_RATE_LIMIT_SECRET or SESSION_SECRET must be at least 32 characters.",
    );
  }

  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { hash: "SHA-256", name: "HMAC" },
    false,
    ["sign"],
  );
}
