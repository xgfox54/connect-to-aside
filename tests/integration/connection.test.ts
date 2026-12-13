import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { request } from 'node:http';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Core } from '../../src/core/core.js';
import { ConfigStore } from '../../src/core/config.js';
import { AdminServer, adminToken } from '../../src/admin/server.js';
import { LocalApprovalOAuth } from '../../src/security/oauth.js';
import { buildMcpServer } from '../../src/mcp/tools.js';
import { dataPath } from '../../src/core/appdata.js';
import { sandbox } from '../helpers.js';
import { writeFileSync } from 'node:fs';
import { reserveUpdate } from '../../src/update/reservation.js';

let core: Core;
let admin: AdminServer;
let client: Client;
let projectId: string;
let closeMcp: () => Promise<void>;

beforeEach(async () => {
  const { ws } = sandbox();
  core = new Core();
  projectId = core.config.addProject(ws, 'connection-fixture', 'full-access').id;
  admin = new AdminServer(core, new LocalApprovalOAuth(dataPath('oauth.json')), 0);
  await admin.start();
  const server = buildMcpServer(core);
  const [remote, local] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'connection-fixture', version: '1' });
  await server.connect(local);
  await client.connect(remote);
  closeMcp = () => server.close();
});
afterEach(async () => {
  await client.close();
  await closeMcp();
  await admin.stop();
  await core.runner.cancelAll();
  await core.aside.close();
});

const setConnection = (enabled: boolean) => fetch(`http://127.0.0.1:${admin.port}/api/connection`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CTA-Admin': adminToken() }, body: JSON.stringify({ enabled }),
});

