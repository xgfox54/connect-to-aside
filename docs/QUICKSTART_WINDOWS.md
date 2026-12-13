# Windows 설치 안내 Connect to Aside 1.3.0

처음 쓰는 분도 설치 프로그램 하나로 끝낼 수 있게 정리했습니다. 설치 화면의 파란 링크를 누르면 해당 웹페이지가 바로 열립니다. 전체 소요 시간은 10분 정도입니다.

## 준비물

- Windows 10/11 PC와 이 PC의 Windows 사용자 계정
- ChatGPT 계정 (개발자 모드와 사용자 정의 앱을 쓸 수 있는 요금제·워크스페이스)
- OpenAI Platform 조직 계정: 터널을 만들 수 있어야 합니다 (Tunnels **Read + Manage**, 실행용 키에는 **Read + Use**)
- 브라우저 조작까지 쓰려면 Aside Browser와 Aside CLI (별도 설치)

설치 파일은 해당 릴리스의 SHA256SUMS.txt와 대조하세요. PowerShell에서 `Get-FileHash connect-to-aside-setup-1.3.0.exe`로 확인합니다. Windows 코드 서명이 없어 SmartScreen 경고가 뜰 수 있습니다. 체크섬 일치는 파일 무결성 확인이며 배포자 확인을 대신하지 않으므로 공식 프로젝트 릴리스에서 받은 파일인지도 확인하세요.

## 설치 순서 (설치 프로그램 화면 그대로)

