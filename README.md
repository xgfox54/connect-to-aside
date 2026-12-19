![Connect to Aside 표지](docs/connect-to-aside-cover.png)

# Connect to Aside

웹 ChatGPT가 이 PC의 **Connect to Aside** 브리지를 MCP 앱으로 호출해서, 등록한 프로젝트 폴더의 파일을 읽고·만들고·고치고, 로컬 명령을 실행하고, Aside 브라우저를 결정론적으로 조작하게 해 주는 Windows용 독립 프로그램입니다.

- 판단은 웹 ChatGPT가 하고, 브리지는 실행만 합니다 (`executionMode: chat_direct`, `bridgeInferenceBackend: none`).
- 파일·명령은 브리지가 직접 처리하고, 브라우저만 Aside의 `aside mcp` 중 `repl` 도구로 넘깁니다. Aside 에이전트(`exec`), Codex, 모델 API는 호출하지 않습니다.
- GPT-chat connect와 별개로 동작하며 그 설정·파일을 건드리지 않습니다.
- Aside·OpenAI의 공식 제품이나 제휴 제품이 아닙니다.

## 빠른 시작

1. `connect-to-aside-setup-1.3.3.exe` 실행
2. 설치 화면 안내에 따라 ChatGPT 개발자 모드를 켜고, 화면의 링크로 OpenAI Platform에서 터널과 실행용 API 키를 만든 뒤 Tunnel ID와 키를 입력 (설치 중 자동 설정·점검)
3. 작업 폴더를 고르고 설치를 마치면 트레이에서 Connect to Aside가 실행됨
4. 마지막 화면의 링크로 ChatGPT 앱(Plugins)에서 Tunnel 연결 앱을 만들고 새 대화에서 켜기
5. 관리 페이지의 **GPT 도구 연결**로 새 호출을 켜고 끄기; 터널 종료는 트레이 **연결 끄기**

관리 페이지는 Connect to Aside가 실행 중일 때 브라우저 주소창에 **http://127.0.0.1:47901** (또는 http://localhost:47901)을 입력해 열 수 있습니다. 즐겨찾기에 추가해 두면 편합니다. 프로그램 창이나 트레이 메뉴의 **관리 페이지 열기**도 그대로 사용할 수 있습니다.

