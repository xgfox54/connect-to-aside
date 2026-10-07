# Connect to Aside 진단 개선 결과 — 2026-10-07

## 결과

연결 확인과 실제 실행 성공을 구분하고, 명시적 점검·안전한 오류 진단·두 실행 계층의 통계를 구현했습니다. 개발 후보는 **1.2.2**입니다. 운영 설치본 교체·운영 브리지 재시작·릴리스 게시·서명키 사용은 작업지시서의 별도 승인 조건에 따라 수행하지 않았습니다.

## 기준본과 대응 관계

| 항목 | 확인 결과 |
|---|---|
| 소스 | `D:/Codex/Projects/2026-10-07/connect-to-aside-diagnostics` |
| 저장소 | https://gitlab.aigov.go.kr/memory365/connect-to-aside |
| 브랜치 / 기준 HEAD | `main` / `2e5a5c7a26113020816017d8abe30e6e94988e11` |
| 공식 v1.2.1 릴리스 커밋 | `563a98c882de323caf835023fe99db0517ed6a92` |
| 착수 시 상태 | 새 체크아웃, 미커밋 변경 없음. 과거 beta 작업 폴더 미사용 |
| 버전 | 기준 소스·설치본 1.2.1 → 로컬 개발 후보 1.2.2. package/lock/src/core/version 일치 |
| 버전 선택 이유 | 최신 main과 공식 릴리스가 1.2.1임을 확인한 후, 기존 계약을 유지하는 진단 개선의 다음 패치 후보로 선택 |
| 이 PC 설치 경로 | `C:/Users/Rumans/AppData/Local/Programs/connect to aside` — 조사 값이며 제품 코드에 하드코딩하지 않음 |
| 설치본과 기준 빌드 | 기존 dist 30개 중 28개 바이트 일치. admin/page.js와 mcp/tools.js는 문자열의 CRLF/LF 차이만 있어 개행 정규화 비교 일치 |
| 실행 환경 | Node v24.18.0, Aside MCP/CLI 1.26.1003.2338; 기존 잠금 의존성 사용, 의존성 업그레이드 없음 |
| 운영 프로세스 보존 | ConnectToAside 22244, node 12836, tunnel-client 17144. 작업 후에도 2026-10-06 시작 시각 그대로 실행 중 |

변경은 이 체크아웃의 미커밋 수정입니다. Git 커밋이나 원격 푸시는 하지 않았습니다.

## 수정 내역

