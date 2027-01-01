#!/usr/bin/env node
/* bridge-desktop-app-test · « Kiwi Imprimante » on a real Windows or Mac, as a shop lives it.
 *
 *   node tools/bridge-desktop-app-test.mjs <app> <7.0.0> <9.0.0> <test key>
 *
 * 7.0.0 and 9.0.0 are the same app, built to trust a throwaway update key.
 *
 * It installs, prints, crashes, updates and removes the app on the machine that
 * runs it, so it only runs on a throwaway CI machine (.github/workflows/
 * printer-app.yml). Everywhere else it says so and stops.
 *
 * What it proves: a double click replaces the 1.4.0 bridge shops have today and
 * its hand-made start-up file; the app starts with the session; a second double
 * click never makes a second bridge; raw bytes reach an installed printer
 * unchanged; a crash repairs itself; an update is taken only when its digest is
 * right and its signature ours; uninstalling leaves nothing running. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { envelope } from './publish-printer-app.mjs';
import { execFileSync, spawn, spawnSync } from 'node:child_process';

const WIN = process.platform === 'win32', MAC = process.platform === 'darwin';
if (!process.env.CI || !(WIN || MAC) || !process.argv[2]) {
  console.log('○ bridge-desktop-app not run: it installs the app on this machine, so it only runs in .github/workflows/printer-app.yml');
  process.exit(0);
}
const [app, trial, next, keyFile] = process.argv.slice(2).map((p) => path.resolve(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
setTimeout(() => { console.error('✗ stuck for 6 minutes'); process.exit(1); }, 360000).unref();
let n = 0;
const ok = (v, what) => { assert.ok(v, what); n++; console.log('  ✓ ' + what); };
const ORIGIN = { Origin: 'https://kiwi-os.com' };
const ping = async (port) => { try { return await (await fetch(`http://127.0.0.1:${port}/kiwi/ping`, { headers: ORIGIN, signal: AbortSignal.timeout(1500) })).json(); } catch { return null; } };
const bridges = async () => (await Promise.all([9110, 9111, 9112, 9113, 9114].map(async (port) => ({ port, p: await ping(port) })))).filter((b) => b.p?.ok);
async function until(what, test, seconds = 40) {
  const end = Date.now() + seconds * 1000;
  for (;;) { const v = await test(); if (v) return v; if (Date.now() > end) throw new Error('timeout: ' + what + ' · ' + JSON.stringify(await bridges())); await sleep(400); }
}
const ps = (script) => execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', "$ErrorActionPreference='Stop';" + script], { encoding: 'utf8', timeout: 90000 }).trim();
const windows = () => (WIN ? ps("Get-Process | Where-Object { $_.MainWindowTitle -or $_.ProcessName -match 'kiwi' } | ForEach-Object { $_.ProcessName + ' [' + $_.MainWindowTitle + '] ' + $_.Path } | Out-String") : '');
const home = os.homedir();
const root = WIN ? path.join(process.env.LOCALAPPDATA, 'Kiwi Imprimante') : path.join(home, 'Applications/Kiwi Imprimante.app');
const installed = WIN ? path.join(root, 'Kiwi Imprimante.exe') : path.join(root, 'Contents/MacOS/kiwi-imprimante');
const startup = WIN ? path.join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs/Startup/kiwi-printer.cmd') : '';
const plist = path.join(home, 'Library/LaunchAgents/com.kiwi.printer-bridge.plist');
const version = spawnSync(app, ['--version'], { encoding: 'utf8' }).stdout.trim();
ok(/^\d+\.\d+\.\d+$/.test(version), 'the app says its version: ' + version);

/* Where updates come from in this test; the app inherits it from our environment. */
const good = (m) => envelope(m, fs.readFileSync(keyFile));
let offered = '{}';
const site = http.createServer((req, res) => {
  if (req.url === '/downloads/kiwi-imprimante.json') { res.end(offered); return; }
  if (req.url === '/downloads/next') { res.end(fs.readFileSync(next)); return; }
  res.statusCode = 404; res.end('{}');
});
await new Promise((r) => site.listen(0, '127.0.0.1', r));
const clean = { ...process.env };
for (const k of Object.keys(clean)) if (k.startsWith('KIWI_')) delete clean[k];
const doubleClick = (file) => { const c = spawn(file, [], { env: clean, stdio: 'ignore', detached: true }); c.unref(); return new Promise((r, no) => { const t = setTimeout(() => no(new Error('still open after 60 s, probably a message on screen: ' + windows())), 60000); c.once('exit', () => { clearTimeout(t); r(); }); }); };

