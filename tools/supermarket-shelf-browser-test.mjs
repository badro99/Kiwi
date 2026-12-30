#!/usr/bin/env node
/* Kiwi · supermarket-shelf-browser-test · rayons, sous-catégories, fournisseurs.
 *
 * Propriétaire, 30 déc. 2026 : « j'ai les boissons, je veux l'eau, le cola… » et
 * « où est le fournisseur sur la fiche, au tableau de bord et à la caisse ? ».
 * De vrais clics, un vrai serveur :
 *   · dashboard : la fiche demande et montre les trois ; la page des rayons ;
 *     plusieurs articles rangés d'un coup ; réception d'un fournisseur ;
 *   · till : inventaire, fiche, vente par sous-catégorie, réception puis
 *     paiement ; une promotion sur « Boissons » couvre l'eau ;
 *   · import : le modèle, l'import, l'export relu sans rien doubler ;
 *   · boutique : une boutique de vêtements ne voit rien de tout cela.
 *   node tools/supermarket-shelf-browser-test.mjs [dashboard|till|import|boutique]
 *   (sans argument : les quatre, à la suite ; SHOT=dossier pour les images) */
import { readFileSync } from 'node:fs';
import { openShop, sleep } from './shop-world.mjs';
import { scannerBurst } from './scanner-burst.mjs';

const SHOT = process.env.SHOT || '', only = process.argv[2] || '';
let n = 0, bad = 0;
const ok = (cond, msg, detail) => {
  if (cond) { n++; console.log('  ✓ ' + msg); return; }
  bad++; console.log('  ✗ ' + msg + (detail === undefined ? '' : ' · ' + JSON.stringify(detail)));
};
const ean = (b) => { let s = 0; for (let i = 0; i < 12; i++) s += +b[i] * (i % 2 ? 3 : 1); return b + ((10 - (s % 10)) % 10); };
const WATER = ean('611100000001'), COLA = ean('611100000002'), OIL = ean('611100000003'), NEW = ean('611100000077');
const flat = (s) => String(s || '').split(/\s+/).join(' ').trim();
const text = (p, sel) => p.$eval(sel, (x) => x.innerText).then(flat).catch(() => '');
const quiet = (p) => p.evaluate(() => {
  const real = window.fetch, none = () => new Response(JSON.stringify({ ok: true, found: false }), { headers: { 'Content-Type': 'application/json' } });
  window.fetch = (u, o) => (String((u && u.url) || u).includes('product-lookup') ? Promise.resolve(none()) : real(u, o));
});
const seed = (p, codes) => p.evaluate((c) => {
  const C = window.KiwiBoutiqueCatalog;
  C.batch(() => {
    const drinks = C.addCategory('Boissons'), dry = C.addCategory('Épicerie');
    const add = (o, stock, code) => { const x = C.addProduct({ kind: 'tu', ...o }), v = C.ensureVariant({ productId: x.id, colorId: 'unique', size: 'TU', stock }).variant; C.attachBarcode(v.id, code); };
    add({ name: 'Sidi Ali 1.5 L', categoryId: drinks.id, priceMAD: 6, cost: 4.5 }, 10, c[0]);
    add({ name: 'Coca-Cola 1 L', categoryId: drinks.id, priceMAD: 9, cost: 7 }, 10, c[1]);
    add({ name: 'Huile 1 L', categoryId: dry.id, priceMAD: 21, cost: 18 }, 10, c[2]);
  });
}, codes);
const pick = async (p, sel, label) => {
  const v = await p.$eval(sel, (s, l) => { const o = [...s.options].find((x) => x.textContent.trim() === l); return o ? o.value : null; }, label);
  if (v == null) throw new Error('no option ' + label + ' in ' + sel);
  await p.select(sel, v); await sleep(200);
};
const shelf = (p) => p.evaluate(() => {
  const C = window.KiwiBoutiqueCatalog, S = window.KiwiProcurement.store.get().suppliers || [], cats = C.listCategories(), o = {};
  C.listProducts({}).forEach((x) => { const c = cats.find((k) => k.id === x.categoryId), up = c && cats.find((k) => k.id === c.parentId); o[x.name] = [(up ? up.name + ' > ' : '') + (c ? c.name : ''), (S.find((s) => s.id === x.supplierId) || {}).name || '']; });
  return o;
});

