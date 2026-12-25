#!/usr/bin/env node
/* Équipe › « Avances de caisse » (assets/team/advances.js). Vrai Chromium,
 * vrais clics. Mabs Outfitters, 7 déc. 2026 : la caisse donne des avances
 * (Passation de caisse › Personnel), le patron ouvre Équipe et ne voit nulle
 * part combien chacun a pris.
 *
 * Tenu ici : la bande du mois sous les onglets (total, personnes, avances) ;
 * « Voir le détail » liste chaque employé, puis les noms sans fiche à part,
 * avec chaque avance datée et son motif ; le mois précédent se lit, le suivant
 * est fermé sur le mois en cours ; la fiche d'un employé porte sa section ;
 * rien pour un gérant (403) ni hors d'une vraie session ; la bande revient
 * quand team.js redessine la page ; les premiers jours du mois, celle du mois
 * d'avant. La page d'ici est un décor à la forme du gabarit : la vraie page
 * Équipe est jouée dans tools/owner-team-browser-test.mjs. L'ancien décor gardait
 * un bloc disparu le 18 décembre et a laissé la bande muette en ligne. */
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

const d = new Date(Date.now() - 5 * 3600e3);
const MONTH = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const pd = new Date(d.getFullYear(), d.getMonth() - 1, 1);
const PREV = `${pd.getFullYear()}-${String(pd.getMonth() + 1).padStart(2, '0')}`;
const at = (day, h) => new Date(d.getFullYear(), d.getMonth(), day, h, 0).getTime();
const data = {
  [MONTH]: {
    ok: true, month: MONTH,
    members: {
      'mem-achraf': { name: 'Achraf', cents: 312000, count: 4, lines: [
        { at: at(1, 20), amountCents: 2000, reason: 'Achraf' },
        { at: at(1, 22), amountCents: 180000, reason: 'Avance · Achraf' },
        { at: at(2, 16), amountCents: 30000, reason: 'Avance · Achraf' },
        { at: at(6, 18), amountCents: 100000, reason: 'Avance · Achraf · Abd barii' }] },
      'mem-ikram': { name: 'Ikram', cents: 25000, count: 5, lines: [
        { at: at(2, 21), amountCents: 5000, reason: 'Avance · Ikram' }, { at: at(3, 21), amountCents: 5000, reason: 'Ikram' },
        { at: at(4, 19), amountCents: 5000, reason: 'Avance · Ikram' }, { at: at(5, 21), amountCents: 5000, reason: 'Ikram' },
        { at: at(6, 17), amountCents: 5000, reason: 'Avance · Ikram' }] },
      'mem-touaiba': { name: 'Touaiba', cents: 10000, count: 1, lines: [{ at: at(5, 23), amountCents: 10000, reason: 'Avance · Touiba' }] },
    },
    others: [{ name: 'Mbarek', cents: 85000, count: 1, lines: [{ at: at(3, 23), amountCents: 85000, reason: 'Mbarek' }] }],
  },
  [PREV]: { ok: true, month: PREV, members: { 'mem-ikram': { name: 'Ikram', cents: 5000, count: 1, lines: [{ at: at(1, 1) - 3 * 86400e3, amountCents: 5000, reason: 'Ikram' }] } }, others: [] },
};

