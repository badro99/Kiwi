#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · Boutique — l'historique des mouvements, et rien d'autre
 *
 *   node tools/boutique-stock-movements-test.mjs
 *
 * La caisse boutique écrit déjà au registre durable : vente, retour, échange
 * passent par `enable('boutique')`, donc leurs lignes portent
 * `meta.module = 'boutique'`. Le tableau de bord ne faisait que ne pas les
 * montrer. Ce lot ajoute la LECTURE, et seulement elle.
 *
 * Les contrôles :
 *   · les lignes boutique se lisent, et celles du métier maison du même
 *     établissement ne s'y mêlent pas — ni l'inverse ;
 *   · l'historique d'un produit rend ses mouvements, du plus récent au plus
 *     ancien ;
 *   · les filtres de période et de type rendent le sous-ensemble attendu ;
 *   · LE CONTRÔLE QUI COMPTE · lire ne pose aucun crochet et n'écrit nulle
 *     part : `window.KiwiStockJournal` reste absent, le catalogue ne reçoit ni
 *     `adjustStock` ni `setStock`, et aucune ligne n'apparaît au registre ;
 *   · la page du tableau de bord se lit dans les trois langues, « 6 → 9 » dans
 *     le bon sens en arabe aussi, avec qui a compté et qui a validé.
 * Depuis le 25 décembre 2026 le registre se branche seul au tableau de bord
 * d'une boutique (maison-stock-movements.js) : un ±1 sur une fiche ou un import y
 * laisse sa ligne. Ouvrir la page, elle, ne fait toujours que lire.
 * ═══════════════════════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import retailSource from './pos-retail-test-source.cjs';
import pagesProSource from './pages-pro-test-source.cjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => retailSource(fs.readFileSync(path.join(ROOT, p), 'utf8'));

let pass = 0; const fails = [];
const ok = (label, cond, detail) => { if (cond) pass++; else fails.push(label + (detail ? ' — ' + detail : '')); };

/* ── le bac à sable ──────────────────────────────────────────────────────── */
function boot(trade) {
  const memory = new Map();
  const localStorage = {
    getItem: (k) => (memory.has(k) ? memory.get(k) : null),
    setItem: (k, v) => memory.set(k, String(v)),
    removeItem: (k) => memory.delete(k),
  };
  const win = {
    localStorage,
    KiwiEnv: { isReal: () => true },
    KiwiCloudDoc: { currentSlug: () => 'boutique-test' },
    KiwiStaff: { name: 'Salma Idrissi', role: 'Caissier' },
    addEventListener() {}, dispatchEvent() {},
  };
  win.window = win;
  const ctx = vm.createContext({
    window: win, localStorage, navigator: { onLine: false }, crypto: globalThis.crypto,
    console, Date, Math, JSON, Map, Set, Promise, document: { addEventListener() {} },
    setTimeout() { return 0; }, setInterval() { return 0; }, clearTimeout() {}, clearInterval() {},
    fetch: () => Promise.reject(new Error('offline')),
  });
  vm.runInContext(R('assets/inventory-ledger.js'), ctx, { filename: 'inventory-ledger.js' });
  vm.runInContext(R('assets/boutique-catalog-parts.js'), ctx, { filename: 'boutique-catalog-parts.js' });
  vm.runInContext(R('assets/boutique-catalog.js'), ctx, { filename: 'boutique-catalog.js' });
  win.KiwiStoreTemplates = { currentTrade: () => trade };
  vm.runInContext(R('assets/maison-stock-movements.js'), ctx, { filename: 'maison-stock-movements.js' });
  const cat = win.KiwiBoutiqueCatalog;
  cat.use('boutique-test');
  return { win, cat, MZ: win.KiwiMaisonStock };
}

const { win, cat, MZ } = boot('boutique');

/* La caisse, elle, a le droit d'écrire : c'est elle qui pose le crochet en
 * vendant. On rejoue ce qu'elle fait, pour avoir une histoire à lire. */
