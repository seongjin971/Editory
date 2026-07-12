# Editory 운영 런북

이 문서는 Cafe24/VPS, PM2, SQLite 운영을 기준으로 한 배포·백업·복원·롤백·기능 리콜 절차다. 운영 DB를 대상으로 `prisma migrate reset`, `prisma db push`, `prisma db seed`, 임의 SQL 수정, 검증되지 않은 DB 파일 복사를 실행하지 않는다.

> **가장 중요한 원칙:** 사용자가 새 릴리스에서 원고를 저장한 뒤에는 과거 DB 백업을 통째로 복원하지 않는다. 코드만 롤백하거나 기능을 리콜하고, DB는 forward-fix 또는 검토된 논리 복구를 사용한다. 과거 DB 전체 복원은 백업 이후의 모든 정상 저장을 지운다.

## 1. 운영 전제와 환경값

운영 `.env`에는 최소 다음 값을 명시한다.

```bash
DATABASE_URL="file:./prod.db?connection_limit=1"
RELEASE_SHA="<현재 배포한 40자리 Git SHA>"
STORY_ANALYZER_PROVIDER="mock"
OPENAI_TIMEOUT_MS="60000"
```

- `RELEASE_SHA`는 브랜치명이나 `latest`가 아니라 정확한 commit SHA다.
- `OPENAI_TIMEOUT_MS` 허용 범위는 1,000~300,000ms이며 범위 밖 값은 기본 60,000ms로 처리된다.
- `.env` 전체, `pm2 env`, API 키, 세션 비밀값을 로그나 이슈에 붙이지 않는다.
- 운영 명령은 저장소 루트에서 실행하고, 명령과 결과·시각·실행자·대상 SHA를 운영 변경 기록에 남긴다.

권장 디렉터리 권한:

```bash
chmod 600 .env prisma/prod.db
chmod 700 backups logs
```

## 2. 배포 전 읽기 전용 점검

```bash
git status --porcelain
git rev-parse HEAD
pm2 status editory
curl -fsS https://<도메인>/api/health
npx prisma migrate status
df -h .
```

중단 조건:

- 운영 working tree가 깨끗하지 않다.
- 현재 SHA와 운영 기록의 SHA가 다르다.
- health가 200이 아니거나 migration 상태가 불명확하다.
- DB·백업을 함께 보관할 여유 공간이 없다.
- 최근 검증된 백업이나 복원 drill 기록이 없다.

## 3. 안전한 in-place 배포 순서

현재 저장소는 release-directory/symlink 방식이 아니므로 파일을 교체하거나 `.next`를 빌드하는 동안 앱을 중지한다. 무중단 전환이 필요하면 별도 release 디렉터리와 공유 절대 DB 경로를 먼저 설계한다.

### 3.1 대상과 이전 릴리스 고정

```bash
TARGET_SHA=<검증할-정확한-commit-sha>
PREVIOUS_SHA=$(git rev-parse HEAD)
git fetch --prune origin
git cat-file -e "$TARGET_SHA^{commit}"
```

`git pull`만으로 배포하지 않는다. `TARGET_SHA`와 `PREVIOUS_SHA`를 변경 기록에 남긴다.

### 3.2 쓰기 중지와 pre-deploy 백업

사용자에게 유지보수 시간을 알리고 새 저장이 들어오지 않게 한 뒤 앱을 중지한다.

```bash
pm2 stop editory
export RELEASE_SHA="$PREVIOUS_SHA"
bash scripts/backup-db.sh
bash scripts/verify-backup.sh
```

백업 명령은 `prod-<UTC시각>.db`와 `.manifest`를 만들고 다음을 검증한다.

- `PRAGMA integrity_check` 결과 `ok`
- `PRAGMA foreign_key_check` 위반 0건
- SHA-256과 파일 크기
- 백업 당시 release SHA와 Prisma migration 요약

백업 또는 manifest 검증이 실패하면 배포를 중단하고 기존 SHA로 앱을 다시 시작한다.

