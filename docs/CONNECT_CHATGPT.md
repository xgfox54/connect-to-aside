# ChatGPT 연결 방법

확인일: 2026-09-28. 근거: OpenAI "Secure MCP Tunnel"·"ChatGPT Developer mode" 문서, tunnel-client v0.0.15, 이 PC에서의 실행 결과. 화면 구성은 바뀔 수 있습니다.

| 방법 | 공개 주소 | 인증 | 준비물 | 상태 |
|---|---|---|---|---|
| A. Secure MCP Tunnel (권장) | 없음 (PC → OpenAI 나가는 연결만) | OpenAI 조직·워크스페이스 권한 | Platform 터널 1개, runtime API key | 연결·ChatGPT `runtime_status` 읽기 호출 확인. 브라우저·쓰기 호출은 확인 전 |
| B. 고정 주소 중계 | Cloudflare Worker | 브리지 내장 OAuth + 관리창 승인 | Cloudflare 계정 | 공개 E2E 통과 |
| C. Quick Tunnel 주소 직접 | trycloudflare.com | 브리지 내장 OAuth | 없음 | 재시작마다 주소 변경 |

한 번에 한 방법만 실행하세요. A는 "Connect to Aside 시작 (Secure Tunnel)", B·C는 "Connect to Aside 시작 (공개 주소 모드, 고급)"입니다.

## A. Secure MCP Tunnel (Cloudflare 없이)

OpenAI 공식 `tunnel-client`가 PC에서 `api.openai.com`으로 나가는 연결만 열고, ChatGPT의 요청을 받아 Connect to Aside(stdio)로 전달합니다. PC에 들어오는 공개 주소가 없습니다.

ChatGPT 계정·워크스페이스별 앱 사용 범위는 해당 계정 화면과 OpenAI의 현재 안내를 확인하세요. 이 문서의 과거 연결 시험은 현재 플랜 정책을 보증하지 않습니다.

1. **터널 만들기**: https://platform.openai.com/settings/organization/tunnels 에서 새 터널을 만들고 `tunnel_id`(`tunnel_…`)를 복사합니다. 개인 계정은 본인의 개인 Platform 조직을 쓰고, 터널 연결 대상에 **본인 ChatGPT 워크스페이스**를 포함하세요. 권한 오류가 나면 조직 설정에서 Tunnels **Read + Manage + Use** 역할을 확인합니다(반영까지 최대 30분).
2. **Runtime API key 만들기**: https://platform.openai.com/settings/organization/api-keys 에서 이 용도 전용 키를 만듭니다. 채팅·메모·파일에 붙여 넣지 마세요.
3. **설정**: 0.1.0-beta.9부터는 설치 프로그램의 2~4단계 화면에서 Tunnel ID와 키를 입력하면 설치 직후 자동으로 진행됩니다. 나중에 다시 하거나 키를 바꿀 때는 시작 메뉴 → **Connect to Aside Secure Tunnel 설정**을 실행합니다. 공식 tunnel-client 최신판을 내려받아 SHA-256을 확인한 뒤 tunnel_id와 키를 묻습니다. 키는 화면에 표시되지 않고 Windows DPAPI로 암호화돼 `%USERPROFILE%\.connect-to-aside\tunnel-api-key.dpapi`에만 저장됩니다. 마지막에 `doctor`와 터널 정보 조회 결과가 나옵니다.
4. **실행**: 시작 메뉴 → **Connect to Aside 시작 (Secure Tunnel)**. 프로그램 창의 X/최소화는 트레이로 숨깁니다. 트레이에서 완전히 종료하면 연결도 종료됩니다. 로컬 실행 표시만으로 원격 인증 성공을 판정하지 마세요. 상태는 http://127.0.0.1:47920/ui 에서 봅니다.
5. **ChatGPT 앱 만들기**: https://chatgpt.com/plugins → 추가 → 새 플러그인
   - 연결: **터널** → 목록에서 터널 선택 (없으면 tunnel_id 붙여 넣기)
   - 인증: **인증 없음** (터널 접근은 OpenAI 권한으로 제한됩니다)
