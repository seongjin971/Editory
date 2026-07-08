#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DB_PATH="${DB_PATH:-"$ROOT_DIR/prisma/prod.db"}"
BACKUP_DIR="${BACKUP_DIR:-"$ROOT_DIR/backups"}"
KEEP_COUNT="${BACKUP_KEEP_COUNT:-14}"

if ! command -v sqlite3 >/dev/null 2>&1; then
  echo "sqlite3 CLI를 찾을 수 없습니다. 설치 후 다시 실행하세요: sudo apt install -y sqlite3" >&2
  exit 1
fi

if [[ ! -f "$DB_PATH" ]]; then
  echo "백업할 DB 파일을 찾을 수 없습니다: $DB_PATH" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"

timestamp="$(date +%Y%m%d-%H%M)"
backup_path="$BACKUP_DIR/prod-$timestamp.db"

sqlite3 "$DB_PATH" ".backup '$backup_path'"
echo "DB 백업을 생성했습니다: $backup_path"

mapfile -t backups < <(find "$BACKUP_DIR" -maxdepth 1 -type f -name "prod-*.db" | sort -r)

if (( ${#backups[@]} > KEEP_COUNT )); then
  for old_backup in "${backups[@]:$KEEP_COUNT}"; do
    rm -f "$old_backup"
    echo "오래된 백업을 삭제했습니다: $old_backup"
  done
fi
