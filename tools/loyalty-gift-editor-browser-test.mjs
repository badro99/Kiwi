#!/usr/bin/env node
/* Rating 22, loyalty#B0 B1 B2 : l'éditeur des cadeaux à étapes (assets/loyalty-gifts.js).
 *  B0 · une catégorie de plus de 200 articles est refusée et dite (traduit), jamais
 *       coupée en silence ; une ancienne étape de plus de 200 articles bloque
 *       l'enregistrement au lieu d'être tronquée.
 *  B1 · deux cadeaux au même numéro de visite : dit à l'écran avant d'enregistrer
 *       (problem()), au lieu d'en perdre un à la lecture.
 *  B2 · le clavier ne perd jamais sa place : ouvrir le choix, choisir une
 *       catégorie, retirer un cadeau, Échap ramènent le focus sur un contrôle.
 * GIFTS_SRC remplace le fichier (preuve rouge avant). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';

const ROOT = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
let puppeteer;
try { puppeteer = require(require.resolve('puppeteer-core', { paths: [path.join(ROOT, 'app'), ROOT] })); }
catch { console.log('○ skip: puppeteer-core unavailable (loyalty gift editor not run)'); process.exit(process.env.CI ? 1 : 0); }
const executablePath = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((f) => fs.existsSync(f));
if (!executablePath) { console.log('○ skip: Chromium unavailable (loyalty gift editor not run)'); process.exit(process.env.CI ? 1 : 0); }
const SRC = process.env.GIFTS_SRC ? fs.readFileSync(process.env.GIFTS_SRC, 'utf8') : fs.readFileSync(path.join(ROOT, 'assets/loyalty-gifts.js'), 'utf8');
const PAGE = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><link rel="stylesheet" href="/assets/tokens.css"></head>
<body><div id="host"></div><script src="/gifts.js"></script></body></html>`;
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(PAGE); return; }
  if (p === '/gifts.js') { res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }); res.end(SRC); return; }
  const file = path.resolve(ROOT, p.replace(/^\/+/, ''));
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': p.endsWith('.css') ? 'text/css' : 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
let checks = 0;
const ok = (v, m) => { assert.ok(v, m); checks++; console.log('  ✓ ' + m); };
const GROUPS = [
  { id: 'drinks', name: 'Boissons', items: [{ id: 'd1', name: 'Thé', price: 12 }, { id: 'd2', name: 'Café', price: 10 }] },
  { id: 'big', name: 'Gros rayon', items: Array.from({ length: 250 }, (_, i) => ({ id: 'g' + i, name: 'Article ' + i, price: 5 })) },
];
async function open(page, visit) {
  await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'load' });
  await page.evaluate((visit, groups) => {
    const host = document.getElementById('host'), ask = { visit, lang: 'fr', groups };
    host.dispatchEvent(new CustomEvent('kiwi:loyalty-gifts', { bubbles: true, detail: ask }));
    window.__gifts = ask.api;
  }, visit, GROUPS);
}
const focusDesc = (page) => page.evaluate(() => { const a = document.activeElement; return !a || a === document.body ? 'body' : (a.getAttribute('data-gift-q') != null ? 'search' : a.hasAttribute('data-gift-pick') ? 'pick:' + a.closest('[data-gift-row]').getAttribute('data-gift-row') : a.hasAttribute('data-gift-chip') ? 'chip:' + a.getAttribute('data-gift-chip') : a.hasAttribute('data-gift-add') ? 'add' : a.hasAttribute('data-gift-refused') ? 'refused' : a.tagName); });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewport({ width: 900, height: 900 });

  /* B1 · deux cadeaux au même numéro */
  // coverage: surface=dashboard locale=fr viewport=desktop
  await open(page, { steps: [{ at: 3, kind: 'item', label: 'Thé offert', names: ['Thé'], ids: ['d1'] }, { at: 10, kind: 'item', label: 'Café offert', names: ['Café'], ids: ['d2'] }] });
  ok(await page.evaluate(() => window.__gifts.problem && window.__gifts.problem() === ''), 'two gifts at different visits: no problem reported');
  await page.evaluate(() => { const at = document.querySelector('[data-gift-row="1"] [data-gift-at]'); at.value = '3'; at.dispatchEvent(new Event('input', { bubbles: true })); });
  let state = await page.evaluate(() => ({ p: window.__gifts.problem(), shown: document.querySelector('[data-gift-problem]')?.textContent || '' }));
  ok(/Deux cadeaux à la 3e visite/.test(state.p) && /Deux cadeaux à la 3e visite/.test(state.shown), 'typing the same visit number shows « Deux cadeaux à la 3e visite » at once, before any save');
  await page.evaluate(() => { const at = document.querySelector('[data-gift-row="1"] [data-gift-at]'); at.value = '7'; at.dispatchEvent(new Event('input', { bubbles: true })); });
  ok(await page.evaluate(() => !document.querySelector('[data-gift-problem]') && window.__gifts.problem() === ''), 'changing it back clears the warning');

  /* B0 · une catégorie de plus de 200 articles */
  await page.click('[data-gift-row="0"] [data-gift-pick]');
  await page.click('[data-gift-chip="big"]');
  await page.click('[data-gift-cat="big"]');
  state = await page.evaluate(() => ({ refused: document.querySelector('[data-gift-refused]')?.textContent || '', steps: window.__gifts.read().steps }));
  ok(/Catégorie trop grande : 250 articles, 200 au plus par cadeau/.test(state.refused), 'a 250-item category is refused and said (« ' + state.refused.trim().slice(0, 60) + '… »)');
  ok(state.steps[0].label === 'Thé offert' && state.steps[0].names.length === 1, 'and the gift keeps its earlier choice, nothing cut to 200');
  ok(await focusDesc(page) === 'refused', 'the refusal takes the focus so a screen reader hears it');
  await open(page, { steps: [{ at: 3, kind: 'category', label: 'Au choix dans Gros rayon', names: GROUPS[1].items.map((i) => i.name), ids: GROUPS[1].items.map((i) => i.id) }, { at: 10, kind: 'item', label: 'Café offert', names: ['Café'], ids: ['d2'] }] });
  state = await page.evaluate(() => ({ p: window.__gifts.problem(), n: window.__gifts.read().steps[0].names.length }));
  ok(/plus de 200 articles/.test(state.p), 'an older gift of 250 items blocks the save with « plus de 200 articles »');
  ok(state.n === 250, 'and reading it never cuts it silently to 200 (' + state.n + ')');

  /* B2 · le focus */
  await open(page, { steps: [{ at: 3, kind: 'item', label: 'Thé offert', names: ['Thé'], ids: ['d1'] }, { at: 10, kind: 'item', label: 'Café offert', names: ['Café'], ids: ['d2'] }] });
  await page.focus('[data-gift-row="1"] [data-gift-pick]');
  await page.keyboard.press('Enter');
  ok(await focusDesc(page) === 'search', 'opening the picker from the keyboard puts the focus in its search field');
  await page.keyboard.press('Escape');
  ok(await focusDesc(page) === 'pick:1', 'Escape closes it and the focus returns to the same gift button');
  await page.keyboard.press('Enter');
  await page.click('[data-gift-chip="drinks"]');
  ok(await focusDesc(page) === 'chip:drinks', 'choosing a category chip keeps the focus on that chip');
  await page.click('[data-gift-cat="drinks"]');
  ok(await focusDesc(page) === 'pick:1', 'picking the whole category returns the focus to that gift button');
  await page.click('[data-gift-row="0"] [data-gift-del]');
  ok(await focusDesc(page) === 'pick:0', 'removing a gift puts the focus on the gift now in its place, never on the page');
  ok(!errors.length, 'no page errors: ' + errors.join(' | '));
  const src = SRC;
  for (const k of ['tooBig', 'dup', 'tooMany']) ok((src.match(new RegExp('\\b' + k + ": '", 'g')) || []).length === 3, 'FR, EN and AR carry ' + k);
} finally {
  await browser.close();
  server.close();
}
console.log(`✓ loyalty-gift-editor-browser-test · ${checks} checks`);
