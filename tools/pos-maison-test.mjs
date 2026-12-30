#!/usr/bin/env node
import adminConsoleSource from './admin-console-test-source.cjs'; // kiwi-admin.html with its assets/admin/ code back in place
import maisonSource from './pos-maison-test-source.cjs';
/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · POS Maison (Art de table & Décoration · Vogue Home) Unit Test Suite
 *
 * Verifies:
 * 1. Pin 0017 registration in pos-dispatch.js
 * 2. Pos-maison assets (.js and .css) integrity and matching revisions
 * 3. Maison categories, default products, brands, motifs, and fragile flags in boutique-catalog.js
 * 4. Format handling (Service complet vs À la pièce) & inventory arithmetic
 * 5. Gift receipts (no prices), gift wrap, and fragile delivery slips
 * 6. Wedding & gift registries (listes de mariage/naissance) contributions
 * 7. Breakage & loss declaration (casse), unit cost depreciation & stock deduction
 * ─────────────────────────────────────────────────────────────────────────── */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pagesProSource from './pages-pro-test-source.cjs'; // pages-pro.js en quatre fichiers depuis le 22 octobre 2026

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

let passed = 0;
const failures = [];

function ok(cond, msg) {
  if (cond) {
    passed++;
  } else {
    failures.push(msg);
    console.error(`  ✗ ${msg}`);
  }
}

console.log('■ POS Maison (Art de table & Décoration) Test Suite');

// 1. Check dispatch registration
const dispatchSrc = maisonSource(fs.readFileSync(path.join(ROOT, 'assets/pos-dispatch.js'), 'utf8'));
ok(dispatchSrc.includes("'0017':"), "PIN '0017' registered in pos-dispatch.js");
ok(dispatchSrc.includes("id: 'maison'"), "id: 'maison' declared in pos-dispatch.js");
ok(dispatchSrc.includes("file: 'pos-maison'"), "file: 'pos-maison' declared in pos-dispatch.js");

// 2. Check assets existence & syntax
const jsPath = path.join(ROOT, 'assets/pos-maison.js');
const cssPath = path.join(ROOT, 'assets/pos-maison.css');
const catPath = path.join(ROOT, 'assets/boutique-catalog.js');
ok(fs.existsSync(jsPath), 'assets/pos-maison.js exists on disk');
ok(fs.existsSync(cssPath), 'assets/pos-maison.css exists on disk');
ok(fs.existsSync(catPath), 'assets/boutique-catalog.js exists on disk');

const jsSrc = maisonSource(fs.readFileSync(jsPath, 'utf8'));
const cssSrc = maisonSource(fs.readFileSync(cssPath, 'utf8'));
const catSrc = maisonSource(fs.readFileSync(catPath, 'utf8'));

// Ensure valid JS syntax via Function constructor
let syntaxOk = false;
try {
  new Function(jsSrc);
  new Function(catSrc);
  syntaxOk = true;
} catch (e) {
  console.error('Syntax error in scripts:', e);
}
ok(syntaxOk, 'pos-maison.js and boutique-catalog.js parse as valid JavaScript without syntax errors');
ok(/if \(b\) switchView\(b\.dataset\.mzView\);/.test(jsSrc),
  'Maison sidebar delegates every navigation button to switchView');
ok(/\.mz-view\s*\{[^}]*padding:\s*0\s*;/s.test(cssSrc),
  'Maison application panels reset the global marketing section padding');

// 3. Check specialized categories & products in boutique-catalog SEED_MAISON
ok(catSrc.includes('SEED_MAISON'), 'SEED_MAISON declared in boutique-catalog.js');
ok(catSrc.includes('Arts de la table'), 'Arts de la table rayon defined');
ok(catSrc.includes('Verrerie & Cristallerie'), 'Verrerie & Cristallerie rayon defined');
ok(catSrc.includes('Bougies & Senteurs'), 'Bougies & Senteurs rayon defined');
ok(catSrc.includes('Décoration & Cadeaux'), 'Décoration & Cadeaux rayon defined');

// Check Moroccan luxury brands & motifs
ok(catSrc.includes('Vogue Table'), 'Vogue Table brand present');
ok(catSrc.includes('Beldi Glass'), 'Beldi Glass brand present');
ok(catSrc.includes('Baobab Collection'), 'Baobab Collection brand present');
ok(catSrc.includes('Céramique Majorelle'), 'Céramique Majorelle brand present');
ok(catSrc.includes('Fès Bleu'), 'Fès Bleu motif present');
ok(catSrc.includes('Zellige Vert'), 'Zellige Vert motif present');
ok(catSrc.includes('fragile: true'), 'Fragile flag present on ceramic/crystal items');

