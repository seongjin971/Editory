# Editory 10인 테스터 대비 — Codex 작업 계획

> **최신 현황은 [../handoff.md](../handoff.md)를 참조하세요.** 아래 "현재 상태 요약"은 2026-07-09 기준이며, 이후 Phase 1~5의 상당수가 구현 완료되어 일부 서술이 낡았습니다. 이 문서는 단계별 계획의 원본 기록으로 남겨 둡니다.

이 문서는 10명의 작가 테스터를 받기 전에 Codex가 순서대로 처리할 작업 계획입니다. 각 태스크는 독립 커밋 1개를 목표로 하며, 완료 기준과 검증 방법을 포함합니다.

## 현재 상태 요약 (2026-07-09 기준 코드 조사 결과)

이미 잘 되어 있는 것:

- 초대 코드 기반 가입(`/signup`), 계정별 프로젝트 분리. 데이터 접근은 `src/lib/data.ts`와 `src/lib/project-access.ts`의 `requireOwnedProject()`가 일관되게 소유권을 검증함.
- `/admin` 계정 관리(생성/비밀번호 재설정/삭제), `requireAdmin()` 보호 확인됨.
- 세션 토큰은 HMAC 서명 + `SESSION_SECRET` 32자 미만이면 기동 실패. httpOnly 쿠키.
- OpenAI 비용 안전장치: 기본 `chapter` 스코프, 실행 전 확인창, Mock fallback, 스모크 테스트 스크립트.
- Cafe24 이지업 배포 런북(`DEPLOY_CAFE24.md`), PM2 설정, 테스터 QA 체크리스트(`TESTER_QA.md`).

10인 테스트 전에 반드시 메워야 할 구멍:

1. **`prisma/seed.ts`가 파괴적** — `project.deleteMany()`로 전체 프로젝트를 지움. 운영 서버에서 실수로 실행하면 테스터 원고 전부 삭제. 코드 수준 가드 없음.
2. **SQLite 동시 쓰기 대비 없음** — WAL/`busy_timeout` 설정이 어디에도 없음. 10명이 동시에 자동 저장하면 `SQLITE_BUSY` 에러로 저장 실패 가능.
3. **백업 없음** — `prod.db` 자동 백업 스크립트/크론 없음.
4. **로그인/가입 rate limit 없음** — 초대 코드와 비밀번호를 무제한 대입 가능.
5. **OpenAI 분석 서버측 쿼터 없음** — 확인창은 클라이언트뿐. 테스터가 반복 클릭하면 예산 소진.
6. **세션 24시간 고정 + 만료 시 자동 저장 실패 처리 불명확** — 장시간 집필 중 세션이 끊기면 원고 유실 위험.
7. **헬스체크 엔드포인트 없음** — 서버 다운을 테스터 제보로만 알게 됨.

---

## 작업 원칙 (모든 태스크 공통)

- `.env`, `prisma/prod.db`, `prisma/dev.db`는 절대 커밋하지 않는다 (.gitignore에 이미 등록됨).
- Prisma 스키마 변경은 명시된 태스크(4.3 피드백, 선택)에서만 한다. 관계도 JSON 스키마·저장 포맷·서버 액션 시그니처는 변경하지 않는다 (README 요구사항).
- 각 태스크 완료 후 `npm run lint && npm run build`가 통과해야 한다.
- 에러 메시지는 기존 톤에 맞춰 한국어로 작성한다.
- 운영 서버는 PM2 단일 인스턴스(fork 모드) 전제이므로 in-memory 상태(rate limit 카운터 등)를 사용해도 된다. 이 전제를 코드 주석이 아닌 이 문서 기준으로 유지한다.

---

## Phase 1 — 데이터 안전 (P0, 가장 먼저)

### Task 1.1 seed 스크립트 운영 가드

