import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildEvidence } from './ensure-build.mjs';
const root = join(import.meta.dirname, '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
const sourceVersion = readFileSync(join(root, 'src/core/version.ts'), 'utf8').match(/VERSION = "([^"]+)"/)?.[1];
if (lock.version !== pkg.version || lock.packages[''].version !== pkg.version || sourceVersion !== pkg.version) {
  throw new Error('package.json, package-lock.json and src/core/version.ts must have the same version');
}
console.log(JSON.stringify(buildEvidence()));
