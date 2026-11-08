# Connect to Aside Design System

## 2026-11-08 디자인 적용 기준

이 절은 아래 과거 규칙 중 색상·크기·배치를 대체함. 기능·권한·입력 보존 규칙은 유지.
참고: https://koreamonitor.nangman.cloud/ 실제 화면의 computed style, 390/1440px 캡처. 검은 배경, 청록색 강조, 중립색 경계, 조밀한 패널 헤더 적용. 지도·뉴스·브랜드 이미지 복제 없음.

### 공통 토큰

웹 `src/admin/theme.ts`, Windows `MonitorPalette`에 역할별 값 정의. Dark 기본, 기존 웹 light 선택 유지. Windows 테마 전환은 현재 창에 적용.

| 역할 | Dark | Light | 근거 |
|---|---|---|---|
| 배경 | #0a0a0b | #f4f6f7 | Dark 원본 background |
| 패널 | #131316 | #ffffff | Dark 원본 card |
| 보조 면 | #1c1c21 | #e9eef0 | Dark 원본 secondary |
| 본문 | #e8e8ea | #20252b | Dark 원본 foreground |
| 보조 본문 | #a1a1aa | #59636e | 작은 권한 안내 대비를 위해 원본 #8b8b95 조정 |
| 구분선 | #2b2b31 | #d5dce0 | 원본 흰색 8%를 불투명 경계로 정리 |
| 입력 경계 | #71717a | #71818b | 조작 가능한 경계의 대비 확보 |
| 강조 | #22d3ee | #08758a | Dark 원본 primary |
| 강조 위 글자 | #06282e | #ffffff | Dark 원본 primary-foreground |
| 강조 면 | #123036 | #e0f4f7 | hover·선택 상태 |
| 정상 | #34d399 | #08734f | 원본 live green |
| 주의·포커스 | #fbbf24 | #895500 | 상태 문구와 함께 표시 |
| 오류·중단 | #fda4af | #b4233b | 두 테마 가독성 확보 |

원본에는 밝은 테마가 없어 Light 값은 대응 팔레트. 웹 글꼴은 설치된 Pretendard, Segoe UI, Malgun Gothic 순서이며 외부 요청 없음. Windows는 Malgun Gothic. 제품명 22px/700, 패널 제목 17.5px/600, 본문 14px, 보조 안내 13px, 상태 12px. 원본보다 글자 크기 확대. 제품명 자간 0.12em, 본문 line-height 1.6. Windows 제품명 16pt/700, 상태 13pt/700, 본문 10pt. 경로·코드만 Consolas, 변화하는 숫자는 tabular-nums.

### 화면 구성

