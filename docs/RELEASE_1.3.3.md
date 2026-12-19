# Connect to Aside 1.3.3

스크린샷 없이 화면 배치를 확인하는 `browser_layout` 도구 추가.

- 결과: 화면·문서 크기, 가로 넘침, 요소별 태그·역할·이름·위치·크기, 화면 안 여부, 표시 여부, 가린 요소, 색, 글자 크기, 명암비.
- 문제 표시: `covered`(다른 요소에 가려짐), `zero_size`, `outside_viewport_width`, `broken_image`, `clipped_text`, `low_contrast`(명암비 3 미만).
- 동작: DOM에서 읽으므로 탭을 앞으로 가져오지 않음. Aside 창과 사용자가 보던 탭 유지. 입력칸 값은 읽지 않음.
- 범위: 그림·그래프·캔버스 내용, 글꼴 표시 오류처럼 실제 화면을 봐야 하는 확인은 기존 `browser_screenshot` 사용.
- `browser_screenshot` 설명의 반환 형식을 실제 동작(Aside CLI 2.26은 JPEG)에 맞게 수정.

## 검증

상세 결과는 [시험 기록](TEST_REPORT.md) 참조.

## 설치

Windows 설치 파일: `connect-to-aside-setup-1.3.3.exe`. 이동 설치 파일: `connect-to-aside-1.3.3-windows-x64.zip`. 1.3.1 이후 버전은 자동 업데이트로 설치됨.

새 도구는 ChatGPT 앱 설정에서 도구 목록을 새로고침한 뒤 새 대화에서 사용 가능.
