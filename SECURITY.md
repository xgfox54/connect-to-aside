# SECURITY

## 신뢰 경계

- **고정 주소 중계 (Cloudflare Worker)**: 요청을 현재 Quick Tunnel로 전달만 하고 인증·권한 판단은 하지 않습니다. 전달 대상 변경은 브리지와 Worker만 아는 비밀값의 HMAC-SHA256 서명, 5분 시간창, `*.trycloudflare.com` 제한을 모두 통과해야 합니다. 비밀값은 사용자 폴더의 접근 제한 파일과 Worker secret에만 있습니다. Worker 운영자(Cloudflare 계정 소유자)는 중계 트래픽을 볼 수 있는 위치에 있습니다.
- **ChatGPT → 브리지**: OAuth 2.1 (DCR + PKCE S256). 인가 코드는 PC 관리창에서 사용자가 승인해야 발급됩니다. 액세스 토큰 1시간, 리프레시 토큰 30일(회전), 토큰은 SHA-256 해시로만 저장합니다. 토큰은 발급된 MCP 주소(resource)에만 유효합니다.
- **관리창**: 127.0.0.1 전용 포트, Host 헤더 검사(DNS 리바인딩 차단), 주소창 직접 입력·즐겨찾기·실행 링크로만 만드는 HttpOnly·SameSite=Strict 쿠키(다른 사이트의 링크로는 세션 발급 안 함) + 사용자 지정 헤더(CSRF 차단), 10초 200건 요청 제한, CLI는 사용자 폴더의 관리 토큰 사용. 원격 MCP에는 승인·권한 상승·프로젝트 등록 도구가 없습니다.
- **자동 업데이트**: 사용자가 켠 경우에만 동작합니다. GitLab 릴리스의 SHA256SUMS.txt는 프로그램에 들어 있는 Ed25519 공개키로 서명(SHA256SUMS.txt.sig)을 확인한 뒤에만 믿고, 설치 파일은 메모리에서 그 해시와 맞을 때만 저장·실행합니다. 이 프로젝트 패키지 폴더의 해당 버전 링크만 받습니다. 서명 개인키는 배포 PC에서 Windows DPAPI로 암호화해 보관하며 저장소와 릴리스 파일에 들어가지 않습니다. 실행 중인 명령·승인 대기가 있거나 확인에 실패하면 설치하지 않습니다.
- **파일**: 프로젝트 상대경로만 허용. `..`, 절대·UNC·장치 경로, ADS, 장치 이름, 심볼릭 링크·junction 경유, 여러 하드링크 파일 교체를 거부합니다. 브리지 데이터 폴더는 프로젝트가 될 수 없고 파일 도구로 접근할 수 없습니다. `.env`, 키·인증서, 자격증명 파일은 기본 차단합니다.
- **패치**: 파일 전체 원본 바이트의 SHA-256이 요청과 같을 때만 교체합니다. 같은 폴더 임시 파일 → fsync → 쓰기 직전 재검사 → 교체 → 재조회 해시 검증. 이전 파일은 백업(14일 보관)합니다. 여러 파일 변경은 원자적이지 않습니다.
- **명령**: `shell:false` 실행이 기본이고, .cmd/.bat은 메타문자가 있는 인자를 거부합니다. PowerShell/cmd 스크립트는 명시적으로 요청할 때만 실행합니다. 승인 범위는 프로젝트·argv·스크립트·cwd·환경변수·timeout·package.json 해시로 계산하며, 바뀌면 이전 승인을 쓰지 않습니다. **명령은 OS 샌드박스가 아닙니다** (`isolation: confirmed_host`).
- **브라우저**: Aside `repl` 도구만 호출하고 고정 템플릿에 입력을 JSON 데이터로만 넣습니다. 임의 JS·도구명 전달 없음. http/https만 허용, 클라우드 메타데이터·link-local·브리지 포트 차단, localhost는 허용 포트만. 이전 스냅샷의 ref 재사용과 URL이 바뀐 탭 조작을 거부합니다. 페이지 내용은 신뢰하지 않는 데이터로 표시합니다. origin 제한은 페이지의 하위 리소스 통신까지 막는 방화벽이 아닙니다.
- **중복 실행 방지**: 파일 변경, 명령 시작·입력, 브라우저 조작·업로드·다운로드와 통합 작업 시작에 clientRequestId를 요구합니다. 같은 ID·같은 요청은 저장된 결과를 돌려주고, 다른 요청은 충돌로 거부합니다. 새 탭을 여는 browser_observe와 취소 도구는 이 기록 방식의 대상이 아닙니다.

## 알려진 한계

- 같은 PC의 악성 프로세스로부터 브리지를 격리하지 않습니다.
- 경로 검사와 실제 파일 열기 사이의 경쟁 조건을 줄였지만 완전히 없애지는 않았습니다.
- Quick Tunnel은 Cloudflare를 경유합니다. 주소를 아는 사람도 OAuth 승인 없이 도구를 호출할 수 없지만, 인증 페이지와 메타데이터는 공개됩니다.
- Windows 실행 파일의 Authenticode 코드 서명은 제공하지 않습니다. 자동 업데이트는 별도로 해시 목록의 Ed25519 배포자 서명을 검증합니다. SHA-256 값만 비교하는 것은 배포자 인증을 대신하지 않습니다.

## 비상 조치

관리창의 **모든 신규 변경 중지**, **실행 중 명령 취소**, **모든 ChatGPT 연결 해제**, 또는 콘솔 창 종료.

## beta.8 boundaries

New file tools keep the project boundary: copy and move check every entry of a folder tree against the path rules and the sensitive-file setting on both sides, refuse to copy trees containing links, and never overwrite. Deleted items go to the bridge trash inside the protected data folder; permanent deletion requires a local approval whose scope (paths, counts, bytes) is recomputed before execution. `file_restore` only reverts paths that are still in the state the operation left. `process_list` does not return command lines. Output redaction is pattern based. Time-limited Full falls back to approval, never to a broader mode. Commands remain unsandboxed host execution.

## beta.7 boundaries

Browser uploads honor the project file and sensitive-file permissions. The local tool-access switch blocks new MCP calls on both transports and cancels pending approvals; it does not undo in-flight work or terminate the tunnel. Approval execution rechecks current authority. Browser actions with uncertain outcomes must be inspected before a new request is issued.

URL policy classifies literal loopback, IPv4-mapped IPv6 and link-local addresses, plus known metadata names. It is not a network firewall and does not resolve every DNS alias or prevent DNS rebinding. Browser process network access remains subject to the host network. Use explicit origins and OS/network controls when requiring an enforced network boundary.
