# Connect to Aside 1.3.4

터널이 꺼졌을 때 Windows 앱이 자동으로 다시 연결하도록 수정.

## 증상

- ChatGPT의 Connect to Aside 호출이 `McpServerError: Connection timed out.`으로 약 5분간 실패한 뒤 `McpServerError: Session terminated`로 계속 실패.
- 브라우저 도구뿐 아니라 `runtime_status`처럼 브라우저를 쓰지 않는 도구도 같은 오류로 실패.

## 원인

| 순서 | 확인 내용 |
|---|---|
| 1 | 2026-12-26 01:18:02 브리지가 `browser_act` 성공을 감사 기록에 남긴 0.26초 뒤 ChatGPT 쪽은 `-32603 Internal error` 수신 |
| 2 | 이후 약 5분간 20초 시간 초과 반복, 01:23부터 `Session terminated` |
| 3 | tunnel-client는 stdio 브리지가 끝나면 함께 종료됨. 설치본에서 브리지 프로세스만 종료해 재현했고, 8초 안에 tunnel-client와 실행 스크립트가 모두 종료됨. 원격 호출은 같은 순서로 실패 |
| 4 | Windows 앱은 터널 종료 때 상태 표시만 바꾸고 다시 시작하지 않음. 10:16과 11:20 확인 때 모두 tunnel-client와 브리지 프로세스가 없었음 |
| 5 | tunnel-client와 브리지 출력은 보관하지 않아 01:18 브리지 종료의 직접 원인은 남아 있지 않음 |

Aside 업데이트는 직접 원인이 아님. 2026-12-24 21:28 CLI 2.26.1224.1830 설치 뒤에도 26일 01:18까지 브라우저 작업이 성공했고, 데몬 2.26.1226.109 설치는 연결이 끊긴 뒤인 02:01. 새 CLI의 `repl` 입력 형식은 1.3.3 검증 기준과 같고, 설치본 브리지로 `browser_tabs` 호출이 성공함.

## 변경

- Windows 앱: 예상하지 않은 터널 종료 뒤 5초·15초·30초·60초, 이후 5분 간격으로 다시 연결. **연결 끄기**, 앱 종료, 업데이트 설치 중에는 다시 시작하지 않음.
- Windows 앱: tunnel-client 출력과 시작·종료·재시작 기록을 `%USERPROFILE%\.connect-to-aside\logs\tunnel-YYYY-MM-DD.log`에 저장. 키·토큰·인증 값은 `<hidden>`으로 기록.
- 브리지: 시작·종료 사유·종료 코드·처리되지 않은 예외를 `logs\bridge-YYYY-MM-DD.jsonl`에 기록. 처리되지 않은 Promise 거부로는 종료하지 않음.

## 남은 한계

- 01:18 브리지 종료의 직접 원인은 미확인. 같은 종료가 다시 생기면 위 두 로그에 종료 사유가 남음.
- 재연결 전까지 진행 중이던 요청은 실패함. 브라우저 동작 결과가 불확실하면 `browser_observe`로 화면을 확인한 뒤 다시 요청해야 함.

## 검증

상세 결과는 [시험 기록](TEST_REPORT.md) 참조.

## 설치

Windows 설치 파일: `connect-to-aside-setup-1.3.4.exe`. 이동 설치 파일: `connect-to-aside-1.3.4-windows-x64.zip`. 1.3.1 이후 버전은 자동 업데이트로 설치됨.
