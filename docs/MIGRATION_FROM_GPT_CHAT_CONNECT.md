# GPT-chat connect에서 전환

Connect to Aside는 GPT-chat connect를 호출하거나 그 파일·설정·인증을 읽지 않는 별도 프로그램입니다. 포트(7979 / 47900·47901), 데이터 폴더, cloudflared 프로세스가 모두 다릅니다.

권장 순서

1. GPT-chat connect를 유지한 채 Connect to Aside를 설치합니다. 기존 앱은 삭제하지 않습니다.
2. ChatGPT에서 Connect to Aside 앱을 새로 만들고, 대화할 때 개발자 모드에서 어느 앱을 쓰는지 하나만 고릅니다.
3. 파일 작업·명령·브라우저 작업이 필요한 만큼 되는지 확인합니다.
4. GPT-chat connect를 종료한 상태에서 같은 작업을 한 번 더 해 봅니다(독립 실행 확인).
5. 충분하면 GPT-chat connect의 자동 실행을 끕니다. 제거 여부는 직접 결정하세요.

| GPT-chat connect | Connect to Aside |
|---|---|
| 프로젝트 선택·full-write | 관리창 프로젝트 + 권한 프리셋 |
| 파일 읽기·쓰기 | file_read / file_create / file_patch (해시 조건) |
| 승인된 명령 | command_start (로컬 승인 설정 가능) / command_wait |
| Codex 세션 도구 | 제공하지 않음 (Codex 의존 제거) |
| 브라우저 | Aside repl 기반 browser_* 도구 |
| Worker 고정 주소 | Quick Tunnel(주소 변동) 또는 Secure MCP Tunnel |
