#!/usr/bin/env node
/* Kiwi · supermarket-till-browser-test · la caisse d'un supermarché, en vrai.
 *
 * Un magasin « epicerie » appairé ouvre la caisse boutique en mode supermarché
 * (assets/pos-boutique/market.js, by-weight.js). Avec de vrais clics et un vrai
 * serveur :
 *   · un article touché part au ticket sans fiche ; « TU » ne s'écrit nulle part ;
 *   · un article au kilo se pèse, en grammes ou « pour 20 dirhams » ;
 *   · une étiquette de balance demande une fois comment la lire, puis s'en souvient ;
 *   · un code inconnu se crée en trois champs et part au ticket ;
 *   · la vente arrive au serveur en kilos, sous l'article vrai ; le stock baisse.
 *   · un retour rend l'argent (serveur, tiroir, Z) ; le périmé part en perte ;
 *   · une icône qui n'arrive pas (hors ligne) laisse sa place, jamais une image cassée.
 *   node tools/supermarket-till-browser-test.mjs      (SHOT=dossier pour les images)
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

const shop = await openShop({ type: 'epicerie', plan: 'ultra', name: 'supermarket' });
try {
  const d = await shop.till(null, 'tablet', { who: 'cashier', printer: true });
  const shot = (x) => (SHOT ? d.page.screenshot({ path: SHOT + '/mk-' + x + '.png' }) : null);
  const lines = () => d.page.$$eval('#bq-tk-lines .bq-line', (a) => a.map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
  const scan = async (code) => { await d.page.evaluate(() => document.activeElement && document.activeElement.blur()); await scannerBurst(d.page, code); await sleep(900); };
  const weight = async (keys) => { for (const k of keys) await d.hit('.', { sel: '[data-mk-key="' + k + '"]', after: 60 }); };
  await d.hit('^Ouvrir la caisse$'); await d.keys('300'); await d.hit('.', { sel: '[data-w=commit]' }); await sleep(1200);
  await d.page.evaluate((codes) => {
    const C = window.KiwiBoutiqueCatalog;
    C.batch(() => {
      const cat = C.addCategory('Fruits et légumes'), epi = C.addCategory('Épicerie');
      const add = (o, stock, code) => {
        const p = C.addProduct({ kind: 'tu', ...o });
        const v = C.ensureVariant({ productId: p.id, colorId: 'unique', size: 'TU', stock }).variant;
        if (code) C.attachBarcode(v.id, code);
      };
      add({ name: 'Tomates', categoryId: cat.id, priceMAD: 8, cost: 5, soldBy: 'kg' }, 20, codes.plu);
      add({ name: 'Huile de table 1 L', categoryId: epi.id, priceMAD: 21.5, cost: 18 }, 12, codes.oil);
      add({ name: 'Menthe', categoryId: cat.id, priceMAD: 2, cost: 1 }, 30);
    });
  }, { plu: '2100123', oil: ean('611100000001') });
  await sleep(1500); await shot('1-grid');
  const grid = await d.page.$$eval('.bq-card', (a) => a.map((x) => x.innerText.replace(/\s+/g, ' ')));
  ok(grid.some((x) => /Tomates.*8.*\/ kg/.test(x)), 'the card says the price per kilo', grid);
  ok((await d.page.$$eval('.bq-card img.mk-pic', (a) => a.filter((i) => i.naturalWidth > 0).length)) >= 3, 'groceries show a grocery photo');

  /* Deux articles emballés dont l'icône ne peut pas arriver : la photo du nom, sinon les initiales. */
  const cdp = await d.page.createCDPSession(); await cdp.send('Network.enable'); await cdp.send('Network.setBlockedURLs', { urls: ['*market-icons/*.webp*'] });
  const two = await d.page.evaluate(() => {
    const C = window.KiwiBoutiqueCatalog, ids = [];
    C.batch(() => { const cat = C.addCategory('Emballés'); [['Lait Centrale 1 L', '3017620429484'], ['Zyx Qor', '5449000000996']].forEach(([name, code]) => { const p = C.addProduct({ kind: 'tu', name, categoryId: cat.id, priceMAD: 9, cost: 7 }); C.attachBarcode(C.ensureVariant({ productId: p.id, colorId: 'unique', size: 'TU', stock: 5 }).variant.id, code); ids.push(p.id); }); });
    return ids.length;
  });
  await sleep(2500); await shot('1-offline');
  const seen = await d.page.$$eval('.bq-card', (a) => a.map((x) => { const i = x.querySelector('img'); return { t: x.innerText.replace(/\s+/g, ' '), img: i ? i.getAttribute('src') : '', broken: !!i && i.complete && !i.naturalWidth, ini: (x.querySelector('.mk-ini') || {}).textContent || '' }; }));
  ok(two === 2 && seen.length >= 5 && !seen.some((x) => x.broken), 'no broken picture when an icon cannot arrive', seen);
  ok(/stock-photos/.test((seen.find((x) => /Lait/.test(x.t)) || {}).img) && (seen.find((x) => /Zyx/.test(x.t)) || {}).ini === 'ZQ', 'the picture of its name takes its place, else its initials', seen);
  await cdp.send('Network.setBlockedURLs', { urls: [] }); await cdp.detach();

  await d.hit('Menthe', { sel: '.bq-card' });
  let l = await lines();
  ok(l.length === 1 && /Menthe/.test(l[0]) && !/\bTU\b/.test(l[0]), 'one tap puts the item on the ticket, without « TU »', l);
  await scan(ean('611100000001'));
  l = await lines(); ok(l.length === 2 && /Huile/.test(l.join()), 'a barcode puts the item on the ticket', l);

  await d.hit('Tomates', { sel: '.bq-card' }); await weight(['7', '5', '0']); await shot('2-weigh');
  const eq = await d.page.$eval('#mk-eq', (x) => x.textContent);
  ok(/0,750 kg · 6 MAD/.test(eq), '750 g of tomatoes at 8 is 6,00', eq);
  await d.hit('.', { sel: '#mk-add' });
  await d.hit('Tomates', { sel: '.bq-card' }); await d.hit('Montant', { sel: '[data-mk-mode]' });
  await d.hit('.', { sel: '[data-mk-set="20"]' }); await d.hit('.', { sel: '#mk-add' });
  l = await lines(); ok(/0,750 kg/.test(l.join()) && /2,500 kg.* 20 MAD/.test(l.join()), 'tomatoes for 20 dirhams weigh 2,500 kg', l);

  await scan(ean('210012300500')); await shot('3-scale');
  ok((await d.page.$$('[data-mk-scale]')).length === 2, 'the first scale label asks how to read it');
  await d.hit('.', { sel: '[data-mk-scale="weight"]' });
  await scan(ean('210012301200'));
  l = await lines(); ok(/0,500 kg/.test(l.join()) && /1,200 kg/.test(l.join()), 'the next one is read at once', l);

  await scan(ean('611100000002')); await shot('4-new');
  await d.page.click('#mk-name'); await d.type('Lait entier 1 L'); await d.page.click('#mk-price'); await d.type('9,5');
  await d.hit('Enregistrer et vendre', { sel: '#mk-save' }); await sleep(600);
  l = await lines(); ok(/Lait entier.*9,50/.test(l.join()), 'an unknown code is created and sold', l);

  const at = l.findIndex((x) => /0,750 kg/.test(x));
  await d.page.click('#bq-tk-lines [data-bq-line="' + at + '"] .bq-line-name'); await sleep(500);
  await weight(['1', ',', '5']); await d.hit('.', { sel: '#mk-add' });
  l = await lines(); ok(/1,500 kg.* 12 MAD/.test(l[at] || ''), 'touching a weighed line corrects the weight', l);
  await shot('5-ticket');

  await d.hit('Encaisser'); await sleep(900); await shot('6-pay');
  await d.hit('Espèces'); await sleep(700); await shot('7-cash');
  await d.hit('.', { sel: '#bq-cash-ok' }); await sleep(2500); await shot('8-paid');
  const paper = () => d.papers().then((p) => p.map((x) => x.text).join('\n'));
  await d.hit('Imprimer', { wait: 1500 }).catch(() => {}); await sleep(1500);
  const slip = await paper(); if (SHOT) console.log(slip);
  ok(/Tomates · 1,500 kg/.test(slip) && !/\bTU\b/.test(slip), 'the receipt names the weight and never « TU »');
  const sale = shop.sql('SELECT id, ref, amount_cents AS c, lines FROM sales ORDER BY ts DESC LIMIT 1')[0] || {};
  const kept = JSON.parse(sale.lines || '[]'), tom = kept.filter((x) => x.n === 'Tomates');
  ok(sale.c === 8460 - 600, 'the server has the exact amount', sale.c);
  ok(tom.length === 4 && tom.every((x) => x.u === 'kg' && /^prod/.test(x.i)) && Math.abs(tom.reduce((a, x) => a + x.q, 0) - 5.7) < 1e-9, 'the server keeps 5,700 kg of the real article', kept);
  const stock = () => d.page.evaluate(() => { const C = window.KiwiBoutiqueCatalog, o = {}; C.listProducts({}).forEach((p) => { o[p.name] = C.listVariants(p.id).reduce((a, v) => a + Number(v.ledgerStock ?? v.stock), 0); }); return o; });
  let st = await stock(); ok(st.Tomates === 14 && st.Menthe === 29 && st['Huile de table 1 L'] === 11, 'stock goes down, kilos included', st);

  await d.page.keyboard.press('Escape'); await sleep(400);
  await d.hit('Nouvelle vente|Terminé|Nouveau ticket', { wait: 2000 }).catch(() => {}); await sleep(600); await shot('9-after');
  /* Le retour : l'argent sort du tiroir, au serveur et au Z ; le périmé ne revient pas en rayon. */
  const text = (sel) => d.page.$eval(sel, (x) => x.innerText.replace(/\s+/g, ' '));
  /* Le code du responsable, tapé sur le pavé d'accord (il n'est jamais écrit). */
  const approve = async () => { for (const k of shop.codes.manager) {
    const at = await d.page.evaluate((x) => { for (const p of document.querySelectorAll('k-pin-pad')) { const b = p.shadowRoot && p.shadowRoot.querySelector('[data-key="' + x + '"]'), r = b && b.getBoundingClientRect(); if (r && r.width) return [r.x + r.width / 2, r.y + r.height / 2]; } return null; }, k);
    if (!at) throw new Error('pavé du responsable absent'); await d.page.mouse.click(at[0], at[1]); await sleep(120); } };
  const refunds = () => shop.sql("SELECT amount_cents AS c, method FROM sales WHERE channel = 'refund' ORDER BY ts, rowid");
  await d.hit('.', { sel: '[data-id=echanges]' }); await sleep(1200); await shot('10-returns');
  const at2 = (name, q) => kept.findIndex((x) => x.n === name && (q == null || x.q === q));
  const pick = async (i) => { await d.hit('.', { sel: '[data-bq-pick="' + sale.ref + ':' + i + '"]' }); await sleep(600); };
  await pick(at2('Tomates', 2.5)); await d.hit('Abîmé', { sel: '[data-bq-motif]' }); await sleep(400); await shot('11-pick');
  let card = await text('.bq-ret-inner');
  ok(/Périmé/.test(card) && /Non repris/.test(card) && /part en perte/.test(card) && /Rendre l’argent · 20 MAD/.test(card) && !/avoir/i.test(card), 'a supermarket gives money back, says « Non repris » and where the item goes', card);
  await d.hit('.', { sel: '[data-mk-refund]' }); await sleep(900); await shot('12-approve'); await approve(); await sleep(2500); await shot('13-refunded');
  let rf = refunds(); ok(rf.length === 1 && rf[0].c === -2000 && rf[0].method === 'cash', 'the server has the refund, 20,00 in cash', rf);
  const [aud] = shop.sql("SELECT impact, actor FROM sale_audit WHERE action = 'refund'"), named = aud && JSON.parse(aud.impact).refundedLines;
  ok(aud && named && named[0].n === 'Tomates' && named[0].q === 2.5, 'the audit names the real article and who approved', aud);
  st = await stock(); ok(st.Tomates === 14, 'spoiled goods do not go back on the shelf', st);
  await pick(at2('Huile de table 1 L')); await d.hit("Erreur d.achat", { sel: '[data-bq-motif]' }); await d.hit('.', { sel: '[data-mk-refund]' }); await sleep(900); await approve(); await sleep(2500);
  rf = refunds(); st = await stock(); ok(rf.length === 2 && rf[1].c === -2150 && st['Huile de table 1 L'] === 12, 'a mistake goes back in stock and the money leaves', [rf, st]);
  const milk0 = (await stock())['Lait entier 1 L'];
  await pick(at2('Lait entier 1 L')); await d.hit('Périmé', { sel: '[data-bq-motif]' }); await d.hit('.', { sel: '[data-mk-swap]' }); await sleep(1500);
  st = await stock(); ok(refunds().length === 2 && st['Lait entier 1 L'] === milk0 - 1, 'the same one in good condition: no money, one less in stock', [milk0, st]);
  await d.page.reload({ waitUntil: 'domcontentloaded' }); await d.code(); await d.ready(); await sleep(1500);
  await d.hit('^Plus$'); await sleep(600);
  await d.until(() => { let hit = null; (function walk(r) { for (const e of r.querySelectorAll('*')) { if (e.matches('[data-id="act:5"]')) hit = e; if (e.shadowRoot) walk(e.shadowRoot); } })(document); if (hit) hit.scrollIntoView({ block: 'center' }); return !!hit; });
  await d.hit('.', { sel: '[data-id="act:5"]' });
  await d.until(() => document.querySelector('k-sheet[open] k-cash-count')?.count); await sleep(600); await shot('14-close');
  const count = await d.page.evaluate(() => document.querySelector('k-cash-count').count);
  ok(count.opening === 300 && count.cashSales === 37.1, 'after a reload the drawer expects 300 + 78,60 − 41,50 = 337,10', count);
  await d.keys('337,1'); await d.hit('.', { sel: '[data-w=commit]' });
  ok(await d.until(() => document.querySelector('k-sheet[open] .k-z')), 'the Z opens'); await sleep(500); await shot('15-z');
  const z = await text('.k-z');
  ok(/Espèces 37,10/.test(z) && /41,50 MAD \(2\)/.test(z) && /Articles vendus 7\b/.test(z), 'the Z names the refunds, takes 37,10 and sells 7 articles', z);
  const [cl] = shop.sql("SELECT expected_cents e, counted_cents c, gap_cents g FROM cash_session_events WHERE event_type = 'close'");
  ok(cl && cl.e === 33710 && cl.g === 0, 'the closing on the server has no gap', cl);
  ok(!d.errors.length, 'no error on the page', d.errors);
} finally { await shop.stop(); }
console.log(bad ? '\n' + bad + ' échec(s), ' + n + ' ok' : '\n' + n + ' vérifications, tout est bon');
process.exit(bad ? 1 : 0);