### 3.3 코드 검증을 DB 변경보다 먼저 수행

```bash
git switch --detach "$TARGET_SHA"
export RELEASE_SHA="$TARGET_SHA"
npm ci
npm run lint
npm run build
```

운영 `.env`의 `RELEASE_SHA`도 같은 `TARGET_SHA`로 갱신한다. 빌드가 실패하면 migration을 실행하지 말고 `PREVIOUS_SHA`로 돌아가 빌드 후 앱을 재시작한다.

### 3.4 migration 적용

```bash
npx prisma migrate status
npm run prisma:deploy
npx prisma migrate status
```

- migration SQL과 아래 호환성 표를 사전에 검토한다.
- non-additive 변경은 이 절차로 바로 배포하지 않고 expand/contract 릴리스로 분리한다.
- migration 실패 시 앱을 계속 중지하고 5절로 이동한다.

### 3.5 시작과 smoke

```bash
pm2 restart editory --update-env
pm2 status editory
curl -fsS https://<도메인>/api/health
pm2 logs editory --lines 100 --nostream
```

운영 테스트 계정으로 다음을 최소 1회 확인한다.

1. 기존 프로젝트와 원고 열기
2. 테스트 챕터에 구분 가능한 짧은 문자열 저장
3. 새로고침 후 저장 내용 유지
4. 전체 TXT 내보내기
5. AI가 켜진 배포라면 짧은 챕터 1회 분석과 provider 배지 확인

배포 시각, 최초 사용자 쓰기 허용 시각, health 결과, smoke 원고 ID, `TARGET_SHA`를 기록한다. 최초 쓰기를 다시 허용한 뒤에는 pre-deploy DB 전체 복원으로 롤백하지 않는다.

## 4. 코드 롤백: DB는 되감지 않는다

적용 조건:

- 장애가 애플리케이션 코드/UI에 있고 DB 무결성은 정상이다.
- 아래 표에서 이전 코드가 현재 DB를 읽을 수 있다고 검증했다.
- 새 배포 이후 사용자 쓰기가 하나라도 있을 수 있다.

```bash
ROLLBACK_SHA=<이전-정상-commit-sha>
pm2 stop editory
git switch --detach "$ROLLBACK_SHA"
export RELEASE_SHA="$ROLLBACK_SHA"
npm ci
npm run lint
npm run build
# 여기서 prisma migrate deploy나 DB restore를 실행하지 않는다.
pm2 restart editory --update-env
curl -fsS https://<도메인>/api/health
```

운영 `.env`의 `RELEASE_SHA`도 `ROLLBACK_SHA`로 갱신한다. 기존 원고 열기·새 원고 저장·새로고침 smoke를 다시 수행한다.

이전 코드가 현재 DB와 호환되지 않는데 신규 쓰기가 이미 발생했다면:

1. 영향 기능을 리콜한다.
2. 쓰기를 계속 허용할지 유지보수 모드로 전환할지 결정한다.
3. 전체 DB 복원 대신 forward migration 또는 영향 행만 대상으로 한 검토된 복구를 준비한다.
4. 사용자 원고를 export하고 변경 범위를 대조한 뒤 실행한다.

## 5. additive migration 실패 복구

실패 직후 앱을 시작하지 않는다.

```bash
npx prisma migrate status
bash scripts/verify-backup.sh <pre-deploy-backup.db>
sqlite3 prisma/prod.db "PRAGMA integrity_check; PRAGMA foreign_key_check;"
```

금지 명령:

```text
prisma migrate reset
prisma db push
prisma db seed
SEED_FORCE=true ...
```

판단 순서:

1. migration이 전혀 시작되지 않았고 DB 검증이 정상이면 SQL/환경 문제를 수정한 뒤 같은 SHA에서 다시 검토한다.
2. 일부 statement가 적용되었으면 migration SQL과 `_prisma_migrations`를 읽어 실제 적용 범위를 확인한다.
3. 앱을 다시 열기 전이고 pre-deploy 백업 이후 신규 쓰기가 확실히 0건이면 7절의 검증 복원을 사용할 수 있다.
4. 신규 쓰기가 있거나 여부를 증명할 수 없으면 전체 복원을 금지하고 forward-fix한다.

