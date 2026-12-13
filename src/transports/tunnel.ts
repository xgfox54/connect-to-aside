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
  private cancel: (() => void) | null = null;
  url: string | null = null;
  state: "stopped" | "starting" | "up" | "down" = "stopped";
  onDown: (() => void) | null = null;

  start(localPort: number, timeoutMs = 60_000): Promise<string> {
    this.cancel?.();
    this.url = null;
    this.state = "down";
    const exe = findCloudflared();
    if (!exe) throw new BridgeError("CLOUDFLARED_NOT_FOUND", "cloudflared.exe was not found; install it from Cloudflare or use Secure MCP Tunnel mode");
    this.state = "starting";
    let child: ChildProcess;
    try {
      child = spawn(exe, ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${localPort}`], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    } catch {
      this.state = "down";
      return Promise.reject(new BridgeError("TUNNEL_FAILED", "cloudflared could not start"));
    }
    this.child = child;
    return new Promise((resolve, reject) => {
      let active = true;
      let started = false;
      const cleanupStartup = () => {
        clearTimeout(timer);
        child.stderr?.off("data", scan);
        child.stdout?.off("data", scan);
      };
      const end = (error: BridgeError, kill = false, notify = true) => {
        if (!active || this.child !== child) return;
        active = false;
        cleanupStartup();
        this.child = null;
        this.cancel = null;
        this.url = null;
        this.state = "down";
        if (!started) reject(error);
        if (kill) child.kill();
        if (started && notify) this.onDown?.();
      };
      const timer = setTimeout(() => end(new BridgeError("TUNNEL_TIMEOUT", "cloudflared did not report a public URL in time"), true), timeoutMs);
      const scan = (buf: Buffer) => {
        if (!active || this.child !== child || started) return;
        const m = buf.toString("utf8").match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
        if (m) {
          started = true;
          this.url = m[0];
          this.state = "up";
          cleanupStartup();
          resolve(m[0]);
        }
      };
      child.stderr?.on("data", scan);
      child.stdout?.on("data", scan);
      const onError = () => end(new BridgeError("TUNNEL_FAILED", "cloudflared process failed"), true);
      const onExit = () => end(new BridgeError("TUNNEL_FAILED", "cloudflared exited before the tunnel was available"));
      child.on("error", onError);
      child.once("exit", onExit);
      child.once("close", () => {
        onExit();
        child.off("error", onError);
        child.off("exit", onExit);
      });
      this.cancel = () => end(new BridgeError("TUNNEL_FAILED", "cloudflared startup was stopped"), true, false);
    });
  }

  stop(): void {
    this.onDown = null;
    this.cancel?.();
    this.url = null;
    this.state = "stopped";
  }
}
