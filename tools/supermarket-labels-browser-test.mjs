#!/usr/bin/env node
/* Kiwi · supermarket-labels-browser-test · l'étiquette imprimée au tableau de bord.
 *
 * Propriétaire, 1er janv. 2027, une étiquette PDF « Gaufrettes 10. [Taille unique] 4 MAD » :
 * « pourquoi tous les articles du supermarché sont en taille unique ? enlève ça ».
 * La caisse le faisait déjà ; le tableau de bord, non. Un vrai magasin, le vrai bouton, le vrai PDF :
 *   · au supermarché, jamais « Taille unique », « TU » ni « Unique » : fiche, promotion, correction du stock ;
 *   · le nom entier (deux petites lignes s'il le faut), le prix au centime, « 1 250,50 » et non « 1?250,50 » ;
 *   · « Prix du kilo » pour ce qui se pèse ; le prix en promotion, comme à la caisse ;
 *   · un nom en arabe passe par la boîte d'impression, le PDF n'ayant pas ses lettres ;
 *   · une boutique garde « Taille unique » et la couleur · taille.
 *   node tools/supermarket-labels-browser-test.mjs [fiche|pages|boutique|caisse]
 *   (sans argument : le supermarché en entier ; SHOT=dossier pour les images) */
import { openShop, sleep } from './shop-world.mjs';

const SHOT = process.env.SHOT || '', part = process.argv[2] || '', market = part !== 'boutique';
let n = 0, bad = 0;
const ok = (cond, msg, detail) => {
  if (cond) { n++; console.log('  ✓ ' + msg); return; }
  bad++; console.log('  ✗ ' + msg + (detail === undefined ? '' : ' · ' + JSON.stringify(detail)));
};
const ean = (b) => { let s = 0; for (let i = 0; i < 12; i++) s += +b[i] * (i % 2 ? 3 : 1); return b + ((10 - (s % 10)) % 10); };
const NO_SIZE = /taille unique|sans taille|\bTU\b|\bUnique\b/i;
const GOODS = [
  { name: 'Gaufrettes 100g chocolat', priceMAD: 4 },
  { name: 'Huile de table Lesieur tournesol 1 L bouteille plastique', priceMAD: 21.5 },
  { name: 'Coffret Œufs', priceMAD: 1250.5 },
  { name: 'Olives vertes', priceMAD: 34, soldBy: 'kg' },
  { name: 'حليب سنطرال', priceMAD: 7 },
].map((g, i) => ({ ...g, code: ean('61119990000' + i) }));