| 파일·함수·위치 | 수정 이유 |
|---|---|
| `src/adapters/aside/adapter.ts:55` failure, `:62` connect, `:99` execute | 연결 상태·실제 성공/실패 시각·집계 추가. 연결 실패 자원 정리, 실제 디스패치 전 권한 재검사, 실패 시 성공으로 집계하지 않음 |
| `src/adapters/aside/diagnostics.ts:27` BrowserFailure, `:39` transportFailure, `:59` parseResponse, `:78` parseJson | 통신·프로토콜·브라우저 작업·권한·파싱·반환 형식 오류 분류 및 원문 제거. 일반 작업 실패를 통신 장애로 오인하지 않음 |
| `src/adapters/aside/result-schemas.ts:3` | 탭/관측/동작/배치/스크린샷/다운로드 결과 타입 검사. 이미지 존재와 base64 바이트 수 확인 |
| `src/core/core.ts:463` browserState, `:467` browserStatus, `:476` probeBrowser | 기본 캐시 조회 유지. 고정 탭 목록 점검, 10초 제한, 중복 점검 합치기, 허용된 탭 수와 시작/완료/오류 기록 |
| `src/core/core.ts:505`, `:537`, `:566`, `:641`, `:678` | 각 생산 호출에 검증 스키마 연결. 디스패치 직전 긴급 정지·권한·URL 정책 재검사; 업로드 full→control 변경 시 승인 없이 보내지 않음 |
| `src/core/browserRequests.ts:14` BrowserRequests, `src/mcp/tools.ts:35` run | 브라우저 MCP 요청 단위 집계. 성공/실패/진행 중/승인 대기와 진단 요청 구분 |
| `src/mcp/tools.ts:156` browser_status | 기존 `{}` 호출 유지, 선택 인자 `probe:boolean` 추가. 도구는 계속 34개 |
| `src/admin/server.ts:142` 점검 라우트 | 인증·CSRF·요청 제한을 적용한 로컬 점검 POST. 추가 인자를 거부하여 임의 코드 입력 불가 |
| `src/admin/page.ts:51`, `:82`, `:94`, `:173` | 기존 카드/토큰/테마로 상태·점검·오류·집계 기간 표시. checkedAt은 확인 **시도** 시각, ready는 MCP 연결 확인됨. 좁은 화면의 한국어 조사 분리 방지 |
| `tests/unit/aside-adapter.test.ts`, `tests/integration/browser-health.test.ts`, `tests/unit/core-safety.test.ts` | SDK 연결/오류/통계·인증된 HTTP·공개 MCP·독립 파일/명령·실행 직전 업로드 권한 회귀 검사 |
| `scripts/e2e-browser-diagnostics.mjs`, `verify-browser-contract.mjs`, `verify-screenshot-baseline.mjs`, `verify-diagnostics-build.mjs` | 실제 동시 요청, 설치본 스키마 비교, 스크린샷 기준본 재현, 소스/빌드/화면 해시 기록 |
| `scripts/fixture-server.mjs`, `qa-admin.mjs`, `e2e-aside.mjs` | 임시 포트 표시·CLI 부재 UI 시험·오류 뒤 새 스냅샷 사용. 기존 승인/문서 식별/배치 검사를 재사용 |
| `docs/API_CONTRACT.md`, `README.md`, `CHANGELOG.md`, `DESIGN.md`, `docs/TEST_REPORT.md` | 추가 필드와 집계/점검/복구 의미만 보완. 기존 구조 설명 유지 |

### 확정 개선

- `checkedAt`과 검증된 REPL 응답 성공·실패 시각 분리; 성공 이력이 없으면 정상 동작 미확인 표시.
- 관리 페이지 자동 갱신과 기본 상태 조회는 Aside를 호출하지 않음.
- 명시적 점검은 탭 목록만 조회. 로그인이나 사이트별 후속 작업 성공을 보장하지 않음.
- 필수 필드·타입이 맞지 않거나 오류 응답이면 성공 카운터를 올리지 않음.
- MCP 요청과 내부 REPL 디스패치의 시도/성공/실패/진행 중을 분리. 승인 대기·진단 부분집합·프로세스 집계 시작 시각 표시.
- 통신 장애 뒤 다음 요청에서만 재연결. 변경 작업을 자동 재시도하지 않고 operationId/effectStatus를 보존.

### 실제 검증 후 보완

- 동일 REPL에서 attach 이후 지연을 넣은 동시 관측 3쌍 모두 대상이 보존됐습니다. 개선 빌드에서도 같은 결과이며 같은 스냅샷 변경 요청은 하나만 실행됐습니다. 불필요한 실행 큐는 추가하지 않았습니다. 이 결과는 설치된 Aside 버전과 통제된 시험에 대한 근거이며 모든 미래 버전의 보장은 아닙니다.
- 실제 Aside 스크린샷에서 **브라우저 작업 타임아웃**을 확인했습니다. MCP 응답이 정상 도착했는데 내부 CDP 작업이 실패한 경우 `source:browser_task`를 붙입니다. 살아 있는 MCP 세션을 끊으면 세션이 만든 탭이 닫힐 수 있어 이 경우 연결을 유지하고 스냅샷만 무효화합니다. 실제 MCP 전송 장애는 연결을 정리합니다. SDK 회귀 테스트와 후속 실제 관측/업로드 등으로 이 차이를 검증했습니다.
- UI 오류 봉투의 `details.category/recovery`와 어댑터의 직접 필드를 모두 표시하도록 보완했습니다. 375px에서 ‘조작 허용’은의 조사가 분리되지 않게 했습니다.
- Windows 스크롤바를 숨기는 캡처 과정의 잘림은 제품 문제가 아니라 증거 생성 문제였습니다. 캡처 전용 gutter 예약과 문서 좌표/정수 바깥 경계로 다시 캡처한 20개 화면을 검토했습니다.

