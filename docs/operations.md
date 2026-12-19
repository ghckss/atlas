# Operations

## 환경변수

- `PORT`
- `HTTP_HOST`
- `HTTP_MAX_BODY_BYTES`
- `ATLAS_DEMO_HTTP_ENABLED`
- `ATLAS_DEMO_HTTP_SECRET`
- `DATABASE_URL`
- `POSTGRES_PORT`
- `DISCORD_BOT_TOKEN`
- `DISCORD_BOT_USER_ID`
- `DISCORD_APPLICATION_ID`
- `DISCORD_ENABLE_GATEWAY`
- `DISCORD_GUILD_ID`
- `DISCORD_OWNER_USER_IDS`
- `LLM_PROVIDER`
- `LLM_LOG_FILE`
- `OPENAI_API_KEY`
- `OPENAI_MODEL`
- `OPENAI_BASE_URL`
- `CODEX_CLI_COMMAND`
- `CODEX_CLI_MODEL`
- `CODEX_CLI_PROFILE`
- `CODEX_CLI_SANDBOX`
- `CODEX_CLI_WORKDIR`
- `CODEX_CLI_OSS`
- `CODEX_CLI_LOCAL_PROVIDER`
- `DISCORD_GIT_APPROVAL_ENABLED`
- `DISCORD_GIT_APPROVAL_WORKDIR`
- `DISCORD_GIT_APPROVAL_WORKSPACE_ROOTS`
- `DISCORD_GIT_APPROVAL_REMOTE`
- `DISCORD_GIT_APPROVAL_DEFAULT_COMMIT_MESSAGE`
- `LLM_REQUEST_TIMEOUT_MS`
- `EMBEDDING_PROVIDER`
- `EMBEDDING_MODEL`
- `EMBEDDING_DIMENSIONS`
- `MEM0_API_KEY`
- `MEM0_BASE_URL`
- `N8N_API_URL`
- `N8N_API_KEY`
- `N8N_WEBHOOKS_ENABLED`
- `N8N_WEBHOOK_SECRET`
- `HERMES_NEWS_COLLECTION_URL`
- `HERMES_NEWS_BRIEFING_WEBHOOK_URL`
- `HERMES_SCHEDULE_BRIEFING_WEBHOOK_URL`
- `SCHEDULE_TIMEZONE`
- `SCHEDULE_BRIEFING_DISCORD_CHANNEL_ID`
- `GOOGLE_CALENDAR_ENABLED`
- `GOOGLE_CALENDAR_AUTH_TYPE`
- `GOOGLE_CALENDAR_ID`
- `GOOGLE_CALENDAR_CLIENT_ID`
- `GOOGLE_CALENDAR_CLIENT_SECRET`
- `GOOGLE_CALENDAR_REFRESH_TOKEN`
- `GOOGLE_CALENDAR_SERVICE_ACCOUNT_KEY_FILE`
- `GOOGLE_CALENDAR_DEFAULT_EVENT_DURATION_MINUTES`
- `NEWS_PROVIDERS`
- `NEWS_QUERY`
- `NEWS_GOOGLE_LANGUAGE`
- `NEWS_GOOGLE_COUNTRY`
- `NEWS_MAX_ARTICLES`
- `NEWS_SOURCE_URLS`
- `NEWS_COLLECTION_TIMEOUT_MS`
- `NEWS_BRIEFING_DISCORD_CHANNEL_ID`

## macOS 상시 실행

다른 프로젝트와 포트가 겹치지 않도록 `.env`의 `PORT=3100`,
`POSTGRES_PORT=55432`, `DATABASE_URL=postgres://postgres:postgres@localhost:55432/hermes`를 사용한다.
Docker의 n8n에서 접근하는 세 `HERMES_*_URL`도 `http://host.docker.internal:3100`을 가리켜야 한다.
Hermes는 `HTTP_HOST=127.0.0.1`로 로컬에만 바인딩한다. Docker Desktop의
n8n에서 `host.docker.internal:3100/health`가 응답하는지도 확인한다.

```bash
docker compose up -d postgres
pnpm db:migrate
pnpm service:install
pnpm n8n:sync
```

`service:install`은 현재 Node 실행 경로와 PATH를 사용하는 macOS LaunchAgent를 등록한다.
로그인 시 자동 시작하며 프로세스가 종료되면 15초 간격으로 재시작한다. `.env`는 실행할 때
읽으므로 plist에 토큰을 복사하지 않는다. Node 설치 경로를 변경하면 다시 설치한다.
운영 로그는 `logs/runtime.log`, LLM 호출 로그는 기존 `pnpm logs`로 확인한다.

