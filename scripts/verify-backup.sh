#!/usr/bin/env bash
set -euo pipefail

umask 077

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-"$ROOT_DIR/backups"}"
REQUIRE_MANIFEST="${REQUIRE_MANIFEST:-true}"

fail() {
  echo "$1" >&2
  exit 1
}

if (( $# > 1 )); then
  fail "사용법: bash scripts/verify-backup.sh [backup.db]"
fi

backup_path="${1:-}"

if [[ -z "$backup_path" ]]; then
  backup_path="$(find "$BACKUP_DIR" -maxdepth 1 -type f -name 'prod-*.db' | sort -r | head -n 1)"
fi

if [[ -z "$backup_path" || ! -f "$backup_path" ]]; then
  fail "검증할 백업 DB를 찾을 수 없습니다: ${backup_path:-<latest>}"
fi

if [[ -L "$backup_path" ]]; then
  fail "심볼릭 링크 백업은 검증하지 않습니다: $backup_path"
fi

if [[ "$REQUIRE_MANIFEST" != "true" && "$REQUIRE_MANIFEST" != "false" ]]; then
  fail "REQUIRE_MANIFEST는 true 또는 false여야 합니다."
fi

if ! command -v sqlite3 >/dev/null 2>&1; then
  fail "sqlite3 CLI를 찾을 수 없습니다. 설치 후 다시 실행하세요: sudo apt install -y sqlite3"
fi

if ! command -v sha256sum >/dev/null 2>&1 && ! command -v shasum >/dev/null 2>&1; then
  fail "SHA-256 도구를 찾을 수 없습니다. coreutils의 sha256sum을 설치하세요."
fi

size_bytes="$(wc -c < "$backup_path" | tr -d '[:space:]')"

if [[ -z "$size_bytes" || "$size_bytes" == "0" ]]; then
  fail "백업 DB가 비어 있습니다: $backup_path"
fi

integrity_result="$(sqlite3 -batch -noheader "$backup_path" "PRAGMA integrity_check;")"

if [[ "$integrity_result" != "ok" ]]; then
  fail "SQLite integrity_check가 실패했습니다: $(basename "$backup_path")"
fi

foreign_key_result="$(sqlite3 -batch -noheader "$backup_path" "PRAGMA foreign_key_check;")"

if [[ -n "$foreign_key_result" ]]; then
  foreign_key_count="$(printf '%s\n' "$foreign_key_result" | wc -l | tr -d '[:space:]')"
  fail "SQLite foreign_key_check가 실패했습니다. 위반 행 수: $foreign_key_count"
fi

if command -v sha256sum >/dev/null 2>&1; then
  checksum="$(sha256sum "$backup_path" | awk '{print $1}')"
else
  checksum="$(shasum -a 256 "$backup_path" | awk '{print $1}')"
fi

manifest_path="$backup_path.manifest"

read_manifest_value() {
  local key="$1"
  awk -F= -v requested_key="$key" \
    '$1 == requested_key { sub(/^[^=]*=/, ""); print; exit }' "$manifest_path"
}

if [[ -f "$manifest_path" ]]; then
  manifest_version="$(read_manifest_value manifest_version)"
  manifest_file="$(read_manifest_value backup_file)"
  manifest_checksum="$(read_manifest_value sha256)"
  manifest_size="$(read_manifest_value size_bytes)"
  manifest_integrity="$(read_manifest_value integrity_check)"
  manifest_foreign_keys="$(read_manifest_value foreign_key_violations)"

  [[ "$manifest_version" == "1" ]] || fail "지원하지 않는 백업 매니페스트 버전입니다."
  [[ "$manifest_file" == "$(basename "$backup_path")" ]] || fail "매니페스트의 백업 파일명이 일치하지 않습니다."
  [[ "$manifest_checksum" == "$checksum" ]] || fail "백업 SHA-256이 매니페스트와 일치하지 않습니다."
  [[ "$manifest_size" == "$size_bytes" ]] || fail "백업 크기가 매니페스트와 일치하지 않습니다."
  [[ "$manifest_integrity" == "ok" ]] || fail "매니페스트에 정상 integrity_check 결과가 없습니다."
  [[ "$manifest_foreign_keys" == "0" ]] || fail "매니페스트에 FK 위반 없음이 기록되지 않았습니다."
elif [[ "$REQUIRE_MANIFEST" == "true" ]]; then
  fail "백업 매니페스트가 없습니다: $manifest_path"
fi

echo "백업 검증 성공: $(basename "$backup_path") sha256=$checksum size_bytes=$size_bytes"