`prisma migrate resolve --rolled-back <migration_name>` 또는 `--applied`는 DB의 실제 스키마가 해당 선언과 정확히 일치함을 별도 검증한 경우에만 사용한다. 단순히 오류 표시를 없애기 위해 실행하지 않는다.

## 6. migration 호환성 표

각 배포에서 이 표를 복사해 실제 테스트 결과를 기록한다. “대체로 호환”은 보장이 아니라 정적 SQL 검토 결과다.

| 변경 유형 | 새 코드 + 이전 DB | 이전 코드 + 새 DB | 배포/롤백 정책 |
|---|---|---|---|
| nullable/default 컬럼 추가 | 보통 불가 | 대체로 호환 | migration 후 이전 코드 smoke 필수 |
| 새 테이블/인덱스 추가 | 기능 사용 전에는 보통 불가 | 대체로 호환 | 코드 롤백 시 DB 유지 |
| 데이터 backfill | 코드에 따라 다름 | 의미 변화 가능 | 전후 count/checksum과 표본 검증 |
| NOT NULL 무기본값, rename, drop, type 변경 | 불가 | 불가 가능성 큼 | 한 번에 배포 금지, expand/contract |
| 관계/FK 삭제 동작 변경 | 코드에 따라 다름 | 데이터 삭제 위험 | 별도 복구 SQL과 drill 필수 |

현재 migration 정적 검토:

| Migration | 성격 | 이전 코드 + 적용 후 DB | 주의점 |
|---|---|---|---|
| `20260519155530_add_rich_editor_fields` | nullable 컬럼 3개 추가 | 대체로 호환 | 실제 구 릴리스 smoke 필요 |
| `20260520084008_add_character_concepts` | 새 테이블/인덱스 | 대체로 호환 | 새 기능만 새 테이블 의존 |
| `20260522124030_add_user_auth` | User 테이블 추가 | 코드 버전에 따라 다름 | 인증 이전 릴리스는 별도 검증 |
| `20260611142631_add_relationship_map_json` | nullable 컬럼 추가 | 대체로 호환 | JSON 형식은 앱 검증 필요 |
| `20260614150000_add_project_owner` | nullable FK + 소유자 backfill | 구조상 대체로 호환 | 기존 프로젝트가 가장 오래된 계정으로 귀속되는 의미 변화 |
| `20260709120000_add_analysis_run_provider` | 기본값 있는 컬럼 + backfill | 대체로 호환 | 과거 provider 추론 정확도 표본 검증 |

## 7. 검증된 DB 복원

### 7.1 운영 복원 허용 조건

- 앱이 중지되어 있다.
- 대상 백업과 manifest 검증이 성공했다.
- 시작할 코드 SHA와 manifest의 `release_sha`가 일치한다.
- 백업 이후 보존해야 할 신규 쓰기가 없음을 증명했다.
- 복원 결정과 데이터 손실 범위를 운영자가 승인했다.

```bash
pm2 stop editory
BACKUP=<검증된-prod-백업.db>
BACKUP_SHA=$(awk -F= '$1=="release_sha" {print $2}' "$BACKUP.manifest")

APP_IS_STOPPED=true \
RESTORE_CONFIRM=I_UNDERSTAND_THIS_REPLACES_THE_DATABASE \
EXPECTED_RELEASE_SHA="$BACKUP_SHA" \
bash scripts/restore-db.sh "$BACKUP"
```

복원 스크립트는 다음 가드를 적용한다.

- manifest, SHA-256, SQLite integrity/FK 검증
- PM2 실행 상태 확인
- 현재 DB의 `pre-restore-<시각>.db` 안전 스냅샷
- 같은 디렉터리의 staging DB 재검증 후 교체
- stale WAL/SHM/journal을 안전 스냅샷 옆으로 이동
- 복원 후 SHA-256과 SQLite 재검증

