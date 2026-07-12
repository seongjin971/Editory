import "server-only";

import { prisma } from "@/lib/prisma";
import {
  OPERATIONAL_FEATURE_KEYS,
  type OperationalFeatureKey,
} from "@/lib/operational-feature-keys";

export {
  isOperationalFeatureKey,
  OPERATIONAL_FEATURE_KEYS,
  OPERATIONAL_FEATURES,
  type OperationalFeatureKey,
} from "@/lib/operational-feature-keys";

export async function isOperationalFeatureEnabled(
  key: OperationalFeatureKey,
): Promise<boolean> {
  try {
    const flag = await prisma.operationalFeatureFlag.findUnique({
      where: { key },
      select: { enabled: true },
    });

    return flag?.enabled ?? true;
  } catch {
    // Optional/data-impacting features fail closed if their control plane is unavailable.
    // Core manuscript read/write never calls this helper.
    return false;
  }
}

export async function getOperationalFeatureStates() {
  const stored = await prisma.operationalFeatureFlag.findMany({
    orderBy: { key: "asc" },
    select: {
      enabled: true,
      key: true,
      reason: true,
      updatedAt: true,
      updatedBy: true,
    },
  });
  const byKey = new Map(stored.map((flag) => [flag.key, flag]));

  return OPERATIONAL_FEATURE_KEYS.map((key) => {
    const flag = byKey.get(key);

    return {
      enabled: flag?.enabled ?? true,
      key,
      reason: flag?.reason ?? "",
      updatedAt: flag?.updatedAt ?? null,
      updatedBy: flag?.updatedBy ?? null,
    };
  });
}
