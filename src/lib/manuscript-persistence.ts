import "server-only";

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

const REQUEST_ID_MAX_LENGTH = 200;

export type ManuscriptSnapshotInput = {
  body: string;
  chapterNumber: number;
  contentHtml: string | null;
  contentJson: string | null;
  editorSettings: string | null;
  memo: string;
  title: string;
};

type OwnedProjectInput = {
  actorId: string;
  projectId: string;
  requestId: string;
};

type ExistingManuscriptInput = OwnedProjectInput & {
  expectedRevision: number;
  expectedUpdatedAt?: Date | string | null;
  manuscriptId: string;
};

export type CreateVersionedManuscriptInput = OwnedProjectInput &
  ManuscriptSnapshotInput & {
    manuscriptId?: string;
  };

export type SaveManuscriptOptimisticallyInput = ExistingManuscriptInput &
  ManuscriptSnapshotInput;

export type RestoreManuscriptVersionInput = ExistingManuscriptInput & {
  versionId: string;
};

export type ManuscriptMutationSuccess = {
  createdAt: string;
  deletedAt: string | null;
  manuscriptId: string;
  ok: true;
  projectId: string;
  requestId: string;
  revision: number;
  status: "applied" | "idempotent";
  versionId: string;
};

export type ManuscriptMutationFailure =
  | {
      currentDeletedAt: string | null;
      currentRevision: number;
      currentUpdatedAt: string;
      errorCode: "MANUSCRIPT_REVISION_CONFLICT";
      ok: false;
      status: "conflict";
    }
  | {
      currentRevision?: number;
      errorCode:
        | "MANUSCRIPT_ALREADY_DELETED"
        | "MANUSCRIPT_DELETED"
        | "MANUSCRIPT_NOT_DELETED"
        | "MANUSCRIPT_NOT_FOUND"
        | "MANUSCRIPT_VERSION_NOT_FOUND"
        | "PERSISTENCE_REQUEST_ID_REUSED"
        | "PROJECT_DELETED"
        | "PROJECT_NOT_FOUND";
      ok: false;
      status:
        | "already_deleted"
        | "deleted"
        | "not_deleted"
        | "not_found"
        | "request_reused";
    };

export type ManuscriptMutationResult =
  | ManuscriptMutationFailure
  | ManuscriptMutationSuccess;

export type ProjectDeletionResult =
  | {
      deletedAt: string | null;
      ok: true;
      projectId: string;
      status: "applied" | "idempotent";
    }
  | {
      errorCode:
        | "PERSISTENCE_REQUEST_ID_REUSED"
        | "PROJECT_ALREADY_DELETED"
        | "PROJECT_NOT_DELETED"
        | "PROJECT_NOT_FOUND";
      ok: false;
      status: "already_deleted" | "not_deleted" | "not_found" | "request_reused";
    };

type ManuscriptRecord = ManuscriptSnapshotInput & {
  deletedAt: Date | null;
  id: string;
  projectId: string;
  revision: number;
  updatedAt: Date;
};

type ManuscriptVersionRecord = ManuscriptSnapshotInput & {
  actorId: string | null;
  createdAt: Date;
  deletedAt: Date | null;
  id: string;
  manuscriptId: string;
  projectId: string;
  requestId: string;
  restoredFromVersionId: string | null;
  revision: number;
  source: string;
};

type EventContext = {
  actorId?: string | null;
  durationMs?: number | null;
  errorCode?: string | null;
  eventType: string;
  featureKey?: string | null;
  manuscriptId?: string | null;
  outcome: string;
  projectId?: string | null;
  requestId?: string | null;
  versionId?: string | null;
};

type VersionSource =
  | "create"
  | "delete"
  | "legacy_baseline"
  | "legacy_catchup"
  | "save"
  | "undelete"
  | "version_restore";

/**
 * Creates a manuscript and its revision-1 snapshot in one transaction.
 * Reusing the same requestId with the same payload returns the original version.
 */
