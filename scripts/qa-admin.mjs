// Isolated local admin fixture. Never reads or changes the installed user profile.
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ensureBuild } from './ensure-build.mjs';
ensureBuild();
const base = mkdtempSync(join(tmpdir(), 'cta-admin-qa-'));
process.env.CTA_DATA_DIR = join(base, 'data');
const workspace = join(base, 'test-workspace');
mkdirSync(workspace, { recursive: true });
const dist = process.env.CTA_QA_APP_DIR ? join(process.env.CTA_QA_APP_DIR, 'app', 'dist') : join(import.meta.dirname, '..', 'dist');
const { Core } = await import(pathToFileURL(join(dist, 'core/core.js')));
const { LocalApprovalOAuth } = await import(pathToFileURL(join(dist, 'security/oauth.js')));
const { AdminServer } = await import(pathToFileURL(join(dist, 'admin/server.js')));
const core = new Core();
const qaProject = core.config.addProject(workspace, 'QA 시험 프로젝트', 'full-write');
// a pending permanent-delete approval so the approvals table shows the new kind label
(await import('node:fs')).writeFileSync(join(workspace, 'qa-delete-me.txt'), 'qa');
await core.fileDelete({ projectId: qaProject.id, paths: ['qa-delete-me.txt'], permanent: true, clientRequestId: 'qa-admin-delete-0001' });
core.connection = { mode: 'stdio', publicUrl: null, tunnel: 'QA fixture (no live tunnel)' };
const admin = new AdminServer(core, new LocalApprovalOAuth(join(base, 'data/oauth.json')), 0);
await admin.start();
console.log(admin.launchUrl());
const close = async () => { await core.runner.cancelAll(); await core.aside.close(); await admin.stop(); process.exit(0); };
process.on('SIGINT', close);
process.on('SIGTERM', close);
process.stdin.on('data', close);
process.stdin.resume();