MZ.enable('boutique');
const cid = cat.addCategory('Caftans').id;
const prod = cat.addProduct({ name: 'Caftan brodé', categoryId: cid, priceMAD: 1200, cost: 540, kind: 'taille' });
const vM = cat.addVariant({ productId: prod.id, colorId: 'vert', colorLabel: 'Vert', size: 'M', stock: 5 });
const vL = cat.addVariant({ productId: prod.id, colorId: 'vert', colorLabel: 'Vert', size: 'L', stock: 3 });
cat.adjustStock(vM.id, -1, 'vente', { ref: '2201', actor: 'Salma Idrissi' });
cat.adjustStock(vL.id, -2, 'vente', { ref: '2202', actor: 'Salma Idrissi' });
cat.adjustStock(vM.id, 1, 'remb', { ref: '2201', actor: 'Salma Idrissi' });

/* Et le même établissement tient aussi des lignes « maison » : le registre est
 * partagé, c'est précisément ce que le filtre doit séparer. */
MZ.enable('maison');
cat.adjustStock(vL.id, -1, 'vente', { ref: 'M-7', actor: 'Autre comptoir' });
MZ.enable('boutique');

/* ── I · chaque métier ne lit que ses lignes ─────────────────────────────── */
const bq = MZ.list({ module: 'boutique' });
const mz = MZ.list({ module: 'maison' });
ok('les lignes boutique se lisent', bq.length === 5, `${bq.length} ligne(s)`);
ok('aucune ligne maison ne se mêle à la boutique',
  bq.every((m) => m.ref !== 'M-7'), JSON.stringify(bq.map((m) => m.ref)));
ok('et la réciproque tient : la maison ne voit pas la boutique',
  mz.length === 1 && mz[0].ref === 'M-7', JSON.stringify(mz.map((m) => m.ref)));
ok('la vente boutique porte l\'avant, l\'après, le ticket et l\'employé', (() => {
  const sale = bq.find((m) => m.ref === '2202');
  return !!sale && sale.qty === -2 && sale.before === 3 && sale.after === 1 && sale.actor === 'Salma Idrissi';
})());

/* ── II · l'historique d'un produit, du plus récent au plus ancien ───────── */
const hist = MZ.productHistory(prod.id, 20, 'boutique');
ok('l\'historique du produit rend ses mouvements',
  hist.length === 5 && hist.every((m) => m.productId === prod.id), `${hist.length} ligne(s)`);
ok('il est rendu du plus récent au plus ancien',
  hist.every((m, i) => i === 0 || hist[i - 1].at >= m.at));
ok('la limite est respectée', MZ.productHistory(prod.id, 2, 'boutique').length === 2);
ok('un produit inconnu rend une liste vide, pas une erreur',
  MZ.productHistory('inexistant', 20, 'boutique').length === 0);

/* ── III · les filtres ───────────────────────────────────────────────────── */
ok('le filtre de type rend le bon sous-ensemble',
  MZ.list({ module: 'boutique', type: 'vente' }).length === 2,
  JSON.stringify(MZ.list({ module: 'boutique', type: 'vente' }).map((m) => m.ref)));
ok('le filtre de type sépare la vente du remboursement',
  MZ.list({ module: 'boutique', type: 'remboursement' }).length === 1);
ok('une période qui couvre tout rend tout',
  MZ.list({ module: 'boutique', from: Date.now() - 86400000 }).length === 5);
ok('une période ancienne et close ne rend rien',
  MZ.list({ module: 'boutique', from: Date.now() - 86400000 * 90, to: Date.now() - 86400000 * 30 }).length === 0);
ok('les facettes ne proposent que des valeurs du métier lu',
  MZ.facets('boutique').actors.indexOf('Autre comptoir') < 0
  && MZ.facets('boutique').actors.indexOf('Salma Idrissi') >= 0);
ok('le filtre de catégorie rend le rayon demandé',
  MZ.list({ module: 'boutique', categoryId: cid }).length === 5);

/* ── IV · LIRE N'ÉCRIT RIEN ──────────────────────────────────────────────── */
/* Le tableau de bord boutique n'a aucun crochet posé. On se remet dans cet
 * état — crochet retiré — et on piège le catalogue : toute écriture lève. */