- **파일**: `prisma/seed.ts`
- **문제**: `prisma.project.deleteMany()` + tester 외 전체 유저 삭제. 운영 DB에서 실행되면 복구 불가.
- **구현**:
  - 스크립트 시작 시 가드 추가: `NODE_ENV === "production"` 이거나 `DATABASE_URL`에 `prod`가 포함되면, `SEED_FORCE=true` 환경변수가 없는 한 에러 메시지를 출력하고 `process.exit(1)`.
  - 에러 메시지에 "운영 DB로 보입니다. 정말 실행하려면 SEED_FORCE=true를 설정하세요"를 명시.
- **완료 기준**: `DATABASE_URL="file:./prod.db" npx prisma db seed`가 데이터를 건드리지 않고 즉시 실패. dev.db 대상 실행은 기존과 동일하게 동작.

### Task 1.2 SQLite WAL + busy_timeout + 단일 커넥션

- **파일**: `src/lib/prisma.ts`, `DEPLOY_CAFE24.md`, `README.md`(env 예시)
- **구현**:
  - `src/lib/prisma.ts`에서 클라이언트 생성 직후 1회 실행: `PRAGMA journal_mode=WAL;`(DB 파일에 영구 저장됨), `PRAGMA busy_timeout=5000;`.
  - `busy_timeout`은 커넥션 단위 설정이므로 커넥션 풀이 여러 개면 적용이 새 커넥션에 안 미친다. `DATABASE_URL`에 `?connection_limit=1`을 붙여 쓰기 직렬화를 권장하고, `DEPLOY_CAFE24.md`와 `.env.production.example`의 예시를 `file:./prod.db?connection_limit=1`로 갱신.
  - PRAGMA 실행 실패는 앱 기동을 막지 말고 콘솔 경고만 남긴다.
- **완료 기준**: 로컬에서 `npm run dev` 후 dev.db에 `-wal` 파일이 생기는지 확인. 간단한 동시 쓰기 스크립트(아래 Task 5.2)에서 저장 실패 0건.

### Task 1.3 DB 백업 스크립트 + 크론 안내

- **파일**: 신규 `scripts/backup-db.sh`, `DEPLOY_CAFE24.md`에 섹션 추가
- **구현**:
  - bash 스크립트: `sqlite3 prisma/prod.db ".backup 'backups/prod-$(date +%Y%m%d-%H%M).db'"` 방식 (WAL 모드에서도 일관된 스냅샷 보장). `sqlite3` CLI가 없으면 설치 안내(`sudo apt install -y sqlite3`)를 스크립트 에러 메시지로 출력.
  - 보관 개수 제한: 최근 14개만 남기고 오래된 백업 삭제.
  - `backups/`를 `.gitignore`에 추가.
  - `DEPLOY_CAFE24.md`에 크론 등록 예시 추가: `0 4 * * * cd /path/to/Editory && bash scripts/backup-db.sh`.
- **완료 기준**: 로컬 Git Bash 또는 서버에서 스크립트 실행 시 백업 파일 생성, 15개째부터 오래된 것 삭제 확인.

---

## Phase 2 — 인증·세션 보강 (P0~P1)

### Task 2.1 로그인/가입 rate limit

- **파일**: 신규 `src/lib/rate-limit.ts`, `src/app/login/actions.ts`, `src/app/signup/actions.ts`
- **구현**:
  - in-memory 슬라이딩 윈도우 리미터 (Map 기반, 단일 인스턴스 전제).
  - 키: `headers()`의 `x-forwarded-for` 첫 IP + 이메일. Apache 리버스 프록시 뒤이므로 `x-forwarded-for`가 채워짐. 없으면 이메일만 사용.
  - 정책: 로그인 10회/10분, 가입(초대 코드 검증 포함) 5회/10분. 초과 시 "잠시 후 다시 시도해 주세요." 반환.
  - 오래된 엔트리는 접근 시 정리(별도 타이머 불필요).
- **완료 기준**: 로그인 화면에서 잘못된 비밀번호 11회 연속 시도 시 차단 메시지 확인. 성공 로그인은 카운터에 영향받지 않고 즉시 가능(윈도 만료 후).

### Task 2.2 세션 연장 + 자동 저장 만료 대응

