# CAPABILITY MATRIX

| 기능 | advertised | available | tested | 기본 권한 |
|---|---|---|---|---|
| 파일 목록·검색·읽기 | bridge | yes | unit + 공개 E2E | full-access 프로젝트 |
| 파일 생성·해시 패치 | bridge | yes | unit + 공개 E2E | full-access 프로젝트 |
| 명령 실행 (argv / PowerShell / cmd) | bridge | yes | unit + 공개 E2E | full-access: 즉시, full-write: 승인 |
| 명령 취소 (프로세스 트리) | bridge | yes | unit | - |
| 바이너리 읽기·쓰기, 폴더, 복사·이동, 삭제·복원, 일괄 변경 | bridge | yes (beta.8) | unit + stdio E2E | 파일 쓰기 |
| stdin 입력, 장기 실행, 작업 목록, 프로세스·포트 조회 | bridge | yes (beta.8) | unit + stdio E2E | 명령 권한 |
| 여러 단계 조작 (batch), 새로고침 감지 | Aside repl | yes (beta.8) | 실제 Aside E2E | browser control |
| Aside 탭 목록 | Aside repl | yes | Aside E2E + 공개 E2E | browser control |
| 관찰 (접근성 스냅샷) | Aside repl | yes | Aside E2E | browser control |
| 입력·클릭·이동·닫기 | Aside repl | yes | Aside E2E | browser control |
| 배치 정보 (위치·가림·명암비, 캡처 없음) | Aside repl | yes (1.3.3) | 실제 Aside E2E: 백그라운드 탭, 문제 4종 검출, 입력값 미포함 | browser observe |
| 스크린샷 | Aside repl | yes (탭 표시 필요) | Aside E2E | browser control |
| 전송성 동작 승인 | bridge | yes | Aside E2E (거부 경로) | 승인 필요 |
| 업로드 | Aside repl setInputFiles | yes | 실제 Aside E2E: 승인 후 파일명·내용 확인 | 승인 필요 |
| 다운로드 (same-origin) | Aside repl fetch | yes | 실제 Aside E2E: 바이트 비교·교차 출처 차단 | browser control + 파일 쓰기 |
| Aside exec (에이전트) | Aside | 사용 안 함 | 호출 0회 확인 | - |
| Aside memory_search | Aside | 사용 안 함 | - | - |
