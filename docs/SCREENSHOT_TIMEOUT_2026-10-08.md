# Aside screenshot/CDP timeout (2026-10-08)

Status: fixed in the working tree, verified against real Aside. Not yet released or installed.

## Cause

Aside creates agent tabs with `chrome.tabs.create({ active: false })` (AsideAgentManager 1.26.1007.1853, `Aside.createAgentTab`).
A background tab stops producing compositor frames, so `Page.captureScreenshot` waits for a frame that never comes and the
bridge reports a timeout after 30 s. The first capture sometimes succeeds from a leftover frame, which made the failure look random.

Toggle proof on owned fixture tabs, 12 alternating viewport/full-page captures per run:

| Tab state before capture | Result |
|---|---|
| Shown with `Aside.controlTab` open (run 1) | 12/12 |
| Left in the background | timeout after 2 captures |
| Shown with `Aside.controlTab` open (run 2) | 12/12 |
| Ordinary tab the user opened in view (old template) | 12/12 |

Earlier workarounds (focus emulation off, lifecycle `active`, repaint, `Page.bringToFront`, visible-size reset) reduced the
failure rate but still timed out; `Page.bringToFront` in Aside only changes the REPL's current page.

## Second problem found while verifying

Showing an agent tab opens Aside's side panel, which narrows the viewport from 1912 to 1392 px about 70-100 ms later.
A full-page capture taken during that resize comes back tiled (the top of the page repeated across the image).

## Fix

`templates.screenshot` now:

1. checks read access for the tab URL,
2. shows the tab with `Aside.controlTab` and refuses to capture unless Aside reports the same target and `created: false`,
3. waits until the viewport size has held for 300 ms (at most 2 s),
4. captures with a 10 s limit and fails with `BROWSER_UNSTABLE` if the size changed during capture,
5. returns the window to the tab the user had active, even when capture fails.

Screenshot artifacts keep the format Aside returns (it re-encodes very tall images as JPEG); `artifact_read` reports the real MIME type.

Visible side effect: the Aside window briefly switches to the agent tab and comes forward for each screenshot (about 1-5 s).

## Verification

- Unit: 195/195 (`npx vitest run`); the new screenshot and artifact tests fail on the previous code.
- `npx tsc -p tsconfig.json`: clean.
- Real bridge over MCP stdio (`scripts/e2e-screenshot.mjs`): 19/19 captures, slowest 4.9 s, viewport 1392x910, full page 1377x2200
  (displayed 1252x2000) with TOP and BOTTOM sections, artifact bytes and MIME identical, scroll position preserved, full-page pixels
  identical from top and bottom scroll positions. Evidence: docs/evidence/screenshot-fixed.json, screenshot-viewport.png, screenshot-full-page.png.
- Existing real Aside E2E (`scripts/e2e-aside.mjs`): 26/26 including E12c screenshot and E12d artifact_read.
- docs/evidence/screenshot-full-page-before.png shows the tiled full-page output from before the resize wait.
