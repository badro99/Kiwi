#!/usr/bin/env node
/* Réception d'hôtel › « Poste de réception » (assets/hotel/reception-shift.js).
 * Vrai Chromium, vrai module, vrais clics, le serveur joué par un document en mémoire.
 *
 * Tenu ici :
 *   - Nadia ouvre son poste avec 500 MAD de fond ;
 *   - les encaissements de l'hôtel pendant le poste s'affichent par moyen
 *     (le restaurant de l'hôtel n'y entre pas), et se mettent à jour en place
 *     sans effacer ce qu'elle tape ;
 *   - elle clôture : espèces attendues, écart en direct, note pour la suite ;
 *     l'écart ne bloque pas la clôture ;
 *   - Youssef ouvre le poste suivant : il voit la note, et le fond proposé est
 *     ce que Nadia a compté ;
 *   - un autre appareil a changé le poste entre-temps : rien n'est écrasé, la
 *     carte montre l'état courant. */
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

const page = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><link rel="stylesheet" href="/assets/tokens.css"><link rel="stylesheet" href="/assets/hotel.css"></head>
<body><div id="host"></div>
<script type="module">
  import { mount } from '/assets/hotel/reception-shift.js';
  const now = Date.now();
  window.server = { doc: null, rev: 0, writes: 0 };
  window.toasts = [];
  window.sales = [
    { amount: 300, method: 'cash', channel: 'hotel', ts: now - 5000 },
    { amount: 1200, method: 'card', channel: 'hotel', ts: now - 4000 },
    { amount: 90, method: 'cash', channel: '', ts: now - 3000 },
  ];
  window.who = 'Nadia';
  const res = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
  const fetchStub = async (url, opts = {}) => {
    if (!opts.method) return res({ data: window.server.doc, rev: window.server.rev });
    const b = JSON.parse(opts.body);
    if (b.baseRev !== window.server.rev) return res({ error: 'stale', rev: window.server.rev, data: window.server.doc }, 409);
    window.server.doc = b.data; window.server.rev += 1; window.server.writes += 1;
    return res({ ok: true, rev: window.server.rev });
  };
  window.mountShift = (slug = 'riad-test') => { const h = document.getElementById('host'); h.innerHTML = ''; delete h.__kiwiShift; const fresh = h.cloneNode(false); h.replaceWith(fresh);
    return mount(fresh, { real: true, slug, fetch: fetchStub, sales: () => window.sales, who: () => window.who, everyMs: 200,
      toast: (m) => window.toasts.push(m), now: () => Date.now() + 1000 }).ready; };
  window.ready = true;
</script></body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page); return; }
  if (url.pathname === '/reception') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<!doctype html><html lang="fr"><head><meta charset="utf-8"></head><body><main id="app"></main>
