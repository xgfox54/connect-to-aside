# Changelog

## 1.3.4 (2026-12-26)

- 터널이 꺼진 뒤 ChatGPT 호출이 `Connection timed out`에 이어 `Session terminated`로 계속 실패하던 문제 수정. tunnel-client는 stdio 브리지 프로세스가 끝나면 함께 종료되는데, Windows 앱은 상태 표시만 바꾸고 다시 시작하지 않았음. 2026-12-26 01:18 데스크탑에서 브리지가 응답 도중 종료된 뒤 약 10시간 동안 연결이 끊겨 있었음.
- Windows 앱은 사용자가 **연결 끄기**를 누르지 않았는데 터널이 끝나면 5초, 15초, 30초, 60초 뒤, 이후 5분마다 다시 연결함. 5분 이상 유지된 연결이 끊기면 5초부터 다시 셈. 앱 종료 중, 자동 업데이트 설치 시작 후 10분 동안, 다른 창의 터널이 실행 중이면 다시 시작하지 않음. 기다리는 동안 창에 남은 시간과 종료 코드를 표시함.
- tunnel-client 출력과 앱의 시작·종료·재시작 기록을 `%USERPROFILE%\.connect-to-aside\logs\tunnel-날짜.log`에 저장함. 기존에는 이 출력을 버려 종료 원인이 남지 않았음. 키·토큰·비밀번호·쿠키·인증 헤더 값과 `sk-` 형태 키는 `<hidden>`으로 바꿔 기록함. 하루 20MB까지 기록하고 14일 지난 파일은 삭제함.
- 브리지는 시작, 종료 사유(`stdin_end`, `stdin_close`, `SIGTERM`, `stdout_error` 등), 종료 코드, 처리되지 않은 예외를 `logs\bridge-날짜.jsonl`에 기록함. 처리되지 않은 Promise 거부는 기록만 하고 브리지를 계속 실행함. Node 기본 동작은 이 경우 프로세스를 끝내 모든 ChatGPT 연결이 끊김.
- Aside 브라우저 업데이트(CLI 2.26.1224.1830, 데몬 2.26.1226.109)와의 호환성 확인. `repl` 입력 형식이 검증 기준과 같아 브리지 코드는 바꾸지 않음.
- 간접 의존성 hono 4.13.28 적용(GHSA-fchq-xxfc-3c5m, 낮음). 배포 전 `npm audit` 취약점 0건.

## 1.3.3 (2026-12-19)

- 스크린샷 없이 화면 배치를 확인하는 `browser_layout` 도구 추가. 화면·문서 크기, 가로 넘침, 요소별 위치·크기·표시 여부·다른 요소에 가려졌는지·색·명암비를 DOM에서 읽음. 가려짐, 크기 0, 화면 폭 밖, 깨진 이미지, 잘린 글자, 낮은 명암비를 `problems`로 표시. 탭을 앞으로 가져오지 않아 백그라운드 탭에서도 동작하며 Aside 창과 사용자가 보던 탭이 바뀌지 않음. 입력칸 값은 읽지 않음. Aside의 격리된 실행 환경에서 읽어 페이지 스크립트가 결과를 바꿀 수 없음.
- ChatGPT 안내문에 화면 확인은 `browser_layout`을 먼저 쓰고, 그림·그래프·캔버스처럼 실제 화면이 필요할 때만 `browser_screenshot`을 쓰도록 추가.
- `browser_screenshot` 설명의 반환 형식 수정. Aside CLI 2.26은 JPEG, 이전 CLI는 화면 PNG.
- 등록 도구 37개에서 38개로 변경.

## 1.3.2 (2026-12-19)

