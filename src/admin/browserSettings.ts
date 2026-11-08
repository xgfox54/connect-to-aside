export const BROWSER_SETTINGS_HTML = String.raw`
<p class="muted" id="browserInstallation" role="status" aria-live="polite"></p>
<form id="profileForm" class="row">
<label>사용할 프로필 <select id="browserProfile" aria-describedby="profileHelp"><option value="">Aside 기본 프로필</option></select></label>
<button id="loadProfiles" type="button">프로필 목록 조회</button><button id="profileSave" type="submit" class="primary">프로필 저장</button>
<span id="profileState" class="muted" role="status" aria-live="polite">목록을 조회한 뒤 선택하세요.</span></form>
<p class="muted" id="profileHelp">이 PC의 Aside 프로필을 선택합니다. 저장하면 현재 요청이 끝난 뒤 다음 브라우저 요청부터 적용합니다. 이전에 읽은 페이지는 다시 조회해야 합니다.</p>`;

export const BROWSER_SETTINGS_SCRIPT = String.raw`
let profileDirty = false, profileBusy = false;
function renderBrowserSettings(s) {
  const installation = s.status.browser.installation;
  const connected = s.status.browser.serverVersion || "연결 전";
  $("browserInstallation").textContent = "연결 중인 CLI: " + connected + " · 설치 경로의 버전: " + (installation.version || "버전 폴더 확인 불가") +
    (installation.via === "missing" ? ". CLI를 찾지 못했습니다. 설치 경로를 확인하세요." : installation.updatePending ? ". 다른 CLI가 감지되었습니다. 현재 요청이 끝난 뒤 다음 요청 전에 연결을 전환합니다." : ". 연결 대상은 이 PC입니다.");
  if (profileDirty || profileBusy) return;
  const selected = s.browserConfig.profileId || "";
  if (selected && !Array.from($("browserProfile").options).some((option) => option.value === selected)) $("browserProfile").add(new Option("저장된 프로필: " + selected, selected));
  $("browserProfile").value = selected;
}
$("browserProfile").addEventListener("change", () => { profileDirty = true; $("profileState").textContent = "프로필 저장을 눌러 적용하세요."; });
$("loadProfiles").addEventListener("click", async () => {
  if (busy || profileBusy) return;
  profileBusy = busy = true;
  $("loadProfiles").disabled = $("profileSave").disabled = $("browserProfile").disabled = true;
  $("profileState").textContent = "프로필 목록을 조회합니다.";
  try {
    const result = await api("browser/profiles");
    const selected = profileDirty ? $("browserProfile").value : result.selectedProfileId || "";
    $("browserProfile").replaceChildren(new Option("Aside 기본 프로필", ""));
    for (const profile of result.profiles) $("browserProfile").add(new Option(profile.label + (profile.connected ? "" : " (연결 안 됨)"), profile.profileId));
    if (selected && !result.profiles.some((profile) => profile.profileId === selected)) $("browserProfile").add(new Option("목록에 없는 프로필: " + selected, selected));
    $("browserProfile").value = selected;
    $("profileState").textContent = result.profiles.length ? "조회한 프로필 " + result.profiles.length + "개입니다." : "조회된 프로필이 없습니다. Aside 계정을 확인하세요.";
  } catch (error) { $("profileState").textContent = error.message; say(error.message, true); }
  finally { profileBusy = busy = false; $("loadProfiles").disabled = $("profileSave").disabled = $("browserProfile").disabled = false; }
});
$("profileForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy || profileBusy) return;
  profileBusy = busy = true;
  $("loadProfiles").disabled = $("profileSave").disabled = $("browserProfile").disabled = true;
  try {
    await api("browser/profile", "POST", { profileId: $("browserProfile").value || null });
    profileDirty = false;
    $("profileState").textContent = "저장했습니다. 다음 요청부터 적용합니다.";
    say("프로필을 저장했습니다. 브라우저 연결 점검 후 페이지를 다시 조회하세요.");
  } catch (error) { $("profileState").textContent = error.message; say(error.message, true); }
  finally { profileBusy = busy = false; $("loadProfiles").disabled = $("profileSave").disabled = $("browserProfile").disabled = false; refresh(); }
});`;
