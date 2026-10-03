import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
export function ensureBuild() {
  execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', join(root, 'tsconfig.json')], { cwd: root, stdio: 'inherit' });
}
export function buildEvidence() {
  const hash = createHash('sha256');
  const visit = (dir) => {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = dir + '/' + entry.name;
      if (entry.isDirectory()) visit(path);
      else { hash.update(path); hash.update(readFileSync(join(root, path))); }
    }
  };
  visit('src');
  hash.update(readFileSync(join(root, 'package-lock.json')));
  return { version: JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version, sourceSha256: hash.digest('hex'), node: process.version };
}
