import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

const base = mkdtempSync(join(tmpdir(), 'cta-workflow-ui-'));
process.env.CTA_DATA_DIR = join(base, 'data');
const ws = join(base, 'test-workspace'); mkdirSync(ws);
const { Core } = await import('../dist/core/core.js');
const { buildMcpServer } = await import('../dist/mcp/tools.js');
const { AdminServer } = await import('../dist/admin/server.js');
const { LocalApprovalOAuth } = await import('../dist/security/oauth.js');
const core = new Core();
const projectId = core.config.addProject(ws, '통합 작업 시험', 'full-write').id;
const server = buildMcpServer(core);
const client = new Client({ name: 'workflow-ui', version: '1' });
const [remote, local] = InMemoryTransport.createLinkedPair();
await server.connect(local); await client.connect(remote);
const admin = new AdminServer(core, new LocalApprovalOAuth(join(base, 'data/oauth.json')), 0);
await admin.start();
await client.callTool({ name: 'workflow_run', arguments: { clientRequestId: 'workflow-ui-failure', steps: [{ id: 'missing', tool: 'file_read', args: { projectId, path: 'missing.txt' } }] } });
const pending = client.callTool({ name: 'workflow_run', arguments: { clientRequestId: 'workflow-ui-approval', steps: [
  { id: 'command', tool: 'command_start', args: { projectId, argv: [process.execPath, '-e', 'process.exit(0)'] } },
  { id: 'file', tool: 'file_create', args: { projectId, path: 'approved.txt', content: 'UI fixture' } },
] } });
console.log(`READY http://127.0.0.1:${admin.port}/`);
pending.then(() => console.log('WORKFLOW_RESPONSE')).catch(() => console.log('WORKFLOW_RESPONSE_FAILED'));
process.stdin.resume();
process.stdin.on('data', async () => {
  for (const item of core.workflows.recent()) await core.workflows.cancel(item.workflowId);
  await core.runner.cancelAll(); await client.close(); await server.close(); await admin.stop(); await core.aside.close();
  process.exit(0);
});
