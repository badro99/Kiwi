#!/usr/bin/env node
import { forLocales } from './test-locales.mjs';
/* epicerie-phone-browser-test · the épicerie till (Kiwi Basic) on a phone.
 *
 *   node tools/epicerie-phone-browser-test.mjs
 *
 * A corner shop is the store most likely to run its till on a phone. At
 * 390 × 844, mobile, in French and in Arabic, this opens every view of the
 * demo épicerie and the sheets a grocer uses all day (payment, cash, the tab
 * picker, a new neighbour, weighing, search, a neighbour's tab, repayment,
 * the WhatsApp reminder), and holds:
 *   · nothing visible reaches past either edge of the screen outside a
 *     container the finger can scroll sideways;
 *   · on a neighbour's tab, the name keeps at least 150 px and the balance
 *     never sits on top of the name or the note. Until 21 October the
 *     balance and its label (« dû depuis il y a 1 semaine ») could not
 *     shrink, so the name and note fell into a one-word column under the
 *     amount;
 *   · no page error. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  const p = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://local').pathname));
  if (!p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (err, data) => { if (!err && process.env.KIWI_CREDIT_DEBT_FAULT && p.endsWith('/assets/pos-epicerie.js')) data = Buffer.from(data.toString().replace("c.hist.push(histEntry('debt', 'Achat à crédit', r2(amt)));", 'void 0;')); res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); res.end(err ? '' : data); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const S = suite('epicerie-phone', { browser });
let checks = 0;
const check = (yes, msg) => { assert.ok(yes, msg); checks++; console.log('  ✓ ' + msg); };

const spills = (page) => page.evaluate(() => {
  const W = innerWidth, out = [];
  const shown = (el) => { const s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.05; };
  const reachable = (el) => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (/(auto|scroll)/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) { const r = p.getBoundingClientRect(); if (r.right <= W + 1 && r.left >= -1) return true; }
    }
    return false;
  };
  for (const el of document.querySelectorAll('body *')) {
    if (!el.getClientRects().length || !shown(el)) continue;
    const b = el.getBoundingClientRect();
    if (b.width < 4 || b.height < 4) continue;
    if (((b.right > W + 2 && b.left < W) || (b.left < -2 && b.right > 0)) && !reachable(el)) {
      out.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${(typeof el.className === 'string' ? el.className : '').split(' ')[0]} [${Math.round(b.left)}…${Math.round(b.right)}] "${(el.textContent || '').trim().slice(0, 30)}"`);
    }
  }
  return out;
});

try {
  for (const lang of forLocales(['fr', 'ar'])) for (const width of [390, 820]) {
    await S.run(`${lang} · ${width} px`, async (tr) => {
      const ctx = await browser.createBrowserContext(); tr.defer(() => ctx.close());
      const page = tr.watch(await ctx.newPage());
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.setViewport({ width, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      await page.setBypassServiceWorker(true);
      await page.setRequestInterception(true);
      page.on('request', (r) => (r.url().startsWith(base) || r.url().startsWith('data:') ? r.continue() : r.abort()));
      await page.evaluateOnNewDocument((l) => { try { localStorage.setItem('kiwiLang', l); localStorage.setItem('kiwiCaisseLang', l); } catch (_) {} }, lang);
      tr.step('open the demo épicerie');
      // coverage: surface=caisse-entry locale=fr viewport=phone
      // coverage: surface=caisse-entry locale=ar viewport=phone
      // coverage: surface=credit-book locale=fr viewport=phone
      // coverage: surface=credit-book locale=fr viewport=tablet
      await page.goto(base + '/kiwi-caisse.html', { waitUntil: 'load', timeout: 60000 });
      await page.waitForFunction(() => window.KiwiPosDispatch, { timeout: 30000 });
      await page.evaluate(() => window.KiwiPosDispatch.unlockById('epicerie'));
      await page.waitForFunction(() => document.querySelector('.ep-card'), { timeout: 30000 });
      await sleep(1000);
      /* WhatsApp : l'adresse ouverte est gardée, aucun onglet ne part. */
      await page.evaluate(() => { window.__waOpened = []; window.open = (u) => { window.__waOpened.push(String(u)); return null; }; });

      const click = async (sel) => { const ok = await page.evaluate((s) => { const b = document.querySelector(s); if (!b) return false; b.click(); return true; }, sel); await sleep(600); return ok; };
      const close = async () => { await page.evaluate(() => { const x = [...document.querySelectorAll('[data-ep-close]')].filter((b) => b.offsetWidth).pop(); if (x) x.click(); }); await sleep(400); };
      const bad = [];
      let views = 0;
      const look = async (label) => { views++; tr.step(label); const o = await spills(page); if (o.length) bad.push(`${label}: ${o.slice(0, 3).join(' · ')}`); };

      await look('sale');
      await click('.ep-card:not(.is-out)'); await look('sale with a line');
      if (await click('#ep-pay')) { await look('payment'); await click('[data-ep-m="especes"]'); await look('cash'); await close(); await close(); }
      tr.step('split: some cash now, the rest on a neighbour\'s tab (scorecard 405)');
      if (await click('#ep-pay')) {
        await click('[data-ep-m="especes"]');
        check(await page.$eval('#ep-cash-ard', (b) => b.hidden && !b.offsetWidth), `${lang} ${width}: enough cash, no tab button`);
        /* 28 déc. 2026 : « 100 » tapé sur le montant proposé donnait 150100, et 149 950 MAD à rendre. */
        const cash = () => page.evaluate(() => [document.querySelector('#ep-cash-in').value, Number(document.querySelector('#ep-cash-rendu').textContent.replace(/[^\d,.]/g, '').replace(',', '.'))]);
        const [due] = await cash();
        await page.click('#ep-cash-in'); await sleep(120); await page.click('#ep-cash-in'); await page.keyboard.type('500'); await sleep(200);
        const [now500, back] = await cash();
        check(now500 === '500' && back > 0 && back <= 500 && 500 - back <= +due, `${lang} ${width}: 500 typed over the ${due} proposed reads 500, change ${back}`);
        await page.keyboard.press('Backspace'); check((await cash())[0] === '50', `${lang} ${width}: erasing one digit keeps the rest`);
        await page.click('.cash-preset[data-add="50"]'); await page.click('#ep-cash-in'); await page.keyboard.type('200'); await sleep(200);
        check((await cash())[0] === '200', `${lang} ${width}: after « +50 », typing starts a new amount`);
        await page.click('#ep-cash-in', { count: 3 }); await page.keyboard.type('1'); await sleep(300);
        check(await page.$eval('#ep-cash-ard', (b) => !b.hidden && b.offsetWidth > 0 && b.getBoundingClientRect().bottom <= innerHeight + 1), `${lang} ${width}: short cash offers « le reste à l'ardoise », on screen`);
        await look('cash short');
        await page.click('#ep-cash-ard'); await sleep(700);
        check(await page.$eval('#ep-carnetpickm .modal-subtle', (e) => /\b1 MAD\b/.test(e.textContent)), `${lang} ${width}: the tab sheet names the cash received`);
        await look('tab picker after cash');
        await page.click('[data-ep-cp]'); await sleep(900);
        check(await page.evaluate(() => !document.querySelector('.ep-line') && !document.querySelector('#ep-carnetpick-veil.is-open')), `${lang} ${width}: the basket left with real clicks, the next ticket is empty`);
        check(await page.evaluate(() => !!document.querySelector('.kc-credit-veil [data-no]')), `${lang} ${width}: « paiera le… » follows, for the rest on the tab`);
        await page.click('.kc-credit-veil [data-no]'); await sleep(500);
        /* un autre article : le même panier rouvrirait « même vente que la précédente ? » (KiwiRepeatSale) */
        await page.evaluate(() => document.querySelectorAll('.ep-card:not(.is-out)')[1].click()); await sleep(600);
      }
      if (await click('#ep-pay')) { await click('[data-ep-m="ardoise"]'); await look('tab picker'); if (await click('#ep-cp-new')) await look('new neighbour'); await close(); await close(); await close(); }
      await page.evaluate(() => { const c = [...document.querySelectorAll('.ep-card')].find((b) => b.querySelector('.ep-card-flag.weigh, .ep-card-flag') && /kg/.test(b.textContent)); if (c) c.click(); }); await sleep(700); await look('weighing');
      tr.step('weighing: the exact weight read on the scale, typed in grams (scorecard 403)');
      if (await page.$('#ep-weigh-g')) { await page.click('#ep-weigh-g', { count: 3 }); await page.keyboard.type('740'); await sleep(250); }
      check(await page.evaluate(() => /0,740/.test(document.querySelector('#ep-scale-kg')?.textContent || '') && /0,740/.test(document.querySelector('#ep-weigh-calc')?.textContent || '')), `${lang} ${width}: 740 g typed: the scale and the price read 0,740 kg`);
      await page.keyboard.press('Enter'); await sleep(500);
      check(await page.evaluate(() => !document.querySelector('#ep-weigh-veil.is-open') && [...document.querySelectorAll('.ep-line')].some((l) => /0,740/.test(l.textContent))), `${lang} ${width}: Enter puts 0,740 kg on the ticket`);
      await close();
      if (await click('#ep-search-open')) { await look('search'); await close(); }
      tr.step('FR · dette saisie au clavier sur le carnet, solde et historique vérifiés');
      const menu=await page.$('#pos-epicerie > .vx-burger');
      if(menu && await menu.isVisible()) {await menu.click();await sleep(350);}
      const carnetLinks=await page.$$('[data-ep-view="carnet"]');
      const carnetLink=await (async()=>{for(const link of carnetLinks)if(await link.isVisible())return link;})();
      assert.ok(carnetLink,'navigation du carnet visible');await carnetLink.click();await sleep(300);
      await page.click('[data-ep-ard="k6"]'); await sleep(300);
      await page.click('#ep-ard-add'); await sleep(300);
      await page.click('#ep-qd-in',{count:3}); await page.keyboard.type('12.5');
      await page.click('#ep-qd-ok'); await sleep(300);
      check(await page.$eval('#ep-ardm .ep-dt-bal .amt',e=>/12[,.]50/.test(e.textContent)), `${lang} ${width}: dette de 12,50 MAD réellement ajoutée`);
      check(await page.$eval('#ep-ardm .ep-dt-hist',e=>e.textContent.includes('Achat à crédit')), `${lang} ${width}: nouvelle ligne dans l’historique`);
      /* Notation 14 : un voisin peut régler son ardoise par carte (la démo ne tient pas de journal ; credit-book-test vérifie la méthode). */
      await page.click('#ep-ard-settle'); await sleep(300);
      await page.click('[data-ep-settle="partial"]'); await sleep(300);
      await page.click('#ep-settle-amt', { count: 3 }); await page.keyboard.type('10');
      await page.click('#ep-settle-card'); await sleep(400);
      check(await page.$eval('#ep-ardm .ep-dt-hist', (e) => /Règlement partiel par carte|Partial card repayment|أداء جزئي بالبطاقة/.test(e.textContent)), `${lang} ${width}: règlement par carte noté au carnet, traduit`);
      await close();
      let head = null;
      for (const v of ['carnet', 'stock', 'journee']) {
        await click(`[data-ep-view="${v}"]`); await look(v);
        if (v !== 'carnet') continue;
        await click('[data-ep-ard]'); await look('a neighbour\'s tab');
        head = await page.evaluate(() => {
          const r = (el) => el && el.getBoundingClientRect();
          const who = r(document.querySelector('.ep-dt-who')), name = r(document.querySelector('.ep-dt-who h3')), bal = r(document.querySelector('.ep-dt-bal'));
          if (!who || !bal) return null;
          const overlap = !(bal.right <= who.left + 1 || bal.left >= who.right - 1 || bal.bottom <= who.top + 1 || bal.top >= who.bottom - 1);
          return { name: Math.round(name.width), overlap };
        });
        if (await click('#ep-ard-settle')) { await look('repayment'); if (await click('[data-ep-settle="partial"]')) await look('partial repayment'); await close(); }
        await click('[data-ep-ard]'); if (await click('#ep-ard-wa')) { await look('WhatsApp reminder'); await click('#ep-wa-send'); await close(); }
        const reminder = await page.evaluate(() => window.__waOpened.pop() || '');
        check(/^https:\/\/wa\.me\/212[5-7]\d{8}\?text=/.test(reminder), `${lang} ${width}: the tab reminder opens WhatsApp on the international number (212…), not 06…: ${reminder.slice(0, 40)}`);
        tr.step('relevé: the statement opens in the neighbour\'s language, the balance in bold');
        await click('[data-ep-ard="k1"]');
        const due = await page.$eval('#ep-ardm .ep-dt-bal .amt', (e) => e.textContent.replace(/\D/g, ''));
        if (await click('#ep-ard-releve')) {
          await sleep(400); await look('WhatsApp statement');
          const first = await page.$eval('#ep-wa-text', (t) => t.value);
          check(!/[\u2066-\u2069\u200e\u200f]/.test(first), `${lang} ${width}: no invisible direction marks in the message`);
          check(lang === 'ar' ? /^\*الحساب ديالك/.test(first) : /^\*Relevé de compte/.test(first), `${lang} ${width}: the statement starts in the till's language (${first.split('\n')[0]})`);
          await click('[data-ep-stmt-lang="fr"]');
          const fr = await page.$eval('#ep-wa-text', (t) => t.value);
          check(fr.includes(`*Reste à régler : ${due} MAD*`) && /Achat \(Conserves \+ savon\)/.test(fr), `${lang} ${width}: French statement: last purchases and the ${due} MAD due in bold, as on the tab`);
          await click('#ep-wa-send'); await close();
          const st = await page.evaluate(() => window.__waOpened.pop() || '');
          check(/^https:\/\/wa\.me\/212661442187\?text=/.test(st) && decodeURIComponent(st).includes(`*Reste à régler : ${due} MAD*`), `${lang} ${width}: the statement leaves for 212661442187 with the balance: ${st.slice(0, 40)}`);
        } else check(false, `${lang} ${width}: « Relevé WhatsApp » on a neighbour's tab`);
      }
      tr.step('stock: the restock list leaves by WhatsApp (scorecard 412)');
      await click('[data-ep-view="stock"]'); await click('[data-ep-stk-add]');
      check(await click('#ep-reassort-wa'), `${lang} ${width}: « Envoyer par WhatsApp » under the restock list`);
      const order = await page.evaluate(() => window.__waOpened.pop() || '');
      check(/^https:\/\/wa\.me\/\d*\?text=/.test(order) && /•/.test(decodeURIComponent(order)), `${lang} ${width}: WhatsApp opens with the list, one line per item: ${decodeURIComponent(order).slice(0, 60)}`);
      check(views >= 15, `${lang}: ${views} views and sheets opened`);
      check(bad.length === 0, `${lang}: nothing reaches past the screen` + (bad.length ? '\n      ' + bad.join('\n      ') : ''));
      check(head && head.name >= 150, `${lang}: on a neighbour's tab the name keeps ${head && head.name} px (≥ 150)`);
      check(head && !head.overlap, `${lang}: and the balance does not sit on the name or the note`);
      check(errors.length === 0, `${lang}: no page error` + (errors.length ? ' · ' + errors.slice(0, 3).join(' | ') : ''));
    });
  }
} finally {
  await browser.close().catch(() => {});
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
}
console.log(`✓ epicerie-phone-browser-test · ${checks} checks`);
await S.finish();