Layout: 관리 페이지 - 작업 영역과 보조 설정을 구분하는 main-with-rail (https://github.com/changeroa/StyleGallery/blob/main/patterns/split-sidebar/main-with-rail.md); scroll owner: document; 패널 내부 세로 스크롤과 CSS order 사용 금지.
Layout: Windows 프로그램 - 상태와 연결 조작을 먼저 배치하는 stack; scroll owner: form AutoScroll; AutoSize TableLayoutPanel로 텍스트 확대 대응.

웹 최대 폭 1600px, 외곽 16/24px, 패널 간격 12px, 안쪽 20px. 1080px 이상 본문과 360px 보조 열, 이하 한 열. 순서: 연결 허용·연결 요청·승인·폴더·브라우저·기록·프로그램 설정. 패널 반경 16px(원본 16.8px 정리), 버튼 10px, 입력 8px. 그룹 내부 8px, 그룹 사이 16/24px. Windows 640x560, 최소 600x560, 외곽 24px, 그룹 간격 12px. 버튼 최소 높이 44px.

### 구성요소와 필수 기능

주요 행동은 웹의 작업 허용 전환, Windows의 연결 켜기. 정보 우선순위는 연결 상태, 승인 대기, 작업 범위. 다른 저장·조회는 해당 설정 안의 보조 행동.

- 상단: 기존 아이콘·제품명·연결 상태·브라우저 상태·테마. 실제 원격 연결 확인 전 LIVE 표시 금지.
- 바로가기: 연결·폴더·브라우저·기록·프로그램 설정의 실제 anchor. 모바일 줄바꿈.
- 패널: 제목 아래 중립색 1px 구분선, 내부 중첩 카드 없음. 상태는 문구와 점을 함께 표시.
- 버튼: idle/hover/pressed/focus/disabled 크기 유지. 주요 행동만 강조 면, 파괴적 행동은 위험색과 기존 확인 절차 유지.
- 입력: 기존 레이블과 native input/select/textarea 유지. 긴 경로 줄바꿈, 표만 가로 스크롤 허용.
- 웹 필수 내용: 작업 멈추기·명령 중단, 작업 허용, OAuth 승인·연결 해제, 작업 승인·거절, 폴더 경로·이름·권한·명령 확인 생략, 브라우저 범위·주소·프로필·연결 점검·진단, 작업 기록, 자동 실행·업데이트와 모든 설명.
- Windows 필수 내용: 상태·상세 안내, 연결 켜기·끄기, 관리 페이지 열기, 자동 실행·업데이트·설명, 기존 트레이 메뉴. 창 닫기·최소화·재시작 동작 유지.

### 동작·표면·검증

원본의 150ms hover 색상 전환 적용. 크기 애니메이션 없음. reduced-motion 즉시 전환. 점멸·자동 스크롤·장식용 수치 없음. 원본 blur·glow는 겹치는 콘텐츠가 없는 관리 화면에 적용하지 않음. 경계와 면으로 구분, 그림자·그라데이션 없음.

기존 3초 갱신·저장 전 입력·권한 handler 유지. 웹은 390/1440/1920px 두 테마, 320px reflow, 텍스트 간격 확대·긴 이름·빈 목록·오류 상태 확인. Windows 실제 Control 렌더와 좁은 창·확대 배율 확인. 전체 WCAG 인증이 아닌 대비·포커스·키보드·타깃별 확인 결과 기록.

| ID | 변경 전 차이 | 수정 | 증거 |
|---|---|---|---|
| G1 | 연결보다 자동 실행이 먼저 표시 | 연결·승인 우선 | 같은 데이터 전후 캡처 |
| G2 | 모든 버튼의 강조 정도가 비슷함 | 주요 행동과 보조 행동 구분 | 상태별 버튼 캡처 |
| G3 | 참고 사이트와 배경·패널·간격 불일치 | 공통 토큰 적용 | computed style·화면 대조 |
| G4 | Windows 절대 좌표 배치 | AutoSize 레이아웃 | native 크기·렌더 검사 |
| G5 | 모바일 긴 권한 안내 밀집 | 한 열·줄바꿈·간격 확보 | reflow·텍스트 확대 검사 |

G1~G5 증거와 판정: [디자인 적용 기록](docs/UI_REDESIGN_2026-11-08.md). Windows는 native 사각 패널 사용. 150% 기하 확대 렌더 확인, 실기기 DPI 변경 미검증. 데스크톱 열 높이 차이는 문서 스크롤을 사용하는 작업 영역·설정 열 설계에 해당.

## 이전 디자인 기록

## 1. Atmosphere & Identity
Existing Korean local administration surface: compact bordered cards, explicit permissions and textual status. This improvement preserves the shipped page's visual language; new controls reuse existing primitives.

## 2. Color
All values are CSS custom properties in src/admin/page.ts.

| Token | Light | Dark | Role |
|---|---|---|---|
| --blue | #0173bc | #79c2f3 | interactive accent |
| --orange | #f18101 | #f5b66c | focus/warning border |
| --green | #00a074 | #57cba8 | success border |
| --ink | #1c2733 | #e7edf4 | primary text |
| --muted | #51606f | #aebdcb | secondary text |
| --line | #d8dee5 | #3b4b5a | separators |
| --bg | #f6f8fa | #111820 | page |
| --surface | #fff | #1c2732 | cards |
| --field | #fff | #14202b | fields |
| --primary-ink | #fff | #0a2638 | primary button text |
| --good-ink | #006b4e | #8ce1c7 | success text |
| --warn-ink | #9a5200 | #ffd08a | warning text |
| --danger | #c62828 | #ff9b9b | stopping/removing/error |

## 3. Typography
Malgun Gothic / system-ui for Korean text; Consolas monospace for IDs and paths. H1 19px, H2 16px, body browser default 16px, tables 14px, metadata/pills 13px. Line-height 1.5. No remote fonts.

## 4. Spacing & Layout
One document scroll owner. Main maximum width 1100px; page inset 24px, vertical inset 18px, card gap/padding 16px. Header padding 14px 24px with wrapping cluster gap 16px. Row clusters wrap with gap 8px. Form labels and fields must fit their container; data tables use a 680px minimum width and scroll inside their section, never widen the document. Grid tracks use minmax(0,1fr). Korean phrases use keep-all; unbroken paths may break anywhere.

## 5. Components
- Browser profile selection: existing labelled select, wrapping row and explicit save button. Disable controls during list/save requests; preserve unsaved choices across polling and failures. Display connected and installed CLI versions separately. Announce list/save results through a polite live region. Connection changes require a fresh page observation.
- Card: section + labelled H2 + content; border 1px, radius 10px. Empty state uses .empty.
- Button: base outline, .primary filled, .danger for revoke/stop. Padding 5px 12px, radius 7px. Native keyboard activation; 3px orange focus outline. Disabled state uses native disabled, opacity .6 and wait cursor while a request runs.
- Status pill: .pill plus .ok/.warn/.bad, 2px 10px padding, 13px text. Every status has a textual label; color alone conveys nothing.
- Form field: labelled input/select, 5px 8px padding, radius 6px. Focus visible.
- Local browser addresses: full-width labelled textarea using the form-field tokens and focus ring. One URL per line; the OpenCodex shortcut appends http://127.0.0.1:10100 without saving. The explicit browser save button applies the complete list. Preserve unsaved browser fields across polling and failed saves. Explain that grants apply to a local port, including localhost and 127.0.0.1 spellings; the bridge's own ports remain blocked.
- Feedback: #msg role=status with aria-live=polite, reserves 1.5em.
- Connection control reuses card, row, button and pill. Enabled means tools permitted; it must never claim that remote authentication or a ChatGPT call succeeded. Off blocks new calls and cancels pending approvals, but does not undo in-flight operations.
- Startup setting reuses a labelled native checkbox and an explicit save button. Read Windows registration as the source of truth; keep an unsaved choice while polling. Explain that startup runs after Windows login, with the window hidden in the tray. No administrator privileges. Unsupported source-only launches show an explanation and disabled controls.
- Automatic update setting uses the same checkbox and save pattern. The settings file is the source of truth for the tray, program window and admin page. Show the installed version and the last check result in plain words; never imply an update succeeded before the new version reports itself.
- Use everyday Korean for permissions and status. Explain technical address formats with examples; keep protocol codes only in secondary troubleshooting details. Each control explains its actual effect without implying a successful remote connection.
- Browser diagnostics reuse the browser card, wrapping row, native button, text status pill and muted paragraphs. MCP readiness and checkedAt describe connection/tool-schema check attempts; they never imply a validated browser operation. Show lastSuccessAt and lastFailureAt separately, with missing success labelled as unconfirmed rather than failed. Historical success never implies current availability. Keep quoted Korean permission labels with their attached particle using the reusable .nowrap text utility.
- The explicit browser probe has never/running/succeeded/failed states, start/completion times and a tabs-only scope statement. Disable its button while running or browser/connection permission is off. Announce the result in a polite live region. Display only the sanitized error code/category/message/recovery supplied by the server using textContent.
- Browser statistics use a disclosure with ordinary text rows, so long diagnostics wrap at narrow widths. Label the process-start aggregation period, MCP request counts and internal REPL call counts separately. REPL attempts retain the legacy counter meaning; diagnostic calls are a labelled subset. Offered Aside tools are explicitly distinguished from the aside_repl execution backend. Failure counts do not establish whether an external effect happened.

## 6. Motion & Interaction
No animation. Poll state every 3 seconds except while a local request is busy. Keep focused form values. Theme persists in localStorage. Connection switch uses an explicit boolean and is disabled while saving; completed request refreshes the authoritative state.
Automatic polling reads cached browser state only. The browser probe runs solely on an explicit button click and disables duplicate submission until completion; it never navigates, reloads, clicks or enters text. Existing operational controls and their theme tokens remain the visual reference.

## 7. Depth & Surface
Existing borders-only hierarchy, --surface against --bg. No new shadows, gradients, imagery or icon dependencies.

## 8. Accessibility Constraints & Accepted Debt
Native keyboard-operable controls, visible focus and labelled fields. Validate 375/768/1280px in light/dark modes. Operational status distinctions are always written in Korean. Dense tables retain a local horizontal scroll area at narrow widths. Existing small metadata text is retained; no newly accepted visual debt.
