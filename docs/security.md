# Security Model

Atlas는 AI가 실제 개발 작업과 외부 서비스를 다루는 상황을 전제로 권한, 접근 범위와 승인 단계를 분리한다. 이 문서는 코드가 현재 보장하는 범위와 운영자가 별도로 구성해야 하는 범위를 구분한다.

## 역할과 권한

| 역할 | 기본 권한 |
| --- | --- |
| Owner | 모든 대화/조회 권한과 memory, Hermes, MCP, workflow, system 설정 변경 |
| Developer | 대화, project 질의, 문서 생성, 뉴스와 memory 조회 |
| Viewer | 대화, project 질의, 뉴스와 memory 조회 |

Domain RBAC에는 세 역할이 모두 정의되어 있다. 현재 Discord Gateway는 `DISCORD_OWNER_USER_IDS`에 포함된 사용자를 Owner로, 나머지를 Developer로 매핑한다. Viewer를 Discord 사용자/역할과 직접 매핑하는 기능은 아직 없다.

## Discord 입력 경계

- 서버 채널에서는 bot mention이 포함된 메시지만 처리한다.
- 일반 채널의 mention 없는 메시지는 수집하거나 답하지 않는다.
- DM은 설정된 Owner만 허용하며 현재 local runtime에서는 관리자 DM 수신 확인 범위다.
- Slash Command의 시스템 설정과 Git 승인은 Owner로 제한한다.
- Thread 후속 대화는 최근 20개, 최대 6,000자만 문맥으로 사용한다.

Discord permission, channel visibility와 Message Content Intent는 운영자가 최소 권한으로 설정해야 한다.

## Workspace와 MCP

- Codex CLI sandbox 기본값은 `read-only`다.
- 파일 변경이 필요할 때만 `workspace-write`를 사용하고 `CODEX_CLI_WORKDIR`를 허용 project/root로 제한한다.
- Git 승인 대상은 `DISCORD_GIT_APPROVAL_WORKDIR` 또는 `DISCORD_GIT_APPROVAL_WORKSPACE_ROOTS` 안에서만 탐색한다.
- 승인 후보를 만들 때 repository의 branch, HEAD, tracked/staged diff와 untracked file hash를 기록한다. 승인 전에 하나라도 달라지면 commit을 차단한다.
- 새 요청은 기존 승인 후보를 덮어쓰지 않는다. 대기 중 변경이 섞이면 기존 fingerprint 검증에서 차단하고 새 요청으로 변경을 다시 분리한다.
- `/discord/message` HTTP 시뮬레이터는 기본 비활성화하며, 활성화 시에도 localhost 바인딩과 별도 demo secret을 사용한다. HTTP payload의 role은 신뢰하지 않는다.
- Filesystem MCP policy는 읽기와 허용 디렉터리 쓰기만 선언한다.
- GitHub MCP policy는 repository/PR/issue 읽기와 코드 보조 범위만 선언한다.

현재 저장소에는 GitHub·Filesystem MCP의 실제 transport adapter가 포함되어 있지 않다. 연결 시 adapter에서도 경로 canonicalization, symlink 탈출 방지, repository allowlist와 credential 최소 권한을 구현해야 한다.

## 코드 변경 승인

1. 요청 시작 시 대상 Git 저장소의 branch, HEAD와 dirty 상태를 snapshot한다.
2. 요청 전부터 dirty였던 저장소는 자동 commit/push 대상에서 제외한다.
3. Agent가 파일을 변경해도 commit/push는 하지 않는다.
4. Owner가 `/작업승인`을 실행하면 변경을 다시 확인한 뒤 commit하고 지정 remote로 push한다.
5. push 실패 시 commit이 이미 생성됐음을 응답에 명시해 운영자가 복구할 수 있게 한다.

이 흐름은 code review나 protected branch를 대체하지 않는다. 공개/팀 저장소는 branch protection, required review와 CI를 함께 사용해야 한다.

## Secret과 환경변수

- `.env`와 `*.log`는 Git에서 제외한다.
- `.env.example`에는 실행 가능한 로컬 placeholder만 두며 실제 token/key를 넣지 않는다.
- Google 서비스 계정 JSON은 저장소 밖에 보관하고 경로만 환경변수로 전달한다.
- n8n sync는 secret placeholder를 실행 payload에 주입하므로 export JSON에 실제 값을 기록하지 않는다.
- GitHub, Discord, Google, Mem0와 LLM credential은 기능별 최소 권한으로 발급하고 정기적으로 회전한다.

CI는 `pnpm validate`에 실제 외부 secret을 사용하지 않는다.

## 로그와 민감 정보

LLM JSONL 로그는 prompt 본문과 API key를 기록하지 않고 provider, model, Soul, 요청/응답 크기, 상태, request ID와 duration 같은 진단 metadata만 남긴다. 사용자 콘텐츠, Discord ID, Calendar 응답과 외부 API 오류 본문을 추가로 로깅할 때는 token, 이메일, event 내용과 파일 경로를 redaction해야 한다.

현재 일부 외부 API 오류는 진단을 위해 응답 본문 앞부분을 exception에 포함한다. 중앙 로그로 전달하기 전 운영 환경에서 redaction/filter를 적용하는 것이 남은 보강 항목이다.

## 파괴적 작업 제한

- 기본 sandbox는 read-only이며 Git 변경 승인은 별도 동작이다.
- 기존 dirty worktree는 자동 승인하지 않는다.
- 허용 workspace 밖의 Git 저장소는 승인 대상으로 찾지 않는다.
- `danger-full-access`는 설정 가능한 값이지만 안전한 기본값이 아니며 공개/상시 운영 환경에서는 사용하지 않는 것을 권장한다.

현재 범용 shell 명령을 세부 allowlist로 제한하는 실행기는 포함되어 있지 않다. 코드 작업을 켤 때는 OS 사용자 권한, container/VM, branch protection과 backup을 함께 사용해야 한다.

## 공개 화면 캡처 기준

- Discord 사용자명, avatar, guild/channel ID와 초대 링크 제거
- Calendar 제목, 참석자, 이메일, 화상회의 URL과 event ID 제거
- repository remote, 로컬 절대 경로, commit author 이메일과 private issue/PR 제거
- token, webhook URL, API 응답 header, `.env`와 terminal history 제거
- 합성 이미지가 아니라 redaction한 실제 실행 화면만 사용