```bash
pnpm service:status
pnpm service:restart
pnpm service:stop
tail -f logs/runtime.log
```

`service:stop`은 현재 로그인 세션의 서비스를 중지한다. 다음 로그인에는 다시 시작한다.
일반 `pnpm start`와 LaunchAgent를 동시에 실행하지 않는다. 이 구성은 사용자가 로그인하고
Mac과 Docker가 실행 중이어야 한다. 절전 중에는 정시 발송이 지연될 수 있다.
포트나 토큰을 바꿨다면 `pnpm service:restart`와 `pnpm n8n:sync`를 모두 실행한다.
Codex 전역 모델 설정이 변경돼도 봇에 영향을 주지 않게 `CODEX_CLI_MODEL`에
해당 계정에서 실제 실행을 확인한 모델을 명시한다.

### 2026-11-15 복구 기록

Hermes 프로세스가 중단된 동안 다른 프로젝트가 3000과 5432 포트를 사용했고,
n8n은 기존 3000 주소로 호출하다 뉴스·일정 노드에서 404로 실패했다.
Hermes DB는 9월 1일 종료된 이후 재시작 정책이 없어 중단돼 있었다.
Codex는 전역 모델을 상속했으며 재현 검사에서 `model_not_found`로 실패했다.

기존 DB 볼륨을 유지한 채 55432로 복구하고 Hermes를 3100의 로컬 주소로 옮겼다.
LaunchAgent를 설치하고 n8n 두 workflow의 URL과 활성 스케줄을 갱신했다.
봇의 `CODEX_CLI_MODEL`은 실제 응답을 확인한 `gpt-5.6-sol`로 고정했다.
Docker 내부에서 뉴스 수집·LLM 요약·Calendar 조회, Mem0 검색, Discord 로그인과
채널 접근, 프로세스 종료 후 자동 재시작을 확인했다. 테스트에서 Discord 메시지를 발송하지 않았다.

### 2026-12-19 점검 및 수정

서버와 DB는 실행 중이었다. 최근 요청은 Atlas 봇 전용 역할 멘션이었으며,
사용자 멘션만 처리하던 Gateway에서 `missing-bot-mention`으로 무시됐다.
이제 Discord가 관리하고 `tags.botId`가 Atlas 본인인 역할만 사용자 멘션으로 정규화한다.
다른 봇의 역할이나 일반 역할은 요청을 실행하지 않는다.

일정 모달의 `Unknown interaction` 오류는 Calendar 요청 전에 응답을 예약하지 않아 발생했다.
모달 제출은 즉시 `deferReply`하고 Calendar 작업이 끝나면 예약한 응답을 수정한다.
서버 로그에는 시각을 기록하며 Discord 오류의 요청 URL이나 토큰 속성 전체를 출력하지 않는다.
모달의 수신, 응답 예약 완료, Calendar 저장 성공, 실패를 interaction id로 연결해 기록한다.
오류를 사용자에게 안내한 경우에도 실패 원인을 서버 로그에 남긴다.
등록 점검에서는 실제 `ScheduleService.addEvent`로 알림을 끈 임시 일정을 생성하고,
Calendar에서 재조회한 뒤 해당 진단 일정만 삭제해 쓰기 권한과 정리까지 확인했다.