**자동 업데이트:** 프로그램 창·트레이 메뉴의 **새 버전 자동 업데이트**나 관리 페이지의 **자동 업데이트**를 체크하면, 프로그램이 켜져 있는 동안 6시간마다 [GitLab 릴리스](https://gitlab.aigov.go.kr/memory365/connect-to-aside/-/releases)에서 새 버전을 확인해 설치합니다. 배포자 서명이 맞는 해시 목록과 설치 파일이 일치할 때만 실행하고, ChatGPT 작업이 진행 중이면 끝난 뒤 설치합니다. 처음에는 꺼져 있습니다.

자세한 내용: [docs/QUICKSTART_WINDOWS.md](docs/QUICKSTART_WINDOWS.md)

## Aside 브라우저 사용 준비

ChatGPT가 Aside 브라우저를 다루게 하려면 아래 설정이 필요합니다. 파일 작업과 명령 실행은 이 설정 없이도 사용할 수 있습니다.

1. Aside 브라우저 앱을 설치하고 실행한 뒤 로그인해 둡니다.
2. Aside의 **Settings → Developers**에서 **Aside CLI**를 설치합니다. Connect to Aside는 이 CLI의 `aside mcp`로 브라우저에 연결합니다.
3. 같은 화면의 **Skill & MCP**에서 **Enable Aside MCP server**를 켭니다.

같은 화면의 **Aside Skills(Add skill to…)**는 Codex나 Claude Code 같은 코딩 도구에 Aside 사용법을 설치하는 기능입니다. Connect to Aside는 스킬을 쓰지 않으므로 켜지 않아도 됩니다.

브라우저 조회 중에는 Aside Browser 본체도 켜 두어야 합니다. 브라우저가 꺼져 있으면 `BROWSER_NOT_RUNNING`이 표시됩니다. Aside Browser를 실행한 뒤 관리 페이지에서 **브라우저 연결 점검**을 누르세요.

### Aside CLI 업데이트와 브라우저 프로필

아래 기능은 1.3.0 소스에 포함됩니다. 2026-11-16 점검에서 추가한 수정과 검증 범위는 [전체 점검 보고서](docs/AUDIT_2026-11-16.md) 참조.

Aside CLI가 새 버전으로 바뀌어도 `repl` 입력 형식에 선택 항목만 추가된 경우 그대로 연결합니다. 새 필수 항목이나 문자열 길이·조건 제약 등 지원하지 않는 제한이 생기면 `BROWSER_BLOCKED`로 차단합니다. 호환성을 직접 확인한 경우에만 `connect-to-aside.cmd browser accept-schema`로 승인합니다.

연결 대상은 `--host local`로 이 PC에 고정합니다. 관리 페이지에 연결 중인 CLI 버전과 설치 경로의 버전을 표시합니다. 설치 경로가 바뀌면 진행 중인 요청을 마친 뒤 다음 요청에서 새 CLI로 연결합니다. 연결이 전환되면 페이지를 다시 조회해야 하며 변경 작업을 자동 재실행하지 않습니다.

관리 페이지에서 **프로필 목록 조회**를 누르고 사용할 프로필을 선택한 뒤 **프로필 저장**을 누릅니다. **Aside 기본 프로필**을 저장하면 기본값으로 돌아갑니다. 다음 브라우저 요청부터 적용되며 이전에 읽은 페이지는 다시 조회해야 합니다. 명령줄에서는 `aside host profiles --host local --json`으로 목록을 확인하고 `connect-to-aside.cmd browser set --profile <프로필 ID>`로 지정합니다. `--profile default`로 해제합니다.

### 이 PC의 웹페이지 접근 허용

관리 페이지의 **ChatGPT의 Aside 브라우저 사용**에서 **이 PC의 접근 허용 주소 목록**에 주소를 한 줄씩 입력하고 **설정 저장**을 누릅니다. OpenCodex는 **OpenCodex 주소 추가** 버튼을 누르면 `http://127.0.0.1:10100`이 입력됩니다. 해당 프로그램도 실행 중이어야 합니다.

주소를 지우고 저장하면 해당 번호의 접근 허용을 해제합니다. 같은 번호를 쓰는 localhost·127.0.0.1 등의 이 PC 주소에 함께 적용되며 경로별 권한은 제공하지 않습니다. Connect to Aside 자체의 관리·MCP 주소는 계속 차단합니다.

### 연결 상태 FAQ (1.2.2)

**‘MCP 연결 확인됨’이면 모든 브라우저 작업이 가능한가요?** 연결과 REPL 도구 형식을 확인했다는 뜻입니다. 최근 실제 성공·실패 시각을 함께 확인하세요. **브라우저 연결 점검**은 허용된 탭 목록만 조회하며 로그인·클릭·업로드 성공을 보장하지 않습니다. 자동 화면 갱신은 브라우저를 호출하지 않습니다.

**시도·성공 횟수가 왜 다른가요?** 브라우저 MCP 요청과 내부 REPL 호출을 각각 셉니다. 한 요청이 여러 REPL 호출을 만들 수 있고, 관리자 점검은 REPL 통계에만 들어갑니다. 승인 대기는 성공이 아닙니다. 집계 시작 시각부터의 기록이며 프로그램 재시작 시 초기화됩니다.

**타임아웃이면 다시 같은 조작을 요청해도 되나요?** 변경 여부가 불확실할 수 있습니다. `operation_status`와 실제 페이지를 확인하세요. 브리지는 조작을 자동 재시도하지 않으며 다음 요청에서만 재연결합니다. 새로 관찰해 받은 스냅샷을 사용해야 합니다. 브라우저 연결 장애가 있어도 파일·로컬 명령 실행 경로는 독립적으로 동작합니다.

**새 점검 옵션이 ChatGPT에 안 보이면요?** 1.2.2 설치 후 ChatGPT 앱의 도구 목록을 새로고침하고 새 대화에서 사용하세요. 기존 인자 없는 `browser_status`는 그대로 동작합니다.

## ChatGPT에 노출되는 도구 (38개)

| 분야 | 도구 |
|---|---|
| 진단·프로젝트 | runtime_status, project_list |
| 파일 읽기 | file_list, file_search, file_read, file_stat, file_read_bytes |
| 파일 쓰기 | file_create, file_patch, file_write_bytes, file_mkdir, file_copy, file_move, file_delete, file_restore, file_apply |
| 명령·프로세스 | command_start, command_status, command_wait, command_input, command_cancel, command_list, process_list |
| 승인·작업 | approval_status, operation_status |
| 브라우저 | browser_status, browser_tabs, browser_observe, browser_act, browser_act_batch, browser_layout, browser_screenshot, browser_upload, browser_download |
| 통합 작업 | workflow_run, workflow_status, workflow_cancel |
| 산출물 | artifact_read |

파일·명령·브라우저 작업을 하나의 요청으로 실행하는 방법은 [통합 작업 실행](docs/WORKFLOWS.md) 참조. 긴 작업은 브리지 내부에서 계속 진행하며 같은 연결로 결과 조회.

도구별 계약은 [docs/API_CONTRACT.md](docs/API_CONTRACT.md), 권한은 [docs/PERMISSIONS_AND_APPROVALS.md](docs/PERMISSIONS_AND_APPROVALS.md), 되돌리기와 한계는 [docs/RECOVERY_AND_LIMITATIONS.md](docs/RECOVERY_AND_LIMITATIONS.md)에 있습니다. 새 버전 설치 뒤 ChatGPT 앱 설정에서 도구 목록을 새로고침하고 새 대화에서 사용하세요.

프로젝트 등록, 권한 변경, 승인, 연결 해제는 원격 도구로 노출하지 않고 로컬 관리창(127.0.0.1)에서만 합니다.

## 권한

| 프리셋 | 파일 | 명령 |
|---|---|---|
| read-only | 읽기 | 끔 |
| files-only | 쓰기 | 끔 |
| tests-only | 읽기 | 로컬 승인 후 실행 |
| full-write | 쓰기 | 로컬 승인 후 실행 |
| full-access (기본) | 쓰기 | 즉시 실행 |

브라우저 권한(끔/관찰/조작/전체)은 프로젝트와 별도입니다. "조작"에서는 전송·게시·결제·삭제(`effect: external_submit`)와 파일 업로드가 로컬 승인을 받습니다.

관리창의 **1시간 Full**로 한 프로젝트의 명령을 60분 동안 승인 없이 실행할 수 있습니다. 만료되면 승인 후 실행으로 돌아갑니다. 파일 영구 삭제는 항상 로컬 승인을 받습니다.

명령은 Windows 사용자 권한으로 실행되며 샌드박스가 아닙니다(`isolation: confirmed_host`). 작업 폴더를 프로젝트로 지정해도 그 프로그램이 다른 폴더나 네트워크에 접근하는 것을 막지 못합니다.

## 개발

```powershell
npm ci
npm run build
npm test                     # 단위·통합 테스트 (OAuth 전체 흐름 포함)
node scripts/fixture-server.mjs 47811   # 다른 창에서
node scripts/e2e-aside.mjs   # 실제 Aside Browser 종단간 시험
powershell -File scripts/package.ps1    # ZIP + 설치 파일 + SHA256SUMS (+ 서명 키가 있으면 SHA256SUMS.txt.sig)
powershell -File scripts/release-key.ps1 -Mode backup -Out D:\backup\cta-release-key.pem   # 서명 키 암호화 백업 (암호 입력)
powershell -File scripts/release-key.ps1 -Mode restore -In D:\backup\cta-release-key.pem   # 새 PC에 서명 키 복원 (백업 암호 입력)
```

문서: [SECURITY.md](SECURITY.md) · [PRIVACY.md](PRIVACY.md) · [docs/TEST_REPORT.md](docs/TEST_REPORT.md) · [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md)
