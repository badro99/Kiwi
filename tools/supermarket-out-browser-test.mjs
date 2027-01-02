#!/usr/bin/env node
/* Kiwi · supermarket-out-browser-test · ce qui sort d'un supermarché (Ayoub, 2 janvier 2027).
 *   · « Sortie de stock » à la caisse et au tableau de bord : un motif, un mouvement par article, le stock baisse ;
 *   · Rapport journalier : le total sorti de la caisse, et « Dépenses du jour » avec un total ;
 *   · Dépenses : le mois par défaut, une période au choix, le mois revient quand on revient ;
 *   · une boutique de vêtements ne voit rien de tout ça.
 *   node tools/supermarket-out-browser-test.mjs [boutique]
 */
import { openShop, sleep } from './shop-world.mjs';
import { scannerBurst } from './scanner-burst.mjs';

const SHOT = process.env.SHOT || '', type = process.argv[2] === 'boutique' ? 'boutique' : 'epicerie', market = type === 'epicerie';
let n = 0, bad = 0;
const ok = (cond, msg, detail) => { if (cond) { n++; console.log('  ✓ ' + msg); } else { bad++; console.log('  ✗ ' + msg + (detail === undefined ? '' : ' · ' + JSON.stringify(detail))); } };
const shop = await openShop({ type, plan: 'ultra', name: 'out' });
const stockOf = (c, id) => c.variants.find((v) => v.id === id).stock;
try {
  const day = new Date(Date.now() - 5 * 36e5).toISOString().slice(0, 10), now = Date.now();
  const row = (id, date, amountCents, supplier) => ({ id, date, amountCents, category: 'supplier', method: 'transfer', supplier, note: '', vatCents: 0, source: 'manual', createdAt: now, updatedAt: now });
  const back = (k) => new Date(Date.parse(day) - k * 864e5).toISOString().slice(0, 10);
  shop.doc('expenses', { list: [row('e1', day, 12300, 'Sidi Ali'), row('e2', day, 7700, 'Koutoubia'), row('e3', back(3), 5000, 'Ancien'), row('e4', back(40), 9900, 'Vieux')] });
  const cat0 = shop.catalogue(), v = cat0.variants.find((x) => x.stock >= 5), have = v.stock;
  const code = v.barcodes[0].code;

  /* ── la caisse ── */
  const t = await shop.till(null, 'tablet', { who: 'owner' }), P = t.page, shot = (pg, x) => (SHOT ? pg.screenshot({ path: `${SHOT}/out-${type}-${x}.png` }) : null);
  await t.hit('^Ouvrir la caisse$'); await t.keys('200'); await t.hit('.', { sel: '[data-w=commit]' }); await sleep(1800);
  await t.hit('.', { sel: '[data-id=inventaire]' }); await sleep(1500);
  if (!market) ok(!(await P.$('#mki-out')), 'a clothing boutique has no Sortie de stock button');
  else {
    await t.tap('#mki-out'); await sleep(500); await shot(P, '1-empty');
    ok(await P.$('[data-mks-why]'), 'the reason is asked first');
    await P.select('[data-mks-why]', 'perime'); await scannerBurst(P, String(code)); await sleep(600);
    await P.$eval('[data-mks-qty]', (i) => { i.value = '3'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(300); await shot(P, '2-line');
    const txt = await t.text('.mks-row'); ok(txt.includes(String(have)) && txt.includes(String(have - 3)), 'the line says before and after', txt);
    await t.tap('[data-mks-go]'); await sleep(2500); await shot(P, '3-done');
    const after = await t.until(() => null, null, 10), c = shop.catalogue(); void after;
    ok(stockOf(c, v.id) === have - 3, 'three are gone from the stock', [have, stockOf(c, v.id)]);
    const m = (c.moves || c.movements || []).filter((x) => x.vid === v.id).pop(); ok(m && m.d === -3 && m.why === 'perte', 'one saved movement, a loss', m);
    const j = shop.sql("SELECT * FROM inventory_movements ORDER BY srv_ts DESC LIMIT 1")[0]; ok(j && /Périmé/.test(JSON.stringify(j)), 'the register says Périmé', j);
  }
  if (market) { await t.hit('Fermer', { sel: '.mks-foot [data-mks-close]' }); await sleep(400); await t.hit('.', { sel: '[data-id=vente]' }); await sleep(800); await scannerBurst(P, String(code)); await sleep(700); await t.hit('Encaisser'); await t.hit('Espèces'); await t.hit('.', { sel: '#bq-cash-ok' }); await sleep(2500); }
  if (market) {
    const c = await shop.till(null, 'tablet', { who: 'cashier' }), before = shop.catalogue().variants.reduce((x, y) => x + y.stock, 0);
    if (await c.see('button', 'Ouvrir la caisse')) { await c.hit('^Ouvrir la caisse$'); await c.keys('200'); await c.hit('.', { sel: '[data-w=commit]' }); await sleep(1800); }
    await c.hit('.', { sel: '[data-id=inventaire]' }); await sleep(1500);
    const there = await c.page.$('#mki-out'); if (there) { await c.tap('#mki-out'); await sleep(900); }
    const pad = await c.page.evaluate(() => [...document.querySelectorAll('k-pin-pad')].some((e) => e.getBoundingClientRect().width > 0));
    ok(there && pad && !(await c.page.$('[data-mks-why]')), 'a cashier is asked for the manager code first', [!!there, pad]);
    await shot(c.page, '3b-cashier'); ok(shop.catalogue().variants.reduce((x, y) => x + y.stock, 0) === before, 'and nothing moved');
    for (const k of shop.codes.manager) {
      const at = await c.page.evaluate((x) => { for (const e of document.querySelectorAll('k-pin-pad')) { const r = e.shadowRoot?.querySelector('[data-key="' + x + '"]')?.getBoundingClientRect(); if (r && r.width) return [r.x + r.width / 2, r.y + r.height / 2]; } return null; }, k);
      if (at) await c.page.mouse.click(at[0], at[1]); await sleep(150);
    }
    await sleep(2000); ok(await c.page.$('[data-mks-why]'), 'with the code, the screen opens'); await c.ctx.close();
  }
  ok(!t.errors.length, 'no page error at the till', t.errors);

  /* ── le tableau de bord ── */
  const d = await shop.dashboard(null, 'desktop', {}), D = d.page;
  const body = () => D.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
  await d.nav('inventory'); await sleep(800);
  ok(!!(await D.$('[data-action="bqx-mk"][data-arg="out"]')) === market, market ? 'the dashboard has Sortie de stock' : 'and none on its dashboard');
  if (market) {
    await D.evaluate(() => document.querySelector('[data-action="bqx-mk"][data-arg="out"]').click()); await sleep(900); await shot(D, '4-dash-out');
    ok(await D.$('[data-mks-why]'), 'the same screen opens there'); await D.select('[data-mks-why]', 'retour'); await sleep(300); ok(await D.$('[data-msf-sup]'), 'a return asks which supplier'); await shot(D, '5-dash-return');
    await D.keyboard.press('Escape'); await sleep(600);
  }
  await d.nav('expenses'); await sleep(1500);
  ok(!!(await D.$('[data-xp-period]')) === market, market ? 'Dépenses offers a period' : 'its Dépenses keeps the month only');
  if (market) {
    const total = () => D.$eval('[data-xp="out"]', (e) => e.textContent.replace(/\s/g, ''));
    const press = (k) => D.evaluate((x) => document.querySelector(`[data-xp-period="${x}"]`).click(), k).then(() => sleep(1500));
    ok(await D.$eval('[data-xp-period=month]', (b) => b.getAttribute('aria-pressed')) === 'true', 'it opens on the month'); await shot(D, '6-month');
    await press('day'); ok(/200/.test(await total()), 'today: 123 + 77', await total()); await shot(D, '7-day');
    await press('week'); ok(/250/.test(await total()), 'seven days: 250', await total()); await shot(D, '8-week');
    await press('dates'); await D.$eval('[data-xp-from]', (i, x) => { i.value = x; i.dispatchEvent(new Event('change', { bubbles: true })); }, back(45)); await sleep(2000);
    ok(/349/.test(await total()), 'two dates across months: 349', await total()); await shot(D, '9-dates');
    await d.nav('inventory'); await d.nav('expenses'); await sleep(1000);
    ok(await D.$eval('[data-xp-period=month]', (b) => b.getAttribute('aria-pressed')) === 'true', 'leaving and coming back gives the month again');
  }
  /* la journée fermée, avec deux sorties du tiroir */
  await D.evaluate((x) => { const R = window.KiwiDayReport, sales = window.KiwiSales.list() || [], ts = Date.now(), v = window.KiwiVenue.getCurrentVenueData();
    R.save(R.build({ day: x, store: { slug: R.storeSlug(), name: 'Test', type: v.subtype || v.type }, sales, session: { sessionId: 's1', terminalId: 't1', openedAt: ts - 36e5, closedAt: ts, openingFloat: 200, countedCash: 200, closedBy: 'Nadia', cashMovements: [{ ts, type: 'out', amount: 100, reason: 'NEZHA' }, { ts, type: 'out', amount: 51.5, reason: 'BOUTAGAZ' }] } }), { by: 'Nadia' }); }, day);
  await D.evaluate(() => document.querySelector('[data-nav="rapport"]').click()); await sleep(1500);
  await D.evaluate((x) => window.Kiwi.handlers.nav && [...document.querySelectorAll('.dash-genpage button')].find((b) => /^Aujourd.hui$/.test(b.innerText.trim()))?.click(), day); await sleep(3500);
  if (SHOT) await D.screenshot({ path: `${SHOT}/out-${type}-10-report.png`, fullPage: false }); await D.evaluate(() => ([...document.querySelectorAll('.sk-own *')].find((e) => /^Dépenses du jour$/.test(e.textContent.trim()) && e.offsetWidth) || document.querySelector('[data-kdr-spend]'))?.scrollIntoView({ block: 'center' })); await sleep(500); await shot(D, '11-spend');
  const rep = await body(); ok(/Dépenses du jour/.test(rep) === market, market ? 'the daily report lists the expenses of the day' : 'its daily report is unchanged');
  if (market) ok(/Total des dépenses/.test(rep) && /Total des dépenses 200 MAD/.test(rep), 'with one total: 200 MAD');
  if (market) ok(/Total sorti de la caisse − 151,50 MAD/.test(rep), 'the drawer card says what left the till', (rep.match(/Fond d.ouverture.{0,300}/) || [])[0]);
  /* le total sous la liste du tiroir */
  const line = await D.evaluate(() => { const S = window.KiwiDayReport.spend, ui = { LANG: () => 'fr', CUR: () => 'MAD', money: (x) => x.toFixed(2), row: (a, b, c) => [a, b, c].join('|') }; return S.outTotal({ movements: [{ type: 'out', amount: 100.1 }, { type: 'in', amount: 50 }, { type: 'out', amount: 51.5 }] }, ui); });
  ok(line === (market ? 'Total sorti de la caisse|− 151.60 MAD|total' : ''), 'the total under the drawer list', line);
  ok(!d.errors.length, 'no page error on the dashboard', d.errors);
} finally { await shop.stop(); }
console.log(`${bad ? '✗' : '✓'} supermarket-out-browser-test (${type}) · ${n} checks${bad ? ', ' + bad + ' failed' : ''}`);
process.exit(bad ? 1 : 0);