이후 manifest와 일치하는 코드로 전환한다. 복원한 DB보다 새로운 코드를 시작해야 한다면 필요한 migration을 별도 검토한 뒤 적용한다.

```bash
git switch --detach "$BACKUP_SHA"
export RELEASE_SHA="$BACKUP_SHA"
npm ci
npm run build
npx prisma migrate status
pm2 restart editory --update-env
curl -fsS https://<도메인>/api/health
```

### 7.2 복원 drill

운영 DB를 대상으로 drill하지 않는다. 스크립트도 `RESTORE_DRILL=true`에서 기본 `prisma/prod.db`를 거부한다.

```bash
BACKUP=<검증할-prod-백업.db>
DRILL_DIR=$(mktemp -d)
sqlite3 "$DRILL_DIR/current.db" "CREATE TABLE drill_marker(id INTEGER PRIMARY KEY);"
BACKUP_SHA=$(awk -F= '$1=="release_sha" {print $2}' "$BACKUP.manifest")

RESTORE_DRILL=true \
DB_PATH="$DRILL_DIR/current.db" \
BACKUP_DIR="$DRILL_DIR/safety" \
RESTORE_CONFIRM=I_UNDERSTAND_THIS_REPLACES_THE_DATABASE \
EXPECTED_RELEASE_SHA="$BACKUP_SHA" \
bash scripts/restore-db.sh "$BACKUP"

sqlite3 "$DRILL_DIR/current.db" "PRAGMA integrity_check; PRAGMA foreign_key_check;"
DATABASE_URL="file:$DRILL_DIR/current.db?connection_limit=1" npx prisma migrate status
```

프로젝트·원고·사용자 수와 선택한 테스트 원고의 길이/checksum을 운영 기록의 기대값과 비교한다. drill 종료 후 임시 디렉터리는 경로를 다시 확인하고 수동 삭제한다.

## 8. 기능 리콜

리콜은 DB 복원이 아니다. 문제가 있는 기능만 막고 원고 저장·열기·내보내기는 계속 동작해야 한다.

### 8.1 외부 OpenAI 즉시 중단

운영 `.env`에서 다음 값을 변경한다.

```bash
STORY_ANALYZER_PROVIDER="mock"
```

```bash
pm2 restart editory --update-env
pm2 logs editory --lines 100 --nostream
```

이 설정은 외부 OpenAI 호출을 중단하고 local mock 분석을 사용한다. 기존 원고 저장은 분석 provider와 독립적으로 유지되어야 한다.

### 8.2 기존 build-time UI 플래그

다음 플래그는 `NEXT_PUBLIC_*`이므로 변경 후 재빌드가 필요하며 즉시 runtime 토글이 아니다.

```bash
NEXT_PUBLIC_RELATIONSHIP_EDITOR_V2="false"
NEXT_PUBLIC_WRITE_REDESIGN="false"
NEXT_PUBLIC_FOCUS_MVP="false"
```

`.env`를 변경한 뒤:

```bash
npm run build
pm2 restart editory --update-env
```

원고 열기·저장·새로고침·내보내기 smoke를 수행한다.

### 8.3 향후 runtime kill switch 자리표시자

아래 이름은 운영 요구사항을 위한 예약안이며 현재 코드가 구현하지 않았으므로 설정만 추가해도 효과가 없다.

```text
FEATURE_AI_ANALYSIS=false
FEATURE_WORD_IMPORT=false
FEATURE_RELATIONSHIP_GENERATION=false
```

구현 시 서버측에서 기본 실패-폐쇄 동작, 관리자 상태 표시, 변경 이력, 저장 경로 독립성을 함께 검증한다.

### 8.4 리콜 기록

다음을 운영 변경 기록에 남긴다.

