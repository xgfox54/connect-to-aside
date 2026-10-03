import { ensureBuild, buildEvidence } from "./ensure-build.mjs";
ensureBuild();
import { mkdtempSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const base = mkdtempSync(join(tmpdir(), "cta-command-e2e-"));
process.env.CTA_DATA_DIR = join(base, "appdata");
const ws = join(base, "test-workspace");
mkdirSync(ws);
const { Core } = await import("../dist/core/core.js");
const core = new Core();
const project = core.config.addProject(ws, "command-e2e", "full-access");
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, result: ok ? "pass" : "fail", detail });
  console.log(ok ? "PASS" : "FAIL", name, detail ?? "");
};
const run = async (argv, clientRequestId) => {
  const started = await core.commandStart({ projectId: project.id, argv, clientRequestId });
  if (started.structured.status !== "running") return { status: started.structured.status, exitCode: null, stdout: "", stderr: JSON.stringify(started.structured.error) };
  return (await core.commandWait(started.structured.jobId, 25, { maxChars: 100_000 })).job;
};
const testCount = (output) => Number(output.match(/^# tests (\d+)\s*$/m)?.[1] ?? 0);

const manifest = {
  scripts: {
    test: "node --test --test-reporter=tap",
    build: "node -e \"require('node:fs').mkdirSync('dist',{recursive:true});require('node:fs').writeFileSync('dist/result.txt','built')\"",
  },
};
const created = await core.fileCreate({ projectId: project.id, path: "package.json", content: JSON.stringify(manifest), clientRequestId: "e09-manifest-001" });
check("E09 manifest created through bridge", created.structured.status === "succeeded");

const empty = await run(["npm", "test"], "e09-empty-test-001");
check("E09 zero-test exit code is insufficient", empty.status === "succeeded" && empty.exitCode === 0 && testCount(empty.stdout) === 0, `exit=${empty.exitCode} tests=${testCount(empty.stdout)}`);

const fixture = "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('adds numbers', () => assert.equal(1 + 1, 2));\n";
const testFile = await core.fileCreate({ projectId: project.id, path: "sum.test.mjs", content: fixture, clientRequestId: "e09-test-file-001" });
check("E09 test fixture created through bridge", testFile.structured.status === "succeeded");

const tested = await run(["npm", "test"], "e09-positive-test-001");
check("E09 real test count and exit code", tested.status === "succeeded" && tested.exitCode === 0 && testCount(tested.stdout) === 1 && /^# pass 1\s*$/m.test(tested.stdout), `exit=${tested.exitCode} tests=${testCount(tested.stdout)}`);

const built = await run(["npm", "run", "build"], "e09-build-001");
const artifactPath = join(ws, "dist", "result.txt");
const artifact = existsSync(artifactPath) ? readFileSync(artifactPath, "utf8") : null;
check("E09 build exit code and artifact", built.status === "succeeded" && built.exitCode === 0 && artifact === "built", `exit=${built.exitCode} artifact=${artifact ?? "missing"}`);

process.exitCode = results.every((result) => result.result === "pass") ? 0 : 1;