6. 대화창 **+ → 개발자 모드 → Connect to Aside**.

주의

- 인증을 브리지가 아니라 OpenAI 조직 권한이 맡습니다. 그 Platform 조직에서 Tunnels **Use** 권한을 가진 사람과 연결된 워크스페이스만 이 터널로 앱을 만들 수 있습니다. 개인 조직이면 본인뿐입니다.
- runtime API key는 Platform API 키입니다. 유출되면 교체하세요(관리 페이지에서 폐기 → 설정 다시 실행). 브리지는 이 키로 모델을 호출하지 않지만, 키 자체의 과금·권한 범위는 OpenAI 설정을 따릅니다.
- tunnel-client는 Windows 코드 서명이 없는 공식 GitHub 릴리스입니다. 설정 스크립트가 릴리스의 SHA256SUMS와 대조합니다.
- 하나의 tunnel_id에 tunnel-client를 두 개 이상 동시에 실행하지 마세요.
- "Connect to Aside 시작 (공개 주소 모드, 고급)"(B·C)이 켜져 있으면 Secure Tunnel 시작이 거부됩니다. 먼저 그 창을 닫으세요.

## 도구 목록 갱신 (버전 업데이트 후)

ChatGPT는 앱의 도구 목록을 저장해 둡니다. 새 버전으로 바꾼 뒤에는 다음 순서로 확인합니다.

1. 브리지를 새 버전으로 다시 시작합니다(트레이 **완전히 종료** 후 다시 실행).
2. ChatGPT 앱 설정에서 Connect to Aside의 도구 목록을 새로고침합니다.
3. **새 대화**에서 `runtime_status`를 호출해 `version`과 `tools.serverRegistered`를 확인합니다. 1.3.3 소스의 등록 도구는 38개입니다(1.3.0~1.3.2는 37개).
4. 같은 새 대화에서 시험용 프로젝트에 `file_create` → `file_patch` → `command_start` → `browser_observe` 순서로 실제 쓰기·실행·브라우저 호출을 확인합니다.

쓰기 도구가 보이지 않으면 대화 모드(개발자 모드 여부), 워크스페이스의 앱 작업 허용 설정, 도구 목록 새로고침 여부를 차례로 확인합니다. 브리지는 대화에 어떤 도구가 보이는지 알 수 없으므로 `clientVisibleTools`를 `unknown`으로 표시합니다. 쓰기 도구를 보이게 하려고 읽기 전용으로 표시하지 않습니다.

## B. 고정 주소 중계 (Cloudflare Worker)

본인이 배포한 Worker와 relay 비밀값을 설정한 경우에만 사용합니다. 시작 메뉴 → **Connect to Aside 시작** → 콘솔의 실제 커넥터 URL을 ChatGPT에 **서버 URL / OAuth**로 등록 → 관리창에서 같은 6자리 코드를 승인합니다. 기본 새 설치는 고정 relay가 없으며 Quick Tunnel 주소를 표시합니다.

- Worker는 요청을 현재 Quick Tunnel로 전달만 하고, 인증·권한은 PC의 브리지가 판단합니다.
- 전달 대상 변경은 브리지와 Worker만 아는 비밀값의 HMAC 서명, 5분 시간창, `*.trycloudflare.com` 제한을 통과해야 합니다.
- "OAuth 설정을 찾지 못했습니다"가 나오면 콘솔 창이 켜져 있는지와 `/healthz`가 `"ok":true`인지 확인하세요.

## C. Quick Tunnel 주소 직접 사용

`connect-to-aside.cmd relay off` 후 콘솔에 표시되는 `https://….trycloudflare.com/mcp`를 등록합니다. 재시작마다 주소가 바뀌어 앱 URL을 다시 고쳐야 합니다.
