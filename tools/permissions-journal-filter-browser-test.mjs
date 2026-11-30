#!/usr/bin/env node
/* Équipe › Droits › Journal (assets/pages-pro/staff-permissions.js, journalTab).
 *
 * Le journal des droits était une longue liste sans filtre autre que « Fait
 * sans le droit » (note Fable du 30 nov. 2026, 7/10). Tenu ici, en vrai
 * Chromium sur le vrai fichier, avec de vrais clics et une réponse
 * /api/permissions simulée :
 *   - un choix « Personne » liste chaque personne présente au journal, une
 *     fois, dans l'ordre alphabétique, plus « Toute l'équipe » ;
 *   - choisir Sara ne montre que ses lignes ; « Fait sans le droit » se
 *     combine avec ce choix ;
 *   - le choix survit au passage par un autre onglet ;
 *   - une personne sans geste sans droit le dit en clair ;
 *   - en arabe, les libellés sont arabes ;
 *   - rien ne déborde sur téléphone. */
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

const T0 = Date.UTC(2026, 10, 25, 10, 0);
const row = (id, subject, subjectLabel, change, mins) => ({ id, ts: T0 + mins * 60000, subject, subjectLabel, change, undoable: false,
  actor: { kind: 'account', name: '' } });
const AUDIT = [
  row(6, 'staff:sara', 'Sara Alaoui', { kind: 'unauthorized', permission: 'sales.refund', ref: 'T-9' }, 60),
  row(5, 'staff:youssef', 'Youssef Bennani', { kind: 'unauthorized', permission: 'sales.refund', ref: 'T-8' }, 50),
  row(4, 'settings', 'Réglages', { kind: 'settings', freeDiscountPct: 10 }, 40),
  row(3, 'staff:youssef', 'Youssef Bennani', { kind: 'preset', preset: 'cashier', presetBefore: 'manager' }, 30),
  row(2, 'staff:sara', 'Sara Alaoui', { kind: 'preset', preset: 'manager', presetBefore: 'cashier' }, 20),
  row(1, 'staff:amine', 'Amine Tazi', { kind: 'preset', preset: 'server', presetBefore: 'cashier' }, 10),
];
const PAYLOAD = { ok: true, configured: true, readOnly: false, freeDiscountPct: 10, presets: {}, staff: [], audit: AUDIT, unauthorizedWeek: 2, heldCount: 0 };