- Aside CLI 2.26.1213 이후 버전에서 모든 브라우저 도구가 `BROWSER_BLOCKED`(repl schema is not compatible)로 차단되던 문제 수정. 새 CLI의 `repl` 입력 형식은 `code`에 `minLength: 1`을 지정하고 `title`을 선택 항목으로 변경. 브리지는 `title`·`code`를 빈 값으로 보내지 않으므로 `minLength` 0 또는 1 허용. 2 이상, 소수, 숫자가 아닌 값은 기존처럼 차단. 빈 `title`·`code` 요청은 Aside에 보내기 전에 거부.
- 검증 기준 형식을 Aside CLI 2.26.1218.1125의 `repl` 입력 형식으로 갱신. 2.26.1213.1715·2.26.1215.1717·2.26.1218.1125에서 `verified`, 1.26.1126.1735에서 `compatible` 판정.
- 스크린샷 수정. 새 CLI가 내부 기능 `Aside.controlTab`을 "Browser protocol methods are private" 오류로 거부해 `browser_screenshot`이 실패. 이 경우 Aside REPL의 `focusTab`으로 대상 탭을 보여 준 뒤 캡처하고, 사용자가 보던 탭을 다시 보여 줌. 이전 CLI는 기존 `Aside.controlTab` 사용. 두 기능이 모두 없으면 탭 전환 없이 캡처.
- Aside CLI 2.26은 PNG를 지정해도 화면 캡처를 JPEG로 반환. 결과의 `mimeType`과 저장 파일 확장자는 기존처럼 실제 형식을 따름. 실제 Aside 시험의 PNG 고정 조건을 실제 형식 확인으로 변경.

## 1.3.1 (2026-12-14)

- 자동 업데이트가 공공 GitLab 점검 안내 페이지를 릴리스 정보로 읽어 `Unexpected token '<'` 오류로 실패하던 문제 수정. GitLab과 GitHub(`xgfox54/connect-to-aside`) 릴리스를 함께 조회해 더 높은 버전을 설치. 한쪽이 점검 중이거나 응답하지 않아도 다른 쪽으로 업데이트. 웹 페이지 응답은 "점검 중일 수 있음"으로 기록. GitHub 설치 파일은 같은 저장소의 해당 버전 릴리스 주소만 허용하고, 기존과 같이 서명된 `SHA256SUMS.txt`로 검증.
- 터널 프로그램이 종료된 뒤에도 stdio 브리지가 남아 데이터 폴더 잠금을 유지하던 문제 수정. 브리지는 터널과 연결된 표준 입력이 닫히면 작업을 정리하고 종료. 터널 실행 스크립트는 터널 없이 남은 이전 브리지를 종료한 뒤 연결 시작.
- Windows 앱 연결 상태에 지난 실패의 "터널 오류"가 계속 표시되던 문제 수정. 다른 창의 터널이 연결을 맡으면 오류 표시를 지우고, 브리지의 정상 시작 안내는 오류로 표시하지 않음. 터널 출력을 UTF-8로 읽어 한글 깨짐 해결. 잠금 충돌은 한국어 조치 안내로 표시.
- 2026-11-16 로컬 수정 포함: 설치 경로·실행 인자·시작 시각으로 식별한 브리지 프로세스만 종료, 데이터 폴더별 OS 잠금으로 Core 중복 실행 차단, 실행 중 작업과 승인 대기가 없을 때만 업데이트 예약. [수정 기록](docs/LIFECYCLE_2026-11-16.md) 참고.
- 간접 의존성 cross-spawn 7.1.2 적용. Windows 명령 주입 취약점(GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f) 해소. 배포 전 npm audit 취약점 0건.

## 1.3.0 (2026-11-08)

- 통합 작업 도구 `workflow_run`, `workflow_status`, `workflow_cancel` 추가. 한 번의 호출로 파일·명령·브라우저 단계를 순서대로 실행하고, 승인 후 자동 진행. 단계 실패·부분 실패 시 후속 실행 중단. [사용 방법](docs/WORKFLOWS.md) 참고.
- 명령 실행 환경의 전달 항목 제한. 자동 업데이트 전 실행 중인 통합 작업 확인 추가.
- Windows 체크박스 다시 그리기 시 글자 잔상 수정.
- 간접 의존성 `@hono/node-server`의 경로 중복 해석 취약점(GHSA-rmxm-3fg6-px4f) 수정 버전 적용.

- KOREA MONITOR의 검은 배경·청록색 강조·패널 구성을 관리 페이지와 Windows UI에 적용. 웹 작업·설정 배치와 모바일 줄바꿈 개선, Windows 밝음·어두움 전환 및 자동 크기 배치 추가. [화면 검증](docs/UI_REDESIGN_2026-11-08.md) 참고.
- Aside 연결을 `--host local`로 고정. 설치된 CLI 경로 변경 시 현재 요청 완료 후 다음 요청에서 연결 전환. 이전 연결의 페이지 참조와 대기 중 만료된 변경 요청의 실행 차단.
- 관리 페이지에 로컬 프로필 목록 조회·선택·저장 추가. 연결 중인 CLI와 설치 경로의 버전, 연결 전환 대기 상태 표시.
- `repl` 입력 형식의 추가 조건·길이 제약 검사 강화. Windows ARM64 버전 폴더 탐색 추가.
- 캡처 준비 중 오류가 발생해도 이전 탭 복원 시도. 결과에 `restoredPreviousTab` 포함.
- TypeScript 빌드, 단위·통합 269건, 실제 Aside 기능 26건, 연속 캡처 19회, 통합 작업 시나리오 7건 통과. [검증 기록](docs/TEST_REPORT.md) 참고.