기존 `gpt-5.6-sol`은 이 계정에서 `model_not_in_accessible_catalog`로 실패했다.
[공식 모델 교체 안내](https://learn.chatgpt.com/docs/models?surface=cli)에 따라 계정 접근을 확인하고,
실제 응답을 검증한 `gpt-6-luna`와 이미 설치된 ChatGPT 앱의 Codex CLI를 `.env`에 지정했다.
`CODEX_CLI_COMMAND`를 지정했으면 PATH의 `codex`와 버전이 다를 수 있으므로 지정한 실행 파일을 확인한다.

오늘 일정 실행 이력은 없었고, 마지막 전송 성공은 12월 18일이었다.
Mac 전원 로그에는 오전 10시 전후 절전 유지보수 상태와 14:44 일반 Wake가 기록돼 있었다.
n8n 워크플로우를 동기화하고 프로세스를 재시작해 오전 10시 트리거를 재등록했다.
Mac이 잠들거나 꺼져 있으면 로컬 n8n은 정시 실행을 보장하지 못한다.
정시 발송이 필수라면 절전 없이 켜진 호스트에서 운영해야 한다.

## Discord 운영 규칙

- 봇이 접근 가능한 서버 내 모든 채널에서 봇 사용자 또는 해당 봇의 관리형 전용 역할 멘션을 chat으로 처리한다.
- bot mention이 없는 일반 채널 메시지는 무시한다.
- DM은 Owner 개인 작업이나 민감한 응답에 한해 제한적으로 처리한다.
- 설정 변경과 시스템 변경은 Owner 권한으로 제한한다.
- `/일정` slash command는 본인에게만 보이는 날짜 선택 화면을 열고, 날짜와 시간을 선택한 뒤 Google Calendar에 저장한다.
- `/작업승인` slash command는 Owner 전용이며, 봇이 남긴 승인 대기 변경사항을 저장소별로 commit 후 push한다. 성공하거나 commit할 변경사항이 없으면 명령을 실행한 Discord thread를 자동으로 닫는다.
- 자연어 일정 조회와 정기 브리핑은 Google Calendar의 실제 이벤트를 읽는다.

Discord slash command를 등록하거나 갱신하려면 다음 명령을 실행한다. `DISCORD_GUILD_ID`가 있으면 해당 서버에만 빠르게 반영하고, 없으면 global command로 등록한다.

일정 등록 순서:

1. 연도, 월, 일을 드롭다운으로 선택한다. 연도 목록은 선택 연도 중심으로 갱신된다.
2. 날짜 목록은 Discord의 25개 항목 제한 때문에 `1-25일`과 `26-말일`로 나눈다.
3. `다음`을 누르면 일정 추가 모달이 열린다. 시는 00-23시, 분은 5분 단위 드롭다운이다.
4. 일정명과 선택 메모를 입력하고 제출하면 Google Calendar에 저장한다.

연도·월을 변경하면 말일에 맞춰 날짜를 보정한다. 예를 들어 1월 31일에서 2월로 바꾸면
평년에는 28일, 윤년에는 29일이 된다. 날짜 선택 상태는 component custom id에 포함돼
서버 재시작 후에도 유지되고, 요청한 사용자만 해당 선택 화면을 조작할 수 있다.
업데이트 전에 이미 열려 있던 텍스트 입력 모달의 제출도 호환 처리한다.

```bash
pnpm discord:commands:sync
```

## LLM Provider 운영

기본 runtime은 `LLM_PROVIDER=template`로 동작하며, 이는 로컬 wiring과 workflow 검증용 응답기이다. 실제 운영 답변은 OpenAI API 또는 로컬 Codex CLI 중 하나를 선택해서 받는다. provider 변경 후에는 Hermes runtime을 재시작해야 한다.

OpenAI API를 직접 호출하려면 다음 값을 설정한다.

```env
LLM_PROVIDER=openai
LLM_LOG_FILE=logs/llm-runtime.log
OPENAI_API_KEY=...
OPENAI_MODEL=gpt-5.6
OPENAI_BASE_URL=https://api.openai.com
LLM_REQUEST_TIMEOUT_MS=30000
```

OpenAI provider는 Responses API를 호출한다.

LLM runtime 로그는 provider와 무관하게 `LLM_LOG_FILE` 하나에 JSON Lines 형식으로 저장한다. 각 이벤트에는 `provider` 필드가 포함되므로 `openai`와 `codex-cli` 실행을 같은 파일에서 구분할 수 있다. 프롬프트 본문과 API key는 저장하지 않고, `soul`, `model`, 요청/응답 크기, 상태 코드, request id, duration, 오류 메시지 같은 운영 진단 정보만 남긴다.

최근 LLM 로그를 확인하면서 실시간으로 따라가려면 provider와 무관하게 다음 명령을 사용한다.

```bash
pnpm logs
```

마지막 100줄만 보고 종료하려면 다음처럼 실행한다.

```bash
pnpm logs -- --latest
```

`pnpm logs`는 `LLM_LOG_FILE` 하나를 따라간다. 어떤 provider로 실행됐는지는 각 JSONL 이벤트의 `provider` 값을 확인한다.

OpenAI API key 대신 로컬 Codex CLI를 통해 답변을 생성하려면 먼저 터미널에서 `codex login` 또는 사용할 로컬 provider 설정을 완료한 뒤 다음 값을 설정한다.

```env
LLM_PROVIDER=codex-cli
LLM_LOG_FILE=logs/llm-runtime.log
CODEX_CLI_COMMAND=codex
CODEX_CLI_MODEL=
CODEX_CLI_PROFILE=
CODEX_CLI_SANDBOX=read-only
CODEX_CLI_WORKDIR=/Users/hwanghochan/workspace
LLM_REQUEST_TIMEOUT_MS=120000
```

Codex CLI provider는 `codex exec`를 stdin 기반으로 실행하고 최종 메시지만 Discord 응답으로 사용한다. 기본값은 `read-only` sandbox이므로 답변 생성 중 파일을 수정하지 않는다. 여러 프로젝트 파일 분석까지 CLI에 맡기고 싶을 때는 `CODEX_CLI_WORKDIR`를 `/Users/hwanghochan/workspace`처럼 공통 작업 루트로 지정한다.

Discord 봇이 코드 수정까지 수행하게 하려면 sandbox를 `workspace-write`로 바꾸고 Git 승인 기능을 켠다. Codex CLI는 파일 수정까지만 수행하며, commit/push는 Owner가 `/작업승인` slash command를 실행했을 때만 수행한다.

```env
CODEX_CLI_SANDBOX=workspace-write
DISCORD_GIT_APPROVAL_ENABLED=true
DISCORD_GIT_APPROVAL_WORKDIR=
DISCORD_GIT_APPROVAL_WORKSPACE_ROOTS=/Users/hwanghochan/workspace
DISCORD_GIT_APPROVAL_REMOTE=origin
DISCORD_GIT_APPROVAL_DEFAULT_COMMIT_MESSAGE=chore: apply Discord-approved changes
```

`DISCORD_GIT_APPROVAL_WORKSPACE_ROOTS`를 설정하면 root 아래 git 저장소를 탐색하고, 해당 요청으로 실제 변경된 저장소만 `/작업승인` 후보가 된다. 요청 처리 전에 변경 대상 저장소가 이미 dirty였으면 봇이 변경을 만들더라도 자동 commit/push를 차단한다. 기존 변경과 봇 변경을 안전하게 분리할 수 없기 때문이다.

Ollama 또는 LM Studio 같은 Codex CLI의 OSS/local provider를 쓰려면 다음 값을 추가한다.

```env
CODEX_CLI_OSS=true
CODEX_CLI_LOCAL_PROVIDER=ollama
```

Codex CLI runtime 로그도 같은 `LLM_LOG_FILE`에 기록된다. 로그 확인 커맨드는 OpenAI와 동일하게 `pnpm logs`를 사용한다.

## n8n Workflow 운영

Workflow의 기본 관리 단위는 JSON export와 Markdown 문서이다. JSON 파일은 Git으로 버전 관리하고, 같은 폴더의 README에 목적, 트리거, 입력, 출력, 환경변수, 장애 대응을 기록한다.

Atlas runtime에서 webhook을 받으려면 `N8N_WEBHOOKS_ENABLED=true`와 충분히 긴 `N8N_WEBHOOK_SECRET`을 함께 설정한다. 비활성 상태에서는 briefing webhook 경로가 `404`를 반환한다.

뉴스 브리핑 흐름:

1. Scheduler가 매일 10:00 Asia/Seoul에 실행
2. `HERMES_NEWS_COLLECTION_URL` 호출
3. Hermes runtime이 `NEWS_PROVIDERS`와 `NEWS_QUERY`로 뉴스를 수집하고 `{ articles }`로 정규화
4. Hermes webhook 요약
5. `shouldSend=true`일 때 Discord REST API로 전송
6. 메시지가 Discord 2000자 제한을 넘으면 첫 메시지 아래 thread를 만들고 나머지 내용을 thread에 이어서 전송

JSON export를 n8n 인스턴스에 반영하려면 `N8N_API_URL`과 `N8N_API_KEY`를 설정한 뒤 다음 명령을 실행한다.

```bash
pnpm n8n:sync
```

동기화 스크립트는 workflow name을 기준으로 기존 workflow를 찾아 `PUT`으로 업데이트하고, 없으면 `POST`로 생성한다. 기존 workflow가 active 상태였으면 업데이트 후 deactivate/activate를 한 번 수행해 n8n 스케줄 트리거를 다시 등록한다. Git에 저장된 workflow JSON의 `{{ENV:NAME}}` placeholder는 `pnpm n8n:sync` 실행 시 `.env` 값으로 치환되어 n8n에 전송된다. n8n 실행 중에는 `$env`를 참조하지 않는다.

Docker로 n8n을 운영할 때 workflow가 active인데 정시 실행 이력이 생성되지 않으면 n8n 프로세스의 cron 등록 상태가 DB의 active 상태와 어긋난 것이다. 이때는 `docker logs --timestamps n8n`에서 `Start Active Workflows`와 `Activated workflow` 로그를 확인하고, 필요하면 `docker restart n8n`으로 active workflow cron을 다시 로드한다.

뉴스 브리핑의 `Send Discord` 노드는 n8n Discord credential을 사용하지 않는다. `DISCORD_BOT_TOKEN`과 `NEWS_BRIEFING_DISCORD_CHANNEL_ID`는 sync 시점에 workflow payload로 주입되며 Discord REST API 호출에 사용된다. `Prepare Discord Message` 노드는 빈 메시지를 걸러내고 Discord 2000자 제한을 재확인하며, `Send Discord`는 raw JSON body로 `{ content, flags, allowed_mentions }`를 전송한다. `flags=4`는 링크 embed preview를 억제한다. 추가 메시지가 있으면 `Create Discord Thread`가 첫 메시지 아래 thread를 만들고 `Send Thread Message`가 나머지를 전송한다. 외부 HTTP 및 Discord 전송 노드는 실패 시 최대 3회 재시도한다.

일정 브리핑 workflow는 매일 10:00 Asia/Seoul에 `HERMES_SCHEDULE_BRIEFING_WEBHOOK_URL`을 호출한다. 매월 1일에는 월간 일정 요청도 함께 생성한다. Discord 전송에 필요한 `SCHEDULE_BRIEFING_DISCORD_CHANNEL_ID`와 `DISCORD_BOT_TOKEN`도 sync 시점에 workflow payload로 주입된다. 일정 전용 env가 없으면 sync 스크립트는 `HERMES_NEWS_BRIEFING_WEBHOOK_URL`의 `/webhooks/news-briefing` 경로를 `/webhooks/schedule-briefing`으로 바꾸고, `NEWS_BRIEFING_DISCORD_CHANNEL_ID`를 일정 채널 fallback으로 사용한다.

## Google Calendar 운영

Google Calendar 연동은 기본 비활성화 상태이다. 일정 등록, 자연어 일정 조회, 정기 일정 브리핑은 Google Calendar를 원본으로 사용하므로 운영 환경에서는 반드시 활성화해야 한다. 인증은 OAuth refresh token 또는 서비스 계정을 지원한다.

OAuth를 사용할 때는 Google Cloud OAuth Client를 만들고 Calendar API를 활성화한 뒤 `https://www.googleapis.com/auth/calendar.events` scope로 refresh token을 발급받아 설정한다.

```env
GOOGLE_CALENDAR_ENABLED=true
GOOGLE_CALENDAR_AUTH_TYPE=oauth
GOOGLE_CALENDAR_ID=primary
GOOGLE_CALENDAR_CLIENT_ID=...
GOOGLE_CALENDAR_CLIENT_SECRET=...
GOOGLE_CALENDAR_REFRESH_TOKEN=...
GOOGLE_CALENDAR_DEFAULT_EVENT_DURATION_MINUTES=60
```

개인 봇처럼 OAuth 테스트 토큰 만료를 피하려면 서비스 계정을 사용할 수 있다. Google Calendar API를 활성화하고 서비스 계정 JSON 키를 만든 다음, 서비스 계정의 `client_email`에 대상 캘린더의 일정 변경 권한을 공유한다. `GOOGLE_CALENDAR_ID`에는 `primary`가 아닌 Google Calendar 설정의 실제 캘린더 ID를 입력한다. JSON 키는 저장소 밖에 보관하고 Git에 커밋하지 않는다.

```env
GOOGLE_CALENDAR_ENABLED=true
GOOGLE_CALENDAR_AUTH_TYPE=service-account
GOOGLE_CALENDAR_ID=owner@example.com
GOOGLE_CALENDAR_SERVICE_ACCOUNT_KEY_FILE=/absolute/path/google-calendar-service-account.json
GOOGLE_CALENDAR_DEFAULT_EVENT_DURATION_MINUTES=60
```

`/일정` 모달에는 종료 시간이 없으므로 Google Calendar event의 종료 시간은 `GOOGLE_CALENDAR_DEFAULT_EVENT_DURATION_MINUTES`로 계산한다. Google Calendar 생성에 실패하면 로컬 DB fallback 없이 요청을 실패 처리하고 Discord 모달 응답에 오류 메시지를 표시한다.

자연어 일정 조회와 n8n 일정 브리핑은 설정된 OAuth 또는 서비스 계정 인증으로 Google Calendar `events` 목록을 읽는다. PostgreSQL `schedule_events`는 더 이상 런타임 일정 저장소로 사용하지 않는다.

기존 PostgreSQL 일정 데이터가 있으면 아래 명령으로 Google Calendar에 1회 마이그레이션한다. 이미 `external_calendar_event_id`가 있는 row는 건너뛴다. 아직 연결되지 않은 row는 row id에서 결정적으로 만든 Google event id를 사용하므로 Google 생성 직후 DB 갱신 전에 프로세스가 중단되어도 재실행 시 기존 event를 검증하고 연결한다.

```bash
pnpm schedule:migrate:google -- --dry-run
pnpm schedule:migrate:google
```

## 검증

```bash
pnpm validate
```

검증은 TypeScript typecheck, Node test runner, n8n workflow JSON 검증을 포함한다.

## 최소 로컬 데모

```bash
cp .env.example .env
ATLAS_DEMO_HTTP_ENABLED=true \
ATLAS_DEMO_HTTP_SECRET=local-demo-secret \
pnpm dev
```

초기 runtime은 `127.0.0.1`에만 바인딩된다. `ATLAS_DEMO_HTTP_ENABLED=true`와 `ATLAS_DEMO_HTTP_SECRET`을 함께 설정한 경우에만 `/discord/message`로 Discord 입력을 시뮬레이션할 수 있다. 요청에는 동일한 값을 `x-atlas-demo-secret` header로 전달한다. `DISCORD_ENABLE_GATEWAY=true`일 때 실제 Discord Gateway adapter도 함께 실행한다.

`.env.example`은 Template Provider와 비활성 HTTP 데모, Discord Gateway, n8n webhook, Google Calendar를 사용한다. 따라서 실제 LLM API key나 외부 계정 없이 `GET /health`를 확인할 수 있고, 위처럼 HTTP 데모만 명시적으로 활성화해 `POST /discord/message`를 확인할 수 있다.

## 전체 운영 런타임

실제 Discord Gateway를 켜려면 `DISCORD_ENABLE_GATEWAY=true`를 설정한다. Bot token과 bot user id가 필요하며, Discord Developer Portal에서 Message Content Intent를 활성화해야 한다.

뉴스 수집은 `GET /news/articles`에서 확인할 수 있다.

기본 방식은 provider 기반 헤드라인 수집이다.

```env
NEWS_PROVIDERS=google-news-top
NEWS_QUERY=
NEWS_GOOGLE_LANGUAGE=ko
NEWS_GOOGLE_COUNTRY=KR
NEWS_MAX_ARTICLES=10
```

`google-news-top`은 키워드 검색이 아니라 Google News Top Stories RSS를 사용한다. 오늘 봐야 할 주요 이슈를 넓게 훑는 기본값이다.

관심 키워드 검색이 필요할 때만 `google-news` provider와 `NEWS_QUERY`를 함께 사용한다.

```env
NEWS_PROVIDERS=google-news-top,google-news
NEWS_QUERY=AI OR 인공지능
```

`NEWS_SOURCE_URLS`는 수동 JSON 또는 RSS source를 추가할 때만 사용한다. 쉼표로 구분하며, JSON source는 배열 또는 `{ "articles": [...] }`, `{ "items": [...] }`, `{ "data": [...] }` 형태를 반환해야 한다.

## Mem0 External Memory

`MEM0_API_KEY`를 설정하면 runtime은 인메모리 저장소 대신 Mem0 REST adapter를 사용한다. `MEM0_BASE_URL` 기본값은 `https://api.mem0.ai`이며, self-hosted endpoint를 사용할 때만 변경한다.

Mem0 검색은 현재 사용자와 project/team/organization scope에 해당하는 namespace metadata만 포함하도록 필터링한다. `MEM0_API_KEY`가 없으면 로컬 개발용 인메모리 저장소로 동작한다.

## 로컬 PostgreSQL

```bash
docker compose up -d postgres
pnpm db:migrate
```

`db:migrate`는 `schema_migrations` 테이블로 적용된 SQL 파일을 추적한다. 기존 DB에 `app_users` 또는 legacy `schedule_events`가 이미 있으면 해당 baseline migration은 적용된 것으로 자동 표시한다.

일정 런타임은 Google Calendar를 원본으로 사용한다. PostgreSQL `schedule_events`는 과거 데이터 마이그레이션 입력으로만 남긴다.
