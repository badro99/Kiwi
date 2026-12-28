#!/usr/bin/env node
/* La fiche d'une vente au tableau de bord · assets/sale-sheet.js
 *
 *   node tools/sale-sheet-test.mjs
 *
 * Avant le 25 décembre 2026, toucher une vente ouvrait la fiche de la démo : une
 * table, des couverts et des heures de cuisine déduits, même sur la vente d'une
 * boutique, et une « annulation » qui ne touchait que l'écran.
 *
 * Ici les règles seules, sur le vrai fichier, dans un bac à sable :
 *   1. la fiche ne dit que ce que la vente porte (statut, articles, parts payées) ;
 *   2. « Annuler la vente » n'est proposé que là où le serveur l'accepterait ;
 *   3. rien ne part au premier toucher, et la question dit quoi rendre au client ;
 *   4. chaque refus du serveur a sa phrase, un refus définitif retire le bouton ;
 *   5. un libellé hostile reste du texte.
 * Le parcours à l'écran, avec une vraie caisse : tools/sale-sheet-browser-test.mjs. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const SRC = read('assets/sale-sheet.js');
let checks = 0;
const check = (yes, msg) => { assert.ok(yes, msg); checks++; console.log('  ✓ ' + msg); };
const flat = (html) => String(html).replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/[\u2066\u2069]/g, '').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/[\s\u00a0\u202f]+/g, ' ').trim();

/* Une fiche ouverte sans navigateur : le pied garde son HTML, un « toucher » est
   l'attribut du bouton visé, et un bouton absent du HTML ne se touche pas. */
function load({ real = true, snapshot = null, lang = 'fr', trade = 'boutique', sales = [], refunds = [], fixable = true } = {}) {
  const log = { toasts: [], posts: [], removed: [], events: [], demo: [], fixed: [], opened: [] };
  const node = () => ({ id: '', textContent: '', appendChild() {} });
  const document = {
    documentElement: { lang, appendChild() {} }, head: node(), getElementById: () => null, createElement: node, addEventListener() {},
    dispatchEvent(e) {
      log.events.push(e);
      if (e.type === 'kiwi-sales-channels') e.detail.labelOf = (id) => (id === 'pfmonpanier' ? 'Mon Panier' : id === 'glovo' ? 'Glovo' : '');
    },
  };
  let answer = { status: 200, body: { ok: true } };
  const window = {
    Kiwi: {
      handlers: { 'open-order': (el) => log.demo.push(el) },
      toast: (title, o = {}) => log.toasts.push({ title, ...o }),
      saleMethod: { eligible: () => fixable, open: (c) => log.fixed.push(c) },
      drawer(o) {
        const box = { ...o, closed: false, close() { box.closed = true; }, on: null };
        const parts = {}, part = (sel) => (parts[sel] = parts[sel] || { focus() {}, disabled: false, textContent: '' });
        box.bar = { innerHTML: o.foot, querySelector: (sel) => (box.bar.innerHTML.includes(sel.slice(1, -1)) ? part(sel) : null) };
        box.el = { querySelector: (sel) => (sel === '.kiwi-drawer-foot' ? box.bar : null), addEventListener: (_t, fn) => { box.on = fn; } };
        box.touch = (attr) => {
          assert.ok((box.bar.innerHTML + box.body).includes(attr), 'bouton absent : ' + attr);
          box.on({ target: { closest: (sel) => (sel === `[${attr}]` ? part(sel) : null) } });
        };
        box.part = part;
        log.opened.push(box);
        return box;
      },
    },
    KiwiEnv: { isReal: () => real },
    KiwiLive: { snapshotStatus: () => snapshot, merchant: () => 'banc' },
    KiwiI18n: { getLang: () => lang },
    KiwiVenue: { getVenue: () => 'v-banc', getVenueType: () => trade, getCurrentVenueData: () => ({ name: 'Boutique banc' }) },
    KiwiSales: { list: () => sales, remove: (v, cursors) => log.removed.push([v, ...cursors]) },
    KiwiRefunds: { list: () => refunds },
    open: (url) => log.sent = decodeURIComponent(url),
  };
  class CustomEvent { constructor(type, o = {}) { this.type = type; this.detail = o.detail; } }
  const fetch = async (url, o) => {
    log.posts.push({ url, body: JSON.parse(o.body) });
    if (answer === 'offline') throw new TypeError('network');
    return { ok: answer.status < 400, status: answer.status, json: async () => answer.body };
  };
  const ctx = vm.createContext({ window, document, CustomEvent, fetch, setTimeout: (fn) => fn(), Intl, Date, console });
  vm.runInContext(SRC, ctx, { filename: 'sale-sheet.js' });
  const K = window.Kiwi;
  return {
    K, log, sheet: K.saleSheet, reply: (a) => { answer = a; },
    touch: (dataset) => K.handlers['open-order']({ dataset }),
    text: (s) => flat(K.saleSheet.view(s).body), last: () => log.opened.at(-1), foot: () => flat(log.opened.at(-1).bar.innerHTML), window,
  };
}
const settle = () => new Promise((r) => setTimeout(r, 5));

