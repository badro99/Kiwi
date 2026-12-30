#!/usr/bin/env node
/* Kiwi · supermarket-clients-browser-test · les clients d'un supermarché, en vrai.
 *
 *   · un client créé au comptoir en deux champs, attaché au ticket ;
 *   · tout le ticket « sur le compte » : rien au tiroir, une dette au serveur,
 *     le même montant dans le carnet du tableau de bord ;
 *   · le client règle sa dette à la caisse : elle s'éteint des deux côtés ;
 *   · une promotion sur un article au poids : la pesée, sa correction et le
 *     ticket disent le même prix ;
 *   · l'écran « Vendus » est au menu et range les kilos à part des pièces ;
 *   · nulle part la caisse n'écrit « cliente ».
 *   node tools/supermarket-clients-browser-test.mjs      (SHOT=dossier pour les images)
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
const flat = (s) => String(s || '').split(/\s+/).join(' ');
const shop = await openShop({ type: 'epicerie', plan: 'ultra', name: 'supermarket' });
try {
  const t = await shop.till(null, 'tablet', { who: 'owner', printer: true });
  const shot = (x, p = t.page) => (SHOT ? p.screenshot({ path: SHOT + '/cl-' + x + '.png' }) : null);
  const seen = () => t.page.evaluate(() => document.body.innerText);
  const feminine = []; const listen = async (where) => { const m = (await seen()).match(/[^\n]*\bclientes?\b[^\n]*/gi); if (m) feminine.push([where, ...m.slice(0, 3)]); };
  await t.hit('^Ouvrir la caisse$'); await t.keys('200'); await t.hit('.', { sel: '[data-w=commit]' }); await sleep(1500);
  await t.page.evaluate((oil) => {
    const C = window.KiwiBoutiqueCatalog;
    C.batch(() => {
      const cat = C.addCategory('Fruits et légumes'), epi = C.addCategory('Épicerie');
      const add = (o, stock, code) => { const p = C.addProduct({ kind: 'tu', ...o }), v = C.ensureVariant({ productId: p.id, colorId: 'unique', size: 'TU', stock }).variant; if (code) C.attachBarcode(v.id, code); };
      add({ name: 'Tomates', categoryId: cat.id, priceMAD: 8, cost: 5, soldBy: 'kg' }, 20);
      add({ name: 'Huile de table 1 L', categoryId: epi.id, priceMAD: 21.5, cost: 18 }, 12, oil);
    });
  }, OIL);
  await sleep(2500);

  await scannerBurst(t.page, OIL); await scannerBurst(t.page, OIL); await sleep(500); await shot('1-ticket'); await listen('ticket');
  await t.tap('[data-bq-tk-act=client]'); await sleep(500); await shot('2-picker'); await listen('picker');
  await t.hit('.', { sel: '#bq-cl-new' }); await sleep(400); await t.page.click('#bq-cl-name'); await t.type('Hassan Idrissi'); await t.page.click('#bq-cl-tel'); await t.type('0612345678'); await shot('3-new'); await listen('new');
  await t.hit('.', { sel: '#bq-cl-create' }); await sleep(900); await shot('4-attached'); await listen('attached');
  await t.hit('Encaisser'); await sleep(500); await shot('5-pay'); await listen('pay');
  await t.hit('Compte client', { sel: '[data-bq-m="compte"]' }); await sleep(500); await shot('6-account'); await listen('account');
  await t.hit('.', { sel: '[data-acct-ok]' }); await sleep(3500); await shot('7-done'); await listen('done');
  await t.hit('^Sans date$', { wait: 4000 }); await sleep(800);
  const note = shop.sql("SELECT total_cents AS c, kind FROM retail_balances")[0] || {}, zero = shop.sql('SELECT amount_cents AS c, method AS m FROM sales')[0] || {};
  ok(note.c === 4300 && note.kind === 'credit' && zero.c === 0 && zero.m === 'compte', 'the ticket is a debt of 43,00 and no money came in', [note, zero]);

  const d = await shop.dashboard(null, 'desktop', { nav: 'credit' }); await sleep(2000);
  const pageOf = async () => flat(await d.page.evaluate(() => (document.querySelector('.dash-genpage') || document.querySelector('main')).innerText));
  await d.hit('Tous les débiteurs'); await sleep(700); await shot('8-book', d.page);
  let book = await pageOf(); ok(/Hassan Idrissi/.test(book) && /43 ?MAD/.test(book), 'the dashboard book names him and the 43 MAD', book.slice(0, 500));

  /* Il revient payer. */
  await t.hit('^Plus$'); await sleep(700); await shot('9-plus'); await listen('plus');
  await t.hit('Crédit clients'); await sleep(1800); await listen('carnet');
  await t.tap('.krb-card'); await sleep(500); await listen('carnet-client'); await shot('10-debt');
  await t.tap('.krb-pay input'); await t.type('20');   /* le montant tapé remplace le montant proposé */ await sleep(300); await t.tap('.krb-go'); await sleep(900); await shot('11-settle'); await listen('settle');
  await t.hit('Espèces'); await sleep(500); await t.hit('.', { sel: '#bq-cash-ok' }); await sleep(3500); await shot('12-settled');
  const paid = shop.sql("SELECT amount_cents AS c, method AS m FROM sales WHERE amount_cents <> 0"); ok(paid.length === 1 && paid[0].c === 2000, 'he pays 20: the money comes in today, once', paid);
  await d.hit('Actualiser'); await sleep(1500); book = await pageOf(); ok(/Hassan Idrissi/.test(book) && /23 ?MAD/.test(book) && !/43 ?MAD/.test(book), 'the dashboard book now says 23 MAD', book.slice(0, 500));

  /* Une promotion sur les tomates : 8 MAD le kilo, 25 % de moins, donc 6. */
  await t.page.keyboard.press('Escape'); await sleep(400);
  await t.page.evaluate(() => { const C = window.KiwiBoutiqueCatalog, p = C.listProducts({}).find((x) => x.name === 'Tomates'); window.KiwiPromos.save({ name: 'Tomates en promo', badge: '-25%', kind: 'percent', value: 25, scope: { type: 'produits', ids: [p.id] } }); });
  await t.hit('.', { sel: '[data-id=vente]' }); await sleep(900);
  await t.hit('Tomates', { sel: '[data-bq-item]' }); await sleep(500);
  const sheet = () => t.page.evaluate(() => document.querySelector('.mk-box').innerText.replace(/\s+/g, ' '));
  let w = await sheet(); ok(/6 MAD \/ kg/.test(w), 'the weighing shows the promotion price', w);
  await t.hit('.', { sel: '[data-mk-set="2000"]' }); await t.hit('.', { sel: '#mk-add' }); await sleep(700);
  const total = async () => flat(await t.page.evaluate(() => window.KiwiPOS?.boutique?.total?.() || document.querySelector('#bq-tk-lines, .bq-ticket')?.innerText || ''));
  console.log('ticket', await total()); await shot('13-promo');
  await t.hit('Tomates', { sel: '#bq-tk-lines .bq-line, .bq-ticket .bq-line' }).catch((e) => console.log(e.message)); await sleep(600); w = await sheet().catch(() => ''); ok(/6 MAD \/ kg/.test(w), 'correcting the weight keeps that price', w); await shot('14-edit');
  await t.hit('.', { sel: '[data-mk-set="1000"]' }); await t.hit('.', { sel: '#mk-add' }); await sleep(600);
  await t.hit('Encaisser'); await t.hit('Espèces'); await t.hit('.', { sel: '#bq-cash-ok' }); await sleep(3000);
  const last = shop.sql("SELECT amount_cents AS c FROM sales ORDER BY rowid DESC LIMIT 1")[0]; ok(last && last.c === 600, 'one kilo in promotion is charged 6,00', last);
  await t.page.keyboard.press('Escape'); await t.hit('Nouvelle vente|Terminé|Nouveau ticket', { wait: 1500 }).catch(() => {});

  await d.nav('sold'); await d.until(() => /Tomates/.test((document.querySelector('.dash-genpage') || document.body).innerText), null, 25000); await shot('15-sold', d.page); const soldPage = await pageOf();
  ok(/Tomates \(kg\)/.test(soldPage) && /Huile de table 1 L/.test(soldPage), '« Vendus » is in the menu and keeps kilos apart', soldPage.slice(0, 700));
  ok(!feminine.length, 'the till never says « cliente »', feminine);
  ok(!d.errors.length && !t.errors.length, 'no error on either page', [d.errors, t.errors]);
} finally { await shop.stop(); }
console.log(bad ? '\n' + bad + ' échec(s), ' + n + ' ok' : '\n' + n + ' vérifications, tout est bon');
process.exit(bad ? 1 : 0);