## 1.2.6 — 2026-10-26

- Aside CLI 1.26.1023 호환. `repl` 입력 형식 검사를 해시 일치 방식에서 항목 확인 방식으로 변경. `title`·`code` 문자열 항목과 필수 항목 목록이 그대로이면 새 선택 항목(`profile_id` 등)이 추가돼도 연결. 새 필수 항목이 생기거나 `title`·`code`의 형식이 바뀌면 기존처럼 `BROWSER_BLOCKED`로 차단. `accept-schema` 수동 승인 유지.
- 설치·자동 업데이트 직후 브라우저 연결이 `BROWSER_UNAVAILABLE`(Aside CLI를 찾을 수 없음)로 실패하던 문제 수정. 설치 프로그램이 앱을 다시 실행할 때 Windows Redirection Guard가 하위 프로세스에 적용되어, 브리지가 Aside CLI `current` 정션의 대상 폴더를 열지 못한 것이 원인.
  - 브리지가 `current` 정션의 대상 폴더를 읽어 실제 버전 폴더의 `aside.exe`를 실행. 정션을 읽지 못하면 `current` 폴더, 그다음 설치된 최신 버전 폴더 사용.
  - 트레이 앱이 Redirection Guard가 적용된 상태로 시작되면 일회용 작업 스케줄러 작업으로 보호 정책 없는 새 프로세스를 한 번 실행하고, 새 프로세스 실행을 확인한 뒤 종료. 작업과 임시 파일은 실행 직후 삭제. 직접 실행과 WMI 실행은 보호 정책이 그대로 전달되어 사용하지 않음. 재시작에 실패하면 기존 프로세스가 계속 실행. ChatGPT가 실행하는 명령도 일반 사용자가 만든 정션(pnpm `node_modules` 등)을 정상 사용.
- Aside 브라우저 프로필 선택 추가. `connect-to-aside.cmd browser set --profile <프로필 ID>`로 지정, `--profile default`로 해제. 프로필 ID는 `aside host profiles`로 확인. 설정 변경 후 다음 브라우저 요청에서 새 프로필로 다시 연결. `--account`는 `default`, `u0`, `u0:<프로필 ID>` 형식만 허용.
- 관리 페이지의 **브라우저 실행 통계와 진단 정보**에 Aside CLI 버전, 실행 경로 종류, repl 입력 형식 판정, 사용 중인 프로필 표시.
- `browser_status`·`runtime_status`의 브라우저 상태에 `cliResolvedVia`, `profile`, `replCompatibility`, `replOptionalFields` 항목 추가.
- 배포 보안 검사(OSV-Scanner)에서 확인된 의존성 취약점 7건 해소. zod 4.6.7(GHSA-mrhx-c7xc-m3w5), body-parser 2.4.0(GHSA-27r3-jxmh-p828), fast-uri 3.1.9(GHSA-333x-w4r6-6crp, GHSA-w74x-v6f9-j3xg, GHSA-wjr9-j795-jxcr, GHSA-xhq7-xmqj-769h), ip-address 10.7.5(GHSA-rxp7-6hxx-x8q5)로 갱신. 주 버전 변경 없음.

## 1.2.5 — 2026-10-22

- 보안 업데이트. 기능 변경 없음.
- 내장 Node.js를 24.22.1(2026-10-20 보안 릴리스)로 교체.
- MCP TypeScript SDK 1.32.1 적용. 다른 서비스용으로 발급된 토큰을 서버 인증에서 받아들이던 문제(GHSA-rvq5-wwqv-78pq), 교차 출처 리디렉션 때 헤더·본문을 다시 보내던 문제(GHSA-6prh-2h8m-c8cw), 요청 하나로 메모리를 소진시킬 수 있던 문제(GHSA-46jr-4wx8-v453), 작업이 생성 세션에 묶이지 않던 문제(GHSA-22jm-h49p-29qw) 수정 포함.
- 개발용 테스트 도구 vitest 5.0.5와 hono 등 의존성 갱신.

