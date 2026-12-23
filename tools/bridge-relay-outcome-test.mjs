#!/usr/bin/env node
/* tools/bridge-relay-outcome-test.mjs · what the REAL desktop bridge (bridge/server.js,
 * run as a child process, or the Rust bridge with KIWI_BRIDGE_BIN) tells the cloud
 * relay after each kind of printer failure.
 *
 * The relay (functions/api/print/jobs.js) requeues a « failed » ticket and prints it
 * again ten seconds later; an « uncertain » one is held for a person to decide. Until
 * bridge 1.4.7 the Node bridge acknowledged every failure as « failed », so a printer
 * that stopped reading in the middle of a ticket received the whole ticket a second
 * time. The Android bridge has made the distinction since 1.0.6 (RelayClient).
 *
 *   · printer refuses the connection          → failed     (nothing left the bridge)
 *   · printer accepts and never reads (8 s)    → uncertain  (part of it may be on paper)
 *   · healthy printer                          → printed, bytes intact
 *   · printer that closes its socket between tickets → the next ticket still prints
 *   · a relay answer larger than 8 MB (captive portal) → refused, not buffered
 *
 *   node tools/bridge-relay-outcome-test.mjs
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { freePort } from './free-port.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
let checks = 0;
const ok = (cond, label, detail) => { assert.ok(cond, label + (detail !== undefined ? ' · ' + JSON.stringify(detail) : '')); checks++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const listen = (server) => new Promise((res, rej) => { server.once('error', rej); server.listen(0, '127.0.0.1', () => res(server.address().port)); });

const sockets = [];
// Healthy printer: records everything.
let healthyBytes = Buffer.alloc(0);
const healthy = net.createServer((s) => { sockets.push(s); s.on('data', (c) => { healthyBytes = Buffer.concat([healthyBytes, c]); }); s.on('error', () => {}); });
// Stuck printer: accepts and never reads.
// Never reading at all keeps the kernel from growing its receive buffer.
const stuck = net.createServer({ pauseOnConnect: true }, (s) => { sockets.push(s); s.on('error', () => {}); });
// Idle-closing printer: reads one ticket, then closes the socket (as cheap printers do).
let closerBytes = Buffer.alloc(0);
const closer = net.createServer((s) => { sockets.push(s); s.on('data', (c) => { closerBytes = Buffer.concat([closerBytes, c]); setTimeout(() => s.destroy(), 50); }); s.on('error', () => {}); });
let ports;
try {
  ports = { healthy: await listen(healthy), stuck: await listen(stuck), closer: await listen(closer) };
} catch (e) { console.log('○ skip bridge-relay-outcome: cannot listen on loopback here (' + (e.code || e.message) + ')'); process.exit(0); }
const refusedProbe = net.createServer(); const refusedPort = await listen(refusedProbe); await new Promise((r) => refusedProbe.close(r));

const receipt = randomBytes(9000);
const second = randomBytes(700);
// Under the relay's own 700 KB base64 cap (functions/api/print/_relay.js), and far above
// what loopback buffers swallow, so the write cannot finish.
const big = Buffer.alloc(500_000, 0x41);
const target = (port) => ({ ip: '127.0.0.1', port });
const queue = [
  [{ id: 'refused', kind: 'ticket', target: target(refusedPort), dataB64: Buffer.from([27, 64]).toString('base64') },
   { id: 'healthy', kind: 'ticket', target: target(ports.healthy), dataB64: receipt.toString('base64') },
   { id: 'closer-1', kind: 'ticket', target: target(ports.closer), dataB64: receipt.toString('base64') }],
  [{ id: 'closer-2', kind: 'ticket', target: target(ports.closer), dataB64: second.toString('base64') }],
];
/* The stuck printer gets batches of five 500 KB tickets (the relay's real claim size and
 * per-ticket cap) until one cannot be written: the first tickets only fill kernel buffers,
 * which is indistinguishable from paper and rightly counts as sent. */
let stuckN = 0;
const stuckBatch = () => Array.from({ length: 5 }, () => ({ id: 'stuck-' + (++stuckN), kind: 'ticket', target: target(ports.stuck), dataB64: big.toString('base64') }));
const token = 'kpb_' + randomBytes(32).toString('hex');
const acks = [];
let huge = false, polls = 0;
const relay = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  if (req.headers.authorization !== 'Bearer ' + token) { res.writeHead(401); res.end('{}'); return; }
  if (req.method === 'POST') { acks.push(JSON.parse(Buffer.concat(chunks).toString())); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"ok":true}'); return; }
  polls++;
  if (huge) { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<html>' + 'x'.repeat(9 * 1024 * 1024) + '</html>'); return; }
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: true, poll: 200, jobs: nextBatch() }));
});
// Serve the next batch only once the previous one is fully acknowledged.
let expected = 0;
function nextBatch() {
  if (acks.length < expected) return [];
  if (!queue.length) {
    if (acks.some((a) => /^stuck-/.test(a.id) && a.ok === false) || stuckN >= 40) return [];
    const batch = stuckBatch(); expected += batch.length;
    return batch;
  }
  const batch = queue.shift(); expected += batch.length;
  return batch;
}
const relayPort = await listen(relay);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-bridge-outcome-'));
const cfgPath = path.join(dir, 'cfg.json');
fs.writeFileSync(cfgPath, JSON.stringify({
  allowedTargets: [target(refusedPort), target(ports.healthy), target(ports.stuck), target(ports.closer)],
  relay: { token, merchant: 'outcome-shop', name: 'outcome-bridge', bridgeId: 'b-outcome', at: Date.now() },
}), { mode: 0o600 });
const bridgePort = await freePort();
/* KIWI_BRIDGE_BIN: the native Rust bridge, as tools/bridge-rust-parity-test.mjs
 * runs it. Same environment, same relay protocol, same verdicts. */
