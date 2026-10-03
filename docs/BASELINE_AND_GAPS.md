# 기준선과 개선 범위 — 0.1.0-beta.8

작성일: 2026-10-03. 기준 소스는 Google Drive 인계 폴더의 `connect-to-aside-0.1.0-beta.7-source.tar.gz`(SHA-256 `06be4b6a…083a`, 랩탑 SHA256SUMS와 일치)입니다. 이 PC의 설치본 `%LOCALAPPDATA%\Programs\connect to aside\app\dist`는 같은 소스를 다시 빌드한 결과와 파일 단위로 동일했습니다.

## 쓰기 도구가 대화에 보이지 않았던 문제 (P0-1)

| 층 | 확인 결과 | 근거 |
|---|---|---|
| 소스 등록 | 21개 (읽기 13, 쓰기 8) | `src/mcp/tools.ts` |
| 빌드·설치본 | 소스와 동일 | `diff -rq dist <설치본>/app/dist` 차이 없음 |
| 실제 `tools/list` (설치본, 격리 데이터 폴더) | 21개 광고, 목록 해시 `1067a56a…` (소스 빌드와 동일) | `docs/evidence/installed-beta7-tools-manifest.json` |
| 웹 대화에서 보인 도구 | 13개 = 정확히 `readOnlyHint:true`인 도구 | 인계 기준선 기록 |

결론: 서버는 쓰기 도구를 정상 광고했습니다. 클라이언트가 그 대화에서 읽기 전용 도구만 노출한 것입니다. 사용자는 Pro 요금제의 MCP 연결에서 파일 쓰기가 실제로 동작함을 확인했습니다(2026-10-03). 그러므로 요금제 자체가 원인이라는 가설은 이 사례에 맞지 않습니다. 해당 대화가 도구 메타데이터를 갱신하기 전의 목록을 쓰고 있었거나, 그 대화 모드에서 쓰기 도구를 쓰지 않은 경우로 봅니다. 정확한 원인은 ChatGPT 쪽 상태라 브리지에서 확정할 수 없습니다.

대응:

- 쓰기 도구를 읽기 전용으로 위장하지 않습니다. 상태를 바꾸는 16개 도구 모두 `readOnlyHint:false`이며 stdio E2E(S9)가 이를 검사합니다.
- `runtime_status.tools`가 서버 쪽 등록 수·쓰기 도구 목록·목록 해시를 보고하고, 대화에 보이는 목록은 `clientVisibleTools: "unknown"`으로 표시합니다.
- 도구가 바뀐 뒤에는 ChatGPT 앱 설정에서 도구 목록을 새로고침(Refresh)하고 새 대화에서 확인합니다. 기존 대화는 이전 목록을 유지할 수 있습니다.

## 요구 대비 상태

| 지시서 항목 | beta.7 | beta.8 | 남은 것 |
|---|---|---|---|
| 텍스트 생성·해시 조건부 수정 | 있음 | 유지, 복원 기록 추가 | |
| 메타데이터(크기·시각·해시·내용 종류) | 일부(file_list) | `file_stat` | |
| 바이너리 입출력 | 다운로드 저장만 | `file_read_bytes`(4MB 청크), `file_write_bytes`(create/overwrite/append, 호출당 16MB) | 호출 크기를 넘는 파일은 append로 나눠 전송 |
| 폴더 생성·복사·이동·이름 변경 | 없음 | `file_mkdir`, `file_copy`, `file_move`(프로젝트 간, 대소문자만 바꾸는 이름 변경 포함) | |
| 삭제·보관·복원 | 없음 | `file_delete`(dryRun, 14일 보관소, 영구 삭제는 로컬 승인), `file_restore` | Windows 휴지통 연동 없음(브리지 보관소 사용) |
| 여러 파일 변경 | 없음 | `file_apply`(사전 해시 검사, 실패 시 되돌리기, 미복원 목록) | 파일시스템 트랜잭션 아님 |
| 경로 경계 | 있음 | 앞뒤 공백 거부 추가, `C:relative`·UNC·장치·ADS·예약 이름 회귀 시험 | |
| stdin·장기 실행 | 없음 | `command_start`의 `stdin`·`longRunning`, `command_input` | interrupt(Ctrl+C)·PTY 미지원 |
| 작업 목록·프로세스·포트 | 없음 | `command_list`, `process_list`(포트 소유자, 브리지 작업 표시) | 외부 프로세스 종료는 명시 명령(taskkill)으로만 |
| 민감 출력 가리기 | 없음 | 주요 키·토큰 형태를 `[REDACTED]` 처리 | 패턴 기반, 완전 차단 아님 |
| 시간제 Full 승인 | 없음 | 관리창 "1시간 Full", 만료 시 승인 후 실행으로 복귀 | |
| 브라우저 batch | 없음 | `browser_act_batch`(최대 25단계, 화면 전환·대상 중복 시 중단) | |
| 같은 URL 새로고침 감지 | URL 비교만 | 문서 식별값(`performance.timeOrigin`) 비교 | iframe 내부 교체는 감지 대상 아님 |
| 서버 도구 진단 | 없음 | `runtime_status.tools`, `capabilities` | |
| 영속 job(브리지 재시작 후 유지) | 없음 | 없음 | 재시작 시 `operation_status`가 unknown 보고 |
| Job Objects 기반 트리 정리 | taskkill /T | taskkill /T | 지시서 7.3, 다음 단계 |
| 인증 세션 다운로드 | 쿠키 미사용 | 변경 없음 | 다음 단계 |
| 실제 웹 ChatGPT E2E·새 PC 설치 | manual-pending | manual-pending | 설치 교체 후 사용자 계정으로 확인 |

