#!/usr/bin/env node
/* Kiwi · supermarket-two-tills-browser-test · deux caisses, un seul argent.
 *
 *   · vendu à la caisse A, rendu à la caisse B : c'est le tiroir B qui baisse,
 *     jamais le tiroir A ;
 *   · un article déjà rendu ne l'est pas deux fois, même à l'autre caisse ;
 *   · une réponse perdue en route ne paie rien, reste à l'écran, puis se reprend
 *     une seule fois ;
 *   · un ticket payé par carte se rend sur la carte : aucun tiroir ne bouge ;
 *   · le stock revient une fois, le même sur les deux caisses et au serveur.
 *   node tools/supermarket-two-tills-browser-test.mjs
 */
import { openShop, sleep } from './shop-world.mjs';
import { scannerBurst } from './scanner-burst.mjs';

const SHOT = process.env.SHOT || '';
let n = 0, bad = 0;
const ok = (cond, msg, detail) => {
  if (cond) { n++; console.log('  ✓ ' + msg); return; }
  bad++; console.log('  ✗ ' + msg + (detail === undefined ? '' : ' · ' + JSON.stringify(detail)));
};
const ean = (b) => { let s = 0; for (let i = 0; i < 12; i++) s += +b[i] * (i % 2 ? 3 : 1); return b + ((10 - (s % 10)) % 10); };
const OIL = ean('611100000001');
const shop = await openShop({ type: 'epicerie', plan: 'ultra', name: 'supermarket' });
const open = async (d, float) => { await d.hit('^Ouvrir la caisse$'); await d.keys(float); await d.hit('.', { sel: '[data-w=commit]' }); await sleep(1500); };
const next = async (d) => { await sleep(2500); await d.page.keyboard.press('Escape'); await d.hit('Nouvelle vente|Terminé|Nouveau ticket', { wait: 1500 }).catch(() => {}); await sleep(400); };
const stock = (d) => d.page.evaluate(() => { const C = window.KiwiBoutiqueCatalog, p = C.listProducts({}).find((x) => x.name === 'Huile de table 1 L'); return p ? C.getProduct(p.id).stock : null; });
/* Le comptage de clôture dit ce que CE tiroir doit contenir ; on le lit sans clôturer. */
const drawer = async (d) => {
  await d.hit('^Plus$'); await sleep(600);
  await d.until(() => { let hit = null; (function walk(r) { for (const e of r.querySelectorAll('*')) { if (e.matches('[data-id="act:5"]')) hit = e; if (e.shadowRoot) walk(e.shadowRoot); } })(document); if (hit) hit.scrollIntoView({ block: 'center' }); return !!hit; });
  await d.hit('.', { sel: '[data-id="act:5"]' });
  await d.until(() => document.querySelector('k-sheet[open] k-cash-count')?.count); await sleep(500);
  const text = await d.page.evaluate(() => { let out = ''; (function walk(r) { for (const e of r.childNodes) { if (e.nodeType === 3) out += ' ' + e.nodeValue; else if (e.nodeType === 1 && !/STYLE|SCRIPT/.test(e.tagName)) { if (e.shadowRoot) walk(e.shadowRoot); walk(e); } } })(document.querySelector('k-sheet[open]')); return out.split(/\s+/).join(' '); });
  const m = /Attendu ?([\d\s.,]+)MAD/.exec(text); return m ? Number(m[1].replace(/[^\d,]/g, '').replace(',', '.')) : text.slice(0, 300);
};
try {
  const [a, b] = [await shop.till(null, 'tablet', { who: 'owner', printer: true }), await shop.till(null, 'tablet', { who: 'owner', printer: true })];
  await open(a, '300'); await open(b, '100');
  await a.page.evaluate((oil) => {
    const C = window.KiwiBoutiqueCatalog, epi = C.addCategory('Épicerie'), p = C.addProduct({ kind: 'tu', name: 'Huile de table 1 L', categoryId: epi.id, priceMAD: 21.5, cost: 18 });
    C.attachBarcode(C.ensureVariant({ productId: p.id, colorId: 'unique', size: 'TU', stock: 12 }).variant.id, oil);
  }, OIL);
  await sleep(2500); await b.until((c) => !!window.KiwiBoutiqueCatalog.findByBarcode(c), OIL, 30000);

  await scannerBurst(a.page, OIL); await scannerBurst(a.page, OIL); await sleep(500);
  await a.hit('Encaisser'); await a.hit('Espèces'); await a.hit('.', { sel: '#bq-cash-ok' }); await next(a);
  await scannerBurst(a.page, OIL); await sleep(500); await a.hit('Encaisser'); await a.tap('[data-bq-m="carte"]'); await sleep(900); if (SHOT) await a.page.screenshot({ path: SHOT + '/tt-card.png' });
  await a.hit('Encaissement confirmé'); await next(a);
  const sold = shop.sql('SELECT ref, amount_cents AS c, method AS m FROM sales ORDER BY rowid'); ok(sold.length === 2 && sold[0].c === 4300 && sold[1].c === 2150 && sold[1].m === 'card', 'till A sold 43,00 in cash and 21,50 by card', sold);

  const back = async (d, ref) => {
    await d.hit('.', { sel: '[data-id=echanges]' }); await sleep(800); await d.tap('#bq-ret-q'); await d.page.evaluate(() => document.querySelector('#bq-ret-q').select()); await d.type(ref); await sleep(1500);
    await d.hit('.', { sel: '[data-bq-pick]' }); await d.hit('Changement', { sel: '[data-bq-motif]' }); await sleep(300);
  };
  await b.until((r) => new RegExp(r).test(JSON.stringify(localStorage)), sold[0].ref, 30000); await back(b, sold[0].ref); if (SHOT) await b.page.screenshot({ path: SHOT + '/tt-back.png' });
  await b.hit('.', { sel: '[data-mk-refund]' }); await sleep(3000);
  const r1 = shop.sql("SELECT amount_cents AS c, method AS m FROM sales WHERE channel = 'refund'"); console.log(JSON.stringify(r1));
  await back(b, sold[1].ref); if (SHOT) await b.page.screenshot({ path: SHOT + '/tt-card-back.png' }); await b.hit('.', { sel: '[data-mk-refund]' }); await sleep(3000);
  const all = shop.sql("SELECT amount_cents AS c, method AS m FROM sales WHERE channel = 'refund' ORDER BY rowid"); ok(all.length === 2 && all[1].m === 'card' && all[1].c === -2150, 'the card ticket goes back on the card', all);
  const cash = -all[0].c / 100;

  /* La caisse A ne sait pas ce que B a rendu : la bouteille rendue ne se paie pas deux fois,
     et la deuxième, elle, se rend. */
  const total = () => -shop.sql("SELECT COALESCE(SUM(amount_cents), 0) AS c FROM sales WHERE channel = 'refund' AND method = 'cash'")[0].c;
  const given = (d) => d.page.evaluate(() => (JSON.parse(localStorage.getItem('kiwi:mkRefunds') || '{"list":[]}').list).filter((r) => r.method === 'cash').reduce((n, r) => n + r.cents, 0));
  await back(a, sold[0].ref); await a.hit('.', { sel: '[data-mk-refund]' }); await sleep(2500);
  ok(await given(a) === 0 && total() === 2150, 'till A does not pay again what till B gave back', [await given(a), total()]);
  if (SHOT) await a.page.screenshot({ path: SHOT + '/tt-twice.png' });
  await back(a, sold[0].ref); await a.hit('.', { sel: '[data-mk-refund]' }); await sleep(2500);
  ok(await given(a) === 2150 && total() === 4300, 'the second bottle of the ticket is refunded once', [await given(a), total()]);

  /* Le serveur écrit, le réseau coupe avant la réponse. */
  await a.hit('.', { sel: '[data-id=vente]' }); await sleep(600);
  await scannerBurst(a.page, OIL); await sleep(900); if (SHOT) await a.page.screenshot({ path: SHOT + '/tt-again.png' });
  await a.hit('Encaisser'); await sleep(900); if (SHOT) await a.page.screenshot({ path: SHOT + '/tt-pay.png' }); await a.hit('Espèces'); await a.hit('.', { sel: '#bq-cash-ok' }); await next(a);
  const last = shop.sql("SELECT ref FROM sales WHERE COALESCE(channel, '') != 'refund' ORDER BY rowid DESC LIMIT 1")[0].ref;
  await a.page.evaluate(() => { const real = window.fetch; window.fetch = async (u, o) => { const r = await real(u, o); if (String(u).includes('/api/sale/refund') && o && o.method === 'POST') { window.fetch = real; throw new TypeError('réseau coupé'); } return r; }; });
  await back(a, last); await a.hit('.', { sel: '[data-mk-refund]' }); await sleep(2500);
  ok(await given(a) === 2150 && total() === 6450 && !!(await a.page.$('[data-mk-resume]')), 'a lost answer pays nothing and stays on the screen', [await given(a), total()]);
  if (SHOT) await a.page.screenshot({ path: SHOT + '/tt-resume.png' });
  await a.hit('.', { sel: '[data-mk-resume]' }); await sleep(2500);
  ok(await given(a) === 4300 && total() === 6450 && !(await a.page.$('[data-mk-resume]')), 'resumed, it is paid once and written once', [await given(a), total()]);

  await sleep(22000);   /* le temps que la caisse A relise les retours de l'autre */
  const da = await drawer(a), db = await drawer(b);
  ok(da === 321.5, 'drawer A: 300 + 43 + 21,50, less the two bottles it paid back', da);
  ok(db === 100 - cash, `drawer B gave the money back: ${100 - cash}`, db);
  const [sa, sb] = [await stock(a), await stock(b)], left = 12; ok(sa === left && sb === left, 'both tills hold the same stock: ' + left, [sa, sb]);
  ok(!a.errors.length && !b.errors.length, 'no error on either till', [a.errors, b.errors]);
} finally { await shop.stop(); }
console.log(bad ? '\n' + bad + ' échec(s), ' + n + ' ok' : '\n' + n + ' vérifications, tout est bon');
process.exit(bad ? 1 : 0);