const TS = Date.UTC(2026, 11, 24, 15, 30);
const sale = (o = {}) => ({ saleId: 'sale-1', cursor: 41, ref: '1041', ts: TS, amount: 149.5, amountCents: 14950, method: 'cash', label: '', seller: 'Nadia', origin: 'caisse', lines: [{ name: 'Foulard soie', qty: 1, total: 149.5 }], ...o });

console.log('\n1 · ce que la fiche dit');
{
  const b = load();
  let t = b.text(sale());
  check(/149,50 MAD .*Encaissée.*Encaissé par Nadia.*Passée sur Caisse.*Foulard soie.*Paiement Espèces 149,50 MAD/.test(t), 'une vente en espèces : montant, vendeuse, caisse, article, moyen de paiement');
  for (const [method, paymentParts] of [['compte', [{ method: 'compte', amountCents: 14950 }]], ['platform', null], ['complimentary', null]]) {
    const said = load().text(sale({ method, paymentParts }));
    check(/Vendu par Nadia/.test(said) && !/Encaissé par/.test(said), 'rien n’a été encaissé ici (' + method + ') : « Vendu par », pas « Encaissé par »');
  }
  check(!/couverts|Table|cuisine|TVA/i.test(t), 'ni table, ni couverts, ni cuisine, ni TVA inventés sur la vente d’une boutique');
  check(!/Total/.test(t), 'un seul article sans remise : le total ne se répète pas');
  {
    const r = load({ trade: 'restaurant' });
    r.window.KiwiClients = { get: (id) => (id === 'c1' ? { id, name: 'Salma <b>' } : null) };
    r.window.KiwiTrades = { CHANNELS: { takeaway: { fr: 'À emporter' } } };
    const said = r.text(sale({ server: 'Karim', clientId: 'c1', channel: 'takeaway' }));
    check(/Encaissé par Nadia Servi par Karim Client Salma &lt;b&gt; (Commande|Type) À emporter Passée sur Caisse/.test(said), 'restaurant : qui a encaissé, qui a servi, le client, le genre de commande (Browse, 28 déc.)');
    check(!/Servi par|Client/.test(r.text(sale({ server: 'Nadia', clientId: 'disparu' }))), 'une même personne ne se dit pas deux fois, une fiche client introuvable ne se devine pas');
  }
  t = b.text(sale({ lines: [] }));
  check(/Le détail des articles n’a pas été enregistré/.test(t), 'une vente sans articles le dit, elle n’en invente pas');
  t = b.text(sale({ amount: 400, amountCents: 40000, grossAmountCents: 45000, discountAmountCents: 5000, tipCents: 1000, lines: [{ name: 'Robe Lina', qty: 1, total: 400 }] }));
  check(/Avant remise 450,00 MAD Remise − 50,00 MAD Pourboire 10,00 MAD Total 400,00 MAD/.test(t), 'remise et pourboire : ce que la vente a enregistré, puis le total');
  t = b.text(sale({ method: 'split', paymentParts: [{ method: 'cash', amountCents: 5000 }, { method: 'credit', amountCents: 9950 }] }));
  check(/Espèces 50,00 MAD Avoir ou carte cadeau 99,50 MAD/.test(t) && /Encaissée/.test(t), 'un paiement en deux : une ligne par part');
  t = b.text(sale({ amount: 0, amountCents: 0, method: 'credit' }));
  check(/149,50 MAD Réglée par avoir/.test(t) && /Avoir ou carte cadeau 149,50 MAD/.test(t), 'tout en avoir : la valeur du panier, jamais « 0,00 encaissé »');
  t = b.text(sale({ amount: 0, amountCents: 0, method: 'delivery' }));
  check(/À recevoir/.test(t) && /Livraison · à recevoir 149,50 MAD/.test(t), 'une livraison à encaisser est « à recevoir »');
  t = b.text(sale({ method: 'split', amountCents: 5000, paymentParts: [{ method: 'cash', amountCents: 5000 }, { method: 'delivery', amountCents: 9950 }] }));
  check(/En partie à recevoir/.test(t), 'un acompte puis une livraison : en partie à recevoir');
  t = b.text(sale({ amount: 0, amountCents: 0, method: 'complimentary' }));
  check(/Offerte/.test(t), 'un ticket offert se dit offert');
  const g = b.sheet.view(sale({ label: 'Carte cadeau CC-2SFC', lines: [], amount: 200, amountCents: 20000 }));
  check(g.title === 'Carte cadeau CC-2SFC' && g.f.giftCard, 'la vente d’une carte cadeau porte son nom');
  const r = b.sheet.view({ kind: 'refund', cursor: 9, saleId: 'x', ts: TS, amount: -80, amountCents: -8000, method: 'cash', ref: '1041', actor: 'Nadia', lines: [] });
  check(r.title === 'Remboursement' && /− 80,00/.test(flat(r.body)) && /Rendu au client/.test(flat(r.body)), 'un remboursement est un remboursement, en moins');
}
{
  const resto = load({ trade: 'restaurant' });
  check(/Glovo 90,00 MAD/.test(resto.text(sale({ method: 'platform', channel: 'glovo', amount: 90, amountCents: 9000 }))), 'une commande de plateforme porte le nom de la plateforme');
  check(/Mon Panier 90,00 MAD/.test(resto.text(sale({ method: 'platform', channel: 'pfmonpanier', amount: 90, amountCents: 9000 }))), 'une plateforme ajoutée par le commerçant aussi');
  check(/Réglée par avoir/.test(resto.text(sale({ method: 'credit', amount: 0, amountCents: 0 }))), 'au restaurant, « crédit » est un avoir qui paie');
  const t = load({ trade: 'epicerie' }).text(sale({ method: 'credit', amount: 0, amountCents: 0 }));
  check(/À recevoir/.test(t) && !/Réglée par avoir/.test(t), 'dans un commerce à carnet, « crédit » est une dette du client');
}

