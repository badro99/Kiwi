#!/usr/bin/env node
import { word } from '../functions/api/_rules-order-words.js';
import orderProTestSource from './orderpro-test-source.cjs';
// OrderPro · ce que le client voit de SES commandes (audit 2026-10-14).
//
// Exécute les fonctions livrées de OrderPro.html dans un bac à sable :
//   · les prix gardent leurs centimes (14,50 + 3,50 = 18, pas 18,5) ;
//   · une commande refusée sort de l'addition et du partage ;
//   · « Mes commandes » survit à un rechargement de la page, pour la même
//     session seulement ;
//   · le refus d'une commande PRÉCÉDENTE est annoncé, avec son numéro ;
//   · un plat retiré à la caisse sort aussi de l'addition du téléphone, et le
//     client le lit (il le voyait encore, au prix plein, 24 déc. 2026) ;
//   · l'écran de confirmation ne dit « en cuisine » qu'une fois acceptée ;
//   · une file pleine ne dit pas « réessayez » ;
//   · à emporter, chaque commande a son écran : refusée, prête, remise ou
//     retrouvée après un rechargement, le téléphone dit où elle en est, et un
//     panier en cours n'est jamais perdu (24 déc. 2026).
// Run: node tools/orderpro-guest-bill-test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = orderProTestSource();
function slice(start, end) {
  const a = src.indexOf(start), b = src.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, 'production slice exists: ' + start.trim().slice(0, 40));
  return src.slice(a, b);
}
const moneySource = slice('    const cur = () => ', '\n    function lineKey(');
const sentSource = slice('    const ORDER_DONE = new Set', '    /* Aucun pourboire présélectionné');
const statusSource = slice('    function onOrderStatus(id, status, kept) {', '    function applyOrderStatus(status) {');
const followSource = slice('    const dishRow = ', '    /* ============ toast');
/* r22 · onOrderStatus rebuilds the bill through keepSplitAcross (the split sheet keeps its owners). */
const keepSplitSource = slice('    function keepSplitAcross(rebuild) {', '    function confirmSplit() {');

let passed = 0, failed = 0;
function ok(name, run) {
  try { run(); passed++; console.log('  ✓ ' + name); }
  catch (e) { failed++; console.log('  ✗ ' + name + '\n      ' + e.message.split('\n')[0]); }
}

function guest(storage = new Map(), lang = 'fr') {
  const toasts = [], applied = [], rendered = [], recap = { innerHTML: '' };
  const ctx = vm.createContext({
    Math, Number, String, JSON, Set, Array, isFinite,
    currentLang: lang, t: (k) => ({ currency: 'MAD', order_refused_n: 'Commande {n} refusée' })[k] || k,
    NET: { slug: 'cafe' }, SESSION: { id: 'tsx-A' },
    localStorage: {
      getItem: (k) => storage.has(k) ? storage.get(k) : null,
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
      key: (i) => [...storage.keys()][i] ?? null,
      get length() { return storage.size; },
    },
    $: (sel) => (sel === '#success-items' ? recap : { classList: { contains: () => sel === '#bill-sheet' } }),
    orderMode: 'table', nameOf: (id) => id, escapeHtml: (s) => s,
    describeOptions: (l) => (l.options && l.options.cuisson) || '',
    renderBill: () => rendered.push(1), setTipPercent() {}, tipPercent: 0,
    showToast: (m) => toasts.push(m), applyOrderStatus: (s) => applied.push(s), paintOrderPill() {},
    currentOrderId: '', sentOrders: [], sentLines: [], sessionTotal: 0,
  });
  vm.runInContext(moneySource + sentSource + followSource + statusSource + keepSplitSource
    + '\nglobalThis.api = { fmtAmount, money, toCents, rebuildSent, saveSent, loadSent, clearSent, onOrderStatus, servedLines };', ctx);
  return { ctx, api: ctx.api, toasts, applied, rendered, recap, storage };
}
const order = (id, number, total, lines) => ({ id, number, status: 'pending', total, lines });

console.log('OrderPro · l’addition du client');

