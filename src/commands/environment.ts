import { BridgeError } from "../core/util.js";

const inheritedNames = new Set([
  "SYSTEMROOT", "WINDIR", "COMSPEC", "PATH", "PATHEXT", "TEMP", "TMP", "OS",
  "USERPROFILE", "HOMEDRIVE", "HOMEPATH", "APPDATA", "LOCALAPPDATA", "PROGRAMDATA",
  "PROGRAMFILES", "PROGRAMFILES(X86)", "PROGRAMW6432", "COMMONPROGRAMFILES",
  "COMMONPROGRAMFILES(X86)", "COMMONPROGRAMW6432", "NUMBER_OF_PROCESSORS",
  "PROCESSOR_ARCHITECTURE", "PROCESSOR_IDENTIFIER", "LANG", "LC_ALL", "TZ",
]);
const protectedName = /(^|_)(TOKEN|SECRET|PASSWORD|PASSWD|COOKIE|AUTHORIZATION|API_KEY|PRIVATE_KEY|ACCESS_KEY)(_|$)|^(CTA_|ASIDE_|OPENAI_|ANTHROPIC_|CODEX_)/i;

export function commandEnvironment(inherited: NodeJS.ProcessEnv, overrides: Readonly<Record<string, string>> = {}): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(inherited)) if (value !== undefined && inheritedNames.has(name.toUpperCase())) env[name] = value;
  for (const [name, value] of Object.entries(overrides)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || protectedName.test(name)) throw new BridgeError("COMMAND_ENV_DENIED", "credential and bridge control environment variables cannot be supplied to commands");
    const existing = Object.keys(env).find((key) => key.toUpperCase() === name.toUpperCase());
    if (existing) delete env[existing];
    env[name] = value;
  }
  return { ...env, CONNECT_TO_ASIDE: "1", PYTHONIOENCODING: "utf-8" };
}