// 4. Check Service vs Piece logic
ok(jsSrc.includes("format: 'service'") || catSrc.includes("format: 'service'"), 'Service format supported');
ok(jsSrc.includes('servicePieces') || catSrc.includes('servicePieces'), 'servicePieces attribute tracked');
ok(jsSrc.includes('piecePriceMAD') || catSrc.includes('piecePriceMAD'), 'piecePriceMAD attribute supported');
ok(jsSrc.includes('STOCK ARITHMETIC : Service vs Pièce'), 'Clear stock arithmetic documented and handled');
ok(jsSrc.includes('function canHoldStock'), 'loose-piece availability has a non-mutating UI guard');
ok(jsSrc.includes('function promoForLine'), 'piece lines use a unit-correct promotion calculation');
ok(jsSrc.includes('const avoirExpired'), 'expired vouchers are excluded before payment');
ok(jsSrc.includes('const remainingAvoirs'), 'one ticket can chain multiple vouchers safely');
ok(jsSrc.includes("'/api/store-credits?merchant='") && jsSrc.includes("action: 'redeem-batch'"),
  'real Maison credits use the tenant-scoped server ledger and atomic multi-credit redemption');
{
  const doAvoir = jsSrc.slice(jsSrc.indexOf('async function doAvoir()'), jsSrc.indexOf('function restoreLines('));
  ok(doAvoir.indexOf('await issueAvoir') >= 0 && doAvoir.indexOf('await issueAvoir') < doAvoir.indexOf('restoreLines(sale, idxs'),
    'credit issuance succeeds before any returned stock is restored');
}
ok(jsSrc.includes('function stableCreditIssueId') && jsSrc.includes('lineReturnedQty(line) + Number(qty || 0)'),
  'a retry of the same partial return reuses its issuance id instead of minting a second credit');
ok(jsSrc.includes('sale.serverId || sale.syncId || sale.id'),
  'a return links to the canonical server sale id, not the display ticket number');
ok(jsSrc.includes("motif !== 'Défaut'") && jsSrc.includes('markDamagedLines'),
  'damaged returns are audited without returning them to sellable stock');
ok(jsSrc.includes("locationId: 'damaged'") && jsSrc.includes("refType: 'damaged-return'") && jsSrc.includes("stockStatus: 'damaged'"),
  'damaged returns create a separate durable quarantine movement');
ok(jsSrc.includes('mzAvoirSheet(el, {') && jsSrc.includes("'&code=' + encodeURIComponent(code)"),
  'walk-in credits can be scanned or entered and resolved against the shared register');
ok(jsSrc.includes('const swapped = apply()') && jsSrc.includes('markLineReturned(ln, 1, `échange ${sale.id}`)'),
  'exchange settlement records the return and handles a stock race honestly');
{
  const cheaperExchange = jsSrc.slice(jsSrc.indexOf("} else if (diff < 0) {"), jsSrc.indexOf("} else {", jsSrc.indexOf("} else if (diff < 0) {")));
  ok(jsSrc.includes("$('#mz-exch-go', el).onclick = async () =>")
    && cheaperExchange.indexOf('const av = await issueAvoir(-diff') >= 0
    && cheaperExchange.indexOf('const av = await issueAvoir(-diff') < cheaperExchange.indexOf('recordReturn(sale, [ex.idx]'),
    'a cheaper exchange awaits its server credit before recording the return');
}

// 5. Check Gift Receipt & Delivery Notes
ok(jsSrc.includes('*** TICKET CADEAU ***'), 'Gift receipt layout with no prices present');
ok(jsSrc.includes('BON DE LIVRAISON SÉCURISÉ'), 'Fragile delivery note template present');
ok(jsSrc.includes('printDeliveryNoteNow'), 'printDeliveryNoteNow function defined');
/* Retirés du pied du ticket à la demande de la propriétaire (2026-10-30) :
   emballage cadeau, livraison à domicile et bandeau « articles fragiles ».
   À la place, la remise de ticket, comme la boutique. */
ok(!jsSrc.includes('mz-tk-giftwrap'), 'No gift-wrap toggle on the ticket');
ok(!jsSrc.includes('mz-fragile-alert'), 'No fragile banner on the ticket');
ok(jsSrc.includes('mz-tk-remise') && jsSrc.includes('onRemise: openTicketRemise'), 'Ticket discount button on both skins');

// 6. Check Gift & Wedding Registries (Listes de Mariage / Naissance)
ok(jsSrc.includes('renderRegistries'), 'renderRegistries function defined');
ok(jsSrc.includes('loadRegistries'), 'loadRegistries function defined');
ok(jsSrc.includes('updateRegistryContribution'), 'updateRegistryContribution function defined');
ok(jsSrc.includes('Mariage Sarah & Mehdi Benjelloun'), 'Demo wedding registry present');