ok('les centimes restent : 14,50 + 3,50 = 18 MAD, 14,50 s’écrit 14,50', () => {
  const { api } = guest();
  assert.equal(api.money(14.5 + 3.5), '18 MAD');
  assert.equal(api.money(14.5), '14,50 MAD');
  assert.equal(api.money(3 * 14.55), '43,65 MAD');
  assert.equal(guest(new Map(), 'en').api.fmtAmount(18.5), '18.50');
});
ok('la carte n’arrondit plus le prix au dirham', () => {
  assert.ok(/price: Math\.max\(0, toCents\(it\.price\) \/ 100\)/.test(src));
  assert.ok(!/price: Math\.max\(0, Math\.round\(Number\(it\.price\)/.test(src));
});
ok('aucun prix n’est écrit sans passer par money()/fmtAmount()', () => {
  assert.deepEqual((src.match(/\$\{[^{}`]+\} \$\{cur\(\)\}/g) || []).filter((m) => !m.includes('fmtAmount')), []);
});

ok('une commande refusée sort de l’addition, les autres restent', () => {
  const g = guest();
  g.ctx.sentOrders.push(order('ord-a', '61', 108, [{ id: 'cafe', qty: 1, unitPrice: 18 }, { id: 'tajine', qty: 1, unitPrice: 90 }]));
  g.ctx.sentOrders.push(order('ord-b', '62', 35, [{ id: 'tarte', qty: 1, unitPrice: 35 }]));
  g.api.rebuildSent();
  assert.equal(g.ctx.sessionTotal, 143);
  g.ctx.currentOrderId = 'ord-b';
  g.api.onOrderStatus('ord-a', 'rejected');
  assert.equal(g.ctx.sessionTotal, 35);
  assert.deepEqual(g.ctx.sentLines.map((l) => l.id), ['tarte']);
  assert.equal(g.rendered.length, 1, 'an open bill re-renders');
});
ok('le refus d’une commande PRÉCÉDENTE est annoncé avec son numéro', () => {
  const g = guest();
  g.ctx.sentOrders.push(order('ord-a', '61', 20, [{ id: 'jus', qty: 1, unitPrice: 20 }]));
  g.ctx.sentOrders.push(order('ord-b', '62', 35, [{ id: 'tarte', qty: 1, unitPrice: 35 }]));
  g.ctx.currentOrderId = 'ord-b';
  g.api.onOrderStatus('ord-a', 'rejected');
  assert.deepEqual(g.toasts, ['Commande 61 refusée']);
  assert.deepEqual(g.applied, [], 'the screen belongs to the latest order');
  g.api.onOrderStatus('ord-b', 'accepted');
  assert.deepEqual(g.applied, ['accepted']);
});
ok('« Mes commandes » survit au rechargement, pour la même session seulement', () => {
  const storage = new Map();
  const first = guest(storage);
  first.ctx.sentOrders.push(order('ord-a', '61', 108, [{ id: 'cafe', qty: 1, unitPrice: 18 }]));
  first.api.rebuildSent(); first.api.saveSent();
  const reloaded = guest(storage);
  reloaded.api.loadSent('tsx-A');
  assert.equal(reloaded.ctx.sentOrders.length, 1);
  assert.equal(reloaded.ctx.sessionTotal, 108);
  const nextVisit = guest(storage);
  nextVisit.ctx.SESSION.id = 'tsx-B';
  nextVisit.api.loadSent('tsx-B');
  assert.equal(nextVisit.ctx.sentOrders.length, 0);
  assert.equal(storage.has('kiwi-op-sent:cafe:tsx-A'), false, 'an old visit is forgotten');
});
ok('fermer la session efface sa liste', () => {
  assert.ok(/hadOrder: [^\n]*\}\);\n\s*clearSent\(\);\n\s*onSessionClosed\(\);/.test(src));
});
ok('la session reprise relit ses commandes', () => {
  assert.ok(/this\._write\(\{ id: this\.id, mode: this\.mode, table: this\.table \}\);\n\s*if \(this\.mode === 'table'\) loadSent\(this\.id\);/.test(src));
});
const plain = (v) => JSON.parse(JSON.stringify(v));   // hors du bac à sable, pour deepEqual
ok('l’addition reprend les prix du serveur, ligne par ligne', () => {
  const { api } = guest();
  const mine = [{ id: 'cafe', options: { sucre: 'sans' }, note: 'tiède', qty: 3, unitPrice: 18 }, { id: 'tajine', options: {}, note: '', qty: 1, unitPrice: 90 }];
  assert.deepEqual(plain(api.servedLines(mine, [
    { uid: 'g-1', id: 'cafe', qty: 2, unitPrice: 17.5 }, { uid: 'g-2', id: 'cafe', qty: 1, unitPrice: 0 },
    { uid: 'g-3', id: 'tajine', qty: 1, unitPrice: 85 }, { uid: 'g-4', id: 'the', kind: 'formula-part', qty: 1, unitPrice: 0 },
  ])).map((l) => [l.uid, l.id, l.qty, l.unitPrice, l.note, l.options.sucre || '']), [
    ['g-1', 'cafe', 2, 17.5, 'tiède', 'sans'], ['g-2', 'cafe', 1, 0, 'tiède', 'sans'], ['g-3', 'tajine', 1, 85, '', ''],
  ], 'une offre « 2 + 1 » en deux lignes garde les choix du client');
  assert.equal(api.servedLines(mine, [{ uid: 'g-1', id: 'tajine', qty: 1, unitPrice: 85 }]), null, 'autre chose que la commande : on garde la nôtre');
  assert.equal(api.servedLines(mine, null), null);
});
const table = () => {
  const g = guest();
  g.ctx.sentOrders.push({ id: 'ord-a', number: '61', status: 'pending', total: 170, lines: [
    { uid: 'g-0', id: 'Tajine', qty: 2, unitPrice: 72.5 }, { uid: 'g-1', id: 'Harira', qty: 1, unitPrice: 25 }] });
  g.api.rebuildSent(); g.ctx.currentOrderId = 'ord-a';
  return g;
};
ok('un plat retiré à la caisse sort de l’addition, et le client le lit', () => {
  const g = table();
  g.api.onOrderStatus('ord-a', 'pending', [['g-0', 2], ['g-1', 1]]);
  assert.deepEqual([g.toasts.length, g.rendered.length], [0, 0], 'rien n’a bougé, rien n’est redit');
  g.api.onOrderStatus('ord-a', 'pending', [['g-0', 2]]);
  assert.equal(g.ctx.sessionTotal, 145);
  assert.deepEqual(plain(g.ctx.sentLines).map((l) => l.id), ['Tajine']);
  assert.deepEqual(g.toasts, ['line_gone · 1× Harira']);
  assert.equal(g.recap.innerHTML.replace(/<\/?bdi>/g, ''), '<span class="recap-list" tabindex="0"><span class="recap-line">2× Tajine</span><span class="recap-gone">line_gone<span class="recap-line"><s>1× Harira</s></span></span></span><span class="recap-total"><span>cashier_total</span><strong>145 MAD</strong></span>');
  g.api.onOrderStatus('ord-a', 'accepted', [['g-0', 1]]);
  assert.equal(g.ctx.sessionTotal, 72.5, 'une quantité réduite se suit aussi, après l’acceptation');
  assert.equal(g.toasts.length, 2);
  g.api.onOrderStatus('ord-a', 'accepted', [['g-0', 1]]);
  assert.equal(g.toasts.length, 2, 'dit une seule fois');
});
ok('une commande vidée à la caisse est barrée en entier et ne compte plus', () => {
  const g = table();
  g.api.onOrderStatus('ord-a', 'pending', [['g-0', 2]]);
  g.api.onOrderStatus('ord-a', 'rejected', []);
  assert.equal(g.ctx.sessionTotal, 0);
  assert.equal(g.recap.innerHTML.replace(/<\/?bdi>/g, ''), '<span class="recap-list" tabindex="0"><span class="recap-line"><s>2× Tajine</s></span><span class="recap-line"><s>1× Harira</s></span></span>', 'une commande refusée n’affiche plus de total');
  assert.deepEqual(g.applied, ['pending', 'rejected']);
});
ok('le récapitulatif dit ce qui a été choisi sous chaque plat, et le total calculé par la caisse', () => {
  const g = guest();
  g.ctx.sentOrders.push({ id: 'ord-b', number: '62', status: 'pending', total: 195, lines: [
    { uid: 'g-0', id: 'Kefta', qty: 1, unitPrice: 100, options: { cuisson: 'À point · fromage' } },
    { uid: 'g-1', id: 'Kefta', qty: 1, unitPrice: 95, options: { cuisson: 'Bien cuite' }, note: 'sans oignon' }] });
  g.api.rebuildSent(); g.ctx.currentOrderId = 'ord-b';
  g.api.onOrderStatus('ord-b', 'pending', [['g-0', 1]]);
  const said = g.recap.innerHTML.replace(/<\/?bdi>/g, '');
  assert.match(said, /^<span class="recap-list" tabindex="0"><span class="recap-line">1× Kefta<small>À point · fromage<\/small><\/span>/);
  assert.match(said, /<strong>100 MAD<\/strong>/, 'le total suit ce que l’équipe a retiré');
  assert.doesNotMatch(said, /sans oignon/, 'un plat retiré ne garde que son nom, barré');
});
ok('sans identité de ligne (commande d’avant, réponse ancienne), rien n’est retiré à tort', () => {
  const g = table();
  g.api.onOrderStatus('ord-a', 'pending', undefined);
  g.ctx.sentOrders[0].lines.forEach((l) => { delete l.uid; });
  g.api.onOrderStatus('ord-a', 'pending', []);
  assert.deepEqual([g.ctx.sessionTotal, g.toasts.length], [170, 0]);
});
ok('la boucle suit toutes les commandes encore en jeu, pas seulement la dernière', () => {
  assert.ok(/const watched = new Set\(sentOrders\.filter\(o => !ORDER_DONE\.has\(o\.status\)\)/.test(src));
});

ok('« en cuisine » seulement une fois acceptée ; plus de « prêt dans En attente »', () => {
  assert.ok(/<em data-i18n="success_title_em">à l’équipe\.<\/em>/.test(src));
  assert.ok(/success_title_em_kitchen: "en cuisine\."/.test(src));
  assert.equal((src.match(/success_eta_mid: "·",/g) || []).length, 3);
  assert.ok(!/prêt dans<\/span> <em/.test(src));
  assert.ok(/refused \? 'refused_title_em' : status === 'pending' \? 'success_title_em' : 'success_title_em_kitchen'/.test(src));
});
ok('une file pleine ne dit pas « réessayez »', () => {
  assert.ok(/err === 'queue-full' \|\| err === 'table-queue-full'[\s\S]{0,160}showToast\(t\('order_busy'\)\)/.test(src));
});
ok('les nouveaux libellés existent en FR, EN et AR', () => {
  for (const key of ['prep_ready', 'order_refused_n', 'order_busy', 'bill_order_label', 'bill_order_refused', 'success_title_em_kitchen', 'take_more', 'take_refused', 'take_accepted', 'take_ready']) {
    if (key === 'bill_order_label') {
      for (const lang of ['fr', 'en', 'ar']) assert.ok(word(lang, key));
      continue;
    }
    assert.equal((src.match(new RegExp('\\n\\s+' + key + ': "')) || []).length >= 1, true, key);
    assert.equal(src.split('\n').filter((l) => new RegExp('^\\s+' + key + ': "').test(l)).length, 3, key + ' in 3 languages');
  }
});

/* ── À emporter ─────────────────────────────────────────────────────────── */
const takeSource = slice("    /* Ce que l'écran dit d'une commande", '    function watchTableOrder()')
  + slice('    function closeSheets() {', '    /* La visite a bougé')
  + slice('    function restartMenu() {', '    /* Un téléphone ne laisse sonner')
  + slice("    /* L'écran d'une commande à emporter", '    /* ============ Web Audio');
function counter({ orders = [], kept = null, server = {}, cart = [], readError = null } = {}) {
  const screens = [], toasts = [], ended = [], node = {};
  const el = (sel) => (node[sel] ||= { textContent: '', innerHTML: '', style: {}, hidden: false, removeAttribute() {}, setAttribute() {},
    classList: { toggle() {}, add() {}, remove() {}, contains: () => sel === '#' + screens.at(-1) } });
  const store = new Map(kept ? [['kiwi-op-sent:cafe:' + kept.id, JSON.stringify(orders)]] : []);
  const ctx = vm.createContext({
    Math, Number, String, JSON, Set, Map, Array, Date, isFinite, Promise,
    currentLang: 'fr', t: (k) => ({ currency: 'MAD', take_refused: 'Commande {n} refusée' })[k] || k,
    NET: { slug: 'cafe', readError, orderStatus: async (id) => (server[id] ? { ok: true, status: server[id] } : null) },
    SESSION: { id: kept ? '' : 'tsx-T', mode: 'takeout', _read: () => kept, markClosed: (why) => ended.push(why) },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } },
    document: { addEventListener() {} }, readySound() {}, LIVE: { start() {} }, playChime: () => toasts.push('♪'),
    $: el, $$: () => [], gotoScreen: (s) => screens.push(s), renderMenu() {}, renderMenuSubtabs() {},
    nameOf: (id) => id, describeOptions: (l) => (l.options && l.options.sucre) || '', escapeHtml: (s) => s, renderBill() {}, setTipPercent() {}, tipPercent: 0,
    showToast: (m) => toasts.push(m), currentOrderId: '', lastStatus: '', orderNumber: '', orderMode: 'takeout',
    sentOrders: kept ? [] : orders, sentLines: [], sessionTotal: 0, cart: new Map(cart.map((id) => [id, { id }])),
    PREP_STAGE: { pending: 18, accepted: 62, ready: 100, served: 100 },
  });
  vm.runInContext(moneySource + sentSource + followSource + statusSource + takeSource + keepSplitSource
    + '\nglobalThis.api = { onOrderStatus, showTakeout, resumeTakeout, restartMenu, paintOrderPill };', ctx);
  return { ctx, ...ctx.api, screens, toasts, ended, node };
}
const togo = (number, status = 'pending', until = Date.now() + 36e5) => ({ id: 'o' + number, number, status, total: 20, until,
  lines: [{ id: 'jus', qty: 1, unitPrice: 20 }] });

ok('à emporter · la caisse accepte, puis c’est prêt : l’écran suit tout seul, et sonne', () => {
  const g = counter({ orders: [togo('9')] });
  g.showTakeout(g.ctx.sentOrders[0]);
  g.onOrderStatus('o9', 'accepted'); g.onOrderStatus('o9', 'ready');
  assert.deepEqual(g.screens, ['screen-cashier', 'screen-preparing', 'screen-ready']);
  assert.equal(g.node['#ready-number'].textContent, 'OPD-9');
  assert.deepEqual(g.toasts, ['♪']);
  assert.equal(g.node['#cashier-items'].innerHTML, '<span class="recap-list" tabindex="0"><span class="recap-line"><bdi>1× jus</bdi></span></span>', 'à emporter, le total a déjà sa ligne : il n’est pas écrit deux fois');
});
ok('à emporter · une commande refusée ne reste pas sur « Présentez ce numéro » : c’est l’écran de fin', () => {
  const g = counter({ orders: [togo('9')] });
  g.showTakeout(g.ctx.sentOrders[0]);
  g.onOrderStatus('o9', 'rejected');
  assert.deepEqual(g.ended, ['cancelled']);
});
ok('à emporter · deux commandes : la première remise, l’autre prend l’écran et la visite continue', () => {
  const g = counter({ orders: [togo('8', 'ready'), togo('9')] });
  g.showTakeout(g.ctx.sentOrders[0]);
  g.onOrderStatus('o8', 'served');
  assert.equal(g.screens.at(-1), 'screen-cashier');
  assert.equal(g.node['#cashier-number-digits'].textContent, 'OPD-9');
  assert.deepEqual(g.ended, []);
  g.onOrderStatus('o9', 'served');
  assert.deepEqual(g.ended, ['served']);
});
ok('à emporter · un refus pendant qu’un autre panier se remplit : le panier reste, le numéro refusé est dit', () => {
  const g = counter({ orders: [togo('9')], cart: ['the'] });
  g.showTakeout(g.ctx.sentOrders[0]);
  g.onOrderStatus('o9', 'rejected');
  assert.deepEqual([g.screens.at(-1), g.ctx.cart.size, g.toasts.at(-1), g.ended.length], ['screen-menu', 1, 'Commande OPD-9 refusée', 0]);
});
ok('à emporter · « Commander autre chose » garde le panier et montre la commande en cours', () => {
  const g = counter({ orders: [togo('9', 'accepted')], cart: ['the'] });
  g.restartMenu();
  assert.deepEqual([g.screens.at(-1), g.ctx.cart.size, g.node['#order-pill'].hidden], ['screen-menu', 1, false]);
  assert.match(g.node['#order-pill'].innerHTML, /OPD-9[\s\S]*take_accepted/);
  g.onOrderStatus('o9', 'ready');
  assert.equal(g.screens.at(-1), 'screen-ready', 'prête : elle interrompt la carte');
});
const visit = { id: 'tsx-T', mode: 'takeout' };
const again = async (name, setup, check) => {
  const g = counter(setup), found = await g.resumeTakeout();
  ok(name, () => check(g, found));
};
await again('à emporter · la page rechargée retrouve le numéro, à jour', { orders: [togo('9')], kept: visit, server: { o9: 'accepted' } }, (g, found) => {
  assert.deepEqual([found, g.screens.at(-1), g.node['#prep-number'].textContent, g.ctx.SESSION.id], [true, 'screen-preparing', 'OPD-9', 'tsx-T']);
});
await again('à emporter · rechargée sans réseau, elle garde ce qu’elle sait', { orders: [togo('9')], kept: visit }, (g, found) => {
  assert.deepEqual([found, g.screens.at(-1)], [true, 'screen-cashier']);
});
await again('à emporter · déjà remise : la carte s’ouvre comme d’habitude', { orders: [togo('9')], kept: visit, server: { o9: 'served' } }, (g, found) => {
  assert.deepEqual([found, g.screens.length, g.ctx.SESSION.id], [false, 0, '']);
});
await again('à emporter · une commande d’hier ne revient pas', { orders: [togo('9', 'pending', Date.now() - 1)], kept: visit, server: { o9: 'pending' } }, (g, found) => {
  assert.equal(found, false);
});

console.log(failed ? `✗ ${passed} ok, ${failed} échec(s)` : `orderpro-guest-bill: ${passed} passed, 0 failed`);
process.exit(failed ? 1 : 0);
