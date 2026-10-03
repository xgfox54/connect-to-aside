# API 계약 — 0.1.0-beta.8

모든 도구 결과는 `structuredContent`에 공통 봉투를 담습니다: `schemaVersion`, `requestId`, `clientRequestId`, `operationId`, `status`(awaiting_approval·running·succeeded·failed·cancelled·unknown), `operationSucceeded`, `effectStatus`(none·applied·partial·unknown), `error{code,message,details?}`, 실행 모드 필드, 도구별 데이터.

상태를 바꾸는 도구는 `clientRequestId`(8~128자)를 받습니다. 같은 ID·같은 요청은 저장된 결과를 다시 돌려주고(`replayed:true`), 같은 ID·다른 요청은 `IDEMPOTENCY_CONFLICT`입니다. 응답을 놓쳤으면 새 ID로 다시 보내지 말고 `operation_status`를 조회합니다.

## 도구 (34개)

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
| browser_screenshot | ✓ | | | ✓ | PNG 이미지와 artifactId |
| browser_upload | | ✓ | | ✓ | 프로젝트 파일을 file input에 넣음. control 권한에서는 로컬 승인 |
| browser_download | | | ✓ | ✓ | 같은 출처 URL을 새 프로젝트 파일로 저장(쿠키 미사용, 리다이렉트 거부) |
| artifact_read | ✓ | | | | 저장된 스크린샷 |

## 파일 계약

- 경로는 프로젝트 루트 기준 상대경로입니다. `..`, 절대·드라이브 상대(`C:x`)·UNC·장치 경로, `:`(ADS), 예약 장치 이름, 끝 공백·마침표, 앞뒤 공백, 링크·junction 경유를 거부합니다.
- 텍스트 도구는 UTF-8(BOM 포함)만 읽고 고칩니다. UTF-16·CP949는 `UNSUPPORTED_ENCODING`으로 거부하고 추측 변환하지 않습니다. 바이너리는 `file_read_bytes`/`file_write_bytes`를 씁니다.
- 덮어쓰기는 같은 폴더 임시 파일 → fsync → 원본 해시 재확인 → rename → 재조회 검증 순서입니다. 다른 프로그램이 파일을 잡고 있으면 `FILE_LOCKED`이고 아무것도 쓰지 않습니다.
- 모든 파일 변경 operation은 되돌리기 기록을 남깁니다. `file_restore`는 현재 상태가 그 operation 직후와 같을 때만 되돌립니다.

## 명령 계약

- 출력 커서는 UTF-8을 디코딩한 텍스트의 UTF-16 코드 단위입니다. 멀티바이트 문자를 쪼개지 않습니다. 스트림당 최근 4MB를 보관하고, 그 앞을 요청하면 `outputDroppedBeforeCursor:true`입니다.
- `longRunning:true` 작업은 기한이 없습니다. `command_cancel`, 관리창의 "실행 중 명령 취소", 브리지 종료 때 함께 종료됩니다.
- 작업은 메모리에만 있습니다. 브리지가 재시작되면 `operation_status`가 `unknown`을 돌려주며, 자동으로 다시 실행하지 않습니다.

## browser_act_batch 규칙

1. 모든 ref는 같은 최신 스냅샷에서 가져옵니다.
2. 대상이 있는 단계는 실행 직전에 정확히 1개 요소와 일치해야 합니다. 0개면 `target_not_found`, 2개 이상이면 `target_ambiguous`로 그 단계 전에 멈춥니다.
3. 각 단계 뒤 URL 또는 문서 식별값이 바뀌면 멈추고, 실행하지 않은 첫 단계 번호를 `stopped.index`로 돌려줍니다. 응답에 담긴 새 스냅샷으로 이어서 진행합니다.
4. 하나라도 전송·게시·결제·삭제·계정 변경이면 `effect:"external_submit"`. 브라우저 권한이 control이면 batch 전체가 로컬 승인 대상입니다.

## 주요 오류 코드

`PATH_*`, `SENSITIVE_FILE_BLOCKED`, `PERMISSION_DENIED`, `ALREADY_EXISTS`, `NOT_FOUND`, `HASH_MISMATCH`, `PATCH_AMBIGUOUS`, `PATCH_NO_MATCH`, `FILE_LOCKED`, `VERIFY_FAILED`, `DIRECTORY_NOT_EMPTY`, `TRASH_LIMIT`, `TOO_MANY_ENTRIES`, `BASE64_INVALID`, `ROLLBACK_CONFLICT`, `ALREADY_RESTORED`, `NOTHING_TO_RESTORE`, `APPLY_FAILED`, `IDEMPOTENCY_CONFLICT`, `APPROVAL_SCOPE_MISMATCH`, `CONNECTION_DISABLED`, `EMERGENCY_STOP`, `JOB_NOT_RUNNING`, `STDIN_CLOSED`, `STALE_SNAPSHOT`, `BATCH_INVALID`, `URL_*`, `BROWSER_*`.

