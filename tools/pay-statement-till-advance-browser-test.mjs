#!/usr/bin/env node
/* Relevé de paie · les avances données à la caisse (assets/planning/pay-statement.js).
 * Vrai Chromium, vrai module, vraie feuille. Amira Cafe, 30 nov. 2026 : une
 * avance nommée à la caisse (« Personnel et avances » › Saad) doit se retrouver
 * déduite quand vient la paie.
 *
 * Tenu ici : une avance vide prend le total de la caisse ; un montant déjà
 * enregistré par le patron reste le sien, et la caisse le propose d'un clic ;
 * quelqu'un qui n'a rien pris n'a pas de ligne. */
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

const page = `<!doctype html><html lang="fr"><head><meta charset="utf-8"></head><body>
<script>
  window.KiwiVenue = { getCurrentVenueData: () => ({ slug: 'amira-test', name: 'TEST KIWI' }) };
  window.__kiwiTeamV2 = { periodKind: 'month' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  window.core = {
    hours: { payrollAccess: () => 'full' }, teamKey: () => 'team-amira', trLang: () => 'fr', esc,
    getMembers: () => [{ id: 'mem-saad', name: 'Saad Bennani' }, { id: 'mem-aya', name: 'Aya Idrissi' }, { id: 'mem-nora', name: 'Nora' }, { id: 'mem-k', name: 'Karim' }],
    paidMembers: () => window.core.getMembers(), payAt: (m) => m,
    buildPeriod: () => ({ days: Array.from({ length: 30 }, (_, i) => '2026-11-' + String(i + 1).padStart(2, '0')) }),
    memberFullName: (m) => m.name, toast: () => {},
    payCents: (v) => Math.round((parseFloat(String(v).replace(',', '.')) || 0) * 100), fmtPay: (n) => n.toFixed(2),
    modal: ({ body, foot }) => {
      const el = document.createElement('div');
      el.className = 'kiwi-modal';
      el.innerHTML = '<div class="kiwi-modal-body">' + body + '</div><div>' + foot + '</div>';
      document.body.appendChild(el);
      return { el, close() { el.remove(); } };
    },
  };
  window.archive = {
    forPeriod: async () => ({ advances: { 'mem-aya': 5000 }, statements: [],
      tillAdvances: { 'mem-saad': { cents: 40000, count: 2, lines: [{ at: Date.UTC(2026, 10, 3, 10), amountCents: 15000, reason: 'Avance' }, { at: Date.UTC(2026, 10, 17, 10), amountCents: 25000, reason: 'Transport' }] }, 'mem-aya': { cents: 12000, count: 1, lines: [] }, 'name:karim': { cents: 25000, count: 2, lines: [] } } }),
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
  if (url.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page); return; }
  const rel = url.pathname.slice(1);
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(path.join(ROOT, rel))) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(fs.readFileSync(path.join(ROOT, rel))); return; }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('pay-statement-till-advance', { browser });

await T.run('paie · l’avance de la caisse est proposée en déduction', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => window.ready);
  await p.evaluate(() => { localStorage.clear(); window.openIt(); });
  await p.waitForSelector('[data-pay-till="mem-saad"]');
  const value = (id) => p.$eval(`[data-pay-advance="${id}"]`, (i) => i.value);
  assert.equal(await value('mem-saad'), '0', 'a till advance is never filled in on its own');
  assert.match(await p.$eval('[data-pay-till="mem-saad"]', (n) => n.textContent), /Avances données à la caisse : 400\.00 MAD · 2 fois/);
  await p.click('[data-pay-till="mem-saad"] button');
  assert.equal(await value('mem-saad'), '400.00', 'the owner takes it with one tap');
  assert.equal(await p.$('[data-pay-till="mem-saad"] button'), null, 'then nothing left to offer');
  assert.equal(await value('mem-aya'), '50.00', 'an advance the owner saved stays theirs');
  await p.click('[data-pay-till="mem-aya"] button');
  assert.equal(await value('mem-aya'), '120.00', 'one tap takes the till amount');
  assert.equal(await p.$('[data-pay-till="mem-nora"]'), null, 'no line for someone who took nothing');
  assert.equal(await value('mem-k'), '0', 'a name typed at the till is never filled in on its own');
  await p.click('[data-pay-till="mem-k"] button');
  assert.equal(await value('mem-k'), '250.00', 'the owner takes it with one tap');
  assert.deepEqual(errors, []);
});

await T.run('paie · les lignes de la caisse se lisent au toucher, et l’écart avec l’avance enregistrée est nommé', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => window.ready);
  await p.evaluate(() => { localStorage.clear(); window.openIt(); });
  await p.waitForSelector('[data-pay-till="mem-saad"]');
  assert.equal(await p.$eval('[data-pay-till="mem-saad"]', (n) => n.hasAttribute('title')), false, 'no hover-only tooltip');
  const shown = () => p.$$eval('[data-pay-till="mem-saad"] [data-pay-till-line]', (l) => Array.from(l).filter((x) => x.checkVisibility()).map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
  assert.deepEqual(await shown(), [], 'folded at first');
  await p.click('[data-pay-till="mem-saad"] summary');
  const lines = await shown();
  assert.equal(lines.length, 2, 'a tap shows both till lines');
  assert.match(lines[0], /3 nov\..*150\.00 MAD.*Avance/);
  assert.match(lines[1], /17 nov\..*250\.00 MAD.*Transport/);
  assert.match(await p.$eval('[data-pay-till="mem-aya"]', (n) => n.textContent), /Écart avec la caisse : 70\.00 MAD/, 'saved 50, till 120: the gap is named');
  assert.doesNotMatch(await p.$eval('[data-pay-till="mem-saad"]', (n) => n.textContent), /Écart/, 'nothing saved yet: an offer, not a gap');
  await p.click('[data-pay-till="mem-aya"] button');
  assert.doesNotMatch(await p.$eval('[data-pay-till="mem-aya"]', (n) => n.textContent), /Écart/, 'taking the till amount clears the gap');
  assert.deepEqual(errors, []);
});

await T.run('paie · une impression interrompue laisse un tableau : qui est émis, qui ne l’est pas, et « Relancer les manquants »', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => window.ready);
  await p.evaluate(() => {
    localStorage.clear();
    window.core.payrollFigures = () => ({ baseDue: 1000, variablePay: 0, rated: false, salaried: true, totalHours: 10 });
    window.core.fmtHours = (h) => String(h);
    /* Saad already has a statement with other amounts: printing asks for a correction, sent after the new ones. */
    window.archive.forPeriod = async () => ({ advances: {}, tillAdvances: {}, statements: [{ id: 'st-1', memberId: 'mem-saad', memberName: 'Saad Bennani', number: 'RP-OLD', grossCents: 1, advanceCents: 0, netCents: 1, rated: 0, snapshot: {} }] });
    window.archive.commissions = async () => ({});   // commerce sans « Commissions vendeurs »
    window.calls = [];
    window.failFix = true;
    window.archive.issue = async (period, items, opts) => {
      window.calls.push(opts.replacesId || 'fresh');
      if (opts.replacesId && window.failFix) throw Object.assign(new Error('offline'), { code: 'offline' });
      return { statements: items.map((it, i) => ({ id: 'n-' + it.memberId, memberId: it.memberId, memberName: it.memberName, number: 'RP-' + i, grossCents: it.grossCents, advanceCents: it.advanceCents, netCents: it.netCents, rated: it.rated, snapshot: { hours: it.hours, rateCents: it.rateCents, baseCents: it.baseCents } })) };
    };
    window.openIt();
  });
  await p.waitForSelector('[data-pay-print]');
  await p.waitForFunction(() => document.querySelector('[data-pay-issued] li'));
  await p.click('[data-pay-print]');
  await p.waitForSelector('[data-pay-batch]');
  const rows = await p.$$eval('[data-pay-batch] li', (l) => Array.from(l).map((x) => [x.getAttribute('data-state'), x.textContent]));
  assert.equal(rows.length, 4, 'one line per person');
  assert.deepEqual(rows.filter((r) => r[0] === 'pending').map((r) => /Saad/.test(r[1])), [true], 'Saad is the one not issued');
  assert.equal(rows.filter((r) => r[0] === 'done').length, 3, 'the three others are issued');
  await new Promise((r) => setTimeout(r, 400));
  assert.ok(await p.$('[data-pay-batch]'), 'the summary stays on screen');
  await p.evaluate(() => { window.failFix = false; });
  await p.click('[data-pay-batch-retry]');
  await p.waitForFunction(() => !document.querySelector('[data-pay-batch]'));
  assert.deepEqual(await p.evaluate(() => window.calls), ['fresh', 'st-1', 'st-1'], 'the retry sends only the missing correction');
  assert.deepEqual(errors, []);
});

/* Scorecard 668: the printed statement lists the till advances as dated lines and ends with a
 * signature line for the employee. Lines only when the advance deducted is exactly the till's. */
await T.run('paie · le relevé imprimé détaille les avances de la caisse, datées, et porte la ligne de signature', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => window.ready);
  await p.evaluate(() => {
    localStorage.clear();
    window.core.payrollFigures = () => ({ baseDue: 3000, variablePay: 0, rated: false, salaried: true, totalHours: 10 });
    window.core.fmtHours = (h) => String(h);
    window.archive.commissions = async () => ({});
    /* Aya has one dated till line (120) but the owner saved 50 for her. */
    const base = window.archive.forPeriod;
    window.archive.forPeriod = async (...a) => { const d = await base(...a); d.tillAdvances['mem-aya'] = { cents: 12000, count: 1, lines: [{ at: Date.UTC(2026, 10, 9, 10), amountCents: 12000, reason: 'Loyer' }] }; return d; };
    window.archive.issue = async (period, items) => ({ statements: items.map((it, i) => ({ id: 'n-' + it.memberId, memberId: it.memberId, memberName: it.memberName, number: 'RP-' + i, grossCents: it.grossCents, advanceCents: it.advanceCents, netCents: it.netCents, rated: it.rated, snapshot: { hours: it.hours, rateCents: it.rateCents, baseCents: it.baseCents } })) });
    window.openIt();
  });
  await p.waitForSelector('[data-pay-till="mem-saad"] button');
  await p.click('[data-pay-till="mem-saad"] button');        // Saad: 400, exactly the till's two lines
  await p.click('[data-pay-print]');
  await p.waitForSelector('[data-pay-preview]');
  const doc = await p.$eval('[data-pay-preview]', (f) => f.srcdoc);
  const saad = doc.slice(doc.indexOf('Saad Bennani'), doc.indexOf('</article>', doc.indexOf('Saad Bennani')));
  assert.match(saad, /data-pay-advance-line><th[^>]*>3 nov\.[^<]*Avance[\s\S]*?150\.00 MAD/, 'the 3 Nov till advance is printed with its date and reason');
  assert.match(saad, /17 nov\.[^<]*Transport[\s\S]*?250\.00 MAD/, 'and the 17 Nov one');
  const aya = doc.slice(doc.indexOf('Aya Idrissi'), doc.indexOf('</article>', doc.indexOf('Aya Idrissi')));
  assert.doesNotMatch(aya, /data-pay-advance-line/, 'Aya keeps 50 saved by the owner, not the till 120: no till lines under a different amount');
  assert.equal((doc.match(/data-pay-sign/g) || []).length, 4, 'every statement ends with the employee signature line');
  assert.match(doc, /Reçu par le salarié le/);
  assert.deepEqual(errors, []);
});

/* Scorecard 673: the year of statements, by person, with a yearly total and a printed summary. */
await T.run('paie · l’historique de l’année : total par salarié, filtre par personne, récapitulatif imprimé', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => window.ready);
  await p.evaluate(() => {
    localStorage.clear();
    const st = (id, memberId, memberName, periodStart, gross, advance, extra = {}) => ({ id, number: 'RP-' + id, memberId, memberName, periodStart, periodEnd: periodStart.slice(0, 8) + '28', grossCents: gross, advanceCents: advance, netCents: gross - advance, rated: 1, snapshot: {}, ...extra });
    window.pages = [
      { statements: [st('3', 'mem-saad', 'Saad Bennani', '2026-02-01', 320000, 20000, { replacesId: '2' }), st('4', 'mem-aya', 'Aya Idrissi', '2026-01-01', 250000, 0)], nextCursor: 'c1' },
      { statements: [st('2', 'mem-saad', 'Saad Bennani', '2026-02-01', 310000, 0, { replacedById: '3' }), st('1', 'mem-saad', 'Saad Bennani', '2026-01-01', 300000, 50000), st('0', 'mem-aya', 'Aya Idrissi', '2025-12-01', 240000, 0)], nextCursor: null },
    ];
    window.listed = [];
    window.archive.list = async (before) => { window.listed.push(before || ''); return window.pages[before ? 1 : 0]; };
    window.openIt();
  });
  await p.waitForSelector('[data-pay-history-open]');
  await p.click('[data-pay-history-open]');
  await p.waitForSelector('[data-pay-history-member]');
  assert.deepEqual(await p.evaluate(() => window.listed), ['', 'c1'], 'every page of the archive is read');
  const members = await p.$$eval('[data-pay-history-member]', (l) => l.map((x) => x.textContent));
  assert.equal(members.length, 2);
  assert.match(members.find((x) => /Saad/.test(x)), /2 relevés.*6200\.00 MAD.*700\.00 MAD.*5500\.00 MAD/, 'Saad 2026: the corrected February counts once');
  assert.equal(await p.$eval('[data-pay-history-year]', (s) => s.value), '2026', 'the latest year first');
  await p.select('[data-pay-history-person]', 'mem-aya');
  assert.deepEqual(await p.$$eval('[data-pay-history-member]', (l) => l.map((x) => /Aya/.test(x.textContent))), [true], 'one person');
  await p.select('[data-pay-history-year]', '2025');
  assert.match(await p.$eval('[data-pay-history]', (n) => n.textContent), /RP-0/, 'December 2025 in 2025');
  assert.equal(await p.$eval('[data-pay-history-person]', (s) => s.value), '*', 'a new year starts on everyone');
  await p.select('[data-pay-history-year]', '2026');
  await p.click('[data-pay-history-print]');
  await p.waitForSelector('[data-pay-preview]');
  const doc = await p.$eval('[data-pay-preview]', (f) => f.srcdoc);
  assert.match(doc, /Récapitulatif des relevés de paie · 2026/);
  assert.equal((doc.match(/data-pay-history-total/g) || []).length, 2, 'the accountant gets one line per employee');
  assert.ok(doc.includes('RP-3') && !doc.includes('RP-2<'), 'the corrected number, never the replaced one');
  assert.deepEqual(errors, []);
});

await browser.close();
server.close();
await T.finish();
