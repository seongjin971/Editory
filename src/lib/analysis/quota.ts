import "server-only";

import type { StoryAnalyzerScope } from "@/lib/analysis";
import { shouldUseOpenAI } from "@/lib/analysis";
import { prisma } from "@/lib/prisma";

export const ANALYSIS_DAILY_QUOTA_EXCEEDED_MESSAGE =
  "오늘 사용할 수 있는 AI 분석 횟수를 모두 사용했습니다. 내일 다시 시도해 주세요.";

const DEFAULT_DAILY_LIMIT_PER_USER = 10;
const DEFAULT_DAILY_LIMIT_GLOBAL = 40;
const COUNTED_ANALYSIS_STATUSES = ["running", "completed", "failed"];
const COUNTED_ANALYSIS_PROVIDER = "openai";

export class AnalysisDailyQuotaExceededError extends Error {
  constructor() {
    super(ANALYSIS_DAILY_QUOTA_EXCEEDED_MESSAGE);
    this.name = "AnalysisDailyQuotaExceededError";
  }
}

export function isAnalysisDailyQuotaExceededError(
  error: unknown,
): error is AnalysisDailyQuotaExceededError {
  return error instanceof AnalysisDailyQuotaExceededError;
}

export async function reserveAnalysisQuota(input: {
  manuscriptId?: string | null;
  ownerId: string | null;
  projectId: string;
  scope: StoryAnalyzerScope;
}) {
  if (!shouldUseOpenAI(input.scope)) {
    return null;
  }

  const limits = getAnalysisDailyLimits();

  if (limits.perUser === 0 && limits.global === 0) {
    return null;
  }

  return prisma.$transaction(async (tx) => {
    const createdAt = { gte: getLocalDayStart() };
    const provider = COUNTED_ANALYSIS_PROVIDER;
    const status = { in: COUNTED_ANALYSIS_STATUSES };
    const [userCount, globalCount] = await Promise.all([
      limits.perUser > 0 && input.ownerId
        ? tx.analysisRun.count({
            where: {
              createdAt,
              provider,
              status,
              project: { ownerId: input.ownerId },
            },
          })
        : Promise.resolve(0),
      limits.global > 0
        ? tx.analysisRun.count({ where: { createdAt, provider, status } })
        : Promise.resolve(0),
    ]);

    if (
      (limits.perUser > 0 && userCount >= limits.perUser) ||
      (limits.global > 0 && globalCount >= limits.global)
    ) {
      throw new AnalysisDailyQuotaExceededError();
    }

    const reservation = await tx.analysisRun.create({
      data: {
        manuscriptId: input.manuscriptId ?? null,
        projectId: input.projectId,
        provider,
        rawJson: "{}",
        scope: input.scope,
        status: "running",
        summary: "",
      },
      select: { id: true },
    });

    return reservation.id;
  });
}

export function getLocalDayStart(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function getAnalysisDailyLimits() {
  return {
    perUser: readNonNegativeIntegerEnv(
      "ANALYSIS_DAILY_LIMIT_PER_USER",
      DEFAULT_DAILY_LIMIT_PER_USER,
    ),
    global: readNonNegativeIntegerEnv(
      "ANALYSIS_DAILY_LIMIT_GLOBAL",
      DEFAULT_DAILY_LIMIT_GLOBAL,
    ),
  };
}

function readNonNegativeIntegerEnv(name: string, defaultValue: number) {
  const raw = process.env[name]?.trim();

  if (!raw) {
    return defaultValue;
  }

  const parsed = Number.parseInt(raw, 10);

  if (!Number.isFinite(parsed) || parsed < 0) {
    return defaultValue;
  }

  return parsed;
}
