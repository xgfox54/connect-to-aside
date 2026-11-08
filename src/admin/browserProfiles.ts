import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import type { Core } from "../core/core.js";
import { BridgeError } from "../core/util.js";

const executeFile = promisify(execFile);
const profileId = z.string().regex(/^[A-Za-z0-9._-]{1,128}$/);
const profileList = z.object({ profiles: z.array(z.object({ profileId, label: z.string().max(512), connected: z.boolean() })).max(1000) });
const selection = z.object({ profileId: profileId.nullable() }).strict();

export async function browserProfiles(core: Core) {
  const location = core.aside.locateCli();
  if (location.via === "missing") throw new BridgeError("BROWSER_UNAVAILABLE", "Aside CLI를 찾지 못했습니다. 설치 경로를 확인하세요.");
  const account = core.config.get().browser.account;
  const accountName = account?.split(":")[0];
  const args = ["host", "profiles", "--host", "local", "--json", ...(accountName ? ["--account", accountName] : [])];
  try {
    const { stdout } = await executeFile(location.path, args, { windowsHide: true, timeout: 10_000, maxBuffer: 128 * 1024 });
    const result = profileList.safeParse(JSON.parse(stdout));
    if (!result.success) throw new BridgeError("BROWSER_INVALID_RESULT", "프로필 목록 형식이 지원 범위와 다릅니다. Aside CLI 버전을 확인하세요.");
    return { profiles: result.data.profiles, account, selectedProfileId: core.config.get().browser.profileId };
  } catch (error) {
    if (error instanceof BridgeError) throw error;
    throw new BridgeError("BROWSER_PROFILES_FAILED", "로컬 프로필 목록을 읽지 못했습니다. Aside 실행 상태와 CLI 버전을 확인하세요.");
  }
}

export async function selectBrowserProfile(core: Core, body: unknown) {
  const requested = selection.parse(body);
  if (requested.profileId !== null) {
    const list = await browserProfiles(core);
    if (!list.profiles.some((profile) => profile.profileId === requested.profileId)) throw new BridgeError("BROWSER_PROFILE_NOT_FOUND", "프로필 목록을 다시 조회한 뒤 선택하세요.");
    if (list.account !== core.config.get().browser.account) throw new BridgeError("BROWSER_PROFILE_CHANGED", "계정 설정이 변경되었습니다. 프로필 목록을 다시 조회하세요.");
  }
  const browser = core.config.update((config) => {
    config.browser.profileId = requested.profileId;
    config.browser.account = config.browser.account?.split(":")[0] ?? null;
  }).browser;
  return { profileId: browser.profileId, account: browser.account, appliesOnNextRequest: true };
}
