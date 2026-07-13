# Editory 법무·라이선스·개인정보 사전 감사 보고서

**기준일:** 2026-07-13

**검토 기준 소스:** HEAD 5fd624d, package-lock.json, 설치 의존성, 기존 로컬 빌드 산출물

**예정 서비스:** 대한민국 이용자 대상 10명 초대형 비공개 베타, Cafe24/VPS, 기본 Mock 분석 및 선택적 OpenAI 분석

> 이 문서는 소스와 공개 자료를 바탕으로 한 기술·법무 위험 사전 점검이다. 변호사의 정식 법률의견, 상표 전문 선행조사, 특허 비침해 의견 또는 실제 운영계약 검토를 대체하지 않는다. 따라서 “법적으로 아무 문제가 없다”는 보증서가 아니다.

## 1. 최종 결론

### 1.1 한 줄 판정

**현재 상태 그대로 외부 테스터에게 공개하는 것은 보류해야 한다.** 오픈소스 엔진과 폰트는 상업적 SaaS 사용이 가능한 조합이지만, 개인정보 처리방침·이용약관·보유/파기 기준·제3자 라이선스 고지가 없고, OpenAI를 켜면 원고의 국외 이전과 보존에 관한 고지·법적 근거가 준비되지 않는다. “Editory”와 동일한 이름의 AI 편집 서비스도 이미 확인되어 공개 출시 전 상표 전문조사가 필요하다.

### 1.2 출시 형태별 판정

| 출시 형태 | 현재 판정 | 출시 전 최소 조건 |
| --- | --- | --- |
| 개발자 혼자 로컬 사용 | 가능 | 비밀키·운영 DB 보호 유지 |
| Mock 전용 10명 비공개 베타 | **보류** | 개인정보 처리방침, 이용약관/콘텐츠 규칙, 권리행사 연락처, 보유·파기 기준, 제3자 고지 |
| OpenAI 분석을 켠 비공개 베타 | **출시 금지 권고** | 위 조건 + 국외이전 근거/고지, OpenAI 보존 설정, 생성형 AI 사전·결과 표시 |
| 공개 또는 유료 서비스 | **출시 금지 권고** | 위 조건 + Editory 상표 전문조사/명칭 결정, 유료서비스 법정고지·환불 규정 |

### 1.3 좋은 상태인 부분

- 직접 사용하는 오픈소스 패키지는 MIT, Apache-2.0, ISC, BSD 계열 중심이다. 현재 SaaS를 비공개 소스로 운영할 수 있고 Editory 전체 소스를 공개해야 하는 AGPL/SSPL 의존성은 없다.
- SQLite 코어는 공식적으로 public domain이다. 별도 상용 DB 엔진 라이선스 비용이 없다.
- TipTap은 오픈소스 확장만 사용하며 유료 Cloud/Pro 확장은 확인되지 않았다.
- React Flow의 워터마크 숨김은 MIT 라이선스상 허용된다. 공식 문서도 법적 의무는 아니라고 명시한다.
- 현재 제품 코드에 외부 사진, 일러스트, 템플릿, 로고 파일은 없다. 아이콘은 Lucide이고 출처와 라이선스를 확인할 수 있다.
- Geist는 OFL-1.1이라 상업적 웹폰트 사용이 가능하며, Next.js가 브라우저의 Google Fonts 직접 호출 없이 자체 호스팅한다.
- 비밀번호 해시, 서명된 세션, 소유권 검사, 요청 제한, 민감 원문을 남기지 않는 운영 로그 등 보안 기초는 양호하다.
- “유사 전개” 결과가 실제 표절 검사가 아니라는 문구가 이미 있다.

## 2. 즉시 조치가 필요한 위험 등록부

