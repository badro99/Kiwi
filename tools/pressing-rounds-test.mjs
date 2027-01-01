#!/usr/bin/env node
/* pressing-rounds-test · collection and delivery rounds for a pressing (Fable, 2 Dec 2026, scorecard 917).
 *
 * The « Collecte & livraison » page was a placeholder (« pas encore de tournées »)
 * while pickup and delivery is the first thing a pressing competitor sells. It now
 * plans stops (collection at the customer's, delivery of a ready order) with an
 * address, a day and a slot; stops of the same day and slot form a round sent to
 * the driver as one wa.me message with a map link per stop; each stop is ticked
 * done. Part 1 runs the real module's rules; part 2 drives the real page in
 * Chromium at 360 px with real clicks. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.window = globalThis.window || {};
const M = await import(pathToFileURL(path.join(ROOT, 'assets/pressing-rounds.js')).href);
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; console.log('  ✓ ' + m); };
console.log('pressing-rounds-test');

/* ── 1 · rules ── */
const now = Date.parse('2026-12-02T10:00:00Z');
Date.now = () => now; // mergeDocs oublie une suppression de plus de 30 jours : l'horloge de l'épreuve, pas celle du jour
const stop = (id, o) => ({ id, kind: 'collecte', name: 'N' + id, phone: '', address: 'Rue ' + id, day: '2026-12-02', slot: 'matin', createdAt: now, updatedAt: now, ...o });
const old = now - 40 * 86400000;
const doc = M.safeDoc({ stops: [stop('a'), stop('b', { done: old, updatedAt: old }), stop('c', { deleted: now }), { nope: 1 }] }, now);
ok(doc.stops.map((s) => s.id).join() === 'a,c', 'a done stop older than 30 days is dropped, a fresh tombstone is kept, junk is refused');
const mine = { stops: [stop('x', { address: 'Ancienne', updatedAt: now })] }, theirs = { stops: [stop('x', { deleted: now + 5, updatedAt: now + 5 })] };
ok(M.mergeDocs(mine, theirs).stops[0].deleted, 'a removal made later on another device wins over an older copy');
ok(M.mergeDocs(theirs, { stops: [stop('x', { updatedAt: now - 1 })] }).stops[0].deleted, 'and a stale copy cannot bring a removed stop back');
const r = M.rounds({ stops: [stop('1', { slot: 'soir' }), stop('2'), stop('3', { day: '2026-12-01' }), stop('4', { day: '2026-12-01', slot: 'soir', done: now }), stop('5', { deleted: now })] }, '2026-12-02');
ok(r.map((x) => x.key).join() === '2026-12-01|matin,2026-12-02|matin,2026-12-02|soir', 'stops group into rounds by day and slot, in order; a finished past round leaves, a removed stop never shows');
ok(r[0].late && r[0].open === 1, 'an open round of a past day is late');
ok(M.waNumber('06 12 34 56 78') === '212612345678' && M.waNumber('+33 6 12 34 56 78') === '33612345678' && M.waNumber('abc') === '', 'a Moroccan mobile becomes international for wa.me; junk gives no number');
const msg = M.roundMessage({ day: '2026-12-02', slot: 'matin', stops: [stop('1', { name: 'Salma', phone: '0612345678', address: '12 rue de Fès, Tanger', note: 'sonner 2 fois' }), stop('2', { kind: 'livraison', orderId: 'P-77', done: now })] },
  { kind: (k) => k, slot: (s) => s, day: (d) => d });
ok(/1\. collecte · Salma · 0612345678/.test(msg) && /12 rue de Fès, Tanger/.test(msg) && /google\.com\/maps\/search\/\?api=1&query=12%20rue%20de%20F%C3%A8s%2C%20Tanger/.test(msg) && /sonner 2 fois/.test(msg), 'the driver message lists each stop with phone, address, map link and note');
ok(!/P-77/.test(msg), 'a stop already done is not sent to the driver again');