// 6b. Stock movement workspace replaces the gift-list rail tile
ok(jsSrc.includes('data-mz-view="mouvements"') && jsSrc.includes('<span>Mouvements de stock</span>'),
  'Maison rail exposes stock movements');
ok(!jsSrc.includes('data-mz-view="registries"'), 'Maison rail no longer exposes the gift-list tile');
ok(jsSrc.includes('data-mz-panel="mouvements"') && jsSrc.includes("if (view === 'mouvements') renderMovements()"),
  'stock movement rail destination is wired to its panel renderer');
ok(jsSrc.includes('MZ.list(filter)') && jsSrc.includes('MZ.totals(rows)') && jsSrc.includes('MZ.facets()'),
  'caisse movement workspace reads the shared durable Maison ledger');
ok(jsSrc.includes("[['0', 'Tout'], ['7', '7 jours'], ['30', '30 jours'], ['90', '90 jours'], ['365', '12 mois']]"),
  'caisse movement period defaults to Tout and offers useful presets');
ok(jsSrc.includes('id="mzm-days"') && jsSrc.includes('id="mzm-kind"') && jsSrc.includes('id="mzm-category"')
  && !jsSrc.includes('id="mzm-actor"') && !jsSrc.includes('id="mzm-supplier"'),
  'caisse history filters only by date, type and category');
ok(jsSrc.includes('function openMovementPicker()') && jsSrc.includes('openStockMove(productSelect.value, variantSelect.value)'),
  'new movement picker reaches the existing manager-approved stock flow');

// 7. Check Breakage & Loss Management (Déclaration de casse)
ok(jsSrc.includes('renderCasse'), 'renderCasse function defined');
ok(jsSrc.includes('recordCasse'), 'recordCasse function defined');
ok(jsSrc.includes('loadCasseLog'), 'loadCasseLog function defined');
ok(jsSrc.includes("reason: 'loss'"), 'Breakage reaches KiwiInventory under the server reason « loss »');

// 8. Check CSS styling tokens
ok(cssSrc.includes('.mz-reg-card'), 'Registry card CSS styles present');
ok(cssSrc.includes('.mz-casse-box'), 'Casse box CSS styles present');
ok(cssSrc.includes('.mz-fragile-alert'), 'Fragile alert CSS styles present');
ok(cssSrc.includes('.mz-tk-opt-bar'), 'Ticket option bar CSS styles present');

/* 9. Le fork boutique → maison a renommé les ATTRIBUTS (data-bq-* → data-mz-*)
 * mais pas toujours les LECTURES, qui sont en camelCase : `dataset.bqM` ne
 * contient aucun tiret, donc un balayage de « bq- » le rate entièrement. Le
 * résultat ne lève rien et ne loggue rien — le bouton est simplement mort. On
 * avait ainsi perdu le choix du moyen de paiement, la sélection client, la
 * fiche produit, les avoirs et le paiement fractionné.
 *
 * Deux sens à vérifier, parce qu'un seul laisse passer la moitié des cas :
 *   a) plus aucune lecture `dataset.bq*` ;
 *   b) tout attribut data-mz-* posé dans le markup est effectivement LU
 *      quelque part — sinon le contrôle est décoratif. */
/* data-mz-ret-qty → mzRetQty : on retire « data- », PAS « data-mz- » — la clé
   dataset garde le préfixe mz. */
const camel = (attr) => attr.replace(/^data-/, '').replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const staleReads = [...jsSrc.matchAll(/\.dataset\.bq([A-Z][A-Za-z]*)/g)].map((m) => 'bq' + m[1]);
ok(staleReads.length === 0, `aucune lecture dataset.bq* résiduelle (trouvé : ${[...new Set(staleReads)].join(', ') || 'aucune'})`);

const emitted = [...new Set([...jsSrc.matchAll(/\b(data-mz-[a-z-]+)=/g)].map((m) => m[1]))];
ok(emitted.length >= 20, `le markup pose bien ses attributs data-mz-* (${emitted.length})`);
/* Marqueurs de PRÉSENCE : leur valeur ne veut rien dire, seul le fait qu'ils
 * existent compte (`closest('[data-mz-locked]')`). Ils sont nommés un par un —
 * accepter n'importe quelle requête `[data-mz-*]` comme une lecture aurait
 * laissé passer le bug d'origine, puisque `$$('[data-mz-m]')` existait bel et
 * bien pendant que `dataset.bqM` renvoyait undefined. */
