# Editory Cafe24 배포 메모

Editory는 Next.js 서버 앱입니다. 정적 HTML만 올리는 일반 웹호스팅/FTP 배포로는 실행할 수 없고, Node.js 앱을 실행할 수 있는 Cafe24 Node.js 호스팅 또는 VPS가 필요합니다.

## 권장 선택

- 가장 안정적인 선택: Cafe24 개발언어 VPS 또는 일반 VPS
- 가능하지만 제약이 있는 선택: Cafe24 Node.js 호스팅
- 부적합: PHP/Apache 중심 일반 웹호스팅

Cafe24 안내 기준으로 Node.js 호스팅은 Git으로 소스를 올리며, Node.js 호스팅 자체는 SSL 인증서 설치를 지원하지 않습니다. Editory 인증 쿠키는 운영 환경에서 HTTPS가 필수이므로, SSL을 종단할 수 있는 VPS의 nginx/Apache 구성이나 동등한 HTTPS 프록시 뒤에 배포해야 합니다.

## 서버 요구사항

- Node.js 20.9 이상
- npm
- Git
- SQLite 파일을 저장할 수 있는 영구 디스크
- 앱 실행 포트 1개

## 최초 배포

서버에서:

```bash
git clone https://github.com/seongjin971/Editory.git
cd Editory
cp .env.production.example .env
nano .env
```

`.env`에서 반드시 바꿉니다.

```bash
DATABASE_URL="file:./prod.db?connection_limit=1"
SESSION_SECRET="32자 이상 랜덤 문자열"
AUTH_RATE_LIMIT_SECRET="SESSION_SECRET과 다른 32자 이상 랜덤 문자열"
ADMIN_EMAIL="관리자 이메일"
TESTER_EMAIL="test@test.com"
TESTER_PASSWORD="테스터에게 줄 비밀번호"
TESTER_SIGNUP_INVITE_CODE="테스터에게 공유할 초대 코드"
NODE_ENV="production"
PORT="3000"
NEXT_PUBLIC_BASE_PATH=""
NEXT_PUBLIC_SITE_URL="https://도메인"
SESSION_COOKIE_SECURE="true"
# 신뢰하는 프록시가 X-Forwarded-For를 덮어쓰거나 추가할 때만 true
AUTH_TRUST_PROXY="true"
```

테스터는 `/signup`에서 이메일, 12자 이상이면서 UTF-8 72바이트 이하인 비밀번호, `TESTER_SIGNUP_INVITE_CODE`를 입력해 직접 가입할 수 있습니다. 모집이 끝나면 초대 코드를 변경하고 앱을 재시작해 기존 코드를 만료시킵니다.

`ADMIN_EMAIL`과 동일한 이메일로 로그인하면 전역 설정에서 `계정 관리`를 열 수 있습니다. 여기서 테스터 계정 생성, 비밀번호 재설정, 계정 삭제가 가능하며 삭제된 계정의 프로젝트와 원고도 함께 삭제됩니다.

테스터별 계정을 분리하려면 단일 `TESTER_EMAIL` 대신 아래처럼 계정 목록을 넣습니다. JSON은 실제 `.env`에서 한 줄로 작성해도 됩니다.

```bash
TESTER_ACCOUNTS_JSON='[
  {"email":"tester01@example.com","password":"각자-다른-비밀번호-01"},
  {"email":"tester02@example.com","password":"각자-다른-비밀번호-02"}
]'
```

초기 설치/마이그레이션/테스터 생성/빌드:

```bash
npm run deploy:init
```

실행:

```bash
npm run start
```

PM2를 쓸 수 있는 서버라면:

```bash
npm install -g pm2
mkdir -p logs
pm2 start ecosystem.config.cjs
pm2 save
```

PM2 로그가 계속 커지지 않도록 logrotate 모듈도 함께 설치합니다. 예시는 로그 파일이 10MB를 넘으면 회전하고 14개만 보관합니다.

