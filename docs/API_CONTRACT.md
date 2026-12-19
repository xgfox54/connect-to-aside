# API 계약 1.3.0 소스

모든 도구 결과는 `structuredContent`에 공통 봉투를 담습니다: `schemaVersion`, `requestId`, `clientRequestId`, `operationId`, `status`(awaiting_approval·running·succeeded·failed·cancelled·unknown), `operationSucceeded`, `effectStatus`(none·applied·partial·unknown), `error{code,message,details?}`, 실행 모드 필드, 도구별 데이터.

파일 변경, 명령 시작·입력, 브라우저 조작·업로드·다운로드는 `clientRequestId`(8~128자)를 받습니다. 같은 ID·같은 요청은 저장된 결과를 다시 돌려주고(`replayed:true`), 같은 ID·다른 요청은 `IDEMPOTENCY_CONFLICT`입니다. 응답을 놓쳤으면 새 ID로 다시 보내지 말고 `operation_status`를 조회합니다. 새 탭을 여는 `browser_observe`와 취소 도구에는 이 중복 실행 방지 계약이 적용되지 않습니다. 통합 작업의 ID와 조회 규칙은 WORKFLOWS.md 참조.

## 도구 (38개)

통합 작업 도구: `workflow_run`, `workflow_status`, `workflow_cancel`. 입력·결과·실패 처리 규칙은 [통합 작업 계약](WORKFLOWS.md) 참조. 기존 도구 34개와 같은 프로젝트 권한 및 로컬 승인 사용.

R=readOnlyHint, D=destructiveHint, I=idempotentHint, O=openWorldHint. 주석은 클라이언트용 힌트이며 권한 검사는 서버가 따로 합니다.