export async function createManuscriptVersioned(
  input: CreateVersionedManuscriptInput,
): Promise<ManuscriptMutationResult> {
  validateMutationInput(input);
  const startedAt = Date.now();

  try {
    return await prisma.$transaction(async (tx) => {
      const project = await tx.project.findFirst({
        where: {
          id: input.projectId,
          ownerId: input.actorId,
        },
        select: { deletedAt: true, id: true },
      });

      if (!project) {
        await recordEvent(tx, {
          actorId: input.actorId,
          durationMs: elapsed(startedAt),
          errorCode: "PROJECT_NOT_FOUND",
          eventType: "manuscript.create",
          outcome: "rejected",
          projectId: input.projectId,
          requestId: input.requestId,
        });
        return simpleFailure("not_found", "PROJECT_NOT_FOUND");
      }

      if (project.deletedAt) {
        await recordEvent(tx, {
          actorId: input.actorId,
          durationMs: elapsed(startedAt),
          errorCode: "PROJECT_DELETED",
          eventType: "manuscript.create",
          outcome: "rejected",
          projectId: input.projectId,
          requestId: input.requestId,
        });
        return simpleFailure("deleted", "PROJECT_DELETED");
      }

      const replay = await tx.manuscriptVersion.findUnique({
        where: { requestId: input.requestId },
      });

      if (replay) {
        return matchesVersionRequest(replay, input, "create")
          ? versionSuccess(replay, "idempotent")
          : requestReusedFailure();
      }

      const manuscript = await tx.manuscript.create({
        data: {
          ...(input.manuscriptId ? { id: input.manuscriptId } : {}),
          projectId: input.projectId,
          revision: 1,
          ...snapshotData(input),
        },
      });
      const version = await createVersion(tx, manuscript, {
        actorId: input.actorId,
        requestId: input.requestId,
        source: "create",
      });

      await recordEvent(tx, {
        actorId: input.actorId,
        durationMs: elapsed(startedAt),
        eventType: "manuscript.create",
        manuscriptId: manuscript.id,
        outcome: "succeeded",
        projectId: input.projectId,
        requestId: input.requestId,
        versionId: version.id,
      });

      return versionSuccess(version, "applied");
    });
  } catch (error) {
    const replay = await findAuthorizedReplay(input, "create", input);

    if (replay) {
      return versionSuccess(replay, "idempotent");
    }

    await recordFailureBestEffort({
      actorId: input.actorId,
      durationMs: elapsed(startedAt),
      errorCode: persistenceErrorCode(error),
      eventType: "manuscript.create",
      manuscriptId: input.manuscriptId,
      outcome: "failed",
      projectId: input.projectId,
      requestId: input.requestId,
    });
    throw error;
  }
}

/**
 * Updates an active manuscript only when expectedRevision (and, when supplied,
 * expectedUpdatedAt) still match. The update and immutable snapshot are atomic.
 */
export async function saveManuscriptOptimistically(
  input: SaveManuscriptOptimisticallyInput,
): Promise<ManuscriptMutationResult> {
  validateExistingMutationInput(input);
  const startedAt = Date.now();

  try {
    return await prisma.$transaction(async (tx) => {
      const current = await findOwnedManuscript(tx, input);
      const availability = await checkActiveManuscript(
        tx,
        current,
        input,
        "manuscript.save",
        startedAt,
      );

      if (availability) {
        return availability;
      }

      const replay = await tx.manuscriptVersion.findUnique({
        where: { requestId: input.requestId },
      });

      if (replay) {
        return matchesVersionRequest(replay, input, "save")
          ? versionSuccess(replay, "idempotent")
          : requestReusedFailure();
      }

      if (!matchesExpectedState(current!, input)) {
        return recordConflict(tx, current!, input, "manuscript.save", startedAt);
      }

      const normalized = await normalizeLegacyRevision(tx, current!);

      if (!normalized) {
        const latest = await findOwnedManuscript(tx, input);
        return latest
          ? recordConflict(tx, latest, input, "manuscript.save", startedAt)
          : simpleFailure("not_found", "MANUSCRIPT_NOT_FOUND");
      }

      const updated = await updateManuscriptSnapshot(tx, normalized, input);

      if (!updated) {
        const latest = await findOwnedManuscript(tx, input);
        return latest
          ? recordConflict(tx, latest, input, "manuscript.save", startedAt)
          : simpleFailure("not_found", "MANUSCRIPT_NOT_FOUND");
      }

      const version = await createVersion(tx, updated, {
        actorId: input.actorId,
        requestId: input.requestId,
        source: "save",
      });

      await recordEvent(tx, {
        actorId: input.actorId,
        durationMs: elapsed(startedAt),
        eventType: "manuscript.save",
        manuscriptId: input.manuscriptId,
        outcome: "succeeded",
        projectId: input.projectId,
        requestId: input.requestId,
        versionId: version.id,
      });

      return versionSuccess(version, "applied");
    });
  } catch (error) {
    const replay = await findAuthorizedReplay(input, "save", input);

    if (replay) {
      return versionSuccess(replay, "idempotent");
    }

    await recordFailureBestEffort({
      actorId: input.actorId,
      durationMs: elapsed(startedAt),
      errorCode: persistenceErrorCode(error),
      eventType: "manuscript.save",
      manuscriptId: input.manuscriptId,
      outcome: "failed",
      projectId: input.projectId,
      requestId: input.requestId,
    });
    throw error;
  }
}

export async function softDeleteManuscript(
  input: ExistingManuscriptInput,
): Promise<ManuscriptMutationResult> {
  return setManuscriptDeletionState(input, true);
}

export async function restoreDeletedManuscript(
  input: ExistingManuscriptInput,
): Promise<ManuscriptMutationResult> {
  return setManuscriptDeletionState(input, false);
}

