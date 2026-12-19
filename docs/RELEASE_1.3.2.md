# Connect to Aside 1.3.2

Aside CLI 2.26.1213 이후 버전에서 막힌 브라우저 도구와 스크린샷 복구.

- 브라우저 연결: 새 CLI의 `repl` 입력 형식(`code`의 `minLength: 1`, 선택 항목이 된 `title`)을 호환 형식으로 판정. 이전에는 모든 브라우저 요청이 `BROWSER_BLOCKED`로 실패.
- 빈 요청 차단: `title`이나 `code`가 빈 요청은 Aside에 보내지 않고 실패 처리.
- 스크린샷: 새 CLI가 `Aside.controlTab`을 거부하면 `focusTab`으로 탭을 보여 준 뒤 캡처하고 원래 탭을 다시 보여 줌. 화면 캡처 형식은 Aside가 반환한 JPEG 그대로 전달.

## 원인

| 증상 | 원인 |
|---|---|
| 모든 브라우저 도구 `BROWSER_BLOCKED` | 1.3.1의 형식 검사가 `minLength` 값 0만 허용. 새 CLI는 `code`에 1 지정 |
| `browser_screenshot` 실패 | 새 CLI가 `Aside.controlTab` 호출을 "Browser protocol methods are private"로 거부 |
| 탭을 보여 주지 않으면 캡처 시간 초과 | 백그라운드 탭의 화면 캡처 10회 중 약 5회 시간 초과(2.26.1218.1125 실측). `Page.bringToFront`는 창의 탭을 바꾸지 못함 |

## 검증

- TypeScript 빌드, 단위·통합 시험 통과. 상세 결과는 [시험 기록](TEST_REPORT.md) 참조.
- 실제 Aside CLI 2.26.1218.1125: 브라우저 기능 시험 26/26, 연속 캡처 19/19 통과. 시험 뒤 사용자가 보던 탭이 다시 활성 상태이고 시험 탭이 남지 않음.

## 설치

Windows 설치 파일: `connect-to-aside-setup-1.3.2.exe`. 이동 설치 파일: `connect-to-aside-1.3.2-windows-x64.zip`.

1.3.1은 GitLab과 GitHub 릴리스를 함께 조회하므로 자동 업데이트로 1.3.2를 받을 수 있음.