1. **설치 파일 실행:** `connect-to-aside-setup-1.3.0.exe`를 실행합니다. 관리자 권한은 필요 없습니다. 기본 위치는 `%LOCALAPPDATA%\Programs\connect to aside`입니다.
2. **ChatGPT 연결 준비** — 처음이면 **지금 설정하기**를 고릅니다. 이미 설정한 PC를 업데이트할 때는 **이미 설정된 연결을 그대로 사용**이 기본으로 선택됩니다. Platform 권한을 아직 받지 못했다면 **나중에 설정하기**를 고르고, 준비되면 시작 메뉴의 **Connect to Aside Secure Tunnel 설정**을 실행합니다.
3. **1단계: ChatGPT 개발자 모드 켜기** — [ChatGPT](https://chatgpt.com/) → 왼쪽 아래 프로필 → **설정** → **보안 및 로그인(Security and login)** → **개발자 모드(Developer mode)** 켜기. 회사·기관 워크스페이스는 관리자가 허용해야 메뉴가 보일 수 있습니다. [공식 도움말](https://help.openai.com/en/articles/12584461-developer-mode-and-full-mcp-connectors-in-chatgpt)
4. **2단계: 터널 만들기** — [Platform Tunnels](https://platform.openai.com/settings/organization/tunnels)에서 **Create tunnel**을 누르고 이름을 정합니다. 연결 대상에 **ChatGPT를 쓰는 워크스페이스를 반드시 포함**합니다. 만들어진 `tunnel_`로 시작하는 39자 ID를 복사해 설치 화면의 **Tunnel ID** 칸에 붙여 넣습니다. 형식이 틀리면 설치 프로그램이 바로 알려 줍니다. 터널 하나에는 PC 한 대만 연결하세요. [Secure MCP Tunnel 공식 안내](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels)
5. **3단계: 실행용 API 키 발급** — [API keys](https://platform.openai.com/settings/organization/api-keys)에서 **Create new secret key**를 누르고, 권한은 **Restricted**로 골라 **Tunnels만 Read와 Use**를 켭니다. 키는 만든 직후 한 번만 보이니 바로 복사합니다. 관리자 키(`sk-admin-`)는 설치 프로그램이 받지 않습니다.
6. **4단계: 키 입력과 보안 주의사항** — 키를 붙여 넣고 주의사항 확인란을 선택합니다. 입력한 키는 화면에 점으로 표시되고, 설치가 끝나면 Windows 암호화(DPAPI)로 `%USERPROFILE%\.connect-to-aside\tunnel-api-key.dpapi`에만 저장됩니다. 명령줄 인자나 로그에는 남지 않습니다.
7. **5단계: 작업 폴더 등록** — ChatGPT가 다룰 프로젝트 폴더를 고릅니다. 기본값인 **명령은 실행 전에 관리창에서 승인**을 권장합니다. 나중에 관리창에서 바꾸거나 더 추가할 수 있습니다.
8. **추가 설정과 설치** — **Windows 시작 시 자동 실행**은 원하는 경우 체크합니다. 처음 설치할 때는 꺼져 있습니다. 체크하면 Windows에 로그인할 때 프로그램이 트레이에서 자동으로 켜집니다. 업데이트할 때는 현재 선택을 보여 줍니다. 이전 버전이 실행 중이면 잠시 종료한다고 묻습니다. 설치가 끝나면 tunnel-client를 공식 GitHub 릴리스에서 내려받아 체크섬을 확인하고, 키 저장, 프로필 생성, `doctor` 점검을 자동으로 진행합니다.
9. **마지막 단계: ChatGPT에 앱 연결** — 설정 결과가 표시됩니다. 실패하면 이유가 함께 나오니 확인한 뒤 시작 메뉴의 **Connect to Aside Secure Tunnel 설정**으로 다시 시도합니다. 성공했으면:
   1. [ChatGPT 앱(Plugins)](https://chatgpt.com/plugins) 화면에서 **+**를 누릅니다.
   2. 이름(예: Connect to Aside)을 넣고 연결 방식에서 **Tunnel**을 고른 뒤 방금 만든 터널을 선택합니다. 서버 URL은 넣지 않습니다.
   3. **Create** 또는 **Scan Tools**로 도구 목록을 확인하고 저장합니다.
   4. 새 대화의 **+** 메뉴 → 개발자 모드에서 **Connect to Aside**를 켜고, "runtime_status 도구로 연결 상태를 알려줘"라고 입력합니다. [공식 안내](https://developers.openai.com/plugins/deploy/connect-chatgpt)
10. **마침** — **Connect to Aside 시작**이 체크된 채로 마침을 누르면 작업 표시줄 오른쪽 아래 트레이에 아이콘이 생깁니다. 창의 X나 최소화는 트레이로 숨길 뿐이고, 트레이 메뉴의 **완전히 종료**를 눌러야 연결이 끊깁니다.

## 꼭 지켜야 할 보안 수칙

- API 키는 비밀번호와 같습니다. ChatGPT를 포함한 채팅, 메신저, 이메일, 메모, 공유 문서, 스크린샷, GitHub·GitLab에 붙여 넣지 마세요.
- 키가 노출됐다고 의심되면 API keys 화면에서 즉시 폐기(Revoke)하고 새 키를 발급한 뒤 **Connect to Aside Secure Tunnel 설정**을 다시 실행합니다.
- `.connect-to-aside` 폴더(키, 관리 토큰, 설정)를 다른 PC나 다른 사람에게 복사하지 마세요. 새 PC에서는 설치 프로그램으로 다시 설정합니다.
- 명령은 이 PC의 Windows 사용자 권한으로 실행되며 샌드박스가 아닙니다. 익숙하지 않다면 명령은 승인 후 실행으로 두세요.

## 자동 설치 (관리자용)

자동 설치 예시: `connect-to-aside-setup-1.3.0.exe /VERYSILENT /TUNNELID=<터널ID> /PROJECT="C:\work\my-project"`. 키는 명령줄에 넣지 말고 실행 전에 같은 프로세스 환경변수 `CTA_SETUP_API_KEY`로만 전달합니다. `/PRESET=full-access`는 명령 즉시 실행, `/NOSTART`는 설치 직후 실행 생략입니다. `/AUTOSTART=enable` 또는 `/AUTOSTART=disable`은 Windows 로그인 시 자동 실행을 켜거나 끕니다. 생략하면 기존 선택을 유지합니다. 환경변수 전달만으로 같은 사용자 권한의 다른 프로세스에 대한 보호가 보장되지는 않습니다.

로컬 실행 표시만으로 원격 인증 성공이 확인되지는 않습니다. ChatGPT에서 해당 앱의 `runtime_status` 호출이 성공하는지 확인하세요. 업데이트 뒤에는 ChatGPT의 앱 설정에서 도구 목록을 새로고침하고 새 대화를 여세요.


## 연결 제어

- **Windows 시작 시 자동 실행:** 프로그램 창의 체크박스나 트레이 메뉴에서 바꿉니다. 관리 페이지에서는 **PC를 켤 때 자동 실행**의 체크박스를 선택한 뒤 **설정 저장**을 누릅니다. 세 곳 모두 같은 Windows 설정을 사용합니다. 다음 로그인부터 적용되며, 이 옵션을 꺼도 지금 실행 중인 프로그램은 종료되지 않습니다. 자동 실행도 설치할 때 저장한 연결 설정과 작업 권한을 사용합니다.
- **새 버전 자동 업데이트:** 프로그램 창의 체크박스나 트레이 메뉴, 관리 페이지의 **자동 업데이트**에서 켜고 끕니다. 처음에는 꺼져 있습니다. 켜 두면 프로그램이 실행 중인 동안 켠 직후와 이후 6시간마다 [GitLab 릴리스](https://gitlab.aigov.go.kr/memory365/connect-to-aside/-/releases)를 확인합니다. 새 버전이 있으면 해시 목록(SHA256SUMS.txt)에 배포자 서명이 맞는지 먼저 확인하고, 받은 설치 파일이 그 목록과 맞을 때만 조용히 설치합니다. 서명이 없거나 맞지 않는 릴리스는 설치하지 않습니다. ChatGPT 명령이 실행 중이거나 내 승인을 기다리는 작업이 있으면, 또는 작업 여부를 확인하지 못하면 30분 뒤 다시 시도합니다. 설치 중 1분 정도 연결이 끊기며, 끝나면 프로그램이 트레이에서 다시 켜집니다. 작업 폴더·연결 설정·키·자동 실행 선택은 유지됩니다. 확인에 실패하면 1시간 뒤 다시 시도하고, 마지막 확인 결과는 프로그램 창과 관리 페이지에 표시됩니다.

- **EXE/트레이 연결 켜기·끄기:** 터널 프로세스를 시작·종료합니다.
- **관리 페이지 GPT 도구 연결 켜기·끄기:** Secure Tunnel과 OAuth 모두 새 도구 호출을 허용·차단합니다. 끄면 승인 대기도 취소합니다. 관리 페이지와 터널 프로세스는 유지되며, 설정은 재시작 후에도 유지됩니다.
- **모든 신규 변경 중지:** 파일 변경·명령·브라우저 변경을 일시 중지합니다. 기존 승인도 실행 시 다시 확인합니다.
- **실행 중 명령 취소:** 이미 시작한 명령을 중단합니다. 도구 접근 차단은 이미 실행 중인 작업을 되돌리지 않습니다.
- **OAuth 토큰 폐기:** 별도 OAuth 방식의 인증 토큰만 폐기합니다. Secure Tunnel 모드에서는 이 버튼이 비활성화됩니다.

관리 페이지는 브라우저 주소창에 **http://127.0.0.1:47901** (또는 http://localhost:47901)을 입력해 엽니다. 즐겨찾기로 열어도 되고, 시작 메뉴의 관리창 바로가기나 프로그램의 **관리 페이지 열기**도 사용할 수 있습니다. 주소를 입력해도 열리지 않으면 Connect to Aside가 실행 중인지, 트레이 상태가 "로컬 터널 실행 중"인지 확인하세요. 보안을 위해 다른 웹사이트의 링크를 눌러서는 관리 페이지가 열리지 않습니다.

## 프로젝트와 브라우저 권한

프로젝트 폴더를 등록하면 하위 폴더도 경로 경계 안에서 접근합니다. 파일 권한이 꺼져 있으면 업로드도 차단되며, 민감 파일은 별도 허용 없이는 읽기·업로드할 수 없습니다. 명령은 Windows 사용자 권한으로 실행되므로 프로젝트 파일 경계가 프로세스 전체의 OS 샌드박스는 아닙니다.

브라우저 권한 변경은 **설정 저장**을 눌러 적용합니다. 로컬 개발 페이지는 **이 PC의 접근 허용 주소 목록**에 전체 주소를 한 줄씩 입력합니다. OpenCodex는 **OpenCodex 주소 추가**를 누르고 저장합니다. 주소를 지우고 저장하면 해당 번호의 접근 허용을 해제합니다. ‘전체’는 브라우저 제출 승인만 생략하며 프로젝트 파일 권한을 무시하지 않습니다.

브라우저 조회 중에는 Aside Browser 본체도 켜 두어야 합니다. `BROWSER_NOT_RUNNING`이 표시되면 Aside Browser를 실행한 뒤 **브라우저 연결 점검**을 누릅니다. Connect to Aside 자체의 관리·MCP 주소는 허용 목록에 넣을 수 없습니다.

## 선택: OAuth HTTPS 모드

`start-connect-to-aside.cmd`는 별도의 OAuth HTTPS 모드입니다. cloudflared가 필요합니다. 콘솔에 실제 표시된 커넥터 URL을 사용하세요. Quick Tunnel은 재시작 시 주소가 바뀝니다. 고정 relay는 본인이 배포하고 URL과 비밀값을 설정했을 때만 사용할 수 있습니다. 타인의 예제 relay 주소를 등록하지 마세요. 동일 데이터 폴더의 Secure Tunnel과 OAuth 모드를 동시에 실행하지 마세요.

## 다른 PC로 이전

소스 수정은 같은 버전의 source.tar.gz를 사용합니다. 실행만 할 때는 설치 EXE 또는 ZIP을 사용하세요. `.connect-to-aside`의 키·OAuth·관리 토큰은 배포본에 포함되지 않습니다. 새 PC에서는 터널 설정과 프로젝트 경로 등록을 다시 진행합니다. 같은 PC에서 포터블 폴더를 옮기면 시작 시 현재 위치로 생성된 터널 명령 경로를 갱신합니다.

## 문제 해결

| 증상 | 조치 |
|---|---|
| CONNECTION_DISABLED | 로컬 관리 페이지에서 GPT 도구 연결 켜기 |
| EMERGENCY_STOP | 신규 변경 다시 허용 |
| PERMISSION_DENIED / SENSITIVE_FILE_BLOCKED | 프로젝트 파일·명령 권한 및 민감 파일 설정 확인 |
| 브라우저 작업 failed + effect unknown | 실제 페이지 상태를 먼저 관찰하고 재시도 여부 결정 |
| 로컬 실행 중이지만 ChatGPT 실패 | 터널 진단 화면의 인증·네트워크 오류 확인 |
| BROWSER_BLOCKED | Aside CLI의 repl 입력 형식에 새 필수 항목이 생긴 경우. Connect to Aside 새 버전 설치. 호환성을 확인한 경우에만 accept-schema |
| BROWSER_UNAVAILABLE (Aside CLI를 찾을 수 없음) | Aside 설정에서 Aside CLI 설치 확인. 1.2.5 이하에서 설치 직후 발생하면 트레이 앱을 종료한 뒤 다시 실행 |
| 포터블 프로필 형식 오류 | 기존 프로필을 보존한 상태에서 Secure Tunnel 설정을 다시 실행 |