| ID | 등급 | 현재 사실 | 위험 | 완료 조건 |
| --- | --- | --- | --- | --- |
| LEGAL-01 | **치명적 / OpenAI 차단** | 원고·메모·프로젝트 정보가 Responses API로 전송되지만 개인정보 처리방침과 국외이전 고지가 없다. 요청에 **store: false**도 없다. | 개인정보 국외 이전의 근거·필수 고지 미비, OpenAI 기본 보존과 실제 정책 불일치 | OpenAI를 Mock으로 비활성화한 상태에서 법적 근거 결정, 이전 항목·국가·수령자·시점·방법·목적·보유기간·거부 효과 공개, store:false 적용, 실제 계정 지역/보존 설정 확인 |
| LEGAL-02 | **높음 / 베타 차단** | **/privacy**, 개인정보 처리방침, 운영자/책임자 연락처가 없다. 가입 화면에도 링크가 없다. | 개인정보 보호법 제30조상 처리방침 수립·공개 의무 대응 불가 | 실제 운영자명, 연락처, 항목·목적·근거·보유기간·위탁·국외이전·권리행사·파기·안전조치를 담은 공개 문서와 상시 링크 |
| LEGAL-03 | **높음 / 베타 차단** | 프로젝트·원고 삭제는 deletedAt 기반 복구형 삭제이고 자동 영구삭제가 없다. 계정 삭제는 관리자만 가능하며 요청 채널이 없다. 백업은 최근 개수만 제한한다. | 목적 달성/탈퇴 후 파기, 열람·정정·삭제·처리정지 요구를 실제로 이행하기 어려움 | 복구 유예기간, 영구삭제 작업, 백업 만료·복원 시 재삭제 절차, 권리행사 채널과 처리 절차를 정하고 구현 |
| LEGAL-04 | **높음 / 공개명칭 차단** | editory.app이 “Edit with AI” 서비스를, editory.news가 글 기반 SaaS를 동일 영문명으로 운영한다. 국내에는 “에디토리” 상호 사용도 있다. | 동일·유사 서비스에서 출처 혼동, 상표·상호·도메인 분쟁 가능성 | KIPRIS/WIPO 및 목표 국가에서 제9·42류 중심의 전문 선행조사 후 출원·공존·명칭변경 결정 |
| LEGAL-05 | **높음 / 배포 전** | 루트와 기존 .next 산출물에 LICENSE, NOTICE, THIRD_PARTY 파일이 없다. 브라우저에는 오픈소스 코드·아이콘·폰트 사본이 전달된다. | MIT/ISC/BSD/OFL 등의 저작권·허가문 유지 조건을 충족했다는 증거가 없음 | 잠금파일 기준 THIRD_PARTY_NOTICES 작성, Geist OFL 및 Lucide/Feather 고지 포함, 앱에서 접근 가능하게 제공 |
| LEGAL-06 | **높음 / 베타 차단** | 이용약관과 콘텐츠 정책이 없다. 사용자 원고·이미지의 권리, 서비스 처리 허락, AI 결과 권리, 금지 콘텐츠와 책임 범위가 정해져 있지 않다. | 사용자 저작물 처리 권한과 분쟁 대응 기준 불명확 | 입력물 권리는 사용자에게 유지, 서비스에 필요한 최소 라이선스, 제3자 권리 보증, 신고·삭제, AI 한계, 베타 중단·데이터 손실 범위를 정한 약관 |
| LEGAL-07 | **높음 / OpenAI 차단** | 실행 전 “AI/OpenAI 분석” 확인과 결과 배지는 있으나 “생성형 AI가 생성한 결과”라는 일관된 표시와 내보내기 메타데이터가 없다. | 2026-01-22 시행 AI 기본법 제31조의 사전 고지·결과 표시를 다퉈야 할 여지 | 분석 직전 외부 생성형 AI 사용 고지, 결과 상단의 명시적 표시, 저장·내보내기에도 기계판독 가능 메타데이터 유지 |
| LEGAL-08 | **중간** | Cafe24의 정확한 계약 주체·서버 국가·하위처리자와 외부 백업 위치가 저장소에 확정되어 있지 않다. | 개인정보 처리위탁 계약·공개 또는 추가 국외이전 고지가 누락될 수 있음 | 실제 계약/DPA, 국내외 리전, 백업 사업자와 보존기간 확인 후 처리방침 반영 |
| LEGAL-09 | **중간** | Web Speech API를 사용하고 processLocally를 강제하지 않는다. Chrome 등에서는 음성이 브라우저 사업자 서버로 전송될 수 있다. | 이용자는 Editory 서버만 처리한다고 오인할 수 있고 음성·원고 일부의 외부 처리 사실이 불명확 | 마이크 시작 직전 브라우저/OS 음성서비스 처리 가능성 고지, 가능하면 온디바이스 우선, 미지원 시 선택권 제공 |
| LEGAL-10 | **중간** | 이미지 URL을 직접 img src로 표시한다. 관계도 로컬 이미지는 DB에 저장되고, 집필 참고 이미지는 localStorage에 저장된다. | 외부 호스트에 IP·출처 정보가 전달될 수 있고 무단 이미지·추적 픽셀·개인정보가 들어올 수 있음 | 권리 보증/신고 절차, no-referrer 또는 안전한 프록시·URL 정책, 저장 위치와 파기 방침 공개 |
| LEGAL-11 | **중간** | 자체 코드에 소유자 명의의 라이선스가 없고, Git 기록에 Codex 작성 및 Claude 공동작성 디자인이 다수 있다. 생성 당시 계정·약관·프롬프트 증거는 저장소에 없다. | 소유권 사슬과 독점적 저작권 범위가 투자·양도·분쟁 시 불명확 | 권리자 명의와 proprietary/OSS 정책 확정, 기여·양도 기록, AI 계정 약관 버전·프롬프트·사람의 수정 기록 보존 |
| LEGAL-12 | **중간** | 가입자의 나이 제한이나 보호자 절차가 없다. | 14세 미만 개인정보 동의 및 AI 공급자 미성년자 요구 대응 불가 | Mock 베타는 최소 14세 이상으로 제한하거나 법정대리인 절차를 마련하고, OpenAI 기능은 성인에게만 제공하거나 미성년자 법정대리인 동의를 추가로 확인 |
| LEGAL-13 | **낮음 / 유료화 시 높음** | 현재 결제·광고·마케팅 추적은 없다. | 유료화 시 통신판매자 표시, 청약철회·환불, 결제정보, 세무 의무가 새로 발생 | 결제 도입 전에 별도 전자상거래·약관 심사 |

## 3. 오픈소스·엔진 라이선스 감사

### 3.1 조사 방법과 범위

- package-lock.json의 루트 제외 596개 항목을 이름·정확 버전·license 메타데이터로 검사했다.
- 596개는 non-dev 194개, dev 402개이며, 선택적 운영체제별 바이너리가 각각 한 항목으로 집계되어 실제 한 서버에 동시에 탑재되는 수보다 크다.
- 제3자 항목의 license 메타데이터 누락은 없었다.
- package.json의 직접 운영 의존성과 브라우저 번들에 실제로 들어갈 수 있는 라이브러리, 폰트, 아이콘을 별도로 확인했다.
- 기존 로컬 .next에서 WOFF2 11개를 확인했지만 라이선스/고지 파일은 0개였다. 루트 고지 파일도 0개였다.

### 3.2 직접 운영 의존성

| 구성요소 | 정확 버전 | 라이선스 | 판단·조건 |
| --- | ---: | --- | --- |
| Next.js | 16.2.10 | MIT | 상용 SaaS 가능, 저작권·MIT 문구 유지 |
| React / React DOM | 19.2.6 | MIT | 상용 SaaS 가능, 문구 유지 |
| TipTap OSS 패키지 7종 | 3.23.5 | MIT | 상용 SaaS 가능, 현재 유료 확장 없음 |
| React Flow | 12.11.0 | MIT | 상용 가능. attribution 숨김도 합법 |
| Prisma Client | 6.19.3 | Apache-2.0 | 상용 가능, Apache 라이선스 및 해당 NOTICE가 있으면 유지 |
| SQLite | Prisma 포함 | Public Domain | 별도 상용 라이선스 불필요 |
| bcryptjs | 3.0.3 | BSD-3-Clause | 상용 가능, 고지 유지 |
| Mammoth | 1.12.0 | BSD-2-Clause | DOCX 변환 상용 가능, 고지 유지 |
| Lucide React | 1.16.0 | ISC + 일부 Feather MIT | 상용 가능, 두 고지를 모두 유지 |
| clsx | 2.1.1 | MIT | 상용 가능, 고지 유지 |
| server-only | 0.0.1 | MIT | 상용 가능, 고지 유지 |
| Zod | 4.4.3 | MIT | 상용 가능, 고지 유지 |

