# AGENTS.md

Editory에서 작업하는 AI 에이전트(Codex, Claude 등)가 지켜야 할 규칙입니다.
상세 배경은 각 항목이 가리키는 문서를 따르고, 이 문서와 개별 문서가 충돌하면 임의로 정하지 말고 사람에게 확인하세요.

## 0. 우선순위

1. 지금 무엇을 하는 중인지: [handoff.md](./handoff.md)를 **먼저** 읽는다.
2. 장기 프로젝트 정보(설치/실행/환경변수/구조): [README.md](./README.md).
3. 운영·배포·마이그레이션·롤백의 최종 기준: [docs/OPERATIONS_RUNBOOK.md](./docs/OPERATIONS_RUNBOOK.md).

## 1. 작업 전 확인

- `handoff.md`로 현재 상태와 "변경 금지 영역"을 파악한다.
- `git status` / `git log`로 미커밋 변경을 확인한다. 커밋 author는 `Codex`이며 AI는 `Co-Authored-By` 트레일러로 표기한다.
- Node는 PATH에 없다. 포터블 경로: `C:\Users\brian\Dev\tools\node\node-v24.18.0-win-x64`.
- 사용자의 `next dev` 서버가 3000 포트에 상시 실행 중이다. **죽이지 말 것**(HMR로 변경이 반영된다). 런타임 확인은 이 서버를 쓴다.

## 2. 코딩 규칙

- TypeScript strict. `npm run typecheck`와 `npm run lint`를 통과 상태로 유지한다.
- 서버 전용 모듈은 파일 최상단에 `import "server-only"`를 둔다(예: `src/lib/data.ts`, `src/lib/project-access.ts`).
- 기존 파일의 네이밍·주석 밀도·패턴을 따른다. 주석은 코드로 드러나지 않는 제약만 남긴다.
- 사용자용 문자열·문서는 한국어로 작성한다.

## 3. 파일·폴더 구조 규칙

- `src/app/` — Next.js App Router 라우트와 서버 액션(`actions.ts`). 인증 화면은 `login/` `signup/`, 관리자 화면은 `admin/`.
- `src/components/` — UI 컴포넌트(`editor/` `relationship/` `voice/` `settings/`).
- `src/lib/` — 도메인 로직. 보안·인증(`auth` `session-token` `project-access` `rate-limit` `password-policy` `safe-secret` `admin-auth`), 영속화(`data` `manuscript-persistence` `manuscript-draft-recovery` `manuscript-version-retention`), 분석(`analysis/`), 운영(`operational-*`), 플래그·기타(`feature-flags` `base-path` `validation` `word-import`).
- `prisma/` — `schema.prisma` + `migrations/`. `scripts/` — 운영 CLI. `tests/` — `tsx --test`.
- 새 파일은 위 관례에 맞춰 배치한다. 새 최상위 폴더를 임의로 만들지 않는다.

## 4. 테스트·검증 절차

- 작업 완료 전 필수: `npm run check`(= typecheck + lint + test + build).
- 빠른 확인: `npm run test`(tsx `--test`, 현재 19개).
- 보안·안정성에 닿는 변경은 해당 테스트(`tests/security.test.ts`, `tests/stability.test.ts`, `tests/version-retention.test.ts`)를 갱신하거나 추가한다.

## 5. 기존 UI/UX·아키텍처 보존 규칙

- 큰 기능의 롤백 경로는 **빌드타임 피처 플래그**로 확보한다(`src/lib/feature-flags.ts`: `FOCUS_MVP`, `RELATIONSHIP_EDITOR_V2`, `WRITE_REDESIGN`). 신규 대형 기능도 이 패턴을 권장한다.
- **모든 서버 액션은 스스로 인증(`requireUser`)·소유권(`requireOwnedProject` / `findOwned*`)을 검증한다.** 미들웨어(`src/proxy.ts`)는 서버 액션을 게이트하지 않는다(Next 표준). 이 규칙은 깨지 말 것.
- 원고 저장은 낙관적 락(`baseRevision`) + 드래프트 복구 경계로 동작한다. `manuscript-persistence.ts`의 멱등성/replay 로직을 함부로 바꾸지 않는다.
- 인물 관계도 JSON 스키마·저장 포맷·자동저장 동작은 변경하지 않는다.

## 6. 데이터베이스·마이그레이션 규칙

- **additive-only.** 컬럼/테이블 삭제·이름변경·타입 축소를 하지 않는다. 배포는 코드 → 검증 → migration 순서이며, DB는 코드와 함께 되감지 않는다(상세: `docs/OPERATIONS_RUNBOOK.md` §4~6, 호환성 표 §6).
- 스키마 변경: `prisma/schema.prisma` 수정 후 개발 환경은 `npm run prisma:migrate`. 운영은 `prisma migrate deploy`(= `npm run prisma:deploy`)만 사용한다.
- SQLite WAL + 단일 커넥션 설정(`src/lib/prisma.ts`)을 유지한다.

## 7. 위험한 명령어·삭제 제한

- `git push --force`, 공유 브랜치의 `git reset --hard`, 브랜치 삭제는 사용자 승인 후에만 한다.
- 운영 DB(`prisma/prod.db`), `.env`, 기존 마이그레이션 파일은 삭제·덮어쓰기하지 않는다.
- `prisma migrate reset` 등 DB를 초기화하는 명령은 운영 데이터에 절대 사용하지 않는다.
- 대량 삭제(`rm -rf`) 전에 대상 경로를 확인한다.

## 8. 민감정보 처리 규칙

- `.env`는 커밋하지 않는다(gitignore됨). 코드·문서·로그에 실제 키/비밀번호/토큰을 넣지 않는다. 예시 파일은 `.env.example`처럼 빈 placeholder만 둔다.
- 세션 서명 비밀은 `SESSION_SECRET`(≥32자)이며 `src/lib/safe-secret.ts` 헬퍼로 다룬다.
- 로그는 `src/lib/operational-log.ts`가 secret 형태 값을 redaction한다. 이 경계를 우회해 원본 비밀을 남기지 않는다.

## 9. 작업 완료 후 규칙

- 커밋은 작은 단위로. 롤백 대상 커밋이면 메시지에 `Revert target: this commit only`를 명시한다(기존 관례).
- 커밋·푸시는 사용자가 요청할 때만 한다.
- 코드 변경 후 영향받는 문서를 갱신한다. 특히 `handoff.md`는 변경 이력을 누적하지 않고 **항상 "지금 상태"** 로 유지한다.