/* ── 2 · the page, real clicks, 360 px ── */
const require = createRequire(path.join(ROOT, 'app/package.json'));
let puppeteer = null; try { puppeteer = require('puppeteer-core'); } catch (_) {}
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
assert.ok(puppeteer && bin, 'Chromium and app/node_modules are required for the page part');
const page = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/assets/tokens.css"><link rel="stylesheet" href="/assets/pressing-dashboard.css"></head><body style="background:var(--paper);margin:0;padding:16px">
<div data-prd-host></div>
<script>window.KiwiCloudDoc={currentSlug:function(){return 'pressing-x';}};</script>
<script type="module">import { mount } from '/assets/pressing-rounds.js'; mount(document.querySelector('[data-prd-host]'), { lang: () => 'fr', readyOrders: () => [{ id: 'P-41', ref: 'P-41', name: 'Yassine', phone: '0698765432' }] }); window.__ready = true;</script></body></html>`;
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://local');
  if (u.pathname === '/') { res.setHeader('Content-Type', 'text/html'); res.end(page); return; }
  const f = path.join(ROOT, decodeURIComponent(u.pathname));
  if (!f.startsWith(ROOT + path.sep) || !fs.existsSync(f)) { res.statusCode = 404; res.end(); return; }
  res.setHeader('Content-Type', f.endsWith('.js') ? 'text/javascript' : 'text/css');
  res.end(fs.readFileSync(f));
});
await new Promise((res) => server.listen(0, '127.0.0.1', res));
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const pause = (ms) => new Promise((res) => setTimeout(res, ms));
try {
  const p = await browser.newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
  await p.setViewport({ width: 360, height: 800, isMobile: true, hasTouch: true });
  await p.goto(url); await p.waitForFunction('window.__ready');
  ok(/Aucun passage prévu/.test(await p.$eval('[data-prd-host]', (e) => e.innerText)), 'an empty page says what to do, not « no rounds yet »');
  await p.click('[data-prd-add]'); await pause(50);
  ok(/L’adresse manque/.test(await p.$eval('[data-prd-msg]', (e) => e.textContent)), 'a stop without an address is refused with the reason');
  await p.type('[data-prd-field="name"]', 'Salma');
  await p.type('[data-prd-field="phone"]', '0612345678');
  await p.type('[data-prd-field="address"]', '12 rue de Fès, Tanger');
  await p.click('[data-prd-slot="soir"]'); await pause(30);
  await p.click('[data-prd-add]'); await pause(80);
  let rounds = await p.$$eval('[data-prd-round]', (els) => els.map((e) => e.innerText));
  ok(rounds.length === 1 && /Soir \(18h-21h\)/.test(rounds[0]) && /Salma/.test(rounds[0]) && /12 rue de Fès/.test(rounds[0]), 'a real tap adds a collection to the evening round');
  await p.click('[data-prd-kind="livraison"]'); await pause(30);
  await p.select('[data-prd-field="orderId"]', 'P-41'); await pause(60);
  ok(await p.$eval('[data-prd-field="name"]', (e) => e.value) === 'Yassine' && await p.$eval('[data-prd-field="phone"]', (e) => e.value) === '0698765432', 'picking a ready order fills the customer and phone');
  await p.type('[data-prd-field="address"]', '4 avenue Hassan II');
  await p.click('[data-prd-slot="soir"]'); await pause(30);
  await p.click('[data-prd-add]'); await pause(80);
  rounds = await p.$$eval('[data-prd-round]', (els) => els.map((e) => e.innerText));
  ok(rounds.length === 1 && /2 passages à faire/.test(rounds[0]) && /commande P-41/.test(rounds[0]), 'the delivery joins the same round, with its order');
  await p.type('[data-prd-driver]', '06 11 22 33 44'); await p.keyboard.press('Tab'); await pause(80);
  const href = await p.$eval('[data-prd-wa]', (a) => a.href);
  ok(href.startsWith('https://wa.me/212611223344?text=') && /Salma/.test(decodeURIComponent(href)) && /Yassine/.test(decodeURIComponent(href)), '« Envoyer au livreur » opens WhatsApp to the driver with the whole round');
  const first = await p.$eval('[data-prd-stop]', (e) => e.getAttribute('data-prd-stop'));
  await p.click(`[data-prd-done="${first}"]`); await pause(80);
  ok(/1 passage à faire/.test(await p.$eval('[data-prd-round]', (e) => e.innerText)) && !/Salma/.test(decodeURIComponent(await p.$eval('[data-prd-wa]', (a) => a.href))), '« Fait » ticks the stop and takes it out of the driver message');
  const fits = await p.$$eval('[data-prd-host] button, [data-prd-host] input, [data-prd-host] a.pxd-btn', (els) => els.every((e) => { const r = e.getBoundingClientRect(); return r.right <= innerWidth + 0.5 && r.left >= -0.5; }));
  ok(fits && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing overflows a 360 px phone');
  await p.reload(); await p.waitForFunction('window.__ready'); await pause(50);
  ok(/1 passage à faire/.test(await p.$eval('[data-prd-round]', (e) => e.innerText)) && await p.$eval('[data-prd-driver]', (e) => e.value) === '06 11 22 33 44', 'the rounds and the driver number survive a reload');
  const del = await p.$$eval('[data-prd-stop]', (els) => els.map((e) => e.getAttribute('data-prd-stop')));
  for (const id of del) { await p.click(`[data-prd-del="${id}"]`); await pause(60); }
  ok(/Aucun passage prévu/.test(await p.$eval('[data-prd-host]', (e) => e.innerText)), '« Retirer » removes the stops');
  ok(!errors.length, 'no page error (' + errors.join(' | ') + ')');
} finally { await browser.close(); server.close(); }
console.log(`✓ pressing-rounds-test · ${checks} checks`);