/** Restoring an old version creates a new head revision; history is never rewound. */
export async function restoreManuscriptVersion(
  input: RestoreManuscriptVersionInput,
): Promise<ManuscriptMutationResult> {
  validateExistingMutationInput(input);
  assertNonEmpty("versionId", input.versionId);
  const startedAt = Date.now();

  try {
    return await prisma.$transaction(async (tx) => {
      const current = await findOwnedManuscript(tx, input);
      const availability = await checkActiveManuscript(
        tx,
        current,
        input,
        "manuscript.version_restore",
        startedAt,
      );

      if (availability) {
        return availability;
      }

      const replay = await tx.manuscriptVersion.findUnique({
        where: { requestId: input.requestId },
      });

      if (replay) {
        return replay.source === "version_restore" &&
          replay.manuscriptId === input.manuscriptId &&
          replay.projectId === input.projectId &&
          replay.restoredFromVersionId === input.versionId
          ? versionSuccess(replay, "idempotent")
          : requestReusedFailure();
      }

      const target = await tx.manuscriptVersion.findFirst({
        where: {
          id: input.versionId,
          manuscriptId: input.manuscriptId,
          projectId: input.projectId,
        },
      });

      if (!target) {
        await recordEvent(tx, {
          actorId: input.actorId,
          durationMs: elapsed(startedAt),
          errorCode: "MANUSCRIPT_VERSION_NOT_FOUND",
          eventType: "manuscript.version_restore",
          manuscriptId: input.manuscriptId,
          outcome: "rejected",
          projectId: input.projectId,
          requestId: input.requestId,
          versionId: input.versionId,
        });
        return simpleFailure("not_found", "MANUSCRIPT_VERSION_NOT_FOUND");
      }

      if (!matchesExpectedState(current!, input)) {
        return recordConflict(
          tx,
          current!,
          input,
          "manuscript.version_restore",
          startedAt,
        );
      }

      const normalized = await normalizeLegacyRevision(tx, current!);

      if (!normalized) {
        const latest = await findOwnedManuscript(tx, input);
        return latest
          ? recordConflict(
              tx,
              latest,
              input,
              "manuscript.version_restore",
              startedAt,
            )
          : simpleFailure("not_found", "MANUSCRIPT_NOT_FOUND");
      }

      const updatedCount = await tx.manuscript.updateMany({
        where: {
          deletedAt: null,
          id: normalized.id,
          projectId: normalized.projectId,
          revision: normalized.revision,
          updatedAt: normalized.updatedAt,
        },
        data: {
          ...snapshotData(target),
          revision: { increment: 1 },
        },
      });

      if (updatedCount.count !== 1) {
        const latest = await findOwnedManuscript(tx, input);
        return latest
          ? recordConflict(
              tx,
              latest,
              input,
              "manuscript.version_restore",
              startedAt,
            )
          : simpleFailure("not_found", "MANUSCRIPT_NOT_FOUND");
      }

      const updated = await tx.manuscript.findUniqueOrThrow({
        where: { id: normalized.id },
      });
      const version = await createVersion(tx, updated, {
        actorId: input.actorId,
        requestId: input.requestId,
        restoredFromVersionId: target.id,
        source: "version_restore",
      });

      await recordEvent(tx, {
        actorId: input.actorId,
        durationMs: elapsed(startedAt),
        eventType: "manuscript.version_restore",
        manuscriptId: input.manuscriptId,
        outcome: "succeeded",
        projectId: input.projectId,
        requestId: input.requestId,
        versionId: version.id,
      });

      return versionSuccess(version, "applied");
    });
  } catch (error) {
    const replay = await findVersionRestoreReplay(input);

    if (replay) {
      return versionSuccess(replay, "idempotent");
    }

    await recordFailureBestEffort({
      actorId: input.actorId,
      durationMs: elapsed(startedAt),
      errorCode: persistenceErrorCode(error),
      eventType: "manuscript.version_restore",
      manuscriptId: input.manuscriptId,
      outcome: "failed",
      projectId: input.projectId,
      requestId: input.requestId,
      versionId: input.versionId,
    });
    throw error;
  }
}

export async function listManuscriptVersions(input: {
  actorId: string;
  manuscriptId: string;
  projectId: string;
  take?: number;
}) {
  assertNonEmpty("actorId", input.actorId);
  assertNonEmpty("projectId", input.projectId);
  assertNonEmpty("manuscriptId", input.manuscriptId);
  const manuscript = await prisma.manuscript.findFirst({
    where: {
      id: input.manuscriptId,
      projectId: input.projectId,
      project: { ownerId: input.actorId },
    },
    select: { id: true },
  });

  if (!manuscript) {
    return [];
  }

  return prisma.manuscriptVersion.findMany({
    where: {
      manuscriptId: input.manuscriptId,
      projectId: input.projectId,
    },
    orderBy: { revision: "desc" },
    take: clampTake(input.take),
  });
}

