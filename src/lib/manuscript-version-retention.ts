// 버전 기록 보존 정책.
//
// - 수동 저장(Ctrl+S·저장 버튼)과 복원본은 "저장 파일"로 최신 MANUAL_KEEP개 보관
// - 자동 저장은 "임시 저장"으로 최신 AUTO_KEEP개만 보관
// - 첫 리비전, 최신 버전(헤드), 생성/삭제/복구 마커는 항상 보관
//
// 수동/자동 구분은 requestId 접두사로 한다. 저장 트랜잭션(manuscript-persistence.ts)의
// 멱등성 재시도 검사가 source 값에 의존하므로, 안전 레이어를 건드리지 않기 위해
// source에 새 값을 추가하는 대신 클라이언트가 붙이는 접두사를 사용한다.

export const MANUAL_SAVE_REQUEST_PREFIX = "manual-";
export const MANUAL_KEEP = 15;
export const AUTO_KEEP = 1;

export type RetentionVersion = {
  createdAt: Date;
  id: string;
  requestId: string;
  revision: number;
  source: string;
};

export function isManualSaveRequestId(requestId: string) {
  return requestId.startsWith(MANUAL_SAVE_REQUEST_PREFIX);
}

/** 버전 목록·복원 UI에서 쓰는 표시용 종류. source와 requestId 접두사를 합쳐 판정한다. */
export function versionKind(version: { requestId: string; source: string }) {
  if (version.source === "save") {
    return isManualSaveRequestId(version.requestId) ? "manual" : "auto";
  }

  return version.source;
}

/** 보존 정책에 따라 삭제해도 되는 버전 id 목록을 돌려준다. */
export function selectPrunableVersionIds(
  versions: RetentionVersion[],
  _now: Date = new Date(),
): string[] {
  if (versions.length === 0) {
    return [];
  }

  const sorted = [...versions].sort((a, b) => b.revision - a.revision);
  const headId = sorted[0].id;
  const headKind = versionKind(sorted[0]);
  const manualPool: RetentionVersion[] = [];
  const autoPool: RetentionVersion[] = [];

  for (const version of sorted) {
    if (version.id === headId || version.revision <= 1) {
      continue;
    }

    const kind = versionKind(version);

    if (kind === "manual" || kind === "version_restore") {
      manualPool.push(version);
    } else if (kind === "auto" || kind === "legacy_catchup") {
      autoPool.push(version);
    }
    // create/delete/undelete/legacy_baseline 등 나머지는 항상 보관.
  }

  const prunableIds = manualPool
    .slice(MANUAL_KEEP)
    .map((version) => version.id);

  // 헤드가 자동 저장이면 그 자체가 최신 임시 저장 1개다. 수동 저장이 헤드일 때만
  // 가장 최근 자동 저장 1개를 별도로 남긴다.
  const remainingAutoSlots =
    headKind === "auto" || headKind === "legacy_catchup"
      ? Math.max(0, AUTO_KEEP - 1)
      : AUTO_KEEP;

  prunableIds.push(
    ...autoPool.slice(remainingAutoSlots).map((version) => version.id),
  );

  return prunableIds;
}