const page = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><link rel="stylesheet" href="/assets/tokens.css"></head>
<body style="margin:0;padding:24px;min-height:100vh;background:var(--paper,#f7f5f0);font-family:var(--sans)">
<section class="dash-equipe" data-equipe-root></section>
<script>
  window.calls = []; window.real = true; window.httpStatus = 200;
  window.KiwiEnv = { isReal: () => window.real };
  window.KiwiVenue = { getVenue: () => 'v1' };
  window.KiwiStore = { slugFor: () => 'mabs-test' };
  window.drawTeam = () => {
    document.querySelector('[data-equipe-root]').innerHTML = '<div class="genpage-head"><b>Équipe</b></div><div class="kpg-tabs" data-zone="tabs"><button>Profils</button></div><div class="kx-kpi-strip" data-zone="figures"></div><div data-kt-grid-host><p>Achraf · Ikram · Touaiba</p></div>';
  };
  window.Kiwi = { modal({ title, body, foot }) {
    const back = document.createElement('div'); back.className = 'kiwi-backdrop';
    back.innerHTML = '<div class="kiwi-modal" style="max-width:620px;margin:24px auto;padding:20px;background:var(--paper);border-radius:16px"><h3>' + title + '</h3><div class="kiwi-modal-body">' + body + '</div><div class="kiwi-modal-foot">' + (foot || '') + '</div></div>';
    document.body.appendChild(back);
    const close = () => back.remove();
    back.addEventListener('click', (e) => { if (e.target.closest('[data-dismiss]')) close(); });
    return { el: back, close };
  } };
  window.openProfile = (id) => {
    const back = document.createElement('div'); back.className = 'kiwi-backdrop';
    back.innerHTML = '<div class="kiwi-modal"><div class="kt-pv"><div class="kt-pv-grid"><section class="kt-pv-sec">Contact</section><section class="kt-pv-sec is-wide"><h4>Notes</h4><p class="kt-pv-notes">x</p></section></div></div><div class="kiwi-modal-foot"><button data-action="kt-edit-member" data-arg="' + id + '">Modifier</button></div></div>';
    document.body.appendChild(back);
  };
  const DATA = ${JSON.stringify(data)};
  window.fetch = async (url) => {
    window.calls.push(String(url));
    const res = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
    if (window.httpStatus !== 200) return res({ error: 'owner-required' }, window.httpStatus);
    const m = /advances=(\\d{4}-\\d{2})/.exec(String(url));
    return res(DATA[m && m[1]] || { ok: true, month: m && m[1], members: {}, others: [] });
  };
  window.drawTeam();
</script>
</body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page); return; }
  const rel = url.pathname.slice(1);
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(path.join(ROOT, rel))) { res.writeHead(200, { 'content-type': rel.endsWith('.css') ? 'text/css' : 'text/javascript' }); res.end(fs.readFileSync(path.join(ROOT, rel))); return; }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('team-advances', { browser });
const src = fs.readFileSync(path.join(ROOT, 'assets/team/advances.js'), 'utf8');
const SHOTS = process.env.KIWI_SHOTS || '';

async function open(t, ctx, setup, width) {
  const p = t.watch(await ctx.newPage());
  await p.setViewport({ width: width || 1100, height: 900 });
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle0' });
  if (setup) await p.evaluate(setup);
  await p.addScriptTag({ content: src });
  return p;
}
const text = (p, sel) => p.$eval(sel, (el) => el.textContent.replace(/\s+/g, ' ').trim());

await T.run('la bande du mois, le détail par employé, le mois précédent', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = await open(t, ctx);
  await p.waitForSelector('[data-kt-adv-strip] .kb');
  const strip = await text(p, '[data-kt-adv-strip]');
  assert.match(strip, /Avances de caisse/);
  assert.match(strip, /4\s?320 MAD/, strip);
  assert.match(strip, /4 personnes · 11 avances/, strip);
  assert.ok(await p.$eval('[data-kt-adv-strip]', (el) => el.previousElementSibling.classList.contains('kpg-tabs') && el.nextElementSibling.classList.contains('kx-kpi-strip')), 'under the tabs, above the figures');
  if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'equipe-bande.png'), clip: { x: 0, y: 0, width: 1100, height: 200 } });

  await p.click('[data-kt-adv-open]');
  await p.waitForSelector('[data-kt-adv-sheet] .kt-adv-row');
  const names = await p.$$eval('[data-kt-adv-sheet] .kt-adv-row summary .n', (els) => els.map((e) => e.textContent));
  assert.deepEqual(names, ['Achraf', 'Ikram', 'Touaiba', 'Mbarek'], 'biggest first, names without a card last');
  assert.match(await text(p, '[data-kt-adv-sheet] .kt-adv-total'), /4\s?320 MAD/);
  assert.match(await text(p, '[data-kt-adv-sheet]'), /Noms tapés à la caisse, sans fiche/);
  await p.click('[data-kt-adv-sheet] .kt-adv-row summary');
  const lines = await p.$$eval('[data-kt-adv-sheet] .kt-adv-row[open] .kt-adv-lines li', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
  assert.equal(lines.length, 4);
  assert.match(lines[0], /Abd barii.*1\s?000 MAD/, 'newest first, with its motif');
  assert.match(lines[3], /Sans motif.*20 MAD/, 'a bare name is not shown as a motif twice');
  assert.ok(await p.$eval('[data-kt-adv-go="1"]', (b) => b.disabled), 'no month after this one');
  if (SHOTS) {
    await p.click('[data-kt-adv-sheet] .kt-adv-row:nth-child(2) summary');
    await p.screenshot({ path: path.join(SHOTS, 'equipe-detail.png'), fullPage: true });
  }
  await p.click('[data-kt-adv-go="-1"]');
  await p.waitForFunction(() => document.querySelector('[data-kt-adv-sheet] .kt-adv-total b')?.textContent.includes('50'));
  assert.deepEqual(await p.$$eval('[data-kt-adv-sheet] .kt-adv-row summary .n', (els) => els.map((e) => e.textContent)), ['Ikram']);
  assert.ok((await p.evaluate(() => window.calls)).some((u) => u.endsWith('advances=' + PREV)), 'the previous month is asked for');
  assert.deepEqual(p.errors, []);
});

