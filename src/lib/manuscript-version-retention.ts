// 버전 기록 보존 정책.
//
// - 수동 저장(Ctrl+S·저장 버튼)과 복원본은 "저장 파일"로 최신 MANUAL_KEEP개 보관
// - 자동 저장은 "임시 저장"으로 최신 AUTO_KEEP개 + 최근 AUTO_DAILY_KEEP_DAYS일 동안
//   하루 마지막 1개를 추가로 보관 (Ctrl+S를 쓰지 않는 사용자도 며칠 전으로 돌아갈 수 있게)
// - 첫 리비전, 최신 버전(헤드), 생성/삭제/복구 마커는 항상 보관
//
// 수동/자동 구분은 requestId 접두사로 한다. 저장 트랜잭션(manuscript-persistence.ts)의
// 멱등성 재시도 검사가 source 값에 의존하므로, 안전 레이어를 건드리지 않기 위해
// source에 새 값을 추가하는 대신 클라이언트가 붙이는 접두사를 사용한다.

export const MANUAL_SAVE_REQUEST_PREFIX = "manual-";
export const MANUAL_KEEP = 15;
export const AUTO_KEEP = 2;
export const AUTO_DAILY_KEEP_DAYS = 7;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const KST_OFFSET_MS = 9 * HOUR_MS;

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
  now: Date = new Date(),
): string[] {
  if (versions.length === 0) {
    return [];
  }

  const sorted = [...versions].sort((a, b) => b.revision - a.revision);
  const headId = sorted[0].id;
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

  // 개수 보관분이 차지한 날짜를 먼저 등록해, 같은 날 버전을 이중으로 남기지 않는다.
  const dailyCutoff = now.getTime() - AUTO_DAILY_KEEP_DAYS * DAY_MS;
  const keptDays = new Set<number>();

  for (const version of autoPool.slice(0, AUTO_KEEP)) {
    keptDays.add(kstDayNumber(version.createdAt));
  }

  for (const version of autoPool.slice(AUTO_KEEP)) {
    const day = kstDayNumber(version.createdAt);

    // 최신순 순회이므로 각 날짜에서 처음 만나는 버전이 그날의 마지막 저장본이다.
    if (version.createdAt.getTime() >= dailyCutoff && !keptDays.has(day)) {
      keptDays.add(day);
      continue;
    }

    prunableIds.push(version.id);
  }

  return prunableIds;
}

function kstDayNumber(value: Date) {
  return Math.floor((value.getTime() + KST_OFFSET_MS) / DAY_MS);
}