export async function getManuscriptVersion(input: {
  actorId: string;
  manuscriptId: string;
  projectId: string;
  versionId: string;
}) {
  assertNonEmpty("actorId", input.actorId);
  assertNonEmpty("projectId", input.projectId);
  assertNonEmpty("manuscriptId", input.manuscriptId);
  assertNonEmpty("versionId", input.versionId);

  return prisma.manuscriptVersion.findFirst({
    where: {
      id: input.versionId,
      manuscriptId: input.manuscriptId,
      projectId: input.projectId,
      project: { ownerId: input.actorId },
    },
  });
}

export async function softDeleteProject(
  input: OwnedProjectInput,
): Promise<ProjectDeletionResult> {
  return setProjectDeletionState(input, true);
}

export async function restoreDeletedProject(
  input: OwnedProjectInput,
): Promise<ProjectDeletionResult> {
  return setProjectDeletionState(input, false);
}

export async function getOperationalFeatureFlag(key: string) {
  assertNonEmpty("key", key);
  const flag = await prisma.operationalFeatureFlag.findUnique({ where: { key } });

  return flag ?? {
    createdAt: null,
    enabled: true,
    key,
    reason: "",
    updatedAt: null,
    updatedBy: null,
  };
}

/** Caller must enforce administrator authorization before invoking this helper. */
export async function setOperationalFeatureFlag(input: {
  actorId: string;
  enabled: boolean;
  key: string;
  reason?: string;
  requestId: string;
}) {
  assertNonEmpty("actorId", input.actorId);
  assertNonEmpty("key", input.key);
  validateRequestId(input.requestId);
  const startedAt = Date.now();

  return prisma.$transaction(async (tx) => {
    const flag = await tx.operationalFeatureFlag.upsert({
      where: { key: input.key },
      update: {
        enabled: input.enabled,
        reason: input.reason ?? "",
        updatedBy: input.actorId,
      },
      create: {
        enabled: input.enabled,
        key: input.key,
        reason: input.reason ?? "",
        updatedBy: input.actorId,
      },
    });

    await recordEvent(tx, {
      actorId: input.actorId,
      durationMs: elapsed(startedAt),
      eventType: "feature_flag.update",
      featureKey: input.key,
      outcome: "succeeded",
      requestId: input.requestId,
    });

    return flag;
  });
}

async function setManuscriptDeletionState(
  input: ExistingManuscriptInput,
  shouldDelete: boolean,
): Promise<ManuscriptMutationResult> {
  validateExistingMutationInput(input);
  const source: VersionSource = shouldDelete ? "delete" : "undelete";
  const eventType = shouldDelete ? "manuscript.delete" : "manuscript.undelete";
  const startedAt = Date.now();

  try {
    return await prisma.$transaction(async (tx) => {
      const current = await findOwnedManuscript(tx, input);

      if (!current) {
        await recordEvent(tx, {
          actorId: input.actorId,
          durationMs: elapsed(startedAt),
          errorCode: "MANUSCRIPT_NOT_FOUND",
          eventType,
          manuscriptId: input.manuscriptId,
          outcome: "rejected",
          projectId: input.projectId,
          requestId: input.requestId,
        });
        return simpleFailure("not_found", "MANUSCRIPT_NOT_FOUND");
      }

      const project = await tx.project.findFirst({
        where: { id: input.projectId, ownerId: input.actorId },
        select: { deletedAt: true },
      });

      if (!project || project.deletedAt) {
        return simpleFailure(
          project ? "deleted" : "not_found",
          project ? "PROJECT_DELETED" : "PROJECT_NOT_FOUND",
        );
      }

      const replay = await tx.manuscriptVersion.findUnique({
        where: { requestId: input.requestId },
      });

      if (replay) {
        const replayMatches =
          replay.source === source &&
          replay.manuscriptId === input.manuscriptId &&
          replay.projectId === input.projectId &&
          Boolean(replay.deletedAt) === shouldDelete;
        return replayMatches
          ? versionSuccess(replay, "idempotent")
          : requestReusedFailure();
      }

      if (shouldDelete && current.deletedAt) {
        await recordEvent(tx, {
          actorId: input.actorId,
          durationMs: elapsed(startedAt),
          errorCode: "MANUSCRIPT_ALREADY_DELETED",
          eventType,
          manuscriptId: input.manuscriptId,
          outcome: "rejected",
          projectId: input.projectId,
          requestId: input.requestId,
        });
        return simpleFailure(
          "already_deleted",
          "MANUSCRIPT_ALREADY_DELETED",
          current.revision,
        );
      }

      if (!shouldDelete && !current.deletedAt) {
        await recordEvent(tx, {
          actorId: input.actorId,
          durationMs: elapsed(startedAt),
          errorCode: "MANUSCRIPT_NOT_DELETED",
          eventType,
          manuscriptId: input.manuscriptId,
          outcome: "rejected",
          projectId: input.projectId,
          requestId: input.requestId,
        });
        return simpleFailure("not_deleted", "MANUSCRIPT_NOT_DELETED", current.revision);
      }

      if (!matchesExpectedState(current, input)) {
        return recordConflict(tx, current, input, eventType, startedAt);
      }

      const normalized = await normalizeLegacyRevision(tx, current);

      if (!normalized) {
        const latest = await findOwnedManuscript(tx, input);
        return latest
          ? recordConflict(tx, latest, input, eventType, startedAt)
          : simpleFailure("not_found", "MANUSCRIPT_NOT_FOUND");
      }

      const deletedAt = shouldDelete ? new Date() : null;
      const updatedCount = await tx.manuscript.updateMany({
        where: {
          id: normalized.id,
          projectId: normalized.projectId,
          revision: normalized.revision,
          updatedAt: normalized.updatedAt,
        },
        data: {
          deletedAt,
          revision: { increment: 1 },
        },
      });

      if (updatedCount.count !== 1) {
        const latest = await findOwnedManuscript(tx, input);
        return latest
          ? recordConflict(tx, latest, input, eventType, startedAt)
          : simpleFailure("not_found", "MANUSCRIPT_NOT_FOUND");
      }

      const updated = await tx.manuscript.findUniqueOrThrow({
        where: { id: normalized.id },
      });
      const version = await createVersion(tx, updated, {
        actorId: input.actorId,
        requestId: input.requestId,
        source,
      });

      await recordEvent(tx, {
        actorId: input.actorId,
        durationMs: elapsed(startedAt),
        eventType,
        manuscriptId: input.manuscriptId,
        outcome: "succeeded",
        projectId: input.projectId,
        requestId: input.requestId,
        versionId: version.id,
      });

      return versionSuccess(version, "applied");
    });
  } catch (error) {
    const replay = await findDeletionReplay(input, source, shouldDelete);

    if (replay) {
      return versionSuccess(replay, "idempotent");
    }

    await recordFailureBestEffort({
      actorId: input.actorId,
      durationMs: elapsed(startedAt),
      errorCode: persistenceErrorCode(error),
      eventType,
      manuscriptId: input.manuscriptId,
      outcome: "failed",
      projectId: input.projectId,
      requestId: input.requestId,
    });
    throw error;
  }
}

