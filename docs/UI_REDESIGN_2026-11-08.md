# KOREA MONITOR 디자인 적용 기록

## 결과

Connect to Aside 관리 페이지와 Windows 프로그램 UI 소스 수정 및 검증 완료. 로컬 설치본 교체는 자동 승인 검토의 정책 차단으로 미실행. 검증된 실행 파일과 로컬 업데이트 도구 준비. GitLab 릴리스 발행 없음.

## 참고 요소와 적용

참고 사이트: [KOREA MONITOR](https://koreamonitor.nangman.cloud/). 2026-11-08 실제 화면·computed style 확인.

| 요소 | 확인 값 | 적용 |
|---|---|---|
| 배경·패널 | #0a0a0b, #131316 | 웹과 Windows 공통 역할 색상 |
| 강조 | #22d3ee, 강조 위 글자 #06282e | 연결 관련 주요 버튼 |
| 상태 | #34d399 | 정상 상태 문구와 점 |
| 패널 | 약 16.8px 반경, 얇은 경계 | 웹 16px, Windows native 사각 경계 |
| 간격 | 화면 16/24px, 패널 사이 12px | 웹 2열 작업·설정 배치, 모바일 1열 |
| 글자 | Pretendard 계열, 조밀한 제목 | 설치 글꼴 사용, 권한 설명은 13~14px로 확대 |

밝은 테마는 원본에 없어 별도 대응 팔레트 구성. 웹은 선택 저장, Windows 테마 전환은 현재 창에 적용. 로고·지도·뉴스·동영상 복제 없음. 기존 권한 안내·입력·승인·설정 기능 유지.

## 검증

| 검사 | 상태 | 근거 |
|---|---|---|
| 빌드·회귀 | pass | TypeScript 빌드, 14개 파일 252/252 |
| Windows 회귀 | pass | 실제 C# 컴파일, 상태 분류·연결 버튼·이동 설치·설정 보존 시험 |
| 웹 화면 | pass | 390·1440·1920px, 두 테마의 전체 화면 6개. 가로 넘침 없음 |
| 320px 재배치 | pass | 글자·단어·문단 간격 확대 후 가로 넘침 없음 |
| 웹 조작 | pass | 키보드 테마 전환·재접속 후 유지, 브라우저 바로가기, 주소 저장·갱신 중 미저장 입력 보존, 프로필 목록 조회 |
| 오류·대기 | pass | 시험 응답으로 점검 버튼 비활성·진행 문구·오류 안내·버튼 재활성 확인 |
| 포커스·동작 줄이기 | pass | 키보드 포커스 테두리, reduced-motion에서 전환 시간 0초, 문서 단일 세로 스크롤 |
| 대비 검사 | pass | 실제 브라우저 snapshot에 detect SDK 적용, 390·1440px 두 테마에서 대비 오류 0건 |
| Windows 화면 | pass | 실제 WinForms Control 렌더, 두 테마·최소 크기·150% 기하 확대, 테마 버튼 동작과 포커스 |
| 실기기 DPI 변경 | not-run | Windows 디스플레이 배율 자체는 변경하지 않음 |
| 설치본 교체 | blocked | 자동 승인 검토에서 교체·재시작 명령 거절. 기존 설치본 유지 |
| Lighthouse·전체 WCAG | not-run | 부분 검사를 전체 인증으로 해석하지 않음 |

자동 검사 원본: [detect-results.json](evidence/koreamonitor-design-2026-11-08/detect-results.json). 데스크톱 열 높이 경고 2건은 긴 작업 영역과 짧은 설정 열을 구분하는 `main-with-rail` 설계에 해당. 패널 내부 세로 스크롤을 만들지 않고 문서 스크롤 유지. script-error 수집 안내는 별도 reload 오류 감시로 보완했으며 pageerror 0건 확인. 기본 검사 실행기의 구문 오류로 SDK의 snapshot 수집·검사를 실제 Playwright 브라우저에서 실행.

기존 Windows 화면은 밝은 테마만 지원. 최초 숨김 창 캡처가 비어 있어 비교 증거에서 제외하고, 보관한 변경 전 소스를 터널 실행 없는 시험 창으로 다시 렌더. 변경 후 최소 창에서는 세로 스크롤로 설정에 접근. 150% 시험은 기하 확대이며 실제 DPI 시험과 구분.

## 화면 증거

- [웹 변경 전](evidence/koreamonitor-design-2026-11-08/admin-1440-dark-before.png), [웹 변경 후](evidence/koreamonitor-design-2026-11-08/admin-1440-dark-after.png)
- [모바일](evidence/koreamonitor-design-2026-11-08/admin-390-dark-after.png), [밝은 테마](evidence/koreamonitor-design-2026-11-08/admin-1440-light-after.png)
- [Windows 변경 전](evidence/koreamonitor-design-2026-11-08/native-light-before.png), [Windows 변경 후](evidence/koreamonitor-design-2026-11-08/native-dark-after.png)
- [최소 크기](evidence/koreamonitor-design-2026-11-08/native-dark-after-minimum.png), [오류 상태](evidence/koreamonitor-design-2026-11-08/admin-error-state.png)

## 로컬 설치 적용

1. 준비된 `ConnectToAside-UI-2026-11-08.zip` 압축 해제.
2. 진행 중인 Aside 연결 작업 종료 후 트레이 메뉴에서 **완전히 종료** 선택.
3. 압축을 푼 폴더의 `Apply-LocalUiUpdate.cmd` 실행.
4. 완료 후 `http://127.0.0.1:47901/` 새로 고침. 트레이에서 창 열기.

업데이트 도구는 실행 중인 설치본이 있으면 중단. 1.2.6 및 의존성 일치·파일 SHA-256 검사 후 실행 파일과 `app/dist/*.js`만 교체. 교체 전 프로그램 코드 백업, 실패 시 변경 파일 복원. 사용자 설정·인증 정보 복사 없음. 프로젝트 버전은 1.2.6 유지.
