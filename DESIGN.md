# Connect to Aside Admin Design System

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
