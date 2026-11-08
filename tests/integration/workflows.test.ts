import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { Core } from '../../src/core/core.js';
import { buildMcpServer } from '../../src/mcp/tools.js';
import { WorkflowJournal } from '../../src/workflows/journal.js';
import { sandbox } from '../helpers.js';

let core: Core, client: Client, ws: string, data: string, projectId: string;
let close: () => Promise<void>;
beforeEach(async () => {
  ({ ws, data } = sandbox());
  core = new Core();
  projectId = core.config.addProject(ws, 'workflow-fixture', 'full-access').id;
  const server = buildMcpServer(core);
  const [remote, local] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'workflow-fixture', version: '1' });
  await server.connect(local);
  await client.connect(remote);
  close = () => server.close();
});
afterEach(async () => {
  for (const workflow of core.workflows.recent()) await core.workflows.cancel(String(workflow.workflowId));
  await core.runner.cancelAll();
  await client.close();
  await close();
  await core.aside.close();
});

async function call(name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args });
  return z.object({
    workflow: z.object({ workflowId: z.string(), status: z.string(), steps: z.array(z.object({ status: z.string(), result: z.object({ exitCode: z.number().nullable().optional(), job: z.object({ exitCode: z.number().nullable() }).optional() }).nullable() })) }).default({ workflowId: '', status: '', steps: [] }),
    error: z.object({ code: z.string() }).nullable().default(null),
  }).parse(result.structuredContent);
}
const file = (id: string, path: string) => ({ id, tool: 'file_create', args: { projectId, path, content: 'fixture content' } });
const waitFor = async (predicate: () => boolean) => {
  const deadline = Date.now() + 5000;
  while (!predicate() && Date.now() < deadline) await new Promise((done) => setTimeout(done, 20));
  expect(predicate()).toBe(true);
};