```bash
pm2 install pm2-logrotate
pm2 set pm2-logrotate:max_size 10M
pm2 set pm2-logrotate:retain 14
```

## 헬스체크와 외부 모니터링

앱은 `GET /api/health`에서 DB 연결을 확인합니다. `SELECT 1`이 성공하면 `{ "ok": true }`와 200을 반환하고, 실패하면 503을 반환합니다. 배포 후 `curl https://도메인/api/health`로 확인한 뒤 UptimeRobot 같은 외부 모니터링에서 같은 URL을 5분 간격 HTTP(s) 모니터로 등록하면 서버 다운이나 DB 연결 문제를 빨리 알 수 있습니다.

## DB 백업

운영 DB는 배포 폴더의 `prisma/prod.db`를 사용합니다. 서버에서 `sqlite3` CLI를 설치한 뒤 백업 스크립트를 실행합니다.

```bash
sudo apt install -y sqlite3
bash scripts/backup-db.sh
```

백업 파일은 `backups/`에 생성되며 최근 14개만 보관합니다. 매일 새벽 4시에 자동 백업하려면 `crontab -e`에 아래 예시를 등록합니다.

```cron
0 4 * * * cd /path/to/Editory && bash scripts/backup-db.sh
```

## 업데이트 배포

운영 데이터가 있는 서버에서는 `npx prisma db seed`를 반복 실행하지 않습니다. 개발용 seed는 샘플 데이터를 다시 만들 수 있습니다.

```bash
git pull
npm run deploy:update
pm2 restart editory
```

PM2를 쓰지 않는다면 실행 중인 Node 프로세스를 중지한 뒤 `npm run start`를 다시 실행합니다.

## 테스터 계정 생성/갱신

`.env`의 `TESTER_ACCOUNTS_JSON`을 수정한 뒤:

```bash
npm run auth:ensure-testers
pm2 restart editory
```

이 명령은 명단의 계정을 생성하거나 비밀번호를 갱신하며 기존 사용자나 프로젝트를 삭제하지 않습니다.

## 단일 테스터 계정 재설정

`.env`의 `TESTER_PASSWORD`를 새 값으로 바꾼 뒤:

```bash
npm run auth:ensure-tester
pm2 restart editory
```

또는 임시로 한 번만 바꾸려면:

```bash
npm run auth:reset-tester -- 새비밀번호
```

## 테스터에게 전달할 것

- 접속 링크: `https://도메인`
- 이메일/비밀번호: 각 테스터에게 배정한 개별 계정

## 기존 도메인 아래 경로로 붙일 때

이미 같은 서버의 80번 포트에 다른 서비스가 있다면 Editory를 `/editory` 같은 하위 경로로 붙일 수 있습니다. 이때 `.env`에 아래 값을 추가한 뒤 다시 빌드합니다.

```bash
NEXT_PUBLIC_BASE_PATH="/editory"
npm run build
pm2 restart editory --update-env
```

Apache를 쓰는 경우 기존 `/` 프록시보다 위에 아래 규칙을 둡니다.

```apache
ProxyPass /editory http://127.0.0.1:3200/editory
ProxyPassReverse /editory http://127.0.0.1:3200/editory
ProxyPass /editory/ http://127.0.0.1:3200/editory/
ProxyPassReverse /editory/ http://127.0.0.1:3200/editory/
```

## 주의

- `.env`와 `prisma/prod.db`는 GitHub에 올리지 않습니다.
- SQLite는 MVP 테스트용으로 충분하지만, 동시에 여러 사용자가 장시간 쓰는 운영 서비스로 커지면 PostgreSQL 전환을 권장합니다.
- Word 업로드를 쓰므로 서버 액션 업로드 한도는 16MB로 설정되어 있습니다.
- 운영 모드에서는 HTTP 로그인을 허용하지 않습니다. 로컬 개발에서만 `npm run dev`와 `http://127.0.0.1:3000`을 사용하고, 배포 환경은 처음부터 `NEXT_PUBLIC_SITE_URL="https://..."`, `SESSION_COOKIE_SECURE="true"`로 구성합니다.

