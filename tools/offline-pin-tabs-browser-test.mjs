#!/usr/bin/env node
/* Caisse · le budget des codes hors ligne tient quand plusieurs onglets essaient en même temps (r22, pairing#A2).
 * assets/caisse-pairing/offline-codes.js ne laissait passer qu'un essai à la fois, mais par onglet
 * (offlineBudget.busy vit en mémoire) : deux onglets ou deux fenêtres de la même caisse lançaient
 * chacun leur dérivation avant que le budget ait compté la première, et chacun comptait un échec de plus.
 * Vrais Chromium, vraie mémoire locale partagée entre onglets, vrai PBKDF2 (un million de tours),
 * vrais assets/caisse-pairing/offline-budget.js et offline-codes.js (les parties du fichier livré).
 * OFFLINE_CODES_SRC remplace offline-codes.js (preuve rouge avant). */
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

const MERCHANT = 'essai-onglets';
const code = String(1230 + 4), wrong = String(9000 + 9);   // fixture codes, never a store's
const read = (rel, env) => fs.readFileSync(process.env[env] || path.join(ROOT, rel), 'utf8');
const pairing = () => `(function () {
  window.__toasts = []; window.__derivations = 0;
  var derive = crypto.subtle.deriveBits.bind(crypto.subtle);
  crypto.subtle.deriveBits = function () { window.__derivations++; return derive.apply(null, arguments); };
  function toast(m) { window.__toasts.push(m); }
  function activeVenue() { return { merchant: ${JSON.stringify(MERCHANT)} }; }
${read('assets/caisse-pairing/offline-budget.js')}
${read('assets/caisse-pairing/offline-codes.js', 'OFFLINE_CODES_SRC')}
  window.__pin = { remember: rememberOfflinePin, verify: verifyOfflinePin, budget: offlineBudget };
})();`;
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end('<!doctype html><meta charset="utf-8"><title>caisse</title><script src="/pairing.js"></script>'); return; }
  if (url.pathname === '/pairing.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(pairing()); return; }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('offline-pin-tabs', { browser });

/* One device (one profile), `n` tabs of the till, the manager's code remembered offline. */
async function device(t, n) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const tabs = [];
  for (let i = 0; i < n; i++) {
    const p = t.watch(await ctx.newPage());
    p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message));
    await p.goto(base, { waitUntil: 'load' });
    await p.waitForFunction(() => window.__pin);
    tabs.push(p);
  }
  const who = await tabs[0].evaluate((m, c) => window.__pin.remember(m, c, { id: 'gerant', role: 'manager' }).then((s) => !!s), MERCHANT, code);
  assert.equal(who, true, 'the code is remembered for offline use');
  for (const p of tabs) await p.evaluate(() => { window.__derivations = 0; });
  return tabs;
}
const guess = (p, value) => p.evaluate((m, v) => window.__pin.verify(m, v).then((s) => (s ? s.id : null)), MERCHANT, value);
const wait = (p) => p.evaluate((m) => window.__pin.budget.check(m), MERCHANT);
const failures = (p) => p.evaluate((m) => JSON.parse(localStorage.getItem('kiwi:caisse:offline-pin-budget:v1:' + encodeURIComponent(m)) || '{}').failures || 0, MERCHANT);
const derivations = async (tabs) => (await Promise.all(tabs.map((p) => p.evaluate(() => window.__derivations)))).reduce((a, b) => a + b, 0);

await T.run('deux onglets, quatre échecs déjà comptés : le cinquième essai ne passe qu’une fois', async (t) => {
  const tabs = await device(t, 2);
  for (let i = 0; i < 4; i++) assert.equal(await guess(tabs[i % 2], wrong), null);
  assert.equal(await failures(tabs[0]), 4);
  for (const p of tabs) await p.evaluate(() => { window.__derivations = 0; });
  const both = await Promise.all(tabs.map((p) => guess(p, wrong)));
  assert.deepEqual(both, [null, null]);
  assert.equal(await derivations(tabs), 1, 'one derivation on the device (old code ran one per tab)');
  assert.equal(await failures(tabs[1]), 5, 'one failure counted');
  assert.equal(await wait(tabs[1]), 30, 'the first lock is 30 s, not doubled by a parallel guess');
  assert.deepEqual(tabs.flatMap((p) => p.errors), []);
});

await T.run('cinq onglets essaient en même temps : un seul essai compte, le bon code passe ensuite', async (t) => {
  const tabs = await device(t, 5);
  const all = await Promise.all(tabs.map((p) => guess(p, wrong)));
  assert.deepEqual(all, [null, null, null, null, null]);
  assert.equal(await derivations(tabs), 1, 'five tabs, one guess tried (old code: five)');
  assert.equal(await failures(tabs[0]), 1, 'one failure counted: the busy tabs were refused, not charged');
  assert.equal(await wait(tabs[0]), 0, 'no lock after one failure');
  assert.equal(await guess(tabs[3], code), 'gerant', 'the right code is accepted from another tab once the first attempt ended');
  assert.deepEqual(tabs.flatMap((p) => p.errors), []);
});

await T.run('un onglet dérive : le bon code tapé dans un autre onglet est refusé sans être compté', async (t) => {
  const tabs = await device(t, 2);
  const first = guess(tabs[0], wrong);
  await tabs[1].waitForFunction(() => navigator.locks.query().then((q) => q.held.length > 0), { timeout: 4000 });
  assert.equal(await guess(tabs[1], code), null, 'busy on the device');
  assert.equal(await first, null);
  assert.equal(await failures(tabs[1]), 1, 'only the wrong guess is counted');
  assert.equal(await guess(tabs[1], code), 'gerant');
});

server.closeAllConnections();
await new Promise((resolve) => server.close(resolve));
await browser.close();
await T.finish();