// 1 · the bridge shops have today, started from their downloads
if (WIN && process.env.OLD_BRIDGE) {
  spawn(process.env.OLD_BRIDGE, [], { stdio: 'ignore', detached: true }).unref();
  const old = await until('the 1.4.0 bridge', async () => (await bridges())[0]);
  ok(old.p.version === '1.4.0', 'the published 1.4.0 bridge runs on port ' + old.port);
  fs.mkdirSync(path.dirname(startup), { recursive: true });
  fs.writeFileSync(startup, '@echo off\r\nset KIWI_BRIDGE_PORT=9110\r\nstart "" /min "%USERPROFILE%\\Downloads\\kiwi-printer-bridge-win.exe"\r\n');
}

// 2 · one double click
const t0 = Date.now();
await doubleClick(app);
const first = await until('the installed app', async () => (await bridges()).find((b) => b.p.version === version));
console.log('    ready in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
ok(first.p.desktop === true && first.port === 9110, 'one double click: installed, running, on the usual port');
ok(fs.existsSync(installed), 'it lives in the user\'s own folder');
ok((await bridges()).length === 1, 'the old bridge is gone, one bridge left');
if (WIN) {
  ok(!fs.existsSync(startup), 'the hand-made start-up file is gone');
  ok(ps("(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run').'Kiwi Imprimante'") === `"${installed}" --background`, 'it starts with the Windows session');
  ok(ps("(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\KiwiImprimante').DisplayVersion") === version, 'it is in the list of installed apps');
  ok(fs.existsSync(path.join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs/Kiwi Imprimante.lnk')), 'it is in the Start menu');
  ok(ps(`(Get-Item '${installed}').VersionInfo.ProductName`) === 'Kiwi Imprimante', 'Windows shows its name');
} else ok(fs.readFileSync(plist, 'utf8').includes('--service'), 'it starts with the Mac session');
await doubleClick(app);
await sleep(1500);
ok((await bridges()).length === 1, 'a second double click opens the page, not a second bridge');

// 3 · a ticket, byte for byte, on a printer this computer knows
const cap = first.p.capability;
const call = async (url, body) => { const r = await fetch('http://127.0.0.1:9110' + url, { method: body ? 'POST' : 'GET', headers: { ...ORIGIN, 'X-Kiwi-Bridge-Capability': cap, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return r.json(); };
const bytes = Buffer.concat([Buffer.from([0x1b, 0x40, 0x1b, 0x70, 0, 25, 250, 0, 0xff, 0x80, 0x0c]), Buffer.from('KIWI TEST\n'), Buffer.from([0x1d, 0x56, 0])]);
const printerName = WIN ? 'Kiwi Test POS-80' : 'Kiwi_Test_POS80';
let received = Buffer.alloc(0), tcp, out;
if (WIN) {
  out = path.join(os.tmpdir(), 'kiwi-out.prn');
  ps(`Add-PrinterDriver -Name 'Generic / Text Only'; Add-PrinterPort -Name '${out}'; Add-Printer -Name '${printerName}' -DriverName 'Generic / Text Only' -PortName '${out}'`);
} else {
  tcp = net.createServer((s) => { s.on('data', (d) => { received = Buffer.concat([received, d]); }); s.on('error', () => {}); });
  await new Promise((r) => tcp.listen(19100, '127.0.0.1', r));
  execFileSync('sudo', ['lpadmin', '-p', printerName, '-E', '-v', 'socket://127.0.0.1:19100', '-m', 'drv:///sample.drv/generic.ppd'], { stdio: 'inherit' });
}
const seen = await call('/kiwi/printers');
console.log('    printers: ' + JSON.stringify(seen.details));
const mine = seen.details.find((p) => p.name === printerName);
ok(seen.printers.includes(printerName) && mine.receipt && !mine.virtual, 'the printer is listed, and recognised as a till printer');
if (WIN) ok(seen.details.filter((p) => /PDF|XPS/.test(p.name)).every((p) => p.virtual), '« Print to PDF » is not offered as a printer');
ok((await call('/kiwi/print', { printerName, dataB64: bytes.toString('base64') })).error === 'printer-target-not-saved', 'an unknown printer is refused until it is chosen');
await call('/kiwi/targets', { action: 'save', target: { osPrinter: printerName } });
const sent = await call('/kiwi/print', { printerName, dataB64: bytes.toString('base64'), check: true });
console.log('    answer: ' + JSON.stringify(sent));
ok(sent.ok && sent.bytes === bytes.length, 'the ticket is accepted');
await until('the paper', () => (WIN ? fs.existsSync(out) && fs.readFileSync(out).includes(bytes) : received.includes(bytes)));
ok(true, 'the printer received exactly the bytes Kiwi sent (drawer, text, cut)');
if (WIN) ok(sent.state === 'printed', 'and the app knows it came out');
const times = [];
for (let i = 0; i < 10; i++) { const t = performance.now(); await call('/kiwi/print', { printerName, dataB64: bytes.toString('base64') }); times.push(performance.now() - t); }
times.sort((a, b) => a - b);
console.log('    TIMING app median ' + times[5].toFixed(0) + ' ms, slowest ' + times[9].toFixed(0) + ' ms');
if (WIN) {
  ps(`Suspend-PrintJob -ErrorAction SilentlyContinue -PrinterName '${printerName}' -ID 0 2>$null; (Get-CimInstance Win32_Printer -Filter "Name='${printerName}'") | Invoke-CimMethod -MethodName Pause | Out-Null`);
  const held = await call('/kiwi/print', { printerName, dataB64: bytes.toString('base64'), check: true });
  ok(held.ok && ['waiting', 'blocked'].includes(held.state), 'a paused printer is not reported as printed: ' + held.state);
}

// 4 · a crash repairs itself
if (WIN) {
  const pid = ps('(Get-NetTCPConnection -LocalPort 9110 -State Listen).OwningProcess');
  ps(`Stop-Process -Force -Id ${pid}`);
  await until('a restart', async () => { const b = await bridges(); return b.length === 1 && ps('(Get-NetTCPConnection -LocalPort 9110 -State Listen -ErrorAction SilentlyContinue).OwningProcess') !== pid; });
} else {
  const pid = execFileSync('lsof', ['-nP', '-tiTCP:9110', '-sTCP:LISTEN'], { encoding: 'utf8' }).trim();
  process.kill(Number(pid), 'SIGKILL');
  await until('a restart', async () => (await bridges()).length === 1 && spawnSync('lsof', ['-nP', '-tiTCP:9110', '-sTCP:LISTEN'], { encoding: 'utf8' }).stdout.trim() !== pid);
}
ok(true, 'killed, it comes back by itself');

// 5 · updates: only ours, only intact
const body = fs.readFileSync(next), key = MAC ? 'mac' : process.env.APP_KEY || 'win-x64';
const sha256 = createHash('sha256').update(body).digest('hex');
const restartWithTestSite = async () => {
  await call('/kiwi/quit', {});
  await until('the stop', async () => !(await bridges()).length);
  const env = { ...clean, KIWI_RELAY_URL: `http://127.0.0.1:${site.address().port}`, KIWI_UPDATE_DELAY_MS: '500', KIWI_UPDATE_QUIET_MS: '0' };
  spawn(installed, [WIN ? '--background' : '--service'], { env, stdio: 'ignore', detached: true }).unref();
  await until('the start', async () => (await bridges()).length === 1);
};
const refuses = async (offer, still, what) => {
  offered = offer;
  await restartWithTestSite();
  await sleep(4000);
  ok((await bridges())[0].p.version === still, what);
};
const manifest = { version: '9.0.0', files: { [key]: { path: '/downloads/next', sha256, size: body.length } } };
await refuses(good(manifest), version, 'the published app refuses an update signed by someone else');
await doubleClick(trial);
await until('version 7.0.0', async () => { const b = await bridges(); return b.length === 1 && b[0].p.version === '7.0.0'; });
ok(true, 'a newer download replaces the installed app');
await refuses(JSON.stringify(manifest), '7.0.0', 'an unsigned update is refused');
await refuses(good({ ...manifest, files: { [key]: { ...manifest.files[key], sha256: sha256.replace(/^./, (c) => (c === '0' ? '1' : '0')) } } }), '7.0.0', 'a file with the wrong digest is refused');
offered = good(manifest);
await restartWithTestSite();
if (MAC) {
  /* Started by hand here, so launchd does not restart it: start it once, as launchd would. */
  await until('the swap', async () => !(await bridges()).length);
  spawn(installed, ['--service'], { env: clean, stdio: 'ignore', detached: true }).unref();
}
const updated = await until('version 9.0.0', async () => (await bridges()).find((b) => b.p.version === '9.0.0'));
ok(updated.port === 9110 && updated.p.capability === cap, 'a signed, intact update is taken, and the till stays recognised');

// 6 · removal
if (WIN) execFileSync(installed, ['--uninstall'], { stdio: 'ignore' }); else await call('/kiwi/uninstall', {});
await until('the removal', async () => !(await bridges()).length && !fs.existsSync(root));
ok(true, 'uninstalled: nothing runs, the folder is gone');
if (WIN) {
  ok(ps("(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run').'Kiwi Imprimante'") === '', 'it no longer starts with Windows');
  ok(!fs.existsSync(path.join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs/Kiwi Imprimante.lnk')), 'and left the Start menu');
} else ok(!fs.existsSync(plist), 'it no longer starts with the Mac');
site.close(); if (tcp) tcp.close();
console.log(`bridge-desktop-app-test: ${n} checks ✓`);
process.exit(0);