const PRESENCE_ONLY = new Set(['data-mz-locked']);
const unread = emitted.filter((attr) => !PRESENCE_ONLY.has(attr)).filter((attr) => {
  const key = camel(attr);
  /* lu soit via dataset.mzFoo, soit via une requête [data-mz-foo] suivie d'un
     accès générique (getAttribute) — les deux comptent comme une lecture. */
  return !new RegExp(`dataset\\.${key}\\b`).test(jsSrc)
      && !new RegExp(`getAttribute\\(\\s*['"\`]${attr}['"\`]`).test(jsSrc);
});
ok(unread.length === 0, `chaque attribut data-mz-* est lu (orphelins : ${unread.join(', ') || 'aucun'})`);

/* 10. ARITHMÉTIQUE PIÈCE / SET — exécutée, pas relue.
 * On découpe le vrai bloc de pos-maison.js (de LOOSE_KEY jusqu'à addToTicket)
 * et on l'exécute avec un stock et un localStorage bouchonnés. C'est le CODE
 * EXPÉDIÉ qui tourne ici : une copie de l'algorithme dans le test ne prouverait
 * que la copie. Le bug d'origine — un set entier sorti du stock à chaque pièce
 * vendue, soit 1 450 MAD de stock pour 85 MAD encaissés — tombe sur le scénario 1. */
{
  const from = jsSrc.indexOf("  const LOOSE_KEY = 'kiwi:mzLoose';");
  const to = jsSrc.indexOf('  function addToTicket(pid, cfg, opts) {');
  ok(from > 0 && to > from, 'le bloc pièces dépareillées est isolable dans la source');
  const block = jsSrc.slice(from, to);

  const store = {};
  const shim = `
    const localStorage = { getItem: (k) => (k in __store ? __store[k] : null), setItem: (k, v) => { __store[k] = String(v); } };
    const merchantSlug = () => 'vogueHome';
    const P = __P;
    const stockAdd = (pid, size, d) => { P[pid].sizes[size] = Math.max(0, (P[pid].sizes[size] || 0) + d); };
  `;
  const api = new Function('__store', '__P', shim + block + '\n; return { holdStock, releaseStock, looseOf, sellsLoose, canHoldStock };');

  const SET = () => ({ sizes: { TU: 4 }, format: 'service', servicePieces: 18 });
  const PLATE = () => ({ sizes: { TU: 24 }, format: 'piece', servicePieces: null });

  // 1 — vendre UNE pièce ouvre un seul set, pas un par pièce
  let P1 = { svc: SET() }, S1 = {};
  let a = api(S1, P1);
  let u = a.holdStock('svc', 'TU', 1, true);
  ok(u === 1 && P1.svc.sizes.TU === 3 && a.looseOf('svc', 'TU') === 17,
    `1 pièce → 1 set ouvert, 17 dépareillées (u=${u}, sets=${P1.svc.sizes.TU}, loose=${a.looseOf('svc','TU')})`);

  // 2 — la pièce suivante sort du dépareillé : le catalogue ne bouge PAS
  u = a.holdStock('svc', 'TU', 1, true);
  ok(u === 0 && P1.svc.sizes.TU === 3 && a.looseOf('svc', 'TU') === 16,
    `2e pièce → 0 unité catalogue, 16 dépareillées (u=${u}, sets=${P1.svc.sizes.TU})`);

  // 3 — 19 pièces au total = 2 sets, jamais 19
  u = a.holdStock('svc', 'TU', 17, true);
  ok(P1.svc.sizes.TU === 2 && a.looseOf('svc', 'TU') === 17,
    `19 pièces vendues = 2 sets consommés (sets=${P1.svc.sizes.TU}, loose=${a.looseOf('svc','TU')})`);

  // 4 — un retour qui reconstitue un set entier le referme
  const back = a.releaseStock('svc', 'TU', 1, true);
  ok(back === 1 && P1.svc.sizes.TU === 3 && a.looseOf('svc', 'TU') === 0,
    `retour reconstituant un set → set refermé (back=${back}, sets=${P1.svc.sizes.TU}, loose=${a.looseOf('svc','TU')})`);

  // 5 — garde anti-survente : refus SANS rien modifier
  let P2 = { svc: SET() }, S2 = {};
  let b = api(S2, P2);
  const refused = b.holdStock('svc', 'TU', 4 * 18 + 1, true);
  ok(refused === false && P2.svc.sizes.TU === 4 && b.looseOf('svc', 'TU') === 0,
    `survente refusée sans effet de bord (ret=${refused}, sets=${P2.svc.sizes.TU})`);

  // 6 — un article vendu à la pièce QUI N'EST PAS un service garde le compte normal
  let P3 = { plate: PLATE() }, S3 = {};
  let c = api(S3, P3);
  ok(c.sellsLoose(P3.plate, true) === false, 'une assiette vendue seule n’est pas du dépareillé');
  u = c.holdStock('plate', 'TU', 2, true);
  ok(u === 2 && P3.plate.sizes.TU === 22, `assiette simple → décompte direct (u=${u}, stock=${P3.plate.sizes.TU})`);

  // 7 — UI availability mirrors holdStock without mutating inventory
  let P4 = { svc: { sizes: { TU: 0 }, format: 'service', servicePieces: 18 } }, S4 = {};
  let d = api(S4, P4);
  d.releaseStock('svc', 'TU', 17, true);
  ok(d.canHoldStock('svc', 'TU', 17, true) === true && d.canHoldStock('svc', 'TU', 18, true) === false,
    '0 set + 17 pièces dépareillées → 17 pièces disponibles, 18 refusées');
  ok(P4.svc.sizes.TU === 0 && d.looseOf('svc', 'TU') === 17, 'la vérification de disponibilité ne mute rien');
  ok(d.canHoldStock('svc', 'TU', 1, false) === false, 'en mode service, 0 set = indisponible');
}