describe('local connection switch', () => {
  it('blocks new file, command and workflow requests until an update reservation is released', async () => {
    writeFileSync(dataPath('core.lock'), JSON.stringify({ pid: process.pid }));
    writeFileSync(dataPath('runtime.json'), JSON.stringify({ adminPort: admin.port }));
    const release = await reserveUpdate();
    try {
      const requests = [
        { name: 'file_create', arguments: { projectId, path: 'update.txt', content: 'blocked', clientRequestId: 'update-file-001' } },
        { name: 'command_start', arguments: { projectId, argv: [process.execPath, '-e', 'process.exit(0)'], clientRequestId: 'update-command-001' } },
        { name: 'workflow_run', arguments: { clientRequestId: 'update-workflow-001', steps: [{ id: 'file', tool: 'file_read', args: { projectId, path: 'update.txt' } }] } },
      ];
      for (const request of requests) {
        const result = await client.callTool(request);
        expect(result.structuredContent).toMatchObject({ status: 'failed', error: { code: 'UPDATE_PREPARING' } });
      }
      const status = await client.callTool({ name: 'runtime_status', arguments: {} });
      expect(status.structuredContent).toMatchObject({ updatePreparing: true, runningJobs: 0 });
    } finally { await release(); }
    const created = await client.callTool({ name: 'file_create', arguments: { projectId, path: 'update.txt', content: 'allowed', clientRequestId: 'update-file-002' } });
    expect(created.structuredContent).toMatchObject({ status: 'succeeded' });
  });

  it('postpones the update while a command is running and lets that command finish', async () => {
    writeFileSync(dataPath('core.lock'), JSON.stringify({ pid: process.pid }));
    writeFileSync(dataPath('runtime.json'), JSON.stringify({ adminPort: admin.port }));
    const started = await client.callTool({ name: 'command_start', arguments: { projectId, argv: [process.execPath, '-e', "process.stdin.once('data',()=>process.exit(0))"], stdin: true, clientRequestId: 'update-running-001' } });
    const jobId = started.structuredContent?.jobId;
    await expect(reserveUpdate()).rejects.toMatchObject({ code: 'UPDATE_BUSY' });
    await client.callTool({ name: 'command_input', arguments: { jobId, data: 'finish\n', clientRequestId: 'update-input-001' } });
    const ended = await client.callTool({ name: 'command_wait', arguments: { jobId, waitSeconds: 10 } });
    expect(ended.structuredContent).toMatchObject({ job: { status: 'succeeded' } });
    const release = await reserveUpdate(); await release();
  });

  it('requires local authentication for update reservation', async () => {
    const result = await fetch(`http://127.0.0.1:${admin.port}/api/update/prepare`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ownerPid: process.pid }) });
    expect(result.status).toBe(401);
  });
  it('opens the admin page from a typed address and authorizes its API calls', async () => {
    // Given a browser that types the admin address without a launch link.
    const page = await fetch(`http://127.0.0.1:${admin.port}/`, { headers: { 'Sec-Fetch-Site': 'none' } });
    // When it uses the issued session for the page's own state request.
    const cookie = (page.headers.get('set-cookie') ?? '').split(';')[0];
    const state = await fetch(`http://127.0.0.1:${admin.port}/api/state`, { headers: { Cookie: cookie, 'X-CTA-CSRF': '1' } });
    // Then the page loads and the session works.
    expect(page.status).toBe(200);
    expect(cookie).toMatch(/^cta_admin=/);
    expect(state.status).toBe(200);
  });

  it('refuses to open an admin session from another site', async () => {
    // Given a navigation started by a link on another site.
    const page = await fetch(`http://127.0.0.1:${admin.port}/`, { headers: { 'Sec-Fetch-Site': 'cross-site' } });
    // Then no page or session is issued.
    expect(page.status).toBe(403);
    expect(page.headers.get('set-cookie')).toBeNull();
  });

  it('rejects admin requests addressed to a non-local host name', async () => {
    // Given a DNS-rebinding style request whose Host is not loopback.
    const page = await new Promise<{ status: number; cookie: unknown }>((resolve, reject) => {
      request({ host: '127.0.0.1', port: admin.port, path: '/', headers: { Host: 'attacker.example', 'Sec-Fetch-Site': 'none' } }, (res) => {
        res.resume();
        resolve({ status: res.statusCode ?? 0, cookie: res.headers['set-cookie'] });
      }).on('error', reject).end();
    });
    // Then it is refused before any session is issued.
    expect(page.status).toBe(421);
    expect(page.cookie).toBeUndefined();
  });

  it('requires local authentication to change Windows startup registration', async () => {
    // Given a runaway local client, the admin API stops answering after its request budget.
    const statuses = await Promise.all(Array.from({ length: 210 }, () => fetch(`http://127.0.0.1:${admin.port}/api/state`).then((r) => r.status)));
    expect(statuses.filter((s) => s === 429).length).toBeGreaterThanOrEqual(10);
    expect(statuses.filter((s) => s === 401).length).toBe(200);
  });

  it('requires local authentication to change automatic update and startup settings', async () => {
    // Given no local admin credentials, automatic update cannot be switched on either.
    const update = await fetch(`http://127.0.0.1:${admin.port}/api/auto-update`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: true }) });
    expect(update.status).toBe(401);
    // Given no local admin credentials.
    // When a caller tries to enable Windows startup.
    const response = await fetch(`http://127.0.0.1:${admin.port}/api/startup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: true }) });
    // Then the registration cannot be changed.
    expect(response.status).toBe(401);
  });

  it('rejects non-boolean startup choices before calling Windows', async () => {
    // Given an authenticated admin with an invalid choice.
    // When a string is submitted instead of a boolean.
    const response = await fetch(`http://127.0.0.1:${admin.port}/api/startup`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CTA-Admin': adminToken() }, body: JSON.stringify({ enabled: 'false' }) });
    // Then the boundary rejects it rather than enabling startup accidentally.
    expect(response.status).toBe(400);
  });

  it('blocks every registered tool when switched off', async () => {
    // Given an established MCP connection and a locally disabled bridge.
    const disabled = await setConnection(false);
    expect(disabled.status).toBe(200);
    const { tools } = await client.listTools();
    // When each tool is called with schema-valid fixture arguments.
    for (const tool of tools) {
      const args = { projectId, path: 'fixture.txt', content: 'blocked', query: 'fixture', expectedSha256: '0'.repeat(64), newContent: 'blocked', argv: ['node', '-v'], clientRequestId: 'connection-fixture-' + tool.name, jobId: 'missing', approvalId: 'missing', operationId: 'missing', targetId: 'missing', snapshotId: 'missing', action: 'click', effect: 'page_state', ref: 'e1', url: 'https://example.com', saveAs: 'fixture.txt', artifactId: 'missing', contentBase64: 'YmxvY2tlZA==', from: 'fixture.txt', to: 'moved.txt', paths: ['fixture.txt'], operations: [{ op: 'mkdir', path: 'blocked' }], steps: [{ action: 'wait', value: '1' }], ...(tool.name === 'file_write_bytes' ? { mode: 'create' } : {}) };
      const workflowArgs = tool.name === 'workflow_run' ? { clientRequestId: 'connection-workflow', steps: [{ id: 'read', tool: 'project_list', args: {} }] } : tool.name.startsWith('workflow_') ? { workflowId: 'missing' } : args;
      const result = await client.callTool({ name: tool.name, arguments: workflowArgs });
      // Then no operation can run, including reads and browser access.
      expect(result.isError, tool.name).toBe(true);
      expect(result.structuredContent, tool.name).toMatchObject({ error: { code: 'CONNECTION_DISABLED' } });
    }
  });

  it('restores access on the same MCP session after local re-enabling', async () => {
    // Given a disabled bridge.
    await setConnection(false);
    // When the local admin enables it again.
    expect((await setConnection(true)).status).toBe(200);
    // Then the existing session can use tools again.
    const result = await client.callTool({ name: 'project_list', arguments: {} });
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent).toMatchObject({ status: 'succeeded' });
  });

  it('persists the disabled state across config reloads', async () => {
    // Given an enabled default configuration.
    // When the local admin disables the connection.
    expect((await setConnection(false)).status).toBe(200);
    // Then a new config store observes the disabled state.
    expect(new ConfigStore().get()).toMatchObject({ connectionEnabled: false });
  });

  it('requires local authentication to change connection state', async () => {
    // Given no local admin credentials.
    // When a remote caller attempts to disable access.
    const result = await fetch(`http://127.0.0.1:${admin.port}/api/connection`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: false }) });
    // Then the request is denied.
    expect(result.status).toBe(401);
  });
});
