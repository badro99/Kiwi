#!/usr/bin/env node
/* tools/printer-socket-swift-test.mjs · the Kiwi Pro app's direct printer socket on iOS
 * (app/plugins/kiwi-printer-socket/ios/.../SocketAttempt.swift), compiled as shipped for
 * macOS (Network.framework is the same) and run against loopback "printers".
 *
 * Until 9 Dec 2026 one 4 s timer covered connecting AND sending: a ticket still flowing
 * to a slow printer at 4 s was cut and reported « timeout », like a printer never reached,
 * and the till sent it again through the bridge or the relay (two receipts).
 *
 *   · healthy printer                          → ok, exact bytes
 *   · refused connection                       → plain failure, not uncertain, said at once
 *   · slow printer, ticket takes over 4 s       → ok (the send has its own 8 s deadline)
 *   · printer that accepts and never reads      → « send-timeout », uncertain, at about 8 s
 *   · printer that drops the line mid-ticket    → « send-failed », uncertain
 *
 * Needs Xcode's swiftc on macOS. Elsewhere it prints « ○ printer-socket-swift not run ».
 */
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(root, 'app/plugins/kiwi-printer-socket/ios/Sources/KiwiPrinterSocket/SocketAttempt.swift');
const notRun = (why) => { console.log('○ printer-socket-swift not run: ' + why + '; the iOS socket was NOT executed'); process.exit(0); };
if (process.platform !== 'darwin') notRun('not macOS');
const swiftc = spawnSync('xcrun', ['--find', 'swiftc'], { encoding: 'utf8' });
if (swiftc.status !== 0) notRun('no swiftc (Xcode is not installed)');

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-socket-swift-'));
const sockets = [];
const servers = [];
let pass = 0, fail = 0;
const ok = (v, label) => { if (v) pass++; else { fail++; console.log('  ✗ ' + label); } };
const listen = (srv) => new Promise((res, rej) => { srv.once('error', rej); srv.listen(0, '127.0.0.1', () => { servers.push(srv); res(srv.address().port); }); });
try {
  fs.writeFileSync(path.join(work, 'main.swift'), `import Foundation
let a = CommandLine.arguments
let port = UInt16(a[1])!, bytes = Int(a[2])!, timeoutMs = Int(a[3])!
var payload = Data(count: bytes)
payload.withUnsafeMutableBytes { raw in for i in 0..<raw.count { raw[i] = UInt8(truncatingIfNeeded: i &* 31) } }
let attempt = SocketAttempt()
attempt.start(host: "127.0.0.1", port: port, data: bytes > 0 ? payload : nil, timeoutMs: timeoutMs) { o in
  let json: [String: Any] = ["ok": o.ok, "code": o.code ?? "", "bytes": o.bytes, "ms": o.ms, "uncertain": o.uncertain]
  print(String(data: try! JSONSerialization.data(withJSONObject: json), encoding: .utf8)!)
  exit(0)
}
dispatchMain()
`);
  const bin = path.join(work, 'attempt');
  const build = (sdk) => spawnSync('xcrun', ['swiftc', ...(sdk ? ['-sdk', sdk] : []), '-O', '-o', bin, SRC, path.join(work, 'main.swift')], { encoding: 'utf8' });
  let c = build();
  /* The Command Line Tools can ship an SDK newer than their own compiler. That says
   * nothing about our file: build against the newest installed SDK the compiler reads. */
  if (c.status !== 0 && /this SDK is not supported by the compiler/.test(c.stderr)) {
    const dir = path.dirname(spawnSync('xcrun', ['--show-sdk-path'], { encoding: 'utf8' }).stdout.trim());
    const sdks = fs.readdirSync(dir).map((f) => ({ f, v: (f.match(/^MacOSX(\d+)\.(\d+)\.sdk$/) || []).slice(1).map(Number) })).filter((x) => x.v.length).sort((a, b) => b.v[0] - a.v[0] || b.v[1] - a.v[1]);
    for (const { f } of sdks) {
      c = build(path.join(dir, f));
      if (c.status === 0) { console.log('  (compiled with ' + f + ': the default SDK is newer than this compiler)'); break; }
      if (!/this SDK is not supported by the compiler/.test(c.stderr)) break;
    }
  }
  if (c.status !== 0) { console.error('✗ SocketAttempt.swift does not compile:\n' + c.stderr); process.exit(1); }
  const attempt = (port, bytes, timeoutMs = 4000) => new Promise((resolve) => {
    const p = spawn(bin, [String(port), String(bytes), String(timeoutMs)]);
    let out = ''; p.stdout.on('data', (d) => { out += d; });
    const kill = setTimeout(() => p.kill('SIGKILL'), 20000);
    p.on('close', () => { clearTimeout(kill); try { resolve(JSON.parse(out)); } catch { resolve({ hung: true, out }); } });
  });
  const expected = (n) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (i * 31) & 0xff; return b; };

  let got = Buffer.alloc(0);
  const healthy = await listen(net.createServer((s) => { sockets.push(s); s.on('data', (d) => { got = Buffer.concat([got, d]); }); s.on('error', () => {}); }));
  let r = await attempt(healthy, 9131);
  await new Promise((res) => setTimeout(res, 200));
  ok(r.ok && r.bytes === 9131 && !r.uncertain, 'a healthy printer prints the 9 KB receipt ' + JSON.stringify(r));
  ok(Buffer.compare(got, expected(9131)) === 0, 'the printer receives the exact bytes');

  const probe = net.createServer(); const refused = await listen(probe); await new Promise((res) => probe.close(res));
  r = await attempt(refused, 2);
  ok(!r.ok && !r.uncertain && r.code !== 'send-failed' && r.code !== 'send-timeout', 'a refused printer is a plain failure, nothing sent ' + JSON.stringify(r));
  ok(r.code === 'refused' && r.ms < 1000, 'and it is said at once, so the till can try again (' + r.code + ', ' + r.ms + ' ms)');

  // A slow printer: reads 64 KB every 100 ms (~640 KB/s). A 5 MB ticket takes
  // well over the 4 s connect timeout but under the 8 s send deadline.
  const slow = await listen(net.createServer((s) => {
    sockets.push(s); s.on('error', () => {});
    s.pause();
    const tick = setInterval(() => { let n = 0; let chunk; while (n < 65536 && (chunk = s.read()) !== null) n += chunk.length; }, 100);
    s.on('close', () => clearInterval(tick));
  }));
  r = await attempt(slow, 5_000_000);
  ok(r.ok && !r.uncertain, 'a slow printer still receives a ticket that takes longer than the 4 s connect timeout ' + JSON.stringify(r));
  ok(r.ms > 4000, 'the slow ticket really outlasted the 4 s connect timeout (' + r.ms + ' ms)');

  const stuck = await listen(net.createServer({ pauseOnConnect: true }, (s) => { sockets.push(s); s.on('error', () => {}); }));
  r = await attempt(stuck, 8_000_000);
  ok(!r.ok && r.code === 'send-timeout' && r.uncertain === true, 'a printer that never reads gives an uncertain send-timeout ' + JSON.stringify(r));
  ok(r.ms >= 7500 && r.ms < 12000, 'at the 8 s send deadline (' + r.ms + ' ms)');

  const dropper = await listen(net.createServer((s) => { sockets.push(s); s.on('error', () => {}); s.once('data', () => s.resetAndDestroy()); }));
  r = await attempt(dropper, 8_000_000);
  ok(!r.ok && r.code === 'send-failed' && r.uncertain === true, 'a printer that drops the line mid-ticket is uncertain, never resent elsewhere ' + JSON.stringify(r));

  r = await attempt(healthy, 0);
  ok(r.ok && !r.uncertain, 'a probe (no ticket) still just connects ' + JSON.stringify(r));

  if (fail) { console.error('✗ printer-socket-swift: FAIL ' + fail + ' / ' + (pass + fail)); process.exitCode = 1; }
  else console.log('✓ printer-socket-swift · ' + pass + ' checks on the app’s iOS SocketAttempt (healthy, refused, slow, stuck, dropped, probe)');
} finally {
  for (const s of sockets) s.destroy();
  for (const srv of servers) srv.close();
  fs.rmSync(work, { recursive: true, force: true });
}
