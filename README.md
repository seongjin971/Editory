# Editory

AI Story Structure Analyzer + Writing Workspace MVP입니다. 원고를 저장하고 로컬 Mock analyzer 또는 OpenAI 기반 LLM analyzer로 스토리라인, 타임라인, 등장인물, 사건 비중, 설정 충돌 후보를 생성합니다. 기본 설정은 외부 API 키 없이 실행되는 Mock analyzer입니다.

## 문서 안내

- 에이전트(Codex/Claude) 작업 규칙: [AGENTS.md](./AGENTS.md)
- 현재 작업 상태·다음 우선순위: [handoff.md](./handoff.md)
- 법무·오픈소스·폰트·개인정보 사전 감사: [docs/LEGAL_COMPLIANCE_AUDIT.md](./docs/LEGAL_COMPLIANCE_AUDIT.md)
- 운영·배포·롤백 런북: [docs/OPERATIONS_RUNBOOK.md](./docs/OPERATIONS_RUNBOOK.md)
- Cafe24 배포 절차: [DEPLOY_CAFE24.md](./DEPLOY_CAFE24.md)
- 테스터 QA 체크리스트: [TESTER_QA.md](./TESTER_QA.md)

## 실행

```bash
npm install
npx prisma migrate dev
npx prisma db seed
npm run dev
```

브라우저에서 `http://localhost:3000`을 엽니다. 기존 프로젝트가 있으면 바로 쓰기 화면으로 이동하고, 프로젝트 목록은 `/dashboard`에서 볼 수 있습니다.

## 로컬 로그인

공개 회원가입은 없으며, 서버의 공통 초대 코드를 받은 테스터만 `/signup`에서 계정을 만들 수 있습니다. `npx prisma db seed`를 실행하면 개발용 tester 계정 1개도 생성됩니다. 운영 테스트에서는 계정마다 프로젝트가 분리되어 다른 테스터의 데이터가 보이지 않습니다.

- 기본 이메일은 `TESTER_EMAIL`로 지정합니다.
- 기본 비밀번호는 제공되지 않습니다. `TESTER_PASSWORD`에 12~72자이면서 UTF-8 72바이트 이하인 고유 비밀번호를 설정해야 합니다.

`.env`에는 최소한 아래 값이 필요합니다. 실제 `.env`는 GitHub에 올리지 않습니다.

```bash
DATABASE_URL="file:./dev.db?connection_limit=1"
SESSION_SECRET="generate-a-unique-random-secret-of-at-least-32-characters"
ADMIN_EMAIL="admin@example.com"
TESTER_EMAIL="test@test.com"
TESTER_PASSWORD="use-a-unique-password-of-12-or-more-characters"
TESTER_SIGNUP_INVITE_CODE="테스터에게-공유할-초대-코드"
STORY_ANALYZER_PROVIDER="mock"
```

tester 비밀번호를 재설정하려면 로컬 관리자 터미널에서 실행합니다.

```bash
npm run auth:reset-tester -- new-password
```

테스터는 로그인 화면의 `초대 코드로 가입`에서 이메일, 12자 이상의 비밀번호, 공통 초대 코드를 입력합니다. 모집이 끝나면 `TESTER_SIGNUP_INVITE_CODE`를 바꾸고 서버를 재시작해 기존 코드를 만료시킵니다.

`ADMIN_EMAIL`과 일치하는 계정은 전역 설정에서 `/admin` 계정 관리 화면에 접근할 수 있습니다. 관리자는 테스터 계정 생성, 비밀번호 재설정, 계정 삭제를 할 수 있으며 계정 삭제 시 해당 계정의 프로젝트와 원고도 함께 삭제됩니다.

여러 테스터 계정을 만들려면 `.env`에 계정 목록을 JSON으로 넣고 일괄 생성합니다. 비밀번호는 계정마다 다르게 지정하고 12~72자, UTF-8 72바이트 이하로 설정해야 합니다.

```bash
TESTER_ACCOUNTS_JSON='[
  {"email":"tester01@example.com","password":"unique-password-01-long"},
  {"email":"tester02@example.com","password":"unique-password-02-long"}
]'
```

```bash
npm run auth:ensure-testers
```

기존 프로젝트는 소유권 마이그레이션 시 기존의 가장 오래된 계정에 귀속됩니다. 이후 새 프로젝트는 로그인한 계정 소유로 생성됩니다.

## 구성