### 이미 구현되어 제외한 항목

34개 도구, full-write, 고정 브라우저 템플릿, 동일 URL 새로고침의 문서 식별, 배치 중단, 승인/긴급 정지/민감 파일/URL 제한/중복 방지, 업데이트 서명 검증을 새로 구현하지 않았습니다. `asideAgentCalls` 호환 필드도 유지했습니다. Aside exec·memory_search·Codex·별도 모델 API 실행 경로는 추가하지 않았습니다.

## 응답 예시

아래 상태 값과 시각은 개인정보 없는 **계약 설명용 축약 예시**입니다. 실제 시험 근거는 `docs/evidence/*.json`에 있습니다.

변경 전 상태에는 연결 확인 시각과 REPL 시도 수만 있어 최근 실제 성공을 구분할 수 없었습니다.

```json
{"browser":{"state":"ready","checkedAt":"2026-10-07T00:00:00Z","toolsAdvertised":["repl","memory_search","exec"]},"asideToolCalls":{"repl":4},"asideAgentCalls":0}
```

변경 후에는 역사적 연결 확인, 실제 응답 성공, 마지막 명시적 점검과 실행 계층을 구분합니다.

```json
{"browser":{"state":"ready","backend":"aside_repl","checkedAt":"2026-10-07T00:00:00Z","lastSuccessAt":"2026-10-07T00:01:00Z","lastFailureAt":null,"lastError":null,"probe":{"status":"succeeded","scope":"allowed_tab_list","visibleTabs":2},"replStats":{"attempted":5,"succeeded":5,"failed":0,"inFlight":0,"diagnostic":{"attempted":1,"succeeded":1,"failed":0,"inFlight":0}}},"browserRequests":{"attempted":2,"succeeded":2,"failed":0,"inFlight":0,"diagnosticRequests":1},"asideAgentCalls":0}
```

실제 기준본의 캡처 실패는 `BROWSER_SCRIPT_ERROR`였습니다. 개선본의 같은 실패는 다음처럼 안전한 원인과 복구 안내를 제공합니다. 원문 CDP 출력·페이지 내용·입력값은 포함하지 않습니다.

```json
{"code":"BROWSER_CALL_FAILED","message":"Aside browser task timed out; completion is uncertain.","details":{"category":"timeout","source":"browser_task","recovery":"Check the operation result before repeating a mutation; observe again after the browser task recovers."}}
```

변경 실패는 `effectStatus:unknown`일 수 있습니다. 실패 횟수가 늘었다는 이유로 변경이 없었다고 결론내리지 않습니다. 같은 operationId를 조회하고 실제 결과를 확인해야 합니다.

## 실행한 검사

| 검사 | 실제 결과 / 근거 |
|---|---|
| 변경 전 tsc/build, 기존 테스트 | PASS 153/153, 9파일 |
| 최종 TypeScript / 로컬 build | PASS, VERSION/package/lock 일치 |
| 최종 단위·통합 테스트 | **PASS 187/187**, 11파일, 46.29초. `.omo/evidence/full-tests.txt` |
| stdio MCP E2E | PASS 11/11. 실제 파일·명령·되돌리기·입력·연결 차단/복구; 임시 프로필/프로젝트 |
| 설치본 대비 도구 계약 | PASS 34개, 기존 인자·annotations·outputSchema 호환, 선택 probe만 추가. `docs/evidence/browser-contract.json` |
| 실제 Aside 진단/동시 요청 | PASS 7/7. 기본 캐시, 중복 점검, 관측 대상 보존, 한 번의 클릭, 내부 통계. `docs/evidence/browser-diagnostics-improved.json` |
| 기존 실제 Aside E2E | **24 PASS / 2 FAIL**, 전체 명령 종료 1. 캡처 E12c 실패, 이미지가 없어 E12d도 실패; 나머지 기능 통과. `docs/evidence/e2e-aside.json` |
| 1.2.1 설치 코드의 캡처 비교 | 같은 임시 사이트에서 실패. `BROWSER_SCRIPT_ERROR`, CDP·타임아웃 존재, 30,073ms. `docs/evidence/screenshot-baseline.json` |
| Windows 프로그램/트레이/프로필 시험 | PASS. 임시 출력 폴더에서 컴파일·시험 후 정리. `.omo/evidence/windows-tests.txt` |
| 관리자 실제 UI | PASS. 2테마×3폭의 미확인/성공/실패, 점검 중·키보드 포커스, 20 PNG. `.omo/evidence/ui-integrity-review.md`, `ui-visual-review.md` 두 검토 최종 PASS |

