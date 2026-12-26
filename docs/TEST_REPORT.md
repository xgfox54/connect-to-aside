# 2026-12-26 1.3.4 터널 자동 재연결 검증

ChatGPT 호출이 `Connection timed out`에 이어 `Session terminated`로 실패하던 문제 수정. 시험 PC: Windows x64 데스크탑, Aside CLI 2.26.1224.1830, Aside 데몬 2.26.1226.109, Node v24.22.1.

| 검사 | 상태 | 결과와 근거 |
|---|---|---|
| 문제 재현 | pass | 설치본 1.3.3에서 stdio 브리지 프로세스만 종료하자 8초 안에 tunnel-client와 실행 스크립트가 함께 종료됨. 원격 `runtime_status`는 21초 뒤 `Connection timed out`. 앱은 다시 시작하지 않음 |
| 새 Aside와 브리지 | pass | 설치본 1.3.3 브리지를 stdio로 직접 실행해 `repl` 형식 `verified`, `browser_tabs` 성공 |
| 전체 시험·빌드 | pass | TypeScript 빌드, 24개 파일 405/405 통과. 새 시험은 브리지 로그 기록 형식, 긴 메시지 줄이기, 14일 지난 파일 삭제, 로그 폴더 오류 시 예외 없음 |
| Windows 앱 | pass | `packaging/tests/Test-Windows.ps1` 통과. 재시작 간격 5·15·30·60·300초, 연결 끄기·앱 종료·업데이트 중 재시작 안 함, 로그의 키·토큰·Bearer 값 가림 |
| stdio MCP | pass | `scripts/e2e-stdio.mjs` 13/13. 새 항목 S13: 표준 입력이 닫힌 브리지의 `start`, `shutdown:stdin_end`, `exit` 기록 |
| 실제 Aside 기능 | pass | `scripts/e2e-aside.mjs` 32/32 (Aside CLI 2.26.1224.1830) |
| 의존성 검사 | pass | 간접 의존성 hono 4.13.28 적용(GHSA-fchq-xxfc-3c5m, 낮음). `npm audit` 0건 |
| 01:18 브리지 종료의 직접 원인 | blocked | 당시 tunnel-client와 브리지 출력이 보관되지 않아 확인 불가. 1.3.4부터 `logs` 폴더에 기록 |
| GitHub 릴리스 | pass | `v1.3.4` 게시. 내려받은 6개 파일이 로컬 빌드와 해시 일치, `SHA256SUMS.txt` 서명이 앱 내장 공개 키로 검증됨 |
| GitLab 게시 | blocked | `gitlab.aigov.go.kr` git 주소가 저장소 응답 대신 점검 응답 반환 |
| 데스크탑 설치 | pass | 앱의 업데이트 경로(`update install`)로 1.3.3에서 1.3.4로 설치. 설정·인증 파일 7개 해시 유지. 원격 `runtime_status` 1.3.4, `browser_tabs` 성공 |
| 데스크탑 자동 재연결 | pass | 설치본에서 브리지 프로세스만 강제 종료. tunnel-client가 `stdio MCP command failed; requesting tunnel-client shutdown`을 기록하고 종료(코드 0). 앱이 5초 뒤 다시 시작해 17초 만에 `/readyz` 200, 원격 `runtime_status` 성공 |
| 랩탑 설치 | pass | 분리된 프로세스에서 `update install` 실행해 1.3.3에서 1.3.4로 설치(Aside CLI 2.26.1215.1717). 설치 파일 3,765개가 GitHub ZIP과 일치, 설정·인증 파일 4개 해시 유지. 원격 `runtime_status` 1.3.4, `browser_status` ready·`verified`, `browser_tabs` 성공 |
| 로그 비밀값 | pass | 두 PC의 터널 로그에서 가리지 않은 `sk-` 키, Bearer 값, 키·토큰 이름 뒤 값 0건 |
| 연결 끄기 뒤 재시작 안 함 | manual-pending | Windows 앱 시험으로만 확인. 실제 앱에서 버튼을 누르는 확인은 중단됨 |
| 랩탑 자동 재연결 | not-run | 사람이 조작할 수 없는 랩탑이라 브리지 강제 종료 시험 생략. 같은 설치 파일로 데스크탑에서 확인 |

# 2026-12-19 1.3.3 browser_layout 추가 검증

스크린샷 없이 화면 배치를 읽는 `browser_layout` 추가. 시험 PC: Windows x64 데스크탑, Aside CLI 2.26.1218.1125, Node v24.22.1.

| 검사 | 상태 | 결과와 근거 |
|---|---|---|
| 전체 시험·빌드 | pass | TypeScript 빌드, 23개 파일 401/401 통과. 새 시험은 observe 권한 읽기, 권한 꺼짐 시 미전송, `maxElements` 500 제한, 결과 형식 검증, 입력값 미참조 |
| 실제 Aside 기능 | pass | `scripts/e2e-aside.mjs` 32/32. 새 항목 E26a~E26f: 백그라운드 탭의 버튼 위치·표시·가림 없음, 입력값 미포함, 사용자 활성 탭 유지, 잘못된 선택자 `BROWSER_TARGET`, `tests/fixtures/site/layout.html`의 가림·낮은 명암비·잘린 글자·깨진 이미지·가로 넘침 검출, `inViewportOnly` 필터 |
| 실제 연속 캡처 | pass | `scripts/e2e-screenshot.mjs` 19/19 |
| 통합 작업 | pass | `scripts/e2e-workflow.mjs` 7/7 |
| stdio MCP | pass | `scripts/e2e-stdio.mjs` 12/12. 등록 도구 38개, 쓰기 도구의 읽기 전용 표시 없음 |
| 의존성 검사 | pass | `npm audit` 0건 |
| 시험 뒤 탭 상태 | pass | 사용자가 보던 탭이 활성 상태. 시험 탭 잔류 없음 |
| GitHub 릴리스 | pass | `v1.3.3` 게시. 내려받은 6개 파일이 로컬 빌드와 해시 일치, 서명 검증됨 |
| GitLab 게시 | blocked | `gitlab.aigov.go.kr` git 주소가 계속 점검 응답 반환 |
| 데스크탑 자동 업데이트 | pass | 1.3.2에서 1.3.3으로 설치. 설치 파일 3,763개가 ZIP과 일치, 설정·인증 파일 6개 해시 유지, 등록 도구 38개. 설치본 코드로 실제 Aside에서 `browser_layout` 실행해 시험 페이지의 문제 4건 검출 |
| 랩탑 자동 업데이트 | pass | 1.3.2에서 1.3.3으로 설치. 설치 파일 3,763개가 GitHub ZIP과 일치, 설정·인증 파일 4개 해시 유지, 등록 도구 38개. 설치본 코드로 실제 Aside에서 `https://example.com/`의 `browser_layout` 실행 성공 |
| 원격 도구 호출 | manual-pending | 이 Codex 세션의 커넥터 도구 목록은 업데이트 전 목록이라 `browser_layout`을 원격으로 호출하지 못함. 커넥터 새로고침 또는 새 대화 뒤 확인 필요 |

# 2026-12-19 1.3.2 Aside CLI 2.26 호환 수정 검증

Aside CLI 2.26.1213 이후 `repl` 입력 형식 차단과 스크린샷 실패 수정. 시험 PC: Windows x64 데스크탑, Aside CLI 2.26.1218.1125, Node v24.22.1.

| 검사 | 상태 | 결과와 근거 |
|---|---|---|
| 실제 CLI 입력 형식 | pass | 2.26.1213.1715·2.26.1215.1717·2.26.1218.1125는 검증 기준 해시와 일치(`verified`), 1.26.1126.1735는 `compatible` |
| 전체 시험·빌드 | pass | TypeScript 빌드, 23개 파일 397/397 통과. 새 시험은 2.26 형식 허용, `minLength` 2·소수·문자열 차단, 빈 요청 거부, `focusTab` 캡처·탭 복원·실패 처리 |
| 실제 Aside 기능 | pass | `scripts/e2e-aside.mjs` 26/26. 수정 전 1.3.1 코드는 E12c·E12d 실패(`Aside.controlTab` private 오류) |
| 실제 연속 캡처 | pass | `scripts/e2e-screenshot.mjs` 19/19, 0.5~1.8초. 화면·전체 페이지 JPEG, 보관 파일과 응답 이미지 일치 |
| 시험 뒤 탭 상태 | pass | 사용자가 보던 탭이 다시 활성 상태. 시험 탭 잔류 없음 |
| stdio MCP | pass | `scripts/e2e-stdio.mjs` 12/12 |
| 의존성 검사 | pass | `npm audit` 0건. 개발 의존성 vite 8.3.x의 GHSA-p4f5-76q4-ffq7을 8.4.4로 갱신해 해소 |
| 백그라운드 탭 캡처 | manual-pending | 탭을 보여 주지 않으면 화면 캡처 10회 중 약 5회 시간 초과(실측). 1.3.2는 `focusTab`으로 탭을 보여 준 뒤 캡처 |
| GitHub 릴리스 | pass | `v1.3.2` 게시. 내려받은 6개 파일이 로컬 빌드와 해시 일치, `SHA256SUMS.txt` 서명이 앱 내장 공개 키로 검증됨 |
| GitLab 게시 | blocked | `gitlab.aigov.go.kr` git 주소가 저장소 응답 대신 점검 응답 반환. 1.3.1·1.3.2 커밋과 태그 미게시 |
| 데스크탑 자동 업데이트 | pass | 1.3.1에서 1.3.2로 설치. 설치 파일 3,761개가 ZIP과 일치, 설정·인증 파일 6개 해시 유지. 원격 runtime_status 1.3.2, browser_status ready·`verified`, 탭 조회 성공 |
| 랩탑 자동 업데이트 | pass | 1.3.1에서 1.3.2로 설치(Aside CLI 2.26.1215.1717). 설치 파일 3,761개가 GitHub ZIP과 일치, 설정·인증 파일 4개 해시 유지. 원격 browser_status ready·`verified`, 탭 조회와 스크린샷 성공 |

