import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { BridgeError } from "../core/util.js";

const execute = promisify(execFile);
const stateSchema = z.object({ supported: z.boolean(), enabled: z.boolean() });
export type StartupState = z.infer<typeof stateSchema> & { readonly message?: string };

export class WindowsStartup {
  private readonly appDir = fileURLToPath(new URL("../../../", import.meta.url));
  private readonly script = join(this.appDir, "secure-tunnel", "startup-settings.ps1");

  async status(): Promise<StartupState> {
    if (process.platform !== "win32" || !existsSync(this.script) || !existsSync(join(this.appDir, "ConnectToAside.exe"))) {
      return { supported: false, enabled: false, message: "Windows 설치 프로그램으로 설치한 뒤 사용할 수 있습니다." };
    }
    try {
      return await this.run("status");
    } catch (error) {
      if (!(error instanceof BridgeError)) throw error;
      return { supported: false, enabled: false, message: error.message };
    }
  }

  async set(enabled: boolean): Promise<StartupState> {
    const state = await this.status();
    if (!state.supported) throw new BridgeError("STARTUP_UNAVAILABLE", state.message ?? "Windows 자동 실행을 설정할 수 없습니다.");
    return this.run(enabled ? "enable" : "disable");
  }

  private async run(mode: "status" | "enable" | "disable"): Promise<StartupState> {
    const powershell = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    try {
      const { stdout } = await execute(powershell, ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", this.script, "-Mode", mode, "-AppDir", this.appDir], { windowsHide: true, timeout: 10_000, encoding: "utf8" });
      return stateSchema.parse(JSON.parse(stdout.replace(/^\uFEFF/, "").trim()));
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      throw new BridgeError("STARTUP_FAILED", "Windows 자동 실행 설정을 확인하거나 저장하지 못했습니다. 프로그램을 다시 열고 시도하세요.");
    }
  }
}