const page = (lang, extra = '') => `<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#F7F5F0"><main id="app"></main>
<script>
  window.KiwiI18n = { getLang: () => ${JSON.stringify(lang)} };
  window.KiwiCloudDoc = { currentSlug: () => 'test-kiwi' };
  window.Kiwi = { handlers: {}, toast() {},
    appPage(name, o) { document.getElementById('app').innerHTML = '<h1>' + o.title + '</h1>' + o.body; } };
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]'); if (!el) return;
    const fn = window.Kiwi.handlers[el.getAttribute('data-action')]; if (fn) fn(el.getAttribute('data-arg') || el, el.getAttribute('data-arg'));
  });
</script>
${extra}<script src="/assets/permissions-catalog.js"></script>
<script src="/assets/pages-pro/staff-permissions.js"></script>
</body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/permissions')) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(PAYLOAD)); return; }
  /* A waiter filed as « Serveur »: the card shows the title through the team page's translator. */
  if (url.pathname === '/en-staff' || url.pathname === '/en-bare') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(page('en', `<script>const P = ${JSON.stringify({ ...PAYLOAD, audit: [], staff: [{ key: 'staff:omar', name: 'Omar Idrissi', role: 'Serveur', preset: 'server', perms: [] }] })}; window.fetch = async () => new Response(JSON.stringify(P), { headers: { 'content-type': 'application/json' } });${url.pathname === '/en-staff' ? "window.KiwiTeam = { jobName: (r) => ({ Serveur: 'Waiter' })[r] || r };" : ''}</script>`)); return; }
  if (url.pathname === '/fr' || url.pathname === '/ar') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(page(url.pathname.slice(1))); return; }
  const rel = url.pathname.slice(1), file = path.join(ROOT, rel);
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(file)) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(fs.readFileSync(file)); return; }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const S = suite('permissions-journal-filter', { browser });

async function open(t, lang, viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.setViewport(viewport);
  await p.goto(base + '/' + lang, { waitUntil: 'load' });
  await p.evaluate(() => window.Kiwi.handlers['nav-permissions']());
  await p.waitForSelector('[data-action="pm-tab"][data-arg="journal"]');
  await p.click('[data-action="pm-tab"][data-arg="journal"]');
  await p.waitForSelector('.pm-log');
  return { p, errors };
}
const entries = (p) => p.$$eval('.pm-log .pm-entry', (els) => Array.from(els).map((e) => e.innerText.replace(/\s+/g, ' ').trim()));

await S.run('choisir une personne ne montre que ses lignes, et se combine avec « Fait sans le droit »', async (t) => {
  const { p, errors } = await open(t, 'fr');
  assert.equal((await entries(p)).length, 6, 'everything at first');
  const opts = await p.$$eval('select[data-pm-person] option', (o) => Array.from(o).map((x) => [x.value, x.textContent.trim()]));
  assert.deepEqual(opts, [['', 'Toute l’équipe'], ['staff:amine', 'Amine Tazi'], ['staff:sara', 'Sara Alaoui'], ['staff:youssef', 'Youssef Bennani']],
    'each person in the log once, alphabetical, after « Toute l’équipe »; settings rows are not a person');
  assert.ok(await p.$eval('select[data-pm-person]', (s) => !!s.getAttribute('aria-label') || !!s.closest('label')), 'the picker has a name');

  await p.select('select[data-pm-person]', 'staff:sara');
  await p.waitForFunction(() => document.querySelectorAll('.pm-log .pm-entry').length === 2);
  const sara = await entries(p);
  assert.ok(sara.every((x) => /Sara/.test(x)) && !sara.some((x) => /Youssef|Amine|Remise libre/.test(x)), 'only Sara’s lines');
  assert.equal(await p.$eval('select[data-pm-person]', (s) => s.value), 'staff:sara', 'the picker shows the choice');

  await p.click('[data-action="pm-filter"][data-arg="unauthorized"]');
  await p.waitForFunction(() => document.querySelectorAll('.pm-log .pm-entry').length === 1);
  assert.match((await entries(p))[0], /Fait sans le droit/, 'Sara, done without the right: one line');
  assert.equal(await p.$eval('select[data-pm-person]', (s) => s.value), 'staff:sara', 'the person stays chosen');

  await p.select('select[data-pm-person]', 'staff:amine');
  await p.waitForSelector('.pm-note');
  assert.match(await p.$eval('.pm-page', (e) => e.innerText), /Rien n’a été fait sans le droit par Amine Tazi\./, 'a person with nothing flagged says so by name');

  await p.click('[data-action="pm-tab"][data-arg="team"]');
  await p.click('[data-action="pm-tab"][data-arg="journal"]');
  await p.waitForSelector('select[data-pm-person]');
  assert.equal(await p.$eval('select[data-pm-person]', (s) => s.value), 'staff:amine', 'the choice survives a trip to another tab');
  await p.click('[data-action="pm-filter"][data-arg="all"]');
  await p.select('select[data-pm-person]', '');
  await p.waitForFunction(() => document.querySelectorAll('.pm-log .pm-entry').length === 6);
  assert.deepEqual(errors, []);
});

await S.run('en arabe sur téléphone · libellés arabes, rien ne déborde', async (t) => {
  const { p, errors } = await open(t, 'ar', { width: 375, height: 812, isMobile: true, hasTouch: true });
  const first = await p.$eval('select[data-pm-person] option', (o) => o.textContent.trim());
  assert.ok(/[؀-ۿ]/.test(first), 'the « whole team » option is in Arabic');
  const label = await p.$eval('select[data-pm-person]', (s) => s.getAttribute('aria-label') || s.closest('label')?.innerText || '');
  assert.ok(/[؀-ۿ]/.test(label), 'and so is its name');
  const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(over <= 0, 'nothing pushes the phone page sideways (' + over + ' px)');
  const sel = await p.$eval('select[data-pm-person]', (s) => { const r = s.getBoundingClientRect(); return { l: r.left, r: r.right, h: r.height }; });
  assert.ok(sel.l >= 0 && sel.r <= 375 && sel.h >= 32, 'the picker fits the screen and is big enough to touch');
  assert.deepEqual(errors, []);
});

await S.run('in English, a job title stored in French reads in English (Fable, 30 Nov 2026)', async (t) => {
  for (const [route, want] of [['/en-staff', 'Waiter'], ['/en-bare', 'Serveur']]) {
    const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
    const p = t.watch(await ctx.newPage()); const errors = []; p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(base + route, { waitUntil: 'load' });
    await p.evaluate(() => window.Kiwi.handlers['nav-permissions']());
    await p.waitForFunction(() => /Omar Idrissi/.test(document.getElementById('app').innerText), { timeout: 10000 });
    const text = await p.$eval('#app', (e) => e.innerText);
    assert.match(text, new RegExp('Omar Idrissi[\\s\\S]{0,40}' + want), route + ': the role reads « ' + want + ' »');
    if (want === 'Waiter') assert.doesNotMatch(text, /Serveur/, 'no French title left beside the name');
    assert.deepEqual(errors, []);
  }
});

await S.run('the team grid keeps its table cells: the journal picker style stays on the picker (GPT audit, 30 Nov 2026)', async (t) => {
  const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage()); const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.setViewport({ width: 1280, height: 900 });
  await p.goto(base + '/fr', { waitUntil: 'load' });
  await p.evaluate(() => window.Kiwi.handlers['nav-permissions']());
  await p.waitForSelector('.pm-grid .pm-who');
  const cells = await p.$$eval('.pm-grid .pm-who', (els) => els.map((e) => [e.tagName, getComputedStyle(e).display, getComputedStyle(e).position]));
  assert.ok(cells.length >= 1, 'the grid has its person column');
  for (const [tag, display, pos] of cells) {
    assert.equal(display, 'table-cell', tag + ' stays a table cell');
    assert.equal(pos, 'sticky', tag + ' stays pinned while the grid scrolls');
  }
  await p.click('[data-action="pm-tab"][data-arg="journal"]');
  await p.waitForSelector('select[data-pm-person]');
  const pick = await p.$eval('select[data-pm-person]', (s) => getComputedStyle(s.closest('label')).display);
  assert.match(pick, /flex/, 'the journal picker keeps its own flex layout (a flex item reads « flex »)');
  assert.deepEqual(errors, []);
});

await browser.close();
server.close();
await S.finish();