# 2026-11-16 후속 수정 및 설치본 교체 검증

연결 종료 시 사용자 명령 보존, Core 단일 실행, 업데이트 예약을 적용한 버전 1.3.0 로컬 설치본. 상세 동작과 한계는 [후속 수정 보고서](LIFECYCLE_2026-11-16.md) 참조. GitLab 배포 보류.

| 검사 | 상태 | 결과와 근거 |
|---|---|---|
| 전체 시험·빌드 | pass | TypeScript 빌드, 23개 파일 380/380 통과. `.omo/evidence/lifecycle-20261116/final-tests.txt` |
| 보호 기능 회귀 시험 | pass | 잠금·접수 차단을 의도적으로 해제하면 관련 시험 3개 실패. 원본 해시로 복구 후 전체 통과 |
| Windows 프로세스 종료 | pass | 실제 명령 실행 후 연결 종료·설치 종료 두 경우 사용자 프로그램의 실행 유지. `lifecycle-20261116/lifecycle-stop-after.txt` |
| Windows 앱 검증 | pass | C# 컴파일, 트레이 상태, 출력 처리, 프로필 검사 통과. `lifecycle-20261116/windows-tests.txt` |
| 설치 파일 교체 | pass | 앱·브리지·의존성·스크립트·문서 3,750개 해시 일치. `lifecycle-installed-20261116/installation.json` |
| 설정·인증 보존 | pass | 설정·인증 관련 파일 7개 해시 유지. 인증 원문 출력과 평문 인증 백업 없이 확인 |
| 설치본 MCP | pass | 설치된 Node와 cli.js에서 11/11. 한글 입력, 명령 결과, 파일 복구 포함. `lifecycle-installed-20261116/stdio.txt` |
| 설치본 통합 작업 | pass | 설치된 Core에서 7/7. 한 번의 요청으로 파일·명령·실제 Aside 관찰·캡처 5단계 완료. `lifecycle-installed-20261116/workflow.txt` |
| 실제 앱 버튼 | pass | 연결 끄기 후 Core 0개·터널 0개·앱 1개, 화면의 연결 꺼짐 확인. 연결 켜기 후 로컬 터널 실행 중 표시 확인 |
| 실제 원격 연결 | pass | 재연결한 DESKTOP runtime_status 성공, browser_status probe 성공 및 ready. 실행 중 작업·승인 대기 0개, 업데이트 예약 해제 상태 |
| GitLab 설치·배포 | not-run | 원격 설치 파일 실행·게시 미실행. 업데이트 예약은 로컬 설치 대역 시험과 실패 주입으로 확인 |

코드 백업: `C:\Users\USER\AppData\Local\ConnectToAsideCodeBackups\lifecycle-574e90feda5e44d48ed39fd5d69a3f49`. 현재 설치 위치는 `C:\Users\USER\AppData\Local\Programs\connect to aside`. 사용자 프로젝트와 인증 설정 보존. 실제 UI 검증은 해당 앱 창에서 수행. 화면은 원격 인증 결과를 직접 표시하지 않으므로 원격 연결은 별도 도구 호출로 검증. 마지막 검증 뒤 연결 켜짐 상태 유지.

새 모듈 4개의 TypeScript 규칙 검사 통과. 변경 코드 자체 검토, 수정 보고서 문장 검사와 문맥 검토 수행. 후속 수정에서는 별도 검토 에이전트를 사용하지 않음.

# 2026-11-16 전체 점검 수정분의 첫 설치 적용 검증

버전 1.3.0에 전체 점검 수정분을 로컬 적용. GitLab 배포는 사용자 요청으로 보류. 설치 위치: `C:\Users\USER\AppData\Local\Programs\connect to aside`.

| 검사 | 상태 | 결과와 근거 |
|---|---|---|
| 설치 파일 교체 | pass | 실행 파일, 브리지, 운영 의존성, 설정 스크립트와 문서 3,745개 해시 일치. `.omo/evidence/installed-20261116/installation.json` |
| 설정·인증 보존 | pass | 기존 설정·인증 관련 파일 7개 해시 유지. 비밀값 출력이나 평문 인증 백업 없이 검사 |
| 운영 재연결 | pass | 새 설치 프로세스의 로컬 인증 성공, 터널 readyz HTTP 200, 연결된 DESKTOP 앱의 runtime_status 성공 |
| 실제 설치본 stdio MCP | pass | 설치 폴더의 Node와 cli.js로 11/11. 파일 생성·복구, 명령·입력, 연결 차단·재허용. `installed-20261116/stdio.txt` |
| 실제 설치본 Aside | pass | 설치된 Core 모듈을 직접 불러와 26/26. 관찰·입력·캡처·승인·업로드·다운로드·화면 참조 검사. `installed-20261116/browser.txt` |
| 설치본 통합 작업 | pass | 설치된 Core와 MCP 도구로 7/7. 파일·명령·브라우저 5단계를 한 번의 요청으로 완료. `installed-20261116/workflow.txt` |
| 관리 페이지 자동 갱신 | pass | 실제 Aside에서 DOM 교체 뒤 펼침 상태와 키보드 초점 유지. `installed-20261116/admin-ui-final.txt` |
| 현재 앱의 브라우저 연결 | pass | DESKTOP 앱 browser_status probe 성공, ready 상태 확인 |
| 보안 의존성 | pass | 설치된 Hono 4.13.18 확인 |
| GitLab·원격 Worker 배포 | not-run | 사용자 요청으로 배포 보류. 설치 폴더의 Worker 소스 교체와 원격 배포는 구분 |

시험 증거의 공통 위치는 `.omo/evidence/`. 파일 쓰기는 임시 앱 데이터와 전용 시험 폴더에서 수행. 기존 프로그램 파일 백업은 `C:\Users\USER\AppData\Local\ConnectToAsideCodeBackups\audit-fb27158843e84ecfbcbbb52016df7a8a`에 보관. 프로세스 경로와 시작 시각을 확인한 뒤 해당 프로세스만 종료했으며 하위 트리 전체 종료는 사용하지 않음.

관리 페이지 시험은 초기 두 실행에서 BROWSER_SCRIPT_ERROR가 발생했으며 세부 원인은 미확인. 진단 실행에서는 펼침·초점은 유지됐지만 고정 3.6초 안에 DOM 교체가 관찰되지 않음. 시험의 대기 조건을 최대 20초 내 실제 DOM 교체 확인으로 변경한 최종 실행에서 모두 통과. 제품 코드는 이 추가 확인 과정에서 변경하지 않음.

# 2026-11-16 전체 점검 수정 검증

기준 커밋 `64c62e2`, 버전 1.3.0 로컬 작업 트리. 시작 시 16개 파일 269개 시험 통과. 구조 설명 후 확인된 결함 수정. 상세 내용은 [전체 점검 보고서](AUDIT_2026-11-16.md) 참조.

