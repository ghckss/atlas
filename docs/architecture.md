# Atlas Architecture

## Atlas와 Hermes

Atlas는 Discord 인터페이스, runtime wiring, memory, workflow, 외부 도구와 보안 경계를 포함하는 플랫폼이다. Hermes는 Atlas 내부에서 요청을 해석하고 실행 계획을 세운 뒤 Soul을 실행하는 Agent Runtime이다.

```mermaid
flowchart TB
    Discord[Discord<br/>mention · Thread · Slash Command · Modal]

    subgraph Atlas[Atlas Runtime]
      Router[Interface Router]
      Planner[Task Planner]
      Pipeline[Soul Pipeline]
      Hermes[Hermes Agent Runtime]
      Policy[RBAC · Workspace · Approval Policy]

      Router --> Planner
      Planner --> Pipeline
      Pipeline --> Hermes
      Policy -. constrains .-> Router
      Policy -. constrains .-> Hermes
    end

    Discord --> Router
    Atlas --> Postgres[(PostgreSQL · pgvector)]
    Atlas --> Mem0[Mem0 REST]
    Atlas --> GitHub[GitHub MCP]
    Atlas --> Filesystem[Filesystem MCP]
    Atlas --> Calendar[Google Calendar]
    N8N[n8n Scheduler · Workflow] <--> Atlas
```

## 컴포넌트 책임

| 컴포넌트 | 책임 | 현재 구현 경계 |
| --- | --- | --- |
| Discord | 사용자 인터페이스, mention routing, Thread 문맥, Slash Command와 Modal | Gateway 구현 및 자동화 테스트 완료 |
| Hermes | 요청 추론, 응답 생성과 작업 의사결정 | Template, OpenAI Responses API, Codex CLI provider |
| Task Planner | 요청에 필요한 최소 Soul 선택 | 명시적 키워드 규칙 기반 |
| Soul Pipeline | Soul 순차 실행과 단계 결과 전달 | in-process pipeline |
| n8n | Scheduler, 외부 workflow, Discord 정기 브리핑 전송 | Git 관리 JSON과 API sync |
| PostgreSQL·pgvector | 관계형 영구 데이터와 벡터 검색을 위한 스키마/SQL | migration과 SQL 구현. 현재 local runtime repository에는 미연결 |
| Mem0 | 선택적 외부 장기 기억 | API key가 있을 때 runtime adapter 사용 |
| Google Calendar | 일정의 원본 저장소 | OAuth·서비스 계정 공통 client |
| MCP | 외부 저장소와 파일 접근 경계 | policy, port, application service까지 구현. transport adapter는 확장 지점 |

## 주요 기술적 결정

### Hermes와 n8n의 책임 분리

Hermes는 대화 맥락을 읽고 어떤 Soul이 필요한지 결정하는 AI 판단을 담당한다. n8n은 정시 실행, webhook 호출, 외부 API 전달과 재실행 가능한 workflow를 담당한다. 모델 판단을 workflow JSON에 넣지 않고, scheduler 상태를 Agent 내부에 넣지 않아 두 실행 모델의 장애와 변경 범위를 분리한다.

### PostgreSQL·pgvector·Mem0 역할

PostgreSQL은 사용자, project, chat, memory metadata 같은 관계형 영구 모델을 정의하고 pgvector는 동일 scope 안의 벡터 검색 SQL을 제공한다. Mem0는 API key가 있을 때 사용하는 외부 장기 기억 adapter다. 현재 local runtime은 chat history에 in-memory repository를 쓰고 memory는 Mem0 또는 in-memory fallback을 사용하므로, PostgreSQL schema가 존재한다는 사실을 runtime 영속화 완료로 표현하지 않는다.

### Port·Adapter 뒤의 외부 연동

Calendar, memory, MCP, LLM과 workflow API는 application/domain이 vendor SDK나 transport에 직접 결합하지 않도록 port 뒤에 둔다. 테스트는 fake adapter로 정책과 orchestration을 검증하고, 실제 credential이 필요한 adapter는 선택적으로 연결한다.

### 최소 Soul 선택

Task Planner는 요청에서 code, review, architecture, research, teaching 같은 의도를 찾고 필요한 최소 Soul만 선택한다. 전문 Soul이 선택되면 Default Soul은 섞지 않는다. 복합 요청은 예를 들어 `reviewer → coder`처럼 순차 실행되며 앞 단계 결과가 다음 단계에 전달된다. 현재 선택기는 규칙 기반이므로 의미 분류 모델은 향후 확장 지점이다.

### Discord Thread 문맥

Gateway는 새 mention 응답을 Thread로 시작하고 Thread 안의 후속 mention은 같은 Thread를 재사용한다. 후속 요청 전 최근 메시지 최대 20개를 읽고, bot/system 메시지와 현재 메시지를 구분해 최대 6,000자의 대화 문맥으로 Hermes에 전달한다. fetch 실패 시 요청 자체를 실패시키지 않고 문맥 없이 계속한다.

### 변경과 승인의 분리

Codex CLI의 기본 sandbox는 `read-only`다. `workspace-write`가 명시된 경우에도 Agent는 파일 변경까지만 만들고, commit/push는 Owner 전용 `/작업승인`에서 수행한다. 요청 시작 전에 dirty였던 저장소는 기존 사용자 변경과 Agent 변경을 안전하게 분리할 수 없으므로 자동 승인을 차단한다.

### Workflow JSON을 Git에서 관리

`workflows/<id>/<id>.n8n.json`과 README가 workflow의 review 가능한 원본이다. `pnpm n8n:sync`는 name으로 기존 workflow를 찾아 create/update하고 `{{ENV:NAME}}` placeholder를 sync 시점에 치환한다. 기존 workflow가 active였다면 update 후 deactivate/activate해 scheduler 등록을 새로 고친다. n8n UI의 직접 변경은 다음 sync에서 덮일 수 있으므로 Git 변경을 먼저 한다.

## 계층

- **Domain**: Role, Permission, Memory, Soul, Workflow, MCP 계약
- **Application**: HermesChatService, ScheduleService, MemoryContextService, Task Planner, Soul Pipeline
- **Infrastructure**: Google Calendar, Mem0, n8n, news, embedding과 PostgreSQL SQL
- **Interfaces**: Discord router/Gateway, Slash Command, HTTP webhook
- **Runtime**: 환경설정, provider 선택, dependency wiring, Git 승인

## 확장 지점

- 새 MCP: `src/domain/mcp.ts` policy, gateway 구현과 credential boundary 추가
- PostgreSQL runtime 저장소: chat/memory repository를 schema와 연결
- 새 Workflow: `workflows/<workflow-id>`에 JSON과 운영 README 추가
- 새 Memory backend: `MemoryRepository` 구현 추가
- 새 Interface: `src/interfaces/<interface-name>`에 adapter 추가
- 새 Soul: profile과 Task Planner 선택 규칙, 테스트 추가