const shop = await openShop({ type: market ? 'epicerie' : 'boutique', plan: 'ultra', name: 'labels' });
try {
  if (part === 'caisse') {
    const t = await shop.till(null, 'tablet', { printer: true }), q = t.page; await sleep(1500);
    await q.evaluate((g) => { const C = window.KiwiBoutiqueCatalog; C.batch(() => { const s = C.addCategory('Épicerie'), x = C.addProduct({ kind: 'tu', name: g.name, categoryId: s.id, priceMAD: g.priceMAD }), v = C.ensureVariant({ productId: x.id, colorId: 'unique', size: 'TU', stock: 12 }).variant; C.attachBarcode(v.id, g.code); }); }, GOODS[1]); await sleep(1500);
    await t.hit('^Ouvrir la caisse$'); await t.keys('200'); await t.hit('.', { sel: '[data-w=commit]' }); await sleep(1500);
    const view = async (id) => { await q.evaluate((x) => document.querySelector(`[data-bq-view="${x}"]`).click(), id); await sleep(900); };
    await view('inventaire'); await t.hit('Huile', { sel: '.mki-row' }); await sleep(900);
    const card = await q.evaluate(() => document.body.innerText); ok(!NO_SIZE.test(card), 'the till’s card names no size', (card.match(/.{0,40}(taille unique|\bTU\b).{0,30}/i) || [])[0]);
    await t.hit('.', { sel: '[data-kbs-print]' }); await sleep(900); const pick = await q.$eval('.blp-card', (x) => x.innerText); if (SHOT) await q.screenshot({ path: SHOT + '/till-pick.png' });
    ok(pick.split(GOODS[1].name).length === 3 && !NO_SIZE.test(pick) && /Imprimer 1 étiquette/.test(pick), 'choosing the labels names the article, and offers one', pick);
    await t.hit('.', { sel: '[data-blp-x]' }); await q.keyboard.press('Escape'); await sleep(400);
    ok(!t.errors.length, 'no error at the till', t.errors);
  } else {
  const d = await shop.dashboard(null, 'desktop', { nav: 'inventory' }), p = d.page; await sleep(1000);
  await p.evaluate((G) => {
    /* Ce qui sort : le texte du PDF enregistré, ou celui de la page envoyée à l'impression. */
    window.__out = []; const make = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (b) => { if (b && b.type === 'application/pdf') b.arrayBuffer().then((a) => window.__out.push({ pdf: [...new TextDecoder('windows-1252').decode(a).matchAll(/Td \(((?:[^()\\]|\\.)*)\) Tj/g)].map((m) => m[1].replace(/\\(.)/g, '$1')) })); return make(b); };
    window.print = () => window.__out.push({ page: document.querySelector('#kbl-print-root').textContent });
    HTMLAnchorElement.prototype.click = new Proxy(HTMLAnchorElement.prototype.click, { apply: (f, a, x) => (a.download ? undefined : Reflect.apply(f, a, x)) });
    const C = window.KiwiBoutiqueCatalog; C.batch(() => { const shelf = C.addCategory('Épicerie');
      for (const g of G) { const x = C.addProduct({ kind: 'tu', name: g.name, categoryId: shelf.id, priceMAD: g.priceMAD, cost: 1, ...(g.soldBy ? { soldBy: g.soldBy } : {}) }), v = C.ensureVariant({ productId: x.id, colorId: 'unique', size: 'TU', stock: 2 }).variant; C.attachBarcode(v.id, g.code); } });
  }, GOODS); await sleep(1500);
  const idOf = (name) => p.evaluate((w) => window.KiwiBoutiqueCatalog.listProducts({}).find((x) => x.name === w).id, name);
  const tap = (sel) => p.waitForFunction((q) => { const l = [...document.querySelectorAll(q)], e = l[l.length - 1]; if (!e || e.disabled) return false; e.click(); return true; }, { timeout: 12000 }, sel);
  const out = async () => { await p.waitForFunction(() => window.__out.length, { timeout: 12000 }); await sleep(300); return p.evaluate(() => window.__out.splice(0)); };
  const shut = async () => { for (let i = 0; i < 3; i++) { await p.keyboard.press('Escape'); await sleep(250); } };
  /* La fiche, « Imprimer », « Enregistrer en PDF ». */
  const label = async (name, copies) => {
    await p.evaluate((id) => window.Kiwi.handlers['bqx-open'](null, id), await idOf(name)); await sleep(900);
    if (market) { const card = await p.evaluate(() => [...document.querySelectorAll('.kiwi-modal')].pop().innerText), hit = card.match(NO_SIZE); if (hit) ok(false, 'the card names a size', card.slice(Math.max(0, hit.index - 60), hit.index + 40)); }
    await tap('[data-kbs-print]'); await sleep(500);
    if (market) { /* le nombre se choisit : 1 proposé, et on tape celui qu'on veut */
      const at = await p.$eval('[data-bqx-copies]', (i) => i.value); if (at !== '1') ok(false, 'the number starts at 1', at);
      if (copies) { await p.evaluate((v) => { const i = document.querySelector('[data-bqx-copies]'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); }, copies); await sleep(200); }
      if (SHOT && copies) await p.screenshot({ path: `${SHOT}/ask.png` });
      await tap('[data-action="bqx-print-go"]'); await sleep(700);
    } if (SHOT) await p.screenshot({ path: `${SHOT}/lab-${market ? 'm' : 'b'}-${GOODS.findIndex((g) => g.name === name)}.png` });
    await tap('#kpr-savepdf'); const o = (await out())[0]; await shut(); return o;
  };
  const said = (o) => (o.pdf || [o.page]).join(' | ').replace(/\s+/g, ' ');

  if (part !== 'pages') {
  const one = await label(GOODS[0].name), t1 = said(one);
  ok((market ? t1.includes(GOODS[0].name) : /^Gaufrettes/.test(t1)) && /\b4 MAD/.test(t1), 'the label carries the name and the price', t1);
  ok(market ? !NO_SIZE.test(t1) && one.pdf.length === 3 : /Taille unique/.test(t1), market ? 'a supermarket prints one shelf label, without a size: name, price, number' : 'a boutique keeps « Taille unique »', one);
  if (market) {
    const seven = await label(GOODS[0].name, '7'); ok(seven.pdf.filter((x) => x === GOODS[0].name).length === 7, 'typing 7 prints 7 labels, whatever the stock', seven);
    await p.evaluate((id) => window.Kiwi.handlers['bqx-open'](null, id), await idOf(GOODS[0].name)); await sleep(900);
    const words = await p.$eval('[data-kbs-print]', (b) => b.textContent.trim()); await tap('[data-kbs-print-all]'); await sleep(500);
    ok(words === 'Imprimer des étiquettes' && await p.$eval('[data-bqx-copies]', (i) => i.value) === '2', 'the button announces no number; « Tout le stock » fills in the stock', words); await shut();
    /* Un vêtement vendu au supermarché a des tailles : pas de fenêtre, une étiquette par pièce, toutes tailles. */
    const wear = await p.evaluate(() => { const C = window.KiwiBoutiqueCatalog, g = C.listProducts({}).find((x) => C.getProduct(x.id).variants.length > 1); window.Kiwi.handlers['bqx-open'](null, g.id); return C.getProduct(g.id).variants.length; }); await sleep(900);
    await tap('[data-kbs-print]'); await sleep(500); await tap('#kpr-savepdf'); const sizes = new Set((await out())[0].pdf.filter((x) => / · /.test(x)));
    ok(sizes.size > 1, 'a garment sold there still prints every size', [wear, ...sizes]); await shut();
  }
  const long = said(await label(GOODS[1].name));
  if (market) ok(long.replace(/ \| /g, ' ').includes(GOODS[1].name) && /21,50 MAD/.test(long), 'a long name is written in full, on two lines', long);
  const dear = said(await label(GOODS[2].name));
  ok(/1 250,50 MAD/.test(dear) && /Œufs/.test(dear) && !/\?/.test(dear), 'above 1 000 MAD the price has no « ? », nor do « Œufs »', dear);
  const arab = await label(GOODS[4].name);
  ok(!!arab.page && arab.page.includes(GOODS[4].name) && (!market || !NO_SIZE.test(arab.page)), 'a name in Arabic goes through the print window, readable', arab);

  if (market) { const kg = said(await label(GOODS[3].name)); ok(/Prix du kilo/.test(kg) && /34 MAD/.test(kg) && !NO_SIZE.test(kg), 'what is weighed says « Prix du kilo »', kg); }
  }
  if (market && part !== 'fiche') {
    await p.evaluate((id) => window.Kiwi.handlers['bqx-stock-fix'](null, id), await idOf(GOODS[0].name)); await sleep(700);
    const fix = await p.$eval('.ksc', (x) => x.innerText + [...x.querySelectorAll('input')].map((i) => i.getAttribute('aria-label')).join());
    ok(/En rayon/.test(fix) && !NO_SIZE.test(fix), 'correcting the stock names no size', fix);
    await p.evaluate(() => { const i = document.querySelector('[data-ksc-in]'); i.value = '5'; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('[data-ksc-save]').click(); }); await sleep(600);
    const told = await p.evaluate(() => document.body.innerText); ok(/Stock corrigé/.test(told) && !/1 taille/.test(told), 'nor does the message that follows', (told.match(/Stock corrigé[^]{0,60}/) || [])[0]); await shut();
    for (const nav of ['inventory', 'stock-movements', 'categories', 'promos']) {
      const there = nav === 'stock-movements' ? await p.evaluate(() => { window.Kiwi.handlers['nav-stock-movements'](); return true; }) : await d.nav(nav).then(() => true, () => false); await sleep(900); const txt = await p.evaluate(() => document.body.innerText), hit = txt.match(new RegExp('.{0,40}(?:' + NO_SIZE.source + ').{0,40}', 'i'));
      if (nav === 'stock-movements') ok(/Correction/.test(txt) && txt.includes(GOODS[0].name), 'the correction is written in the movements', txt.slice(0, 300));
      ok(there && !hit, 'no size word on the page « ' + nav + ' »', hit ? hit[0] : there); if (SHOT) await p.screenshot({ path: `${SHOT}/page-${nav}.png` });
    }
  }

  /* 2 janv. 2027 : « les clients n'y arrivent pas ». L'imprimante de la caisse reliée au même ordinateur : l'étiquette
     sort seule, l'écran le dit avant et après, et la lame tombe sous le code-barres. Un article sans code le crée ici. */
  if (market && part !== 'pages') {
    await p.evaluate(() => {
      window.__jobs = []; const real = window.fetch;
      window.fetch = function (u, o) { const s = String((u && u.url) || u); if (!/127\.0\.0\.1:911/.test(s)) return real.apply(this, arguments);
        if (/print$/.test(s)) window.__jobs.push(atob(JSON.parse(o.body).dataB64));
        return Promise.resolve(new Response(JSON.stringify({ ok: true, name: 'kiwi-printer-bridge', version: '1.4.2' }), { headers: { 'Content-Type': 'application/json' } })); };
      window.KiwiPrinter.setConfig({ osPrinter: 'TP805', paper: '80' });
      const C = window.KiwiBoutiqueCatalog, x = C.addProduct({ kind: 'tu', name: 'Menthe', categoryId: C.listProducts({})[0].categoryId, priceMAD: 3 }); C.ensureVariant({ productId: x.id, colorId: 'unique', size: 'TU', stock: 1 });
    }); await sleep(900);
    await p.evaluate((id) => window.Kiwi.handlers['bqx-open'](null, id), await idOf('Menthe')); await sleep(900);
    ok(await p.evaluate(() => !document.querySelector('[data-kbs-print]') && !!document.querySelector('[data-kbs-make]')), 'without a barcode the card offers to create one');
    await tap('[data-kbs-make]'); await sleep(700); await tap('[data-kbs-print]'); await sleep(500);
    const before = await p.$eval('[data-bqx-copies]', (i) => i.closest('.kiwi-modal').innerText); ok(/directement sur l’imprimante \(TP805\)/.test(before), 'the window names the printer the label goes to', before);
    await p.$eval('[data-bqx-copies]', (i) => { i.value = '2'; i.dispatchEvent(new Event('input', { bubbles: true })); }); await tap('[data-action="bqx-print-go"]');
    await p.waitForFunction(() => window.__jobs.length, { timeout: 12000 }); await sleep(600);
    const sent = await p.evaluate(() => ({ jobs: window.__jobs, said: document.body.innerText.includes('2 étiquettes envoyées à l’imprimante'), setup: !!document.querySelector('#kpr-browser') }));
    ok(sent.jobs.length === 1 && sent.jobs[0].split('Menthe').length === 3 && !sent.setup, 'two labels leave in one go, without another window', sent.jobs.length);
    ok(sent.said, 'and the page says they were sent');
    ok(sent.jobs[0].split('\x1dV\x00').slice(0, -1).every((x) => /\x1b(d\x05|J[\x50-\xff])$|\n{5}$/.test(x)), 'the paper moves past the blade before each cut', JSON.stringify(sent.jobs[0].slice(-14)));
    await p.evaluate(() => window.KiwiPrinter.setConfig({ osPrinter: '' })); await shut();
  }

  /* Une promotion en cours : la fiche et la page Promotions impriment le prix que la caisse prend. */
  await p.evaluate(() => { const P = window.KiwiPromos; P.use(window.KiwiBoutiqueVenueKey()); window.__promo = P.save({ name: 'Soldes', kind: 'percent', value: 50, scope: { type: 'tout' } }).id; });
  await sleep(1200); if (part !== 'pages') { const sale = said(await label(GOODS[0].name)); ok(/\b2 MAD/.test(sale) && !/\b4 MAD/.test(sale), 'a running promotion prints the price the till takes', sale); }
  if (part !== 'fiche') { await d.nav('promos').catch(() => {}); await sleep(1500);
  await p.evaluate(() => { window.__sent = []; const B = window.KiwiBarcode, real = B.printLabels; B.printLabels = (l, o) => { window.__sent = l; B.printLabels = real; return Promise.resolve({ ok: true }); }; window.Kiwi.handlers['bpd-print'](null, window.__promo); });
  await tap('[data-print]'); await sleep(300); const all = await p.evaluate(() => window.__sent), mine = all.filter((l) => GOODS.some((g) => g.name === l.title));
  ok(mine.length === GOODS.length && mine.every((l) => (market ? /^(Prix du kilo)?$/ : /^Taille unique$/).test(l.sub)), market ? 'promotion labels say no size either' : 'promotion labels say « Taille unique », not « Unique · TU »', mine.map((l) => l.sub));
  if (!market) ok(all.some((l) => / · (S|M|L|36|38)$/.test(l.sub)), 'a garment still carries its colour and its size', all.slice(0, 3)); }
  ok(!d.errors.length, 'no error on the page', d.errors);
  }
} finally { await shop.stop(); }
console.log(bad ? '\n' + bad + ' échec(s), ' + n + ' ok' : '\n' + n + ' vérifications, tout est bon');
process.exit(bad ? 1 : 0);