async function setProjectDeletionState(
  input: OwnedProjectInput,
  shouldDelete: boolean,
): Promise<ProjectDeletionResult> {
  validateOwnedProjectInput(input);
  const eventType = shouldDelete ? "project.delete" : "project.undelete";
  const startedAt = Date.now();

  try {
    return await prisma.$transaction(async (tx) => {
      const project = await tx.project.findFirst({
        where: { id: input.projectId, ownerId: input.actorId },
        select: { deletedAt: true, id: true },
      });

      if (!project) {
        await recordEvent(tx, {
          actorId: input.actorId,
          durationMs: elapsed(startedAt),
          errorCode: "PROJECT_NOT_FOUND",
          eventType,
          outcome: "rejected",
          projectId: input.projectId,
          requestId: input.requestId,
        });
        return projectFailure("not_found", "PROJECT_NOT_FOUND");
      }

      const requestEvents = await tx.operationalEvent.findMany({
        where: { requestId: input.requestId },
        orderBy: { createdAt: "asc" },
        take: 2,
      });
      const replay = requestEvents.find(
        (event) =>
          event.actorId === input.actorId &&
          event.eventType === eventType &&
          event.outcome === "succeeded" &&
          event.projectId === input.projectId,
      );

      if (replay) {
        return {
          deletedAt: project.deletedAt?.toISOString() ?? null,
          ok: true,
          projectId: project.id,
          status: "idempotent",
        };
      }

      if (requestEvents.some((event) => event.outcome === "succeeded")) {
        return projectFailure("request_reused", "PERSISTENCE_REQUEST_ID_REUSED");
      }

      if (shouldDelete && project.deletedAt) {
        return projectFailure("already_deleted", "PROJECT_ALREADY_DELETED");
      }

      if (!shouldDelete && !project.deletedAt) {
        return projectFailure("not_deleted", "PROJECT_NOT_DELETED");
      }

      const deletedAt = shouldDelete ? new Date() : null;
      const updatedCount = await tx.project.updateMany({
        where: {
          deletedAt: shouldDelete ? null : { not: null },
          id: input.projectId,
          ownerId: input.actorId,
        },
        data: { deletedAt },
      });

      if (updatedCount.count !== 1) {
        return projectFailure(
          shouldDelete ? "already_deleted" : "not_deleted",
          shouldDelete ? "PROJECT_ALREADY_DELETED" : "PROJECT_NOT_DELETED",
        );
      }

      await recordEvent(tx, {
        actorId: input.actorId,
        durationMs: elapsed(startedAt),
        eventType,
        outcome: "succeeded",
        projectId: input.projectId,
        requestId: input.requestId,
      });

      return {
        deletedAt: deletedAt?.toISOString() ?? null,
        ok: true,
        projectId: input.projectId,
        status: "applied",
      };
    });
  } catch (error) {
    await recordFailureBestEffort({
      actorId: input.actorId,
      durationMs: elapsed(startedAt),
      errorCode: persistenceErrorCode(error),
      eventType,
      outcome: "failed",
      projectId: input.projectId,
      requestId: input.requestId,
    });
    throw error;
  }
}

