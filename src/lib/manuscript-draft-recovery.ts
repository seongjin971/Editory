export type RecoverableDraft = {
  body: string;
  chapterNumber: number;
  contentHtml: string;
  contentJson: string;
  manuscriptId: string | null;
  memo: string;
  revision: number | null;
  title: string;
};

export type DraftRecoveryRecord = {
  draft: RecoverableDraft;
  editorSettings: string;
  pendingRequestId: string | null;
  savedAt: string;
};

type StorageLike = Pick<Storage, "getItem" | "removeItem" | "setItem">;

export function parseDraftRecoveryRecord(
  stored: string | null,
): DraftRecoveryRecord | null {
  if (!stored) {
    return null;
  }

  try {
    const parsed = JSON.parse(stored) as Partial<DraftRecoveryRecord>;
    const draft = parsed.draft as Partial<RecoverableDraft> | undefined;

    if (!draft || typeof parsed.savedAt !== "string") {
      return null;
    }

    const manuscriptId =
      typeof draft.manuscriptId === "string" ? draft.manuscriptId : null;
    const revision =
      typeof draft.revision === "number" &&
      Number.isInteger(draft.revision) &&
      draft.revision >= 1
        ? draft.revision
        : null;

    return {
      draft: {
        body: typeof draft.body === "string" ? draft.body : "",
        chapterNumber:
          typeof draft.chapterNumber === "number" &&
          Number.isInteger(draft.chapterNumber) &&
          draft.chapterNumber >= 1
            ? draft.chapterNumber
            : 1,
        contentHtml:
          typeof draft.contentHtml === "string" ? draft.contentHtml : "",
        contentJson:
          typeof draft.contentJson === "string" ? draft.contentJson : "",
        manuscriptId,
        memo: typeof draft.memo === "string" ? draft.memo : "",
        revision,
        title: typeof draft.title === "string" ? draft.title : "임시 백업",
      },
      editorSettings:
        typeof parsed.editorSettings === "string" ? parsed.editorSettings : "{}",
      pendingRequestId:
        typeof parsed.pendingRequestId === "string"
          ? parsed.pendingRequestId
          : null,
      savedAt: parsed.savedAt,
    };
  } catch {
    return null;
  }
}

export function readDraftRecoveryRecord(
  storage: StorageLike,
  key: string,
): DraftRecoveryRecord | null {
  try {
    return parseDraftRecoveryRecord(storage.getItem(key));
  } catch {
    return null;
  }
}

export function writeDraftRecoveryRecord(
  storage: StorageLike,
  key: string,
  record: DraftRecoveryRecord,
) {
  try {
    storage.setItem(key, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export function removeDraftRecoveryRecord(storage: StorageLike, key: string) {
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function shouldMarkSnapshotSaved(
  capturedChangeSequence: number,
  currentChangeSequence: number,
) {
  return capturedChangeSequence === currentChangeSequence;
}
