# Aside 호환성

## 2026-12-19 1.3.2 업데이트

Windows x64에서 Aside CLI 2.26.1213.1715, 2.26.1215.1717, 2.26.1218.1125 확인. 세 버전의 `repl` 입력 형식은 같음.

| 항목 | 1.26.1126 이전 | 2.26.1213 이후 |
|---|---|---|
| 필수 항목 | `title`, `code` | `code` |
| `code` 제약 | 없음 | `minLength: 1` |
| 선택 항목 | `profile_id` | `profile_id`, `agent`, `title`, `session_title` |
| `Aside.controlTab` | 사용 가능 | "Browser protocol methods are private" 오류 |
| 탭 표시 | `Aside.controlTab` | REPL 전역 함수 `focusTab(page)` |
| 캡처 형식 | 화면 PNG, 긴 전체 페이지 JPEG | 모두 JPEG(PNG 지정 무시) |

- 브리지 호출은 `{title, code}` 유지. `minLength`는 0 또는 1만 허용하고, 빈 `title`·`code`는 보내기 전에 거부.
- 스크린샷은 `Aside.controlTab`, `focusTab`, 탭 전환 없는 캡처 순서로 선택. `focusTab` 사용 뒤 이전 탭을 다시 보여 줘야 대상 탭이 Aside의 Agent Tabs 그룹에 남고 `closeTab`으로 닫힘. 이전 탭으로 돌아가지 않은 탭은 `closeTab` 뒤에도 사용자 탭으로 남는 것을 확인함.
- `focusTab`은 Aside CLI 안내서(`aside guide repl`)의 전역 함수 목록에 없고 REPL 전역 객체에서 확인함. 향후 Aside 변경 시 실제 캡처 시험 필요.
- CDP 세션의 `Page.captureScreenshot`은 "not available in a CDP session" 오류. `Aside.controlTab`도 CDP 도메인으로 제공되지 않음.

## 2026-11-08 소스 업데이트

Windows x64에서 Aside Browser 1.0.1022.1, CLI 1.26.1107.24 확인. 실제 CLI의 `repl` 입력 형식은 `{title, code, profile_id?}`이며 브리지의 호출은 `{title, code}` 유지.

- 브라우저 작업은 `aside mcp --host local`의 `repl`만 사용. 관리 페이지의 프로필 조회는 `aside host profiles --host local --json`으로 로컬 메타데이터만 조회.
- 입력 형식의 새 선택 항목 허용. 새 필수 항목, 문자열 제한, 지원하지 않는 조건 제약은 차단. 확인된 형식 해시의 수동 승인 유지.
- 설치 경로 변경 감지 후 진행 중인 요청 종료를 기다려 연결 교체. 연결 교체 시 이전 스냅샷 무효화. 변경 요청 자동 재시도 없음.
- ARM64 버전 폴더 우선 탐색과 x64 폴더 대체 탐색 구현. ARM64 실기기 미검증.
- 캡처는 내부 `Aside.controlTab` 기능에 의존. 기능·대상 확인 후 캡처하며 준비 단계 오류에도 이전 탭 복원 시도. 복원 결과는 `restoredPreviousTab`으로 제공.

실제 기능 26건과 연속 캡처 19회 통과. 상세 범위와 한계는 [업데이트 검증 기록](ASIDE_UPDATE_2026-11-08.md) 참고.

공식 자료: [CLI·daemon 변경 이력](https://docs.aside.com/changelog/components), [브라우저 변경 이력](https://docs.aside.com/changelog/native), [개발자 설정](https://docs.aside.com/help/developers). 공개 변경 이력과 실제 설치 버전은 갱신 시점이 다를 수 있어 실행 중인 CLI 응답을 함께 확인함.

## 2026-09-27~28 기록

아래 내용은 당시 구현과 관측 결과이며 현재 동작은 위 항목 기준.

측정일 2026-09-27~28, Windows 11 (10.0.26200) x64.

| 항목 | 관측값 |
|---|---|
| Aside Browser | 1.0.922.1 (At Your Side Inc.), aside-daemon 1.26.926.2148 |
| Aside CLI | 1.26.916.1741, `%LOCALAPPDATA%\Aside\CLI\current\aside.exe`, Authenticode Valid. 공식 문서 절차대로 설치 스크립트 서명(게시자·타임스탬프)을 확인한 뒤 설치 |
| 계정 | u0 signed in, 프로필 1개 (이메일은 기록하지 않음) |
| `aside mcp` 초기화 | 약 320ms, capabilities `tools.listChanged` |
| 광고된 도구 | `repl`, `memory_search`, `exec` |
| 사용하는 도구 | `repl` 하나. 입력 스키마 `{title, code}` |
| repl 스키마 검사 | 브리지가 `repl` inputSchema를 정규화해 SHA-256으로 비교. 다르면 브라우저만 blocked |
| 전체 tools/list 해시 | d982cd7982a100c2d94de4baf78d30d546a94b3fd444c2d9b24d1e336bc2102c (evidence/aside-tool-schema-hash.txt) |

사용하지 않는 도구와 이유

- `exec`: Aside 자체 모델이 판단하는 브라우저 에이전트입니다. 무추론 원칙에 따라 호출하지 않고, 호출 수를 `runtime_status.asideAgentCalls`로 표시합니다.
- `memory_search`: 사용자 개인 기억 검색이라 브리지 범위 밖입니다.

REPL에서 확인한 동작

- 변수가 호출 사이에 유지되므로 모든 템플릿을 즉시 실행 함수로 감쌉니다.
- `listBrowserTabs`, `attachBrowserTab(targetId)`, `openTab`, `snapshot`, `closeTab`, `display`를 사용합니다. 스냅샷 ref(`e1` 등)는 새 스냅샷마다 무효가 됩니다.
- 화면에 그려지지 않은 탭은 `page.screenshot`이 CDP 시간 초과로 실패했습니다. 캡처 전에 `bringToFront()`를 호출하면 약 70ms에 성공하므로, 스크린샷 도구는 해당 탭을 앞으로 가져옵니다.
- `display()` 결과가 MCP image 콘텐츠로 돌아오고, 브리지는 이를 그대로 ChatGPT에 전달합니다.

관측 한계: repl의 스냅샷·조작이 Aside 내부에서 모델을 호출하지 않는다는 점은 Aside 문서 설명("deterministic browser steps")과 브리지 쪽 호출 기록으로만 확인했습니다. Aside 내부 통신은 계측하지 않았습니다.
