#!/usr/bin/env node
/* Employé · le panneau « Pointage à corriger » ne se reconstruit plus sous le doigt (r22, employee#A2).
 * assets/employee-live.js retirait et recréait tout le panneau à chaque rafraîchissement : un
 * employé qui lisait plusieurs corrections, ou avait le bouton d'une ligne sélectionné, perdait
 * le focus et sa place dès qu'une décision du responsable arrivait. Vrai Chromium, vrai client
 * (assets/employee-live.js), /api/employee simulé : trois pointages tardifs, une décision qui
 * arrive, la langue qui change, une ligne masquée.
 * EMPLOYEE_LIVE_SRC remplace assets/employee-live.js (preuve rouge avant). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(ROOT, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || process.env.CHROME_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const H = 3600000;
let corrections = [];
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/assets/tokens.css"><link rel="stylesheet" href="/assets/employee-trade-shell.css"></head>
<body><main id="main-content"><p>Planning de la semaine</p></main><script src="/assets/employee-live.js"></script></body></html>`);
    return;
  }
  if (url.pathname === '/api/employee') {
    if (req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/json', Date: new Date().toUTCString() });
      res.end(JSON.stringify({ merchant: 'm-focus', employee: { id: 'a', firstName: 'Alice' }, store: { timezone: 'Africa/Casablanca' }, corrections }));
      return;
    }
    res.writeHead(503, { 'content-type': 'application/json' }); res.end('{"error":"busy"}');   // punches stay queued
    return;
  }
  const rel = url.pathname.slice(1);
  if (rel === 'assets/employee-live.js' && process.env.EMPLOYEE_LIVE_SRC) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(fs.readFileSync(process.env.EMPLOYEE_LIVE_SRC)); return; }
  const file = path.join(ROOT, rel);
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(file)) {
    res.writeHead(200, { 'content-type': rel.endsWith('.css') ? 'text/css' : 'text/javascript' }); res.end(fs.readFileSync(file)); return;
  }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('employee-corrections-focus', { browser });

async function open(t) {
  corrections = [];
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const now = Date.now();
  await p.evaluateOnNewDocument((queue) => { localStorage.setItem('kiwiEmployeePunchQueue:m-focus:a', JSON.stringify(queue)); }, [
    { kind: 'clock-in', opId: 'late-1', at: now - 15 * H, code: '', progress: null, reported: true },
    { kind: 'clock-out', opId: 'late-2', at: now - 14 * H, code: '', progress: null, reported: true },
    { kind: 'clock-in', opId: 'late-3', at: now - 13 * H, code: '', progress: null, reported: true },
  ]);
  // coverage: surface=employee locale=fr viewport=phone
  await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' });
  await p.waitForFunction(() => window.KiwiEmployeeLive);
  await p.evaluate(() => window.KiwiEmployeeLive.refresh());
  await p.waitForFunction(() => document.querySelectorAll('#employee-punch-corrections button').length === 3, { timeout: 8000 });
  /* The employee is reading: the second row's button is focused, each node is marked. */
  await p.evaluate(() => {
    const panel = document.getElementById('employee-punch-corrections');
    panel.__seen = 'panel';
    [...panel.querySelectorAll('button')].forEach((b, i) => { b.__seen = 'row-' + (i + 1); });
    panel.querySelectorAll('button')[1].focus();
  });
  return p;
}
const state = (p) => p.evaluate(() => {
  const panel = document.getElementById('employee-punch-corrections');
  const a = document.activeElement;
  return { panelKept: !!panel && panel.__seen === 'panel', focused: a && a.__seen || (a && a.tagName), rows: panel ? [...panel.querySelectorAll('button')].map((b) => b.__seen || 'new') : [], text: panel ? panel.innerText.replace(/\s+/g, ' ') : '' };
});

await T.run('une décision du responsable arrive : la ligne lue garde le focus, le panneau n’est pas reconstruit', async (t) => {
  const p = await open(t);
  corrections = [{ opId: 'late-1', status: 'approved' }];
  await p.evaluate(() => window.KiwiEmployeeLive.refresh());
  await p.waitForFunction(() => /Approuvé par le responsable/.test(document.getElementById('employee-punch-corrections')?.innerText || ''), { timeout: 8000 });
  const s = await state(p);
  assert.equal(s.panelKept, true, 'the panel is the same node');
  assert.deepEqual(s.rows, ['row-1', 'row-2', 'row-3'], 'every row is the same node: ' + JSON.stringify(s.rows));
  assert.equal(s.focused, 'row-2', 'the focused button keeps focus (old code dropped it on the body): ' + s.focused);
  assert.match(s.text, /Approuvé par le responsable/);
  assert.deepEqual(p.errors, []);
});

await T.run('un simple rafraîchissement et un changement de langue ne déplacent rien', async (t) => {
  const p = await open(t);
  await p.evaluate(() => window.KiwiEmployeeLive.refresh());
  await p.evaluate(() => { document.documentElement.lang = 'en'; });
  await p.waitForFunction(() => /Punch to be corrected/.test(document.getElementById('employee-punch-corrections')?.innerText || ''));
  const s = await state(p);
  assert.equal(s.panelKept, true);
  assert.deepEqual(s.rows, ['row-1', 'row-2', 'row-3']);
  assert.equal(s.focused, 'row-2', 'focus survives the language change: ' + s.focused);
  assert.match(s.text, /Dismiss this punch from this phone/);
  assert.equal(await p.evaluate(() => document.getElementById('employee-punch-corrections').dir), 'ltr');
});

await T.run('masquer la ligne lue : le focus passe à la ligne suivante, pas au haut de page', async (t) => {
  const p = await open(t);
  await p.evaluate(() => document.activeElement.click());
  await p.waitForFunction(() => document.querySelectorAll('#employee-punch-corrections button').length === 2, { timeout: 8000 });
  const s = await state(p);
  assert.deepEqual(s.rows, ['row-1', 'row-3'], 'only the dismissed row went away');
  assert.equal(s.focused, 'row-3', 'focus lands on the row that took its place: ' + s.focused);
});

server.closeAllConnections();
await new Promise((resolve) => server.close(resolve));
await browser.close();
await T.finish();
