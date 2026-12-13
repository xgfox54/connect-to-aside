import { spawn } from "node:child_process";
import { join } from "node:path";

const server = spawn(process.execPath, ["scripts/fixture-server.mjs", "0"], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
const address = await new Promise((resolve, reject) => {
  let output = "";
  const timer = setTimeout(() => reject(new Error("Fixture startup timed out")), 10000);
  server.on("error", () => { clearTimeout(timer); reject(new Error("Fixture startup failed")); });
  server.on("exit", () => { clearTimeout(timer); reject(new Error("Fixture exited before readiness")); });
  server.stdout.on("data", (chunk) => {
    output += chunk.toString();
    const match = output.match(/http:\/\/127\.0\.0\.1:\d+\//);
    if (match) { clearTimeout(timer); resolve(match[0]); }
  });
}).catch((error) => { server.kill(); throw error; });
try {
  for (const [script, page] of [["e2e-aside.mjs", "index.html"], ["e2e-screenshot.mjs", "screenshot.html"]]) {
    const code = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [join("scripts", script), address + page], {
        windowsHide: true, stdio: "inherit", env: { ...process.env, CTA_EVIDENCE_DIR: process.env.CTA_EVIDENCE_DIR ?? "docs/evidence/aside-update-2026-11-08" },
      });
      child.on("error", () => reject(new Error("Verification process failed to start")));
      child.on("exit", (code) => resolve(code));
    });
    if (code !== 0) { process.exitCode = 1; break; }
  }
} finally { server.kill(); }
