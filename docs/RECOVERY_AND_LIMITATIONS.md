# 복구와 한계 — 0.1.0-beta.8

## 결과가 불확실할 때

- 브라우저 동작을 보낸 뒤 응답을 받기 전에 실패하면 `effectStatus: unknown`을 기록합니다. 같은 요청을 새 ID로 다시 보내기 전에 `browser_observe`로 실제 화면을 확인하세요.
- 승인 후 실행 도중 브리지가 재시작되면 그 operation은 `unknown / APPROVAL_EXECUTION_UNKNOWN`이 됩니다. 자동으로 다시 실행하지 않습니다.
- 명령 작업은 메모리에만 있습니다. 브리지 재시작 뒤 이전 작업의 생존 여부를 확인할 수 없으면 `unknown`이며, 다시 시작하지 않습니다. 장기 실행 서버는 `process_list`로 포트 소유자를 확인한 뒤 판단합니다.

## 파일 되돌리기

- `file_patch`, `file_write_bytes overwrite`는 원본을 `%USERPROFILE%\.connect-to-aside\backups\<operationId>`에 보관합니다. `file_delete`는 대상을 `...\trash\<operationId>`로 옮깁니다. 둘 다 14일 뒤 정리됩니다. 이 폴더는 프로젝트 밖에 있고 파일 도구로 접근할 수 없습니다.
- `file_restore`는 각 경로가 operation 직후 상태(해시·폴더 지문)와 같을 때만 되돌립니다. 그 사이 사용자가 수정했으면 `ROLLBACK_CONFLICT`로 남겨 두고 덮어쓰지 않습니다.
- `file_apply`는 파일시스템 트랜잭션이 아닙니다. 해시 조건을 먼저 모두 검사하고, 실행 중 실패하면 앞 단계를 역순으로 되돌린 뒤 되돌리지 못한 경로를 `rollback.conflicts`로 보고합니다.
- 보관소는 Windows 휴지통이 아닙니다. 다른 볼륨의 파일은 복사 후 삭제로 옮기므로 시간이 걸릴 수 있습니다. 한 번에 2GB를 넘는 일반 삭제는 `TRASH_LIMIT`로 거부합니다.
- Git 저장소의 미커밋 변경은 Git 기능으로 되돌리지 않습니다. 브리지는 `git reset` 같은 명령을 스스로 실행하지 않습니다.

## 경쟁 조건

경로 검사는 열기 직전에 다시 하고, 덮어쓰기는 rename 직전에 원본 해시를 다시 확인합니다. 그래도 검사와 rename 사이에 다른 프로그램이 쓰는 경우를 완전히 막지는 못합니다. append는 쓰고 난 뒤 크기를 확인해 동시 쓰기를 감지합니다.

## 명령과 프로세스

- 샌드박스가 아닙니다. 프로젝트 cwd, 승인 범위, 금지어 검사는 임의 프로그램을 격리하지 않습니다.
- 취소는 `taskkill /T /F`로 작업과 그 자식 프로세스를 정리합니다. 작업 트리에서 분리된 프로세스(별도 실행된 서비스, breakaway 프로세스)는 정리되지 않을 수 있습니다. Windows Job Object 기반 정리는 아직 적용하지 않았습니다.
- `process_list`는 PID 재사용을 고려해 부모-자식 관계를 시작 시각으로 확인합니다. 외부 프로그램을 종료하는 도구는 따로 없습니다. 필요하면 pid와 시작 시각을 확인한 뒤 명령으로 종료합니다.
- stdin은 파이프입니다. PTY, Ctrl+C 전송(interrupt)은 지원하지 않습니다.
- 출력의 비밀값 가리기는 알려진 키 형태(sk-, ghp_, glpat-, AKIA, Bearer, `password=` 등)를 대상으로 하는 패턴 처리입니다. 모든 비밀을 찾지 못하며, 청크 경계에 걸친 값은 일부가 보일 수 있습니다.

## 브라우저

- 문서 식별값은 `performance.timeOrigin`입니다. 같은 URL 새로고침과 이동은 감지하지만, 같은 문서 안의 DOM 교체(SPA)는 ref 해석 단계에서 실패하거나 batch의 대상 개수 검사로 멈춥니다.
- 이 PC(Aside 데몬 1.26.1002.1950)에서는 2026-10-03 시험 중 `browser_screenshot`이 CDP 시간 초과로 실패했습니다. 변경 전 beta.7 소스로도 똑같이 실패해 이번 변경의 회귀가 아닙니다. 창 표시 상태나 화면 잠금 등 실행 환경 요인으로 보이며, 다른 브라우저 기능은 영향을 받지 않았습니다.
- origin 제한은 네트워크 방화벽이 아닙니다.

## 연결

- 브리지는 ChatGPT 대화에 실제로 어떤 도구가 보이는지 알 수 없습니다. `runtime_status.tools.clientVisibleTools`는 항상 `unknown`입니다.
- 로컬 실행 중 표시는 원격 인증 성공을 뜻하지 않습니다.