| 도구 | R | D | I | O | 요약 |
|---|---|---|---|---|---|
| runtime_status | ✓ | | | | 버전, 연결, 브라우저, 작업·승인 수, `tools`(서버 등록 수·쓰기 도구·목록 해시, `clientVisibleTools:"unknown"`), `capabilities` |
| project_list | ✓ | | | | 프로젝트와 현재 유효 권한(시간제 Full 반영) |
| file_list / file_search / file_read | ✓ | | | | 목록·검색·UTF-8 텍스트 읽기. `sha256`은 항상 전체 원본 바이트 기준 |
| file_stat | ✓ | | | | 크기, 시각, 하드링크 수, `contentKind`(utf-8, utf-8-bom, utf-16, non-utf8-text, binary), sha256. 없으면 `exists:false` |
| file_read_bytes | ✓ | | | | base64 청크(최대 4MB), `nextOffset`, 전체 sha256, 청크 sha256 |
| file_create | | | ✓ | | 새 텍스트 파일. 있으면 `ALREADY_EXISTS` |
| file_patch | | ✓ | ✓ | | `expectedSha256` 필수. edits(정확 일치) 또는 newContent. BOM·개행 보존, 백업 |
| file_write_bytes | | ✓ | ✓ | | mode create·overwrite·append. overwrite/append는 `expectedSha256` 필수. 호출당 16MB |
| file_mkdir | | | ✓ | | 상위 폴더까지 생성. 이미 있으면 변경 없음 |
| file_copy | | | ✓ | | 파일·폴더 재귀 복사, 바이트 검증, 덮어쓰기 없음, 링크 포함 폴더 거부. `toProjectId`로 다른 프로젝트 |
| file_move | | ✓ | ✓ | | 이동·이름 변경, 프로젝트 간 이동(양쪽 쓰기 권한), 대소문자만 바꾸기 허용 |
| file_delete | | ✓ | ✓ | | `dryRun`으로 개수·크기 확인. 기본은 14일 보관소로 이동. `permanent:true`는 로컬 승인 |
| file_restore | | ✓ | ✓ | | 이전 operation의 파일 변경 되돌리기. 이후 바뀐 경로는 `ROLLBACK_CONFLICT` |
| file_apply | | ✓ | ✓ | | 최대 50개 변경. 모든 해시 조건을 먼저 확인한 뒤 순서대로 실행하고, 실패하면 앞 단계를 되돌림 |
| command_start | | ✓ | | ✓ | argv 또는 powershell/cmd script, cwd, env, timeoutSeconds, `stdin`, `longRunning` |
| command_status / command_wait | ✓ | | | | 상태와 증분 출력. wait는 최대 25초 |
| command_input | | ✓ | ✓ | ✓ | stdin 쓰기, `eof:true`로 닫기 |
| command_cancel | | ✓ | ✓ | | 작업과 추적 가능한 자식 프로세스 종료(taskkill /T) |
| command_list | ✓ | | | | 최근 작업 100개 |
| process_list | ✓ | | | | 프로세스(pid, 부모, 이름, 경로, 시작 시각, `bridgeJobId`), `port` 지정 시 리스너. 명령줄 미반환 |
| approval_status / operation_status | ✓ | | | | 승인·작업 결과 조회 |
| browser_status / browser_tabs | ✓ | | | ✓ | 브라우저 상태, 허용 범위 안의 탭 |
| browser_observe | | | | ✓ | 스냅샷(snapshotId, ref). url을 주면 새 탭을 엶 |
| browser_act | | ✓ | | ✓ | 한 동작. 최신 snapshotId와 그 ref만 허용 |
| browser_act_batch | | ✓ | | ✓ | 최대 25단계(click, dblclick, fill, press, select, check, uncheck, hover, wait). 아래 규칙 참조 |
| browser_layout | ✓ | | | ✓ | 화면 캡처 없이 DOM에서 읽은 배치 정보. 화면·문서 크기, 가로 넘침, 요소별 태그·역할·이름·위치·크기(CSS px, 화면 기준)·화면 안 여부·표시 여부·가린 요소·색·글자 크기·명암비·문제(`zero_size`, `outside_viewport_width`, `broken_image`, `covered`, `clipped_text`, `low_contrast`). 기본 대상은 링크·버튼·입력칸·h1~h3·대화상자·이미지·svg·canvas·video·iframe, `selector`로 변경. `maxElements` 기본 150·최대 500. 입력칸 값은 읽지 않음. 탭을 앞으로 가져오지 않음. 잘못된 선택자는 `BROWSER_TARGET` |
| browser_screenshot | ✓ | | | ✓ | 이미지(Aside가 반환한 형식 그대로. CLI 2.26은 JPEG, 이전 CLI는 화면 PNG·아주 긴 전체 페이지 JPEG)와 artifactId. 대상 탭 표시 후 이전 탭 복원 시도. `restoredPreviousTab`은 성공 true, 실패 false, 복원 대상 없음 null. 크기 변화 시 `BROWSER_UNSTABLE` |
| browser_upload | | ✓ | | ✓ | 프로젝트 파일을 file input에 넣음. control 권한에서는 로컬 승인 |
| browser_download | | | ✓ | ✓ | 같은 출처 URL을 새 프로젝트 파일로 저장(쿠키 미사용, 리다이렉트 거부) |
| artifact_read | ✓ | | | | 저장된 스크린샷(저장 당시 형식 그대로) |

## 파일 계약

- 경로는 프로젝트 루트 기준 상대경로입니다. `..`, 절대·드라이브 상대(`C:x`)·UNC·장치 경로, `:`(ADS), 예약 장치 이름, 끝 공백·마침표, 앞뒤 공백, 링크·junction 경유를 거부합니다.
- 텍스트 도구는 UTF-8(BOM 포함)만 읽고 고칩니다. UTF-16·CP949는 `UNSUPPORTED_ENCODING`으로 거부하고 추측 변환하지 않습니다. 바이너리는 `file_read_bytes`/`file_write_bytes`를 씁니다.
- 덮어쓰기는 같은 폴더 임시 파일 → fsync → 원본 해시 재확인 → rename → 재조회 검증 순서입니다. 다른 프로그램이 파일을 잡고 있으면 `FILE_LOCKED`이고 아무것도 쓰지 않습니다.
- 복구 정보가 있는 파일 변경은 `file_restore`로 복구합니다. 현재 상태가 해당 operation 직후와 같고 현재 쓰기 권한이 있어야 합니다. 영구 삭제와 `browser_download`에는 복구 정보가 없습니다.
- `file_read`의 content는 최대 200,000 UTF-16 코드 단위입니다. 첫 줄만으로 한도를 넘으면 그 줄의 일부만 반환하고 `truncated:true`를 표시합니다. 이 경우 줄 번호만으로 나머지 부분을 이어 읽을 수 없으므로 `file_read_bytes`를 사용합니다.
- 파일 변경은 같은 프로젝트 루트의 잠금을 얻은 뒤 현재 연결·중지 상태와 프로젝트 권한을 다시 확인합니다. 대기 중 루트가 바뀌면 `PROJECT_CHANGED`로 거부합니다. 이미 진행 중인 파일 시스템 호출을 중간에 취소하는 기능은 아닙니다.