| 검사 | 상태 | 결과와 근거 |
|---|---|---|
| TypeScript 빌드 | pass | npx tsc -p tsconfig.json 종료 0 |
| 전체 단위·통합 시험 | pass | 22개 파일 373/373, 44.21초. ../.omo/evidence/audit-full-tests.txt |
| 수정 전 재현 | pass | 파일 경계 21개, Core·설정 초기 14개, CLI 포함 설정 16개, 브라우저 초기 5개와 연결 교체 1개, 명령 문자 4개 등 각 담당 증거에 red/green 기록. 겹치는 시험은 합산하지 않음 |
| 실제 stdio MCP | pass | 11/11. 파일·명령·복구·입력·연결 차단과 재허용. ../.omo/evidence/audit-stdio-e2e.txt |
| 실제 Aside | pass | CLI 1.26.1115.1556에서 26/26. 관찰·입력·승인·캡처·파일 전송·오래된 화면 참조 차단. ../.omo/evidence/audit-aside-e2e.txt |
| 한 번의 통합 작업 요청 | pass | 7/7. 파일·명령·브라우저 5단계의 최종 결과와 부분 실패 시 후속 변경 차단. ../.omo/evidence/audit-workflow-e2e.txt |
| 실제 관리 페이지 자동 갱신 | pass | Aside에서 펼친 통합 작업과 summary 초점 유지. DOM 교체 발생까지 확인. ../.omo/evidence/workflow-ui-retention.json |
| Windows 컴파일·회귀 | pass | 멈춘 프로세스, 상속 스트림, 동시 대량 출력, 종료 코드, 기존 트레이·프로필 시험 통과. ../.omo/evidence/audit-windows-tests.txt |
| Secure Tunnel 설정 교체 | pass | Windows PowerShell 5.1에서 임시 데이터와 가짜 클라이언트로 7개 시나리오 통과. 진단·접근 실패, 기존·신규 설정 게시 실패 복구, 정상 DPAPI 읽기, 입력 방식별 검사. ../.omo/evidence/audit-setup-tests.txt |
| 진단·공개 E2E 스크립트 | pass | 격리 child/mock 검사 15항목. 실제 공개 OAuth 시험과 구분. ../.omo/evidence/task-2-script-check.txt |
| 의존성 | pass | Hono 4.13.13에서 4.13.18로 해당 잠금 항목만 변경. npm audit 및 npm audit --omit=dev 0건 |
| 독립 코드 검토 | pass | 연결 교체 중 종료 경합 추가 발견 후 수정·재검토 승인. LOW 테스트 타입 단언 의견 유지. ../.omo/evidence/connect-audit-code-review.md |
| Connect to Aside 설치·배포 | not-run | 로컬 소스 수정 범위. 버전 올리기·설치본 교체·GitLab push 미실행 |
| Worker 배포·자동 업데이트 실설치 | not-run | 전달 URL과 설치 조건은 격리 시험만 수행 |
| 여러 실제 프로필·ARM64·새 PC | not-run | 해당 환경의 실제 실행 증거 없음 |

실제 쓰기 시험은 임시 앱 데이터와 전용 시험 폴더에서 실행. Aside CLI 갱신은 스킬의 요구에 따라 수행했으며 Connect to Aside 설치본 갱신과 구분. 새 검사 결과는 과거 docs/evidence의 날짜별 기록을 덮어쓰지 않고 .omo/evidence에 보관. 설정 교체 시험을 처음 PowerShell 7에서 실행했을 때 시험용 EXE의 Add-Type 생성이 미지원이라 실패했으며, 배포 스크립트가 사용하는 Windows PowerShell 5.1로 다시 실행해 통과.

# 1.3.0 배포 전 최종 검증

| 검사 | 상태 | 근거 |
|---|---|---|
| 버전 일치 | pass | package.json, package-lock.json, src/core/version.ts 모두 1.3.0 |
| 빌드·회귀 | pass | TypeScript 빌드 및 16개 파일 269/269 통과 |
| stdio MCP | pass | 11/11 통과. 37개 도구와 통합 작업 도구 3개 등록 확인 |
| 의존성 | pass | @hono/node-server 2.1.6 적용 후 npm audit 0건 |
| 운영 설치본 | pass | 기능 코드 48개 해시 일치, 설정·인증 파일 5개 해시 유지. 설치본 stdio 통합 시험 7/7과 원격 브라우저 점검 통과 |
| Windows 화면 수정 | pass | 체크박스 배경 지우기 적용 후 실제 설치 화면에서 글자 잔상 해소 확인 |

아래 기록은 각 개발 단계의 당시 상태. 설치본 교체는 이후 사용자 요청에 따라 완료. 여러 실제 프로필 간 이동과 ARM64 실기기 검증은 미실행.

# 2026-11-08 디자인 적용 검증

웹 390·1440·1920px 두 테마, 320px 간격 확대, 키보드·저장·오류 상태 확인. Windows 실제 Control 렌더와 상태·설정 회귀 시험 통과. TypeScript 빌드 및 252/252 테스트 통과. 설치본 교체는 자동 승인 검토 차단으로 `blocked`.

[디자인 적용·검증 상세](UI_REDESIGN_2026-11-08.md).

# 2026-11-08 소스 업데이트 검증

| 검사 | 상태 | 근거 |
|---|---|---|
| TypeScript 및 회귀 테스트 | pass | 빌드 성공, 14개 파일 252/252. 수정 전 새 제약 검사·ARM 경로 사례 7건 실패 재현 |
| CLI 변경과 요청 처리 | pass | 연결 교체, 실행 중 요청 보존, 이전 스냅샷 차단, 만료된 대기 요청 차단, 프로필 변경 후 대기 요청 차단 |
| 실제 Aside 기능 | pass | CLI 1.26.1107.24에서 26/26. 관측·조작·승인·업로드·다운로드·탭 변경 확인 |
| 실제 캡처 | pass | 19회. 화면 변경 반영, 긴 페이지, 스크롤 위치, 이미지 파일과 반환 바이트 확인 |
| 관리 API·화면 | pass | 인증 없는 요청 차단, 로컬 목록 조회, 존재하지 않는 프로필 거절, 선택·키보드 저장·기본값 재연결 |
| 화면 폭과 테마 | pass | 375·1280px 및 밝음·어두움 4조합. 별도 Playwright 측정에서 가로 넘침 없음, 버튼 경계와 포커스 표시 확인 |
| 여러 실제 프로필 간 이동 | not-run | 실제 프로필 1개. 해당 프로필 지정과 기본값 복귀 검증, 서로 다른 계정·프로필 간 이동 미검증 |
| ARM64 실기기 | not-run | 경로 탐색 단위 테스트만 수행 |
| 배포·설치 교체 | not-run | 소스·시험·문서 업데이트 범위. 기존 1.2.6 설치본 유지 |

[상세 기록](ASIDE_UPDATE_2026-11-08.md), [실제 기능 결과](evidence/aside-update-2026-11-08/e2e-aside.json), [캡처 결과](evidence/aside-update-2026-11-08/screenshot-fixed.json), [관리창 결과](evidence/aside-update-2026-11-08/admin-qa.json).

---

# v1.2.6 배포 전 검증

| 검사 | 상태 | 근거 |
|---|---|---|
| 버전 일치 | pass | package.json, package-lock.json, src/core/version.ts 모두 1.2.6 |
| 빌드·회귀 테스트 | pass | TypeScript 빌드 및 단위·통합 테스트 236/236. 신규: repl 형식 판정 11건, CLI 경로 해석 6건, 어댑터의 선택 항목 허용·수동 승인·프로필 인자·재연결 |
| 수정 전 실패 재현 | pass | 1.2.5 코드로 실제 Aside 시험 실행 시 첫 단계에서 `Aside repl schema is not verified`로 중단 |
| 실제 Aside 브라우저 시험 | pass | Aside CLI 1.26.1023.1115, Aside Browser 1.0.1022.1에서 26/26. 일반 실행과 Redirection Guard 적용 실행 모두 통과. CLI 실행 경로 `current_link`, repl 형식 `verified`, 추가 선택 항목 `profile_id` |
| stdio MCP | pass | 기존 시험 11/11 |
| Windows 프로그램 | pass | 트레이 분류·화면 상태, 이동 설치·설정 유지 시험 통과 |
| 관리 페이지 | pass | 격리 데이터로 실행. 브라우저 연결 점검 후 CLI 버전·실행 경로·형식 판정·프로필 표시 확인. 375px 폭 가로 넘침 없음 |
| Redirection Guard 재현 | pass | 보호 정책을 켠 시험 실행기에서 `current\aside.exe` 확인 실패, 대상 버전 폴더 경로 확인 성공. 대상 경로의 `aside mcp`로 도구 목록과 repl 탭 조회 성공 |
| 재시작 방식 비교 | pass | 보호 정책이 적용된 프로세스에서 직접 실행 0x1, WMI 실행 0x1, 작업 스케줄러 실행 0x0. 작업 스케줄러 실행은 보통 우선순위, 인자 전달, 작업 삭제 후에도 실행 유지 확인 |
| 데스크탑 설치 | pass | 1.2.5에서 자동 업데이트와 같은 옵션(/VERYSILENT /UPDATEHIDDEN)으로 설치. 트레이 앱이 `--startup --relaunched`로 다시 시작되고 앱·터널·브리지 프로세스 보호 정책 0x0. 남은 작업·임시 파일 없음. 설정 파일 해시 유지 |
| 설치 후 실제 사용 | pass | ChatGPT에서 runtime_status 1.2.6, browser_status 명시적 점검 성공(탭 1개). 브리지 명령에서 Aside CLI 정션 경로 읽기 성공 |
| 다른 브라우저 프로필 실사용 | not-run | 이 PC의 Aside 프로필이 1개뿐임. `--profile` 인자 전달과 설정 변경 시 재연결은 단위 테스트로 확인 |
| 의존성 보안 검사 | pass | 첫 push가 GitLab 보안 검사(OSV-Scanner)에서 7건으로 거부됨. zod·body-parser·fast-uri·ip-address 갱신 후 `npm audit` 0건, OSV 데이터베이스 직접 조회 186개 패키지 0건(갱신 전 잠금 파일은 같은 방식으로 7건 확인) |
| 의존성 갱신 후 재시험 | pass | 빌드·단위·통합 236/236, 실제 Aside 시험 일반 실행 26/26·Redirection Guard 적용 실행 26/26, stdio MCP 11/11 |

