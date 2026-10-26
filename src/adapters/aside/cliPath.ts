import { existsSync, readdirSync, readlinkSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";

// Aside installs each CLI version under CLI\versions\win-x64\<version> and points the CLI\current junction at the
// active one. A process running with Windows Redirection Guard (inherited, for example, from an installer that
// restarts the app) cannot follow a junction a normal user created, so current\aside.exe looks missing even though it
// is there. Reading the junction itself is still allowed, so the bridge launches the versioned path directly.

export interface AsideCliLocation {
  path: string;
  via: "configured" | "current_link" | "current" | "versions" | "missing";
}
export interface CliFs {
  exists: (path: string) => boolean;
  readlink: (path: string) => string;
  list: (path: string) => string[];
}
const nodeFs: CliFs = { exists: existsSync, readlink: (path) => readlinkSync(path), list: (path) => readdirSync(path) };

function versionKey(name: string): number[] {
  return name.split(/[.-]/).map((part) => (/^\d+$/.test(part) ? Number(part) : -1));
}
function newerFirst(a: string, b: string): number {
  const x = versionKey(a);
  const y = versionKey(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? -1) !== (y[i] ?? -1)) return (y[i] ?? -1) - (x[i] ?? -1);
  return 0;
}

export function resolveAsideCli(configured: string | null, localAppData: string | undefined, fs: CliFs = nodeFs): AsideCliLocation {
  if (configured) return { path: configured, via: fs.exists(configured) ? "configured" : "missing" };
  const root = join(localAppData ?? "", "Aside", "CLI");
  const current = join(root, "current");
  const linked = join(current, "aside.exe");
  try {
    const target = fs.readlink(current);
    const direct = join(isAbsolute(target) ? target : resolve(root, target), "aside.exe");
    if (fs.exists(direct)) return { path: direct, via: "current_link" };
  } catch { // iron-laws: ignore[IL-301] current is a plain folder or missing; the checks below cover both
  }
  if (fs.exists(linked)) return { path: linked, via: "current" };
  const versions = join(root, "versions", "win-x64");
  try {
    for (const name of fs.list(versions).sort(newerFirst)) {
      const candidate = join(versions, name, "aside.exe");
      if (fs.exists(candidate)) return { path: candidate, via: "versions" };
    }
  } catch { // iron-laws: ignore[IL-301] no versions folder means no installed CLI; reported as missing
  }
  return { path: linked, via: "missing" };
}