### T01–T14 대응

| 기준 | 근거 / 판정 |
|---|---|
| T01 도구 호환 | 34개 실물 SDK 스키마 비교 PASS |
| T02 기본 조회 수동성 | MCP·관리 HTTP 자동 상태 조회에 REPL 호출 없음 PASS |
| T03 명시적 점검 | 실제 탭 목록 전용·시각·중복 합치기·10초 제한 PASS |
| T04 오류 구분 | SDK 통신/종료/타임아웃/프로토콜과 요소/탭/스냅샷/권한 구분 PASS |
| T05 데이터 검증 | JSON/마커/누락 필드/잘못된 타입/이미지/다운로드 검사 PASS |
| T06 집계 의미 | SDK 응답 검증 후 성공, MCP 요청과 REPL 분리, 승인 대기·진단·기간 PASS |
| T07 다음 요청 복구 | SDK 종료 뒤 새 클라이언트, 이전 스냅샷 무효화, 오래된 close 콜백 격리 PASS |
| T08 중복 실행 방지 | 타임아웃 후 자동 재실행 없음, 같은 ID 영수증 재생 PASS |
| T09 금지된 백엔드 | 실패 포함 실제 E2E 호출은 repl 34회만; exec/memory_search 없음 PASS |
| T10 동시성 | 지연 포함 3쌍과 core 동시 관측, 같은 스냅샷 한 클릭 PASS |
| T11 실행 독립성 | 브라우저 실패 중 실제 임시 파일 생성·로컬 Node 명령 PASS |
| T12 안전 회귀 | 승인·긴급 정지·민감 파일·URL·중복 방지와 업로드 디스패치 직전 권한 PASS |
| T13 문서/배치 | 실제 동일 URL reload 무효화와 이동/모호한 대상에서 배치 중단 PASS |
| T14 UI/업데이트 보호 | 두 테마·버전·키보드 UI와 기존 서명·설치 보호 테스트/Windows 시험 PASS |

## 산출물과 해시

현재 `src`와 잠금 파일에서 tsc로 생성한 `dist` 33개 파일을 제공합니다. `outputs/verification.json`에는 소스 입력 36개, dist 33개, PNG 20개의 개별 SHA-256과 집계 해시가 있습니다. `node scripts/verify-diagnostics-build.mjs`로 다시 빌드하고 검사할 수 있습니다.

| 대상 | SHA-256 |
|---|---|
| 기존 ensure-build 방식의 src+lock | `e584983472cadc6fd892c7c437f25956de96d632b1a9d83b67ae9d752102ece9` |
| 소스 입력 파일 manifest | `73362607a0eb88d612da75729f00e3c9c862ce2735888d14b3cae31844e2784c` |
| 컴파일 dist 파일 manifest | `87ce96ca2c6264b19be72b94bc5a0f13ec618a095970cf04dfc0e1138fa8a044` |

위 해시는 최초 로컬 검증 단계의 소스/컴파일 결과입니다. 이 단계에서는 운영 버전 1.2.1을 유지했습니다. 이후 사용자가 설치본 교체와 GitLab 배포를 승인하여 1.2.2 패키지를 생성했습니다. 배포 시점의 설치·게시·서명 여부는 릴리스 기록을 확인하세요.

## 남은 제한과 미실행 항목