- 실행 시각과 실행자
- release SHA
- 기능명과 이전/이후 값
- 장애 코드와 영향 시작 시각
- 영향받은 project/manuscript/analysis run ID 목록
- 저장 기능 정상 여부
- 해제 시각과 해제 후 smoke 결과

원고 본문, AI 프롬프트, 비밀번호, API 키, 세션 토큰은 기록하지 않는다.

## 9. 모니터링과 로그

### 9.1 운영자가 확인할 명령

```bash
curl -fsS https://<도메인>/api/health
pm2 status editory
pm2 logs editory --lines 200 --nostream
git rev-parse HEAD
npx prisma migrate status
bash scripts/verify-backup.sh
sqlite3 prisma/prod.db "PRAGMA integrity_check; PRAGMA foreign_key_check;"
df -h .
stat -c '%a %U:%G %n' .env prisma/prod.db backups
grep -E '^(RELEASE_SHA|STORY_ANALYZER_PROVIDER|OPENAI_TIMEOUT_MS|NEXT_PUBLIC_RELATIONSHIP_EDITOR_V2|NEXT_PUBLIC_WRITE_REDESIGN|NEXT_PUBLIC_FOCUS_MVP)=' .env
```

마지막 `grep`처럼 안전하다고 검토한 키만 허용 목록으로 출력한다. `.env` 전체를 출력하지 않는다.

### 9.2 구조화 로그 필드

AI 운영 로그는 JSON 한 줄이며 허용 목록 필드만 사용한다.

```text
timestamp, event, level, outcome, provider, model, durationMs,
timeoutMs, errorCode, httpStatus, providerRequestId, fallbackProvider,
releaseSha
```

`src/lib/operational-log.ts`는 message, error 객체, prompt, manuscript, 임의 metadata 필드를 받지 않는다. 원고/프롬프트/비밀값을 로그에 추가하지 않는다.

관찰할 이벤트:

- `ai.analysis.request`: started/succeeded/failed
- `ai.analysis.fallback`: degraded
- `errorCode=timeout`, `http_429`, `http_5xx`, `network_error`, 응답 파싱/스키마 오류

추가 구현이 필요한 운영 이벤트:

- 원고 저장 성공/실패/지연
- 충돌 감지와 복원
- backup/restore/migration/deploy/rollback/recall
- 사용자별 마지막 정상 저장 시각

모든 이벤트에 가능한 경우 request ID, user/project/manuscript ID, release SHA, 오류 코드, duration을 기록하되 본문은 기록하지 않는다.

### 9.3 알림 기준

- `/api/health` 2회 연속 503
- 5분 내 원고 저장 실패 1건 이상 또는 SQLite busy 발생
- AI timeout/5xx 급증
- backup/manifest 검증 실패 또는 예정된 cron 백업 누락
- PM2 restart loop 또는 메모리 재시작
- migration/restore/rollback/recall 실패

## 10. 정기 운영 체크

매일:

```bash
crontab -l
bash scripts/verify-backup.sh
df -h .
```

매주:

- 최근 백업을 서버 밖의 보호된 저장소로 복제하고 checksum을 대조한다.
- PM2 restart, 저장 실패, AI fallback 로그를 검토한다.
- 운영 release SHA와 변경 기록을 대조한다.

매월 또는 중요한 migration 전:

- 7.2 복원 drill 수행
- 이전 코드 + 최신 DB 호환 smoke 수행
- 선택한 사용자/프로젝트/원고 count와 checksum 비교
- RPO/RTO 실측값과 drill 결과 기록

## 11. 장애 시 우선순위

1. 원고 쓰기 경로 보존 여부 확인
2. 문제 기능 리콜
3. 신규 쓰기 발생 여부와 마지막 정상 저장 시각 고정
4. 현재 DB와 백업을 각각 검증
5. 코드 롤백 가능하면 DB 유지
6. DB 복원이 필요한 경우 데이터 손실 범위 승인
7. 조치 후 기존/신규 원고 저장·새로고침·export 검증
8. release SHA, 기능 상태, 조치 결과 기록