await T.run('la fiche d’un employé porte ses avances, avant les notes', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = await open(t, ctx);
  await p.evaluate(() => window.openProfile('mem-ikram'));
  await p.waitForSelector('[data-kt-adv-member="mem-ikram"] .kt-adv-total');
  assert.match(await text(p, '[data-kt-adv-member]'), /5 avances\s*250 MAD/);
  assert.ok(await p.$eval('[data-kt-adv-member]', (s) => s.nextElementSibling?.querySelector('.kt-pv-notes') != null), 'before the notes');
  if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'equipe-fiche.png'), fullPage: true });
  await p.evaluate(() => { document.querySelector('.kiwi-backdrop').remove(); window.openProfile('mem-nobody'); });
  await p.waitForSelector('[data-kt-adv-member="mem-nobody"] .kt-adv-empty');
  assert.match(await text(p, '[data-kt-adv-member="mem-nobody"]'), /Rien reçu à la caisse ce mois-ci/);
  assert.deepEqual(p.errors, []);
});

await T.run('la bande revient quand team.js redessine la page', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = await open(t, ctx);
  await p.waitForSelector('[data-kt-adv-strip] .kb');
  await p.evaluate(() => window.drawTeam());
  await p.waitForSelector('[data-kt-adv-strip] .kb');
  assert.equal(await p.$$eval('[data-kt-adv-strip]', (els) => els.length), 1);
  assert.deepEqual(p.errors, []);
});

await T.run('un gérant (403) ou une démo : rien', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = await open(t, ctx, () => { window.httpStatus = 403; });
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(await p.$('[data-kt-adv-strip]'), null);
  await p.evaluate(() => window.openProfile('mem-ikram'));
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(await p.$('[data-kt-adv-member]'), null);
  const q = await open(t, ctx, () => { window.real = false; });
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(await q.$('[data-kt-adv-strip]'), null);
  assert.equal((await q.evaluate(() => window.calls)).length, 0, 'no request outside a real session');
});

await T.run('début de mois : les avances du mois d’avant ; aucune avance : aucun avis', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = await open(t, ctx, `DATA['${MONTH}'].members = {}; DATA['${MONTH}'].others = [];`);
  await p.waitForSelector('[data-kt-adv-strip] .kb');
  assert.match(await text(p, '[data-kt-adv-strip]'), /50 MAD\s*1 personne · 1 avance/);
  await p.click('[data-kt-adv-open]');
  await p.waitForSelector('[data-kt-adv-sheet] .kt-adv-row');
  assert.deepEqual(await p.$$eval('[data-kt-adv-sheet] .kt-adv-row summary .n', (els) => els.map((e) => e.textContent)), ['Ikram'], 'the detail opens on that month');
  const q = await open(t, ctx, `for (const m in DATA) { DATA[m].members = {}; DATA[m].others = []; }`);
  await q.waitForFunction(() => window.calls.length === 2);
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(await q.$('[data-kt-adv-strip]'), null);
});

await T.run('refusée avant le code du patron, la bande vient dès qu’il est tapé', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = await open(t, ctx, () => { window.httpStatus = 401; });
  await p.waitForFunction(() => window.calls.length === 1);
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(await p.$('[data-kt-adv-strip]'), null);
  await p.evaluate(() => { window.httpStatus = 200; window.dispatchEvent(new Event('kiwi:server-unlocked')); });
  await p.waitForSelector('[data-kt-adv-strip] .kb');
});

await T.run('en arabe et sur téléphone, sans débordement', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = await open(t, ctx, () => { document.documentElement.lang = 'ar'; document.documentElement.dir = 'rtl'; }, 380);
  await p.waitForSelector('[data-kt-adv-strip] .kb');
  assert.match(await text(p, '[data-kt-adv-strip]'), /تسبيقات الصندوق/);
  assert.match(await text(p, '[data-kt-adv-strip]'), /درهم/);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways scroll');
  if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'equipe-ar-phone.png'), clip: { x: 0, y: 0, width: 380, height: 240 } });
});

await browser.close();
server.close();
await T.finish();
