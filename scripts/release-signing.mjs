// Release signing helper. Secrets arrive on stdin only; nothing secret is written by this script.
//   keygen              -> stdout: {"privatePem": "...", "publicKey": "<base64 SPKI DER>"}
//   sign <file>         -> stdin: private key PEM; writes <file>.sig (base64 Ed25519 signature of the exact bytes)
//   verify <file> <key> -> exits 1 unless <file>.sig verifies with the base64 SPKI public key
//   backup <out>        -> stdin: private key PEM, a newline, then a passphrase; writes a passphrase-encrypted PKCS#8 PEM
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const [mode, file, extra] = process.argv.slice(2);
const stdin = () => readFileSync(0, 'utf8');
if (mode === 'keygen') {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  process.stdout.write(JSON.stringify({ privatePem: privateKey.export({ format: 'pem', type: 'pkcs8' }), publicKey: publicKey.export({ format: 'der', type: 'spki' }).toString('base64') }));
} else if (mode === 'sign' && file) {
  const key = createPrivateKey(stdin());
  const signature = sign(null, readFileSync(file), key);
  if (!verify(null, readFileSync(file), createPublicKey(key), signature)) throw new Error('signature self-check failed');
  writeFileSync(file + '.sig', signature.toString('base64') + '\n');
  process.stdout.write('signed ' + file + ' with public key ' + createPublicKey(key).export({ format: 'der', type: 'spki' }).toString('base64') + '\n');
} else if (mode === 'verify' && file && extra) {
  const key = createPublicKey({ key: Buffer.from(extra, 'base64'), format: 'der', type: 'spki' });
  const ok = verify(null, readFileSync(file), key, Buffer.from(readFileSync(file + '.sig', 'utf8').trim(), 'base64'));
  process.stdout.write(ok ? 'signature ok\n' : 'signature INVALID\n');
  process.exit(ok ? 0 : 1);
} else if (mode === 'backup' && file) {
  const input = stdin();
  const end = input.indexOf('-----END PRIVATE KEY-----') + '-----END PRIVATE KEY-----'.length;
  const passphrase = input.slice(end).trim();
  if (passphrase.length < 12) throw new Error('backup passphrase must be at least 12 characters');
  writeFileSync(file, createPrivateKey(input.slice(0, end)).export({ format: 'pem', type: 'pkcs8', cipher: 'aes-256-cbc', passphrase }));
  process.stdout.write('encrypted backup written to ' + file + '\n');
} else {
  process.stderr.write('usage: release-signing.mjs keygen | sign <file> | verify <file> <publicKey> | backup <out>\n');
  process.exit(2);
}