delete win.KiwiStockJournal;
const stockBefore = { m: cat.variantStock(prod.id, 'M', 'vert'), l: cat.variantStock(prod.id, 'L', 'vert') };
const ledgerBefore = MZ.list({ module: 'boutique' }).length + MZ.list({ module: 'maison' }).length;
const trapped = [];
for (const fn of ['adjustStock', 'setStock', 'addVariant', 'addProduct']) {
  const real = cat[fn];
  cat[fn] = function () { trapped.push(fn); return real.apply(this, arguments); };
}
MZ.list({ module: 'boutique' });
MZ.productHistory(prod.id, 20, 'boutique');
MZ.facets('boutique');
MZ.totals(MZ.list({ module: 'boutique' }));
ok('lire ne pose aucun crochet sur le catalogue', win.KiwiStockJournal === undefined,
  String(win.KiwiStockJournal && Object.keys(win.KiwiStockJournal)));
ok('lire n\'appelle aucune écriture du catalogue', trapped.length === 0, trapped.join(', '));
ok('lire ne bouge aucun stock',
  cat.variantStock(prod.id, 'M', 'vert') === stockBefore.m && cat.variantStock(prod.id, 'L', 'vert') === stockBefore.l);
ok('lire n\'ajoute aucune ligne au registre',
  MZ.list({ module: 'boutique' }).length + MZ.list({ module: 'maison' }).length === ledgerBefore);

/* ── V · et l'écran lui-même ne peut pas appeler l'écriture ──────────────── */
/* La source du tableau de bord : le chemin boutique ne doit jamais traverser
 * enable() — qui poserait le crochet — et la page ne doit pas offrir la saisie
 * manuelle. Ce sont des interdictions de code, pas des goûts. */