## 1.2.4 — 2026-10-19

- 관리 페이지에 **이 PC의 접근 허용 주소 목록** 추가. 전체 주소를 한 줄씩 입력하고 저장하며, **OpenCodex 주소 추가** 버튼으로 `http://127.0.0.1:10100` 입력 가능.
- 저장 전 입력 내용과 저장 실패 시 입력 내용 유지. 주소 중복 제거 및 잘못된 주소·자체 관리 주소 저장 차단. 기존 번호 입력과 포트별 권한 유지.
- Aside Browser 본체가 꺼져 있을 때 `BROWSER_SCRIPT_ERROR` 대신 `BROWSER_NOT_RUNNING`과 브라우저 실행 안내 표시. 브라우저를 실행한 뒤 다음 요청에서 재연결.
- 실제 MCP를 통한 OpenCodex 대시보드 조회 확인. 페이지를 읽는 동안 Aside Browser 본체 실행 필요.

## 1.2.3 — 2026-10-08

- 브라우저 스크린샷이 30초 동안 응답하지 않던 문제를 고쳤습니다. Aside는 작업 탭을 백그라운드로 만들고, 백그라운드 탭은 화면을 새로 그리지 않아 캡처가 끝나지 않았습니다. 이제 캡처하는 동안 대상 탭을 창에 띄우고, 끝나면 사용자가 보던 탭으로 돌아갑니다. 이때 Aside 창이 1~5초 앞으로 나옵니다.
- 탭을 띄울 때 열리는 Aside 사이드 패널 때문에 화면 폭이 바뀌는 동안 전체 페이지 캡처가 바둑판처럼 반복되던 문제를 고쳤습니다. 화면 크기가 안정된 뒤 캡처하고, 캡처 중 크기가 바뀌면 잘못된 이미지 대신 `BROWSER_UNSTABLE` 오류를 돌려줍니다.
- Aside가 긴 이미지를 JPEG로 바꿔 보내는 경우 저장 파일과 `artifact_read`가 실제 형식(image/jpeg)을 그대로 유지합니다.

## 1.2.2 — 2026-10-07

- 연결 검증 시각과 실제 REPL 응답 성공·실패 시각을 구분하고, 오류 종류와 복구 안내를 제공합니다.
- 기본 상태 조회는 캐시를 읽습니다. 관리창의 **브라우저 연결 점검** 또는 `browser_status({probe:true})`만 탭 목록을 조회하며, 중복 점검은 합쳐집니다.
- 반환 데이터의 필수 필드와 타입을 검사합니다. 연결 실패 자원을 정리하고 다음 요청에서 재연결하며, 변경 작업을 자동 재시도하지 않습니다.
- 프로세스 시작 이후 브라우저 MCP 요청과 내부 REPL 호출 통계를 각각 제공합니다. 승인 대기와 진단 호출은 별도로 표시합니다.
- 실제 Aside에서 동시 탭 관측을 확인했습니다. 기존 템플릿과 권한·스냅샷·승인·중복 실행 방지 계약을 유지합니다.
- GitLab 배포 보안 검사에서 확인된 의존성 취약점을 해소하기 위해 MCP SDK를 1.31.0, 개발 의존성 source-map-js를 1.2.2로 갱신했습니다. 전체 테스트와 MCP·브라우저 검증을 다시 실행했습니다.

## 1.2.1 — 2026-10-04

보안 검토(iron-laws 점검과 코드 확인)에서 나온 개선 사항입니다.

- **업데이트 서명 확인:** 릴리스의 해시 목록(SHA256SUMS.txt)에 배포자 서명(SHA256SUMS.txt.sig, Ed25519)이 있어야 자동 업데이트합니다. 서명용 공개키는 프로그램에 들어 있고 개인키는 배포 PC에만 있으므로, GitLab 릴리스를 누군가 바꿔치기해도 설치되지 않습니다. 서명이 없거나 맞지 않으면 설치 파일을 받지도 않습니다.
- **작업 보호 강화:** 업데이트 전에 작업 중인지 확인하다가 실패하면 이제 "작업 중"으로 보고 30분 뒤 다시 시도합니다. 프로그램이 꺼져 있을 때만 작업이 없다고 판단합니다.
- **설정 파일 오류 표시:** 자동 업데이트 설정 파일이 손상되면 프로그램 창과 관리 페이지에 알려 줍니다. 체크박스를 다시 저장하면 새로 만듭니다.
- **관리 API 요청 제한:** 10초에 200건을 넘는 요청은 잠시 거부합니다.

