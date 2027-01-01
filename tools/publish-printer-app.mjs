#!/usr/bin/env node
/* publish-printer-app · puts a tested « Kiwi Imprimante » in downloads/, signed.
 *
 *   node tools/publish-printer-app.mjs <folder of `gh run download`>
 *
 * The installed apps update themselves from downloads/kiwi-imprimante.json. That
 * file only counts when it is signed by the key below, which never goes on the
 * website, in git or in CI:
 *   ~/.config/kiwi/printer-app.pem   (KIWI_PRINTER_APP_KEY for another place)
 * Keep a copy somewhere safe. Without it, installed apps can no longer be updated.
 *
 *   --new-key            creates it once, and writes bridge/rust/update-key.txt
 *   --test-key <file>    a throwaway key for CI, prints its public half */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KEY = process.env.KIWI_PRINTER_APP_KEY || path.join(os.homedir(), '.config/kiwi/printer-app.pem');
const PUBLIC = path.join(ROOT, 'bridge/rust/update-key.txt');
export const publicHex = (pem) => createPublicKey(createPrivateKey(pem)).export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex');
export function envelope(manifest, pem) {
  const signed = JSON.stringify(manifest);
  return JSON.stringify({ signed, signature: sign(null, Buffer.from(signed), createPrivateKey(pem)).toString('hex') }) + '\n';
}
function newKey(file) {
  const pem = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, pem, { mode: 0o600, flag: 'wx' }); // never over an existing key
  return publicHex(pem);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [what, arg] = process.argv.slice(2);
  if (what === '--test-key') console.log(newKey(arg));
  else if (what === '--new-key') { fs.writeFileSync(PUBLIC, newKey(KEY) + '\n'); console.log('key in ' + KEY + ', public half in bridge/rust/update-key.txt'); }
  else if (what) {
    const pem = fs.readFileSync(KEY);
    if (publicHex(pem) !== fs.readFileSync(PUBLIC, 'utf8').trim()) throw new Error('this key is not the one the apps trust');
    const version = fs.readFileSync(path.join(ROOT, 'bridge/rust/Cargo.toml'), 'utf8').match(/^version = "(.*)"/m)[1];
    const files = {};
    for (const [key, from, updates, as] of [
      ['win-x64', 'win-x64/Kiwi-Imprimante.exe', true],
      /* Chrome hides Windows 7 from the till: whoever takes the 32-bit file may be on it. */
      ['win-x86', 'win7/Kiwi-Imprimante-Windows-7.exe', true, 'Kiwi-Imprimante-32.exe'],
      ['win7', 'win7/Kiwi-Imprimante-Windows-7.exe', true],
      ['mac', 'mac/kiwi-imprimante-mac', true],
      ['', 'mac/Kiwi-Imprimante-Mac.zip', false],
    ]) {
      const body = fs.readFileSync(path.join(what, from)), name = as || path.basename(from);
      fs.writeFileSync(path.join(ROOT, 'downloads', name), body);
      if (updates) files[key] = { path: '/downloads/' + name, sha256: createHash('sha256').update(body).digest('hex'), size: body.length };
      console.log(name + ' · ' + (body.length / 1e6).toFixed(1) + ' MB');
    }
    fs.writeFileSync(path.join(ROOT, 'downloads/kiwi-imprimante.json'), envelope({ version, files }, pem));
    console.log('kiwi-imprimante.json · ' + version + ', signed');
  } else { console.error('usage: publish-printer-app.mjs <folder> | --new-key | --test-key <file>'); process.exit(1); }
}