const src = pagesProSource(ROOT);
const navHandler = (src.match(/handlers\['nav-stock-movements'\][\s\S]*?\n\};/) || [''])[0];
const mzHelpers = (src.match(/const _mzTrade = \(\) => \{[\s\S]*?\nconst _mzReadable = [^\n]*\n/) || [''])[0];
ok('le handler et les aides du tableau de bord se retrouvent dans la source', !!navHandler && !!mzHelpers);

/* Le vrai handler « ouvrir les mouvements », avec les vraies aides de métier,
 * exécuté contre un registre espion : ce qu'il APPELLE, pas ce qu'il contient. */
function openDashboard(trade) {
  const calls = { enable: 0, sync: 0, render: 0 };
  const filter = { type: '', categoryId: '', days: 30, q: '', productId: '' };
  const win = {
    KiwiStoreTemplates: { currentTrade: () => trade },
    KiwiMaisonStock: { enable() { calls.enable++; }, isMaison: () => trade === 'maison' },
    KiwiInventory: { sync() { calls.sync++; return Promise.resolve(); } },
  };
  const sb = {
    window: win, localStorage: { getItem: () => null }, handlers: {}, Promise, String,
    MZS: () => win.KiwiMaisonStock, _mzFilter: filter, _mzRenderPage() { calls.render++; },
    _bqxReady: () => true, toast() {}, dt: (k, f) => f,
    document: { getElementById: () => null, activeElement: null },
  };
  vm.runInNewContext(mzHelpers + navHandler + '\nglobalThis.__module = _mzModule();', sb);
  sb.handlers['nav-stock-movements']();
  return { calls, days: filter.days, module: sb.__module };
}
const dashB = openDashboard('Boutique');
const dashM = openDashboard('maison');
ok('ouvrir les mouvements n\'appelle enable() que hors boutique',
  dashB.calls.enable === 0 && dashM.calls.enable === 1, JSON.stringify({ boutique: dashB.calls, maison: dashM.calls }));
ok('la page est peinte dans les deux métiers', dashB.calls.render === 1 && dashM.calls.render === 1);
ok('les lignes de la page sont lues avec le module du métier',
  /Object\.assign\(\{\}, _mzFilter, \{ module: _mzModule\(\), shared: _mzModule\(\) === 'boutique' \}/.test(src));
ok('l\'historique de la fiche produit aussi',
  /productHistory\(pid, 20, _mzModule\(\)\)/.test(src));
ok('la saisie manuelle n\'est pas rendue pour la boutique',
  /_mzModule\(\) === 'boutique' \? '' : `<button[^`]*data-action="mz-new"/.test(src));
ok('le bouton des mouvements s\'affiche pour les deux métiers qui ont un registre',
  /_mzReadable\(\) \? `<button type="button" data-action="nav-stock-movements">/.test(src));

/* ── V ter · la vraie page, peinte dans les trois langues ────────────────── */
{
  const { win: w2, cat: c2, MZ: M2 } = boot('boutique');
  let lang = 'fr';
  w2.KiwiI18n = { getLang: () => lang };
  const shelf = c2.addCategory('Robes').id;
  const dress = c2.addProduct({ name: 'Robe Lina', categoryId: shelf, priceMAD: 300, cost: 100, kind: 'taille' });
  const v38 = c2.addVariant({ productId: dress.id, colorId: 'bleu', colorLabel: 'Bleu', size: '38', stock: 6 });
  c2.adjustStock(v38.id, 3, 'reception', { actor: 'Sara Test' });
  /* Deux lignes comme le serveur les rend : un comptage validé par un autre, une correction au nom non vérifié. */
  w2.KiwiInventory.acknowledge([
    { id: 'sv0-cnt-a', itemId: dress.id, variantId: v38.id, qty: -4, reason: 'count', cursor: 7, actor: 'Nadia', note: 'Vol probable', occurredTs: Date.now(),
      meta: { module: 'boutique', type: 'comptage-out', before: 9, after: 5, source: 'dashboard', product: 'Robe Lina', by: 'Sara Test' } },
    { id: 'mz-b', itemId: dress.id, variantId: v38.id, qty: -2, reason: 'sale', cursor: 8, actor: 'Karim', occurredTs: Date.now(), refId: 'shopify:991',
      meta: { module: 'boutique', type: 'vente', before: 5, after: 3, source: 'en-ligne', product: 'Robe Lina', refLabel: '#1042', unproven: 1 } },
  ]);
  const block = src.slice(src.indexOf('const MZS ='), src.indexOf("handlers['mz-clear-product']"));
  let page = null;
  w2.Kiwi = { appPage: (id, o) => { page = o; } };
  const box = {
    window: w2, handlers: {}, setTimeout() {}, Promise, Object, Math, Date, String, parseInt,
    _esc: (x) => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;'), _ICN: {}, CAT: () => c2,
    _bqxShop: () => 'Boutique', _bqxCopy: () => ({ trade: 'boutique' }), _bqxReady: () => true, toast() {}, dt: (k, f) => f, localStorage: w2.localStorage,
    document: { getElementById: () => null, activeElement: null, querySelector: () => null },
  };
  vm.runInNewContext(mzHelpers + block + '\nglobalThis.__words = _MZ_PG;', box);
  const paint = (l) => { lang = l; box.handlers['nav-stock-movements'](); return page.title + page.actions + page.body; };
  const flat = (o) => Object.values(o).flatMap((v) => (typeof v === 'string' ? [v] : flat(v)));
  const fr = paint('fr'), en = paint('en'), ar = paint('ar');
  ok('la page dit que chaque changement laisse une ligne, et ce qui manque encore',
    /Chaque changement de stock laisse une ligne ici/.test(fr) && /Les corrections plus anciennes faites au tableau de bord n’y figurent pas/.test(fr));
  ok('aucun tiret cadratin dans la page', !/\u2014/.test(fr + en + ar));
  const french = flat(box.__words.fr).filter((x) => x.length > 4 && !/^Source$|^Type$|^Date$/.test(x));
  for (const [l, html] of [['en', en], ['ar', ar]]) {
    const left = french.filter((x) => html.includes(x.replace('{n}', '30')));
    ok(`la page ${l} n'a plus un mot de la page française`, !left.length, left.join(' | '));
    ok(`la page ${l} a les mêmes mots que la française`, flat(box.__words[l]).filter(Boolean).length >= flat(box.__words.fr).length);
  }
  ok('« +3 » se lit de gauche à droite, même en arabe', [fr, ar].every((h) => h.includes('<bdi dir="ltr">+3</bdi>') && h.includes('<bdi dir="ltr">−4</bdi>')));
  ok('« 6 → 9 » suit le sens de la page, flèche comprise',
    fr.includes('<bdi dir="ltr">6 → 9</bdi>') && ar.includes('<bdi dir="ltr">6</bdi> ← <bdi dir="ltr">9</bdi>') && !/\d\s*→/.test(ar));
  ok('un comptage nomme qui a compté sous qui a validé',
    /Nadia<div class="mzs-sub">Compté par Sara Test<\/div>/.test(fr) && /Nadia<div class="mzs-sub">Counted by Sara Test<\/div>/.test(en));
  ok('un nom que le serveur n\'a pas pu vérifier le dit', /Karim<div class="mzs-sub">Nom non vérifié<\/div>/.test(fr) && /Karim<div class="mzs-sub">اسم غير مؤكَّد<\/div>/.test(ar));
  ok('une commande en ligne se lit par son numéro, jamais par son identifiant',
    fr.includes('#1042') && !fr.includes('shopify:') && fr.includes('En ligne') && ar.includes('عبر الإنترنت'));
  ok('la page ouverte n\'a rien écrit', c2.variantStock(dress.id, '38', 'bleu') === 9 && M2.list({ module: 'boutique' }).length === 4,
    `${c2.variantStock(dress.id, '38', 'bleu')} pièces, ${M2.list({ module: 'boutique' }).length} lignes`);
}