console.log('\n2 · quand « Annuler la vente » est proposé');
{
  const can = (o, env) => load(env).sheet.cancellable(sale(o));
  check(can({}), 'une vraie vente synchronisée');
  check(!can({}, { real: false }), 'jamais en démo');
  check(!can({}, { snapshot: { phase: 'complete' } }), 'jamais dans la vue opérateur, en lecture seule');
  check(!can({ saleId: '' }) && !can({ cursor: 0 }), 'jamais sur une vente que le serveur ne connaît pas encore');
  check(!can({ kind: 'refund' }) && !can({ amount: -10 }), 'jamais sur un remboursement');
  check(!can({ voided: true }) && !can({ voidTs: TS }), 'jamais deux fois');
  check(!can({ channel: 'historique' }), 'jamais sur une vente reprise d’avant Kiwi');
}

console.log('\n3 · la question, puis l’annulation');
{
  const b = load({ sales: [sale()] });
  b.touch({ sale: '41' });
  const box = b.last();
  check(!!box && /Annuler la vente Envoyer le reçu Fermer/.test(b.foot()), 'toucher la rangée ouvre la fiche, avec ses trois boutons');
  box.touch('data-ksh-cancel');
  check(b.log.posts.length === 0, 'le premier toucher ne fait que demander');
  check(/Annuler cette vente \? 149,50 MAD sortent des chiffres/.test(b.foot()) && /Rendez la somme en espèces/.test(b.foot()), 'la question dit ce qui sort des chiffres et quoi rendre');
  check(/Les articles reviennent en stock dès que la caisse est ouverte/.test(b.foot()), 'en boutique, le stock revient par la caisse : la fiche le dit');
  box.touch('data-ksh-keep');
  check(/Annuler la vente/.test(b.foot()) && b.log.posts.length === 0, '« Garder la vente » revient en arrière');
  box.touch('data-ksh-cancel'); box.touch('data-ksh-yes'); box.touch('data-ksh-yes'); await settle();
  check(b.log.posts.length === 1, 'deux touchers sur « Oui » n’envoient qu’une annulation');
  assert.deepEqual(b.log.posts[0], { url: '/api/sale/cancel', body: { merchant: 'banc', id: 'sale-1', source: 'dashboard' } });
  check(box.closed && b.log.toasts.at(-1).title === 'Vente annulée', 'la fiche se ferme et le dit');
  assert.deepEqual(b.log.removed, [['v-banc', 41]]);
  const ev = b.log.events.find((e) => e.type === 'kiwi-sales-voided');
  check(ev && ev.detail.source === 'sale-sheet' && ev.detail.ids[0] === 'sale-1', 'la copie locale sort tout de suite et les écrans sont prévenus');
}
{
  const told = async (o, env) => { const s = sale(o), b = load({ sales: [s], ...env }); b.touch({ sale: '41' }); b.last().touch('data-ksh-cancel'); return b.foot(); };
  check(/Rendez la somme sur la carte, depuis le terminal de paiement/.test(await told({ method: 'card' })), 'payée par carte : rendre sur la carte');
  check(/L’avoir revient au client/.test(await told({ method: 'credit', amount: 0, amountCents: 0 })) && !/sortent des chiffres/.test(await told({ method: 'credit', amount: 0, amountCents: 0 })), 'payée en avoir : l’avoir revient, aucun montant ne sort');
  check(/La carte cadeau ne marchera plus/.test(await told({ label: 'Carte cadeau CC-2SFC', lines: [], amount: 200, amountCents: 20000 })), 'la vente d’une carte : la carte ne marchera plus');
  check(/Le stock utilisé revient/.test(await told({}, { trade: 'restaurant' })), 'au restaurant, le stock revient par le serveur');
  check(/plateforme/i.test(await told({ method: 'platform', channel: 'glovo' }, { trade: 'restaurant' })), 'une commande de plateforme : dire où l’annuler aussi');
}

