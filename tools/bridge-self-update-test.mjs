#!/usr/bin/env node
/* Desktop print bridge self-update (scorecard 1117, 2 Dec 2026).
 *
 * The Android bridge updates itself since 1.0.8; the Node bridge on a Mac,
 * a Linux box or a Raspberry needed a visit. From 1.4.7 it says « node » in
 * its User-Agent, the relay offers it the published file (version, URL,
 * sha256, size, like the APK), and the bridge:
 *   - downloads it only from the relay's own origin,
 *   - refuses any file whose size or sha256 differs, or that is not the
 *     version offered,
 *   - swaps its own file (keeping the old one as .prev) and exits, only when
 *     a supervisor will start it again (launchd, systemd, or
 *     KIWI_BRIDGE_SUPERVISED=1); started by hand, it only says an update is
 *     there.
 * The operator console marks a bridge behind its platform's latest version.
 *   node tools/bridge-self-update-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as watch from '../functions/api/print/_watch.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p));
let n = 0; const ok = (c, m) => { n++; assert.ok(c, m); };
const ua = (s) => ({ headers: new Headers({ 'User-Agent': s }) });

/* ── The relay's side ─────────────────────────────────────────────────── */
const SRC = read('bridge/server.js');
const version = /const VERSION = '(\d+\.\d+\.\d+)';/.exec(SRC.toString('utf8'))[1];
ok(version === watch.NODE_BRIDGE_LATEST, 'the offered version is the one in bridge/server.js (' + version + ')');
ok(JSON.parse(read('bridge/package.json')).version === version, 'package.json says the same version');
ok(read('downloads/kiwi-printer-bridge.js').equals(SRC), 'the published file is bridge/server.js, byte for byte');
ok(createHash('sha256').update(SRC).digest('hex') === watch.NODE_BRIDGE_SHA256 && SRC.length === watch.NODE_BRIDGE_SIZE, 'sha256 and size of the published file');
ok(watch.NODE_BRIDGE_URL === 'https://kiwi-os.com/downloads/kiwi-printer-bridge.js', 'the URL the relay offers');
ok(/path === '\/downloads\/kiwi-printer-bridge\.js'/.test(read('functions/_middleware.js').toString()), 'the middleware serves it without a session, like the APK');

assert.deepEqual(watch.bridgeVersionFrom(ua('kiwi-printer-bridge/1.4.7 node')), { platform: 'desktop', version: '1.4.7', runtime: 'node' }); n++;
assert.deepEqual(watch.bridgeVersionFrom(ua('kiwi-printer-bridge/1.5.0')), { platform: 'desktop', version: '1.5.0' }); n++;
const offer = watch.updateOffer(watch.bridgeVersionFrom(ua('kiwi-printer-bridge/1.4.6 node')));
assert.deepEqual(offer, { version: version, url: watch.NODE_BRIDGE_URL, sha256: watch.NODE_BRIDGE_SHA256, size: watch.NODE_BRIDGE_SIZE }); n++;
ok(watch.updateOffer(watch.bridgeVersionFrom(ua('kiwi-printer-bridge/' + version + ' node'))) === null, 'an up-to-date Node bridge is offered nothing');
ok(watch.updateOffer(watch.bridgeVersionFrom(ua('kiwi-printer-bridge/1.4.4'))) === null, 'a bridge that does not say node (Rust, or Node before 1.4.7) is offered no .js');
ok(watch.updateOffer(watch.bridgeVersionFrom(ua('kiwi-print-bridge-android/1.0.6'))).url === watch.ANDROID_BRIDGE_URL, 'Android keeps its APK offer');

