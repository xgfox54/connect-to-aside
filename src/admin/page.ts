export const ADMIN_PAGE = String.raw`<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Connect to Aside 관리</title>
<link rel="icon" type="image/png" href="/icon.png">
<script>document.documentElement.dataset.theme = localStorage.getItem("cta_admin_theme") === "dark" ? "dark" : "light";</script>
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
button.primary{background:var(--blue);color:var(--primary-ink)}button.danger{border-color:var(--danger);color:var(--danger)}button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid var(--orange);outline-offset:1px}
input,select{font:inherit;padding:5px 8px;border:1px solid var(--line);border-radius:6px;background:var(--field);color:var(--ink)}input::placeholder{color:var(--muted)}
code,.mono{font-family:Consolas,monospace;font-size:13px;word-break:break-all}.muted{color:var(--muted);font-size:13px}.code{font:700 22px Consolas,monospace;letter-spacing:3px;color:var(--blue)}
button:disabled{opacity:.6;cursor:wait}label{max-width:100%}input,select{max-width:100%}#projects,#approvals,#ops,#oauth{overflow-x:auto}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.empty{color:var(--muted)}#msg{min-height:1.5em}
</style></head><body>
<header><img src="/icon.png" alt="" width="36" height="36" class="logo"><h1>Connect to Aside</h1><span id="mode" class="pill">웹 ChatGPT 직접 실행 모드</span><span id="conn" class="pill">연결 확인 중</span><span id="browser" class="pill">브라우저 확인 중</span>
<span style="flex:1"></span><button id="theme" type="button" aria-pressed="false">다크 모드</button><button id="stop" class="danger">모든 신규 변경 중지</button><button id="cancelJobs" class="danger">실행 중 명령 취소</button></header>
<main>
<p id="msg" role="status" aria-live="polite"></p>
<section aria-labelledby="h-connection"><h2 id="h-connection">GPT 도구 연결</h2>
<div class="row"><span id="toolAccess" class="pill">확인 중</span><button id="connection" type="button" disabled>확인 중</button></div>
<p class="muted">끄면 Secure Tunnel·OAuth 방식 모두 새 도구 호출을 차단하고 승인 대기를 취소합니다. 설정은 재시작 후에도 유지됩니다. 실행 중인 명령은 위의 ‘실행 중 명령 취소’로 중단하세요. 터널 자체를 종료하려면 트레이의 ‘연결 끄기’를 사용하세요.</p></section>
<section aria-labelledby="h-oauth"><h2 id="h-oauth">ChatGPT 연결 요청</h2><div id="oauth"></div>
<p class="muted">ChatGPT 화면에 표시된 코드와 같을 때만 승인하세요. <span id="url"></span></p>
<div class="row"><span id="clients" class="muted"></span><button id="revoke" class="danger">OAuth 토큰 폐기</button></div></section>
<section aria-labelledby="h-appr"><h2 id="h-appr">승인 대기 (최신순)</h2><div id="approvals"></div></section>
<section aria-labelledby="h-proj"><h2 id="h-proj">프로젝트와 권한</h2><div id="projects"></div>
<form id="addForm" class="row" style="margin-top:12px"><label>폴더 경로 <input id="root" size="44" required placeholder="C:\Users\...\my-project"></label>
<label>이름 <input id="pname" size="14"></label><label>권한 <select id="preset"><option value="full-access">전체 액세스 (파일 쓰기 + 명령 즉시 실행)</option><option value="full-write">파일 쓰기 + 명령 승인 후 실행</option><option value="files-only">파일만 쓰기</option><option value="read-only">읽기 전용</option></select></label>
<button class="primary">추가</button></form></section>
<section aria-labelledby="h-br"><h2 id="h-br">Aside 브라우저</h2><form id="brForm" class="row">
<label>권한 <select id="bAccess"><option value="off">끔</option><option value="observe">관찰만</option><option value="control">조작 (전송·업로드는 승인)</option><option value="full">전체 (전송·업로드 승인 없음)</option></select></label>
<label>허용 origin (쉼표, *=전체) <input id="bOrigins" size="30"></label><label>허용 localhost 포트 <input id="bPorts" size="14"></label><button class="primary">저장</button></form>
<p class="muted" id="bDetail"></p></section>
<section aria-labelledby="h-ops"><h2 id="h-ops">최근 작업</h2><div id="ops"></div></section>
</main>
<script>
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
async function api(path, method = "GET", body) {
  const r = await fetch("/api/" + path, { method, headers: { "X-CTA-CSRF": "1", ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || j.error || r.status);
  return j;
}
function say(t, bad) { $("msg").textContent = t; $("msg").style.color = bad ? "var(--danger)" : "var(--good-ink)"; }
function renderThemeButton() { const dark = document.documentElement.dataset.theme === "dark"; $("theme").textContent = dark ? "화이트 모드" : "다크 모드"; $("theme").setAttribute("aria-pressed", String(dark)); }
renderThemeButton();
const left = (iso) => { const s = Math.max(0, Math.round((Date.parse(iso) - Date.now()) / 1000)); return Math.floor(s / 60) + "분 " + (s % 60) + "초"; };
const permLabel = { files: { off: "파일 끔", read: "파일 읽기", write: "파일 쓰기" }, commands: { off: "명령 끔", approve: "명령 승인 후", full: "명령 즉시" } };
const kindLabel = { command: "명령 실행", browser_submit: "브라우저 전송", browser_batch: "브라우저 여러 단계 조작", browser_upload: "파일 업로드", file_delete_permanent: "파일 영구 삭제" };
const fullCell = (p) => p.permissions.commandsFullUntil ? "<br><span class='pill warn'>Full 남은 시간 " + left(p.permissions.commandsFullUntil) + "</span> <button data-full='" + p.id + "' data-min='0'>Full 해제</button>" : p.permissions.commands === "full" ? "" : "<br><button data-full='" + p.id + "' data-min='60' title='60분 동안 이 프로젝트의 명령을 승인 없이 실행합니다. 끝나면 승인 후 실행으로 돌아갑니다.'>1시간 Full</button>";
let busy = false;
async function refresh() {
  if (busy) return;
  const y = window.scrollY;
  let s; try { s = await api("state"); } catch (e) { say("상태를 불러오지 못했습니다: " + e.message, true); return; }
  const c = s.status.connection;
  $("conn").textContent = "연결 방식: " + (c.mode === "stdio" ? "Secure Tunnel" : c.mode); $("conn").className = "pill";
  $("toolAccess").textContent = s.connectionEnabled ? "도구 접근 켜짐" : "도구 접근 꺼짐";
  $("toolAccess").className = "pill " + (s.connectionEnabled ? "ok" : "bad");
  $("connection").textContent = s.connectionEnabled ? "GPT 도구 연결 끄기" : "GPT 도구 연결 켜기";
  $("connection").className = s.connectionEnabled ? "danger" : "primary";
  $("connection").dataset.enabled = String(s.connectionEnabled);
  $("connection").disabled = false;
  $("revoke").disabled = c.mode === "stdio";
  $("revoke").title = c.mode === "stdio" ? "Secure Tunnel은 위의 GPT 도구 연결 버튼으로 차단하세요." : "발급된 OAuth 토큰을 폐기합니다.";
  $("url").innerHTML = c.publicUrl ? "ChatGPT 커넥터 주소: <code>" + esc(c.publicUrl + "/mcp") + "</code>" : "";
  const b = s.status.browser; $("browser").textContent = "브라우저: " + b.state + " / " + b.access; $("browser").className = "pill " + (b.state === "ready" ? "ok" : b.state === "blocked" ? "bad" : "warn");
  $("stop").textContent = s.status.emergencyStop ? "신규 변경 다시 허용" : "모든 신규 변경 중지";
  const pend = s.oauth.filter((p) => p.status === "pending");
  $("oauth").innerHTML = pend.length ? "<table><tr><th>코드</th><th>요청 앱</th><th>돌아갈 주소</th><th>남은 시간</th><th></th></tr>" + pend.map((p) => "<tr><td class='code'>" + esc(p.userCode) + "</td><td>" + esc(p.clientName) + "</td><td class='mono'>" + esc(new URL(p.redirectUri).host) + "</td><td>" + left(new Date(p.expiresAt).toISOString()) + "</td><td class='row'><button class='primary' data-oauth='" + p.id + "' data-d='approve'>연결 승인</button><button class='danger' data-oauth='" + p.id + "' data-d='deny'>거부</button></td></tr>").join("") + "</table>" : "<p class='empty'>대기 중인 연결 요청이 없습니다.</p>";
  $("clients").textContent = "등록된 클라이언트 " + s.connections.length + "개, 유효 토큰 " + s.connections.reduce((a, x) => a + x.activeTokens, 0) + "개";
  const ap = s.approvals.filter((a) => a.status === "pending");
  $("approvals").innerHTML = ap.length ? "<table><tr><th>종류</th><th>내용</th><th>프로젝트</th><th>남은 시간</th><th></th></tr>" + ap.map((a) => "<tr><td>" + esc(kindLabel[a.kind] || a.kind) + "</td><td class='mono'>" + esc(JSON.stringify(a.display)) + "</td><td>" + esc(a.projectId || "-") + "</td><td>" + left(a.expiresAt) + "</td><td class='row'><button class='primary' data-appr='" + a.id + "' data-d='approved'>승인</button><button class='danger' data-appr='" + a.id + "' data-d='denied'>거부</button></td></tr>").join("") + "</table>" : "<p class='empty'>승인 대기 항목이 없습니다.</p>";
  $("projects").innerHTML = s.projects.length ? "<table><tr><th>이름 / ID</th><th>경로</th><th>파일</th><th>명령</th><th>민감파일</th><th></th></tr>" + s.projects.map((p) => "<tr><td>" + esc(p.name) + "<br><code>" + esc(p.id) + "</code></td><td class='mono'>" + esc(p.root) + "</td><td><select aria-label='파일 권한' data-proj='" + p.id + "' data-k='files'>" + ["off", "read", "write"].map((v) => "<option value='" + v + "'" + (p.permissions.files === v ? " selected" : "") + ">" + permLabel.files[v] + "</option>").join("") + "</select></td><td><select aria-label='명령 권한' data-proj='" + p.id + "' data-k='commands'>" + ["off", "approve", "full"].map((v) => "<option value='" + v + "'" + (p.permissions.commands === v ? " selected" : "") + ">" + permLabel.commands[v] + "</option>").join("") + "</select>" + fullCell(p) + "</td><td><select aria-label='민감 파일 허용' data-proj='" + p.id + "' data-k='allowSensitiveFiles'><option value='false'" + (!p.permissions.allowSensitiveFiles ? " selected" : "") + ">차단</option><option value='true'" + (p.permissions.allowSensitiveFiles ? " selected" : "") + ">허용</option></select></td><td><button class='danger' data-del='" + p.id + "'>목록에서 제거</button></td></tr>").join("") + "</table>" : "<p class='empty'>등록된 프로젝트가 없습니다.</p>";
  if (document.activeElement?.closest("#brForm") == null) { $("bAccess").value = s.browserConfig.access; $("bOrigins").value = s.browserConfig.allowedOrigins.join(","); $("bPorts").value = s.browserConfig.allowedLoopbackPorts.join(","); }
  $("bDetail").textContent = b.detail + (b.serverVersion ? " · Aside MCP " + b.serverVersion : "") + " · repl 호출 " + (s.status.asideToolCalls.repl || 0) + "회 · Aside 에이전트(exec) 호출 " + s.status.asideAgentCalls + "회";
  $("ops").innerHTML = s.operations.length ? "<table><tr><th>시각</th><th>도구</th><th>프로젝트</th><th>상태</th><th>효과</th></tr>" + s.operations.map((o) => "<tr><td>" + esc(new Date(o.createdAt).toLocaleString()) + "</td><td>" + esc(o.tool) + "</td><td>" + esc(o.projectId || "-") + "</td><td>" + esc(o.status) + (o.error ? " <span class='muted'>" + esc(o.error.code) + "</span>" : "") + "</td><td>" + esc(o.effect) + "</td></tr>").join("") + "</table>" : "<p class='empty'>아직 작업이 없습니다.</p>";
  window.scrollTo(0, y);
}
document.addEventListener("click", async (e) => {
  const t = e.target.closest("button"); if (!t) return;
  if (t.id === "theme") { const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; document.documentElement.dataset.theme = theme; localStorage.setItem("cta_admin_theme", theme); renderThemeButton(); return; }
  if (busy) return;
  busy = true;
  t.disabled = true;
  try {
    if (t.dataset.oauth) { await api("oauth/" + t.dataset.oauth, "POST", { decision: t.dataset.d }); say(t.dataset.d === "approve" ? "연결을 승인했습니다." : "연결을 거부했습니다."); }
    else if (t.dataset.appr) { await api("approvals/" + t.dataset.appr, "POST", { decision: t.dataset.d }); say(t.dataset.d === "approved" ? "승인했습니다. 작업이 시작됩니다." : "거부했습니다."); }
    else if (t.dataset.del) { if (confirm("목록에서만 제거합니다. 폴더와 파일은 그대로 남습니다.")) { await api("projects/" + t.dataset.del, "DELETE"); say("프로젝트를 목록에서 제거했습니다."); } }
    else if (t.dataset.full) { await api("projects/" + t.dataset.full, "PATCH", { fullMinutes: Number(t.dataset.min) }); say(t.dataset.min === "0" ? "시간제 Full을 해제했습니다. 명령은 승인 후 실행됩니다." : "60분 동안 이 프로젝트의 명령을 승인 없이 실행합니다."); }
    else if (t.id === "connection") { const r = await api("connection", "POST", { enabled: t.dataset.enabled !== "true" }); say(r.connectionEnabled ? "GPT 도구 접근을 켰습니다." : "GPT 도구 접근을 껐습니다. 승인 대기 " + r.cancelledApprovals + "개를 취소했습니다."); }
    else if (t.id === "stop") { const r = await api("emergency", "POST", {}); say(r.emergencyStop ? "모든 신규 변경을 중지했습니다." : "신규 변경을 다시 허용했습니다."); }
    else if (t.id === "cancelJobs") { const r = await api("cancel-jobs", "POST", {}); say("실행 중이던 명령 " + r.cancelled + "개를 취소했습니다."); }
    else if (t.id === "revoke") { if (confirm("OAuth 연결 토큰을 폐기합니다. OAuth 방식으로 연결한 ChatGPT 앱은 다시 인증해야 합니다.")) { const r = await api("revoke-all", "POST", {}); say("토큰 " + r.revoked + "개를 폐기했습니다."); } }
  } catch (err) { say(err.message, true); } finally { busy = false; t.disabled = false; refresh(); }
});
document.addEventListener("change", async (e) => {
  const s = e.target.closest("select[data-proj]"); if (!s) return;
  const v = s.dataset.k === "allowSensitiveFiles" ? s.value === "true" : s.value;
  try { await api("projects/" + s.dataset.proj, "PATCH", { [s.dataset.k]: v }); say("권한을 저장했습니다."); } catch (err) { say(err.message, true); }
  refresh();
});
$("addForm").addEventListener("submit", async (e) => { e.preventDefault(); try { await api("projects", "POST", { root: $("root").value, name: $("pname").value, preset: $("preset").value }); $("root").value = ""; $("pname").value = ""; say("프로젝트를 추가했습니다."); } catch (err) { say(err.message, true); } refresh(); });
$("brForm").addEventListener("submit", async (e) => { e.preventDefault(); try { await api("browser", "POST", { access: $("bAccess").value, allowedOrigins: $("bOrigins").value.split(",").map((x) => x.trim()).filter(Boolean), allowedLoopbackPorts: $("bPorts").value.split(",").map((x) => Number(x.trim())).filter((n) => n > 0) }); say("브라우저 설정을 저장했습니다."); } catch (err) { say(err.message, true); } refresh(); });
refresh(); setInterval(refresh, 3000);
</script></body></html>`;

