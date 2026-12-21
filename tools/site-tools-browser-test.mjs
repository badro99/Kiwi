#!/usr/bin/env node
/* Les outils gratuits du site (assets/site/tools.js), par de vraies frappes :
 * le coût sur deux ans, l'ICE, la TVA et le carnet de crédit. Un commerçant
 * recopie ces chiffres sur une facture ou compare deux devis avec : chaque
 * résultat attendu est calculé à la main ici. Et rien de tapé ne quitte la page.
 * La mise en page (débordement) est tenue sur toutes les pages de fond, en
 * français et en arabe, à 390 et 1280 px. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
import { TOPICS, TOPIC } from '../content/site/topics/manifest.mjs';
import { iceProblem } from '../functions/api/_ice.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  let p = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://local').pathname));
  if (!p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  fs.readFile(p, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(err ? '' : data); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const S = suite('site-tools');
const flat = (s) => s.replace(/[\u00a0\u202f\u2066\u2069]/g, ' ').replace(/ +/g, ' ').trim();

async function open(t, id, locale = 'fr') {
  const page = await browser.newPage();
  t.watch(page);
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(base + encodeURI(TOPIC[id].routes[locale]), { waitUntil: 'load' });
  await page.waitForSelector('.tool.is-on');
  const sent = [];
  page.on('request', (r) => sent.push(`${r.method()} ${r.url()} ${r.postData() || ''}`));
  const type = async (name, value) => { await page.click(`[name="${name}"]`, { count: 3 }); await page.keyboard.press('Backspace'); await page.type(`[name="${name}"]`, value); };
  const text = async (sel) => flat(await page.$eval(sel, (e) => e.textContent));
  const pick = (name, value) => page.evaluate((n, v) => document.querySelector(`[name="${n}"][value="${v}"]`).nextElementSibling.click(), name, value);
  return { page, type, text, pick, sent };
}

try {
  await S.run('coût sur deux ans', async (t) => {
    const { page, type, text, pick, sent } = await open(t, 'cost');
    const totals = async () => [await text('[data-out="theirs"]'), await text('[data-out="kiwi"]')];
    assert.deepEqual(await totals(), ['0', '2 376'], 'Basic à l’année : 2 × 1 188');
    t.step('licence 6 500, 250 par mois, maintenance 1 200, 1 % de 100 000');
    await type('upfront', '6 500'); await type('monthly', '250'); await type('upkeep', '1.200'); await type('fee', '1'); await type('sales', '100000');
    // 6 500 + 250 × 24 + 1 200 × 2 + 1 000 × 24
    assert.deepEqual(await totals(), ['38 900', '2 376']);
    assert.match(await text('[data-say]'), /36 524 MAD de moins/);
    await pick('billing', 'month');
    assert.equal((await totals())[1], '3 600', 'Basic au mois : 24 × 150');
    t.step('Ultra n’a pas de prix à l’année');
    await pick('billing', 'year'); await pick('plan', '1499:0');
    assert.equal((await totals())[1], '35 976');
    assert.equal(await page.$eval('[name="billing"][value="year"]', (e) => e.disabled), true);
    t.step('Kiwi plus cher : la page le dit');
    await type('sales', '0');
    assert.match(await text('[data-say]'), /21 076 MAD de plus/);
    assert.deepEqual(sent.filter((r) => /6500|38900|100000/.test(r)), [], 'aucun montant ne part');
    await page.close();
  });

  await S.run('ICE : les mêmes réponses que le serveur', async (t) => {
    const { page, type, text, sent } = await open(t, 'ice');
    const state = () => page.$eval('.tool', (e) => e.getAttribute('data-state'));
    for (const value of ['001234567000062', '001234567000063', '001243567000062', '0012345670000621']) {
      await type('ice', value);
      assert.equal(await state() === 'good', !iceProblem(value), `${value} : la page et functions/api/_ice.js disent la même chose`);
    }
    await type('ice', '000000000000000');
    assert.equal(await state(), 'bad', 'quinze zéros passent la clé, mais ne sont l’ICE de personne');
    await type('ice', '001 234 567 0000 62');
    assert.equal(await state(), 'good', 'les espaces ne comptent pas');
    await type('ice', '00123');
    assert.equal(await text('.tool-say'), '5 chiffres sur 15.');
    await type('ice', '00123A');
    assert.equal(await state(), 'bad');
    assert.deepEqual(sent.filter((r) => /00123/.test(r)), [], 'le numéro ne part pas');
    await page.close();
  });

  await S.run('TVA : au centime, dans les deux sens', async (t) => {
    const { page, type, text, pick } = await open(t, 'vat');
    const out = async () => [await text('[data-out="0"]'), await text('[data-out="1"]'), await text('[data-out="2"]')];
    await type('amount', '1 250,50');
    assert.deepEqual(await out(), ['1 250,50', '250,10', '1 500,60']);
    await pick('from', 'ttc'); await pick('rate', '10'); await type('amount', '110');
    assert.deepEqual(await out(), ['100,00', '10,00', '110,00']);
    t.step('un TTC qui ne tombe pas juste : HT + TVA redonne le TTC');
    await pick('rate', '20'); await type('amount', '99,99');
    assert.deepEqual(await out(), ['83,33', '16,66', '99,99']);
    t.step('un autre taux');
    await pick('rate', 'other'); await type('custom', '7'); await type('amount', '107');
    assert.deepEqual(await out(), ['100,00', '7,00', '107,00']);
    await page.close();
  });

  await S.run('carnet : la feuille seule sort sur le papier', async (t) => {
    const { page, type, text, pick } = await open(t, 'book');
    await page.evaluate(() => { window.print = () => { window.__printed = (window.__printed || 0) + 1; }; });
    await type('shop', 'Hanout Si Ahmed');
    await pick('rows', '16');
    assert.equal(await text('.sheet-head b'), 'Hanout Si Ahmed');
    assert.equal(await page.$$eval('.sheet tbody tr', (r) => r.length), 16);
    await page.click('[name="perCustomer"]');
    assert.equal(await text('.sheet th:nth-child(2)'), 'Client', 'une page pour tous nomme le client à chaque ligne');
    await page.click('.tool button[type="submit"]');
    assert.equal(await page.evaluate(() => window.__printed), 1);
    await page.click('[name="perCustomer"]');
    await page.emulateMediaType('print');
    const shown = await page.evaluate(() => [...document.querySelectorAll('header, footer, h1, .tool-in, .sheet')].filter((e) => e.getClientRects().length).map((e) => e.className || e.tagName));
    assert.deepEqual(shown, ['sheet'], 'à l’impression : la feuille, rien d’autre');
    const dark = await page.evaluate(() => ['html', 'body', 'main', '.topic-tool', '.tool', '.sheet'].filter((q) => !['rgb(255, 255, 255)', 'rgba(0, 0, 0, 0)'].includes(getComputedStyle(document.querySelector(q)).backgroundColor)));
    assert.deepEqual(dark, [], 'aucun fond sombre ne part à l’imprimante');
    for (const rows of ['16', '22', '28']) {
      await pick('rows', rows);
      const pdf = Buffer.from(await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
      assert.equal((pdf.match(/\/Type\s*\/Page[^s]/g) || []).length, 1, `${rows} lignes tiennent sur une page A4`);
    }
    await page.close();
  });

  await S.run('rien ne déborde, en français et en arabe', async (t) => {
    const page = await browser.newPage();
    t.watch(page);
    const wide = [];
    for (const width of [390, 1280]) {
      await page.setViewport({ width, height: 900 });
      for (const topic of TOPICS) for (const locale of ['fr', 'ar']) {
        await page.goto(base + encodeURI(topic.routes[locale]), { waitUntil: 'load' });
        const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (over > 0) wide.push(`${topic.routes[locale]} ${width} px : +${over}`);
      }
    }
    assert.deepEqual(wide, []);
    await page.close();
  });
} finally { await browser.close(); server.close(); }
await S.finish();