## 이지업 StartUP 실전 절차 (Ubuntu 24.04 / OS+APM / HTTPS)

카페24 이지업 서버호스팅 StartUP(1CPU/1GB/25GB)에 올리고, 도메인 + 무료 SSL로 `https://` 링크를 만들고, 같은 서버에 다른 서비스도 추가하는 구성이다.

### 다중 서비스 구조

Apache(APM 포함)를 단일 진입점(80/443)으로 두고, 앱마다 내부 포트에서 돌린 뒤 (서브)도메인으로 라우팅한다.

```
인터넷 ──443/80──> Apache
                     ├─ editory.example.com → 127.0.0.1:3000  (Next/PM2)
                     ├─ app2.example.com    → 127.0.0.1:3001  (다른 Node 앱/PM2)
                     └─ blog.example.com    → DocumentRoot     (PHP/정적, APM 그대로)
```

### 0. 도메인 DNS

도메인의 A레코드를 서버 공인 IP로 지정한다. 없으면 카페24에서 등록하거나 보유 도메인을 연결한다.

### 1. 접속

카페24는 보안상 root 직접 로그인 대신 SSH 키페어로 일반 계정에 접속한 뒤 `sudo`로 권한을 올린다. 호스팅관리 > 보안관리에서 Shell(SSH) 접속을 허용으로 둔다.

### 2. swap 2GB (1GB RAM 빌드 OOM 방지, 필수)

`next build`가 1GB RAM에서 강제 종료될 수 있으므로 배포 전에 swap을 만든다.

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

### 3. Node 20 설치 (앱 요구사항 ≥ 20.9)

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs git
```

이후 위 "최초 배포"의 `git clone` → `.env` → `npm run deploy:init` → PM2 순서를 그대로 진행한다. `.env`에서는 `NEXT_PUBLIC_SITE_URL="https://도메인"`, `SESSION_COOKIE_SECURE="true"`로 둔다.

### 4. Apache 리버스 프록시

```bash
sudo a2enmod proxy proxy_http
```

도메인 VirtualHost에 아래를 둔다.

```apache
ProxyPreserveHost On
ProxyPass / http://127.0.0.1:3000/
ProxyPassReverse / http://127.0.0.1:3000/
```

### 5. 무료 SSL (HTTPS)

```bash
sudo apt install -y certbot python3-certbot-apache
sudo certbot --apache -d 도메인
```

certbot이 443 설정과 HTTP→HTTPS 리다이렉트를 자동으로 잡아준다.

### 6. 포트 개방

카페24 보안/방화벽 패널에서는 80/443만 허용하고 애플리케이션 포트(예: 3000)는 외부에 공개하지 않는다. 배포 전 점검은 서버 내부의 `127.0.0.1` 또는 SSH 터널을 사용한다.

### 다른 서비스 추가

- Node 앱: 새 포트(3001…)로 PM2 등록 → 새 서브도메인 VirtualHost에서 그 포트로 ProxyPass → `sudo certbot --apache -d 새도메인`.
- PHP/정적: APM을 그대로 쓰고 새 VirtualHost에 DocumentRoot만 지정.

### 주의 (관리형 서버 특성)

이지업은 카페24 빌드 Apache + 보안설정 환경일 수 있어, 도메인 연결·SSL·포트 개방이 표준 우분투와 다를 수 있다. 위 수동 절차(vhost/certbot)가 막히면 카페24 호스팅 패널의 도메인 연결/SSL 메뉴와 고객센터 안내를 따른다.

### 사양 관련

1GB RAM은 Editory + 경량 서비스 1~2개에는 충분하지만, Node/Next 앱을 여러 개 동시에 돌리면 빠듯하다. 서비스가 늘면 이지업의 상위 사양으로 변경한다.