/* ── V bis · LE MIROIR : la caisse et le tableau de bord montrent la même chose ──
 * Propriétaire, 2026-10-28 : « they need to be a mirror of each other ». Les
 * deux écrans lisent le même registre (D1). Ce qui pouvait encore les séparer :
 *   · une ligne refusée par le serveur reste sur la tablette, « en attente »
 *     pour toujours, et n'arrive jamais au tableau de bord ;
 *   · la caisse s'ouvrait sur 30 jours, le tableau de bord sur « Tout » ;
 *   · le tableau de bord ne relisait pas le serveur à l'ouverture.
 * La lecture `shared` écarte la ligne refusée ; les deux sources la passent. */
{
  const KEY = 'kiwi:inventoryLedger:v1:boutique-test';
  const doc = JSON.parse(win.localStorage.getItem(KEY));
  const victim = doc.rows.find((r) => r.meta && r.meta.module === 'boutique' && r.meta.type === 'remboursement');
  victim.blocked = 1; victim.refused = 'reason-forbidden';
  win.localStorage.setItem(KEY, JSON.stringify(doc));
  const everything = MZ.list({ module: 'boutique' });
  const mirror = MZ.list({ module: 'boutique', shared: true });
  ok('sans `shared`, la lecture ne change pas (la ligne refusée y est encore)',
    everything.length === 5 && everything.some((m) => m.id === victim.id && m.refused));
  ok('avec `shared`, la ligne refusée par le serveur n\'est pas montrée',
    mirror.length === 4 && !mirror.some((m) => m.id === victim.id), `${mirror.length} ligne(s)`);
  ok('les facettes partagées ne proposent pas un type qui n\'existe que refusé',
    MZ.facets('boutique', true).types.indexOf('remboursement') < 0
    && MZ.facets('boutique').types.indexOf('remboursement') >= 0, JSON.stringify(MZ.facets('boutique', true).types));
  victim.blocked = 0; delete victim.refused;
  win.localStorage.setItem(KEY, JSON.stringify(doc));

  const caisse = fs.readFileSync(path.join(ROOT, 'assets/pos-boutique/inv-moves.js'), 'utf8');
  const fiche = fs.readFileSync(path.join(ROOT, 'assets/pos-boutique/inventory.js'), 'utf8');

  /* La vraie page « Mouvements de stock » de la caisse, ouverte contre un
   * registre espion : on lit ce qu'elle demande au registre. */
  const till = { list: [], facets: [], sync: 0 };
  const listeners = {};
  const fields = {};
  const tillEl = {
    style: {}, isConnected: true,
    querySelector: (sel) => (fields[sel] ||= { value: '', innerHTML: '', addEventListener(t, fn) { listeners[sel] = fn; } }),
  };
  const tillWin = {
    KiwiMaisonStock: {
      list(q) { till.list.push(q); return []; },
      facets(m, shared) { till.facets.push([m, shared]); return { types: [] }; },
      types: () => [], totals: () => ({ count: 0, entries: 0, exits: 0 }),
    },
    KiwiInventory: { sync() { till.sync++; return Promise.resolve(); } },
  };
  const tillBox = {
    window: tillWin, Date, Math, String, Promise, parseInt,
    document: { getElementById: () => ({}), createElement: () => ({}), head: { appendChild() {} } },
  };
  vm.runInNewContext('const sayVariant = (v) => v;\n' + caisse.replace(/^import \{ sayVariant \} from [^\n]+\n/m, '').replace(/^export function openMoves/m, 'function openMoves') + '\nglobalThis.__open = openMoves;', tillBox);
  const tools = { esc: (x) => String(x), icons() {}, setModal: (html, cb) => cb(tillEl), catDB: () => null };
  tillBox.__open(tools);
  const first = till.list[0] || {};
  ok('caisse · la page lit la boutique en miroir', first.module === 'boutique' && first.shared === true, JSON.stringify(first));
  ok('caisse · ses filtres aussi', JSON.stringify(till.facets[0]) === JSON.stringify(['boutique', true]), JSON.stringify(till.facets));
  ok('caisse · la fiche article aussi', /list\?\.\(\{ productId: pid, module: 'boutique', shared: true \}\)/.test(fiche));
  listeners['#bqm-days']({ target: { value: '30' } });
  const narrowed = till.list[till.list.length - 1] || {};
  tillBox.__open(tools);
  const reopened = till.list[till.list.length - 1] || {};
  ok('caisse · elle s\'ouvre sur « Tout », comme le tableau de bord',
    first.from === undefined && typeof narrowed.from === 'number' && reopened.from === undefined,
    JSON.stringify({ first: first.from, narrowed: narrowed.from, reopened: reopened.from }));
  ok('caisse · elle relit le serveur à l\'ouverture', till.sync === 2, `${till.sync} relecture(s)`);
  ok('tableau de bord · ses filtres aussi', /M\.facets\(_mzModule\(\), _mzModule\(\) === 'boutique'\)/.test(src));
  ok('tableau de bord · il s\'ouvre sur « Tout »', dashB.days === 0 && dashM.days === 0, JSON.stringify([dashB.days, dashM.days]));
  ok('tableau de bord · il relit le serveur à l\'ouverture', dashB.calls.sync === 1, `${dashB.calls.sync} relecture(s)`);
  ok('les deux côtés lisent le même module',
    first.module === 'boutique' && dashB.module === 'boutique' && dashM.module === 'maison',
    JSON.stringify({ caisse: first.module, boutique: dashB.module, maison: dashM.module }));
}

