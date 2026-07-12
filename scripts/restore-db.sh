#!/usr/bin/env bash
set -euo pipefail

umask 077

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEFAULT_DB_PATH="$ROOT_DIR/prisma/prod.db"
DB_PATH="${DB_PATH:-"$DEFAULT_DB_PATH"}"
BACKUP_DIR="${BACKUP_DIR:-"$ROOT_DIR/backups"}"
RESTORE_DRILL="${RESTORE_DRILL:-false}"
CONFIRMATION_PHRASE="I_UNDERSTAND_THIS_REPLACES_THE_DATABASE"

fail() {
  echo "$1" >&2
  exit 1
}

if (( $# != 1 )); then
  fail "사용법: RESTORE_CONFIRM=$CONFIRMATION_PHRASE APP_IS_STOPPED=true bash scripts/restore-db.sh <backup.db>"
fi

backup_path="$1"

if [[ ! -f "$backup_path" ]]; then
  fail "복원할 백업 DB를 찾을 수 없습니다: $backup_path"
fi

if [[ "${RESTORE_CONFIRM:-}" != "$CONFIRMATION_PHRASE" ]]; then
  fail "복원 확인 문구가 없습니다. RESTORE_CONFIRM=$CONFIRMATION_PHRASE 를 명시하세요."
fi

if [[ "$RESTORE_DRILL" != "true" && "$RESTORE_DRILL" != "false" ]]; then
  fail "RESTORE_DRILL은 true 또는 false여야 합니다."
fi

if ! command -v sqlite3 >/dev/null 2>&1; then
  fail "sqlite3 CLI를 찾을 수 없습니다. 설치 후 다시 실행하세요: sudo apt install -y sqlite3"
fi

if ! command -v realpath >/dev/null 2>&1; then
  fail "realpath 명령이 필요합니다. coreutils를 설치하세요."
fi

target_dir="$(dirname "$DB_PATH")"

if [[ ! -d "$target_dir" ]]; then
  fail "복원 대상 디렉터리가 없습니다: $target_dir"
fi

backup_real="$(realpath -e "$backup_path")"
target_real="$(realpath -m "$DB_PATH")"
default_real="$(realpath -m "$DEFAULT_DB_PATH")"

if [[ "$backup_real" == "$target_real" ]]; then
  fail "백업 파일과 복원 대상이 같습니다."
fi

if [[ "$DB_PATH" == *"'"* || "$BACKUP_DIR" == *"'"* ]]; then
  fail "SQLite .backup에서 안전하게 처리할 수 없는 작은따옴표가 경로에 포함되어 있습니다."
fi

if [[ "$RESTORE_DRILL" == "true" ]]; then
  if [[ "$target_real" == "$default_real" ]]; then
    fail "복원 drill은 운영 기본 DB를 대상으로 실행할 수 없습니다. DB_PATH를 임시 경로로 지정하세요."
  fi
else
  if [[ "${APP_IS_STOPPED:-false}" != "true" ]]; then
    fail "운영 복원 전 앱 중지를 확인해야 합니다. pm2 stop editory 후 APP_IS_STOPPED=true를 명시하세요."
  fi

  if command -v pm2 >/dev/null 2>&1; then
    pm2_pids="$(pm2 pid "${PM2_APP_NAME:-editory}" 2>/dev/null || true)"

    if printf '%s\n' "$pm2_pids" | grep -Eq '(^|[^0-9])[1-9][0-9]*([^0-9]|$)'; then
      fail "PM2 앱이 아직 실행 중입니다. pm2 stop ${PM2_APP_NAME:-editory} 후 다시 시도하세요."
    fi
  fi
fi

REQUIRE_MANIFEST=true bash "$ROOT_DIR/scripts/verify-backup.sh" "$backup_real"
manifest_path="$backup_real.manifest"

read_manifest_value() {
  local key="$1"
  awk -F= -v requested_key="$key" \
    '$1 == requested_key { sub(/^[^=]*=/, ""); print; exit }' "$manifest_path"
}

backup_release_sha="$(read_manifest_value release_sha)"
backup_checksum="$(read_manifest_value sha256)"

calculate_sha256() {
  local file_path="$1"

  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$file_path" | awk '{print $1}'
  else
    shasum -a 256 "$file_path" | awk '{print $1}'
  fi
}

if [[ -n "${EXPECTED_RELEASE_SHA:-}" && "$backup_release_sha" != "$EXPECTED_RELEASE_SHA" ]]; then
  fail "백업 release_sha가 EXPECTED_RELEASE_SHA와 다릅니다: backup=$backup_release_sha expected=$EXPECTED_RELEASE_SHA"
fi

if [[ -z "${EXPECTED_RELEASE_SHA:-}" ]]; then
  echo "경고: EXPECTED_RELEASE_SHA가 없어 코드/DB 버전 일치 여부를 강제하지 않습니다." >&2
fi

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

timestamp="$(date -u +%Y%m%d-%H%M%S)"
safety_path=""

if [[ -f "$DB_PATH" ]]; then
  safety_path="$BACKUP_DIR/pre-restore-$timestamp.db"

  if sqlite3 "$DB_PATH" ".backup '$safety_path'"; then
    chmod 600 "$safety_path"
    REQUIRE_MANIFEST=false bash "$ROOT_DIR/scripts/verify-backup.sh" "$safety_path"
  else
    rm -f -- "$safety_path"

    if [[ "${RESTORE_ALLOW_UNVERIFIED_CURRENT:-false}" != "true" ]]; then
      fail "현재 DB의 안전 스냅샷 생성에 실패했습니다. 원인을 확인하거나 RESTORE_ALLOW_UNVERIFIED_CURRENT=true로 원본 파일 보존 후 진행을 명시하세요."
    fi

    safety_path="$BACKUP_DIR/pre-restore-$timestamp.db.raw"
    cp -p -- "$DB_PATH" "$safety_path"
  fi
elif [[ "$RESTORE_DRILL" != "true" && "${RESTORE_ALLOW_MISSING_TARGET:-false}" != "true" ]]; then
  fail "운영 복원 대상 DB가 없습니다. 경로를 확인하거나 RESTORE_ALLOW_MISSING_TARGET=true를 명시하세요: $DB_PATH"
fi

stage_path="$(mktemp "$target_dir/.editory-restore.XXXXXX.db")"

cleanup_stage() {
  rm -f -- "$stage_path"
}

trap cleanup_stage EXIT
cp -- "$backup_real" "$stage_path"
chmod 600 "$stage_path"
[[ "$(calculate_sha256 "$stage_path")" == "$backup_checksum" ]] || fail "복원 staging 파일의 SHA-256이 백업과 다릅니다."
REQUIRE_MANIFEST=false bash "$ROOT_DIR/scripts/verify-backup.sh" "$stage_path"

for sidecar in -wal -shm -journal; do
  if [[ -e "$DB_PATH$sidecar" ]]; then
    if [[ -n "$safety_path" ]]; then
      mv -- "$DB_PATH$sidecar" "$safety_path$sidecar.source"
    else
      fail "복원 대상 DB는 없지만 sidecar가 남아 있습니다: $DB_PATH$sidecar"
    fi
  fi
done

mv -f -- "$stage_path" "$DB_PATH"
trap - EXIT
chmod 600 "$DB_PATH"
[[ "$(calculate_sha256 "$DB_PATH")" == "$backup_checksum" ]] || fail "복원된 DB의 SHA-256이 백업과 다릅니다. 앱을 시작하지 마세요."
REQUIRE_MANIFEST=false bash "$ROOT_DIR/scripts/verify-backup.sh" "$DB_PATH"

echo "DB 복원 및 검증을 완료했습니다: $DB_PATH"
echo "복원한 백업 release_sha: $backup_release_sha"

if [[ -n "$safety_path" ]]; then
  echo "복원 직전 안전 스냅샷: $safety_path"
fi

echo "현재 코드를 시작하기 전에 OPERATIONS_RUNBOOK.md의 호환성 표와 migration 상태를 확인하세요."