## 명령 계약

- 출력 커서는 UTF-8을 디코딩한 텍스트의 UTF-16 코드 단위입니다. 서로게이트 쌍을 나누지 않으며, 쌍의 중간 커서는 해당 문자 시작으로 조정합니다. 내부 maxChars 하한은 2이고 MCP 입력 하한은 100입니다. 스트림당 최근 4,194,304 코드 단위 안에서 완전한 문자를 보관하며, 그 앞을 요청하면 `outputDroppedBeforeCursor:true`입니다.
- `longRunning:true` 작업은 기한이 없습니다. `command_cancel`, 관리창의 "실행 중 명령 취소", 브리지 종료 때 함께 종료됩니다.
- 작업은 메모리에만 있습니다. 브리지가 재시작되면 `operation_status`가 `unknown`을 돌려주며, 자동으로 다시 실행하지 않습니다.

## browser_act_batch 규칙

1. 모든 ref는 같은 최신 스냅샷에서 가져옵니다.
2. 대상이 있는 단계는 실행 직전에 정확히 1개 요소와 일치해야 합니다. 0개면 `target_not_found`, 2개 이상이면 `target_ambiguous`로 그 단계 전에 멈춥니다.
3. 각 단계 뒤 URL 또는 문서 식별값이 바뀌면 멈추고, 실행하지 않은 첫 단계 번호를 `stopped.index`로 돌려줍니다. 응답에 담긴 새 스냅샷으로 이어서 진행합니다.
4. 하나라도 전송·게시·결제·삭제·계정 변경이면 `effect:"external_submit"`. 브라우저 권한이 control이면 batch 전체가 로컬 승인 대상입니다.

## 브라우저 상태와 명시적 점검

2026-11-08 소스 추가 항목: 브라우저 상태의 `installation`에 현재 설치 경로 `path`, 탐색 방식 `via`, 버전 폴더에서 확인한 `version`(확인 불가 시 null), 연결 경로와 다름을 나타내는 `updatePending`, 연결 대상 `host: "local"` 제공. 설치 경로 조회는 파일 시스템만 확인하며 새 MCP 연결을 생성하지 않음. CLI·프로필 연결 교체 후 이전 스냅샷으로 변경 작업 요청 시 `STALE_SNAPSHOT` 반환. 페이지 재조회 필요.

관리 전용 `GET /api/browser/profiles`, `POST /api/browser/profile`은 기존 로컬 관리자 인증 적용. 저장 본문은 `{ "profileId": "프로필 ID" }` 또는 기본값 복귀를 위한 `{ "profileId": null }`만 허용. 원격 MCP 도구에는 추가하지 않음.

`runtime_status`, 인자 없는 `browser_status`, 관리자 페이지 자동 갱신은 캐시만 읽습니다. Aside 연결 생성이나 REPL 호출을 하지 않습니다. `browser_status({probe:true})`와 인증된 로컬 `POST /api/browser/probe`만 고정 탭 목록 템플릿을 실행합니다. 브라우저·연결 사용 권한과 URL 정책을 적용하며 탭을 열거나 조작하지 않습니다. 겹치는 점검은 하나로 합치고 전체 요청을 10초로 제한합니다. 성공은 탭 목록 응답 확인을 뜻하며 사이트 로그인·후속 조작을 보장하지 않습니다.

