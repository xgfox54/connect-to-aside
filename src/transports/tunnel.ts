import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import { BridgeError } from "../core/util.js";

export function findCloudflared(): string | null {
  const candidates = [
    ...(process.env.PATH ?? "").split(delimiter).filter(Boolean).map((d) => join(d, "cloudflared.exe")),
    join(process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)", "cloudflared", "cloudflared.exe"),
    join(process.env.ProgramFiles ?? "C:\\Program Files", "cloudflared", "cloudflared.exe"),
  ];
  return candidates.find((p) => existsSync(p)) ?? null;
}

export class QuickTunnel {
  private child: ChildProcess | null = null;
  url: string | null = null;
  state: "stopped" | "starting" | "up" | "down" = "stopped";
  onDown: (() => void) | null = null;

  start(localPort: number, timeoutMs = 60_000): Promise<string> {
    const exe = findCloudflared();
    if (!exe) throw new BridgeError("CLOUDFLARED_NOT_FOUND", "cloudflared.exe was not found; install it from Cloudflare or use Secure MCP Tunnel mode");
    this.state = "starting";
    const child = spawn(exe, ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${localPort}`], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    this.child = child;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new BridgeError("TUNNEL_TIMEOUT", "cloudflared did not report a public URL in time")), timeoutMs);
      const scan = (buf: Buffer) => {
        const m = buf.toString("utf8").match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
        if (m && !this.url) {
          this.url = m[0];
          this.state = "up";
          clearTimeout(timer);
          resolve(m[0]);
        }
      };
      child.stderr?.on("data", scan);
      child.stdout?.on("data", scan);
      child.once("exit", (code) => {
        clearTimeout(timer);
        this.state = "down";
        this.child = null;
        if (!this.url) reject(new BridgeError("TUNNEL_FAILED", `cloudflared exited with code ${code}`));
        else this.onDown?.();
      });
    });
  }

  stop(): void {
    this.onDown = null;
    this.child?.kill();
    this.child = null;
    this.state = "stopped";
  }
}
