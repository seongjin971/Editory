import assert from "node:assert/strict";
import test from "node:test";

import {
  parseDraftRecoveryRecord,
  readDraftRecoveryRecord,
  removeDraftRecoveryRecord,
  shouldMarkSnapshotSaved,
  writeDraftRecoveryRecord,
  type DraftRecoveryRecord,
} from "../src/lib/manuscript-draft-recovery";
import {
  isOperationalFeatureKey,
  OPERATIONAL_FEATURES,
} from "../src/lib/operational-feature-keys";

const recovery: DraftRecoveryRecord = {
  draft: {
    body: "복구할 원고",
    chapterNumber: 2,
    contentHtml: "<p>복구할 원고</p>",
    contentJson: '{"type":"doc"}',
    manuscriptId: "manuscript-1",
    memo: "메모",
    revision: 7,
    title: "2장",
  },
  editorSettings: "{}",
  pendingRequestId: "request-1",
  savedAt: "2026-07-11T00:00:00.000Z",
};

test("draft recovery record round-trips without losing the base revision", () => {
  assert.deepEqual(parseDraftRecoveryRecord(JSON.stringify(recovery)), recovery);
});

test("damaged recovery data is rejected and legacy data gets a null revision", () => {
  assert.equal(parseDraftRecoveryRecord("not-json"), null);

  const legacy = JSON.stringify({
    draft: {
      body: "legacy",
      chapterNumber: 1,
      manuscriptId: "legacy-1",
      title: "legacy",
    },
    savedAt: "2026-07-11T00:00:00.000Z",
  });
  const parsed = parseDraftRecoveryRecord(legacy);

  assert.ok(parsed);
  assert.equal(parsed.draft.revision, null);
  assert.equal(parsed.pendingRequestId, null);
});

test("storage quota or privacy errors never escape the recovery boundary", () => {
  const failingStorage = {
    getItem() {
      throw new Error("blocked");
    },
    removeItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("quota");
    },
  };

  assert.equal(readDraftRecoveryRecord(failingStorage, "draft"), null);
  assert.equal(writeDraftRecoveryRecord(failingStorage, "draft", recovery), false);
  assert.equal(removeDraftRecoveryRecord(failingStorage, "draft"), false);
});

test("an older save response cannot clear edits made while it was in flight", () => {
  assert.equal(shouldMarkSnapshotSaved(4, 4), true);
  assert.equal(shouldMarkSnapshotSaved(4, 5), false);
});

test("only declared runtime recall keys are accepted", () => {
  assert.equal(isOperationalFeatureKey(OPERATIONAL_FEATURES.aiAnalysis), true);
  assert.equal(isOperationalFeatureKey("manuscript_save"), false);
});