async function checkActiveManuscript(
  tx: Prisma.TransactionClient,
  current: ManuscriptRecord | null,
  input: ExistingManuscriptInput,
  eventType: string,
  startedAt: number,
): Promise<ManuscriptMutationFailure | null> {
  if (!current) {
    await recordEvent(tx, {
      actorId: input.actorId,
      durationMs: elapsed(startedAt),
      errorCode: "MANUSCRIPT_NOT_FOUND",
      eventType,
      manuscriptId: input.manuscriptId,
      outcome: "rejected",
      projectId: input.projectId,
      requestId: input.requestId,
    });
    return simpleFailure("not_found", "MANUSCRIPT_NOT_FOUND");
  }

  const project = await tx.project.findFirst({
    where: { id: input.projectId, ownerId: input.actorId },
    select: { deletedAt: true },
  });

  if (!project || project.deletedAt) {
    return simpleFailure(
      project ? "deleted" : "not_found",
      project ? "PROJECT_DELETED" : "PROJECT_NOT_FOUND",
    );
  }

  if (current.deletedAt) {
    await recordEvent(tx, {
      actorId: input.actorId,
      durationMs: elapsed(startedAt),
      errorCode: "MANUSCRIPT_DELETED",
      eventType,
      manuscriptId: input.manuscriptId,
      outcome: "rejected",
      projectId: input.projectId,
      requestId: input.requestId,
    });
    return simpleFailure("deleted", "MANUSCRIPT_DELETED", current.revision);
  }

  return null;
}

async function findOwnedManuscript(
  tx: Prisma.TransactionClient,
  input: { actorId: string; manuscriptId: string; projectId: string },
) {
  return tx.manuscript.findFirst({
    where: {
      id: input.manuscriptId,
      projectId: input.projectId,
      project: { ownerId: input.actorId },
    },
  });
}

async function updateManuscriptSnapshot(
  tx: Prisma.TransactionClient,
  current: ManuscriptRecord,
  snapshot: ManuscriptSnapshotInput,
) {
  const updatedCount = await tx.manuscript.updateMany({
    where: {
      deletedAt: null,
      id: current.id,
      projectId: current.projectId,
      revision: current.revision,
      updatedAt: current.updatedAt,
    },
    data: {
      ...snapshotData(snapshot),
      revision: { increment: 1 },
    },
  });

  if (updatedCount.count !== 1) {
    return null;
  }

  return tx.manuscript.findUniqueOrThrow({ where: { id: current.id } });
}

/**
 * During an expand/contract deploy the old app can still write after the
 * migration but before restart. If that happens, preserve that unversioned
 * state as a catch-up revision instead of rewriting an immutable snapshot.
 */
async function normalizeLegacyRevision(
  tx: Prisma.TransactionClient,
  current: ManuscriptRecord,
): Promise<ManuscriptRecord | null> {
  const existing = await tx.manuscriptVersion.findUnique({
    where: {
      manuscriptId_revision: {
        manuscriptId: current.id,
        revision: current.revision,
      },
    },
  });

  if (!existing) {
    const version = await createVersion(tx, current, {
      actorId: null,
      createdAt: current.updatedAt,
      requestId: `legacy-baseline:${current.id}:${current.revision}`,
      source: "legacy_baseline",
    });
    await recordEvent(tx, {
      errorCode: "LEGACY_VERSION_BASELINE_CREATED",
      eventType: "manuscript.version_catchup",
      manuscriptId: current.id,
      outcome: "succeeded",
      projectId: current.projectId,
      requestId: version.requestId,
      versionId: version.id,
    });
    return current;
  }

  if (sameSnapshot(existing, current) && sameDate(existing.deletedAt, current.deletedAt)) {
    return current;
  }

  const nextRevision = current.revision + 1;
  const updatedCount = await tx.manuscript.updateMany({
    where: {
      id: current.id,
      projectId: current.projectId,
      revision: current.revision,
      updatedAt: current.updatedAt,
    },
    data: { revision: { increment: 1 } },
  });

  if (updatedCount.count !== 1) {
    return null;
  }

  const normalized = await tx.manuscript.findUniqueOrThrow({
    where: { id: current.id },
  });
  const requestId = `legacy-catchup:${current.id}:${nextRevision}:${current.updatedAt.getTime()}`;
  const version = await createVersion(tx, normalized, {
    actorId: null,
    createdAt: current.updatedAt,
    requestId,
    source: "legacy_catchup",
  });

  await recordEvent(tx, {
    errorCode: "LEGACY_UNVERSIONED_WRITE_DETECTED",
    eventType: "manuscript.version_catchup",
    manuscriptId: current.id,
    outcome: "succeeded",
    projectId: current.projectId,
    requestId,
    versionId: version.id,
  });

  return normalized;
}