describe('single connector workflow execution', () => {
  it('runs create, command and read in one MCP call with dependent data', async () => {
    const result = await call('workflow_run', { clientRequestId: 'workflow-command-read', steps: [
      file('create', 'source.txt'),
      { id: 'command', tool: 'command_start', args: { projectId, argv: [process.execPath, '-e', "require('node:fs').writeFileSync('result.txt',require('node:fs').readFileSync('source.txt','utf8').toUpperCase())"] } },
      { id: 'read', tool: 'file_read', args: { projectId, path: 'result.txt' } },
      { id: 'patch', tool: 'file_patch', args: { projectId, path: 'result.txt', expectedSha256: { $ref: { step: 'read', path: ['sha256'] } }, newContent: 'verified' } },
    ] });
    expect(result.workflow.status).toBe('succeeded');
    expect(result.workflow.steps.map((step: { status: string }) => step.status)).toEqual(['succeeded', 'succeeded', 'succeeded', 'succeeded']);
    expect(readFileSync(join(ws, 'result.txt'), 'utf8')).toBe('verified');
    expect(result.workflow.steps[1].result.job.exitCode).toBe(0);
  });

  it('replays a concurrent duplicate without executing changes twice', async () => {
    const args = { clientRequestId: 'workflow-duplicate', steps: [file('create', 'once.txt')] };
    const [first, second] = await Promise.all([call('workflow_run', args), call('workflow_run', args)]);
    expect(first.workflow.workflowId).toBe(second.workflow.workflowId);
    expect(core.receipts.recent(10)).toHaveLength(1);
    const conflict = await call('workflow_run', { ...args, steps: [file('other', 'twice.txt')] });
    expect(conflict.error.code).toBe('IDEMPOTENCY_CONFLICT');
    expect(existsSync(join(ws, 'twice.txt'))).toBe(false);
  });

  it('rejects unknown tools and future references before any write', async () => {
    const result = await call('workflow_run', { clientRequestId: 'workflow-invalid', steps: [file('first', 'never.txt'), { id: 'second', tool: 'approve_everything', args: {} }] });
    expect(result.error.code).toBe('WORKFLOW_TOOL_INVALID');
    const future = await call('workflow_run', { clientRequestId: 'workflow-forward', steps: [{ id: 'first', tool: 'file_read', args: { projectId, path: { $ref: { step: 'later', path: ['path'] } } } }, file('later', 'never.txt')] });
    expect(future.error.code).toBe('WORKFLOW_REFERENCE_INVALID');
    expect(existsSync(join(ws, 'never.txt'))).toBe(false);
  });

  it('stops at a failed command and preserves earlier completed changes', async () => {
    const result = await call('workflow_run', { clientRequestId: 'workflow-failure', steps: [file('first', 'kept.txt'), { id: 'fail', tool: 'command_start', args: { projectId, argv: [process.execPath, '-e', 'process.exit(7)'] } }, file('last', 'never.txt')] });
    expect(result.workflow.status).toBe('failed');
    expect(result.workflow.steps[1].result.exitCode).toBe(7);
    expect(result.workflow.steps[2].status).toBe('cancelled');
    expect(existsSync(join(ws, 'kept.txt'))).toBe(true);
    expect(existsSync(join(ws, 'never.txt'))).toBe(false);
    const status = await client.callTool({ name: 'workflow_status', arguments: { workflowId: result.workflow.workflowId } });
    expect(status.isError).toBe(true);
    expect(status.structuredContent).toMatchObject({ status: 'failed', operationSucceeded: false });
  });

  it('continues automatically after local approval without another tool call', async () => {
    core.config.update((cfg) => { cfg.projects[0]!.permissions.commands = 'approve'; });
    const pending = call('workflow_run', { clientRequestId: 'workflow-approval', steps: [{ id: 'command', tool: 'command_start', args: { projectId, argv: [process.execPath, '-e', 'process.exit(0)'] } }, file('after', 'approved.txt')] });
    await waitFor(() => core.approvals.list().length === 1);
    expect(existsSync(join(ws, 'approved.txt'))).toBe(false);
    core.approvals.decide(core.approvals.list()[0]!.id, 'approved');
    const result = await pending;
    expect(result.workflow.status).toBe('succeeded');
    expect(readFileSync(join(ws, 'approved.txt'), 'utf8')).toBe('fixture content');
  });

  it('does not proceed after approval denial or bypass existing file permissions', async () => {
    core.config.update((cfg) => { cfg.projects[0]!.permissions.commands = 'approve'; });
    const pending = call('workflow_run', { clientRequestId: 'workflow-denial', steps: [{ id: 'command', tool: 'command_start', args: { projectId, argv: [process.execPath, '-v'] } }, file('after', 'never.txt')] });
    await waitFor(() => core.approvals.list().length === 1);
    core.approvals.decide(core.approvals.list()[0]!.id, 'denied');
    expect((await pending).workflow.status).toBe('cancelled');
    core.config.update((cfg) => { cfg.projects[0]!.permissions.files = 'read'; });
    const denied = await call('workflow_run', { clientRequestId: 'workflow-file-denied', steps: [file('write', 'never.txt')] });
    expect(denied.workflow.status).toBe('failed');
    expect(existsSync(join(ws, 'never.txt'))).toBe(false);
  });

  it('cancels its pending approval and does not run the following step', async () => {
    core.config.update((cfg) => { cfg.projects[0]!.permissions.commands = 'approve'; });
    const pending = call('workflow_run', { clientRequestId: 'workflow-cancel', steps: [{ id: 'command', tool: 'command_start', args: { projectId, argv: [process.execPath, '-v'] } }, file('after', 'never.txt')] });
    await waitFor(() => core.approvals.list().length === 1);
    const id = String(core.workflows.recent()[0]!.workflowId);
    await call('workflow_cancel', { workflowId: id });
    expect((await pending).workflow.status).toBe('cancelled');
    expect(core.approvals.list()[0]!.status).toBe('cancelled');
    expect(existsSync(join(ws, 'never.txt'))).toBe(false);
  });

  it('stores only metadata and never replays completed work after restart', async () => {
    const args = { clientRequestId: 'workflow-restart', steps: [file('create', 'private-body.txt')] };
    const result = await call('workflow_run', args);
    const journal = readFileSync(join(data, 'workflows.json'), 'utf8');
    expect(journal).not.toContain('fixture content');
    expect(journal).not.toContain('private-body.txt');
    const restored = new Core();
    expect(restored.workflows.status(result.workflow.workflowId)).toMatchObject({ workflow: { status: 'succeeded', resultsAvailable: false } });
    const stored = JSON.parse(journal);
    stored[0].status = 'running'; stored[0].steps[0].status = 'running';
    writeFileSync(join(data, 'interrupted.json'), JSON.stringify(stored));
    expect(new WorkflowJournal(join(data, 'interrupted.json')).recent()[0]?.status).toBe('interrupted');
    expect(readFileSync(join(ws, 'private-body.txt'), 'utf8')).toBe('fixture content');
  });

  it('cancels a pending approval when emergency stop prevents continuation', async () => {
    core.config.update((cfg) => { cfg.projects[0]!.permissions.commands = 'approve'; });
    const pending = call('workflow_run', { clientRequestId: 'workflow-emergency', steps: [{ id: 'command', tool: 'command_start', args: { projectId, argv: [process.execPath, '-v'] } }, file('after', 'never.txt')] });
    await waitFor(() => core.approvals.list().length === 1);
    core.emergencyStop = true;
    expect((await pending).workflow.status).toBe('failed');
    expect(core.approvals.list()[0]!.status).toBe('cancelled');
    expect(existsSync(join(ws, 'never.txt'))).toBe(false);
  });

  it('rejects prototype traversal and invalid static arguments before writes', async () => {
    const invalid = await call('workflow_run', { clientRequestId: 'workflow-bad-args', steps: [file('first', 'never.txt'), { id: 'bad', tool: 'file_read', args: { projectId, path: 12 } }] });
    expect(invalid.error?.code).toBe('WORKFLOW_ARGUMENT_INVALID');
    const reference = await call('workflow_run', { clientRequestId: 'workflow-bad-ref', steps: [file('first', 'never.txt'), { id: 'bad', tool: 'file_read', args: { projectId, path: { $ref: { step: 'first', path: ['constructor'] } } } }] });
    expect(reference.error?.code).toBe('WORKFLOW_REFERENCE_INVALID');
    expect(existsSync(join(ws, 'never.txt'))).toBe(false);
  });
});
