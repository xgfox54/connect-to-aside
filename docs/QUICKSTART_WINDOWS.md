# Windows 빠른 시작 — 0.1.0-beta.8

## 설치와 시작

1. 설치 EXE 또는 포터블 ZIP을 SHA256SUMS와 대조합니다. Node 런타임은 포함돼 있습니다. Aside Browser와 Aside CLI는 별도로 설치합니다.
2. 설치형은 `connect-to-aside-setup-0.1.0-beta.8.exe`를 실행합니다. 기본 위치는 `%LOCALAPPDATA%\Programs\connect to aside`입니다.
3. Secure Tunnel을 처음 사용하는 PC에서는 시작 메뉴의 **connect to aside Secure Tunnel 설정**을 실행해 본인의 tunnel_id와 runtime API key를 입력합니다. 키는 화면에 표시되지 않고 현재 Windows 계정의 DPAPI로 저장됩니다.
4. **connect to aside 시작 (Secure Tunnel)** 또는 `ConnectToAside.exe`를 실행합니다. 포터블도 압축을 푼 폴더의 이 EXE를 사용합니다.
5. 프로그램의 X/최소화는 트레이로 숨깁니다. 트레이 더블클릭으로 복원하고, **완전히 종료**로 터널도 종료합니다. 부팅 자동 실행은 아직 제공하지 않습니다.

업데이트 뒤에는 ChatGPT의 앱 설정에서 도구 목록을 새로고침하고 새 대화를 여세요. 기존 대화는 이전 도구 목록을 계속 쓸 수 있습니다. `runtime_status`의 `tools.serverRegistered`가 34이면 서버 쪽은 새 도구를 모두 등록한 상태입니다.

로컬 실행 표시만으로 원격 인증 성공이 확인되지는 않습니다. ChatGPT에서 해당 앱의 `runtime_status` 호출이 성공하는지 확인하세요. 키와 전체 설정 파일은 채팅에 붙여 넣지 마세요.

## 연결 제어

- **EXE/트레이 연결 켜기·끄기:** 터널 프로세스를 시작·종료합니다.
- **관리 페이지 GPT 도구 연결 켜기·끄기:** Secure Tunnel과 OAuth 모두 새 도구 호출을 허용·차단합니다. 끄면 승인 대기도 취소합니다. 관리 페이지와 터널 프로세스는 유지되며, 설정은 재시작 후에도 유지됩니다.
- **모든 신규 변경 중지:** 파일 변경·명령·브라우저 변경을 일시 중지합니다. 기존 승인도 실행 시 다시 확인합니다.
- **실행 중 명령 취소:** 이미 시작한 명령을 중단합니다. 도구 접근 차단은 이미 실행 중인 작업을 되돌리지 않습니다.
- **OAuth 토큰 폐기:** 별도 OAuth 방식의 인증 토큰만 폐기합니다. Secure Tunnel 모드에서는 이 버튼이 비활성화됩니다.

관리 페이지는 시작 메뉴의 관리창 바로가기 또는 EXE의 **관리 페이지 열기**로 엽니다. 브리지가 아직 시작되지 않았다면 먼저 ChatGPT에서 도구 요청을 보내세요.

## 프로젝트와 브라우저 권한

프로젝트 폴더를 등록하면 하위 폴더도 경로 경계 안에서 접근합니다. 파일 권한이 꺼져 있으면 업로드도 차단되며, 민감 파일은 별도 허용 없이는 읽기·업로드할 수 없습니다. 명령은 Windows 사용자 권한으로 실행되므로 프로젝트 파일 경계가 프로세스 전체의 OS 샌드박스는 아닙니다.

브라우저 권한 변경은 **저장**을 눌러 적용합니다. 로컬 개발 페이지는 허용 localhost 포트를 등록합니다. ‘전체’는 브라우저 제출 승인만 생략하며 프로젝트 파일 권한을 무시하지 않습니다.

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
| BROWSER_BLOCKED | Aside CLI 호환성과 repl 스키마 확인 후 accept-schema |
| 포터블 프로필 형식 오류 | 기존 프로필을 보존한 상태에서 Secure Tunnel 설정을 다시 실행 |
