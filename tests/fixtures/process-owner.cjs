const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const role = process.argv[2];
const folder = process.argv[3];
if (role === 'stdio') {
  import(pathToFileURL(process.argv[4]).href).then(({ CommandRunner }) => {
    const runner = new CommandRunner();
    const job = runner.start('fixture-operation', 'fixture-project', { argv: [process.execPath, __filename, 'user-program', folder], shell: 'none', script: null, cwdAbs: folder, cwdRel: '', timeoutMs: 0, env: { ...process.env } });
    writeFileSync(join(folder, 'child.pid'), String(job.pid));
  });
}
writeFileSync(join(folder, role + '.ready'), String(process.pid));
setInterval(() => {
  writeFileSync(join(folder, role + '.heartbeat'), String(Date.now()));
  if (role === 'user-program') process.stdout.write('fixture heartbeat\n');
}, 100);
