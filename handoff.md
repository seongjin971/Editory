# handoff.md — Editory 현재 작업 상태

**최종 갱신:** 2026-07-13

> 이 문서는 변경 이력을 누적하지 않고 "지금 상태"만 유지한다.
> 장기 정보는 [README.md](./README.md), 에이전트 규칙은 [AGENTS.md](./AGENTS.md), 운영 상세는 [docs/OPERATIONS_RUNBOOK.md](./docs/OPERATIONS_RUNBOOK.md).

## 1. 현재 목표

10인 클로즈베타를 Cafe24 서버에 올려 링크로 공유하는 것. 다만 법무 사전 감사 결과 현재 상태 그대로는 공개를 보류하고, 개인정보 처리방침·약관·보유/파기 기준·제3자 라이선스 고지를 먼저 준비한다. OpenAI 분석은 별도 국외이전·보존·AI 표시 준비 전까지 Mock으로 유지한다. 베타 예정일: `확인 필요`.
단계별 계획 원본은 [docs/CODEX_PLAN_10_TESTERS.md](./docs/CODEX_PLAN_10_TESTERS.md)와 [docs/CLOSE_BETA_STABILIZATION.md](./docs/CLOSE_BETA_STABILIZATION.md)에 있으나, **현재 상태의 기준은 이 문서다**(계획서의 "현재 상태" 섹션은 2026-07-09 기준으로 일부가 낡음).

## 2. 완료된 작업

- **쓰기 워크스페이스 리디자인** — 몰입/도구 모드, 우측 도크, 커맨드 바, 선택 버블. `WRITE_REDESIGN` 플래그(기본 on). 구현 commit은 `41a7de2`이며, `feat/writing-workspace-redesign`와 `main`은 현재 문서 정리 commit `5fd624d`까지 동일하게 GitHub에 push됨(2026-07-13).
- **영속화 안전 레이어** — 버전 스냅샷(`ManuscriptVersion`), 낙관적 락(`baseRevision`), 드래프트 복구, 보존 정책(수동 저장 15개 / 자동 저장 정리).
- **인증·세션 하드닝** — 서명 세션 쿠키, 비밀번호 정책, 로그인·가입 rate limit, 마이그레이션 `20260713120000_harden_auth_security`.
- **OpenAI 비용 통제** — 서버측 일일 쿼터(사용자별/전역), Mock 자동 fallback, 관리자 사용량 가시화.
- **운영 안정성** — `/api/health`, PM2(`ecosystem.config.cjs`), SQLite WAL, DB 백업/복원/검증 스크립트, 동시성 스모크.
- **보안 감사(2026-07-13)** — HIGH/MEDIUM 취약점 없음.
- **법무·라이선스 사전 감사(2026-07-13)** — 전체 잠금파일 596개, 엔진·폰트·아이콘·디자인·데이터 흐름·OpenAI·AI 기본법·상표 예비검색을 점검하고 [docs/LEGAL_COMPLIANCE_AUDIT.md](./docs/LEGAL_COMPLIANCE_AUDIT.md)에 출시 게이트와 근거를 정리함.

## 3. 현재 구현 상태(기능별)

| 기능 | 상태 | 비고 |
| --- | --- | --- |
| 원고 작성/저장 | 동작 | TipTap 리치 에디터, 자동/수동 저장, 버전 기록 탭 |
| `.docx` 가져오기 | 동작 | `mammoth`, zip 방어(`src/lib/word-import.ts`) |
| 스토리 분석 | 동작 | Mock(기본) / OpenAI(`LlmStoryAnalyzer`), 챕터·프로젝트 스코프 |
| 인물 관계도 | 동작 | `@xyflow/react` PC 레이아웃(`RELATIONSHIP_EDITOR_V2`) |
| 캐릭터 컨셉 시트 | 동작 | 디바운스 자동저장 |
| 음성 입력/읽어주기 | 동작 | `src/components/voice/`, `src/lib/voice/` |
| 계정/관리 | 동작 | 초대코드 가입, 관리자 계정관리(`/admin`) |

## 4. 최근 수정된 주요 파일

- (신규) `src/lib/password-policy.ts`, `src/lib/safe-secret.ts`, `tests/security.test.ts`, `prisma/migrations/20260713120000_harden_auth_security/`, `docs/LEGAL_COMPLIANCE_AUDIT.md`
- (변경) `src/lib/{auth,session-token,rate-limit,validation,navigation,data,word-import}.ts`, `src/proxy.ts`, `src/app/login/actions.ts`, `src/app/signup/actions.ts`, `src/components/writing-workspace.tsx`

## 5. 주요 기술 결정과 이유

