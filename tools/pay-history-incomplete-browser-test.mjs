#!/usr/bin/env node
/* Paie · l'historique de l'année ne se dit jamais complet quand la lecture s'arrête (r22, planning#A2).
 * assets/planning/pay-statement.js lisait l'archive cinquante pages au plus puis montrait l'année
 * et ses totaux comme s'ils étaient entiers : au-delà, les relevés manquaient sans un mot, et le
 * récapitulatif imprimé pour le comptable sous-estimait les montants. Vrai Chromium, vrai module ;
 * l'archive est simulée avec soixante pages d'un relevé chacune (le curseur du serveur suit).
 *  1. après cinquante pages, l'écran dit « Historique incomplet » et propose de lire la suite ;
 *  2. le récapitulatif imprimé le dit aussi ;
 *  3. « Lire la suite » lit le reste : soixante relevés, le message disparaît.
 * PAY_STATEMENT_SRC remplace assets/planning/pay-statement.js (preuve rouge avant). */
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

const page = (lang) => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"></head><body>
<script>
  window.KiwiVenue = { getCurrentVenueData: () => ({ slug: 'essai-paie', name: 'TEST KIWI' }) };
  window.__kiwiTeamV2 = { periodKind: 'month' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  window.core = {
    hours: { payrollAccess: () => 'full' }, teamKey: () => 'team-essai', trLang: () => ${JSON.stringify(lang)}, esc,
    getMembers: () => [{ id: 'mem-a', name: 'Amina' }], paidMembers: () => window.core.getMembers(),
    buildPeriod: () => ({ days: Array.from({ length: 30 }, (_, i) => '2026-11-' + String(i + 1).padStart(2, '0')) }),
    memberFullName: (m) => m.name, toast: () => {},
    payCents: (v) => Math.round((parseFloat(String(v).replace(',', '.')) || 0) * 100), fmtPay: (n) => n.toFixed(2),
    modal: ({ body, foot }) => {
      const el = document.createElement('div');
      el.innerHTML = '<div class="kiwi-modal-body">' + body + '</div><div>' + foot + '</div>';
      document.body.appendChild(el);
      return { el, close() { el.remove(); } };
    },
  };
  /* Sixty statements of 2026, newest first, one per page. */
  window.__pages = 0;
  const statement = (i) => ({ id: 's' + i, number: 'RP-' + i, memberId: 'mem-a', memberName: 'Amina', periodStart: '2026-' + String(1 + (i % 11)).padStart(2, '0') + '-01', periodEnd: '2026-01-31', grossCents: 100000, advanceCents: 0, netCents: 100000, rated: 1 });
  window.archive = {
    forPeriod: async () => ({ advances: {}, statements: [], tillAdvances: {} }),
    list: async (before) => { window.__pages++; const i = before ? Number(before.slice(1)) : 0; return { statements: [statement(i)], nextCursor: i + 1 < 60 ? 'c' + (i + 1) : null }; },
    saveAdvances: async () => ({ ok: true }), issue: async () => ({ ok: true }),
  };
</script>
<script type="module">
  import { openPayStatement } from '/assets/planning/pay-statement.js';
  window.openIt = () => openPayStatement(window.core, '*', window.archive);
  window.ready = true;
</script></body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(page(url.searchParams.get('lang') || 'fr')); return; }
  const rel = url.pathname.slice(1);
  if (rel === 'assets/planning/pay-statement.js' && process.env.PAY_STATEMENT_SRC) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(fs.readFileSync(process.env.PAY_STATEMENT_SRC)); return; }
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(path.join(ROOT, rel))) { res.writeHead(200, { 'content-type': rel.endsWith('.css') ? 'text/css' : 'text/javascript' }); res.end(fs.readFileSync(path.join(ROOT, rel))); return; }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('pay-history-incomplete', { browser });

async function open(t, lang = 'fr') {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(`http://127.0.0.1:${port}/?lang=${lang}`, { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => window.ready);
  await p.evaluate(() => { localStorage.clear(); window.openIt(); });
  await p.waitForSelector('[data-pay-history-open]');
  await p.click('[data-pay-history-open]');
  await p.waitForSelector('[data-pay-history-member]', { timeout: 8000 });
  return p;
}
const history = (p) => p.$eval('[data-pay-history]', (n) => n.innerText.replace(/\s+/g, ' '));

await T.run('cinquante pages lues sur soixante : l’écran et le récapitulatif imprimé disent « incomplet », la suite se lit', async (t) => {
  const p = await open(t);
  assert.equal(await p.evaluate(() => window.__pages), 50, 'the page budget stops the first read');
  assert.match(await history(p), /Amina · 50 relevés/, 'fifty statements read so far');
  assert.match(await history(p), /Historique incomplet : l’archive compte plus de relevés que ce qui a été lu/, 'the screen says the year is incomplete (old code presented 50 as the whole year)');
  assert.equal(await p.$eval('[data-pay-history-incomplete]', (n) => n.getAttribute('role')), 'status');

  t.step('printed summary for the accountant');
  await p.click('[data-pay-history-print]');
  await p.waitForSelector('iframe[data-pay-preview]', { timeout: 4000 });
  const printed = await p.evaluate(() => [...document.querySelectorAll('iframe[data-pay-preview]')].map((f) => f.srcdoc).join(''));
  assert.match(printed, /Récapitulatif des relevés de paie · 2026/, 'the summary was printed');
  assert.match(printed, /data-pay-history-incomplete/, 'and it says the history is incomplete');

  t.step('read the rest');
  await p.click('[data-pay-history-more]');
  await p.waitForFunction(() => /60 relevés/.test(document.querySelector('[data-pay-history]').innerText), { timeout: 8000 });
  assert.equal(await p.evaluate(() => window.__pages), 60, 'it continued from the server cursor, not from the start');
  assert.doesNotMatch(await history(p), /Historique incomplet/, 'the whole archive is read: no notice');
  assert.equal(await p.$('[data-pay-history-more]'), null);
  assert.deepEqual(p.errors, []);
});

await T.run('en arabe : le message est en arabe', async (t) => {
  const p = await open(t, 'ar');
  assert.match(await history(p), /سجل غير كامل/);
  assert.match(await p.$eval('[data-pay-history-more]', (b) => b.textContent), /قراءة المزيد من السجل/);
});

server.closeAllConnections();
await new Promise((resolve) => server.close(resolve));
await browser.close();
await T.finish();