- **파일**: `src/lib/session-token.ts`, `src/lib/auth.ts`, `src/components/writing-workspace.tsx` (및 저장 상태 관련 컴포넌트)
- **문제**: 세션이 24시간 고정 만료. 집필 중 만료되면 자동 저장 서버 액션이 `redirect("/login")`을 던지는데, 클라이언트에서 이 실패가 어떻게 보이는지 불명확 — 원고 유실 가능.
- **구현** (조사 → 수정 순서):
  1. 먼저 현재 자동 저장 실패 경로를 실제로 확인한다: 세션 쿠키를 지운 상태에서 저장을 트리거해 어떤 동작이 일어나는지 기록.
  2. `SESSION_MAX_AGE_SECONDS`를 7일로 연장.
  3. 슬라이딩 갱신: `requireUser()` 성공 시 만료가 24시간 미만 남았으면 쿠키 재발급. (Next.js에서 페이지 렌더 중 쿠키 설정이 제한되므로, 서버 액션 경유 시에만 갱신하는 방식도 허용.)
  4. 쓰기 화면 자동 저장 실패 시: 저장 상태 배지에 "로그인이 만료되었습니다. 원고를 복사해 두고 다시 로그인해 주세요." 표시 + 마지막 입력 내용을 `localStorage`에 임시 보관(프로젝트/챕터 키 기준, 재로그인 후 복원 안내 배너).
- **완료 기준**: 쿠키 삭제 후 타이핑 → 에러 배지 노출 + localStorage 백업 저장 확인. 재로그인 후 복원 안내가 뜨고 복원 동작 확인.

---

## Phase 3 — OpenAI 비용 통제 (P0)

### Task 3.1 서버측 분석 쿼터

- **파일**: `src/app/actions.ts`의 `runProjectAnalysis`/`runChapterAnalysis` 진입점(정확한 함수는 코드 확인), 신규 `src/lib/analysis/quota.ts`
- **구현**:
  - OpenAI가 실제로 사용될 때만(`shouldUseOpenAI` 로직과 동일 조건) 쿼터를 검사. Mock 분석은 무제한.
  - 쿼터 데이터는 기존 `AnalysisRun` 테이블 재사용: `AnalysisRun`을 `project.ownerId`로 조인해 오늘(서버 로컬 자정 기준) 생성된 completed/failed 런 수를 계산. 새 테이블 불필요.
  - 환경변수: `ANALYSIS_DAILY_LIMIT_PER_USER` (기본 10), `ANALYSIS_DAILY_LIMIT_GLOBAL` (기본 40). `0`이면 무제한.
  - 초과 시 분석을 실행하지 않고 사용자에게 한국어 안내 반환: "오늘 사용할 수 있는 AI 분석 횟수를 모두 사용했습니다. 내일 다시 시도해 주세요." 워크스페이스와 분석 페이지 양쪽 UI에서 이 메시지가 보이는지 확인.
  - `.env.example` / `.env.production.example` / `README.md`에 새 변수 문서화.
- **완료 기준**: 한도를 1로 설정하고 분석 2회 실행 시 두 번째가 차단되고 안내 문구가 UI에 표시됨. Mock 모드에서는 제한 없음.

### Task 3.2 admin 사용량 가시화

- **파일**: `src/app/admin/page.tsx` (+ 필요 시 `src/lib/data.ts`에 조회 함수 추가)
- **구현**: 계정 목록 테이블에 컬럼 추가 — 프로젝트 수, 오늘 분석 실행 수, 누적 분석 실행 수, 마지막 활동(가장 최근 manuscript/analysisRun `updatedAt`/`createdAt`). 읽기 전용, 쿼리는 계정당 1~2개로 묶기(N+1 지양, groupBy 활용).
- **완료 기준**: `/admin`에서 각 테스터의 사용량이 보이고 페이지 로드가 눈에 띄게 느려지지 않음.

---

## Phase 4 — 운영 안정성 (P1)

### Task 4.1 헬스체크 엔드포인트

