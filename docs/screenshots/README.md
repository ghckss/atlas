# Public Screenshot Checklist

현재 저장소에는 공개 가능한 실제 실행 캡처 원본이 없으므로 임의 이미지를 만들지 않는다. 아래 화면을 개인정보와 서버 정보를 제거한 뒤 지정 경로에 추가하고 README의 기능 상태 섹션 아래에 갤러리로 연결한다.

| 우선순위 | 실제 화면 | 저장 경로 | 반드시 가릴 항목 |
| --- | --- | --- | --- |
| 1 | Discord 자연어 mention과 Atlas 응답 | `docs/screenshots/discord-conversation.png` | 사용자명, avatar, 서버/채널명과 ID |
| 2 | `/일정` Slash Command와 일정 등록 Modal | `docs/screenshots/calendar-modal.png` | 개인 일정, 이메일, Calendar ID |
| 3 | 일간·월간 일정 브리핑 | `docs/screenshots/schedule-briefing.png` | 일정 제목, 참석자, 링크 |
| 4 | 뉴스 브리핑과 이어지는 Thread | `docs/screenshots/news-briefing.png` | private channel/server 정보 |
| 5 | Discord Thread에서 이전 문맥을 이어가는 대화 | `docs/screenshots/thread-context.png` | 대화 속 개인정보와 project 이름 |
| 6 | 코드 변경 후 승인 대기와 `/작업승인` 결과 | `docs/screenshots/git-approval.png` | private remote, 절대 경로, author 이메일 |

## 캡처 절차

1. 데모 전용 Discord server/channel과 공개 가능한 test data를 사용한다.
2. 화면에는 기능 시작, Atlas 응답과 성공 결과가 한 흐름으로 보이게 한다.
3. OS 알림, browser bookmark, terminal history와 다른 채널 이름이 보이지 않게 자른다.
4. redaction 후 확대해 token, ID, 이메일과 private URL이 남지 않았는지 다시 확인한다.
5. PNG를 위 경로로 저장하고 이미지 대체 텍스트에 기능을 설명한다.
6. 원본 캡처는 Git에 추가하지 않는다.

권장 크기는 가로 1,200–1,600px이며 텍스트를 읽을 수 있는 해상도를 유지한다.