/* 11. DÉPÔT-VENTE (catégorie B) — la marchandise appartient à un tiers.
 * La règle qui compte, et qui est vérifiée ici en premier : la vente est
 * ENREGISTRÉE INTÉGRALEMENT. Ce qui change est l'ATTRIBUTION de l'argent, pas
 * l'existence de la vente. Un jour où quelqu'un « optimisera » ce code, c'est
 * ce test-là qui doit l'arrêter. */
{
  // a) le journal des ventes reçoit TOUTES les lignes — aucun filtre sur consigned
  const saleBlock = jsSrc.slice(jsSrc.indexOf('          lines: t.lines.map((ln) => ({'), jsSrc.indexOf('          reward: rewardUsed'));
  ok(saleBlock.length > 0 && !/filter\s*\(/.test(saleBlock),
    'le journal des ventes enregistre toutes les lignes, sans filtrer le dépôt-vente');
  ok(/consigned: bqMoney\(tot\.consigned\)/.test(jsSrc)
    && /own: isAcompte \? receivedNow : bqMoney\(tot\.own\)/.test(jsSrc),
    'la vente écrit la part des déposants et la recette propre, limitée au reçu pour un acompte');

  // b) la recette du jour exclut le dépôt-vente, avec repli pour l'historique
  ok(/const caToday = \(\) => salesToday\(\)\.reduce\(\(s, x\) => s \+ cashedOf\(x\), 0\)/.test(jsSrc)
    && /const cashedOf = [\s\S]{0,200}\(x\.own != null \? \+x\.own : \(\+x\.total \|\| 0\)\) - notCashedOf\(x\)/.test(jsSrc),
    'la recette du jour lit `own`, retombe sur `total` pour les ventes d’avant, et retire avoir et livraison');
  ok(/cashIn = Math\.max\(0, bqMoney\(cashIn - bqMoney\(tot\.consigned\)\)\)/.test(jsSrc),
    'ce qui remonte au tableau de bord exclut la part des déposants');

  // c) la caisse ne tient AUCUN solde de reversement — décision explicite de la
  //    patronne : l'argent des déposants se règle hors caisse. Un solde ici
  //    serait un second livre jamais tenu à jour. Ce contrôle est là pour que
  //    la remise en place soit une décision, pas une dérive.
  ok(!/mzDepotRemis/.test(jsSrc) && !/depotByConsignor|depotDue/.test(jsSrc),
    'aucun compte de « reste à reverser » n’est tenu par la caisse');
  ok(/consigned: isConsigned\(ln\)/.test(jsSrc),
    'la ligne vendue garde la propriété FIGÉE au moment de l’encaissement');

  // d) le catalogue partagé n'accepte pas une propriété devinée
  ok(/ownership: data\.ownership === 'consignment' \? 'consignment' : 'outright'/.test(catSrc),
    'addProduct ne retient « consignment » que s’il est explicite');
  ok(/consignor: String\(data\.consignor \|\| ''\)\.trim\(\)/.test(catSrc), 'le déposant est porté par le produit');

  // e) l'arithmétique, exécutée sur la source expédiée
  const from = jsSrc.indexOf('  function depotOn() {');
  const to = jsSrc.indexOf('  function ticketTotals(t) {');
  ok(from > 0 && to > from, 'le bloc dépôt-vente est isolable dans la source');
  const shim = 'const lineTotal = (ln) => ln.unit * ln.qty; const P = __P;';
  const build = (feats) => new Function('__P', 'window',
    shim + jsSrc.slice(from, to) + '\n; return { depotOn, isConsigned, isConsignedProduct, consignedOf };');
  const PROD = {
    bougie: { ownership: 'consignment', consignor: 'Baobab Collection' },
    aurum:  { ownership: 'consignment', consignor: 'Baobab Collection' },
    vase:   { ownership: 'outright', consignor: '' },
  };
  const a = build()(PROD, { KiwiConfig: { features: { depotvente: true } } });
  const lines = [
    { pid: 'vase', unit: 650, qty: 1 },
    { pid: 'bougie', unit: 1850, qty: 1 },
    { pid: 'aurum', unit: 1250, qty: 2 },
  ];
  ok(a.consignedOf(lines) === 1850 + 2500, `part des déposants = 4350 (obtenu ${a.consignedOf(lines)})`);
  ok(a.consignedOf([{ pid: 'vase', unit: 650, qty: 1 }]) === 0, 'un ticket sans dépôt-vente ne doit rien');
  ok(a.isConsigned({ pid: 'inconnu' }) === false, 'un article absent du catalogue n’est jamais réputé en dépôt-vente');

  /* L'INTERRUPTEUR, exécuté : option éteinte, la notion n'existe plus — un
     article resté marqué compte comme n'importe quel autre. C'est le contrôle
     qui dit que « éteint par défaut » est un comportement, pas une intention. */
  const off = build()(PROD, { KiwiConfig: { features: {} } });
  ok(off.depotOn() === false, 'sans clé, l’option est éteinte');
  ok(off.consignedOf(lines) === 0, 'éteinte, aucune ligne n’est attribuée à un déposant');
  ok(off.isConsignedProduct(PROD.bougie) === false, 'éteinte, aucun repère B ne s’affiche');
  const strict = build()(PROD, { KiwiConfig: { features: { depotvente: 'true' } } });
  ok(strict.depotOn() === false, 'seule la valeur booléenne true allume l’option (pas la chaîne)');
  const noCfg = build()(PROD, {});
  ok(noCfg.depotOn() === false, 'sans /api/config (démo, Pages, backend injoignable) l’option est éteinte');
}

/* 12. CATÉGORIE A / B — le tableau de bord garde le choix A/B complet. La
 * caisse ne peut créer qu'avec l'autorisation God Mode explicite ; sans elle,
 * le garde bloque le chemin avant toute mutation du catalogue. */
{
  const proSrc = maisonSource(pagesProSource());

  // a) l'édition caisse reste fermée par défaut, et ne s'ouvre que sur true
  ok(/function openNewProduct\((?:scanned)?\)\s*\{\s*if \(!catalogueAdminEnabled\(\)\) \{ catalogDashboardOnly\(\); return; \}/.test(jsSrc),
    'la caisse bloque la création d’article tant que God Mode ne l’autorise pas');
  ok(/catalogueAdminEnabled = tillInventoryAllowed/.test(jsSrc) && /on === true \|\| \(on !== false && [^\n]*=== 'epicerie'/.test(fs.readFileSync(path.join(path.dirname(jsPath), 'till-inventory-access.js'), 'utf8')),
    'seule la valeur booléenne true ouvre la gestion complète sur caisse (un supermarché l’a d’office, sauf refus)');

  // b) le formulaire de création propose A et B, et n'en pré-coche aucune
  const abField = proSrc.slice(proSrc.indexOf('function _bqxAbField'), proSrc.indexOf('function _bqxWireAb'));
  ok(/value="outright"/.test(abField) && /value="consignment"/.test(abField), 'le formulaire propose les deux catégories');
  ok(/const own = p \? \(p\.ownership === 'consignment' \? 'consignment' : 'outright'\) : '';/.test(abField),
    'à la création (p absent) aucune des deux n’est pré-cochée');
  ok(/_bqxAbField\(null\)/.test(proSrc) && /_bqxAbField\(p\)/.test(proSrc),
    'le champ est monté dans les DEUX formulaires : création et modification');

  // c) rien n'est créé tant que la catégorie n'est pas choisie
  const newSave = proSrc.slice(proSrc.indexOf("handlers['bqx-new-save']"), proSrc.indexOf("/* edit / delete product */"));
  ok(/const ab = _bqxAbRead\(b\);[\s\S]{0,240}if \(_bqxAbOn\(\) && !ab\) \{[\s\S]{0,160}return; \}/.test(newSave),
    'la création refuse d’enregistrer tant qu’aucune catégorie n’est choisie');
  ok(newSave.indexOf('if (_bqxAbOn() && !ab)') < newSave.indexOf('addProduct'),
    'le refus tombe AVANT addProduct : aucun article n’est créé à moitié');
  ok(/ownership: ab \? ab\.ownership : 'outright'/.test(newSave) && /consignor: ab \? ab\.consignor : ''/.test(newSave),
    'le choix voyage jusqu’au catalogue partagé, et l’option éteinte retombe sur « achetée ferme »');
  ok(/ownership: ab \? ab\.ownership : undefined/.test(proSrc),
    'à la modification, un formulaire sans choix laisse la valeur en base au lieu de la réécrire');

  // e) la caisse propose aussi la photo et ne sauvegarde que l’URL R2
  ok(/function productPhotoField\(photo\)/.test(jsSrc) && /data-mzi-photo-input/.test(jsSrc),
    'le formulaire caisse propose une photo à la création et à la modification');
  ok(/KiwiPlatformOps && window\.KiwiPlatformOps\.uploads/.test(jsSrc) && /uploader\.upload\(file, \{ merchant: merchantSlug\(\)/.test(jsSrc),
    'la caisse envoie le fichier par le transport média partagé, dans le tenant appairé');
  ok(/photo:media\.photo/.test(jsSrc) && /photo: media\.photo/.test(jsSrc),
    'création et modification ne conservent que l’URL de la photo dans le catalogue');

  // d) le repère B, des deux côtés
  ok(/class="bqx-ab-b"[^`]*>B</.test(proSrc), 'la grille d’inventaire marque les articles B');
  const headAt = proSrc.indexOf('<div class="kx-sku-head">');
  const gridCard = proSrc.slice(headAt, proSrc.indexOf('bqx-card-cols', headAt));
  ok(/p\.ownership === 'consignment'/.test(gridCard) && /bqx-ab-b/.test(gridCard),
    'le repère de la grille est conditionné à la catégorie B, pas posé sur tout le monde');
  const tag = /<span class="mz-consign-tag" title="([^"]*)">([^<]*)<\/span>/.exec(jsSrc);
  ok(!!tag && tag[2].trim() === 'B', `la caisse affiche « B » à côté de l’article (obtenu « ${tag ? tag[2] : '—'} »)`);
  ok(!!tag && tag[1].trim() === 'Catégorie B',
    'l’infobulle nomme la catégorie et rien d’autre : le traitement comptable ne se lit pas dans l’interface');
  /* La catégorie se NOMME, elle ne s'explique pas. Décision de la patronne
     (2026-08-19) : « no need to mention hors recette anywhere ». Le calcul reste
     ce qu'il est — c'est le vocabulaire de l'écran qui change. */
  const shown = [proSrc, jsSrc].map((src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''));
  ok(shown.every((src) => !/hors recette|dans la recette|votre recette/.test(src)),
    'aucune surface cliente n’explique le traitement de la recette');
  ok((jsSrc.match(/mz-consign-tag/g) || []).length >= 3,
    'le repère suit l’article partout où il se montre (grille, liste, fiche)');
}

/* 13. L'INTERRUPTEUR — posé par l'opérateur, éteint partout ailleurs.
 * Trois surfaces doivent s'accorder : la console opérateur qui le pose, le
 * tableau de bord qui pose la question, la caisse qui marque l'article. Une
 * seule qui oublie la garde, et l'option est « allumée » chez tout le monde. */
{
  const adminSrc = maisonSource(adminConsoleSource());
  const proSrc2 = maisonSource(pagesProSource());

  // a) la console : un interrupteur, sur le métier boutique, éteint par défaut
  const optin = adminSrc.slice(adminSrc.indexOf('var OPTIN_MODULES'), adminSrc.indexOf('var ADDON_MODULES'));
  ok(/boutique:\s*\[/.test(optin) && /key:'depotvente'/.test(optin),
    'l’option vit dans la console opérateur, côté boutique');
  ok(/key:'depotvente'[^}]*off:true/.test(optin),
    'elle est marquée off:true — clé absente ⇒ éteinte, comme Order Pro');
  ok(/{ title:'Options à la demande', items:\(OPTIN_MODULES\[base\] \|\| \[\]\)(\.filter\(function\(m\)\{ return m\.group !== 'pay'; \}\))? }/.test(adminSrc),   // les moyens de paiement ont leur propre bande
    'la bande n’apparaît que pour les métiers qui en ont une');
  ok(/Object\.keys\(OPTIN_MODULES\)\.forEach/.test(adminSrc),
    'le journal d’audit sait nommer la clé (moduleLabel la connaît)');

  // b) les deux consommateurs comparent STRICTEMENT à true
  [['assets/pages-pro.js', proSrc2], ['assets/pos-maison.js', jsSrc]].forEach(([name, src]) => {
    ok(/window\.KiwiConfig\.features\.depotvente === true/.test(src),
      `${name} exige features.depotvente === true`);
    ok(!/features\.depotvente\s*(\|\||\?\?|!==\s*false)/.test(src),
      `${name} ne se contente pas d’une clé « pas fausse »`);
  });

  // c) la caisse redessine si l’option arrive après le premier rendu
  ok(/addEventListener\('kiwi-config'/.test(jsSrc) && /_depotWas/.test(jsSrc),
    'la caisse se redessine quand /api/config arrive après le premier rendu');

  // d) le tableau de bord ne pose pas la question quand l’option est éteinte
  ok(/function _bqxAbField\(p\) \{\s*\n\s*if \(!_bqxAbOn\(\)\) return '';/.test(proSrc2),
    'formulaire : option éteinte ⇒ aucun champ A/B rendu');
  ok(/_bqxAbOn\(\) && p\.ownership === 'consignment'/.test(proSrc2),
    'grille : option éteinte ⇒ aucun repère B');
}

/* Tickets #0017/R4 · le VRAI bloc prix (promoForLine + lineDeal) exécuté avec
 * un moteur promo bouchonné par kind : la pièce reçoit la promo convertie
 * (percent sur base pièce, amount divisé, fixed ramené), jamais le prix du
 * set ; l'affichage et l'encaissement partagent le même calcul. */
{
  const from = jsSrc.indexOf('  function promoFor(pid) {');
  const to = jsSrc.indexOf('  const linePromo = (ln) => lineDeal(ln).promo;');
  ok(from > 0 && to > from, 'le bloc prix est isolable dans la source');
  const block = jsSrc.slice(from, to);
  const mkApi = (rule) => {
    const fakeWindow = rule ? { KiwiPromos: { priceFor: (item) => {
      const was = Math.max(0, Math.round(Number(item.price) || 0));
      let price;
      if (rule.kind === 'percent') price = Math.round(was * (100 - rule.value) / 100);
      else if (rule.kind === 'amount') price = was - rule.value;
      else price = rule.value;
      price = Math.max(0, Math.min(was, Math.round(price)));
      if (price >= was) return null;
      return { price, was, off: was - price, promo: { name: 'P', id: 'p1', kind: rule.kind, value: rule.value }, badge: '-x' };
    } } } : null;
    const P = { svc1: { price: 1200, servicePieces: 18 } };
    const stockOf = () => 99;
    const sizesOf = (p) => Object.keys(p.sizes || {});
    const looseOf = () => 0;
    // eslint-disable-next-line no-new-func
    /* le même arrondi que la caisse : au centime inférieur (décision 2026-10-26) */
    const shelfSrc = (jsSrc.match(/  const shelf = [^\n]+\n/) || [''])[0];
    return new Function('P', 'window', 'stockOf', 'sizesOf', 'looseOf', shelfSrc + block + '\n; return { promoForLine, lineDeal, lineBase: (ln) => lineDeal(ln).price };')(P, fakeWindow || {}, stockOf, sizesOf, looseOf);
  };
  const pct = mkApi({ kind: 'percent', value: 10 });
  ok(pct.lineBase({ pid: 'svc1' }) === 1080, 'set 1200 + promo -10% → 1080');
  ok(pct.lineBase({ pid: 'svc1', isPiece: true, customPrice: 120 }) === 108,
    'pièce 120 + percent sur base pièce → 108 (pas 1080 du set)');
  const amt = mkApi({ kind: 'amount', value: 180 });
  ok(amt.lineBase({ pid: 'svc1', isPiece: true, customPrice: 120 }) === 110,
    'amount 180 / 18 pièces → 120 − 10 = 110 (pas 0 du set − 180)');
  const fix = mkApi({ kind: 'fixed', value: 1080 });
  ok(fix.lineBase({ pid: 'svc1', isPiece: true, customPrice: 120 }) === 60,
    'fixed 1080 / 18 pièces → 60');
  const none = mkApi(null);
  ok(none.lineBase({ pid: 'svc1' }) === 1200, 'sans moteur promo, prix catalogue');
  ok(none.lineBase({ pid: 'svc1', isPiece: true, customPrice: 120 }) === 120, 'sans moteur, prix pièce catalogue');
  ok(pct.lineDeal({ pid: 'svc1', promo: { price: 100 } }).price === 100, 'estampille plus basse conservée');
  ok(none.lineBase({ pid: 'svc1', isPiece: true, customPrice: 84.9 }) === 84.9, 'pièce à 84,90 garde ses centimes (décision 2026-10-26)');
  ok(pct.lineBase({ pid: 'svc1', isPiece: true, customPrice: 125 }) === 112.5, 'pièce 125 − 10 % = 112,50 garde ses centimes, jamais 113');
}

console.log(`\n✓ ${passed} controls green (${failures.length} failure(s))`);
if (failures.length) {
  process.exit(1);
}