## 1.2.0 — 2026-10-04

- 자동 업데이트를 추가했습니다. 프로그램 창·트레이 메뉴의 **새 버전 자동 업데이트**나 관리 페이지의 **자동 업데이트**에서 체크하면, 프로그램이 켜져 있는 동안 6시간마다 GitLab 최신 릴리스를 확인하고 새 버전을 받아 설치합니다. 처음에는 꺼져 있습니다.
- 설치 파일은 릴리스의 해시 목록(SHA256SUMS.txt)과 일치할 때만 실행합니다. ChatGPT 명령이 실행 중이거나 승인 대기 작업이 있으면 끝난 뒤 설치합니다. 업데이트 후 프로그램은 트레이에 숨겨진 상태로 다시 켜지고 연결을 이어 갑니다.
- 업데이트 확인은 프로그램에 포함된 Node 런타임으로 합니다. Windows 기본 보안 설정에서 GitLab 연결이 실패하는 PC에서도 동작합니다.

## 1.1.1 — 2026-10-04

- 브라우저 주소창에 `http://127.0.0.1:47901` 또는 `http://localhost:47901`을 입력하면 관리 페이지가 바로 열립니다. 즐겨찾기로 열어도 됩니다. 다른 사이트의 링크로는 열리지 않습니다.
- 프로그램이 다시 시작된 뒤 열려 있던 관리 페이지 탭이 오류를 보이지 않고 스스로 다시 연결합니다.

## 1.1.0 — 2026-10-04

- Windows 로그인 시 자동 실행을 설치 화면, 프로그램 창·트레이 메뉴, 로컬 관리 페이지에서 선택할 수 있습니다. 자동 실행은 창을 숨기고 트레이에서 연결을 준비합니다.
- 자동 실행 설정은 현재 Windows 사용자에게만 적용되며, 업데이트 시 유지하고 제거 시 정리합니다.
- 로컬 관리 페이지의 권한·연결·승인·작업 기록 설명과 상태 표시를 쉬운 한국어로 바꿨습니다.

## 1.0.0 — 2026-10-03

- First stable release. Same functionality as 0.1.0-beta.9: file full write with restore, host commands with stdin and long-running jobs, Aside browser control with batch steps, Secure MCP Tunnel connection, local approvals and admin page, Connect to Aside icon and guided installer.
- Version number and installer/document file names change to 1.0.0; no behavior changes from 0.1.0-beta.9.

## 0.1.0-beta.9 — 2026-10-03

- New Connect to Aside icon for the tray app, EXE, installer, Start menu shortcuts and the local admin page (favicon and header logo); `scripts/make-icon.ps1` regenerates all icon assets from one PNG.
- User-visible name is "Connect to Aside" everywhere (admin and OAuth pages, tray, installer, Start menu, console windows, CLI output, runtime_status). Install and data folders keep their paths.
- Guided first install: the installer walks through ChatGPT developer mode, tunnel creation, a restricted runtime key (Tunnels Read + Use) and key-safety rules with clickable links, takes the Tunnel ID and the key (masked, passed to the setup script only through the process environment, stored with DPAPI), runs tunnel-client download/verification, profile creation and doctor, registers a project folder, and ends with ChatGPT app connection steps. Updates keep an existing tunnel configuration by default.
- The installer stops only Connect to Aside processes before replacing files and asks first when they are running.
- Secure Tunnel setup validates the official Tunnel ID format, rejects admin keys, and reports failures as one readable line.

## 0.1.0-beta.8 — 2026-10-03

- File full write: `file_stat`, `file_read_bytes`, `file_write_bytes` (create / overwrite / append with sha256 preconditions), `file_mkdir`, `file_copy`, `file_move` (also across projects), `file_delete` (dry run, 14-day bridge trash, permanent delete only after local approval), `file_apply` (several changes with pre-checked hashes and rollback) and `file_restore` for every file operation.
- Commands: `stdin` and `longRunning` options, `command_input`, `command_list`, `process_list` with port owner and bridge-job marking; output masks common credential shapes; finished jobs are pruned.
- Browser: `browser_act_batch` (up to 25 steps, stops on navigation, reload or ambiguous target); snapshots also record the document identity so a same-URL reload invalidates old refs.
- `runtime_status` reports the server-side tool manifest, write tools and capabilities; client-side visibility is reported as unknown.
- Local admin: time-limited Full command access per project, Korean labels for new approval kinds.
- Paths with leading or trailing spaces are rejected instead of being trimmed.
- `Get-NetTCPConnection` "no match" no longer surfaces as a host query failure.