- **파일**: 신규 `src/app/api/health/route.ts`
- **구현**: `GET /api/health` → `prisma.$queryRaw`SELECT 1`` 성공 시 `{ ok: true }` 200, 실패 시 503. 인증 불필요, 캐시 금지(`dynamic = "force-dynamic"`).
- **완료 기준**: `curl http://localhost:3000/api/health`가 200 반환. `DEPLOY_CAFE24.md`에 UptimeRobot 등 외부 모니터링 연결 안내 한 단락 추가.

### Task 4.2 PM2 설정 보강

- **파일**: `ecosystem.config.cjs`
- **구현**: `max_memory_restart: "700M"` (1GB RAM 서버 전제), `instances: 1` 명시, `autorestart: true`, `max_restarts`와 `restart_delay` 지정, 로그 파일 경로 지정(`logs/` 디렉터리, .gitignore 추가). `pm2 install pm2-logrotate` 안내를 `DEPLOY_CAFE24.md`에 추가.
- **완료 기준**: 설정 파일 문법 검증(`node -e "require('./ecosystem.config.cjs')"`), 문서 갱신.

### Task 4.3 (선택) 인앱 피드백

10명 규모면 카카오톡/폼 링크로도 충분하므로 선택 사항. 구현한다면:

- **파일**: `prisma/schema.prisma`에 `Feedback` 모델(id, userId, path, message(1000자 제한), createdAt) + 마이그레이션, 워크스페이스 네비게이션에 "피드백 보내기" 버튼 + 모달, `/admin`에 최신 피드백 목록.
- **완료 기준**: 테스터 계정으로 피드백 제출 → admin에서 확인. 마이그레이션이 기존 데이터에 영향 없음.

---

## Phase 5 — 검증 및 배포 리허설

### Task 5.1 정적 검증

- `npm run lint && npm run build` 통과 (모든 Phase 완료 후 최종 1회 포함).

### Task 5.2 동시성 스모크 스크립트

- **파일**: 신규 `scripts/concurrency-smoke.ts`
- **구현**: Prisma로 유저 10명 × 각자 프로젝트/원고에 대해 병렬로 30초간 반복 update를 실행하고 실패 건수를 출력하는 스크립트 (HTTP 대신 DB 직접 접근으로 충분 — 목적은 SQLITE_BUSY 검증). dev.db 대상, 실행 후 생성 데이터 정리.
- **완료 기준**: 실패 0건. 실패 발생 시 Task 1.2 설정을 재점검.

### Task 5.3 수동 QA 리허설

- `TESTER_QA.md`의 10개 흐름을 tester 계정으로 1회 완주하고, 발견된 문제를 이 문서 하단 "리허설 발견 사항" 섹션에 기록.
- 초대 코드 가입 → 프로젝트 생성 → Word 가져오기 → 자동 저장 → 분석(Mock) → 분석(OpenAI, 1회만) → 로그아웃/재로그인 순서 포함.

---

## 운영자 체크리스트 (코드 작업 아님 — 배포 당일 Brian이 직접)

Codex 작업 범위가 아니므로 코드에 넣지 말 것:

- [ ] OpenAI 대시보드에서 프로젝트 API 키에 **월 예산 한도** 설정 (예: $10)
- [ ] `.env`: `SESSION_SECRET` 새 랜덤 값, `TESTER_SIGNUP_INVITE_CODE` 새 코드, `ANALYSIS_DAILY_LIMIT_*` 값 결정
- [ ] `NEXT_PUBLIC_SITE_URL="https://도메인"`, `SESSION_COOKIE_SECURE="true"` (HTTPS 적용 후)
- [ ] `npm run deploy:update` → `pm2 restart editory` → `/api/health` 200 확인
- [ ] 백업 크론 등록 확인 (`crontab -l`)
- [ ] 테스터 10명에게 전달: 접속 링크 + 초대 코드 + `TESTER_QA.md` 요약 + 피드백 채널
- [ ] 모집 마감 후 `TESTER_SIGNUP_INVITE_CODE` 변경 + 재시작으로 코드 만료

## 리허설 발견 사항

(Task 5.3 진행 시 기록)