const BRIDGE_BIN = process.env.KIWI_BRIDGE_BIN;
const child = spawn(BRIDGE_BIN || process.execPath, BRIDGE_BIN ? [] : [path.join(ROOT, 'bridge/server.js')], {
  env: { ...process.env, KIWI_BRIDGE_PORT: String(bridgePort), KIWI_BRIDGE_CONFIG: cfgPath, HOME: dir,
    KIWI_RELAY_URL: 'http://127.0.0.1:' + relayPort, KIWI_PRINTER_KEEPALIVE_MS: '600000' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let log = ''; child.stdout.on('data', (d) => { log += d; }); child.stderr.on('data', (d) => { log += d; });
const cleanup = () => {
  try { child.kill('SIGKILL'); } catch {}
  for (const s of sockets) s.destroy();
  for (const srv of [healthy, stuck, closer, relay]) srv.close();
  fs.rmSync(dir, { recursive: true, force: true });
};
try {
  for (let i = 0; i < 400 && acks.length < 5; i++) await sleep(50);
  const by = (id) => acks.find((a) => a.id === id);
  ok(by('refused') && by('refused').outcome === 'failed' && by('refused').ok === false, 'a refused printer is acknowledged « failed » (nothing left the bridge, the relay requeues)', by('refused'));
  ok(by('healthy') && by('healthy').outcome === 'printed' && by('healthy').bytes === receipt.length, 'a healthy printer is acknowledged « printed » with its byte count', by('healthy'));
  ok(Buffer.compare(healthyBytes, receipt) === 0, 'the healthy printer receives the exact bytes');
  ok(by('closer-1') && by('closer-1').outcome === 'printed', 'the first ticket to an idle-closing printer prints', by('closer-1'));
  ok(by('closer-2') && by('closer-2').outcome === 'printed', 'a printer that closed its socket between tickets still gets the next one', by('closer-2'));
  ok(Buffer.compare(closerBytes, Buffer.concat([receipt, second])) === 0, 'and each of its tickets arrives exactly once');
  const stuckFail = () => acks.find((a) => /^stuck-/.test(a.id) && a.ok === false);
  for (let i = 0; i < 1200 && !stuckFail(); i++) await sleep(50);
  const st = stuckFail();
  ok(st && st.outcome === 'uncertain', 'a printer that stops reading mid-ticket is acknowledged « uncertain », never « failed » (no blind reprint)', st || { tickets: stuckN });
  ok(st && /printer timeout/.test(st.error), 'its error names the write timeout', st && st.error);
  ok(!acks.some((a) => /^stuck-/.test(a.id) && a.outcome === 'failed'), 'no ticket that reached the stuck printer is ever « failed »');
  const ids = acks.map((a) => a.id);
  ok(ids.length === new Set(ids).size, 'every ticket is acknowledged exactly once');

  // The rest of the stuck batch may still be writing (8 s each at most): let it finish.
  for (let i = 0; i < 1200 && acks.length < expected; i++) await sleep(50);
  // A captive portal or proxy page bigger than any real claim batch is refused, and polling goes on.
  huge = true;
  const before = polls;
  for (let i = 0; i < 100 && polls < before + 2; i++) await sleep(50);
  const status = await new Promise((resolve) => {
    http.get({ host: '127.0.0.1', port: bridgePort, path: '/kiwi/ping', headers: { Origin: 'https://kiwi-os.com' } }, (res) => {
      const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => {
        const cap = JSON.parse(Buffer.concat(c).toString()).capability;
        http.get({ host: '127.0.0.1', port: bridgePort, path: '/kiwi/relay', headers: { Origin: 'https://kiwi-os.com', 'X-Kiwi-Bridge-Capability': cap } }, (r2) => {
          const c2 = []; r2.on('data', (d) => c2.push(d)); r2.on('end', () => resolve(JSON.parse(Buffer.concat(c2).toString())));
        }).on('error', () => resolve(null));
      });
    }).on('error', () => resolve(null));
  });
  ok(polls >= before + 2, 'the bridge keeps polling after an oversized answer', { before, polls });
  ok(status && status.online === false && /response-too-large/.test(status.lastError), 'an answer larger than 8 MB is refused, not buffered', status && status.lastError);
  console.log('✓ bridge-relay-outcome · ' + checks + ' checks on the real desktop bridge (failed vs uncertain vs printed, idle-closed socket, oversized relay answer)');
} catch (e) {
  console.error('✗ bridge-relay-outcome: ' + e.message);
  console.error(log.split('\n').slice(-15).join('\n'));
  process.exitCode = 1;
} finally {
  cleanup();
}