<script src="/assets/hotel/reception-shift-mount.js"></script>
<script>setTimeout(() => { document.getElementById('app').innerHTML = '<div class="hx-page"><div class="hx-strip">strip</div><div class="block hx-audit">audit</div></div>'; }, 50);</script></body></html>`); return; }
  const rel = url.pathname.slice(1);
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(path.join(ROOT, rel))) { res.writeHead(200, { 'content-type': rel.endsWith('.css') ? 'text/css' : 'text/javascript' }); res.end(fs.readFileSync(path.join(ROOT, rel))); return; }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('reception-shift', { browser });
const text = (p) => p.$eval('#host', (e) => e.innerText.replace(/\s+/g, ' '));
const setValue = (p, sel, v) => p.$eval(sel, (e, v) => { e.value = ''; }, v).then(() => p.type(sel, v));

await T.run('open, take payments, close with a gap and a note, hand over', async (t) => {
  const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage()); const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.goto('http://127.0.0.1:' + port + '/', { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => window.ready);
  await p.evaluate(() => window.mountShift());
  await p.waitForSelector('[data-hxs-state="closed"] [data-hxs-open]');
  assert.match(await text(p), /Aucun poste ouvert/);
  assert.equal(await p.$eval('[data-hxs-who]', (e) => e.value), 'Nadia', 'the unlocking receptionist is proposed');

  await setValue(p, '[data-hxs-float-in]', '500');
  await p.click('[data-hxs-open]');
  await p.waitForSelector('[data-hxs-state="open"]');
  let s = await p.evaluate(() => window.server);
  assert.deepEqual([s.doc.open.by, s.doc.open.floatCents, s.rev], ['Nadia', 50000, 1], 'the shift is opened on the server');
  /* Ventes d'avant l'ouverture : hors poste. Une nouvelle arrive pendant le poste. */
  assert.match(await text(p), /Espèces 0 MAD · Carte 0 MAD · 0 encaissements/);
  await p.evaluate(() => { const n = Date.now() + 1000; window.sales.push({ amount: 400, method: 'cash', channel: 'hotel', ts: n }, { amount: 1250.5, method: 'card', channel: 'hotel', ts: n }, { amount: 80, method: 'cash', channel: '', ts: n }); });

  await p.click('[data-hxs-closing]');
  await p.waitForSelector('[data-hxs-count-in]');
  await p.type('[data-hxs-count-in]', '880');
  await p.waitForFunction(() => /Espèces 400 MAD · Carte 1\s?250,5 MAD · 2 encaissements/.test(document.querySelector('[data-hxs-figures]').innerText.replace(/\s+/g, ' ')), { timeout: 5000 });
  assert.equal(await p.$eval('[data-hxs-count-in]', (e) => e.value), '880', 'the figures refresh in place without wiping what she typed');
  assert.match(await p.$eval('[data-hxs-expected]', (e) => e.textContent), /^900 MAD$/, 'expected = float 500 + cash 400');
  assert.match(await p.$eval('[data-hxs-gap]', (e) => e.textContent), /−20 MAD/, 'the gap shows as she types');
  await p.type('[data-hxs-note]', 'Ch. 12 part à 6h, taxi réservé');
  if (process.env.KIWI_SHOT) { await p.setViewport({ width: 900, height: 700 }); await p.screenshot({ path: process.env.KIWI_SHOT + '-closing.png' }); }
  await p.click('[data-hxs-close]');
  await p.waitForSelector('[data-hxs-state="closed"]');
  s = await p.evaluate(() => window.server);
  const h = s.doc.log[0];
  assert.equal(s.doc.open, null);
  assert.deepEqual([h.by, h.cashCents, h.cardCents, h.count, h.expectedCents, h.countedCents, h.gapCents, h.note],
    ['Nadia', 40000, 125050, 2, 90000, 88000, -2000, 'Ch. 12 part à 6h, taxi réservé'], 'the handover keeps the payments, the gap and the note');
  assert.ok((await p.evaluate(() => window.toasts)).some((m) => /écart −20 MAD/.test(m)), 'a gap is said, never blocking');

  t.step('the next receptionist');
  await p.evaluate(() => { window.who = 'Youssef'; });
  await p.evaluate(() => window.mountShift());
  await p.waitForSelector('[data-hxs-state="closed"]');
  assert.match(await text(p), /Dernière passation · Nadia/);
  assert.equal(await p.$eval('[data-hxs-prev-note]', (e) => e.textContent), 'Ch. 12 part à 6h, taxi réservé');
  assert.equal(await p.$eval('[data-hxs-float-in]', (e) => e.value), '880', 'the counted cash is offered as the float');
  assert.equal(await p.$eval('[data-hxs-who]', (e) => e.value), 'Youssef');
  await p.click('[data-hxs-open]');
  await p.waitForSelector('[data-hxs-state="open"] [data-hxs-prev-note]');
  assert.match(await text(p), /Youssef tient la réception/);
  if (process.env.KIWI_SHOT) await p.screenshot({ path: process.env.KIWI_SHOT + '-open.png' });
  assert.deepEqual(errors, []);
});

await T.run('the page redraws under her: what she typed stays; another hotel sees none of it', async (t) => {
  const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  await p.goto('http://127.0.0.1:' + port + '/', { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => window.ready);
  await p.evaluate(() => { window.server.doc = { open: { id: 'shift-y', by: 'Nadia', floatCents: 50000, openedAt: Date.now() - 60000 }, log: [] }; window.server.rev = 3; });
  await p.evaluate(() => window.mountShift());
  await p.waitForSelector('[data-hxs-closing]');
  await p.click('[data-hxs-closing]');
  await p.type('[data-hxs-count-in]', '512');
  await p.type('[data-hxs-note]', 'Clé Ch. 4 à la conciergerie');
  await p.evaluate(() => window.mountShift());   // la page Réception se redessine
  await p.waitForSelector('[data-hxs-count-in]');
  assert.equal(await p.$eval('[data-hxs-count-in]', (e) => e.value), '512', 'the counted cash survives a redraw');
  assert.equal(await p.$eval('[data-hxs-note]', (e) => e.value), 'Clé Ch. 4 à la conciergerie', 'and so does the note');
  await p.evaluate(() => { window.server.doc = null; window.server.rev = 0; });
  await p.evaluate(() => window.mountShift('other-riad'));
  await p.waitForSelector('[data-hxs-state="closed"]');
  assert.doesNotMatch(await text(p), /Nadia|512/, 'another hotel shows nothing of this one');
});

await T.run('on the Réception page, the card sits above the reception check', async (t) => {
  const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage()); const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.goto('http://127.0.0.1:' + port + '/reception', { waitUntil: 'networkidle0' });
  await p.waitForSelector('.hx-page > [data-hx-shift] [data-hxs-open]');
  const order = await p.$$eval('.hx-page > *', (els) => els.map((e) => e.className || e.getAttribute('data-hx-shift') === '' && 'shift'));
  assert.deepEqual(order, ['hx-strip', 'shift', 'block hx-audit'], 'strip, then the shift card, then the reception check');
  await p.evaluate(() => { const pg = document.querySelector('.hx-page'); pg.outerHTML = pg.outerHTML.replace(/<div data-hx-shift[\s\S]*?<div class="block hx-audit">/, '<div class="block hx-audit">'); });
  await p.waitForSelector('.hx-page > [data-hx-shift] [data-hxs-open]');
  assert.equal(await p.$$eval('[data-hx-shift]', (e) => e.length), 1, 'a redrawn page gets the card back, once');
  assert.deepEqual(errors, []);
});

await T.run('another device changed the shift: nothing is overwritten', async (t) => {
  const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  await p.goto('http://127.0.0.1:' + port + '/', { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => window.ready);
  await p.evaluate(() => window.mountShift());
  await p.waitForSelector('[data-hxs-open]');
  /* L'autre poste ouvre pendant que celui-ci affiche « Aucun poste ouvert ». */
  await p.evaluate(() => { window.server.doc = { open: { id: 'shift-x', by: 'Samira', floatCents: 20000, openedAt: Date.now() }, log: [] }; window.server.rev = 7; });
  await p.click('[data-hxs-open]');
  await p.waitForSelector('[data-hxs-state="open"]');
  const s = await p.evaluate(() => window.server);
  assert.deepEqual([s.doc.open.by, s.rev, s.writes], ['Samira', 7, 0], 'the other device’s shift stands');
  assert.match(await text(p), /Samira tient la réception/);
  assert.ok((await p.evaluate(() => window.toasts)).some((m) => /autre appareil/.test(m)));
});

await browser.close();
server.close();
await T.finish();