/* ── VI · le métier maison n'a pas bougé d'un bit ────────────────────────── */
const { MZ: MZm, cat: catm } = boot('maison');
MZm.enable();
const mcid = catm.addCategory('Linge').id;
const mprod = catm.addProduct({ name: 'Plaid', categoryId: mcid, priceMAD: 400, cost: 150, kind: 'taille' });
catm.addVariant({ productId: mprod.id, colorId: 'bleu', colorLabel: 'Bleu', size: 'TU', stock: 4 });
ok('sans argument, list() rend toujours le métier maison',
  MZm.list({}).length === 1 && MZm.list({})[0].type === 'initial');
ok('sans argument, productHistory() se comporte comme avant',
  MZm.productHistory(mprod.id).length === 1);
ok('sans argument, facets() se comporte comme avant',
  MZm.facets().categories.length === 1);
ok('et le crochet maison est bien posé, lui', !!MZm.isMaison && typeof MZm.enable === 'function');

/* ── le verdict ──────────────────────────────────────────────────────────── */
console.log(`\nboutique-stock-movements: ${pass} contrôle(s) au vert, ${fails.length} au rouge`);
if (fails.length) { fails.forEach((f) => console.log('  ✗ ' + f)); process.exit(1); }
console.log('  ✓ la boutique lit son registre, et lire ne touche à rien');