- Aside 내부 스크린샷/CDP 캡처 장애는 **미해결 환경 제한**입니다. 1.2.1에서도 재현되므로 이번 진단 변경의 성공으로 포장하지 않았습니다. 별도의 Aside 원인 조사는 이번 범위에 포함하지 않았습니다.
- 최초 검증 단계에서 실제 ChatGPT 계정의 새 probe 인자 노출, 타 PC 실행, 운영 터널 재연결, 후보 설치, 자동 업데이트 실설치, 서명·릴리스 게시: **미실행**. 당시 운영 설치 변경 금지 조건 때문입니다. 이후 설치본 교체·배포는 별도로 승인받았으며, 로컬 SDK와 격리 HTTP 검증을 실제 ChatGPT 연결 검증으로 대신 주장하지 않습니다.
- LSP는 설치되지 않았고 사용자 설치 거절을 유지했습니다. TypeScript 컴파일러 검사로 확인했습니다.
- `npm ci`가 기존 잠금 의존성의 high 2건을 보고했습니다. 이번 작업은 의존성을 변경하지 않았으며 별도 원인/수정 검증을 수행하지 않았습니다.
- 통계는 프로세스 메모리 기반으로 재시작 시 초기화합니다. 성공은 계층별 응답 검증 완료이며 최종 외부 효과 보증이 아닙니다.

1.2.2 설치 후 새 `probe` 선택 인자를 사용하려면 ChatGPT 앱 도구 목록을 새로고침하고 새 대화를 여세요. 기존 인자 없는 호출은 호환됩니다.

## 승인 후 설치와 배포 준비

사용자의 설치본 교체·GitLab 배포 승인 후 1.2.2 설치를 실행했습니다. 설치 로그가 성공과 Windows 재시작 불필요를 기록했고, 새 운영 관리자 API에서 version 1.2.2, 프로젝트 1개, 실행 중 작업 0, 승인 대기 0을 확인했습니다. config.json, admin-token, auto-update.json, tunnel-api-key.dpapi, tunnel-profile.yaml, approvals.json 6개 파일은 별도의 사용자 전용 백업과 바이트가 일치합니다.

커밋 전 새 파일 끝의 빈 줄을 정리했습니다. 이후 GitLab pre-receive 보안 검사가 기존 잠금 의존성의 GHSA-6qxp-vccf-f47h와 GHSA-68fv-2mgg-jv7q를 탐지해 push를 거부했습니다. 배포를 완료하기 위해 MCP SDK만 1.30.1 → 1.31.0, 개발 의존성 source-map-js만 1.2.1 → 1.2.2로 갱신했습니다. npm audit와 npm audit --omit=dev 모두 취약점 0건이며, 단위·통합 테스트 187/187(43.73초), stdio MCP 11/11을 다시 통과했습니다. 취약점 수정 버전은 [SDK 공식 권고](https://github.com/advisories/GHSA-6qxp-vccf-f47h)와 [source-map-js 권고](https://github.com/advisories/GHSA-68fv-2mgg-jv7q)에서 확인했습니다.

의존성 수정 후 최종 소스+lock 해시는 `54ff661ea778dc900851a19167672ab559d1a13f134ce8fb9adb091120f5f0b6`, 소스 입력 manifest는 `7c0fb173707f6d2b64e5a43582640a34e5bb44569e2fd86f08ca5fb538322dee`입니다. dist 33개 파일의 manifest는 위 검증 단계와 같은 `87ce96ca2c6264b19be72b94bc5a0f13ec618a095970cf04dfc0e1138fa8a044`입니다. 최종 배포 파일의 개별 해시는 릴리스의 SHA256SUMS.txt에서 확인하세요.

설치 직후 프로세스에서 CLI 조회와 프로젝트 realpath가 실패한 사례를 확인했습니다. 기존 설정을 변경하지 않고 소유한 브리지 프로세스를 종료한 뒤 트레이에서 새로 시작하자 복구됐습니다. 실제 ChatGPT 커넥터의 runtime_status가 version 1.2.2와 도구 34개를 반환했고 browser_status({probe:true})도 성공했습니다. 최종 설치는 설치기의 자동 재시작 대신 별도 프로세스에서 시작하고 같은 점검을 다시 확인합니다. 데스크탑의 기존 DPAPI 서명 키에서 파생한 공개키가 설치본의 신뢰 공개키와 일치하는 것도 확인했습니다. 개인키는 이전하지 않습니다.
