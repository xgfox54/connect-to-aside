# Aside 호환성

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