async function createVersion(
  tx: Prisma.TransactionClient,
  manuscript: ManuscriptRecord,
  options: {
    actorId: string | null;
    createdAt?: Date;
    requestId: string;
    restoredFromVersionId?: string | null;
    source: VersionSource;
  },
) {
  return tx.manuscriptVersion.create({
    data: {
      actorId: options.actorId,
      createdAt: options.createdAt,
      deletedAt: manuscript.deletedAt,
      manuscriptId: manuscript.id,
      projectId: manuscript.projectId,
      requestId: options.requestId,
      restoredFromVersionId: options.restoredFromVersionId ?? null,
      revision: manuscript.revision,
      source: options.source,
      ...snapshotData(manuscript),
    },
  });
}

async function recordConflict(
  tx: Prisma.TransactionClient,
  current: ManuscriptRecord,
  input: ExistingManuscriptInput,
  eventType: string,
  startedAt: number,
): Promise<ManuscriptMutationFailure> {
  await recordEvent(tx, {
    actorId: input.actorId,
    durationMs: elapsed(startedAt),
    errorCode: "MANUSCRIPT_REVISION_CONFLICT",
    eventType,
    manuscriptId: input.manuscriptId,
    outcome: "conflict",
    projectId: input.projectId,
    requestId: input.requestId,
  });

  return {
    currentDeletedAt: current.deletedAt?.toISOString() ?? null,
    currentRevision: current.revision,
    currentUpdatedAt: current.updatedAt.toISOString(),
    errorCode: "MANUSCRIPT_REVISION_CONFLICT",
    ok: false,
    status: "conflict",
  };
}

async function recordEvent(tx: Prisma.TransactionClient, context: EventContext) {
  return tx.operationalEvent.create({
    data: {
      actorId: context.actorId ?? null,
      deploymentVersion: deploymentVersion(),
      durationMs: context.durationMs ?? null,
      errorCode: context.errorCode ?? null,
      eventType: context.eventType,
      featureKey: context.featureKey ?? null,
      manuscriptId: context.manuscriptId ?? null,
      outcome: context.outcome,
      projectId: context.projectId ?? null,
      requestId: context.requestId ?? null,
      versionId: context.versionId ?? null,
    },
  });
}

async function recordFailureBestEffort(context: EventContext) {
  try {
    await prisma.operationalEvent.create({
      data: {
        actorId: context.actorId ?? null,
        deploymentVersion: deploymentVersion(),
        durationMs: context.durationMs ?? null,
        errorCode: context.errorCode ?? null,
        eventType: context.eventType,
        featureKey: context.featureKey ?? null,
        manuscriptId: context.manuscriptId ?? null,
        outcome: context.outcome,
        projectId: context.projectId ?? null,
        requestId: context.requestId ?? null,
        versionId: context.versionId ?? null,
      },
    });
  } catch {
    // A database outage can also prevent its own audit write. The caller still
    // receives the original persistence error and must emit an external metric.
  }
}

async function findAuthorizedReplay(
  input: CreateVersionedManuscriptInput | SaveManuscriptOptimisticallyInput,
  source: "create" | "save",
  snapshot: ManuscriptSnapshotInput,
) {
  const replay = await prisma.manuscriptVersion.findFirst({
    where: {
      projectId: input.projectId,
      requestId: input.requestId,
      source,
      project: { ownerId: input.actorId },
    },
  });

  return replay && matchesVersionRequest(replay, snapshot, source) ? replay : null;
}

async function findDeletionReplay(
  input: ExistingManuscriptInput,
  source: VersionSource,
  shouldDelete: boolean,
) {
  return prisma.manuscriptVersion.findFirst({
    where: {
      deletedAt: shouldDelete ? { not: null } : null,
      manuscriptId: input.manuscriptId,
      projectId: input.projectId,
      requestId: input.requestId,
      source,
      project: { ownerId: input.actorId },
    },
  });
}

async function findVersionRestoreReplay(input: RestoreManuscriptVersionInput) {
  return prisma.manuscriptVersion.findFirst({
    where: {
      manuscriptId: input.manuscriptId,
      projectId: input.projectId,
      requestId: input.requestId,
      restoredFromVersionId: input.versionId,
      source: "version_restore",
      project: { ownerId: input.actorId },
    },
  });
}

function matchesVersionRequest(
  version: ManuscriptVersionRecord,
  input: ManuscriptSnapshotInput & { manuscriptId?: string; projectId?: string },
  source: "create" | "save",
) {
  return (
    version.source === source &&
    (!input.manuscriptId || version.manuscriptId === input.manuscriptId) &&
    (!input.projectId || version.projectId === input.projectId) &&
    sameSnapshot(version, input)
  );
}

function matchesExpectedState(current: ManuscriptRecord, input: ExistingManuscriptInput) {
  if (current.revision !== input.expectedRevision) {
    return false;
  }

  if (!input.expectedUpdatedAt) {
    return true;
  }

  return current.updatedAt.getTime() === parseExpectedDate(input.expectedUpdatedAt).getTime();
}