## 0.1.0-beta.7 — 2026-09-30

- Enforce file/sensitive permissions for browser uploads and recheck approval authority at execution.
- Persist uncertain browser effects and reconcile approvals after restart.
- Harden loopback aliases, IPv6 link-local handling and download redirect/size limits.
- Add persistent local MCP tool-access switch for stdio and OAuth; clarify OAuth token revocation.
- Replace misleading tray connected status with local readiness and unverified remote authentication.
- Reconcile portable tunnel command paths and package matching tray source/EXE.
- Add regression coverage and fresh source fingerprints to E2E evidence.

# CHANGELOG

## 0.1.0-beta.6 (2026-09-28)

- 시작 메뉴 PowerShell에서 보안 모듈 자동 로드가 실패하던 환경을 위해 내장 모듈 경로를 추가하고 보안 모듈을 명시적으로 로드합니다. Secure Tunnel 실행 경로에도 적용했습니다.
- 터널 정보 조회가 실패했는데도 설정 완료를 표시하던 문제를 수정했습니다.

## 0.1.0-beta.5 (2026-09-28)

- 시작 메뉴의 Secure Tunnel 설정에서 일부 PowerShell 환경이 `Get-FileHash`를 찾지 못해 중단되던 문제를 수정했습니다. .NET SHA-256으로 공식 릴리스의 체크섬을 검증합니다.

## 0.1.0-beta.4 (2026-09-28)

- 실제 Aside CLI에서 파일 업로드가 `setInputFiles`의 단일 객체 인자로 실패하던 문제를 수정했습니다. 파일 목록 인자로 전달합니다.
- 전용 시험 페이지와 E2E에 승인 후 업로드 내용 검증, 동일 출처 다운로드 바이트 비교, 교차 출처 차단 검증을 추가했습니다.
- E09 테스트 수·빌드 산출물 검증과 E24 파일·브라우저 반복/연속 운영 측정 스크립트를 추가했습니다.

## 0.1.0-beta.3 (2026-09-28)

- Secure MCP Tunnel(OpenAI 공식 tunnel-client) 경로를 클릭 설치로 지원: 최신 릴리스 다운로드와 SHA-256 검증, tunnel_id 입력, runtime API key 마스킹 입력과 DPAPI 암호화 보관, 프로필 생성, doctor 점검. 시작 메뉴에 "Secure Tunnel 설정"과 "시작 (Secure Tunnel)" 추가.
- stdio 모드에서도 실행 정보를 기록해 관리창을 열 수 있게 함.

## 0.1.0-beta.2 (2026-09-28)

- 고정 주소: Cloudflare Worker 중계(`relay/`)로 재시작해도 ChatGPT 앱 URL과 인증이 유지됩니다. 터널이 끊기면 자동으로 다시 열고 중계 대상을 갱신합니다.
- 데이터 폴더를 `%USERPROFILE%\.connect-to-aside`로 이동. 패키지 앱(Codex 등)에서 실행할 때 `%LOCALAPPDATA%`가 가상화되어 설정이 둘로 갈라지던 문제를 없앴습니다. 이전 폴더의 프로젝트·연결 정보는 자동으로 합칩니다.
- 빌드 임시 폴더를 TEMP로 옮겨 개발 폴더에 실행 가능한 사본이 남지 않게 했습니다.

## 0.1.0-beta.1 (2026-09-28)

- 첫 베타. 파일 목록·검색·읽기·생성·해시 조건부 패치, 명령 실행·대기·취소, 로컬 승인, 작업 영수증, Aside repl 기반 브라우저 관찰·조작·스크린샷·업로드·다운로드.
- OAuth(DCR+PKCE, 로컬 관리창 승인) HTTPS 연결과 cloudflared Quick Tunnel, Secure MCP Tunnel용 stdio 모드.
- 127.0.0.1 관리창, 사용자 단위 설치 파일, 포터블 ZIP.
