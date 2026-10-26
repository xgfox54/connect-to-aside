export const ADMIN_PAGE = String.raw`<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Connect to Aside 관리</title>
<link rel="icon" type="image/png" href="/icon.png">
<script>/* iron-laws: ignore[AI-109] theme preference only, not an access decision */ document.documentElement.dataset.theme = localStorage.getItem("cta_admin_theme") === "dark" ? "dark" : "light";</script>
<style>
:root{color-scheme:light;--blue:#0173bc;--orange:#f18101;--green:#00a074;--ink:#1c2733;--muted:#51606f;--line:#d8dee5;--bg:#f6f8fa;--surface:#fff;--field:#fff;--primary-ink:#fff;--good-ink:#006b4e;--warn-ink:#9a5200;--danger:#c62828}
:root[data-theme="dark"]{color-scheme:dark;--blue:#79c2f3;--orange:#f5b66c;--green:#57cba8;--ink:#e7edf4;--muted:#aebdcb;--line:#3b4b5a;--bg:#111820;--surface:#1c2732;--field:#14202b;--primary-ink:#0a2638;--good-ink:#8ce1c7;--warn-ink:#ffd08a;--danger:#ff9b9b}
*{box-sizing:border-box}body{margin:0;font-family:"Malgun Gothic",system-ui,sans-serif;color:var(--ink);background:var(--bg);line-height:1.5;word-break:keep-all;overflow-wrap:anywhere}
header{background:var(--surface);border-bottom:1px solid var(--line);padding:14px 24px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
h1{font-size:19px;margin:0}.logo{display:block;border-radius:8px;flex:none}h2{font-size:16px;margin:0 0 10px}main{max-width:1100px;margin:0 auto;padding:18px 24px;display:grid;grid-template-columns:minmax(0,1fr);gap:16px}
section{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:16px}
.pill{display:inline-block;border-radius:999px;padding:2px 10px;font-size:13px;border:1px solid var(--line)}
.ok{border-color:var(--green);color:var(--good-ink)}.warn{border-color:var(--orange);color:var(--warn-ink)}.bad{border-color:var(--danger);color:var(--danger)}
#projects th:first-child,#projects td:first-child{min-width:110px}
table{width:100%;min-width:680px;border-collapse:collapse;font-size:14px}td,th{border-top:1px solid var(--line);padding:8px 6px;text-align:left;vertical-align:top}th{color:var(--muted);font-weight:600}
button{font:inherit;white-space:nowrap;border-radius:7px;border:1px solid var(--blue);background:var(--field);color:var(--blue);padding:5px 12px;cursor:pointer}
button.primary{background:var(--blue);color:var(--primary-ink)}button.danger{border-color:var(--danger);color:var(--danger)}button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:3px solid var(--orange);outline-offset:1px}
input,select,textarea{font:inherit;padding:5px 8px;border:1px solid var(--line);border-radius:6px;background:var(--field);color:var(--ink)}input::placeholder,textarea::placeholder{color:var(--muted)}
#localAddressField{width:100%}#bAddresses{display:block;width:100%;resize:vertical}
code,.mono{font-family:Consolas,monospace;font-size:13px;word-break:break-all}.muted{color:var(--muted);font-size:13px}.code{font:700 22px Consolas,monospace;letter-spacing:3px;color:var(--blue)}.nowrap{white-space:nowrap}
button:disabled{opacity:.6;cursor:wait}label{max-width:100%}input,select{max-width:100%}#projects,#approvals,#ops,#oauth{overflow-x:auto}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.empty{color:var(--muted)}#msg{min-height:1.5em}
</style></head><body>
<header><img src="/icon.png" alt="" width="36" height="36" class="logo"><h1>Connect to Aside</h1><span id="mode" class="pill">ChatGPT와 내 PC 연결</span><span id="conn" class="pill">연결 방식 확인 중</span><span id="browser" class="pill">브라우저 확인 중</span>
<span style="flex:1"></span><button id="theme" type="button" aria-pressed="false">어두운 화면</button><button id="stop" class="danger">새 작업 잠시 멈추기</button><button id="cancelJobs" class="danger">실행 중인 명령 중단</button></header>
<main>
<p id="msg" role="status" aria-live="polite"></p>
<section aria-labelledby="h-startup"><h2 id="h-startup">PC를 켤 때 자동 실행</h2>
<form id="startupForm" class="row"><label><input id="startupEnabled" type="checkbox" disabled> Windows 시작 시 자동 실행</label><button id="startupSave" class="primary" disabled>설정 저장</button><span id="startupState" class="pill">확인 중</span></form>
<p class="muted" id="startupHelp">체크하면 Windows에 로그인할 때 프로그램이 자동으로 켜집니다. 창은 작업 표시줄 오른쪽 아래 아이콘으로 숨겨지고, ChatGPT 연결을 준비합니다. 이 옵션을 꺼도 지금 실행 중인 프로그램은 종료되지 않습니다.</p></section>
<section aria-labelledby="h-update"><h2 id="h-update">자동 업데이트</h2>
<form id="updateForm" class="row"><label><input id="updateEnabled" type="checkbox" disabled> 새 버전이 나오면 자동으로 업데이트</label><button id="updateSave" class="primary" disabled>설정 저장</button><span id="updateState" class="pill">확인 중</span></form>
<p class="muted">체크하면 프로그램이 켜져 있는 동안 6시간마다 GitLab에 새 버전이 올라왔는지 확인하고, 있으면 받아서 설치합니다. 받은 파일이 손상되거나 바뀌지 않았는지 확인한 뒤에만 설치합니다. ChatGPT가 명령을 실행 중이거나 내 확인을 기다리는 작업이 있으면 끝난 뒤 설치합니다. 설치하는 동안 1분 정도 연결이 끊겼다가 다시 연결되며, 작업 폴더와 연결 설정은 그대로 유지됩니다.</p>
<p class="muted" id="updateInfo"></p></section>
<section aria-labelledby="h-connection"><h2 id="h-connection">ChatGPT의 PC 작업 허용</h2>
<div class="row"><span id="toolAccess" class="pill">확인 중</span><button id="connection" type="button" disabled>확인 중</button></div>
<p class="muted">허용하면 ChatGPT가 아래에 정한 범위에서 파일을 다루고, 명령을 실행하고, 브라우저를 사용할 수 있습니다. 차단하면 새 요청을 받지 않고 기다리던 승인도 취소합니다. 이 선택은 프로그램을 다시 켜도 유지됩니다. 이미 실행 중인 명령은 위의 ‘실행 중인 명령 중단’으로 멈추세요. 연결 프로그램을 끄려면 오른쪽 아래 아이콘 메뉴의 ‘연결 끄기’를 누르세요.</p>
<p class="muted">‘새 작업 잠시 멈추기’는 파일을 바꾸거나 명령·브라우저 조작을 시작하는 일을 멈춥니다. 파일 읽기와 상태 확인은 가능합니다.</p></section>
<section aria-labelledby="h-oauth"><h2 id="h-oauth">ChatGPT 연결 요청</h2><div id="oauth"></div>
<p class="muted" id="connectionHelp">내가 ChatGPT에서 요청한 연결인지 확인하고, 두 화면의 확인 코드가 같을 때만 허용하세요. <span id="url"></span></p>
<div class="row"><span id="clients" class="muted"></span><button id="revoke" class="danger">기존 로그인 연결 해제</button></div></section>
<section aria-labelledby="h-appr"><h2 id="h-appr">내 확인을 기다리는 작업</h2><p class="muted">ChatGPT가 실행 전에 허락을 요청한 작업입니다. 내용을 확인하고 ‘허용’ 또는 ‘거절’을 누르세요. 남은 시간 안에 선택하지 않으면 실행되지 않습니다.</p><div id="approvals"></div></section>
<section aria-labelledby="h-proj"><h2 id="h-proj">ChatGPT가 사용할 폴더</h2><p class="muted">작업할 폴더를 등록하고, 파일을 읽거나 바꿀 수 있는지 선택하세요. ‘명령 실행’은 프로그램 실행·설치 같은 PC 작업을 말합니다. 명령은 내 Windows 계정으로 실행되므로 등록한 폴더 밖에도 영향을 줄 수 있습니다.</p><div id="projects"></div>
<form id="addForm" class="row" style="margin-top:12px"><label>폴더 경로 <input id="root" size="44" required placeholder="C:\Users\...\my-project"></label>
<label>이름 <input id="pname" size="14"></label><label>허용 범위 <select id="preset"><option value="full-access">파일 변경 + 명령 바로 실행</option><option value="full-write">파일 변경 + 명령은 내 확인 후 실행</option><option value="files-only">파일만 변경, 명령 실행 안 함</option><option value="read-only">파일 내용 보기만</option></select></label>
<button class="primary">폴더 등록</button></form><p class="muted">‘비밀번호·키 파일’은 로그인 정보나 API 키 등이 담길 수 있는 파일입니다. 따로 허용하지 않으면 읽기·변경·업로드를 차단합니다. ‘1시간 확인 생략’은 명령 실행 전 확인만 잠시 생략하며, 시간이 끝나면 다시 내 확인을 받습니다.</p></section>
<section aria-labelledby="h-br"><h2 id="h-br">ChatGPT의 Aside 브라우저 사용</h2><p class="muted">Aside 브라우저에서 페이지를 읽고 버튼을 누르는 일을 허용합니다. ‘전송’은 글 게시나 양식 제출, ‘업로드’는 사이트에 파일 올리기를 뜻합니다.</p><form id="brForm" class="row">
<label>허용 범위 <select id="bAccess"><option value="off">사용 안 함</option><option value="observe">페이지 내용 보기만</option><option value="control">조작 허용 (전송·업로드 확인)</option><option value="full">전송·파일 올리기까지 바로 실행</option></select></label>
<label>접속을 허용할 사이트 주소 <input id="bOrigins" size="30" placeholder="https://example.com" aria-describedby="siteHelp"></label>
<label id="localAddressField">이 PC의 접근 허용 주소 목록 <textarea id="bAddresses" rows="3" placeholder="http://127.0.0.1:10100" aria-describedby="portHelp" spellcheck="false"></textarea></label>
<button id="addOpenCodex" type="button">OpenCodex 주소 추가</button><button id="browserSave" type="submit" class="primary">설정 저장</button><span id="browserSaveState" class="muted" role="status" aria-live="polite"></span></form>
<p class="muted" id="siteHelp">사이트 주소는 https://example.com처럼 주소 앞부분만 넣으세요. /로 시작하는 뒷부분은 빼고, 여러 주소는 쉼표로 구분합니다. *를 넣으면 모든 외부 사이트를 허용합니다.</p>
<p class="muted" id="portHelp">한 줄에 주소 하나씩 입력한 뒤 ‘설정 저장’을 누르세요. OpenCodex는 ‘OpenCodex 주소 추가’를 누르면 http://127.0.0.1:10100이 목록에 들어갑니다. 기존처럼 10100 같은 번호만 입력하거나 쉼표로 구분해도 됩니다. 저장하면 같은 번호를 쓰는 localhost·127.0.0.1 등의 이 PC 주소를 허용합니다. 목록에서 주소를 지우고 저장하면 해당 번호의 접근을 차단합니다. Connect to Aside 자체의 관리·연결 주소는 허용할 수 없습니다.</p>
<p class="muted">페이지를 읽으려면 주소를 허용하고 해당 프로그램도 실행해야 합니다. 파일 올리기에는 위의 폴더·파일 권한도 필요합니다. <span class="nowrap">‘조작 허용’은</span> 글 전송과 파일 올리기 전에 내 확인을 받습니다.</p>
<p class="muted" id="bDetail"></p>
<div class="row"><button id="browserProbe" type="button" disabled aria-describedby="probeHelp">브라우저 연결 점검</button><span id="probeState" class="pill" role="status" aria-live="polite">아직 점검하지 않음</span></div>
<p class="muted" id="probeHelp">허용된 탭 목록만 조회합니다. 탭을 열거나 이동·새로고침·클릭·입력하지 않습니다. 성공해도 모든 사이트의 로그인이나 조작 가능 여부를 보장하지 않습니다.</p>
<p class="muted" id="probeDetail"></p><p class="muted" id="browserActivity"></p><p class="muted" id="browserError"></p>
<details><summary>브라우저 실행 통계와 진단 정보</summary><div id="browserStats"></div>
<p class="muted">통계는 이 프로그램의 프로세스 시작 이후 집계입니다. MCP 요청과 내부 REPL 호출은 다른 계층이므로 합산하지 않습니다. 성공은 해당 계층의 응답 검증 완료이며, 실패해도 외부 변경이 없었다는 뜻은 아닙니다. 변경 여부는 최근 작업 기록에서 확인하세요.</p>
<p class="muted" id="browserTools"></p><p class="muted" id="browserCli"></p></details></section>
<section aria-labelledby="h-ops"><h2 id="h-ops">최근 작업 기록</h2><p class="muted">ChatGPT가 요청한 변경 작업과 처리 결과입니다. ‘변경 여부 확인 필요’가 표시되면 실제 파일이나 페이지를 확인한 뒤 다시 요청하세요.</p><div id="ops"></div></section>
</main>
<script>
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
async function api(path, method = "GET", body) {
  const r = await fetch("/api/" + path, { method, headers: { "X-CTA-CSRF": "1", ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 401) {
    // iron-laws: ignore[AI-109] reload throttle timestamp; the server decides access
    const last = Number(sessionStorage.getItem("cta_reauth") || 0);
    if (Date.now() - last > 15000) { sessionStorage.setItem("cta_reauth", String(Date.now())); location.reload(); }
    throw new Error("프로그램이 다시 시작되어 관리 페이지를 새로 엽니다. 계속 보이면 주소창에 http://127.0.0.1:" + location.port + " 을 다시 입력하세요.");
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || j.error || r.status);
  return j;
}
function say(t, bad) { $("msg").textContent = t; $("msg").style.color = bad ? "var(--danger)" : "var(--good-ink)"; }
function renderThemeButton() { const dark = document.documentElement.dataset.theme === "dark"; $("theme").textContent = dark ? "밝은 화면" : "어두운 화면"; $("theme").setAttribute("aria-pressed", String(dark)); }
renderThemeButton();
const left = (iso) => { const s = Math.max(0, Math.round((Date.parse(iso) - Date.now()) / 1000)); return Math.floor(s / 60) + "분 " + (s % 60) + "초"; };
const permLabel = { files: { off: "사용 안 함", read: "내용 보기만", write: "읽기·변경 허용" }, commands: { off: "실행 안 함", approve: "내 확인 후 실행", full: "확인 없이 실행" } };
const browserLabel = { off: "사용 안 함", observe: "내용 보기만", control: "조작 허용", full: "전송까지 바로 실행" };
const browserState = { not_started: "MCP 연결 전", ready: "MCP 연결 확인됨", degraded: "MCP 연결 확인 필요", blocked: "MCP 연결 사용할 수 없음" };
const statusLabel = { running: "실행 중", queued: "차례를 기다리는 중", unknown: "결과 확인 필요", succeeded: "완료", failed: "실패", cancelled: "취소", awaiting_approval: "내 확인을 기다리는 중" };
const effectLabel = { none: "변경 없음", applied: "변경됨", partial: "일부 변경됨", unknown: "변경 여부 확인 필요" };
const toolLabel = { file_create: "파일 만들기", file_write: "파일 만들기", file_patch: "파일 수정", file_write_bytes: "파일 저장", file_mkdir: "폴더 만들기", file_copy: "파일 복사", file_move: "파일 이동", file_delete: "파일 삭제", file_restore: "파일 복원", file_apply: "여러 파일 작업", command: "명령 실행", command_start: "명령 실행", command_input: "명령에 입력 전달", browser_act: "브라우저 조작", browser_act_batch: "브라우저 여러 단계 조작", browser_upload: "사이트에 파일 올리기", browser_download: "사이트에서 파일 받기" };
const projectName = (s, id) => s.projects.find((p) => p.id === id)?.name || id || "-";
const kindLabel = { command: "명령 실행", browser_submit: "브라우저 전송", browser_batch: "브라우저 여러 단계 조작", browser_upload: "파일 업로드", file_delete_permanent: "파일 영구 삭제" };
const approvalSummary = (a) => { const d = a.display; if (a.kind === "command") return "실행할 명령: " + (Array.isArray(d.command) ? d.command.join(" ") : d.command) + " / 작업 위치: " + (d.cwd || "."); if (a.kind === "file_delete_permanent") return "영구 삭제할 파일·폴더: " + (d.delete || []).map((x) => x.path).join(", ") + " (복구할 수 없습니다)"; return "대상: " + (d.page || d.path || "아래 세부 내용 확인"); };
const fullCell = (p) => p.permissions.commandsFullUntil ? "<br><span class='pill warn'>확인 생략 남은 시간 " + left(p.permissions.commandsFullUntil) + "</span> <button data-full='" + p.id + "' data-min='0'>다시 내 확인 받기</button>" : p.permissions.commands === "full" || p.permissions.commands === "off" ? "" : "<br><button data-full='" + p.id + "' data-min='60' title='60분 동안 이 폴더에 요청한 명령을 내 확인 없이 실행합니다. 끝나면 다시 내 확인을 받습니다.'>1시간 확인 생략</button>";
let busy = false, startupDirty = false, updateDirty = false, browserDirty = false;
const browserTime = (iso) => iso ? new Date(iso).toLocaleString() : "기록 없음";
const browserCounts = (c) => "시도 " + c.attempted + " · 성공 " + c.succeeded + " · 실패 " + c.failed + " · 진행 중 " + c.inFlight;
const diagnosisText = (e) => { if (!e) return ""; const d = e.details || e; return "오류 코드 " + e.code + (d.category ? " / " + d.category : "") + " · " + e.message + (d.recovery ? " · 복구 안내: " + d.recovery : ""); };
function renderBrowserDiagnostics(s) {
  const b = s.status.browser, p = b.probe;
  $("bDetail").textContent = "MCP 연결: " + (browserState[b.state] || "상태 확인 필요") + " · 연결·도구 형식 확인 시도 시각: " + browserTime(b.checkedAt) + ". 이 시각은 최근 브라우저 동작 성공 시각이 아닙니다.";
  $("browserActivity").textContent = "최근 실제 성공: " + browserTime(b.lastSuccessAt) + " · 최근 실패: " + browserTime(b.lastFailureAt) + (b.lastSuccessAt ? ". 과거 성공 기록이며 현재 사용 가능 여부는 다시 점검할 수 있습니다." : ". 아직 정상 동작 확인 기록이 없습니다. 연결 점검으로 확인하세요.");
  $("browserError").textContent = b.lastError ? "최근 실패 진단 (" + browserTime(b.lastError.at) + "): " + diagnosisText(b.lastError) : "기록된 브라우저 오류 없음";
  const probing = p.status === "running";
  $("browserProbe").disabled = probing || !s.connectionEnabled || b.access === "off";
  $("browserProbe").textContent = probing ? "브라우저 연결 점검 중…" : "브라우저 연결 점검";
  $("browserProbe").title = !s.connectionEnabled ? "ChatGPT의 PC 작업을 허용한 뒤 점검할 수 있습니다." : b.access === "off" ? "브라우저 사용을 허용한 뒤 점검할 수 있습니다." : "허용된 탭 목록을 조회합니다.";
  $("probeState").textContent = { never: "아직 점검하지 않음", running: "명시적 점검 진행 중", succeeded: "탭 목록 조회 성공", failed: "명시적 점검 실패" }[p.status];
  $("probeState").className = "pill " + (p.status === "succeeded" ? "ok" : p.status === "failed" ? "bad" : "warn");
  $("probeDetail").textContent = "명시적 점검 최근 기록: 시작 " + browserTime(p.startedAt) + " · 완료 " + browserTime(p.completedAt) + (p.status === "succeeded" ? " · 허용된 탭 " + p.visibleTabs + "개 확인" : p.status === "failed" ? " · " + diagnosisText(p.error) : "");
  const requests = s.status.browserRequests, repl = b.replStats;
  const lines = [
    "브라우저 MCP 요청 (집계 시작 " + browserTime(requests.since) + "): " + browserCounts(requests) + " · 승인 대기 " + requests.awaitingApproval + " · 이 중 명시적 진단 요청 " + requests.diagnosticRequests,
    "내부 REPL 호출 (집계 시작 " + browserTime(repl.startedAt) + "): " + browserCounts(repl),
    "내부 REPL 호출 중 진단 점검: " + browserCounts(repl.diagnostic),
    "기존 REPL 호출 시도 카운터 (asideToolCalls.repl): " + (s.status.asideToolCalls.repl ?? 0) + "회. 성공 횟수가 아닙니다. 관리 페이지 점검은 내부 REPL 통계에만 포함됩니다."
  ];
  $("browserStats").innerHTML = lines.map((line) => "<p class='muted'>" + esc(line) + "</p>").join("");
  $("browserTools").textContent = "브라우저 실행 백엔드: " + b.backend + " · Aside 서버가 제공한다고 알린 도구: " + (b.toolsAdvertised.length ? b.toolsAdvertised.join(", ") : "아직 확인하지 않음") + ". 제공 목록은 이 브리지에서 실제 사용한 목록이 아닙니다.";
  const via = { configured: "설정에 지정한 경로", current_link: "현재 버전 폴더 경로", current: "current 폴더 경로", versions: "설치된 최신 버전 폴더 경로", missing: "찾지 못함" }[b.cliResolvedVia] || "확인 전";
  const compat = { verified: "이 버전에서 시험한 형식과 같음", compatible: "선택 항목만 추가되어 그대로 사용 가능" + (b.replOptionalFields.length ? " (추가 항목: " + b.replOptionalFields.join(", ") + ")" : ""), accepted: "accept-schema로 사용자가 승인한 형식" }[b.replCompatibility] || "아직 확인하지 않음";
  const profile = b.profile.profileId ? "프로필 " + b.profile.profileId : b.profile.account ? "계정 " + b.profile.account + "의 기본 프로필" : "Aside 기본 프로필";
  $("browserCli").textContent = "Aside CLI " + (b.serverVersion || "버전 확인 전") + " · 실행 경로: " + via + " · repl 입력 형식: " + compat + " · 사용하는 브라우저 프로필: " + profile;
}
const updateSummary = (u) => {
  if (u.problem) return "현재 버전 " + u.currentVersion + " · 자동 업데이트 설정 파일을 읽지 못했습니다. 원하는 상태로 체크한 뒤 설정 저장을 누르면 다시 만듭니다.";
  const when = u.lastCheckedAt ? "마지막 확인 " + new Date(u.lastCheckedAt).toLocaleString() + " · " : "";
  const v = u.latestVersion || "";
  const text = { up_to_date: "최신 버전을 사용 중입니다.", available: "새 버전 " + v + "이(가) 있습니다.", waiting: "작업이 끝나면 새 버전 " + v + "을(를) 설치합니다.", installing: "새 버전 " + v + " 설치를 시작했습니다.", verified: "새 버전 " + v + " 파일을 확인했습니다.", failed: "확인하지 못했습니다. 다음 확인 때 다시 시도합니다." }[u.lastResult];
  return "현재 버전 " + u.currentVersion + (text ? " · " + when + text : u.enabled ? " · 곧 새 버전을 확인합니다." : "");
};
async function refresh() {
  if (busy) return;
  const y = window.scrollY;
  let s; try { s = await api("state"); } catch (e) { say("상태를 불러오지 못했습니다: " + e.message, true); return; }
  if (busy) return;
  $("startupEnabled").disabled = !s.startup.supported;
  $("startupSave").disabled = !s.startup.supported;
  if (!startupDirty) $("startupEnabled").checked = s.startup.enabled;
  $("startupState").textContent = s.startup.supported ? (s.startup.enabled ? "자동 실행 켜짐" : "자동 실행 꺼짐") : "설치 후 사용 가능";
  $("startupState").className = "pill " + (s.startup.enabled ? "ok" : "warn");
  if (s.startup.message) $("startupHelp").textContent = s.startup.message;
  const u = s.autoUpdate;
  $("updateEnabled").disabled = !u.supported;
  $("updateSave").disabled = !u.supported;
  if (!updateDirty) $("updateEnabled").checked = u.enabled;
  $("updateState").textContent = u.supported ? (u.enabled ? "자동 업데이트 켜짐" : "자동 업데이트 꺼짐") : "설치 후 사용 가능";
  $("updateState").className = "pill " + (u.enabled ? "ok" : "warn");
  $("updateInfo").textContent = updateSummary(u);
  const c = s.status.connection;
  $("conn").textContent = "연결 방식: " + (c.mode === "stdio" ? "OpenAI 보안 연결" : "웹 주소로 연결"); $("conn").className = "pill";
  $("toolAccess").textContent = s.connectionEnabled ? "ChatGPT 작업 허용 중" : "ChatGPT 작업 차단 중";
  $("toolAccess").className = "pill " + (s.connectionEnabled ? "ok" : "bad");
  $("connection").textContent = s.connectionEnabled ? "ChatGPT 작업 차단" : "ChatGPT 작업 허용";
  $("connection").className = s.connectionEnabled ? "danger" : "primary";
  $("connection").dataset.enabled = String(s.connectionEnabled);
  $("connection").disabled = false;
  $("revoke").disabled = c.mode === "stdio";
  $("revoke").title = c.mode === "stdio" ? "OpenAI 보안 연결은 위의 ChatGPT 작업 차단 버튼을 사용하세요." : "로그인 방식으로 연결한 앱은 다시 로그인해야 합니다.";
  $("connectionHelp").firstChild.textContent = c.mode === "stdio" ? "현재는 설치할 때 설정한 OpenAI 보안 연결을 사용합니다. 여기서 확인 코드를 승인할 필요가 없습니다. ChatGPT에서 앱을 선택한 뒤 작업을 요청하세요. " : "내가 ChatGPT에서 요청한 연결인지 확인하고, 두 화면의 확인 코드가 같을 때만 허용하세요. ";
  $("url").innerHTML = c.publicUrl ? "ChatGPT에 등록할 주소: <code>" + esc(c.publicUrl + "/mcp") + "</code>" : "";
  const b = s.status.browser; $("browser").textContent = "브라우저: " + (browserState[b.state] || "상태 확인 필요") + " / " + (browserLabel[b.access] || "권한 확인 필요"); $("browser").className = "pill " + (b.state === "ready" ? "ok" : b.state === "blocked" ? "bad" : "warn");
  $("stop").textContent = s.status.emergencyStop ? "새 작업 다시 허용" : "새 작업 잠시 멈추기";
  const pend = s.oauth.filter((p) => p.status === "pending");
  $("oauth").innerHTML = pend.length ? "<table><tr><th>코드</th><th>요청 앱</th><th>돌아갈 주소</th><th>남은 시간</th><th></th></tr>" + pend.map((p) => "<tr><td class='code'>" + esc(p.userCode) + "</td><td>" + esc(p.clientName) + "</td><td class='mono'>" + esc(new URL(p.redirectUri).host) + "</td><td>" + left(new Date(p.expiresAt).toISOString()) + "</td><td class='row'><button class='primary' data-oauth='" + p.id + "' data-d='approve'>연결 승인</button><button class='danger' data-oauth='" + p.id + "' data-d='deny'>거부</button></td></tr>").join("") + "</table>" : "<p class='empty'>대기 중인 연결 요청이 없습니다.</p>";
  $("clients").textContent = c.mode === "stdio" ? "설치할 때 등록한 연결을 사용 중입니다." : "로그인 방식으로 등록된 앱 " + s.connections.length + "개, 사용 가능한 로그인 연결 " + s.connections.reduce((a, x) => a + x.activeTokens, 0) + "개";
  const ap = s.approvals.filter((a) => a.status === "pending");
  $("approvals").innerHTML = ap.length ? "<table><tr><th>작업</th><th>내용</th><th>작업 폴더</th><th>남은 시간</th><th></th></tr>" + ap.map((a) => "<tr><td>" + esc(kindLabel[a.kind] || "작업 확인") + "</td><td>" + esc(approvalSummary(a)) + "<details><summary>실행할 내용 자세히 보기</summary><code>" + esc(JSON.stringify(a.display)) + "</code></details></td><td>" + esc(projectName(s, a.projectId)) + "</td><td>" + left(a.expiresAt) + "</td><td class='row'><button class='primary' data-appr='" + a.id + "' data-d='approved'>허용</button><button class='danger' data-appr='" + a.id + "' data-d='denied'>거절</button></td></tr>").join("") + "</table>" : "<p class='empty'>내 확인을 기다리는 작업이 없습니다.</p>";
  $("projects").innerHTML = s.projects.length ? "<table><tr><th>폴더 이름</th><th>폴더 위치</th><th>파일 사용</th><th>명령 실행</th><th>비밀번호·키 파일</th><th></th></tr>" + s.projects.map((p) => "<tr><td>" + esc(p.name) + "<br><code>" + esc(p.id) + "</code></td><td class='mono'>" + esc(p.root) + "</td><td><select aria-label='파일 사용 범위' data-proj='" + p.id + "' data-k='files'>" + ["off", "read", "write"].map((v) => "<option value='" + v + "'" + (p.permissions.files === v ? " selected" : "") + ">" + permLabel.files[v] + "</option>").join("") + "</select></td><td><select aria-label='명령 실행 범위' data-proj='" + p.id + "' data-k='commands'>" + ["off", "approve", "full"].map((v) => "<option value='" + v + "'" + (p.permissions.commands === v ? " selected" : "") + ">" + permLabel.commands[v] + "</option>").join("") + "</select>" + fullCell(p) + "</td><td><select aria-label='비밀번호·키 파일 사용' data-proj='" + p.id + "' data-k='allowSensitiveFiles'><option value='false'" + (!p.permissions.allowSensitiveFiles ? " selected" : "") + ">차단</option><option value='true'" + (p.permissions.allowSensitiveFiles ? " selected" : "") + ">허용</option></select></td><td><button class='danger' data-del='" + p.id + "'>등록 해제</button></td></tr>").join("") + "</table>" : "<p class='empty'>등록된 작업 폴더가 없습니다.</p>";
  if (!browserDirty && document.activeElement?.closest("#brForm") == null) { $("bAccess").value = s.browserConfig.access; $("bOrigins").value = s.browserConfig.allowedOrigins.join(","); $("bAddresses").value = s.browserConfig.allowedLoopbackPorts.map((port) => "http://127.0.0.1:" + port).join("\n"); }
  renderBrowserDiagnostics(s);
  $("ops").innerHTML = s.operations.length ? "<table><tr><th>시간</th><th>작업</th><th>작업 폴더</th><th>처리 결과</th><th>실제 변경</th></tr>" + s.operations.map((o) => "<tr><td>" + esc(new Date(o.createdAt).toLocaleString()) + "</td><td title='" + esc(o.tool) + "'>" + esc(toolLabel[o.tool] || "기타 작업") + "</td><td>" + esc(projectName(s, o.projectId)) + "</td><td>" + esc(statusLabel[o.status] || "결과 확인 필요") + (o.error ? " <span class='muted'>문제 코드: " + esc(o.error.code) + "</span>" : "") + "</td><td>" + esc(effectLabel[o.effect] || "변경 여부 확인 필요") + "</td></tr>").join("") + "</table>" : "<p class='empty'>아직 기록된 작업이 없습니다.</p>";
  window.scrollTo(0, y);
}
document.addEventListener("click", async (e) => {
  const t = e.target.closest("button"); if (!t || t.disabled) return;
  if (t.id === "theme") { const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; document.documentElement.dataset.theme = theme; localStorage.setItem("cta_admin_theme", theme); renderThemeButton(); return; }
  if (busy) return;
  busy = true;
  t.disabled = true;
  try {
    if (t.id === "browserProbe") {
      t.textContent = "브라우저 연결 점검 중…";
      $("probeState").textContent = "명시적 점검 진행 중";
      $("probeState").className = "pill warn";
      const r = await api("browser/probe", "POST", {});
      const p = r.browser.probe;
      say(p.status === "succeeded" ? "허용된 탭 목록 조회에 성공했습니다. 사이트 로그인이나 조작 여부는 별도 확인이 필요합니다." : "브라우저 연결 점검 실패: " + diagnosisText(p.error), p.status !== "succeeded");
    }
    else if (t.dataset.oauth) { await api("oauth/" + t.dataset.oauth, "POST", { decision: t.dataset.d }); say(t.dataset.d === "approve" ? "연결을 승인했습니다." : "연결을 거부했습니다."); }
    else if (t.dataset.appr) { await api("approvals/" + t.dataset.appr, "POST", { decision: t.dataset.d }); say(t.dataset.d === "approved" ? "승인했습니다. 작업이 시작됩니다." : "거부했습니다."); }
    else if (t.dataset.del) { if (confirm("목록에서만 제거합니다. 폴더와 파일은 그대로 남습니다.")) { await api("projects/" + t.dataset.del, "DELETE"); say("프로젝트를 목록에서 제거했습니다."); } }
    else if (t.dataset.full) { await api("projects/" + t.dataset.full, "PATCH", { fullMinutes: Number(t.dataset.min) }); say(t.dataset.min === "0" ? "명령 실행 전에 다시 내 확인을 받도록 바꿨습니다." : "60분 동안 이 폴더에 요청한 명령은 확인 없이 실행합니다."); }
    else if (t.id === "connection") { const r = await api("connection", "POST", { enabled: t.dataset.enabled !== "true" }); say(r.connectionEnabled ? "ChatGPT의 PC 작업을 허용했습니다." : "ChatGPT의 새 작업 요청을 차단했습니다. 확인을 기다리던 작업 " + r.cancelledApprovals + "개를 취소했습니다."); }
    else if (t.id === "stop") { const r = await api("emergency", "POST", {}); say(r.emergencyStop ? "새 변경 작업을 잠시 멈췄습니다." : "새 변경 작업을 다시 허용했습니다."); }
    else if (t.id === "cancelJobs") { const r = await api("cancel-jobs", "POST", {}); say("실행 중이던 명령 " + r.cancelled + "개를 취소했습니다."); }
    else if (t.id === "revoke") { if (confirm("로그인 방식으로 연결한 앱의 연결을 해제합니다. 다시 사용하려면 ChatGPT에서 로그인해야 합니다. 해제할까요?")) { const r = await api("revoke-all", "POST", {}); say("로그인 연결 " + r.revoked + "개를 해제했습니다."); } }
  } catch (err) {
    say(err.message, true);
    if (t.id === "browserProbe") { $("probeState").textContent = "점검 요청을 완료하지 못함"; $("probeState").className = "pill bad"; }
  } finally {
    busy = false; t.disabled = false;
    if (t.id === "browserProbe") t.textContent = "브라우저 연결 점검";
    refresh();
  }
});
document.addEventListener("change", async (e) => {
  const s = e.target.closest("select[data-proj]"); if (!s) return;
  const v = s.dataset.k === "allowSensitiveFiles" ? s.value === "true" : s.value;
  try { await api("projects/" + s.dataset.proj, "PATCH", { [s.dataset.k]: v }); say("권한을 저장했습니다."); } catch (err) { say(err.message, true); }
  refresh();
});
$("startupEnabled").addEventListener("change", () => { startupDirty = true; $("startupState").textContent = "저장을 눌러 적용하세요"; });
$("updateEnabled").addEventListener("change", () => { updateDirty = true; $("updateState").textContent = "저장을 눌러 적용하세요"; });
$("updateForm").addEventListener("submit", async (e) => { e.preventDefault(); if (busy) return; busy = true; $("updateSave").disabled = $("updateEnabled").disabled = true; try { const r = await api("auto-update", "POST", { enabled: $("updateEnabled").checked }); updateDirty = false; say(r.enabled ? "자동 업데이트를 켰습니다. 잠시 뒤 새 버전을 확인합니다." : "자동 업데이트를 껐습니다. 새 버전은 GitLab 릴리스에서 직접 받아 설치하세요."); } catch (err) { say(err.message, true); } finally { busy = false; refresh(); } });
$("startupForm").addEventListener("submit", async (e) => { e.preventDefault(); if (busy) return; busy = true; $("startupSave").disabled = $("startupEnabled").disabled = true; try { const r = await api("startup", "POST", { enabled: $("startupEnabled").checked }); startupDirty = false; say(r.enabled ? "Windows에 로그인할 때 자동으로 실행하도록 저장했습니다." : "Windows 자동 실행을 껐습니다. 지금 실행 중인 프로그램은 계속 켜져 있습니다."); } catch (err) { say(err.message, true); } finally { busy = false; refresh(); } });
$("addForm").addEventListener("submit", async (e) => { e.preventDefault(); try { await api("projects", "POST", { root: $("root").value, name: $("pname").value, preset: $("preset").value }); $("root").value = ""; $("pname").value = ""; say("작업 폴더를 등록했습니다."); } catch (err) { say(err.message, true); } refresh(); });
function browserEdited() { browserDirty = true; $("browserSaveState").textContent = "저장을 눌러 적용하세요"; }
$("brForm").addEventListener("input", browserEdited);
$("brForm").addEventListener("change", browserEdited);
$("addOpenCodex").addEventListener("click", () => {
  const addresses = $("bAddresses").value.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);
  if (!addresses.some((address) => { try { return Number(new URL(address).port) === 10100; } catch { return address === "10100"; } })) addresses.push("http://127.0.0.1:10100");
  $("bAddresses").value = addresses.join("\n"); browserEdited(); $("bAddresses").focus();
});
$("brForm").addEventListener("submit", async (e) => {
  e.preventDefault(); if (busy) return; busy = true;
  const fields = Array.from($("brForm").querySelectorAll("input,select,textarea,button")); fields.forEach((field) => { field.disabled = true; });
  try {
    await api("browser", "POST", { access: $("bAccess").value, allowedOrigins: $("bOrigins").value.split(",").map((x) => x.trim()).filter(Boolean), allowedLoopbackAddresses: $("bAddresses").value.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean) });
    browserDirty = false; $("browserSaveState").textContent = "저장됨"; say("브라우저 설정을 저장했습니다. 새 주소 목록을 적용했습니다.");
  } catch (err) { $("browserSaveState").textContent = "주소를 확인한 뒤 다시 저장하세요"; say(err.message, true); }
  finally { fields.forEach((field) => { field.disabled = false; }); busy = false; refresh(); }
});
refresh(); setInterval(refresh, 3000);
</script></body></html>`;