**결론:** 이 조합 때문에 Editory 전체를 오픈소스로 공개할 의무는 없다. 다만 “무료 사용 가능”과 “고지 없이 사용 가능”은 다르다. 브라우저 코드, SVG 경로, WOFF2 등 사본을 이용자에게 전달할 때는 제3자 고지를 보존하는 것이 안전하다.

주요 공식 원문:

- [SQLite public domain 안내](https://www.sqlite.org/copyright.html)
- [TipTap MIT 라이선스](https://github.com/ueberdosis/tiptap/blob/main/LICENSE.md)
- [Prisma Apache-2.0 라이선스](https://github.com/prisma/prisma/blob/main/LICENSE)
- [Lucide ISC 및 Feather MIT 라이선스](https://github.com/lucide-icons/lucide/blob/main/LICENSE)

### 3.3 잠금파일 전체 라이선스 분포

| SPDX/표기 | 항목 수 | 비고 |
| --- | ---: | --- |
| MIT | 476 | 대부분 |
| Apache-2.0 | 39 | Prisma 계열 등 |
| ISC | 27 | Lucide 등 |
| BSD-2-Clause | 13 | Mammoth 등 |
| BSD-3-Clause | 6 | bcryptjs 등 |
| LGPL-3.0-or-later | 10 | 모두 선택적 libvips 플랫폼 바이너리 |
| Apache-2.0 AND LGPL-3.0-or-later | 3 | 선택적 sharp 플랫폼 바이너리 |
| Apache-2.0 AND LGPL-3.0-or-later AND MIT | 1 | 선택적 sharp WASM 바이너리 |
| MPL-2.0 | 13 | axe-core/lightningcss, 개발 의존성 |
| CC-BY-4.0 | 1 | caniuse-lite |
| (MIT OR GPL-3.0-or-later) | 1 | jszip, MIT 선택 가능 |
| (MIT AND Zlib) | 1 | pako, 두 고지 유지 |
| Python-2.0 | 1 | 개발 의존성 argparse |
| BlueOak-1.0.0 | 1 | 개발 의존성 minimatch |
| BSD / CC0-1.0 / 0BSD | 각 1 | 허용적 조건 |

### 3.4 특별 검토 항목

1. **jszip 3.10.1**
   Mammoth의 전이 의존성이고 “MIT 또는 GPL-3.0-or-later” 이중 라이선스다. Editory는 MIT 조건을 선택해 기록하면 GPL 전파 의무가 없다.

2. **pako 1.0.11**
   MIT와 Zlib 조건을 함께 표시한다. THIRD_PARTY_NOTICES에 두 문구를 넣는다.

3. **sharp/libvips 선택 바이너리**
   Next.js가 선택적으로 사용하는 sharp의 플랫폼 패키지에는 LGPL-3.0-or-later가 표시된다. 현재처럼 회사가 통제하는 서버에서 SaaS만 제공하고 바이너리 사본을 고객에게 배포하지 않는 경우 Editory 소스 공개 의무로 이어지는 구조는 아니다. 다만 Docker 이미지, 온프레미스 제품, 데스크톱 앱, 납품용 서버 묶음을 외부에 전달하면 LGPL 고지·해당 소스·재링크 가능성 등을 별도 검토해야 한다.

4. **MPL-2.0 개발 패키지**
   axe-core와 lightningcss 계열이며 현재 개발/빌드 도구다. 수정된 해당 파일을 외부 배포하지 않는 현재 형태에서 Editory 전체 소스 공개 의무는 없다.

5. **caniuse-lite CC-BY-4.0**
   Next/browserslist의 빌드·호환성 데이터다. 일반 이용자의 브라우저 번들에 데이터베이스 자체가 들어가는 것으로 보이지 않지만, 컨테이너나 서버 패키지를 외부 배포할 경우를 포함해 출처를 고지 파일에 넣는 것이 안전하다.

### 3.5 React Flow 워터마크

**src/components/relationship/relationship-map-editor.tsx:861**은 proOptions로 attribution을 숨긴다. React Flow 공식 문서는 MIT이므로 법적으로 attribution 유지가 필수는 아니라고 설명한다. 다만 프로젝트 측은 워터마크를 제거한다면 Pro 가입을 “요청”한다. 따라서 현재 설정은 라이선스 위반이 아니며, Pro 구독은 법적 의무가 아니라 후원·상업적 관계 선택이다.

- [React Flow ProOptions 공식 문서](https://reactflow.dev/api-reference/types/pro-options)
- [React Flow MIT 라이선스](https://github.com/xyflow/xyflow/blob/main/LICENSE)

### 3.6 필요한 고지 산출물

출시 전 아래를 한 세트로 만든다.

1. 저장소 루트 **THIRD_PARTY_NOTICES.md**
2. Geist OFL-1.1 원문과 copyright
3. Lucide ISC 및 Feather 파생 아이콘 MIT 원문
4. MIT, Apache-2.0, BSD-2/3, pako Zlib, caniuse-lite CC-BY 고지
5. 앱 설정/하단에서 접근 가능한 “오픈소스 라이선스” 화면 또는 정적 문서
6. 잠금파일 변경 시 CI에서 라이선스 목록을 다시 생성하고 금지 라이선스·누락을 실패시키는 검사
7. Docker/온프레미스 배포를 시작하면 서버·네이티브 바이너리까지 포함한 별도 배포 BOM

## 4. 폰트 감사

### 4.1 실제 제품 폰트

**src/app/layout.tsx**는 next/font/google의 Geist와 Geist Mono를 사용한다.

- Geist는 Vercel과 Basement Studio 등이 만든 폰트이며 SIL Open Font License 1.1이다. 상업적 사용·임베딩·재배포가 가능하다.
- OFL은 폰트 사본에 copyright와 라이선스를 포함하도록 요구한다. 기존 빌드에 별도 고지 파일이 없으므로 OFL 원문을 제3자 고지에 포함한다.
- 폰트를 수정하면 Reserved Font Name과 파생폰트 명칭 조건을 다시 확인한다. 현재는 수정하지 않는다.
- Next.js 공식 문서상 next/font는 폰트를 자체 호스팅하므로 이용자 브라우저가 Google에 직접 요청하지 않는다. 따라서 현재 제품 페이지의 폰트 로딩 자체로 Google에 이용자 IP가 전달되지는 않는다.

근거:

- [Geist 공식 저장소와 OFL](https://github.com/vercel/geist-font)
- [Vercel Geist 소개 및 라이선스](https://vercel.com/font)
- [Next.js 폰트 자체 호스팅 설명](https://nextjs.org/docs/app/getting-started/fonts)

### 4.2 한글 폰트와 목업

- 제품 CSS의 Arial, Helvetica, Malgun Gothic, Apple SD Gothic Neo, Nanum Myeongjo 등은 시스템 폴백 이름이다. 저장소에 해당 폰트 파일이 없어 Editory가 이를 재배포하지 않는다.
- **docs/mockups** 일부 HTML만 Google Fonts의 Noto Sans KR/Noto Serif KR를 원격 호출한다. 이 파일들은 Next 앱 라우트에 포함되지 않는다. 목업을 웹에 별도 공개하면 원격 요청에 관한 개인정보 고지 또는 자체 호스팅 전환이 필요하다.
- Pretendard, RIDIBatang, Nanum Myeongjo, Source Han Serif는 디자인 목업에서 font-family 후보로만 적혀 있고 파일은 없다. 현재 배포 라이선스 문제는 없다.
- 향후 채택 시 Pretendard와 Source Han Serif는 OFL, RIDIBatang은 저작권·라이선스 전문을 포함한 번들/재배포를 허용한다. 정확한 버전의 원문을 함께 보관해야 한다. Nanum 계열도 다운로드한 배포본의 공식 이용조건을 함께 고정한다.

근거:

- [Pretendard 공식 문서와 OFL](https://github.com/orioncactus/pretendard/blob/main/packages/pretendard/docs/en/README.md)
- [리디바탕 공식 배포·라이선스 안내](https://ridicorp.com/ridibatang/)
- [Source Han Serif 공식 OFL](https://github.com/adobe-fonts/source-han-serif/blob/master/LICENSE.txt)

## 5. 디자인·아이콘·이미지·자체 저작권

### 5.1 확인 결과

- 저장소 추적 파일에는 제품용 PNG, JPG, WebP, GIF, SVG, TTF, OTF, WOFF가 없다.
- 제품의 그림 요소는 CSS와 Lucide 컴포넌트가 대부분이다. Lucide는 상용 가능하지만 ISC와 일부 Feather MIT 고지를 포함해야 한다.
- 브랜드 로고 파일은 없고 “Editory” 텍스트 워드마크만 사용한다.
- **docs/mockups/claude-design**은 커밋 af5ea89에서 Codex 작성, Claude Fable 5 공동작성으로 기록되어 있고 이후 구현 커밋에도 Claude 공동작성 트레일러가 있다.
- 저장소에서 외부 유료 템플릿, Figma 파일, 스톡 이미지, 타사 제품 스크린샷을 가져온 흔적은 발견하지 못했다.

### 5.2 남는 위험

- 소스만으로 “다른 서비스 디자인과 전혀 유사하지 않다”거나 등록디자인·트레이드드레스를 침해하지 않는다고 증명할 수는 없다. 이번 검토는 역이미지 검색 대상이 되는 고정 이미지가 없었고, 전 세계 등록디자인 선행조사는 하지 않았다.
- 생성형 AI 서비스 약관이 고객에게 출력 권리를 부여하더라도 출력의 독창성·비침해·독점성까지 보증하는 것은 아니다. 한국저작권위원회도 사람의 창작적 개입이 없는 AI 산출물과 사람의 선택·수정이 들어간 부분을 구분한다.
- 최종 UI에 대한 사람의 선택, 재배치, 수정 의도와 변경 이력을 남겨야 자체 저작권 근거가 강해진다.
- 사용한 Claude/Codex 계정이 소비자용인지 상업용인지, 생성 당시 적용 약관이 무엇인지 확인해야 한다. 현재 약관 링크만 저장하지 말고 생성일 당시 버전/PDF와 계정 영수증도 보존한다.

근거:

- [Lucide ISC 및 Feather MIT 원문](https://github.com/lucide-icons/lucide/blob/main/LICENSE)
- [한국저작권위원회 생성형 AI 저작권 안내 자료](https://www.copyright.or.kr/notify/press-release/view.do?brdctsno=54240)
- [Anthropic의 상업 고객 출력 권리·보호 설명](https://www.anthropic.com/news/expanded-legal-protections-api-improvements)

### 5.3 자체 코드 라이선스

package.json은 private: true이지만 license 필드와 루트 LICENSE가 없다. 비공개 저장소라면 이것만으로 위법하지 않고 기본 저작권은 존재하지만, 권리자가 누구이며 외부 사용을 허용하는지 불명확하다.

권장안:

- 비공개 독점 제품이면 실제 권리자명과 연도를 적은 proprietary LICENSE 또는 저작권 고지를 두고 package.json에는 UNLICENSED 정책을 명확히 한다.
- 공개소스로 전환할 생각이면 그때 별도의 OSS 라이선스를 선택한다.
- 사용자 원고는 Editory 자체 코드 라이선스에 포함되지 않는다고 약관에서 분리한다.
- 공동개발자·외주·법인 전환 시 저작재산권 양도/직무저작 관계를 문서화한다.

## 6. 개인정보·데이터 흐름 감사

### 6.1 처리 데이터 지도

| 데이터 | 수집/발생 | 저장·전송 위치 | 현재 보존 상태 |
| --- | --- | --- | --- |
| 이메일, 비밀번호 해시, 역할, 세션 버전 | 가입/로그인 | SQLite, 서명된 세션 쿠키 | 계정 삭제 전까지, 기간 문서 없음 |
| 프로젝트 제목·설명·장르·대상 독자 | 사용자가 입력 | SQLite | 삭제 시 soft delete, 영구삭제 없음 |
| 원고 본문·리치텍스트·메모·버전 | 사용자가 입력 | SQLite, 일부 복구본은 localStorage | soft delete 및 버전정책, 전체 파기 기간 없음 |
| 인물·관계·압축 이미지 | 사용자가 입력/업로드 | relationshipMapJson, SQLite | 프로젝트와 함께 보존, 파기 기간 없음 |
| 분석 입력·결과 | 분석 실행 | SQLite; OpenAI 모드에서는 외부 전송 | 내부 결과 보존기간 없음, OpenAI 설정 별도 |
| 음성 | 마이크 기능 | Editory 서버는 저장하지 않지만 브라우저/OS 인식 서비스가 외부 처리할 수 있음 | 사업자·브라우저 정책에 따름 |
| 집필 참고 이미지·URL·UI/마이크 설정 | 사용자 브라우저 | localStorage | 사용자가 지우거나 사이트 데이터 삭제 시까지 |
| 운영 로그·요청 제한 키 | 시스템 | SQLite/로그 | 원고는 제외, 제한 버킷은 단기 정리 |
| DB 백업 | 운영 | Cafe24 서버 및 향후 외부 백업 | 최근 14개 개수 기준, 시간 기준 없음 |

세션 토큰은 서명되어 위변조를 검증하지만 암호화된 것은 아니며 이메일이 payload에 들어간다. 보안상 치명적 문제는 아니지만 최소수집 원칙상 세션에는 사용자 ID와 버전만 두는 방안도 검토할 수 있다.

### 6.2 개인정보 처리방침

개인정보 보호법 제30조는 처리 목적, 보유기간, 제3자 제공, 처리위탁, 정보주체 권리와 행사방법 등을 포함한 처리방침을 정하고 쉽게 공개하도록 한다. 시행령상 실제 처리 항목, 국외 이전, 안전성 조치 등도 반영해야 한다.

현재 가입 페이지에는 약관·처리방침 링크가 전혀 없고 저장소에도 문서가 없다. 10명 초대형 베타라는 이유만으로 이 준비를 생략하는 것은 안전하지 않다.

처리방침에 최소한 다음을 확정해야 한다.

1. 운영자/법인명, 주소 또는 연락처, 개인정보 보호책임자
2. 이메일·비밀번호 해시·원고·관계도 이미지·로그 등 항목별 목적과 법적 근거
3. 계정/원고/soft delete/버전/localStorage/로그/백업별 보유기간
4. Cafe24, 백업 사업자, OpenAI의 처리위탁 관계와 계약
5. OpenAI 및 음성서비스의 국외 이전 세부사항
6. 열람·정정·삭제·처리정지·동의철회 요청 방법과 실제 처리기한
7. 파기 방법과 백업에서의 지연 파기/재삭제
8. 세션 쿠키와 localStorage의 이름·목적·보존, 차단 방법과 기능 영향
9. 접근통제, 암호화/해시, 로그, 백업 등 안전성 확보조치
10. 14세 미만 정책, 시행일, 변경 이력

가입 이메일/비밀번호를 처리하려고 모든 항목에 포괄 동의를 받으라는 뜻은 아니다. 계약 이행에 필요한 처리는 개인정보 보호법 제15조의 다른 근거를 사용할 수 있다. 동의를 근거로 삼는 선택 항목과 국외 이전은 필수 서비스와 구분하고, 거부 시 영향을 명확히 해야 한다.

근거:

- [개인정보 보호법 전체 본문: 제15·21·28조의8·29·30·31조](https://law.go.kr/lsInfoP.do?lsId=011357)
- [개인정보 처리방침 평가에서 실제 처리와의 일치를 강조한 개인정보보호위원회 안내](https://www.pipc.go.kr/np/cop/bbs/selectBoardArticle.do?bbsId=BS074&nttId=12130)
- [개인정보 보호법 시행령 제30조 안전성 확보조치](https://law.go.kr/LSW/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1025277165)

### 6.3 삭제·보유·정보주체 권리

- 프로젝트와 원고의 deletedAt는 사용자 복구 기능이지 법적 영구파기가 아니다.
- 계정 삭제는 관리자가 수행하면 연관 데이터를 cascade 삭제하지만 사용자가 요청할 공개 채널과 절차가 없다.
- 백업 스크립트는 최근 개수만 보존한다. 백업 주기가 달라지면 실제 기간도 달라진다.
- 원고 버전 수 제한은 전체 개인정보 보유기간을 대신하지 않는다.

권장 정책 예:

- 일반 삭제 후 30일 복구 유예, 이후 본 DB 영구삭제
- 계정 탈퇴 요청 확인 후 합리적인 처리기한 내 본 DB 삭제
- 백업은 고정 일수 보존 후 자동 만료, 긴급복원 시 이미 탈퇴한 계정을 재삭제하는 tombstone 절차
- 법정 보존 항목이 생기면 다른 데이터와 분리
- 데이터 내보내기 또는 요청 기반 사본 제공

정확한 기간은 운영 현실과 법적 근거에 맞춰 최종 결정해야 하며, 코드와 문서가 같아야 한다.

## 7. OpenAI 분석 특별 감사

### 7.1 실제 전송 범위

**src/lib/analysis/llm-story-analyzer.ts**는 다음을 [OpenAI Responses API endpoint](https://api.openai.com/v1/responses)로 보낸다.

- 프로젝트 제목, 설명, 장르, 대상 독자
- 챕터 제목과 메모
- 평문 원고 본문, 환경설정상 최대 18,000자
- 분석 지시문과 JSON 스키마

요청 본문에는 model, instructions, input, max_output_tokens, reasoning, text가 있고 **store: false가 없다.**

### 7.2 공급자 계약상 긍정 요소

- OpenAI API용 Services Agreement는 고객이 입력 권리를 보유하고, 당사자 사이에서는 고객이 출력을 소유한다고 규정한다.
- 고객이 명시적으로 동의하지 않는 한 Customer Content를 모델 개선에 사용하지 않는다고 규정한다.
- OpenAI DPA는 OpenAI를 처리자로 규정하고 보안·하위처리자·삭제 절차의 틀을 제공한다.

그러나 같은 계약은 고객이 입력 권리와 최종 출력의 적법성·정확성을 책임지고, 출력이 고유하지 않을 수 있다고 명시한다. OpenAI와 Editory 사이의 출력 권리가 최종 이용자에게 자동으로 이전되는 것도 아니므로 Editory 약관에서 사용자에게 필요한 권리를 부여해야 한다.

### 7.3 보존과 국외 이전

OpenAI 공식 Data Controls 문서상:

- API 데이터는 기본적으로 모델 학습에 사용되지 않는다.
- 기본 abuse monitoring 로그는 최대 30일 보존될 수 있다.
- Responses API application state는 기본 30일 보존 대상이며 store:false로 해당 상태 저장을 끌 수 있다.
- store:false를 넣어도 승인된 Zero Data Retention/Modified Abuse Monitoring이 없다면 abuse 로그 정책까지 자동으로 0일이 되지는 않는다.

OpenAI의 하위처리자 목록에는 여러 국가·클라우드 사업자가 있다. 실제 처리국은 Editory의 OpenAI 프로젝트 리전·데이터 레지던시·기능 설정에 따라 확정해야 한다. “미국으로만 이전”처럼 추측해 처리방침에 쓰면 안 된다.

근거:

- [OpenAI Services Agreement](https://openai.com/policies/services-agreement/)
- [OpenAI API Data Controls와 endpoint별 보존](https://developers.openai.com/api/docs/guides/your-data)
- [OpenAI Data Processing Addendum](https://openai.com/policies/data-processing-addendum/)
- [OpenAI Subprocessor List](https://openai.com/policies/sub-processor-list/)
- [OpenAI 비즈니스 데이터 학습 기본 제외 설명](https://openai.com/business-data/)

### 7.4 OpenAI를 켜기 전 완료 순서

1. 완료 전까지 **STORY_ANALYZER_PROVIDER=mock**으로 고정한다.
2. OpenAI 계정의 계약 주체, 프로젝트 소유자, DPA, 데이터 리전, ZDR/MAM 가능 여부를 확인한다.
3. 요청에 **store: false**를 넣고 회귀 테스트를 추가한다.
4. 메모·대상 독자 등 분석에 불필요한 필드를 제외하고 전송량을 최소화한다.
5. “실명·연락처·민감정보·타인의 비공개 원고를 입력하지 말라”는 경고를 둔다.
6. 별도 국외이전 동의를 받을지, 계약 이행 필요 근거와 정책 공개를 사용할지 법률 검토로 결정한다. Mock 대체수단이 있는 선택 기능이므로 별도 선택 동의가 더 보수적이다.
7. 동의를 쓰면 동의문 버전, 사용자, 시각, 이전 항목, 거부 여부를 기록하고 철회 경로를 제공한다.
8. 분석 결과 삭제 시 내부 DB와 공급자 보존의 차이를 설명한다.
9. OpenAI Usage Policies의 금지 콘텐츠를 이용약관과 운영 신고 절차에 반영한다.
10. OpenAI 기능은 성인에게만 제공하거나, 미성년 이용자에 대해 법정대리인 동의와 공급자 요구사항을 별도로 충족한다.

## 8. AI 기본법·표시·결과 책임

대한민국 AI 기본법은 2026-01-22 시행되었다. 제31조는 생성형 AI를 이용하는 제품·서비스임을 사전에 알리고, 생성형 AI가 만든 결과라는 사실을 표시하도록 한다. 시행령은 약관, 제품, UI 등으로 알릴 수 있고 사람 또는 기계가 판독할 수 있는 표시 방법을 인정한다.

현재 “AI 분석 실행” 확인창과 “OpenAI 분석” 배지는 좋은 출발점이고 AI 사용이 문맥상 명백하다는 주장도 가능하다. 다만 법 문구에 맞춘 다음 표시가 더 안전하다.

- 실행 전: “이 기능은 외부 생성형 AI를 사용하며 선택한 원고 내용이 OpenAI 및 그 처리 인프라로 전송됩니다.”
- 결과 상단: “생성형 AI가 생성한 분석 결과 · 제공자 OpenAI · 모델 · 생성시각”
- 내보내기/복사: 화면에서 사라지지 않도록 메타데이터 또는 각주 유지
- Mock 결과: “규칙 기반 Mock 분석”으로 구분해 생성형 AI와 혼동 방지
- 모든 결과: 사실·저작권·표절·법률 판단을 보증하지 않으며 사용자가 검토해야 함

근거:

- [AI 기본법 제31조 투명성 확보 의무](https://www.law.go.kr/LSW/lsSideInfoP.do?docCls=jo&joBrNo=00&joNo=0031&lsiSeq=282791&urlMode=lsScJoRltInfoR)
- [AI 기본법 시행령상 고지·표시 방법](https://www.law.go.kr/LSW/lsLinkCommonInfo.do?chrClsCd=010202&lspttninfSeq=198075)

## 9. 음성 기능

Editory 서버가 마이크 녹음을 파일로 저장하거나 자체 음성 API에 업로드하는 코드는 확인되지 않았다. 그러나 **src/hooks/useSpeechRecognition.ts**는 브라우저의 SpeechRecognition/webkitSpeechRecognition을 사용하고 온디바이스 처리를 요구하지 않는다.

MDN은 Chrome 같은 일부 브라우저가 서버 기반 인식 엔진을 사용하며 음성을 웹 서비스로 전송한다고 명시한다. 처리자는 브라우저·OS·설정에 따라 달라지므로 특정 사업자를 근거 없이 단정할 수 없다.

조치:

- 마이크 버튼을 누른 뒤가 아니라 시작 전에 외부 처리 가능성을 알린다.
- 지원 브라우저에서는 processLocally와 언어팩 사용을 우선 검토한다.
- 온디바이스가 아니면 기능을 쓰지 않을 선택권을 준다.
- 음성 자체는 Editory 서버에 저장하지 않는다는 사실과, 변환된 텍스트가 원고로 저장된다는 사실을 구분한다.
- 마이크 권한 거부·철회 방법을 처리방침/도움말에 적는다.

근거:

- [MDN SpeechRecognition: Chrome의 서버 기반 처리](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition)
- [MDN Web Speech API: 기본 서버 처리와 온디바이스 대안](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API)

## 10. 사용자 원고·이미지·AI 결과 약관

### 10.1 반드시 정할 조항

1. 사용자는 원고·이미지·설정에 대한 권리를 유지한다.
2. 사용자는 자신이 권리를 보유하거나 적법한 허락을 받은 콘텐츠만 입력한다.
3. Editory는 저장, 백업, 변환, 분석, 이용자 화면 표시를 위한 비독점적·제한적 처리 권한만 받는다.
4. 서비스 종료·탈퇴 후 그 권한이 언제 끝나는지 정한다.
5. 타인의 개인정보, 영업비밀, 미공개 원고, 불법·권리침해 콘텐츠 입력을 금지한다.
6. 권리침해 신고 연락처와 임시차단/삭제/이의 절차를 둔다.
7. AI 결과는 부정확하거나 다른 이용자 결과와 유사할 수 있고 표절·저작권 등록 가능성을 보증하지 않는다.
8. “유사 전개”는 표절 탐지 서비스가 아니라는 현재 문구를 약관에도 반영한다.
9. 베타 중 기능 변경·중단·데이터 손상 가능성과 사용자의 별도 백업 책임을 합리적으로 알린다.
10. 고의·중과실과 강행법상 책임까지 모두 면제하는 과도한 면책은 쓰지 않는다.

### 10.2 외부 이미지 URL

집필 참고 패널은 이용자가 입력한 URL을 브라우저가 직접 요청한다. 이때 이미지 호스트에 이용자의 IP와 현재 사이트 origin 일부가 전달될 수 있다. 다음 중 하나를 택한다.

- 허용 도메인·https만 받고 img에 referrerPolicy=no-referrer 적용
- 서버 프록시를 사용하되 SSRF 차단, 크기/형식 제한, 저장·삭제 정책을 새로 마련
- 외부 URL 기능을 닫고 로컬 업로드만 허용

관계도 로컬 이미지는 canvas JPEG로 다시 인코딩되어 DB에 들어가므로 메타데이터가 대체로 제거되는 긍정 요소가 있다. 집필 참고 로컬 이미지는 원본 data URL로 localStorage에 남으므로 기기 저장 사실을 알려야 한다.

## 11. “Editory” 상표·상호 위험

### 11.1 예비 검색 결과

이번 공개 웹 검색만으로도 다음 동일 명칭 사용을 확인했다.

- [editory.app — Editory LLC, “Edit with AI, Effortlessly”](https://editory.app/)
- [editory.news — 글을 영상으로 바꾸는 뉴스룸 SaaS](https://editory.news/)
- [국내 “에디토리” 사용 사례 — 음악 라이프스타일 숍](https://www.editori.kr/service/company.php)

앞의 두 서비스는 소프트웨어·편집·글 콘텐츠라는 점에서 Editory와 가깝다. 이것만으로 상대의 한국 등록상표나 Editory의 침해가 확정되는 것은 아니지만, “검색상 충돌 없음”이라고 결론낼 수 없는 충분한 경고 신호다.

### 11.2 필요한 전문조사

- 표장: EDITORY, Editory, 에디토리, 에디터리, 철자·호칭 유사어, 최종 로고
- 상품/서비스: 제9류 소프트웨어, 제42류 SaaS/AI, 필요 시 제41류 출판·창작교육
- 국가: 우선 대한민국, 이후 실제 제공 국가
- 데이터베이스: KIPRIS 국내 출원/등록/거절·소멸 이력, WIPO Madrid, 목표국 공식 DB
- 비등록 권리: 법인명, 앱스토어, 도메인, SNS, 업계의 선사용
- 결과: 그대로 출원, 식별력 있는 복합표장, 공존 가능성, 또는 조기 리브랜딩

KIPRIS/WIPO에서 단순 완전일치 검색만 하지 말고 호칭·유사군·지정상품을 함께 보는 변리사/상표 변호사 검토를 권한다. 공개 마케팅·유료화·도메인 대규모 투자를 그 뒤로 미룬다.

근거:

- [KIPRIS 공식 지식재산 검색](https://kipris.or.kr/kportal/search/search_patent.do)
- [WIPO Global Brand Database](https://www.wipo.int/en/web/global-brand-database)

## 12. 공급자 명칭·브랜드

- 제품 안에서 실제 제공자를 설명하기 위해 “OpenAI 분석”이라고 쓰는 것은 사실적 식별에 가깝다.
- OpenAI 로고는 사용하지 않고, 앱 이름에 GPT/OpenAI를 넣지 않으며, 제휴·인증·보증을 암시하지 않는다.
- 마케팅 페이지에는 필요하면 “OpenAI와 제휴하거나 보증받은 서비스가 아님”을 명시한다.
- OpenAI 서비스 계약의 publicity 조항과 최신 브랜드 가이드가 충돌하지 않도록 공개 광고 전 다시 확인한다.
- “Word 가져오기”는 DOCX 기능을 설명하는 지칭이지만 Microsoft 로고나 제휴 표시는 쓰지 않는다.

근거:

- [OpenAI Brand Guidelines](https://openai.com/brand/)

## 13. 운영·보안 관련 법무 관찰

긍정:

- 서버 액션이 인증·소유권을 직접 검사한다.
- 비밀번호는 bcrypt로 해시한다.
- 세션은 HttpOnly, SameSite=Lax이고 운영에서 Secure다.
- 로그인/가입 요청 제한은 원래 식별자를 그대로 저장하지 않도록 HMAC 처리한다.
- 운영 로그는 원고·토큰·비밀값을 남기지 않는 허용목록 방식이다.
- SQLite WAL, 백업 무결성 검사, 복원 절차가 있다.

추가 필요:

- 개인정보 안전성 확보조치 내부관리계획, 접근권한 목록, 정기 점검 기록
- 침해사고 판단·통지·신고 절차와 연락망
- Cafe24 계정 MFA, 최소권한, 관리자 계정 분리
- 운영 DB와 백업 암호화/접근권한 및 외부 백업 위치
- 개인정보 처리방침과 실제 코드·환경설정의 정기 대조

보안 기술이 좋다는 사실은 처리방침·보유기간·국외이전 근거의 부재를 대신하지 않는다.

## 14. 출시 게이트 체크리스트

### Gate A — 외부 테스터 초대 전

- [ ] 실제 운영자명·연락처·개인정보 보호책임자 확정
- [ ] 개인정보 처리방침 게시 및 가입/로그인/설정에서 상시 링크
- [ ] 이용약관·콘텐츠/저작권 정책 게시, 약관 버전과 동의/확인 기록
- [ ] 권리행사·계정삭제·침해신고 이메일 또는 화면 마련
- [ ] soft delete 복구기간, 영구삭제, 백업 만료 기준 확정
- [ ] THIRD_PARTY_NOTICES와 Geist/Lucide/Feather 고지 게시
- [ ] 자체 코드 권리자와 proprietary/OSS 정책 확정
- [ ] 테스터 연령과 대한민국 한정 범위 확인
- [ ] OpenAI는 Mock으로 유지

### Gate B — OpenAI 분석 활성화 전

- [ ] OpenAI 계정 계약주체·DPA·리전·하위처리자·보존 설정 확인
- [ ] store:false 적용 및 테스트
- [ ] 전송 필드 최소화, 민감정보 경고
- [ ] 국외이전 법적 근거와 필수 세부사항 공개
- [ ] 선택 동의를 사용할 경우 버전·시각·철회 기록
- [ ] 생성형 AI 사전 고지와 결과 라벨
- [ ] OpenAI 장애·삭제·정보주체 요청 대응 절차

### Gate C — 공개·유료 출시 전

- [ ] Editory/에디토리 상표 전문 선행조사 및 출원/명칭 결정
- [ ] 목표 국가별 개인정보·소비자·AI 규제 범위 재검토
- [ ] 사업자·통신판매·가격·환불·청약철회·세금 표시
- [ ] 외부 이미지 URL과 음성서비스 개인정보 설계 완료
- [ ] 사용자 콘텐츠 신고·차단·이의 절차 운영 테스트
- [ ] 배포 형태가 Docker/온프레미스로 바뀌면 LGPL 등 재감사

## 15. 확인이 필요한 소유자 질문

다음 사실은 저장소만으로 확인할 수 없으며 최종 문서 작성 전에 운영자가 답해야 한다.

1. 서비스 운영 주체가 개인인지 법인인지, 표시할 상호·주소·이메일은 무엇인가?
2. 테스터는 모두 성인인가? 대한민국 외 이용자가 있는가?
3. Cafe24의 정확한 상품·계약법인·서버 국가·백업 리전은 어디인가?
4. OpenAI API 계정은 개인/법인 중 누구 소유이고 DPA·데이터 리전·ZDR/MAM 설정은 무엇인가?
5. 원고와 계정의 희망 복구기간, 탈퇴 처리기한, 백업 보존일은 얼마인가?
6. 저장소는 계속 비공개인가? 외주·공동개발자가 있었고 권리양도 문서가 있는가?
7. Claude 디자인을 만들 때 참조 스크린샷·유료 템플릿·고객 자료를 프롬프트에 넣었는가?
8. “Editory” 명칭으로 이미 도메인·SNS·사업자·상표 출원을 했는가?
9. 베타 이후 결제, 광고, 분석/추적 도구, 이메일 마케팅을 넣을 계획이 있는가?

## 16. 최종 의견

**엔진 라이선스만 놓고 보면 Editory는 상용 비공개 SaaS로 운영 가능한 구조다.** React Flow attribution 숨김, TipTap, Prisma/SQLite, Mammoth, Lucide, Geist 사용 자체가 출시를 막지 않으며 현재 전체 소스 공개 의무도 없다.

하지만 제품 전체의 법무 준비 상태는 아직 “문제 없음”이 아니다. 가장 큰 문제는 오픈소스가 아니라:

1. 개인정보 처리방침·이용약관·권리행사/파기 절차 부재
2. OpenAI 원고 전송의 국외이전·보존·표시 미정리
3. 동일한 Editory 명칭의 AI/콘텐츠 소프트웨어 선사용
4. 제3자 코드·아이콘·폰트 고지 부재
5. 사용자 원고·이미지·AI 결과의 계약상 권리 배분 부재

따라서 **Mock 전용 상태를 유지하고 Gate A를 먼저 완료한 뒤 비공개 베타를 여는 것**이 합리적인 순서다. OpenAI는 Gate B 뒤에, 공개·유료 마케팅은 상표 전문조사까지 끝난 뒤에 켜야 한다.