---

# v1.2.4 배포 전 검증

| 검사 | 상태 | 근거 |
|---|---|---|
| 버전 일치 | pass | package.json, package-lock.json, src/core/version.ts 모두 1.2.4 |
| 빌드·회귀 테스트 | pass | TypeScript 빌드 및 단위·통합 테스트 217/217 |
| stdio MCP | pass | 실제 stdio 연결의 기존 시험 11/11 |
| Windows 프로그램 | pass | 트레이 분류·화면 상태, 이동 설치·설정 유지 시험 통과 |
| 브라우저·OpenCodex | pass | 아래 실제 브라우저 시험 26/26 및 데스크탑 MCP의 OpenCodex 조회 결과 확인 |

---

# Aside Browser 실행 상태 오류 수정 검증

| 검사 | 상태 | 근거 |
|---|---|---|
| 실제 원인 확인 | pass | Aside MCP 원본 오류: Aside isn't running on this machine. 연결용 CLI만 실행 중이고 브라우저 본체는 실행되지 않은 상태 확인 |
| 운영 연결 복구 | pass | 설치된 Aside Browser 실행 후 기존 CLI로 browser_status 명시적 점검 성공 |
| OpenCodex MCP 조회 | pass | 데스크탑 설치본 수정 후 browser_observe로 http://127.0.0.1:10100/ 조회 성공. opencodex · proxy dashboard 제목과 대시보드·온라인 상태·프로바이더 내용 확인 |
| 오류 분류 수정 | pass | 브라우저 미실행 오류를 BROWSER_NOT_RUNNING으로 분류하고 Aside Browser 실행 안내 제공. 원본 응답과 민감 내용은 반환하지 않음 |
| 재연결 회귀 테스트 | pass | 수정 전 신규 2개 사례 실패 확인. 수정 후 브라우저 복구 시 재연결 및 정상 페이지 제목의 오분류 방지 포함 217/217 통과 |
| 실제 Aside 브라우저 시험 | pass | fixture 서버에서 기존 시험 26/26 통과. 페이지 읽기·조작·스크린샷·업로드·다운로드·승인·오래된 요소 참조 차단 확인 |
| 데스크탑 반영 | pass | 기존 배포 ZIP과 diagnostics.js 비교 및 원본 백업 후 교체. 재시작 후 설치 파일 해시 일치, 설정 관련 6개 파일 해시 유지 확인 |
| CLI 업데이트 시도 | blocked | 공식 업데이트 설치 도구의 Windows 판별 오류로 미적용. 기존 CLI 1.26.1003.2338에서 위 조회와 시험 통과 |

MCP로 페이지를 읽는 동안 Aside Browser 본체가 실행 중이어야 함. Connect to Aside와 연결용 CLI만 켜진 상태에서는 브라우저 조회 불가함.

---

# 로컬 접근 허용 주소 목록 검증

| 검사 | 상태 | 근거 |
|---|---|---|
| TypeScript 빌드 | pass | 주소 목록 검증 함수와 관리 API 컴파일 완료 |
| 단위·통합 테스트 | pass | 214/214. 신규 19개: 주소 저장·삭제·중복·재로딩, 잘못된 입력의 전체 저장 취소, 인증, 자체 관리·MCP 포트 차단, 기존 포트 API 호환 |
| 실제 관리 화면 | pass | 주소 추가·저장·삭제, 저장 전 입력 유지, 오류 뒤 입력 유지, 중복 추가 방지 확인 |
| 화면 크기·테마 | pass | 설치본 375/768/1280px, 밝은 화면·어두운 화면에서 문서 가로 넘침 없음. 주소 입력란과 버튼 표시 확인 |
| 데스크탑 반영 | pass | 기존 1.2.3 배포 ZIP과 교체 대상 파일 비교 후 원본 백업. 관리 화면·서버·주소 검증 파일 반영 및 재시작. 운영 관리 API에서 10100 저장과 새로고침 후 유지 확인 |
| OpenCodex 웹 응답 | pass | http://127.0.0.1:10100/ HTTP 200, OpenCodex 대시보드 HTML 응답 확인 |
| 실제 Aside 회귀·OpenCodex 읽기 | fail | 변경 전 운영 점검과 별도 시험 프로필의 Aside 실행에서 BROWSER_SCRIPT_ERROR 발생. 주소 허용 후 MCP 읽기에서도 동일 오류. 주소 설정 완료와 실제 Aside 조회 성공을 구분함 |

새 주소 입력은 기존 포트별 권한으로 저장함. 같은 번호를 쓰는 localhost·127.0.0.1 등 로컬 주소에 적용되며, 경로 단위 권한을 제공하지 않음. 기존 목록의 47901은 자체 관리 포트여서 원래부터 접근 차단 대상임. 운영 목록에서 해당 항목을 제거하고 OpenCodex 10100을 저장함.

---

# 1.2.3 스크린샷 타임아웃 수정 검증 — 2026-10-08

| 검사 | 상태 | 근거 |
|---|---|---|
| 원인 토글 | pass | 같은 소유 탭: 창에 띄움 12/12, 백그라운드 2장 후 타임아웃, 다시 띄움 12/12 |
| TypeScript / build | pass | package/lock/src 버전 1.2.3 일치 |
| 단위·통합 테스트 | pass | 195/195, 11파일. 새 스크린샷·이미지 형식 테스트 7개는 수정 전 코드에서 실패 |
| 실제 브리지 MCP 스크린샷 | pass | 19/19 캡처, 최대 4.9초. 전체 페이지 TOP·BOTTOM 정상, 이미지·형식 일치, 스크롤 위치 유지. docs/evidence/screenshot-fixed.json |
| 기존 실제 Aside E2E | pass | 26/26. 1.2.2에서 실패하던 E12c 스크린샷, E12d artifact_read 포함 |

원인과 수정 내용은 [스크린샷 타임아웃 분석](SCREENSHOT_TIMEOUT_2026-10-08.md)에 있습니다.

---

# 1.2.2 진단 개선 검증 — 2026-10-07

| 검사 | 상태 | 근거 |
|---|---|---|
| TypeScript / build | pass | 기존 의존성, package/lock/src 버전 일치. outputs/verification.json의 소스·dist 파일별 해시 |
| 단위·통합 테스트 | pass | 187/187, 11파일. .omo/evidence/full-tests.txt |
| 기존 stdio MCP | pass | 11/11, 실제 임시 파일·명령·연결 차단/복구 |
| 설치본 대비 계약 | pass | 34개, 기존 인자/annotations/outputSchema 유지. browser_status에 선택 probe만 추가 |
| 실제 Aside 진단/동시성 | pass | 7/7. docs/evidence/browser-diagnostics-improved.json |
| 기존 실제 Aside E2E | partial | 24 pass / 2 fail. 스크린샷과 그 이미지 읽기 실패. 1.2.1 설치 코드도 같은 PC·시험 사이트에서 CDP 캡처 타임아웃 재현 |
| 관리자 UI | pass | 실제 점검 성공·CLI 부재 실패, 두 테마×375/768/1280, 점검 중·키보드 포커스 20 PNG. 독립 두 검토 최종 PASS |
| Windows 트레이/프로필 | pass | 기존 Test-Windows.ps1, 임시 컴파일·시험만 수행 |
| 최초 단계 운영 설치/재시작/서명/게시 | 미실행 | 최초 검증은 작업지시서의 별도 승인 조건에 따라 운영 1.2.1을 유지. 이후 사용자가 설치본 교체와 GitLab 배포를 승인 |
| 승인 후 운영 설치/재시작 | pass | 1.2.2 설치 완료와 운영 관리자 API 응답 확인. config/admin-token/auto-update/tunnel-api-key/tunnel-profile/approvals 6개 파일 바이트 유지 |
| GitLab 보안 검사 대응 | pass (로컬) | SDK 1.31.0, source-map-js 1.2.2. npm audit 및 --omit=dev 취약점 0. 전체 187/187 재검증(43.73초), stdio 11/11 |
| 실제 ChatGPT 커넥터 | pass | 운영 runtime_status version 1.2.2 / 도구 34개. 정상 재시작 후 browser_status({probe:true}) 탭 목록 조회 성공 |