async function dashboard() {
  console.log('— tableau de bord');
  const shop = await openShop({ type: 'epicerie', plan: 'ultra', name: 'supermarket' });
  try {
    const d = await shop.dashboard(null, 'desktop', { nav: 'inventory' }), p = d.page; await sleep(1000); await quiet(p); await seed(p, [WATER, COLA, OIL]); await sleep(1500);
    const shot = (x) => (SHOT ? p.screenshot({ path: SHOT + '/sh-d-' + x + '.png' }) : null);
    await d.hit('Sidi Ali', { sel: '.bqx-row' }); await sleep(1200);
    let facts = await text(p, '[data-msf-facts]'); await shot('1-card');
    ok(/Rayon Boissons/.test(facts) && /Fournisseur Non renseigné/.test(facts), 'the product page shows aisle, subcategory and supplier, and says what is missing', facts);
    await d.hit('Choisir', { sel: '.msf-go' }); await sleep(1200);
    await pick(p, '[data-msf-sub]', 'Eau'); await pick(p, '[data-msf-sup]', 'Nouveau fournisseur…');
    await p.click('[data-msf-newsup]'); await d.type('Oulmès'); await shot('2-form');
    await d.hit('Enregistrer', { sel: '[data-action="bqx-prod-edit-save"]' }); await sleep(1500);
    let s = await shelf(p); ok(s['Sidi Ali 1.5 L'].join() === 'Boissons > Eau,Oulmès', 'subcategory and supplier are created from the form and saved on the item', s);
    await p.keyboard.press('Escape'); await sleep(600);
    ok(/Boissons › Eau · Oulmès/.test(await text(p, '.bqx-inv')), 'the list says where it is and who delivers it');

    await d.hit('Nouveau produit', { sel: '[data-action="bqx-new"]' }).catch(() => d.hit('Nouvel article|Nouveau', { sel: '[data-action="bqx-new"]' })); await sleep(1200);
    await p.click('[data-bqx-name]').catch(() => {}); await d.type('Danone fraise');
    await p.click('[data-bqx-price]'); await d.type('3'); await p.click('[data-bqx-cost]'); await d.type('2,2');
    await pick(p, '[data-msf-aisle]', 'Produits laitiers'); await pick(p, '[data-msf-sub]', 'Yaourts et desserts'); await pick(p, '[data-msf-sup]', 'Oulmès'); await shot('3-new');
    await d.hit('.', { sel: '[data-action="bqx-new-save"]' }); await sleep(1500); await shot('3b-saved');
    s = await shelf(p); ok((s['Danone fraise'] || []).join() === 'Produits laitiers > Yaourts et desserts,Oulmès', 'a new item is born in its subcategory, with its supplier', s);
    await p.keyboard.press('Escape'); await sleep(600);

    await d.hit('^Boissons', { sel: '[data-action="bqx-filter"]' }); await sleep(600); await shot('4-pills');
    const rows = () => p.$$eval('.bqx-row', (a) => a.length);
    const both = await rows(), row2 = await text(p, '.bqx-subcats');
    await d.hit('^Eau', { sel: '.bqx-subcats [data-action="bqx-filter"]' }); await sleep(600);
    ok(both === 2 && (await rows()) === 1 && /Tout 2/.test(row2) && /Eau 1/.test(row2), '« Boissons » shows its whole family, then its subcategories', [both, row2]);
    await d.hit('^Tous|^Tout', { sel: '.bqx-cats [data-arg="all"]' }); await sleep(500);
    await p.click('[data-bqx-search]'); await d.type('oulmes'); await sleep(900);
    ok((await rows()) === (s['Danone fraise'] ? 2 : 1), 'the search finds a supplier’s items', await rows());
    await p.$eval('[data-bqx-search]', (i) => { i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(800);

    /* Plusieurs articles à la fois. */
    await p.evaluate(() => window.Kiwi.handlers['bqx-sel-mode']()); await sleep(500);
    await d.hit('Coca', { sel: '.bqx-row' }); await sleep(300);
    await p.evaluate(() => document.querySelector('[data-action="bqx-sel-cat"], [data-action="bqx-bulk-cat"], [data-action="bqx-sel-move"]').click()); await sleep(900);
    await pick(p, '[data-msf-bulk] [data-msf-aisle]', 'Boissons'); await pick(p, '[data-msf-bulk] [data-msf-sub]', 'Colas et sodas'); await shot('5-bulk');
    await d.hit('.', { sel: '[data-msf-bulk-ok]' }); await sleep(1200);
    s = await shelf(p); ok(s['Coca-Cola 1 L'].join() === 'Boissons > Colas et sodas,', 'several items move together, and what was not chosen does not change', s);

    /* La page des rayons. */
    await d.nav('categories'); await sleep(1500); await shot('6-aisles');
    const cards = await p.$$eval('.bqcv-card', (a) => a.map((x) => x.innerText.replace(/\s+/g, ' ')));
    const tops = await p.evaluate(() => window.KiwiBoutiqueCatalog.listCategories().filter((c) => !c.parentId).length); ok(cards.length === tops && !cards.some((x) => /^E? ?Eau/.test(x)), 'one card per aisle', cards);
    await p.evaluate(() => { const c = [...document.querySelectorAll('.bqcv-card')].find((x) => /Boissons/.test(x.innerText) || [...x.querySelectorAll('input')].some((i) => i.value === 'Boissons')); c.querySelector('[data-action="bqx-sub-new"]').click(); }); await sleep(800); await shot('7-sub-new');
    await d.hit('^Jus$', { sel: '[data-mkd-use]' }); await sleep(900);
    ok(await p.evaluate(() => { const l = window.KiwiBoutiqueCatalog.listCategories(), j = l.find((c) => c.name === 'Jus'); return !!j && l.find((c) => c.id === j.parentId).name === 'Boissons'; }), 'a usual subcategory is added in one tap');
    await d.hit('^Eau', { sel: '[data-action="bqx-sub-edit"]' }); await sleep(800); await shot('8-sub-edit');
    await d.hit('Supprimer', { sel: '[data-mkd-del]' }); await sleep(900);
    s = await shelf(p); ok(s['Sidi Ali 1.5 L'].join() === 'Boissons,Oulmès', 'deleting a subcategory leaves its items in the aisle', s);

    /* Réception : le fournisseur une fois, puis sa facture. */
    await d.nav('inventory'); await sleep(1200); await d.hit('Réception', { sel: '[data-action="bqx-mk"]' }); await sleep(800);
    await pick(p, '[data-mks-from] [data-msf-sup]', 'Oulmès');
    await scannerBurst(p, COLA); await sleep(400); await d.hit('12', { sel: '.mks-chips button' }); await sleep(300);
    await scannerBurst(p, NEW); await sleep(1300);
    await p.click('[data-mks-f=name]'); await d.type('Ain Saiss 5 L'); await p.click('[data-mks-f=price]'); await d.type('12'); await p.keyboard.press('Enter'); await d.type('10'); await p.keyboard.press('Enter'); await d.type('5');
    await pick(p, '[data-mks-form] [data-msf-aisle]', 'Boissons'); await pick(p, '[data-mks-form] [data-msf-sub]', 'Eau'); await shot('9-delivery');
    await d.hit('Enregistrer', { sel: '.mks-form [type=submit]' }); await sleep(700);
    await d.hit('Ajouter au stock', { sel: '[data-mks-go]' }); await sleep(1300); await shot('10-received');
    const due = await text(p, '.mks-due'); ok(/Oulmès/.test(due) && /141/.test(due), 'the delivery says what the goods are worth: 13 × 7 + 5 × 10', due);
    s = await shelf(p); ok(s['Coca-Cola 1 L'][1] === 'Oulmès' && s['Ain Saiss 5 L'].join() === 'Boissons > Eau,Oulmès', 'who delivers an item becomes its supplier', s);
    await d.hit('facture', { sel: '[data-mks-pay]' }); await sleep(2500); await shot('11-bill');
    const bill = await p.evaluate(() => { const m = [...document.querySelectorAll('.kiwi-modal, .kiwi-modal-overlay')].pop(); return m ? { t: m.innerText.replace(/\s+/g, ' '), v: [...m.querySelectorAll('input')].map((i) => i.value) } : null; });
    ok(bill && /Oulmès/.test(bill.t) && bill.v.some((v) => /^141/.test(v)), 'then the supplier’s bill opens, already filled in', bill);
    await sleep(1500);
    const server = JSON.stringify(shop.catalogue()); ok(/parentId/.test(server) && /supplierId/.test(server), 'the server keeps subcategories and suppliers');
    const moves = shop.sql("SELECT * FROM inventory_movements").map((r) => JSON.stringify(r)).filter((r) => /Oulm/.test(r)).length; ok(moves === 2, 'the stock movements say who delivered', moves);
    ok(!d.errors.length, 'no page error', d.errors);
  } finally { await shop.stop(); }
}

async function till() {
  console.log('— caisse');
  const shop = await openShop({ type: 'epicerie', plan: 'ultra', name: 'supermarket' });
  try {
    const d = await shop.till(null, 'tablet', { who: 'owner', printer: true }), p = d.page; await quiet(p); if (process.env.DARK) await p.evaluate(() => { const T = window.KiwiCaisseTheme; if (T && T.set) T.set('dark'); });
    const shot = (x) => (SHOT ? p.screenshot({ path: SHOT + '/sh-t-' + x + '.png' }) : null);
    await d.hit('^Ouvrir la caisse$'); await d.keys('300'); await d.hit('.', { sel: '[data-w=commit]' }); await sleep(1500); await seed(p, [WATER, COLA, OIL]); await sleep(1500);
    await d.hit('.', { sel: '[data-id=inventaire]' }); await sleep(1300); await d.hit('Sidi Ali', { sel: '#pos-boutique .mki-row, #pos-boutique .bqi-row' }); await sleep(1000); await shot('1-card');
    let facts = await text(p, '[data-msf-facts]'); ok(/Boissons/.test(facts) && /Fournisseur Non renseigné/i.test(facts), 'the item card shows aisle, subcategory and supplier', facts);
    await d.hit('Choisir', { sel: '.msf-go' }); await sleep(900); await pick(p, '[data-msf-sub]', 'Eau'); await pick(p, '[data-msf-sup]', 'Nouveau fournisseur…');
    await p.click('[data-msf-newsup]'); await d.type('Oulmès'); await shot('2-edit');
    await d.hit('Enregistrer', { sel: '#bqi-e-save, [data-bqi-edit-save], .bqi-foot button, button' }); await sleep(1500);
    let s = await shelf(p); ok(s['Sidi Ali 1.5 L'].join() === 'Boissons > Eau,Oulmès', 'the till creates and saves both', s);
    await p.keyboard.press('Escape'); await sleep(700); await p.keyboard.press('Escape'); await sleep(500);
    const list = await text(p, '#pos-boutique .bqi-list, #pos-boutique .mki-list, #pos-boutique'); ok(/Boissons › Eau · Oulmès/.test(list), 'the inventory says it under the name', list.slice(0, 300));
    await sleep(2500);
    const doc = shop.sql("SELECT data FROM store_docs WHERE feature = 'procurement'").map((r) => r.data).join(); ok(/Oulm/.test(doc), 'the supplier reaches the server from a till', doc.slice(0, 200));

    /* L'écran de vente. */
    await d.hit('.', { sel: '[data-id=vente]' }); await sleep(900); await shot('3-sell');
    const tabs = await text(p, '#bq-cats'); ok(/Boissons 2/.test(tabs) && !/Eau/.test(tabs), 'the aisles, with everything inside them', tabs);
    await d.hit('^Boissons', { sel: '#bq-cats .bq-cat' }); await sleep(500); await shot('4-sub');
    const cards = () => p.$$eval('#bq-gridwrap .bq-card', (a) => a.length), two = await cards(), subs = await text(p, '#bq-subs');
    await d.hit('^Eau', { sel: '#bq-subs .bq-cat' }); await sleep(500); const one = await cards(), kept = await p.$$eval('#bq-cats .on', (a) => a.map((x) => x.innerText.trim()).join());
    ok(two === 2 && one === 1 && /Tout 2/.test(subs) && /Boissons/.test(kept), 'a second row opens with the subcategories', [two, one, subs, kept]);
    await d.hit('^Tous', { sel: '#bq-cats .bq-cat' }); await sleep(400); ok(!(await p.$('#bq-subs')), 'and closes with « Tous »');
    await p.evaluate(() => { const top = window.KiwiBoutiqueCatalog.listCategories().find((c) => c.name === 'Boissons'); window.KiwiPromos.save({ name: 'Boissons en promo', kind: 'percent', value: 50, scope: { type: 'rayon', ids: [top.id] } }); }); await sleep(700);
    await d.hit('Sidi Ali', { sel: '#bq-gridwrap .bq-card' }); await sleep(900);
    const due = (await p.$$eval('#pos-boutique button', (a) => a.map((x) => x.innerText.replace(/\s+/g, ' ').trim()).filter((x) => /^Encaisser/.test(x))))[0] || ''; await shot('4b-promo');
    ok(/Encaisser · 3 MAD/.test(due), 'a promotion on « Boissons » halves the water, sold from its subcategory', due);
    await p.evaluate(() => window.KiwiPromos.list().forEach((x) => window.KiwiPromos.remove(x.id)));

    /* Réception, puis paiement. */
    await d.hit('.', { sel: '[data-id=inventaire]' }); await sleep(900); await d.hit('Réception', { sel: '#pos-boutique button' }); await sleep(900);
    await pick(p, '[data-mks-from] [data-msf-sup]', 'Oulmès'); await scannerBurst(p, WATER); await sleep(400); await d.hit('24', { sel: '.mks-chips button' }); await sleep(300); await shot('5-delivery');
    await d.hit('Ajouter au stock', { sel: '[data-mks-go]' }); await sleep(1200); await shot('6-received');
    ok(/112,5/.test(await text(p, '.mks-due')), '25 bottles at 4,50', await text(p, '.mks-due'));
    await d.hit('Régler', { sel: '[data-mks-pay]' }); await sleep(1200); await shot('7-pay');
    const pay = await p.evaluate(() => ({ v: (document.querySelector('#mzcm-amount') || {}).value, t: ((document.querySelector('#mzcm-amount') || document.body).closest('.is-open, [role=dialog]') || document.body).innerText.replace(/\s+/g, ' ') }));
    ok(/^112[.,]5/.test(pay.v || '') && /Oulmès/.test(pay.t) && /plus tard/i.test(pay.t), 'the payment sheet opens with the supplier and the amount', pay);

    /* L'autre appareil lit la même chose. */
    const o = await shop.dashboard(null, 'desktop', { nav: 'inventory' }); await sleep(3000);
    ok(/Boissons › Eau · Oulmès/.test(await text(o.page, '.bqx-inv')), 'the dashboard reads what the till saved', (await text(o.page, '.bqx-inv')).slice(0, 400));
    ok(!d.errors.length && !o.errors.length, 'no page error', [d.errors, o.errors]);
  } finally { await shop.stop(); }
}

async function imports() {
  console.log('— import');
  const shop = await openShop({ type: 'epicerie', plan: 'ultra', name: 'supermarket' });
  try {
    const d = await shop.dashboard(null, 'desktop', { nav: 'inventory' }), p = d.page; await sleep(1200); await seed(p, [WATER, COLA, OIL]); await sleep(1500);
    const shot = (x) => (SHOT ? p.screenshot({ path: SHOT + '/sh-i-' + x + '.png' }) : null);
    await p.evaluate(() => window.KiwiDashboardLoader.load('workspace')); await p.waitForFunction(() => window.KiwiCatalogImport, { timeout: 20000 }); await p.evaluate(() => window.Kiwi.handlers['bqx-import']()); await sleep(900); await shot('1-pick');
    ok(/sous_categorie, fournisseur/.test(await text(p, '.kiwi-modal')), 'the import says it reads subcategories and suppliers');
    const give = async (csv) => { await p.evaluate((t) => { const i = document.querySelector('[data-kci-file]'), dt = new DataTransfer(); dt.items.add(new File([t], 'stock.csv', { type: 'text/csv' })); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); }, csv); await sleep(1200); };
    const model = await p.evaluate(() => window.KiwiCatalogImport.templates().market); ok(/sous_categorie,fournisseur/.test(model.split('\n')[0]), 'the model has both columns', model.split('\n')[0]);
    await give(model + 'Sidi Ali 1.5 L,Boissons › Eau,,Oulmès,piece,6.5,4.5,,,\n'); await shot('2-plan');
    const plan = await text(p, '.kiwi-modal'); ok(/6 sous-catégories/.test(plan) && /5 fournisseurs/.test(plan) && /Boissons › Eau/.test(plan), 'the preview counts what will be created', plan.slice(0, 600));
    await d.hit('Importer', { sel: '[data-kci-go]' }); await sleep(1800);
    let s = await shelf(p);
    ok(s['Cola 1 L'].join() === 'Boissons > Colas et sodas,Grossiste boissons' && s['Pain rond'].join() === 'Boulangerie > Pain,' && s['Sidi Ali 1.5 L'].join() === 'Boissons > Eau,Oulmès' && s['Coca-Cola 1 L'].join() === 'Boissons,', 'everything lands where the file says, and the others do not move', s);
    const count = () => p.evaluate(() => { const C = window.KiwiBoutiqueCatalog; return [C.listCategories().length, C.listProducts({}).length, window.KiwiProcurement.store.get().suppliers.length].join('/'); });
    const was = await count(), out = await p.evaluate(async () => {
      let blob = null; const was = URL.createObjectURL; URL.createObjectURL = (b) => { blob = b; return was.call(URL, b); };
      window.Kiwi.handlers['bqx-export'](); URL.createObjectURL = was; return blob ? await blob.text() : '';
    });
    ok(/sous_categorie,fournisseur,vendu_par/.test(out.split('\n')[0]) && /Cola 1 L,Boissons,.*Colas et sodas,Grossiste boissons,piece/.test(out), 'the export carries both', out.split('\n').slice(0, 3));
    await sleep(500); await p.evaluate(() => window.Kiwi.handlers['bqx-import']()); await sleep(900); await give(out); await d.hit('Importer', { sel: '[data-kci-go]' }); await sleep(1800);
    ok((await count()) === was && JSON.stringify(await shelf(p)) === JSON.stringify(s), 'reading the export back changes nothing and doubles nothing', [was, await count()]);
    await p.evaluate(() => window.Kiwi.handlers['bqx-import']()); await sleep(900); await give('produit,categorie,prix\nCola 1 L,Boissons,9.5\n'); await d.hit('Importer', { sel: '[data-kci-go]' }); await sleep(1500);
    s = await shelf(p); ok(s['Cola 1 L'].join() === 'Boissons > Colas et sodas,Grossiste boissons', 'a file without those columns takes nothing away', s['Cola 1 L']);
    ok(!d.errors.length, 'no page error', d.errors);
  } finally { await shop.stop(); }
}

async function boutique() {
  console.log('— boutique de vêtements');
  const shop = await openShop({ type: 'boutique', plan: 'ultra', name: 'clothes' });
  try {
    const d = await shop.dashboard(null, 'desktop', { nav: 'inventory' }), p = d.page; await sleep(1200); await seed(p, [WATER, COLA, OIL]); await sleep(1200);
    await d.hit('Sidi Ali', { sel: '.bqx-row' }); await sleep(1200); ok(!(await p.$('[data-msf-facts]')), 'its product page is unchanged');
    await p.keyboard.press('Escape'); await sleep(500);
    await p.evaluate(() => window.KiwiDashboardLoader.load('workspace')); await p.waitForFunction(() => window.KiwiCatalogImport, { timeout: 20000 });
    const csv = await p.evaluate(() => [window.KiwiBoutiqueCatalog.exportCsv().split('\n')[0], window.KiwiCatalogImport.templates().boutique.split('\n')[0]]);
    ok(csv[0] === 'produit,categorie,couleur,couleur_saisie,taille,prix_mad,cout,stock,code_barres,type' && !/fournisseur/.test(csv[1]), 'its export and its model are unchanged', csv);
    ok(!d.errors.length, 'no page error', d.errors);
  } finally { await shop.stop(); }
}

void readFileSync;
for (const [k, f] of Object.entries({ dashboard, till, import: imports, boutique })) if (!only || only === k) await f();
console.log(bad ? `\n✗ supermarket-shelf-browser-test · ${bad} échec(s), ${n} ok` : `\n✓ supermarket-shelf-browser-test (${only || 'tout'}) · ${n} checks`);
process.exit(bad ? 1 : 0);
