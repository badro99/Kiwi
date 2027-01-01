#!/usr/bin/env node
/* printer-store-test · « Kiwi Imprimante » installed the Microsoft Store way, on a throwaway Windows.
 *
 *   node tools/printer-store-test.mjs <package.msix>     (only in .github/workflows/printer-app.yml)
 *
 * Opening it starts the bridge on the usual port, it prints raw bytes, it writes no
 * start-up entry of its own (Windows has one from the package), and removing the
 * package stops it. */
import assert from 'node:assert/strict';
import net from 'node:net';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

if (!process.env.CI || process.platform !== 'win32' || !process.argv[2]) { console.log('○ printer-store not run: it installs a package, so it only runs in .github/workflows/printer-app.yml'); process.exit(0); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;
const ok = (v, what) => { assert.ok(v, what); n++; console.log('  ✓ ' + what); };
const ps = (s) => execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', "$ErrorActionPreference='Stop';" + s], { encoding: 'utf8', timeout: 90000 }).trim();
const H = { Origin: 'https://kiwi-os.com' };
const ping = async () => { try { return await (await fetch('http://127.0.0.1:9110/kiwi/ping', { headers: H, signal: AbortSignal.timeout(1500) })).json(); } catch { return null; } };
async function until(what, test, seconds = 30) { const end = Date.now() + seconds * 1000; for (;;) { const v = await test(); if (v) return v; if (Date.now() > end) throw new Error('timeout: ' + what); await sleep(300); } }

let got = Buffer.alloc(0);
const printer = net.createServer((s) => { s.on('data', (d) => { got = Buffer.concat([got, d]); }); s.on('error', () => {}); });
await new Promise((r) => printer.listen(19100, '127.0.0.1', r));
ps("Add-PrinterDriver -Name 'Generic / Text Only'; Add-PrinterPort -Name 'KIWITEST' -PrinterHostAddress '127.0.0.1' -PortNumber 19100; Add-Printer -Name 'Kiwi Test POS-80' -DriverName 'Generic / Text Only' -PortName 'KIWITEST'");
ps(`Add-AppxPackage -Path '${path.resolve(process.argv[2])}'`);
const family = ps("(Get-AppxPackage KiwiEssai.Imprimante).PackageFamilyName");
ok(family, 'Windows installs the package: ' + family);
const t0 = Date.now();
ps(`Start-Process 'shell:AppsFolder\\${family}!Kiwi'`);
const p = await until('the app', ping);
ok(p.desktop === true, 'opened, it answers the till in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
ok(/WindowsApps/.test(ps("(Get-Process kiwi-imprimante | Select-Object -First 1).Path")), 'it runs from the folder Windows protects');
const post = async (u, body) => (await fetch('http://127.0.0.1:9110' + u, { method: 'POST', headers: { ...H, 'Content-Type': 'application/json', 'X-Kiwi-Bridge-Capability': p.capability }, body: JSON.stringify(body) })).json();
await post('/kiwi/targets', { action: 'save', target: { osPrinter: 'Kiwi Test POS-80' } });
const bytes = Buffer.from([0x1b, 0x70, 0, 25, 250, 0x4b, 0x69, 0x77, 0x69, 0x0a, 0x1d, 0x56, 0]);
const a = await post('/kiwi/print', { printerName: 'Kiwi Test POS-80', dataB64: bytes.toString('base64') });
console.log('    answer: ' + JSON.stringify(a));
await until('the paper', () => got.includes(bytes));
ok(true, 'the printer received exactly the bytes Kiwi sent');
ok(!ps("(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -ErrorAction SilentlyContinue).'Kiwi Imprimante'"), 'no start-up entry of its own');
ps("Get-AppxPackage KiwiEssai.Imprimante | Remove-AppxPackage");
await until('the app to stop', async () => !(await ping()));
ok(true, 'removed by Windows, nothing runs');
printer.close();
console.log(`printer-store-test: ${n} checks ✓`);
process.exit(0);