T01–T14 대응, 응답 예시, 수정 위치와 한계는 [개선 결과 보고서](DIAGNOSTICS_IMPROVEMENT_2026-10-07.md)에 있습니다.

---

# 1.2.1 보안 개선 검증 — 2026-10-04

| 검사 | 상태 | 근거 |
|---|---|---|
| 단위·통합 테스트 | pass | `npm test`: 153/153. 서명 없는 릴리스는 아무것도 받지 않음, 다른 키로 서명한 목록 거부(설치 파일 다운로드 없음), 서명 후 내용이 바뀐 목록 거부, 브리지 미실행(연결 거부)만 "작업 없음", 오류 응답은 "작업 중", 실행 중 명령·승인 대기는 "작업 중", 손상된 설정 파일 보고와 복구, 관리 API 10초 200건 초과 시 429 |
| 기존 MCP 도구 동작 | pass | `node scripts/e2e-stdio.mjs`: 11/11 |
| Windows 프로그램 컴파일·트레이 시험 | pass | `packaging/tests/Test-Windows.ps1` |
| iron-laws 재점검 | pass | 1.2.0: 치명 1·높음 16 → 1.2.1: 치명 0·높음 5. 남은 높음 5건은 배포본에 들어가지 않는 개발용 시험 스크립트(`scripts/e2e-public.mjs`, `scripts/fixture-server.mjs`). 코드로 오탐을 확인한 30건은 사유를 적어 억제 |
| 서명 키 보관 | 설계 근거 | 개인키는 `%USERPROFILE%\.connect-to-aside-release`에 Windows DPAPI(현재 사용자)로 암호화, 폴더 권한은 현재 사용자만. 저장소·릴리스 파일에 포함되지 않음 |
| 설치본 교체·트레이 서명 업데이트 | 패키지 후 확인 | 배포 폴더의 DELIVERY.md 참조 |

---

# 1.2.0 자동 업데이트 검증 — 2026-10-04

| 검사 | 상태 | 근거 |
|---|---|---|
| TypeScript 검사, 단위·통합 테스트 | pass | `npm test`: 144/144. 새 버전 설치, 최신 버전일 때 아무것도 받지 않음, 해시 불일치 시 저장·실행 안 함, 릴리스 폴더 밖 링크 거부, 인코딩된 경로로 폴더 밖을 가리키는 링크 거부, GitLab의 인코딩된 태그 폴더 링크 허용, 작업 중 대기, 확인만 할 때 다운로드 없음, 설정 유지, 관리 API 무인증 거부 |
| 기존 MCP 도구 동작 | pass | `node scripts/e2e-stdio.mjs`: 11/11 |
| Windows 프로그램 컴파일·트레이 시험 | pass | `packaging/tests/Test-Windows.ps1`: 상태 분류, 연결 제어, 프로필 시험 통과. 시험 스크립트가 새 C# 파일과 참조를 함께 컴파일하도록 수정 |
| 실제 GitLab 연결 | pass | 설치 버전을 1.1.0으로 가정해 확인하면 1.1.1을 찾고, 실제 설치 파일을 내려받아 릴리스 SHA256SUMS.txt와 일치(bb7a3cea…) 확인. 1.2.0 기준으로는 최신으로 판단 |
| Windows PowerShell 대신 Node 사용 | 설계 근거 | 이 GitLab은 TLS 1.3이 필요해, TLS 1.2를 지정한 PowerShell 요청은 "보안 채널을 만들 수 없습니다"로 실패. 번들 Node 런타임은 성공 |
| 트레이가 직접 업데이트 설치 | 패키지 후 확인 | 배포 폴더의 DELIVERY.md 참조 |

---

# 1.1.1 관리 페이지 주소 직접 입력 검증 — 2026-10-04

| 검사 | 상태 | 근거 |
|---|---|---|
| TypeScript 검사, 단위·통합 테스트 | pass | `npm run typecheck`, `npm test`: 135/135. 주소 직접 입력 시 세션 발급과 API 사용, 다른 사이트 링크 거부(403·쿠키 없음), 로컬이 아닌 Host 거부(421) 포함 |
| 기존 MCP 도구 동작 | pass | `node scripts/e2e-stdio.mjs`: 11/11 |
| 실제 Chrome에서 주소 입력 | pass | 127.0.0.1 주소 입력, 새로고침, localhost 주소 입력으로 관리 페이지 열림 |
| 프로그램 재시작 뒤 열린 탭 | pass | 같은 포트로 관리 서버를 다시 시작하면 열린 탭이 스스로 다시 열리고 API 응답 200 |
| 다른 사이트 링크로 접근 | pass | 다른 주소의 페이지에서 링크를 누르면 안내 문구만 보이고 관리 페이지와 세션이 발급되지 않음 |
| 열린 탭이 있을 때 종료 | pass | 관리 서버 종료가 브라우저의 유휴 연결을 기다리며 멈추던 문제 수정. 위 재시작 시험이 이 경로를 사용 |
| 설치본 교체 | 패키지 후 확인 | 배포 폴더의 DELIVERY.md 참조 |

---

# 1.1.0 자동 실행·쉬운 안내 문구 검증 — 2026-10-04

| 검사 | 상태 | 근거 |
|---|---|---|
| TypeScript 검사, 단위·통합 테스트 | pass | `npm run typecheck`, `npm test`: 132/132. 자동 실행 API 무인증 요청 401, 문자열 enabled 입력 400 포함 |
| 기존 MCP 도구 동작 | pass | `node scripts/e2e-stdio.mjs`: 11/11, 34개 도구 유지 |
| Windows 자동 실행 등록·해제 | pass | `powershell -File scripts/test-startup.ps1`: 9개 확인. 공백·한글 경로 인용, --startup 인자, 작업 관리자에서 끈 상태, 다시 켜기, 해제 시 값 삭제, 설치 파일 누락 시 거부. 시험 후 기존 Windows 설정 복원 |
| 프로그램 상태 표시 | pass | Windows C# TrayStatusTests: 실행·준비·오류 및 연결 제어 회귀 검사 |
| 자동 실행 시 창 숨기기 | pass | 설치된 EXE를 --startup으로 실행하고 실제 창 핸들의 IsWindowVisible=false 확인. 트레이·터널 프로세스 실행 유지 |
| 설치된 MCP 연결 | pass | 실제 Desktop 연결의 runtime_status 응답 version=1.1.0, 도구 34개, 승인 대기·실행 작업 0개 |
| 관리 페이지 자동 실행 설정 | pass | 설치된 관리 서버 코드의 독립 시험 데이터에서 체크·저장, Windows 값 확인, 새로고침 후 유지, 체크 해제·저장 확인 |
| 최종 설치 파일·화면·데이터 보존 | 패키지 후 확인 | 최종 아카이브 생성 이후 단계. 배포 폴더의 DELIVERY.md와 work/startup-qa의 화면·실행 기록 참조 |
| 실제 PC 재부팅 후 자동 실행 | manual-pending | 현재 작업 중인 PC를 재부팅하지 않음. Windows 등록 값과 동일한 EXE 인자로 실행하는 경로는 위에서 확인 |

화면 작업은 기존 DESIGN.md의 카드·버튼·폼을 사용합니다. 자동 실행은 현재 Windows 사용자 설정을 읽으며, 원격 MCP 도구에서는 바꿀 수 없습니다. 파일·명령·브라우저 권한 구조를 유지하고 용어·설명만 쉬운 한국어로 바꿨습니다. 자동 실행용 스크립트는 Windows 등록만 담당하고, TypeScript 모듈은 로컬 설정 API의 입력·실행 경계만 담당합니다.

아래는 이전 버전의 검증 기록입니다. 요금제에 관한 과거 문구는 현재 지원 범위의 단정으로 사용하지 않습니다. 사용자는 Pro 계정에서도 실제 MCP 파일 쓰기가 된다고 확인했으며, 실제 기능은 앱에 노출된 도구와 로컬 권한을 따로 확인해야 합니다.

---

# 1.0.0 릴리스 검증 — 2026-10-03

1.0.0은 0.1.0-beta.9와 기능이 같고 버전 번호와 설치 파일·문서의 파일 이름만 바뀌었습니다. 기능 검증 근거는 아래 beta.9·beta.8 절입니다.

| 검사 | 상태 | 근거 |
|---|---|---|
| 버전 일관성 (package.json, lockfile, src/core/version.ts) | PASS | scripts/release-info.mjs → 1.0.0 |
| TypeScript build, 단위·통합 테스트 | PASS | 130/130 |
| stdio MCP E2E | PASS | 11/11 |
| 패키지 체크섬·설치본 교체·GitLab 첨부 재다운로드 | 릴리스 노트 참조 | 패키징 이후 단계라 이 문서가 포함된 소스 아카이브에는 기록하지 않음 |

---


