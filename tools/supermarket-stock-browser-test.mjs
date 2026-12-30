#!/usr/bin/env node
/* Kiwi · supermarket-stock-browser-test · l'inventaire d'un supermarché, en vrai.
 *
 * Le tableau de bord du propriétaire, une douchette, un vrai serveur :
 *   · la liste ne change rien ; la fiche dit « 3 → 6 », et le mouvement est noté ;
 *   · Réception : on scanne, on ajoute, les cartons se comptent d'un geste ;
 *   · un code inconnu se crée sur place, ou se rattache à un article déjà là ;
 *   · une réception commencée survit à un rechargement ;
 *   · Comptage : ce qui est compté remplace le stock, les écarts sont montrés avant ;
 *   · un retour remboursé à la caisse se lit « Remboursé » au tableau de bord.
 *   node tools/supermarket-stock-browser-test.mjs      (SHOT=dossier pour les images)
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
const OIL = ean('611100000001'), NEW = ean('611100000077'), MINT = ean('611100000088');
const flat = (s) => String(s || '').split(/\s+/).join(' ');

const shop = await openShop({ type: 'epicerie', plan: 'ultra', name: 'supermarket' });
try {
  const d = await shop.dashboard(null, 'desktop', { nav: 'inventory' }); await sleep(1000);
  /* Le nom d'un article peut venir de la base ouverte Open Food Facts : ici, rien ne sort de la machine. */
  const quiet = () => d.page.evaluate(() => {
    const real = window.fetch, none = () => new Response(JSON.stringify({ ok: true, found: false }), { headers: { 'Content-Type': 'application/json' } });
    window.fetch = (u, o) => (String((u && u.url) || u).includes('product-lookup') ? Promise.resolve(none()) : real(u, o));
  });
  await quiet();
  const shot = (x) => (SHOT ? d.page.screenshot({ path: SHOT + '/st-' + x + '.png' }) : null);
  const stock = () => d.page.evaluate(() => { const C = window.KiwiBoutiqueCatalog, o = {}; C.listProducts({}).forEach((p) => { o[p.name] = C.getProduct(p.id).stock; }); return o; });
  const scan = async (code, wait = 350) => { await scannerBurst(d.page, code); await sleep(wait); };
  await d.page.evaluate((oil) => {
    const C = window.KiwiBoutiqueCatalog;
    C.batch(() => {
      const cat = C.addCategory('Fruits et légumes'), epi = C.addCategory('Épicerie');
      const add = (o, stock, code) => { const p = C.addProduct({ kind: 'tu', ...o }), v = C.ensureVariant({ productId: p.id, colorId: 'unique', size: 'TU', stock }).variant; if (code) C.attachBarcode(v.id, code); };
      add({ name: 'Tomates', categoryId: cat.id, priceMAD: 8, cost: 5, soldBy: 'kg' }, 20);
      add({ name: 'Huile de table 1 L', categoryId: epi.id, priceMAD: 21.5, cost: 18 }, 12, oil);
      add({ name: 'Menthe', categoryId: cat.id, priceMAD: 2, cost: 1 }, 3);
    });
  }, OIL);
  await sleep(1800);

  await shot('1-list');
  const inList = await d.page.$$eval('.bqx-row', (a) => ({ n: a.length, touch: a.reduce((s, r) => s + r.querySelectorAll('button, input').length, 0) }));
  ok(inList.n >= 3 && inList.touch === 0, 'no stock button on the list', inList);
  const press = async (sign, times) => { for (let i = 0; i < times; i++) await d.hit('.', { sel: `[data-kbs-step="${sign}"]`, after: 120 }); };
  await d.hit('Menthe', { sel: '.bqx-row' }); await sleep(1200); await press('1', 4); await press('-1', 1); await sleep(300); await shot('1b-page');
  const says = flat(await d.page.$eval('[data-kbs-have]', (x) => x.textContent)); let st = await stock();
  ok(/^3 → 6/.test(says) && st.Menthe === 3, 'the page says « 3 → 6 » and nothing has moved yet', [says, st.Menthe]);
  await d.page.click('[data-kbs-save]'); await sleep(900); await press('-1', 1);
  const down = flat(await d.page.$eval('[data-kbs-have]', (x) => x.textContent)); ok(/^6 → 5/.test(down), 'down is said too', down);
  await d.page.click('[data-kbs-save]'); await sleep(900); await press('1', 1); await d.page.click('[data-kbs-save]'); await sleep(1500); await shot('1c-history');
  st = await stock(); ok(st.Menthe === 6, 'saved: 3, 6, 5, then 6', st);
  const hist = flat(await d.page.$eval('.mzs-hist', (x) => x.innerText)); ok(/3 → 6/.test(hist) && /6 → 5/.test(hist), 'the history keeps every change, before and after', hist);
  await d.page.keyboard.press('Escape'); await sleep(700);

  await d.hit('Réception', { sel: '[data-action="bqx-mk"]' }); await sleep(700);
  await scan(OIL); await scan(OIL); await d.hit('12', { sel: '.mks-chips button' }); await sleep(300);
  const q1 = await d.page.$eval('[data-mks-qty]', (x) => x.value); ok(q1 === '14', 'two scans and « +12 » make 14', q1);
  await scan(NEW, 1500); await shot('2-new');
  await d.page.click('[data-mks-f=name]'); await d.type('Eau minérale 1,5 L'); await d.page.click('[data-mks-f=price]'); await d.type('6'); await d.page.keyboard.press('Enter');
  await d.type('4,5'); await d.page.keyboard.press('Enter'); await d.type('24'); await d.page.keyboard.press('Enter'); await sleep(700); await shot('3-lines');
  const two = (await d.page.$$('[data-mks-qty]')).length; ok(two === 2, 'the new article joins the delivery, ready for the next scan', two);
  await scan(MINT, 1500);
  await d.page.click('[data-mks-f=name]'); await d.type('Menthe'); await sleep(600); await shot('4-attach');
  await d.hit('.', { sel: '[data-mks-toattach]' }); await sleep(500);   /* le nom déjà tapé cherche tout seul */
  await d.hit('Menthe', { sel: '[data-mks-att]', wait: 4000 }); await sleep(800); await shot('5-attached');
  const owner = await d.page.evaluate((c) => { const f = window.KiwiBoutiqueCatalog.findByBarcode(c); return f && f.product && f.product.name; }, MINT);
  ok(owner === 'Menthe', 'a printed code is attached to the article that was already there', owner);

  await d.page.reload({ waitUntil: 'domcontentloaded' });
  await d.page.waitForSelector('[data-kiwi-pin-input]', { timeout: 30000 }); await sleep(600);
  await d.page.evaluate(() => document.querySelector('[data-kiwi-pin-input]').focus());
  for (const k of shop.codes.owner) { await d.page.keyboard.press(k); await sleep(60); }
  await sleep(2500); await quiet(); await d.nav('inventory'); await sleep(1500); await shot('6-badge');
  await d.hit('Réception', { sel: '[data-action="bqx-mk"]' }); await sleep(900);
  const kept = await d.page.$$eval('[data-mks-qty]', (a) => a.map((x) => x.value)); ok(kept.includes('14') && kept.includes('24'), 'a reload keeps the delivery that was being scanned', kept);
  await d.hit('Ajouter au stock', { sel: '[data-mks-go]' }); await sleep(1200); await shot('7-done');
  st = await stock();
  ok(st['Huile de table 1 L'] === 26 && st['Eau minérale 1,5 L'] === 24 && st.Menthe === 7, 'the delivery goes in stock once', st);
  await d.hit('Fermer', { sel: '.mks-foot [data-mks-close]' }); await sleep(500);

  await d.hit('Comptage', { sel: '[data-action="bqx-mk"]' }); await sleep(600);
  await scan(OIL); await d.page.click('[data-mks-qty]'); await d.type('24'); await d.page.keyboard.press('Enter'); await sleep(300);
  await d.hit('écarts', { sel: '[data-mks-go]' }); await sleep(400); await shot('8-gaps');
  const gaps = flat(await d.page.$eval('.mks-gaps', (x) => x.innerText)); ok(/Huile.*26.*24.*2/.test(gaps), 'the gaps are shown before anything changes', gaps);
  st = await stock(); ok(st['Huile de table 1 L'] === 26, 'nothing has changed yet', st);
  await d.hit('Mettre', { sel: '[data-mks-apply]' }); await sleep(1000);
  st = await stock(); ok(st['Huile de table 1 L'] === 24, 'the count replaces the stock', st);
  await d.hit('Fermer', { sel: '.mks-foot [data-mks-close]' }).catch(() => {}); await sleep(2500);
  const water = (shop.catalogue().products || []).find((p) => /^Eau min/.test(p.name)) || {}; ok(/_[a-z0-9]{7}$/.test(water.id), 'an article made here carries an id no other shop can have', water.id);
  const saved = JSON.stringify(shop.catalogue() || {}); ok(saved.includes(NEW) && saved.includes(MINT), 'the server has the articles and their codes', saved.slice(0, 300));

  /* Une vente et un retour à la caisse, lus au tableau de bord. */
  const t = await shop.till(null, 'tablet', { who: 'owner', printer: true });
  await t.hit('^Ouvrir la caisse$'); await t.keys('200'); await t.hit('.', { sel: '[data-w=commit]' }); await sleep(2500);
  await scannerBurst(t.page, OIL); await sleep(700); await t.hit('Encaisser'); await t.hit('Espèces'); await t.hit('.', { sel: '#bq-cash-ok' }); await sleep(2500);
  await t.page.keyboard.press('Escape'); await t.hit('Nouvelle vente|Terminé|Nouveau ticket', { wait: 1500 }).catch(() => {}); await sleep(500);
  await t.hit('.', { sel: '[data-id=echanges]' }); await sleep(900); await t.hit('.', { sel: '[data-bq-pick]' });
  await t.hit('Changement', { sel: '[data-bq-motif]' }); await t.hit('.', { sel: '[data-mk-refund]' }); await sleep(3000);
  const back = shop.sql("SELECT amount_cents AS c FROM sales WHERE channel = 'refund'").map((r) => r.c).join(); ok(back === '-2150', 'the owner refunds without a second code', back);
  await d.nav('returns'); await sleep(3500); await shot('9-returns');
  const page = flat(await d.page.evaluate(() => (document.querySelector('.dash-genpage') || document.querySelector('main')).innerText));
  ok(/Huile de table 1 L.*21,50 MAD.*Remboursé/.test(page), 'the dashboard lists the refund', page.slice(0, 700));
  /* « Stock bas » et « Épuisés » se touchent et montrent ce qu'il faut racheter. */
  await t.page.evaluate(() => { const C = window.KiwiBoutiqueCatalog, cat = C.listCategories()[0]; [['Sel fin', 3], ['Levure', 0]].forEach(([name, stock]) => { const p = C.addProduct({ kind: 'tu', categoryId: cat.id, name, priceMAD: 3, cost: 2 }); C.ensureVariant({ productId: p.id, colorId: 'unique', size: 'TU', stock }); }); });
  await t.page.keyboard.press('Escape'); await t.hit('.', { sel: '[data-id=inventaire]' }); await sleep(1500);
  const names = () => t.page.$$eval('#pos-boutique .mki-row .bqi-info b', (l) => l.map((x) => x.textContent.trim()));
  const tile = async (i) => { const l = await t.page.$$('#pos-boutique .bqi-kpi'); await l[i].click(); await sleep(500); return names(); };
  const all = await names(), low = await tile(1), out = await tile(2), again = await tile(2);
  const said = await t.page.$$eval('#pos-boutique .bqi-kpi .v', (l) => l.map((x) => +x.textContent));
  ok(low.includes('Sel fin') && !low.includes('Levure') && low.length === said[1], '« Stock bas » shows only what runs low', [low, said]);
  ok(out.includes('Levure') && !out.includes('Sel fin') && out.length === said[2] && again.length === all.length, '« Épuisés » shows what is gone, a second tap shows everything', [out, said, again.length, all.length]);
  ok(!d.errors.length && !t.errors.length, 'no error on either page', [d.errors, t.errors]);
} finally { await shop.stop(); }
console.log(bad ? '\n' + bad + ' échec(s), ' + n + ' ok' : '\n' + n + ' vérifications, tout est bon');
process.exit(bad ? 1 : 0);
