# 현재 상태: 0.1.0-beta.8 (2026-10-03)

파일 Full Write(바이너리, 폴더, 복사·이동, 보관소 삭제, 일괄 변경, 복원), 명령 stdin·장기 실행·프로세스 조회, 브라우저 batch와 문서 교체 감지, 서버 도구 진단, 시간제 Full을 추가했습니다. 요구 대비 상태는 BASELINE_AND_GAPS.md, 검증은 TEST_REPORT.md의 beta.8 절을 따릅니다.

## beta.7 (2026-09-30)

트레이 EXE, 관리 페이지의 영구적인 GPT 도구 접근 전환, 승인 실행 직전 권한 재검사, 업로드 파일 권한, 실행 결과 불확실성, 승인 재시작 복구를 구현했습니다. 검증 범위는 TEST_REPORT.md의 beta.7 절을 따릅니다.

아래는 이전 구현 이력입니다. 현재 설치·인수인계 안내는 QUICKSTART_WINDOWS.md와 HANDOFF.md를 사용하세요.

## 과거 기록

# IMPLEMENTATION STATUS (0.1.0-beta.6)

| 영역 | 상태 | 비고 |
|---|---|---|
| P0 환경·Aside 계약 수집 | 완료 | docs/evidence |
| P1 파일 Core | 완료 | 목록·검색·읽기·생성·해시 패치·백업·영수증·경로 보안 |
| P2 승인·명령 | 완료 | 30분 TTL, canonical scope, job/wait/cancel, taskkill /T 트리 종료 |
| P3 Aside 브라우저 | 완료 | 고정 템플릿, 스냅샷 신선도, origin 정책, 스크린샷, 업로드(승인)·다운로드 |
| P4 연결·관리 UI | 부분 | OAuth HTTPS + Quick Tunnel + 고정 주소 Worker 중계, 터널 자동 복구, stdio, 127.0.0.1 관리창. 트레이 아이콘·Electron 창은 구현하지 않고 콘솔 창 + 웹 관리창으로 대체 |
| P5 패키징 | 완료(미서명) | 사용자 단위 설치 파일, 포터블 ZIP, SHA256SUMS, 번들 Node 24.18.0 |
| P6 전환 검증 | 부분 | Secure MCP Tunnel 커넥터 등록과 ChatGPT 읽기 도구 호출 확인. 브라우저·쓰기 도구와 GPT-chat connect를 끈 상태의 사용은 확인 필요 |

작업지시서와 다르게 구현한 점

- `session_open`/`session_status` 대신 모든 도구가 `projectId`를 직접 받습니다. 대화 간 격리는 보장하지 않으며, 모든 연결은 같은 소유자(PC 사용자) 범위에서 동작합니다.
- `browser_screenshot`, `browser_download`를 추가해 도구는 21개입니다.
- 영속 저장소는 SQLite가 아닌 원자적 JSON 파일입니다.
- 코드 서명이 없습니다.

E24 파일·브라우저 20회 반복과 1시간 연속 운영 측정은 통과했습니다. 근거: `docs/evidence/e2e-stability.json`.

남은 작업

- 트레이 아이콘, 부팅 자동 실행 선택
- ChatGPT 경유 브라우저 도구 호출 확인. 쓰기 도구는 현재 Pro 플랜의 제한 가능성 확인 필요
