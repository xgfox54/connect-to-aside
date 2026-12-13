import { spawn } from "node:child_process";
import { z } from "zod";

const launchSchema = z.object({ file: z.string(), args: z.array(z.string()), verbatim: z.boolean(), stdin: z.boolean() }).strict();

process.once("message", message => {
  const parsed = launchSchema.safeParse(message);
  if (!parsed.success) { process.exitCode = 2; process.disconnect(); return; }
  const launch = parsed.data;
  const child = spawn(launch.file, launch.args, {
    windowsHide: true, windowsVerbatimArguments: launch.verbatim,
    stdio: [launch.stdin ? "pipe" : "ignore", "pipe", "pipe"],
  });
  let forwarding = true;
  process.stdout.on("error", () => { forwarding = false; });
  process.stderr.on("error", () => { forwarding = false; });
  child.stdout?.on("data", chunk => { if (forwarding) process.stdout.write(chunk); });
  child.stderr?.on("data", chunk => { if (forwarding) process.stderr.write(chunk); });
  child.stdin?.on("error", () => { process.stdin.unpipe(); });
  if (child.stdin) process.stdin.pipe(child.stdin);
  process.once("disconnect", () => {
    forwarding = false;
    process.stdin.destroy();
    child.stdin?.end();
  });
  child.once("error", () => { process.exitCode = 1; });
  child.once("close", code => {
    process.exitCode = code ?? 1;
    process.stdin.destroy();
    if (process.connected) process.disconnect();
  });
});
