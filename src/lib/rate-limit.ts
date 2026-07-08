import "server-only";

import { headers } from "next/headers";

type RateLimitPolicy = {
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
const authPolicies: Record<AuthRateLimitKind, RateLimitPolicy> = {
  login: { limit: 10, windowMs: AUTH_WINDOW_MS },
  signup: { limit: 5, windowMs: AUTH_WINDOW_MS },
};
const attemptsByKey = new Map<string, number[]>();

export async function checkAuthRateLimit(
  kind: AuthRateLimitKind,
  email: string,
) {
  const headerStore = await headers();
  const clientIp = getFirstForwardedIp(headerStore.get("x-forwarded-for"));
  const normalizedEmail = email.trim().toLowerCase();
  const key = makeAuthRateLimitKey(kind, clientIp, normalizedEmail);

  return checkSlidingWindowLimit(key, authPolicies[kind]);
}

export function checkSlidingWindowLimit(
  key: string,
  policy: RateLimitPolicy,
  nowMs = Date.now(),
): RateLimitResult {
  const cutoff = nowMs - policy.windowMs;
  const recentAttempts = (attemptsByKey.get(key) ?? []).filter(
    (timestamp) => timestamp > cutoff,
  );

  if (recentAttempts.length >= policy.limit) {
    attemptsByKey.set(key, recentAttempts);

    return {
      limited: true,
      remaining: 0,
      resetAt: recentAttempts[0] + policy.windowMs,
    };
  }

  recentAttempts.push(nowMs);
  attemptsByKey.set(key, recentAttempts);

  return {
    limited: false,
    remaining: policy.limit - recentAttempts.length,
    resetAt: recentAttempts[0] + policy.windowMs,
  };
}

function getFirstForwardedIp(value: string | null) {
  return value?.split(",")[0]?.trim() ?? "";
}

function makeAuthRateLimitKey(
  kind: AuthRateLimitKind,
  clientIp: string,
  email: string,
) {
  return [kind, clientIp, email].filter(Boolean).join(":");
}
