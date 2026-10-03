# FEASIBILITY (P0)

관찰한 사실

- Aside CLI는 설치돼 있지 않았고, 공식 서명 설치 스크립트로 1.26.916.1741을 설치했습니다.
- `aside mcp`는 stdio MCP 서버이며, `repl`로 탭 목록·열기·관찰·입력·클릭·스크린샷·닫기가 결정론적으로 동작했습니다 (evidence/aside-browser-probe.json).
- cloudflared가 설치돼 있어 OAuth HTTPS + Quick Tunnel 경로를 구성했습니다. 공개 주소에서 /healthz 200, OAuth 메타데이터 200, 무인증 /mcp 401을 확인했습니다.
- Secure MCP Tunnel은 Platform 조직의 tunnel_id와 runtime API key가 필요해 사용자만 준비할 수 있습니다 (manual-pending).

설계 결정

- 파일·명령은 브리지가 직접, 브라우저만 Aside repl로 처리합니다. Aside exec·Codex·모델 API는 사용하지 않습니다.
- ChatGPT 인증은 비밀번호 없이, PC 관리창에서 사용자가 코드를 확인하고 승인합니다.
- 상태 저장은 SQLite 대신 원자적 JSON 파일(네이티브 모듈·ABI 문제 없음)이고, 단일 프로세스 잠금으로 동시 쓰기를 막습니다.
- 관리 UI는 Electron 대신 127.0.0.1 웹 관리창과 콘솔 창입니다.

미검증

- 실제 ChatGPT 계정에서 앱 등록·연결·도구 호출 (manual-pending: 계정 UI는 사용자 작업 경계)
- Secure MCP Tunnel 경로 (manual-pending)