- Next.js App Router, TypeScript, React, Tailwind CSS
- Prisma ORM + SQLite
- Zod 기반 `StoryAnalysisSchema`
- `MockStoryAnalyzer`로 deterministic 구조 분석
- `LlmStoryAnalyzer`로 OpenAI Responses API 구조화 출력 연동 가능
- 쓰기 우선 워크스페이스(`/projects/[projectId]/write`)
- `.docx` Word 문서 가져오기 후 리치 텍스트 에디터에서 이어 쓰기

## 폴더 구조

```
src/
  app/                       # Next.js App Router 라우트 + 서버 액션
    actions.ts               # 프로젝트/원고/캐릭터/관계도 서버 액션
    admin/                   # 관리자 계정 관리 (/admin)
    api/health/              # 헬스체크 엔드포인트
    login/  signup/          # 인증 화면 + 액션
    projects/[projectId]/    # write / manuscripts / characters /
                             #   relationships / analysis / settings
  components/                # UI 컴포넌트 (editor/ relationship/ voice/ settings/)
  lib/                       # 도메인 로직
    auth.ts session-token.ts project-access.ts rate-limit.ts
    password-policy.ts safe-secret.ts admin-auth.ts     # 인증·보안
    data.ts manuscript-persistence.ts                   # 영속화
    manuscript-draft-recovery.ts manuscript-version-retention.ts
    analysis/                                            # 스토리 분석기 (Mock/OpenAI)
    operational-features.ts operational-log.ts           # 운영 제어·로그
    feature-flags.ts base-path.ts validation.ts word-import.ts
prisma/
  schema.prisma              # 14개 모델 (User, Project, Manuscript,
                             #   ManuscriptVersion, AnalysisRun 등)
  migrations/                # additive-only 마이그레이션
scripts/                     # 운영 CLI (백업/복원/테스터 계정/기능 제어)
tests/                       # tsx --test (security / stability / version-retention)
docs/                        # 운영 런북, 배포 계획, 목업
```

## 빌드와 검증

```bash
npm run dev        # 개발 서버 (http://localhost:3000)
npm run build      # 프로덕션 빌드
npm run start      # 프로덕션 실행 (-H 0.0.0.0)
npm run test       # 단위 테스트 (tsx --test)
npm run typecheck  # tsc --noEmit
npm run lint       # eslint
npm run check      # typecheck + lint + test + build (작업 완료 전 권장)
```

데이터베이스 스키마를 바꾸면 개발 환경에서는 `npm run prisma:migrate`로 마이그레이션을 만들고, 운영 배포에는 `npm run prisma:deploy`(= `prisma migrate deploy`)만 사용합니다. 마이그레이션은 additive-only 원칙을 지킵니다(상세: [docs/OPERATIONS_RUNBOOK.md](./docs/OPERATIONS_RUNBOOK.md)).

## 기능 플래그

주요 기능은 빌드타임 플래그로 켜고 끕니다(`src/lib/feature-flags.ts`). 기본값은 모두 켜짐이며, `.env`에서 `false`로 두고 다시 빌드하면 이전 동작으로 복구됩니다(데이터 마이그레이션 불필요).

- `NEXT_PUBLIC_WRITE_REDESIGN` — 쓰기 워크스페이스 리디자인(몰입/도구 모드·우측 도크·커맨드 바)
- `NEXT_PUBLIC_RELATIONSHIP_EDITOR_V2` — 인물 관계도 PC 레이아웃
- `NEXT_PUBLIC_FOCUS_MVP` — MVP 집중 모드(부수 기능 숨김)
- `NEXT_PUBLIC_BASE_PATH` — 기존 도메인 하위 경로 배포용 basePath

## 제품 요구사항: 인물 관계도

인물 관계도는 PC에서 여러 인물과 관계를 한 화면에 배치하고 바로 편집하는 작업 화면을 목표로 합니다.

### 편집 화면 요구사항

- 관계도 페이지는 설명용 보조창보다 캔버스와 편집 패널을 우선한다.
- PC에서는 캔버스 오른쪽에 선택한 인물 또는 관계의 인스펙터를 고정해 스크롤 이동 없이 편집할 수 있어야 한다.
- 캔버스 폭이 변경되면 전체 노드가 보이도록 자동으로 맞춤 보기를 수행한다.
- 그룹 박스는 세력 구분을 돕되 노드와 관계보다 시각적으로 약하게 표시한다.
- 인물 삭제처럼 연결 관계까지 영향을 주는 동작은 실행 전에 확인한다.
- 기존 관계도 JSON 스키마, 저장 포맷, 서버 액션과 자동 저장 동작은 변경하지 않는다.

### 출시 및 롤백

