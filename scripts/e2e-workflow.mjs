import { ensureBuild } from './ensure-build.mjs';
ensureBuild();
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

const base = mkdtempSync(join(tmpdir(), 'cta-workflow-e2e-'));
process.env.CTA_DATA_DIR = join(base, 'data');
const ws = join(base, 'test-workspace');
mkdirSync(ws);
const { Core } = await import('../dist/core/core.js');
const { buildMcpServer } = await import('../dist/mcp/tools.js');
const fixture = spawn(process.execPath, ['scripts/fixture-server.mjs', '0'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
const core = new Core();
const server = buildMcpServer(core);
const client = new Client({ name: 'workflow-e2e', version: '1' });
const [remote, local] = InMemoryTransport.createLinkedPair();
const evidence = [];
let tab;
try {
  const address = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('FIXTURE_START_TIMEOUT')), 10000);
    fixture.on('error', () => { clearTimeout(timer); reject(new Error('FIXTURE_START_FAILED')); });
    fixture.stdout.on('data', (chunk) => {
      const match = chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (match) { clearTimeout(timer); resolve(match[0]); }
    });
  });
  const projectId = core.config.addProject(ws, 'workflow-e2e', 'full-access').id;
  core.config.update((cfg) => { cfg.browser.access = 'full'; cfg.browser.allowedOrigins = []; cfg.browser.allowedLoopbackPorts = [Number(new URL(address).port)]; });
  await server.connect(local);
  await client.connect(remote);
  const result = await client.callTool({ name: 'workflow_run', arguments: {
    clientRequestId: 'e2e-single-request', steps: [
      { id: 'file', tool: 'file_create', args: { projectId, path: 'input.txt', content: 'WORKFLOW_FIXTURE' } },
      { id: 'command', tool: 'command_start', args: { projectId, argv: [process.execPath, '-e', "require('node:fs').writeFileSync('output.txt',require('node:fs').readFileSync('input.txt'))"] } },
      { id: 'page', tool: 'browser_observe', args: { url: address + 'index.html' } },
      { id: 'capture', tool: 'browser_screenshot', args: { targetId: { $ref: { step: 'page', path: ['targetId'] } } } },
      { id: 'read', tool: 'file_read', args: { projectId, path: 'output.txt' } },
    ],
  } });
  let workflow = result.structuredContent?.workflow;
  const singleCall = workflow?.status === 'succeeded';
  const deadline = Date.now() + 90000;
  while (workflow && ['running', 'queued', 'awaiting_approval'].includes(workflow.status) && Date.now() < deadline) {
    await new Promise((done) => setTimeout(done, 500));
    workflow = (await client.callTool({ name: 'workflow_status', arguments: { workflowId: workflow.workflowId } })).structuredContent?.workflow;
  }
  tab = workflow?.steps.find((step) => step.id === 'page')?.result;
  const check = (name, pass) => { evidence.push({ name, pass }); console.log((pass ? 'PASS ' : 'FAIL ') + name); };
  check('single connector executes five steps', workflow?.status === 'succeeded' && workflow.steps.every((step) => step.status === 'succeeded'));
  check('single request returned final result', singleCall);
  check('file and command result readback', readFileSync(join(ws, 'output.txt'), 'utf8') === 'WORKFLOW_FIXTURE');
  check('real Aside observation', typeof tab?.tree === 'string' && tab.tree.includes('이름'));
  check('real screenshot artifact', typeof workflow?.steps.find((step) => step.id === 'capture')?.result?.artifactId === 'string');
  check('no agent model execution', (core.aside.callCounts.exec ?? 0) === 0);
  if (tab?.targetId && tab?.snapshotId) {
    const partial = await client.callTool({ name: 'workflow_run', arguments: { clientRequestId: 'e2e-partial-browser', steps: [
      { id: 'batch', tool: 'browser_act_batch', args: { targetId: tab.targetId, snapshotId: tab.snapshotId, steps: [{ action: 'click', selector: '#intentionally-missing-workflow-fixture' }], effect: 'page_state' } },
      { id: 'never', tool: 'file_create', args: { projectId, path: 'never.txt', content: 'must not execute' } },
    ] } });
    const task = partial.structuredContent?.workflow;
    check('partial browser batch stops following file change', task?.status === 'failed' && task.steps[0].errorCode === 'WORKFLOW_PAGE_CHANGED' && !existsSync(join(ws, 'never.txt')));
    tab = task?.steps[0].result ?? tab;
  }
  const evidenceDir = process.env.CTA_EVIDENCE_DIR ?? 'docs/evidence/workflow-2026-11-08';
  mkdirSync(evidenceDir, { recursive: true });
  writeFileSync(join(evidenceDir, 'e2e.json'), JSON.stringify({ results: evidence, singleCall }, null, 2));
  if (evidence.some((item) => !item.pass)) process.exitCode = 1;
} catch {
  console.log('FAIL workflow runtime check; response bodies omitted');
  process.exitCode = 1;
} finally {
  if (tab?.targetId && tab?.snapshotId) await core.browserAct({ targetId: tab.targetId, snapshotId: tab.snapshotId, action: 'close', effect: 'page_state', clientRequestId: 'workflow-e2e-close' });
  await client.close(); await server.close(); await core.runner.cancelAll(); await core.aside.close(); fixture.kill();
}
