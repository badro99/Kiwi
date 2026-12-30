#!/usr/bin/env node
/* Kiwi · supermarket-counter-browser-test · ce qui a cloché au premier essai en
 * vrai de la caisse d'un supermarché (30 décembre 2026).
 *
 *   · un billet touché remplace le compte juste, « +50 » sur 42,30 rend 7,70 ;
 *   · le prix sans étiquette se tape avec des centimes ;
 *   · une pesée ne fait jamais sonner « stock bas » ;
 *   · le nom d'un code inconnu se demande au serveur même si le tableau de bord
 *     de ce navigateur attend son code ;
 *   · « Vendus » compte une fois un crédit réglé, et dit les kilos ;
 *   · la page des crédits se met à jour seule après un paiement ;
 *   · un ticket porté sur le compte se réimprime ;
 *   · nulle part « TU » dans les mouvements ;
 *   · deux échanges de la même ligne sortent deux pièces, au serveur aussi.
 *   node tools/supermarket-counter-browser-test.mjs      (SHOT=dossier pour les images)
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
  const shot = (x) => (SHOT ? t.page.screenshot({ path: SHOT + '/ct-' + x + '.png' }) : null);
  const text = async (sel) => flat(await t.page.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.offsetParent !== null).map((e) => e.innerText).join(' | '), sel));
  const cash = async () => { await t.hit('Espèces'); await sleep(400); };
  const next = async () => { await t.page.keyboard.press('Escape'); await sleep(300); await t.hit('Nouvelle vente|Terminé|Nouveau ticket', { wait: 1500 }).catch(() => {}); await sleep(400); };
  const view = async (id) => { await t.hit('.', { sel: '[data-id=' + id + ']' }); await sleep(900); };
  const stock = () => t.page.evaluate(() => { const C = window.KiwiBoutiqueCatalog, o = {}; C.listProducts({}).forEach((p) => { o[p.name] = C.listVariants(p.id).reduce((a, v) => a + Number(v.ledgerStock ?? v.stock), 0); }); return o; });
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

  /* Trois huiles et deux kilos de tomates : 64,50 + 16 = 80,50. */
  await t.hit('Tomates', { sel: '[data-bq-item]' }); await sleep(400); await t.hit('.', { sel: '[data-mk-set="2000"]' }); await t.hit('.', { sel: '#mk-add' }); await sleep(300);
  await scannerBurst(t.page, OIL); await scannerBurst(t.page, OIL); await scannerBurst(t.page, OIL); await sleep(500);
  ok(!(await text('.bq-nav-badge, #bq-inv-badge')).match(/[1-9]/), 'a weighing rings no low-stock alert', await text('.bq-nav-badge, #bq-inv-badge'));
  await t.hit('Encaisser'); await cash();
  await t.hit('.', { sel: '.cash-preset[data-add="100"]' }); await sleep(200); await shot('1-note');
  ok(/19,50/.test(await text('#bq-cash-rendu')), 'a 100 note on 80,50 gives 19,50 back', await text('#bq-cash-rendu'));
  await t.hit('.', { sel: '.cash-preset[data-add="20"]' }); await sleep(200);
  ok(/39,50/.test(await text('#bq-cash-rendu')), 'one more note adds up', await text('#bq-cash-rendu'));
  await t.hit('.', { sel: '#bq-cash-ok' }); await sleep(2500); await next();
  const [first] = shop.sql('SELECT ref, amount_cents AS c FROM sales ORDER BY rowid DESC LIMIT 1');
  ok(first.c === 8050, 'the server has 80,50, not the notes', first);

  /* Sans étiquette, avec des centimes. */
  await t.hit('Sans étiquette', { sel: '#bq-sell-odd' }); await sleep(400);
  for (const k of ['7', ',', '5']) await t.hit('.', { sel: '[data-odd-key="' + k + '"]' });
  await shot('2-odd'); ok(/7,50/.test(await text('#odd-add')), 'an item with no label can cost 7,50', await text('#odd-add'));
  await t.hit('.', { sel: '#odd-add' }); await sleep(400);

  /* Le tout sur le compte d'un client, puis il en règle une part. */
  await t.tap('[data-bq-tk-act=client]'); await sleep(500); await t.hit('.', { sel: '#bq-cl-new' }); await sleep(400);
  await t.page.click('#bq-cl-name'); await t.type('Hassan Idrissi'); await t.page.click('#bq-cl-tel'); await t.type('0612345678'); await t.hit('.', { sel: '#bq-cl-create' }); await sleep(900);
  await t.hit('Encaisser'); await sleep(400); await t.hit('Compte client', { sel: '[data-bq-m="compte"]' }); await sleep(400); await t.hit('.', { sel: '[data-acct-ok]' }); await sleep(3000);
  await t.hit('^Sans date$', { wait: 4000 }); await sleep(600); await next();
  const [debt] = shop.sql('SELECT ref, amount_cents AS c, method AS m FROM sales ORDER BY rowid DESC LIMIT 1');
  ok(debt.c === 0 && debt.m === 'compte', 'the second ticket is on account, nothing came in', debt);
  await t.hit('^Plus$'); await sleep(600); await t.hit('Crédit clients'); await sleep(1500); await t.tap('.krb-card'); await sleep(500);
  ok(/7,50 MAD/.test(await text('.kiwi-retail-balances')) && !/7\.50/.test(await text('.kiwi-retail-balances')), 'the credit page writes 7,50', await text('.kiwi-retail-balances'));
  await t.tap('.krb-pay input'); await t.type('5'); await sleep(300); await t.tap('.krb-go'); await sleep(800); await cash(); await t.hit('.', { sel: '#bq-cash-ok' }); await sleep(1200);
  await t.page.keyboard.press('Escape'); await t.hit('Terminé|Fermer', { wait: 1200 }).catch(() => {});
  const fresh = await t.until(() => { const e = document.querySelector('.kiwi-retail-balances'), s = e ? e.innerText : ''; return /2,50/.test(s) && !/attente/.test(s) && /2,50/.test((e.querySelector('[data-krb-total]') || {}).innerText || ''); }, null, 15000).catch(() => false);
  await shot('3-credit'); ok(fresh, 'after a payment the page updates by itself, total included', await text('.kiwi-retail-balances'));

  await t.hit('^Plus$'); await sleep(600); await t.hit('^Vendus$'); await sleep(3500); await shot('4-sold');
  const sold = await text('.ksold');
  ok(/85,50/.test(sold) && !/90,50/.test(sold), '« Vendus » counts 80,50 + 5 paid on the credit, once', sold.slice(0, 500));
  ok(/Tomates[^|]*?2 kg/.test(sold), '« Vendus » says 2 kg of tomatoes', sold.slice(0, 900));

  await t.hit('^Plus$'); await sleep(600); await t.hit('^Réimprimer'); await sleep(1200); await shot('5-reprint');
  const list = await text('.kx-rp-row');
  ok(new RegExp('compte[^|]*' + debt.ref + '\\b[^|]*7,50', 'i').test(list), 'the ticket on account is in the reprint list', list);
  await t.page.keyboard.press('Escape'); await sleep(500);

  /* Deux échanges de la même ligne : deux pièces en moins, ici et au serveur. */
  await view('echanges');
  const at = await t.page.evaluate((ref) => { const b = [...document.querySelectorAll('[data-bq-pick^="' + ref + ':"]')].find((e) => /Huile/.test(e.innerText)); return b && b.dataset.bqPick; }, first.ref);
  const oil = async () => (await stock())['Huile de table 1 L'], ledger = () => shop.sql("SELECT SUM(qty_milli) AS q FROM inventory_movements WHERE item_id = (SELECT item_id FROM inventory_movements WHERE qty_milli = -3000 LIMIT 1)")[0].q;
  const before = await oil(), srv = ledger();
  for (let i = 0; i < 2; i++) {
    await t.hit('.', { sel: '[data-bq-pick="' + at + '"]' }); await sleep(500);
    if (!i) await shot('6-swap');
    await t.hit('Périmé', { sel: '[data-bq-motif]' }); await sleep(300); await t.hit('.', { sel: '[data-mk-swap]' }); await sleep(2500);
  }
  ok(await oil() === before - 2, 'two swaps of the same line take two from the shelf', [before, await oil()]);
  await t.until(() => true); await sleep(2500);
  ok(ledger() === srv - 2000, 'and two at the server', [srv, ledger()]);
  ok(shop.sql("SELECT COUNT(*) AS n FROM sales WHERE channel = 'refund'")[0].n === 0, 'a swap moves no money');

  /* Payé en partie en espèces, en partie sur le compte : pas d'argent rendu. */
  const mixed = await t.page.evaluate(async () => {
    const M = await import('/assets/pos-boutique/market-refund.js');
    const sale = { id: 'X', total: 30, parts: [{ m: 'espèces', amount: 10 }, { m: 'compte', amount: 20 }] }, p = M.planRefund(sale, 3000, 'cash');
    return { left: p.leftCents, whole: M.planRefund({ parts: [{ m: 'espèces', amount: 30 }] }, 3000, 'cash').leftCents, none: M.canRefund({ parts: [{ m: 'compte', amount: 30 }] }) };
  });
  ok(mixed.left === 2000 && !mixed.whole && mixed.none === false, 'the part on account is never given back in cash', mixed);

  await view('stock').catch(() => view('inventaire')); await t.hit('.', { sel: '#bqi-moves' }); await sleep(1500); await shot('7-moves');
  ok(!/\bTU\b/.test(await text('.bsm-recent')), 'the last movements never say « TU »', await text('.bsm-recent'));
  await t.hit('Historique'); await sleep(1500); await shot('8-history');
  const hist = await text('.bqm-mut, table'); ok(/Huile de table 1 L/.test(hist) && !/\bTU\b/.test(hist), 'nor does the history', hist.slice(0, 400));

  /* Le navigateur porte la session du patron, verrouillée : la caisse demande quand même le nom. */
  const m = await import('../functions/_middleware.js'), l = await import('../functions/auth/_dashboard-lock.js');
  ok(m.TILL_PATHS.has('/api/product-lookup') && l.lockedMayPass('/api/product-lookup', m.TILL_PATHS), 'the name of a barcode is served to a paired till, dashboard locked or not');
  ok(!t.errors.length, 'no error on the page', t.errors);
} finally { await shop.stop(); }
console.log(bad ? '\n' + bad + ' échec(s), ' + n + ' ok' : '\n' + n + ' vérifications, tout est bon');
process.exit(bad ? 1 : 0);