console.log('\n4 · les refus');
{
  const refuse = async (error, status = 409) => { const b = load({ sales: [sale()] }); b.reply(error === 'offline' ? 'offline' : { status, body: { error } }); b.touch({ sale: '41' }); b.last().touch('data-ksh-cancel'); b.last().touch('data-ksh-yes'); await settle(); return b; };
  let b = await refuse('gift-card-used');
  check(/Cette carte cadeau a déjà servi/.test(b.foot()) && !/Annuler la vente|Oui, annuler/.test(b.foot()) && b.log.removed.length === 0, 'refus définitif : la raison reste, le bouton part, la vente reste');
  b = await refuse('sale-has-refunds');
  check(/déjà été remboursée ou transformée en avoir/.test(b.foot()), 'une vente déjà remboursée le dit');
  b = await refuse('offline');
  check(/Oui, annuler/.test(b.foot()) && /Pas de connexion/.test(b.last().part('[data-ksh-err]').textContent), 'hors réseau : la raison, et on peut réessayer');
  b.reply({ status: 200, body: { ok: true } }); b.last().touch('data-ksh-yes'); await settle();
  check(b.last().closed && b.log.posts.length === 2, 'le second essai passe');
  b = await refuse('quelque-chose-de-neuf', 500);
  check(/L’annulation n’a pas abouti/.test(b.last().part('[data-ksh-err]').textContent), 'un refus inconnu a quand même une phrase');

  const codes = new Set([...read('functions/api/sale/cancel.js').matchAll(/error: '([a-z-]+)'/g)].map((m) => m[1]));
  /* la réouverture d'une note et l'annulation à la caisse ont leurs propres refus : la fiche ne les rencontre pas */
  const elsewhere = new Set(['bad-json', 'bad-table', 'invalid-source', 'cashier-reopen-required', 'floor-table-required', 'reopen-failed', 'table-occupied', 'table-visit-required',
    'visit-lookup-unavailable', 'visit-not-payment-closed', 'visit-still-open', 'sale-not-current-business-day', 'sale-too-old', 'till-required', 'owner-approval-invalid', 'cancel-failed']);
  const table = SRC.slice(SRC.indexOf('const ERR = {'), SRC.indexOf('const FINAL'));
  const missing = [...codes].filter((c) => !elsewhere.has(c) && !table.includes(`'${c}'`));
  check(codes.size > 25 && missing.length === 0, `chaque refus de la route a sa phrase (${missing.join(', ') || 'aucun oublié'})`);
}
{
  const b = load({ sales: [sale()] }); b.reply({ status: 200, body: { ok: true, cheques: [{ id: 'ch-1' }] } });
  let asked = ''; b.K.handlers['nav-cheques'] = (_e, arg) => { asked = arg; };
  b.touch({ sale: '41' }); b.last().touch('data-ksh-cancel'); b.last().touch('data-ksh-yes'); await settle();
  const t = b.log.toasts.at(-1); t.action.onClick();
  check(/Un chèque payait ce ticket/.test(t.title) && asked === 'cheque:ch-1', 'un chèque encore en portefeuille est signalé, avec le chemin pour l’annuler');
}