- **자체 서명 세션 쿠키(HMAC-SHA256, `session-token.ts`)** — JWT 라이브러리 의존을 줄이고, `sessionVersion`으로 즉시 무효화하기 위함.
- **미들웨어가 아니라 각 서버 액션이 스스로 인가** — Next 서버 액션 표준 패턴이며 우회 표면을 줄인다.
- **additive-only 마이그레이션 + 코드/DB 분리 롤백** — 배포/롤백 중 원고 유실을 막기 위함(런북 §4~6).
- **빌드타임 피처 플래그** — 대형 기능의 안전한 롤백 경로 확보.
- **분석기 추상화 + Mock fallback** — API 키 없이도 동작하고 비용을 통제한다.

## 6. 미해결 문제 / 알려진 제한

- **클로즈베타 법무 출시 게이트(P0)** — 개인정보 처리방침, 이용약관/콘텐츠 정책, 권리행사 연락처, soft delete·계정·백업 보유/파기 기준, THIRD_PARTY_NOTICES가 없다. [법무 감사 보고서](./docs/LEGAL_COMPLIANCE_AUDIT.md)의 Gate A 완료 전 외부 테스터 공개를 보류한다.
- **OpenAI 국외이전·보존·AI 표시(P0)** — Responses API 요청에 `store: false`가 없고 원고 전송에 관한 고지·법적 근거·동의 기록이 없다. Gate B 완료 전 `STORY_ANALYZER_PROVIDER=mock`을 유지한다.
- **Editory 상표 충돌 가능성(P0, 공개명칭)** — 동일 영문명의 AI 편집 서비스와 글 기반 SaaS가 확인됐다. 공개 마케팅·유료화 전에 KIPRIS/WIPO 제9·42류 전문 선행조사와 명칭 결정을 한다.
- **runtime 킬스위치 미배선(P1)** — `src/lib/operational-features.ts`의 `isOperationalFeatureEnabled`를 호출하는 코드가 `src/`에 없다. `OperationalFeatureFlag` 테이블과 CLI(`scripts/feature-control.ts`)는 존재하지만, 앱이 이를 읽어 기능을 끄지 않는다. 따라서 지금 기능 차단은 **빌드타임 플래그(재배포 필요)로만** 가능하다. (런북 §8.3에 자리표시자로 기록됨.)
- 배포 당일 운영 절차의 최종 리허설 여부: `확인 필요`.
- MVP 제한 사항: [TESTER_QA.md](./TESTER_QA.md)의 "알려진 MVP 제한" 참조.

## 7. 다음 작업 우선순위

1. 법무 Gate A — 운영자 정보와 보유기간을 확정한 뒤 개인정보 처리방침·약관·권리행사 경로·제3자 고지를 작성하고 코드/운영 절차와 맞춘다.
2. 상표·OpenAI Gate B — Editory 전문 선행조사를 의뢰하고, OpenAI는 국외이전·보존·AI 표시와 `store: false`가 준비될 때까지 Mock으로 유지한다.
3. (선택, 권장) runtime 킬스위치 배선 — 베타 중 특정 기능을 재배포 없이 끄려면 필요(§6 참조).
4. 배포 리허설과 테스터 온보딩 — [docs/OPERATIONS_RUNBOOK.md](./docs/OPERATIONS_RUNBOOK.md) §3, [DEPLOY_CAFE24.md](./DEPLOY_CAFE24.md), [TESTER_QA.md](./TESTER_QA.md) 순서로 진행한다.

## 8. 실행·테스트 결과 (2026-07-13 실측)

- `npm run typecheck` → **통과(에러 없음)**.
- `npm run lint` → **통과(에러 없음)**.
- `npm run test` → **19 pass / 0 fail** (security 7, stability 5, version-retention 7).
- `npm run build` → **통과**. 격리 환경의 Google Fonts 네트워크 차단으로 첫 시도만 실패했고, 승인된 네트워크에서 같은 빌드를 재실행해 Next.js 16.2.10 프로덕션 빌드와 전체 라우트 생성을 완료함.
- `next dev` 서버는 3000 포트에서 실행 중이며 `/api/health`가 HTTP 200을 반환함. 이 서버를 중단하지 않는다.

## 9. 주의사항 · 변경 금지 영역

- `manuscript-persistence.ts`의 멱등성/replay 로직, `session-token.ts`의 검증 로직, 서버 액션의 소유권 검증은 임의로 바꾸지 않는다.
- 인물 관계도 JSON 스키마·저장 포맷을 변경하지 않는다.
- 운영 DB(`prisma/prod.db`)를 reset/삭제하지 않고, `.env`를 커밋하지 않는다.
- 3000 포트의 dev 서버를 죽이지 않는다.
