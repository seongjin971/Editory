import assert from "node:assert/strict";
import test from "node:test";

import {
  MANUAL_SAVE_REQUEST_PREFIX,
  selectPrunableVersionIds,
  versionKind,
  type RetentionVersion,
} from "../src/lib/manuscript-version-retention";

const NOW = new Date("2026-07-12T12:00:00.000Z");
const HOUR_MS = 60 * 60 * 1000;

type VersionKindInput = "auto" | "create" | "manual" | "version_restore";

function version(
  revision: number,
  hoursAgo: number,
  kind: VersionKindInput = "auto",
): RetentionVersion {
  return {
    createdAt: new Date(NOW.getTime() - hoursAgo * HOUR_MS),
    id: `v${revision}`,
    requestId:
      kind === "manual"
        ? `${MANUAL_SAVE_REQUEST_PREFIX}req-${revision}`
        : `req-${revision}`,
    revision,
    source: kind === "auto" || kind === "manual" ? "save" : kind,
  };
}

function prunedIds(versions: RetentionVersion[]) {
  return selectPrunableVersionIds(versions, NOW).sort();
}

test("requestId 접두사로 수동 저장과 자동 저장을 구분한다", () => {
  assert.equal(
    versionKind({ requestId: `${MANUAL_SAVE_REQUEST_PREFIX}abc`, source: "save" }),
    "manual",
  );
  assert.equal(versionKind({ requestId: "abc", source: "save" }), "auto");
  assert.equal(
    versionKind({ requestId: "abc", source: "version_restore" }),
    "version_restore",
  );
});

test("기록이 적으면 아무것도 지우지 않는다", () => {
  const versions = [
    version(1, 100, "create"),
    version(2, 50, "manual"),
    version(3, 10),
    version(4, 1),
  ];

  assert.deepEqual(prunedIds(versions), []);
});

test("수동 저장은 최신 15개만 남기고 오래된 것을 지운다", () => {
  const versions = [
    version(1, 500, "create"),
    // rev 2..21: 수동 저장 20개 (오래된 것부터)
    ...Array.from({ length: 20 }, (_, index) =>
      version(2 + index, 400 - index * 10, "manual"),
    ),
  ];

  // 헤드(rev 21) 제외 → 풀 19개 → 최신 15개 보관, 가장 오래된 4개 삭제
  assert.deepEqual(prunedIds(versions), ["v2", "v3", "v4", "v5"]);
});

test("자동 저장은 개수 캡과 7일 내 하루 마지막 저장만 남긴다", () => {
  const versions = [
    version(1, 700, "create"),
    version(2, 480), // 20일 전 → 삭제
    version(3, 126), // 5일 전 오후 (같은 날 rev 4가 더 최신) → 삭제
    version(4, 120), // 5일 전 저녁 → 그날의 마지막 저장으로 보관
    version(5, 48), // 2일 전 → 그날의 마지막 저장으로 보관
    version(6, 3), // 오늘 — 캡(2개)이 이미 오늘을 채워 삭제
    version(7, 2), // 캡으로 보관
    version(8, 1), // 캡으로 보관
    version(9, 0.5), // 헤드 → 항상 보관
  ];

  assert.deepEqual(prunedIds(versions), ["v2", "v3", "v6"]);
});

test("헤드는 보존 기한이 지난 자동 저장이어도 지우지 않는다", () => {
  const versions = [
    version(1, 720, "create"),
    version(2, 480), // 개수 캡 밖 + 7일 지남 → 삭제
    version(3, 400), // 개수 캡 밖 + 7일 지남 → 삭제
    version(4, 390), // 아래 둘은 오래됐어도 "최근 2개"로 보관
    version(5, 380),
    version(6, 360), // 15일 전이지만 헤드 → 항상 보관
  ];
  const pruned = prunedIds(versions);

  assert.deepEqual(pruned, ["v2", "v3"]);
  assert.ok(!pruned.includes("v6"));
});

test("복원본은 저장 파일로 취급되어 수동 저장 한도를 공유한다", () => {
  const versions = [
    version(1, 900, "create"),
    // rev 2..19: 복원본 18개
    ...Array.from({ length: 18 }, (_, index) =>
      version(2 + index, 800 - index * 10, "version_restore"),
    ),
  ];

  // 헤드(rev 19) 제외 → 풀 17개 → 최신 15개 보관, 2개 삭제
  assert.deepEqual(prunedIds(versions), ["v2", "v3"]);
});

test("첫 리비전과 생성 마커는 어떤 경우에도 남는다", () => {
  const versions = [
    version(1, 2000, "create"),
    ...Array.from({ length: 30 }, (_, index) =>
      version(2 + index, 1500 - index * 20),
    ),
  ];
  const pruned = prunedIds(versions);

  assert.ok(!pruned.includes("v1"));
});