ok(watch.latestFor('darwin', '1.4.4') === version && watch.latestFor('linux', '1.4.6') === version && watch.latestFor('win32', '1.4.0') === version, 'console: Node bridges behind');
ok(watch.latestFor('darwin', version) === null, 'console: an up-to-date Node bridge');
ok(watch.latestFor('linux', '1.5.0') === null && watch.latestFor('macos', '1.5.0') === null, 'console: the Rust bridge (1.5 and up) is not compared with the Node file');
ok(watch.latestFor('android', '1.0.6') === watch.ANDROID_BRIDGE_LATEST && watch.latestFor('android', watch.ANDROID_BRIDGE_LATEST) === null, 'console: Android');
ok(watch.latestFor('', '') === null, 'console: unknown stays unknown');
ok(/latestFor\(/.test(read('functions/api/admin/_workspace.js').toString()) && /behind/.test(read('assets/admin-workspace.js').toString()), 'the console marks the bridges behind');

/* ── The bridge's side, a real process ────────────────────────────────── */
const OLD = Buffer.from(SRC.toString('utf8').replace("const VERSION = '" + version + "';", "const VERSION = '1.4.6';"), 'utf8');
ok(!OLD.equals(SRC), 'an older copy to run');

async function scenario(name, { offerFor, supervised = true, expectSwap }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-bridge-upd-'));
  const file = path.join(dir, 'server.js'), cfg = path.join(dir, 'config.json');
  fs.writeFileSync(file, OLD);
  fs.writeFileSync(cfg, JSON.stringify({ relay: { token: 'kpb_' + 'a'.repeat(64), merchant: 'test-shop', name: 'Comptoir', bridgeId: 'pb_test', at: 1 } }));
  const seen = [];
  const relay = http.createServer((req, res) => {
    seen.push(req.method + ' ' + req.url + ' ' + (req.headers['user-agent'] || ''));
    if (req.url.startsWith('/api/print/jobs')) {
      const body = { ok: true, merchant: 'test-shop', jobs: [], poll: 200, update: offerFor('http://127.0.0.1:' + relay.address().port) };
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); return;
    }
    if (req.url === '/downloads/kiwi-printer-bridge.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(SRC); return; }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => relay.listen(0, '127.0.0.1', r));
  const env = { ...process.env, KIWI_BRIDGE_PORT: String(19500 + Math.floor(Math.random() * 400)), KIWI_BRIDGE_CONFIG: cfg, KIWI_RELAY_URL: 'http://127.0.0.1:' + relay.address().port, KIWI_BRIDGE_UPDATE_IDLE_MS: '0' };
  delete env.INVOCATION_ID; delete env.XPC_SERVICE_NAME; delete env.KIWI_BRIDGE_SUPERVISED;
  if (supervised) env.KIWI_BRIDGE_SUPERVISED = '1';
  const child = spawn(process.execPath, [file], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
  const exit = new Promise((r) => child.on('exit', (code) => r(code)));
  const code = await Promise.race([exit, new Promise((r) => setTimeout(() => r('running'), expectSwap ? 15000 : 4000))]);
  if (code === 'running') { child.kill(); await exit; }
  relay.close();
  const now = fs.readFileSync(file), prev = fs.existsSync(file + '.prev') ? fs.readFileSync(file + '.prev') : null;
  ok(seen.some((s) => s.startsWith('GET /api/print/jobs') && / node$/.test(s)), name + ': the bridge says node in its User-Agent');
  if (expectSwap) {
    ok(code === 0, name + ': exits so its supervisor restarts it (' + code + ')\n' + out);
    ok(now.equals(SRC), name + ': its file is the new version');
    ok(prev && prev.equals(OLD), name + ': the old one is kept as .prev');
  } else {
    ok(code === 'running', name + ': keeps running (' + code + ')\n' + out);
    ok(now.equals(OLD) && !prev, name + ': its file is untouched');
  }
  fs.rmSync(dir, { recursive: true, force: true });
  return out;
}

const good = (base) => ({ version, url: base + '/downloads/kiwi-printer-bridge.js', sha256: watch.NODE_BRIDGE_SHA256, size: watch.NODE_BRIDGE_SIZE });
await scenario('supervised, right file', { offerFor: good, expectSwap: true });
await scenario('wrong sha256', { offerFor: (b) => ({ ...good(b), sha256: 'f'.repeat(64) }) });
await scenario('wrong size', { offerFor: (b) => ({ ...good(b), size: watch.NODE_BRIDGE_SIZE + 1 }) });
await scenario('version that is not the file\'s', { offerFor: (b) => ({ ...good(b), version: '9.9.9' }) });
await scenario('another origin', { offerFor: (b) => ({ ...good(b), url: 'http://127.0.0.2:1/downloads/kiwi-printer-bridge.js' }) });
const said = await scenario('started by hand', { offerFor: good, supervised: false });
ok(/mise à jour|update/i.test(said), 'started by hand: it says an update is there');

console.log('✓ bridge-self-update: ' + n + ' checks');
