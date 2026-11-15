# Atlas

[![CI](https://github.com/ghckss/atlas/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/ghckss/atlas/actions/workflows/ci.yml)

Discord를 사용자 인터페이스로 삼아 대화, 일정, 뉴스, 기억, 개발 작업을 연결하는 개인 AI Assistant Platform입니다.

**Atlas**는 Discord, Memory, Workflow와 외부 도구를 포함한 전체 플랫폼이고, **Hermes**는 Atlas 안에서 요청을 해석하고 Task Planner와 Soul Pipeline을 실행하는 Agent Runtime입니다.

- Discord mention 기반 자연어 대화와 Thread 문맥 유지
- Google Calendar 일정 등록·조회, 일간·월간 브리핑
- Google News/RSS 수집과 n8n 뉴스 브리핑
- Mem0 장기 기억, PostgreSQL·pgvector 데이터 모델
- GitHub·Filesystem 작업 보조를 위한 MCP 경계
- 코드 변경과 commit/push를 분리한 Owner 승인 흐름
- n8n Scheduler, PostgreSQL, pgvector, Mem0, MCP를 port/adapter로 분리한 구조

## 기능 상태

상태는 공개 저장소에서 확인 가능한 코드와 자동화 테스트를 기준으로 표시합니다. `운영 중`은 실제 배포 인스턴스에서 확인된 경우에만 사용할 상태이며, 공개 저장소만으로 운영 상태를 증명할 수 없어 아래 표에서는 별도로 주장하지 않습니다.

| 기능 | 상태 | 공개 저장소에서 확인 가능한 범위 |
| --- | --- | --- |
| Discord 대화 | 구현 완료 | Gateway, mention routing, Template/OpenAI/Codex CLI provider와 자동화 테스트 |
| Discord Thread 문맥 처리 | 구현 완료 | 최근 20개 메시지를 최대 6,000자로 구성하고 기존 Thread를 재사용 |
| Google Calendar | 선택적 연동 | OAuth·서비스 계정, 등록·조회·브리핑 공통 client, mock HTTP 테스트 |
| 뉴스 브리핑 | 선택적 연동 | Google News/RSS 수집, n8n JSON workflow, Discord 전송 검증 |
| 장기 기억 | 선택적 연동 | Mem0 adapter는 runtime 연결 완료. PostgreSQL·pgvector는 스키마/검색 SQL까지 구현 |
| GitHub 작업 보조 | 확장 지점 | MCP port와 application service 테스트 완료, 실제 MCP transport adapter는 미포함 |
| Filesystem 분석 | 확장 지점 | 허용 경로 검증 service 테스트 완료, 실제 MCP transport adapter는 미포함 |
| Git 승인 흐름 | 구현 완료 | 기존 dirty worktree 차단, branch·HEAD·diff fingerprint 고정, Owner의 별도 commit/push 승인 테스트 |
| Task Planner | 구현 완료 | 요청 키워드에 따라 필요한 최소 Soul을 결정하는 규칙 기반 planner |
| Soul Pipeline | 구현 완료 | 선택된 Soul을 순차 실행하고 이전 결과를 다음 단계에 전달 |

운영 여부와 선택적 연동은 환경 구성에 따라 달라집니다. 공개 데모 화면은 개인정보가 제거된 실제 캡처만 사용하며, 현재 필요한 목록과 저장 위치는 [스크린샷 가이드](docs/screenshots/README.md)에 정리했습니다.

## 아키텍처

```mermaid
flowchart LR
    Discord[Discord<br/>사용자 인터페이스] --> Atlas[Atlas Runtime<br/>routing · policy · orchestration]
    Atlas --> Planner[Task Planner<br/>최소 Soul 선택]
    Planner --> Pipeline[Soul Pipeline<br/>순차 실행]
    Pipeline --> Hermes[Hermes<br/>추론 · 의사결정]

    Atlas --> PG[(PostgreSQL · pgvector<br/>영구 데이터 모델 · 벡터 검색)]
    Atlas --> Mem0[Mem0<br/>선택적 장기 기억]
    Atlas --> GitHub[GitHub MCP<br/>저장소 접근 경계]
    Atlas --> FS[Filesystem MCP<br/>허용 경로 접근 경계]
    Atlas --> Calendar[Google Calendar<br/>일정 원본]
    Atlas <--> N8N[n8n<br/>Scheduler · 외부 Workflow]
```

- **Hermes**: 사용자 요청의 추론과 의사결정
- **n8n**: 정시 실행, 외부 trigger와 workflow 전달
- **PostgreSQL·pgvector / Mem0**: 관계형 데이터·벡터 검색 모델과 선택적 외부 장기 기억
- **MCP**: GitHub와 파일시스템 같은 외부 도구를 policy/adapter 뒤에서 접근
- **Discord**: mention, Thread, Slash Command, Modal 기반 사용자 인터페이스

구현 계층과 설계 판단은 [Architecture](docs/architecture.md)에 자세히 설명합니다.

## 5분 로컬 데모

Node.js 22+와 pnpm 10.13.1이 필요합니다. 외부 계정, 실제 LLM API key, PostgreSQL 없이 health와 mention routing, Task Planner, Soul Pipeline을 확인할 수 있습니다.

```bash
git clone https://github.com/ghckss/atlas.git
cd atlas
pnpm install --frozen-lockfile
cp .env.example .env
ATLAS_DEMO_HTTP_ENABLED=true \
ATLAS_DEMO_HTTP_SECRET=local-demo-secret \
pnpm dev
```

다른 터미널에서 health endpoint를 확인합니다.

```bash
curl http://localhost:3100/health
```

Template Provider로 Discord mention 요청을 시뮬레이션합니다.

```bash
curl -X POST http://localhost:3100/discord/message \
  -H 'content-type: application/json' \
  -H 'x-atlas-demo-secret: local-demo-secret' \
  -d '{
    "id": "demo-message-1",
    "authorId": "demo-user",
    "channelId": "demo-channel",
    "content": "<@demo-bot> 이 프로젝트 구조를 설명해줘",
    "mentionedUserIds": ["demo-bot"],
    "projectId": "atlas"
  }'
```

기본값은 `LLM_PROVIDER=template`, `ATLAS_DEMO_HTTP_ENABLED=false`, `DISCORD_ENABLE_GATEWAY=false`, `N8N_WEBHOOKS_ENABLED=false`, `GOOGLE_CALENDAR_ENABLED=false`, `DISCORD_GIT_APPROVAL_ENABLED=false`입니다. 위 명령은 localhost에 바인딩된 HTTP 데모만 현재 프로세스에서 명시적으로 활성화합니다. 이 단계에서는 실제 모델 답변, Discord 접속, 일정, 외부 기억, 파일 변경이나 push를 수행하지 않습니다.

## 전체 운영 구성

필요한 기능만 순서대로 활성화합니다.

1. `docker compose up -d postgres`와 `pnpm db:migrate`로 PostgreSQL·pgvector 스키마를 준비합니다.
2. Discord Bot token, user/application ID와 Owner ID를 설정하고 `DISCORD_ENABLE_GATEWAY=true`로 Gateway를 켭니다.
3. 실제 추론은 `LLM_PROVIDER=openai` 또는 `LLM_PROVIDER=codex-cli` 중 하나를 선택합니다.
4. 장기 기억이 필요하면 `MEM0_API_KEY`를 설정합니다.
5. n8n API와 Discord 채널 값을 설정하고 `pnpm n8n:sync`로 Git의 workflow JSON을 동기화합니다.
6. Google Calendar는 OAuth 또는 서비스 계정 중 하나를 선택해 활성화합니다.
7. GitHub·Filesystem MCP는 허용 작업과 workspace 경계를 구현하는 transport adapter를 추가해 연결합니다.
8. 코드 변경을 허용할 때만 Codex CLI sandbox를 `workspace-write`로 바꾸고 Git 승인 기능을 켭니다.

전체 환경변수와 장애 대응은 [Operations](docs/operations.md)를 따릅니다.

## Google Calendar 인증

일정 등록, 자연어 일정 조회와 n8n 일정 브리핑은 runtime이 생성한 **같은 Calendar client**를 사용합니다. 기본은 비활성화입니다.

- OAuth: 개인 캘린더의 refresh token과 `GOOGLE_CALENDAR_ID=primary`를 사용
- 서비스 계정: JSON 키를 저장소 밖에 두고 대상 캘린더를 `client_email`에 공유하며 실제 Calendar ID를 사용

## 검증

```bash
pnpm validate
```

`pnpm validate`는 TypeScript typecheck, Node test runner와 n8n workflow JSON 검증을 실행합니다. GitHub Actions도 Pull Request와 `master` push에서 동일 명령을 외부 Secret 없이 실행합니다.

## 보안 모델

- Owner·Developer·Viewer RBAC 계약과 Owner 전용 시스템 변경
- 서버 채널에서는 bot mention 메시지만 처리하고 Owner가 아닌 DM은 무시
- 기본 read-only Codex CLI sandbox와 명시적인 허용 workspace
- AI의 파일 변경과 Owner의 commit/push 승인을 분리
- `.env`, 서비스 계정 키와 API secret을 Git 밖에서 관리
- MCP를 port/policy 뒤에 두고 Filesystem 접근을 허용 경로로 제한
- LLM 로그에서 prompt 본문과 API key를 제외

현재 보장 범위와 운영자가 추가로 통제해야 할 항목은 [Security](docs/security.md)에 명시합니다.

## 저장소 구조

- `src/domain`: Role, Memory, Soul, Workflow, MCP 계약
- `src/application`: Hermes orchestration, Task Planner, Soul Pipeline과 port
- `src/infrastructure`: Calendar, Mem0, news, n8n, embedding adapter
- `src/interfaces`: Discord와 HTTP webhook 경계
- `src/runtime`: provider wiring, Discord Gateway와 Git 승인
- `db/migrations`: PostgreSQL·pgvector 스키마
- `workflows`: n8n JSON export와 운영 문서
- `memory`: Owner가 Git으로 관리하는 `USER.md`/`MEMORY.md`
- `docs`: 아키텍처, 보안과 운영 가이드

## 문서

- [Architecture](docs/architecture.md)
- [Security](docs/security.md)
- [Operations](docs/operations.md)
- [Memory](docs/memory.md)
- [Screenshot guide](docs/screenshots/README.md)