새 PC 레이아웃은 `NEXT_PUBLIC_RELATIONSHIP_EDITOR_V2`로 제어하며 기본값은 `true`입니다.

```bash
NEXT_PUBLIC_RELATIONSHIP_EDITOR_V2="false"
```

값을 `false`로 설정하고 앱을 다시 빌드하면 기존 관계도 요약 보조창과 이전 인스펙터 배치로 복구됩니다. 데이터 마이그레이션이나 저장 데이터 복원은 필요하지 않습니다.

## OpenAI analyzer 사용하기

분석기는 `src/lib/analysis/story-analyzer.ts`의 `StoryAnalyzer` 인터페이스를 따릅니다.

실제 OpenAI 분석을 쓰려면 `.env`에 아래 값을 추가합니다. `.env`는 GitHub에 올리지 않습니다.

```bash
STORY_ANALYZER_PROVIDER="openai"
STORY_ANALYZER_LLM_SCOPE="chapter"
OPENAI_API_KEY="sk-..."
OPENAI_MODEL="gpt-5.6-luna"
OPENAI_REASONING_EFFORT="low"
OPENAI_ANALYSIS_MAX_CHARS="18000"
OPENAI_SMOKE_MAX_CHARS="6000"
ANALYSIS_DAILY_LIMIT_PER_USER="10"
ANALYSIS_DAILY_LIMIT_GLOBAL="40"
```

- `STORY_ANALYZER_PROVIDER="mock"`이면 항상 로컬 Mock 분석기를 사용합니다.
- `STORY_ANALYZER_PROVIDER="openai"`이고 `OPENAI_API_KEY`가 있으면 LLM 분석기를 사용합니다.
- 기본 `STORY_ANALYZER_LLM_SCOPE="chapter"`는 현재 챕터 분석만 OpenAI로 실행합니다. 전체 프로젝트 분석까지 OpenAI로 보내려면 `all`로 바꿉니다.
- OpenAI 호출 실패, 키 누락, 응답 검증 실패 시 기존 Mock analyzer로 자동 fallback됩니다.
- provider 응답은 `StoryAnalysisSchema.parse(...)`로 검증한 뒤 `src/lib/data.ts`의 `saveAnalysisResult()`가 그대로 저장합니다.
- 분석 리포트 상단에는 `OpenAI 분석` 또는 `Mock 분석` 배지가 표시됩니다. 오래된 결과는 저장 당시 metadata가 없을 수 있어 환경 설정을 바탕으로 추정 표시됩니다.
- 실제 OpenAI 분석에는 서버측 일일 쿼터가 적용됩니다. `ANALYSIS_DAILY_LIMIT_PER_USER`는 사용자별 기본 10회, `ANALYSIS_DAILY_LIMIT_GLOBAL`은 전체 기본 40회이며, 각 값을 `0`으로 두면 해당 한도를 적용하지 않습니다. Mock 분석에는 이 쿼터가 적용되지 않습니다.

API 키가 실제로 동작하는지 확인하려면 앱 버튼을 누르기 전에 스모크 테스트를 먼저 실행합니다. 이 테스트는 fallback 없이 OpenAI만 호출하고, 결과 개수만 출력합니다.

```bash
npm run analysis:test-openai
npm run analysis:test-openai -- <projectId>
npm run analysis:test-openai -- <projectId> <manuscriptId>
```

### API 비용 주의

- 비용이 발생하는 동작: 앱의 `스토리 분석하기` / `현재 챕터 분석` / `전체 프로젝트 분석` 버튼, `npm run analysis:test-openai`.
- 비용이 발생하지 않는 동작: 원고 작성, 저장, Word 가져오기, 다크모드, 분할 창 조절, 음성 입력/읽어주기, Mock 분석 모드.
- `$5` 같은 작은 한도로 테스트할 때는 `STORY_ANALYZER_LLM_SCOPE="chapter"`를 유지하고, 전체 프로젝트 분석은 필요할 때만 실행하세요.
- 앱 분석 버튼에는 실행 전 확인창이 표시됩니다.

## Cafe24 테스트 배포

Cafe24 서버에 올려 테스터 링크를 만들 때는 [DEPLOY_CAFE24.md](./DEPLOY_CAFE24.md)를 참고하세요. 운영 서버에서는 `.env`와 `prisma/prod.db`를 GitHub에 올리지 않습니다.

## 테스터 QA 체크리스트

친구/작가 테스터에게 기능을 맡길 때는 [TESTER_QA.md](./TESTER_QA.md)를 같이 전달하면 됩니다.