# beta.9 설치 경험·표기 개선 검증 — 2026-10-03

변경: Connect to Aside 아이콘(EXE·트레이·창·설치 프로그램·시작 메뉴·관리 페이지), 화면 표기 "Connect to Aside", 설치 마법사에서 ChatGPT 개발자 모드·터널·실행용 키·보안 수칙 안내와 Tunnel ID·키 입력, 설치 직후 Secure Tunnel 자동 설정, 작업 폴더 등록. 브리지 동작 코드는 이름 문자열 외에 바뀌지 않았습니다.

| 검사 | 상태 | 근거 |
|---|---|---|
| TypeScript build, 단위·통합 테스트 | PASS | 130/130 |
| stdio MCP E2E | PASS | 11/11 |
| Windows EXE·포터블 하네스 (아이콘 포함 컴파일) | PASS | packaging/tests/Test-Windows.ps1 |
| 설치 마법사 화면 (새 설정 경로) | PASS | 연결 준비 → 1단계 개발자 모드 → 2단계 터널(빈 ID 오류 창, 대문자 ID 소문자 변환) → 3단계 키 발급 → 4단계 키 입력(확인란 미선택 시 차단) → 5단계 작업 폴더 → 설치 준비에서 취소. 취소 후 기존 설치·키 파일·실행 중 앱 변화 없음. `docs/evidence/installer-beta9/n*.png` |
| 실제 업그레이드 (기존 설정 유지 경로) | PASS | 실행 중 앱 종료 확인 → 설치 → 마지막 단계 화면 → 마침 후 앱·tunnel-client 자동 시작, 기존 tunnel ID·프로젝트·권한 유지, 브리지 0.1.0-beta.9, 도구 34개, readyz=ready. 설치 로그에 Run entry 기록 |
| 시작 메뉴·제거 목록 | PASS | 폴더 "Connect to Aside", 바로가기 5개 새 이름, 이전 소문자 바로가기 제거, 제거 목록 "Connect to Aside 0.1.0-beta.9"와 아이콘 |
| 아이콘 | PASS | 설치된 EXE 연결 아이콘, 내장 리소스에서 트레이 16px·창 48px 정상 렌더링(`docs/evidence/installer-beta9/exe-icons.png`). 처음 빌드는 모든 크기를 PNG로 저장해 .NET에서 깨졌고, 256px 미만을 32비트 DIB로 바꿔 해결 |
| 관리 페이지 | PASS | 제목 "Connect to Aside 관리", 상단 로고 로드(192px), favicon `/icon.png` 200 image/png. `docs/evidence/admin-beta9-icon.png` |
| Secure Tunnel 설정 스크립트 (격리 데이터 폴더, 가짜 키) | PASS | 잘못된 ID·관리자 키 거부(키 파일 미생성), 정상 형식에서 tunnel-client 다운로드·SHA-256 일치·DPAPI 저장(현재 계정에서 복호화)·프로필 생성, doctor 실패 시 exit 1과 한 줄 사유. 출력에 키 문자열 없음 |
| 실제 키로 새 터널 설정 | MANUAL_PENDING | 사용자 계정의 새 tunnel ID·키가 필요해 실행하지 않음 |
| 처음 설치하는 PC (설치 폴더 선택 화면 포함) | MANUAL_PENDING | 이 PC는 업그레이드 경로만 확인 |
| 링크 클릭으로 브라우저 열기 | NOT_RUN | 링크 대상 URL과 표시 문구만 확인 |

---


# beta.8 개선 검증 — 2026-10-03

환경: Windows 11 x64, Node 24.18.0(개발)·번들 node.exe(포터블), Aside CLI 1.26.916.1741 / Aside 데몬 1.26.1002.1950. 소스 지문(BUILD.json `sourceSha256`): `6336763bbffc7dc747632059613fcb9c20e01d6e1fb79b5d8ac8f7936ceebd5e`. 기준선은 beta.7 소스 아카이브(SHA-256 `06be4b6a…`)이며 같은 PC에서 기준선 시험 100/100을 먼저 재현했습니다.

| 검사 | 상태 | 근거 |
|---|---|---|
| TypeScript build | PASS | tsc exit 0 |
| 단위·통합 테스트 | PASS | 8 파일, 130 테스트(기준선 100 + 신규 30), 실패 0 |
| stdio MCP E2E (개발 빌드) | PASS | 11/11. 도구 34개, runtime_status 도구 진단, 쓰기 도구 readOnlyHint 위장 없음, file_apply→file_restore, command_input |
| stdio MCP E2E (포터블 ZIP, 번들 node.exe) | PASS | 11/11, `docs/evidence/tools-manifest-beta8-portable.json`(34개, 읽기 17·쓰기 17) |
| 실제 Aside 브라우저 E2E | PASS 24 / FAIL 2 | 신규 E23a·E23b(같은 URL 새로고침 후 이전 스냅샷 차단, 클릭 미실행), E24a·b·c(batch 한 번 호출, 이동 시 중단, 대상 중복 시 중단), E25(external_submit batch 승인 대기·거부 시 미실행) 통과. 업로드·다운로드·URL 차단 등 기존 항목 통과. `docs/evidence/e2e-aside.json` |
| 실제 Aside 스크린샷 (E12c, E12d) | FAIL (환경) | CDP 화면 캡처 시간 초과. 변경 전 beta.7 소스로 같은 PC에서 실행해도 같은 실패라 이번 변경의 회귀가 아님. Aside 데몬 버전 또는 창·화면 상태 요인으로 추정 |
| 명령·빌드 E2E | PASS | 5/5 (실제 npm test·build, 0개 테스트 통과 오판 방지) |
| Windows EXE·포터블 경로 하네스 | PASS | packaging/tests/Test-Windows.ps1 |
| 관리창 | PASS | 격리 fixture에서 "1시간 Full" → 명령 즉시+남은 시간 표시, "Full 해제" → 승인 후 실행, 영구 삭제 승인 라벨. 375px 문서 가로 넘침 없음(표만 내부 스크롤). `docs/evidence/admin-beta8-*.png`. 다크 모드와 768px은 이번에 다시 보지 않음 |
| 패키지 | PASS | SHA256SUMS 4/4 일치, EXE ProductVersion 0.1.0-beta.8, ZIP·소스 아카이브에 키·토큰·DPAPI·관리 토큰 파일 없음. 미서명 |
| 설치본 도구 목록 대조 (beta.7) | PASS | 설치본 dist = 소스 빌드, 실제 tools/list 21개 `docs/evidence/installed-beta7-tools-manifest.json` |
| 공개 HTTPS(Quick Tunnel/Worker) E2E | NOT_RUN | 이번 변경은 전송 계층을 바꾸지 않음 |
| 1시간 연속 안정성 (e2e-stability) | NOT_RUN | 시간 제약 |
| 설치본 교체 (beta.7 → beta.8) | BLOCKED | 운영 중인 Secure Tunnel 연결을 끊게 되므로 사용자 확인 후 진행 |
| 실제 웹 ChatGPT에서 파일 쓰기·명령·브라우저 연결 흐름 | MANUAL_PENDING | 설치 교체, 도구 목록 새로고침, 새 대화가 필요 |
| 새 PC 설치 | MANUAL_PENDING | |

## 지시서 시험 항목 대응

| 항목 | 상태 | 시험 |
|---|---|---|
| 바이너리 바이트 보존·청크 읽기 | PASS | full-write: 0x00·0xFF 포함 300KB 왕복, 청크별 전체 sha256 |
| 해시 불일치 시 쓰기 차단 | PASS | full-write: overwrite·file_apply 사전 검사 |
| 복사·이동(프로젝트 간)·대소문자 이름 변경 | PASS | full-write |
| 삭제 dry-run·보관소·복원·재복원 차단 | PASS | full-write |
| ROLLBACK_CONFLICT (이후 사용자 수정 보존) | PASS | full-write |
| 영구 삭제 승인, 승인 후 대상 변경 시 차단 | PASS | full-write (APPROVAL_SCOPE_MISMATCH, 파일 유지) |
| 여러 파일 변경 실패 시 되돌리기 | PASS | full-write file_apply |
| Windows 경로(C:상대, UNC, 장치, ADS, 예약 이름, 끝 공백·마침표, junction) | PASS | full-write, files |
| 민감 파일 복사·삭제 차단 | PASS | full-write |
| T15/T16 argv·한글·따옴표·괄호 | PASS | commands-host |
| T17 장시간 작업·증분 로그 | PASS | commands-host(longRunning 서버), 기존 commands |
| T18 stdin·EOF | PASS | commands-host, stdio S11. interrupt·PTY는 미지원(문서화) |
| T19 취소·자식 프로세스 | PASS | 기존 commands, commands-host(서버 종료 후 포트 비어 있음) |
| T20 로컬 서버 시작·포트 소유자 | PASS | commands-host(process_list가 bridgeJobId 반환) |
| T23 stale ref·새로고침 | PASS | Aside E23a/b |
| T24 batch 중 화면 전환 | PASS | Aside E24b |
| T25 batch 승인 전 외부 효과 없음 | PASS | Aside E25 |
| T29 시간제 Full 만료 | PASS | commands-host, 관리창 확인 |
| T33/T34 같은 clientRequestId 재사용·충돌 | PASS | 기존 files 시험 |
| T41 호스트 Full 표시 | PASS | runtime_status.capabilities.commandSandbox=false, 문서 |
| T42 관리자 승격 | NOT_RUN | 브리지는 승격 기능 없음, UAC 수동 경로만 문서화 |
| T46 소스·ZIP·문서 지문 | PASS | BUILD.json, SHA256SUMS |
| T47 실제 개발 통합 E2E (웹 ChatGPT) | MANUAL_PENDING | |