| 필드 | 의미 |
|---|---|
| `browser.backend` | `aside_repl`. 제공 도구 목록과 실제 실행 경로를 구분 |
| `browser.checkedAt` | 최근 연결·도구 형식 확인 시도 시각. 동작 성공 시각이 아님 |
| `browser.lastSuccessAt` | 해당 프로세스에서 REPL 응답을 파싱·검증한 최근 성공. 점검 호출 포함; 전체 MCP 작업 성공과 다름 |
| `browser.lastFailureAt`, `lastError` | 최근 어댑터 실패 시각과 안전한 `code/category/message/recovery/at`. 이후 성공해도 실패 이력은 유지 |
| `browser.probe` | `status:never/running/succeeded/failed`, 시작·완료 시각, 오류, `scope:allowed_tab_list`, 허용된 탭 수 |
| `browser.replStats` | `startedAt`부터 내부 REPL **디스패치**의 attempted/succeeded/failed/inFlight. diagnostic은 포함된 진단 호출의 부분집합 |
| `browserRequests` | `since`부터 브라우저 MCP 핸들러 요청의 attempted/succeeded/failed/inFlight, awaitingApproval, unresolved, diagnosticRequests, byTool. 로컬 관리자 점검은 제외 |
| `asideToolCalls.repl` | 기존 REPL 디스패치 시도 카운터. 성공 횟수가 아님 |
| `asideAgentCalls` | 기존 호환 필드 유지. 새 AI 실행 경로를 의미하지 않음 |

통계는 프로세스 재시작 시 초기화하며 연결 재생성만으로 초기화하지 않습니다. MCP 핸들러에 도달하기 전 SDK 인자 검증 거부는 MCP 요청 통계에 포함하지 않습니다. MCP 재생 응답도 요청 1회로 세지만 REPL을 다시 호출하지 않습니다. 승인 대기 응답은 성공으로 세지 않고, 이후 로컬 승인 실행은 REPL 통계에 반영됩니다. MCP 진단 요청 수와 REPL 진단 호출 수는 합치기 때문에 다를 수 있습니다. CLI 부재·연결 실패·실행 직전 권한 거부로 디스패치하지 않았다면 REPL 시도 수는 0입니다.

오류 분류는 `cli_missing`, `connection`, `connection_closed`, `timeout`, `schema`, `protocol`, `task`, `permission`, `missing_result`, `json_parse`, `result_shape`입니다. 알려진 작업 오류는 `reason:tab_not_found/target_not_found/stale_snapshot/script_error`를 붙입니다. 페이지 원문·입력값·임의 스크립트·비밀값을 오류에 반영하지 않습니다. 일반 MCP 봉투 오류의 분류는 `error.details.category/recovery`에 있고, `lastError`에는 직접 있습니다. 로컬 권한 거부 등 어댑터에 도달하지 않은 오류는 기존 봉투를 유지합니다.

생산 브라우저 호출은 각 결과 스키마를 검사합니다. 필수 필드·타입·이미지·다운로드 바이트가 맞지 않으면 `isError:true`이고 성공으로 집계하지 않습니다. MCP 통신 실패·종료·타임아웃은 이전 스냅샷을 무효화하고 연결을 정리하며 다음 요청에서 재연결합니다. 반면 정상 MCP 응답이 보고한 브라우저 내부 타임아웃·CDP 연결 장애에는 `source:browser_task`를 붙이고 스냅샷만 무효화합니다. 살아 있는 MCP 연결을 끊어 해당 세션의 탭을 닫지 않습니다. 변경 작업은 자동 재시도하지 않습니다. `effectStatus:unknown`이면 같은 `operationId`를 조회하고 실제 변경 여부를 확인한 뒤 새 작업을 결정하세요.

## 주요 오류 코드

`PATH_*`, `SENSITIVE_FILE_BLOCKED`, `PERMISSION_DENIED`, `ALREADY_EXISTS`, `NOT_FOUND`, `HASH_MISMATCH`, `PATCH_AMBIGUOUS`, `PATCH_NO_MATCH`, `FILE_LOCKED`, `VERIFY_FAILED`, `DIRECTORY_NOT_EMPTY`, `TRASH_LIMIT`, `TOO_MANY_ENTRIES`, `BASE64_INVALID`, `ROLLBACK_CONFLICT`, `ALREADY_RESTORED`, `NOTHING_TO_RESTORE`, `APPLY_FAILED`, `IDEMPOTENCY_CONFLICT`, `APPROVAL_SCOPE_MISMATCH`, `CONNECTION_DISABLED`, `EMERGENCY_STOP`, `JOB_NOT_RUNNING`, `STDIN_CLOSED`, `STALE_SNAPSHOT`, `BATCH_INVALID`, `URL_*`, `BROWSER_*`.

