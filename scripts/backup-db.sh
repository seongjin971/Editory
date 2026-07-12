#!/usr/bin/env bash
set -euo pipefail

umask 077

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DB_PATH="${DB_PATH:-"$ROOT_DIR/prisma/prod.db"}"
BACKUP_DIR="${BACKUP_DIR:-"$ROOT_DIR/backups"}"
KEEP_COUNT="${BACKUP_KEEP_COUNT:-14}"

fail() {
  echo "$1" >&2
  exit 1
}

if ! command -v sqlite3 >/dev/null 2>&1; then
  fail "sqlite3 CLI를 찾을 수 없습니다. 설치 후 다시 실행하세요: sudo apt install -y sqlite3"
fi

if ! command -v sha256sum >/dev/null 2>&1 && ! command -v shasum >/dev/null 2>&1; then
  fail "SHA-256 도구를 찾을 수 없습니다. coreutils의 sha256sum을 설치하세요."
fi

if [[ ! "$KEEP_COUNT" =~ ^[1-9][0-9]*$ ]]; then
  fail "BACKUP_KEEP_COUNT는 1 이상의 정수여야 합니다: $KEEP_COUNT"
fi

if [[ ! -f "$DB_PATH" ]]; then
  fail "백업할 DB 파일을 찾을 수 없습니다: $DB_PATH"
fi

if [[ "$DB_PATH" == *"'"* || "$BACKUP_DIR" == *"'"* ]]; then
  fail "SQLite .backup에서 안전하게 처리할 수 없는 작은따옴표가 경로에 포함되어 있습니다."
fi

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

timestamp="$(date -u +%Y%m%d-%H%M%S)"
backup_path="$BACKUP_DIR/prod-$timestamp.db"
suffix=1

while [[ -e "$backup_path" || -e "$backup_path.manifest" ]]; do
  backup_path="$BACKUP_DIR/prod-$timestamp-$suffix.db"
  suffix=$((suffix + 1))
done

manifest_path="$backup_path.manifest"
manifest_temp="$manifest_path.tmp.$$"
cleanup_failed_backup=true

cleanup() {
  rm -f -- "$manifest_temp"

  if [[ "$cleanup_failed_backup" == "true" ]]; then
    rm -f -- "$backup_path" "$manifest_path"
  fi
}

trap cleanup EXIT

sqlite3 "$DB_PATH" ".backup '$backup_path'"
chmod 600 "$backup_path"

# Verify the SQLite snapshot before it is admitted into the retained set.
REQUIRE_MANIFEST=false bash "$ROOT_DIR/scripts/verify-backup.sh" "$backup_path"

if command -v sha256sum >/dev/null 2>&1; then
  checksum="$(sha256sum "$backup_path" | awk '{print $1}')"
else
  checksum="$(shasum -a 256 "$backup_path" | awk '{print $1}')"
fi

size_bytes="$(wc -c < "$backup_path" | tr -d '[:space:]')"
created_at_utc="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
release_sha="${RELEASE_SHA:-}"

if [[ -z "$release_sha" ]] && command -v git >/dev/null 2>&1; then
  release_sha="$(git -C "$ROOT_DIR" rev-parse HEAD 2>/dev/null || true)"
fi

release_sha="${release_sha:-unknown}"
migration_count="unknown"
latest_migration="unknown"
migration_table_exists="$(sqlite3 -batch -noheader "$backup_path" \
  "SELECT count(*) FROM sqlite_master WHERE type='table' AND name='_prisma_migrations';")"

if [[ "$migration_table_exists" == "1" ]]; then
  migration_count="$(sqlite3 -batch -noheader "$backup_path" \
    "SELECT count(*) FROM \"_prisma_migrations\" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;")"
  latest_migration="$(sqlite3 -batch -noheader "$backup_path" \
    "SELECT migration_name FROM \"_prisma_migrations\" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY finished_at DESC LIMIT 1;")"
  latest_migration="${latest_migration:-none}"
fi

sanitize_manifest_value() {
  local value="$1"
  value="${value//$'\r'/ }"
  value="${value//$'\n'/ }"
  printf '%s' "${value:0:200}"
}

{
  echo "manifest_version=1"
  echo "created_at_utc=$(sanitize_manifest_value "$created_at_utc")"
  echo "backup_file=$(sanitize_manifest_value "$(basename "$backup_path")")"
  echo "source_db_file=$(sanitize_manifest_value "$(basename "$DB_PATH")")"
  echo "sha256=$(sanitize_manifest_value "$checksum")"
  echo "size_bytes=$(sanitize_manifest_value "$size_bytes")"
  echo "integrity_check=ok"
  echo "foreign_key_violations=0"
  echo "release_sha=$(sanitize_manifest_value "$release_sha")"
  echo "migration_count=$(sanitize_manifest_value "$migration_count")"
  echo "latest_migration=$(sanitize_manifest_value "$latest_migration")"
} > "$manifest_temp"

chmod 600 "$manifest_temp"
mv -- "$manifest_temp" "$manifest_path"

# Verify checksum and manifest binding as the final admission check.
REQUIRE_MANIFEST=true bash "$ROOT_DIR/scripts/verify-backup.sh" "$backup_path"
cleanup_failed_backup=false

mapfile -t backups < <(find "$BACKUP_DIR" -maxdepth 1 -type f -name "prod-*.db" | sort -r)

if (( ${#backups[@]} > KEEP_COUNT )); then
  for old_backup in "${backups[@]:$KEEP_COUNT}"; do
    rm -f -- "$old_backup" "$old_backup.manifest"
    echo "오래된 백업을 삭제했습니다: $old_backup"
  done
fi

trap - EXIT
echo "DB 백업을 생성하고 검증했습니다: $backup_path"
echo "백업 매니페스트: $manifest_path"