function sameSnapshot(left: ManuscriptSnapshotInput, right: ManuscriptSnapshotInput) {
  return (
    left.body === right.body &&
    left.chapterNumber === right.chapterNumber &&
    left.contentHtml === right.contentHtml &&
    left.contentJson === right.contentJson &&
    left.editorSettings === right.editorSettings &&
    left.memo === right.memo &&
    left.title === right.title
  );
}

function sameDate(left: Date | null, right: Date | null) {
  return left?.getTime() === right?.getTime();
}

function snapshotData(input: ManuscriptSnapshotInput) {
  return {
    body: input.body,
    chapterNumber: input.chapterNumber,
    contentHtml: input.contentHtml,
    contentJson: input.contentJson,
    editorSettings: input.editorSettings,
    memo: input.memo,
    title: input.title,
  };
}

function versionSuccess(
  version: ManuscriptVersionRecord,
  status: ManuscriptMutationSuccess["status"],
): ManuscriptMutationSuccess {
  return {
    createdAt: version.createdAt.toISOString(),
    deletedAt: version.deletedAt?.toISOString() ?? null,
    manuscriptId: version.manuscriptId,
    ok: true,
    projectId: version.projectId,
    requestId: version.requestId,
    revision: version.revision,
    status,
    versionId: version.id,
  };
}

function simpleFailure(
  status: Exclude<ManuscriptMutationFailure["status"], "conflict">,
  errorCode: Exclude<ManuscriptMutationFailure["errorCode"], "MANUSCRIPT_REVISION_CONFLICT">,
  currentRevision?: number,
): ManuscriptMutationFailure {
  return {
    ...(currentRevision === undefined ? {} : { currentRevision }),
    errorCode,
    ok: false,
    status,
  } as ManuscriptMutationFailure;
}

function requestReusedFailure(): ManuscriptMutationFailure {
  return simpleFailure("request_reused", "PERSISTENCE_REQUEST_ID_REUSED");
}

function projectFailure(
  status: Extract<ProjectDeletionResult, { ok: false }>["status"],
  errorCode: Extract<ProjectDeletionResult, { ok: false }>["errorCode"],
): ProjectDeletionResult {
  return { errorCode, ok: false, status };
}

function validateMutationInput(input: CreateVersionedManuscriptInput) {
  validateOwnedProjectInput(input);
  if (input.manuscriptId) {
    assertNonEmpty("manuscriptId", input.manuscriptId);
  }
  validateSnapshot(input);
}

function validateExistingMutationInput(input: ExistingManuscriptInput) {
  validateOwnedProjectInput(input);
  assertNonEmpty("manuscriptId", input.manuscriptId);
  if (!Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 1) {
    throw new TypeError("expectedRevision must be a positive safe integer.");
  }
  if (input.expectedUpdatedAt) {
    parseExpectedDate(input.expectedUpdatedAt);
  }
  if ("body" in input) {
    validateSnapshot(input as SaveManuscriptOptimisticallyInput);
  }
}

function validateOwnedProjectInput(input: OwnedProjectInput) {
  assertNonEmpty("actorId", input.actorId);
  assertNonEmpty("projectId", input.projectId);
  validateRequestId(input.requestId);
}

function validateSnapshot(input: ManuscriptSnapshotInput) {
  if (!Number.isSafeInteger(input.chapterNumber) || input.chapterNumber < 1) {
    throw new TypeError("chapterNumber must be a positive safe integer.");
  }
  if (!input.title.trim()) {
    throw new TypeError("title must not be empty.");
  }
}

function validateRequestId(requestId: string) {
  assertNonEmpty("requestId", requestId);
  if (requestId.length > REQUEST_ID_MAX_LENGTH) {
    throw new TypeError(`requestId must be at most ${REQUEST_ID_MAX_LENGTH} characters.`);
  }
}

function assertNonEmpty(name: string, value: string) {
  if (!value.trim()) {
    throw new TypeError(`${name} must not be empty.`);
  }
}

function parseExpectedDate(value: Date | string) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new TypeError("expectedUpdatedAt must be a valid date.");
  }
  return date;
}

function clampTake(value: number | undefined) {
  if (value === undefined) {
    return 50;
  }
  if (!Number.isSafeInteger(value)) {
    return 50;
  }
  return Math.min(100, Math.max(1, value));
}

function elapsed(startedAt: number) {
  return Math.max(0, Date.now() - startedAt);
}

function deploymentVersion() {
  return (
    process.env.DEPLOYMENT_VERSION?.trim() ||
    process.env.GIT_COMMIT_SHA?.trim() ||
    process.env.npm_package_version?.trim() ||
    null
  );
}

function persistenceErrorCode(error: unknown) {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return `PRISMA_${error.code}`;
  }
  if (error instanceof Prisma.PrismaClientInitializationError) {
    return "PRISMA_INITIALIZATION_FAILED";
  }
  return "PERSISTENCE_UNEXPECTED_ERROR";
}