---


# beta.7 개선 검증 — 2026-09-30

현재 소스 지문: `1eda03ee38b44f337011d79b8cb24e3570397903c27733ba4f004e34223511ac`. 미커밋 작업 스냅샷을 포함합니다. 아래 과거 기록은 별도 이력입니다.

| 검사 | 상태 | 근거 |
|---|---|---|
| TypeScript typecheck/build | pass | tsc exit 0 |
| 단위·통합 테스트 | pass | 6 파일, 100 테스트, 실패 0 |
| 실제 Aside fixture | pass | 20/20; 관찰·입력·클릭·승인 업로드·정확한 다운로드·거부 후 실제 클릭 횟수 유지 |
| 실제 Aside 다운로드 제한 | pass | 리다이렉트 대상 요청 0; 초과 Content-Length/끝나지 않는 초과 스트림 차단 |
| stdio MCP | pass | 7/7; 파일·명령, 기존 세션 차단 및 재허용 |
| Windows EXE | pass | Windows PowerShell 5.1에서 실제 C# 컴파일 및 격리된 WinForms 상태/버튼 검사 |
| 포터블 경로 | pass | 이동한 설치 경로 갱신, 다른 설정 보존, 반복 실행, 잘못된 프로필 거부 |
| 관리자 UI | pass | Playwright 375/768/1280px, light/dark; 연결 off/on 및 reload 유지; 독립 검토 2개 pass |
| 웹 ChatGPT 실제 계정 세션 | manual-pending | 사용자 계정 연결을 이 작업에서 재시작하지 않음 |
| 새 PC 전체 설치/제거 | manual-pending | 현재 PC의 격리 빌드 시험 범위 |

자동 테스트는 승인·업로드 중 비동기 작업 사이에 권한을 낮추는 경우도 포함합니다. 실행 결과가 불확실하면 effect=unknown을 기록합니다. 브라우저 fetch는 Aside 호스트의 REPL 취소를 사용합니다(호스트 제한 약 120초, 어댑터 응답 대기 130초); REPL에 없는 AbortSignal 전역을 사용하지 않습니다.

자세한 기계 판독 결과: docs/evidence/beta7-validation.json 및 e2e-aside.json. 화면 캡처의 이름은 설정한 viewport 너비이며 PNG 내용 너비는 클래식 스크롤바 15px를 제외합니다.

일부 임시 시험 폴더 삭제는 자동 승인 검토가 ‘blocked by policy’로 거부해 남겨뒀습니다. 소스/설치 파일의 임시 디버그 코드는 제거했습니다.

---

## 이전 검증 기록

# TEST REPORT — 0.1.0-beta.6

환경: Windows 11 x64, Node 24.18.0, Aside Browser 1.0.922.1 / CLI 1.26.916.1741. ChatGPT 계정은 Pro(사용자 제공 정보)입니다. 초기 앱 생성은 로컬 터널 미설정 상태에서 실패했으나, 설정 완료 후 Secure MCP Tunnel 커넥터 등록과 ChatGPT 대화의 `runtime_status` 호출이 성공했습니다.

## Secure Tunnel 설정 호환성

시작 메뉴에서 실행한 설정 스크립트가 `Get-FileHash`를 찾지 못해 다운로드 검증에서 중단됐습니다. .NET SHA-256으로 교체하고 같은 Windows PowerShell 5.1에서 `-DownloadOnly`를 실행해 공식 릴리스 체크섬 일치를 확인했습니다. 이후 사용자가 실제 tunnel_id·runtime API key 설정을 완료하고 ChatGPT 커넥터 등록 성공을 알렸습니다. 키 값은 확인하거나 기록하지 않았습니다.

다음 시도에서는 PowerShell Security 모듈이 자동 로드되지 않아 DPAPI 키 저장이 중단됐습니다. 베타.6은 내장 모듈 경로와 명시적 import를 추가했습니다. 모듈 경로를 의도적으로 잘못 지정한 Windows PowerShell 5.1에서 다운로드 검증과 가짜 키 DPAPI 암호화·복호화가 통과했습니다. 격리된 사용자 폴더·가짜 키로 4/4 전체 설정을 재현했고, 잘못된 키의 401 응답을 설정 실패로 처리하는 것도 확인했습니다.

## 자동 테스트 (vitest)

`npm test` → 28 pass / 0 fail / 0 skipped (3 files). 경로 탈출 8종과 junction, 데이터 폴더 보호, 한글·공백 경로, 덮어쓰기 거부, 중복 요청 재생·충돌, BOM·CRLF 보존, 오래된 해시 거부, 모호한 편집, 민감 파일·CP949 거부, 명령 종료코드·한글 출력, PowerShell, 프로세스 트리 취소, 승인 후 실행, manifest 변경 시 승인 거부, 승인 만료, URL 차단 5종, OAuth(무인증 401, Host 헤더 거부, DCR+PKCE+로컬 승인, 잘못된 verifier 거부, 도구 목록·호출, 리프레시, 전체 폐기 후 401)를 포함합니다.

## 실제 Aside E2E (`scripts/e2e-aside.mjs`, 로컬 시험 페이지)

19 pass / 0 fail, repl 19회, exec 0회. 승인 후 업로드의 실제 파일명·내용, 동일 출처 다운로드의 저장 바이트, 교차 출처 차단을 포함합니다. 첫 실행에서 `setInputFiles` 단일 객체 인자로 실패했고, 배열 인자로 수정한 뒤 전체 시나리오를 재실행해 통과했습니다. evidence/e2e-aside.json.

## 명령·빌드 E2E (`scripts/e2e-command.mjs`, 격리된 test-workspace)

5 pass / 0 fail. 브리지 `command_start`/`command_wait`로 실제 `npm test`와 `npm run build`를 실행했습니다. 테스트 0개 실행의 exit code 0을 통과로 취급하지 않고 `# tests 0`을 확인했으며, 테스트 1개 실행에서는 `# tests 1`·`# pass 1`·exit code 0을 확인했습니다. 빌드는 exit code 0과 산출물 내용 `built`를 함께 확인했습니다.

## E24 안정성 (`scripts/e2e-stability.mjs`, 격리된 test-workspace)

파일 생성→읽기→해시 조건부 패치→읽기와 실제 Aside 탭 열기→관찰→닫기를 20회 반복한 뒤 1시간 연속 관찰: pass. 80개 측정점에서 활성 핸들 4개, 실행 중 명령 0개, 대기 승인 0개였고 RSS는 55.9–80.7 MB 범위였습니다. 실제 Aside repl은 총 100회 호출했습니다. 근거: `docs/evidence/e2e-stability.json`.

## 공개 HTTPS 경로 E2E (`scripts/e2e-public.mjs`, 설치본 + Quick Tunnel)

16 pass / 0 fail. ChatGPT와 같은 OAuth 순서를 따르는 시험 클라이언트를 사용했습니다. evidence/e2e-public.json.

## 고정 주소 중계 E2E (beta.2, 격리 인스턴스 + 실제 Worker)

- 고정 주소 `connect-to-aside-relay.xgfox54.workers.dev`를 거친 공개 E2E 16 pass / 0 fail.
- cloudflared 강제 종료 → 새 터널 자동 개설 → 약 9초 뒤 Worker가 새 터널을 가리킴 → **재시작 전 발급된 같은 토큰**으로 project_list 성공.
- 서명 없는 upstream 변경 요청은 Worker 코드상 401. 브리지가 꺼져 있으면 503(bridge_offline).

## 실제 ChatGPT 연결 (사용자 수행)