console.log('\n5 · le reste de la fiche');
{
  const b = load({ sales: [sale({ label: 'Table 4' })] });
  b.touch({ sale: '41' }); b.last().touch('data-ksh-send');
  check(/^https:\/\/wa\.me\/\?text=Boutique banc\nVente · 1041/.test(b.log.sent) && /1 × Foulard soie · 149,50 MAD/.test(b.log.sent) && /Espèces : 149,50 MAD/.test(b.log.sent), 'le reçu WhatsApp porte la boutique, le ticket, les articles et le paiement');
  b.last().touch('data-ksh-fix'); check(b.last().closed && b.log.fixed[0] === 41, '« Corriger le paiement » ouvre la correction de cette vente');
  check(!/data-ksh-fix/.test(load({ fixable: false }).sheet.view(sale()).body), 'et n’apparaît pas là où la correction serait refusée');
  b.touch({ sale: '999' }); check(/n’est plus dans les livres/.test(b.log.toasts.at(-1).title), 'une vente partie entre-temps : dit, sans fiche vide');
  b.touch({ orderKey: 'demo-1' }); check(b.log.demo.length === 1, 'une rangée de la démo garde la fiche de la démo');
  b.window.__kiwiFeedOrders = { k9: { sale: '41' } }; b.touch({ orderKey: 'k9' }); check(b.log.opened.length === 2, 'une rangée de l’accueil retrouve sa vente');
}
{
  const EVIL = '<img src=x onerror="window.__pwn=1">';
  const b = load({ trade: 'restaurant' });
  const v = b.sheet.view(sale({ label: EVIL, ref: EVIL, seller: EVIL, cursor: '"><script>x</script>', method: 'platform', channel: '<script>x', lines: [{ name: EVIL, qty: 1, total: 1 }, { name: '"><svg onload=1>', qty: 2, total: 4 }] }));
  check(!/<(img|script|svg)/i.test(v.body) && /&lt;img src=x/.test(v.body), 'un libellé, un nom ou un article hostile reste du texte');
  b.window.KiwiSales.list = () => [sale({ cursor: '"><img src=x>', label: EVIL })];
  b.touch({ sale: 'sale-1' }); check(!/<img/i.test(b.last().body + b.last().foot), 'y compris dans la fenêtre elle-même');
}
{
  const keys = (l) => { const m = SRC.match(new RegExp(`\\n    ${l}: \\{([\\s\\S]*?)\\n    \\},`)); return [...m[1].matchAll(/(?:^|[{,\s])([a-zA-Z]+): (?:'|\(|\{)/g)].map((x) => x[1]).sort().join(' '); };
  check(keys('fr') === keys('en') && keys('fr') === keys('ar') && keys('fr').length > 400, 'les trois langues ont les mêmes phrases');
  check(/حصّلها/.test(load({ lang: 'ar' }).text(sale())) && /Taken by/.test(load({ lang: 'en' }).text(sale())), 'la fiche parle la langue du tableau de bord');
  check(!/—/.test(SRC) && !/italic/.test(SRC), 'ni tiret long ni italique');
}
console.log(`\n✓ sale-sheet-test · ${checks} checks`);