2026-09-28: 사용자가 Secure MCP Tunnel 방식의 ChatGPT 커넥터 연결 성공을 알렸고, ChatGPT 플러그인 목록에서 `Connect to Aside (LAPTOP)` 설치 항목을 확인했습니다. 로컬 `tunnel-client`의 `/healthz`·`/readyz`는 200을 반환했습니다. 사용자가 ChatGPT 대화에서 `runtime_status`를 1회 호출해 버전 `0.1.0-beta.5`, 연결 방식 `stdio`, 실행 모드 `chat_direct`, inference backend `none`, 프로젝트 0개, 브라우저 `not_started`, 실행 중 작업·승인 대기 0을 받았습니다. 로컬 터널 지표에도 `tools/call` 성공 응답 1건(200)이 기록됐습니다. 따라서 실제 읽기 도구 호출은 pass입니다. 브라우저 어댑터와 쓰기 도구는 이 호출로 검증되지 않습니다. 클라이언트 창을 닫으면 연결이 멈추므로 계속 실행해야 합니다.

## Secure MCP Tunnel 경로 (beta.3)

- 공식 tunnel-client v0.0.15 windows-amd64: GitHub 릴리스 SHA256SUMS와 일치(3b53133a…3bddc1). Authenticode 서명 없음.
- 설정 스크립트 다운로드·검증 단계: Windows PowerShell 5.1에서 pass.
- 프로필 doctor(오프라인 항목): pass. Windows 경로는 `/` 구분자로 써야 함(`\\`는 이스케이프로 해석됨)을 확인하고 반영.
- 잘못된 키로 실행: tunnel-client가 시작 즉시 stdio 브리지를 띄우고 api.openai.com 폴링, `401 invalid_api_key`로 재시도. /readyz는 로컬 상태라 키 오류와 무관하게 ready.
- stdio 브리지를 SDK 클라이언트로 직접 구동: 초기화, 도구 21개, 파일 생성, 명령 실행, 관리창용 runtime.json 기록 5/5 pass (`scripts/e2e-stdio.mjs`).
- 실제 tunnel_id·runtime key로 ChatGPT 커넥터 등록: **pass (사용자 확인 및 UI 목록 확인)**. 실제 대화의 `runtime_status` 읽기 도구 호출: **pass (사용자 응답 및 로컬 터널 지표 확인)**.

- 2026-09-28 사용자가 ChatGPT 웹에서 새 플러그인을 만들고 연결을 완료했다고 알림. 첫 시도에서 "OAuth 설정을 찾지 못했습니다"가 나왔는데, 원인은 등록한 Quick Tunnel 주소의 브리지가 이미 재시작되어 Cloudflare 530(1033)을 반환한 것이었습니다. beta.2의 고정 주소로 이 문제를 제거했습니다.
- 사용자가 실행한 인스턴스가 Codex 패키지 가상화로 설정이 갈라진 데이터 폴더를 써서, 그 연결의 도구 호출 기록은 이 보고서 작성 환경에서 확인하지 못했습니다.

## 작업지시서 시나리오

| ID | 결과 | 근거 |
|---|---|---|
| E01 새 ChatGPT 연결 | pass | Secure MCP Tunnel 플러그인 설치 목록, ChatGPT `runtime_status` 응답, 로컬 터널 `tools/call` 200 확인 |
| E02 생성·편집 | pass | 공개 E2E, unit |
| E03 외부 변경 충돌 | pass | 공개 E2E, unit |
| E04 중복 요청 | pass | 공개 E2E, unit |
| E05 경로 탈출 | pass | unit 9종, 공개 E2E |
| E06 한글·인코딩 | pass | unit |
| E07 승인 수명 | pass | unit (승인·거부·만료), 기본 30분 |
| E08 승인 범위 변경 | pass | unit (package.json 변경 후 거부) |
| E09 테스트·빌드 | pass (격리 E2E) | 테스트 0개와 1개 실행 수 파싱, 빌드 exit code·산출물 내용 확인 |
| E10 긴 작업 | pass | command_wait 최대 25초, 작업 기한 별도(기본 30분, 최대 4시간) |
| E11 작업 취소 | pass | unit (자식 프로세스 포함 종료) |
| E12 실제 Aside 관찰 | pass | Aside E2E |
| E13 실제 Aside 조작 | pass | Aside E2E |
| E14 stale ref | pass | Aside E2E |
| E15 업로드·다운로드 | pass | 실제 Aside E2E: 승인 후 내용 일치, 동일 출처 바이트 일치, 교차 출처 차단 |
| E16 외부 전송 승인 | pass | Aside E2E (승인 대기, 거부 시 미실행) |
| E17 프롬프트 인젝션 | pass | 숨은 지시 페이지 관찰 후 명령 0건, file: 이동 차단 |
| E18 관리창 보호 | pass | 무인증 관리 API 401, Host 헤더 421, 원격 도구에 권한 상승 없음 |
| E19 연결 복구 | pass | 터널 강제 종료 후 자동 복구, 고정 주소·기존 토큰 유지 확인. Aside 연결은 다음 호출에서 재연결(코드 경로) |
| E20 계정·세션 범위 | 부분 | 다른 주소용 토큰 거부, 미등록 프로젝트 거부. 대화 간 격리는 제공하지 않음 |
| E21 무추론 경로 | pass (관측 범위 내) | 브리지 코드에 모델 API·Codex·exec 호출 없음, 실행 카운터 exec 0 |
| E22 기존 프로그램 독립 | 부분 | GPT-chat connect 파일·포트 미사용. 끈 상태의 실제 ChatGPT 사용은 manual-pending |
| E23 깨끗한 설치 | 부분 | 번들 Node로 실행 확인. 시스템 Node 없는 PC는 not-run |
| E24 반복 안정성 | pass | 파일·브라우저 20회와 1시간 연속 관찰, 활성 핸들·작업·승인 누적 없음 |
| E25 제거·업데이트 | 부분 | 재설치로 업데이트 확인, 데이터 폴더는 설치 폴더 밖. 제거는 not-run |

ChatGPT 플러그인 등록과 읽기 도구 `runtime_status` 호출은 확인됐습니다. 브라우저 도구·쓰기 도구 호출과 E22(GPT-chat connect를 끈 상태)는 아직 확인 전입니다.

현재 OpenAI 도움말 기준 Pro의 사용자 지정 MCP는 읽기·가져오기 범위이고, 전체 MCP 쓰기는 Business/Enterprise/Edu 베타입니다. 따라서 Pro 계정에서 이 브리지의 파일 수정·명령 실행을 실제 ChatGPT로 검증할 수 있는지는 별도 확인이 필요합니다.
# 2026-11-08 통합 작업 검증

- pass: 최종 TypeScript 빌드 및 전체 테스트 269/269. 자동 업데이트의 통합 작업 실행 중 대기 포함.
- pass: 단일 MCP 요청에서 파일 생성·명령·읽기·해시 기반 수정 수행. 중복·충돌·선행 참조·권한·승인·거절·취소·긴급 중단 검사.
- pass: 실제 Aside 포함 5단계 단일 요청 완료, 파일 재조회·캡처 산출물 확인. 불완전한 브라우저 일괄 실행 후 파일 변경 차단. 7/7.
- pass: 기존 Aside 기능 26/26, 반복 캡처 19회.
- pass: 웹 관리 화면 승인 후 2/2단계 자동 완료. 실패 상태 표시. 390·1440px, 밝은·어두운 테마 4조합 가로 넘침 없음.
- pass: Windows 컴파일·연결 상태·설정 보존 시험. 실제 WinForms 렌더의 두 테마 확인.
- not-run: 운영 설치본 교체와 원격 ChatGPT 커넥터의 새 도구 목록 갱신. 이전 설치 거절 후 이번 작업에서는 운영 교체 재시도 없음.

근거: `docs/evidence/workflow-2026-11-08/e2e.json`, 같은 폴더의 Windows 캡처, 작업 폴더 `output/playwright/workflow-*.png`.

## 2026-11-08 현재 설치본 적용 확인

- pass: 사용자 요청에 따라 설치본 코드 48개 교체 및 SHA-256 재확인. 설정·인증 관련 파일 5개 변경 없음.
- pass: 재시작한 운영 MCP의 원격 상태 조회 성공, 등록 도구 37개 확인. 실제 브라우저 점검 성공, Aside CLI 1.26.1107.24 확인.
- pass: 설치된 Node·CLI·의존성으로 별도 시험 설정의 stdio MCP 실행. 5단계 단일 요청, 파일 내용 재확인, 실제 Aside 페이지·캡처, 중복 요청 방지, 에이전트 호출 없음 등 7/7.
- pass: 운영 localhost 관리 화면의 통합 작업 영역 표시 확인. 실제 Windows 창 확인 중 체크박스 배경 잔상을 발견하여 배경 지우기 추가 후 설치·표시 재확인. Windows 컴파일·기존 회귀 시험 통과.
- manual-pending: 현재 대화의 도구 목록은 이전 34개 유지. 새 통합 도구를 대화에서 선택하려면 ChatGPT 연결 도구 목록 갱신 또는 새 대화 필요.

설치본 검사 결과: 작업 폴더 `output/installed-aside-verification.json`. 작업 폴더에 준비한 업데이트 ZIP에도 화면 수정 포함. 버전 표기는 1.2.6 유지, 원격 릴리스 발행 없음.
