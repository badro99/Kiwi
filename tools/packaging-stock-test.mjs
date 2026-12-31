#!/usr/bin/env node
/* Kiwi · les emballages sortent du stock avec la commande qui sort
 *
 *   node tools/packaging-stock-test.mjs
 *
 * Les vrais fichiers : assets/cost.js (KiwiCost.packaging, le calcul),
 * assets/inventory-ledger.js + assets/inventory-consumption.js (la caisse),
 * assets/charges-engine.js (la marge), functions/api/_sale-stock-reversal.js
 * (l'annulation serveur). Règles :
 *   · une commande Glovo prend le sac du canal, plus la barquette de chaque
 *     plat de sa catégorie ; un plat en exception sans emballage n'en prend pas ;
 *   · sur place, en terrasse ou au serveur : rien ;
 *   · comptage intelligent : 1 sac pour 4 articles, 9 articles = 3 sacs ;
 *   · une part d'addition (split.index > 0) ne reprend pas le sac ;
 *   · une vente rejouée ne sort rien deux fois ; l'annulation rend tout ;
 *   · la marge compte les emballages au prix figé de l'article, pas en plus
 *     du montant saisi en MAD (le mode « argent » reste le repli).
 * Branché dans tools/check.js.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { movementBelongsToSale } from '../functions/api/_sale-stock-reversal.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const R = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let checks = 0;
const ok = (cond, label, detail) => { assert.ok(cond, label + (detail ? ' · ' + detail : '')); checks++; console.log('  ✓ ' + label); };
const near = (a, b) => Math.abs(a - b) < 1e-6;
const MERCHANT = 'pack-banc';

/* ── Un navigateur : KiwiStore minimal, cost.js, le registre, la consommation ── */
function browser(costsDoc) {
  const memory = new Map();
  const localStorage = { getItem: (k) => (memory.has(k) ? memory.get(k) : null), setItem: (k, v) => memory.set(k, String(v)), removeItem: (k) => memory.delete(k) };
  const defs = {};
  const window = {
    KiwiEnv: { isReal: () => true }, KiwiCloudDoc: { currentSlug: () => MERCHANT },
    KiwiStore: {
      define(name, cfg) {
        let doc = Object.assign(cfg.blank(), JSON.parse(JSON.stringify(costsDoc || {})));
        const subs = new Set();
        defs[name] = cfg;
        return { get: () => doc, set: (d) => { doc = d; subs.forEach((f) => f()); }, update: (fn) => { doc = fn(doc) || doc; subs.forEach((f) => f()); return doc; }, subscribe: (f) => { subs.add(f); return () => subs.delete(f); } };
      },
    },
    addEventListener() {}, dispatchEvent() {},
  };
  const context = vm.createContext({
    window, localStorage, navigator: { onLine: true }, console, URL, Intl, Date, Math, JSON,
    fetch: async () => new Response('{}', { status: 503 }), setTimeout() {}, clearTimeout() {}, setInterval() {}, clearInterval() {},
    crypto: globalThis.crypto, CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
  });
  window.window = window;
  vm.runInContext(R('assets/cost.js'), context, { filename: 'cost.js' });
  vm.runInContext(R('assets/inventory-ledger.js'), context, { filename: 'inventory-ledger.js' });
  vm.runInContext(R('assets/inventory-consumption.js'), context, { filename: 'inventory-consumption.js' });
  return { window, context, defs, P: window.KiwiCost.packaging, I: window.KiwiInventory, C: window.KiwiInventoryConsumption };
}

/* ── La carte de Jon's, en petit ─────────────────────────────────────── */
const MENU = [
  { id: 'it_tacos', cat: 'c_tacos' }, { id: 'it_tacos_xl', cat: 'c_tacos' },
  { id: 'it_burger', cat: 'c_burgers' }, { id: 'it_coca', cat: 'c_boissons' },
];
const ARTICLES = [
  { id: 'sac', name: 'Sac kraft', unit: 'pièce', costPerUnit: 0.8 },
  { id: 'barq', name: 'Barquette alu', unit: 'pièce', costPerUnit: 1.25 },
  { id: 'boite', name: 'Boîte burger', unit: 'pièce', costPerUnit: 1.1 },
  { id: 'couv', name: 'Kit couverts', unit: 'pièce', costPerUnit: 0.4 },
  { id: 'paille', name: 'Paille', unit: 'pièce' },                                   // sans prix
];
const RULES = {
  on: true, smart: true,
  channels: { glovo: [{ a: 'sac', q: 1, per: 4 }, { a: 'couv', q: 1 }], takeaway: [{ a: 'sac', q: 1 }] },
  cats: { c_tacos: [{ a: 'barq', q: 1 }], c_burgers: [{ a: 'boite', q: 1 }], c_boissons: [{ a: 'paille', q: 1 }] },
  items: { it_coca: [] },                                                            // une canette : rien
};

/* ── 1 · Le calcul ───────────────────────────────────────────────────── */
{
  const { P } = browser({});
  ok(P.leaves('glovo') && P.leaves('takeaway') && P.leaves('pfjahez') && P.leaves('livraison'), 'takeaway and every platform leave the shop');
  ok(!P.leaves('dining') && !P.leaves('terrace') && !P.leaves('serveur') && !P.leaves('orderpro') && !P.leaves('surplace') && !P.leaves(''), 'dine-in, terrace, waiter, OrderPro table and an unknown channel stay');
  const r = P.compile(RULES, MENU, ARTICLES);
  ok(JSON.stringify(r.byItem.it_tacos) === '[{"a":"barq","q":1}]' && r.byItem.it_burger[0].a === 'boite' && !r.byItem.it_coca, 'categories compile to each dish; an exception with nothing overrides its category');
  ok(r.art.sac.c === 0.8 && r.art.paille.c === null && r.art.barq.n === 'Barquette alu', 'each packaging item keeps its purchase price (none when unpriced)');
  const glovo = P.forSale(r, { channel: 'glovo', lines: [{ itemId: 'it_tacos', qty: 2 }, { itemId: 'it_burger', qty: 1 }, { itemId: 'it_coca', qty: 2 }] });
  const q = (list, a) => (list.find((x) => x.a === a) || { q: 0 }).q;
  ok(q(glovo.items, 'barq') === 2 && q(glovo.items, 'boite') === 1 && q(glovo.items, 'paille') === 0, 'a Glovo order: 2 tacos take 2 trays, the burger its box, the cans nothing');
  ok(q(glovo.order, 'sac') === 2 && q(glovo.order, 'couv') === 1, 'smart count: 5 items at one bag per 4 take 2 bags, the cutlery once');
  ok(P.costOf(r, glovo.order.concat(glovo.items)).total === 2 * 0.8 + 0.4 + 2 * 1.25 + 1.1, 'the order costs its packaging at purchase price');
  const nine = P.forSale(r, { channel: 'glovo', lines: [{ itemId: 'it_tacos', qty: 9 }] });
  ok(q(nine.order, 'sac') === 3, 'nine items take three bags');
  const fixed = P.forSale(Object.assign({}, r, { smart: false }), { channel: 'glovo', lines: [{ itemId: 'it_tacos', qty: 9 }] });
  ok(q(fixed.order, 'sac') === 1, 'smart count off: one bag per order whatever the size');
  ok(!P.forSale(r, { channel: 'dining', lines: [{ itemId: 'it_tacos', qty: 3 }] }).items.length, 'a table in the room takes no packaging');
  const part = P.forSale(r, { channel: 'takeaway', split: { index: 1, count: 2 }, lines: [{ itemId: 'it_burger', qty: 1 }] });
  ok(!part.order.length && q(part.items, 'boite') === 1, 'the second part of a split bill keeps its box but not a second bag');
  ok(!P.forSale(Object.assign({}, r, { on: false }), { channel: 'glovo', lines: [{ itemId: 'it_tacos', qty: 1 }] }).items.length, 'switched off, nothing is computed');
  const lost = P.compile(RULES, MENU, []);
  ok(lost.art.sac.n === 'sac' || lost.art.sac.c === null, 'without the stock list, an article keeps what was known instead of inventing a price');
}

/* ── 2 · La fusion : le réglage le plus récent gagne ─────────────────── */
{
  const { defs } = browser({});
  const merge = defs.costs.merge;
  const dash = { packaging: { on: true, at: 2000 } }, till = { packaging: { on: false, at: 1000 } };
  ok(merge(till, dash).packaging.at === 2000 && merge(dash, till).packaging.at === 2000, 'a till’s older copy never overwrites the rules the owner just saved');
  ok(merge({}, dash).packaging.on === true && !('packaging' in merge({}, {})), 'a copy without rules keeps the other side’s, none stays none');
}

/* ── 3 · La caisse sort les emballages avec la vente ─────────────────── */
{
  const { P } = browser({});
  const compiled = Object.assign(P.compile(RULES, MENU, ARTICLES), { at: 1 });
  const T = browser({ packaging: compiled });
  T.I.acknowledge(['sac', 'barq', 'boite', 'couv', 'paille'].map((id) => ({ id: 'open-' + id, itemId: id, qty: 100, unitCost: 0.5, reason: 'receipt', occurredTs: 1000, cursor: 1 })));
  const sold = (id) => -T.I.history(id).filter((r) => r.reason === 'sale').reduce((s, r) => s + r.qty, 0);
  const sale = { id: 'sale-ord-1', stockKey: 'sale-ref-abc-sale-ord-1', ref: '41', channel: 'glovo', ts: Date.now(),
    lines: [{ itemId: 'it_tacos', name: 'Tacos', qty: 2 }, { itemId: 'it_burger', name: 'Burger', qty: 1 }, { itemId: 'it_coca', name: 'Coca', qty: 2 }] };
  T.C.record(sale);
  ok(sold('barq') === 2 && sold('boite') === 1 && sold('sac') === 2 && sold('couv') === 1 && sold('paille') === 0, 'the Glovo sale takes its trays, box, bags and cutlery out of stock');
  const rows = T.I.history().filter((r) => r.reason === 'sale');
  ok(rows.every((r) => r.meta && r.meta.saleId === 'sale-ref-abc-sale-ord-1' && r.meta.pack === 1 && r.meta.line === 'pk' && !r.meta.module), 'packaging movements carry the server sale key, a « pk » line and no module');
  ok(rows.every((r) => /^Emballage · glovo$/.test(r.note)), 'the stock journal says what they are');
  T.C.record(sale);
  ok(sold('sac') === 2 && T.I.history().filter((r) => r.reason === 'sale').length === rows.length, 'the same sale replayed (second till, feed) takes nothing twice');
  T.C.record({ id: 'sale-ord-2', stockKey: 'k2', ref: '42', channel: 'dining', ts: Date.now(), lines: [{ itemId: 'it_tacos', name: 'Tacos', qty: 3 }] });
  ok(sold('barq') === 2, 'a table in the room takes no tray');
  T.C.reverse('41', 'Annulation', ['sale-ref-abc-sale-ord-1']);
  const net = (id) => -T.I.history(id).filter((r) => r.reason !== 'receipt').reduce((s, r) => s + r.qty, 0);
  ok(net('sac') === 0 && net('barq') === 0 && net('boite') === 0 && net('couv') === 0, 'voiding the sale gives every bag and tray back');
  const off = browser({ packaging: Object.assign({}, compiled, { on: false }) });
  off.I.acknowledge([{ id: 'open-sac', itemId: 'sac', qty: 100, unitCost: 0.5, reason: 'receipt', occurredTs: 1000, cursor: 1 }]);
  off.C.record(Object.assign({}, sale, { stockKey: 'k3' }));
  ok(!off.I.history('sac').some((r) => r.reason === 'sale'), 'switched off, the till takes no packaging (restaurants that never set it keep today’s behaviour)');

  /* L'annulation côté serveur reconnaît ces mouvements comme ceux de la vente. */
  const row = { id: rows[0].id, occurred_ts: rows[0].occurredTs, ref_id: '41' };
  ok(movementBelongsToSale(row, rows[0].meta, { id: 'sale-ref-abc-sale-ord-1', ref: '41', ts: rows[0].occurredTs }), 'a server-side void (dashboard, after the Z) reverses the packaging too');
}

/* ── 4 · La marge ────────────────────────────────────────────────────── */
{
  const c = vm.createContext({ console, Date, Math, JSON, Number, String, Array, Object, Map, Set, Intl }); c.window = c; c.globalThis = c;
  vm.runInContext(R('assets/charges-engine.js'), c, { filename: 'charges-engine.js' });
  const E = c.KiwiChargesEngine;
  ok(E.leavesShop('glovo') && E.leavesShop('takeaway') && !E.leavesShop('serveur') && !E.leavesShop('orderpro') && !E.leavesShop('dining'),
    'the margin and the stock agree on what leaves the shop (a waiter table no longer takes a box)');
  const { P } = browser({});
  const r = P.compile(RULES, MENU, ARTICLES);
  const L = {
    gross: 200, refunds: 0,
    sales: [{ amount: 120, channel: 'glovo', l0: 0, ln: 2, method: 'platform' }, { amount: 80, channel: 'dining', l0: 2, ln: 1, method: 'cash' }],
    lines: [{ itemId: 'it_tacos', name: 'Tacos', qty: 2, collected: 80, cost: 20 }, { itemId: 'it_burger', name: 'Burger', qty: 1, collected: 40, cost: 12 },
      { itemId: 'it_tacos', name: 'Tacos', qty: 2, collected: 80, cost: 20 }],
  };
  const doc = E.normalize({ packaging: { channels: { glovo: 9 }, items: { it_tacos: 5 } } });
  const money = E.steps(doc, { L });
  ok(money.packaging.total === 9 + 10, 'money mode (no stock rules) is unchanged: 9 MAD per Glovo order + 5 MAD per tacos that leaves');
  doc.packStock = {
    sale: (s, rows) => { const f = P.forSale(r, { channel: s.channel, lines: rows }); return { order: P.costOf(r, f.order).total, items: P.costOf(r, f.items).total }; },
    item: (id) => P.costOf(r, r.byItem[id] || []).total,
  };
  const stock = E.steps(doc, { L });
  const expected = 0.8 + 0.4 + 2 * 1.25 + 1.1;
  ok(near(stock.packaging.total, expected), 'stock mode: the margin takes the real packaging at purchase price, not the MAD amounts on top', String(stock.packaging.total));
  ok(near(stock.byChannel.find((x) => x.channel === 'glovo').packaging, expected) && stock.byChannel.find((x) => x.channel === 'dining').packaging === 0, 'per channel: Glovo carries it, the room nothing');
  const tacos = stock.byProduct.find((p) => p.key === 'it_tacos');
  ok(near(tacos.packaging, 2 * 1.25), 'per dish: only the tacos that left carry their trays');
}

/* ── 5 · La boutique : chaque vente part dans un sac ─────────────────── */
{
  const { P, context: c } = browser({});
  const SHOP = [{ id: 'prod_legging', cat: 'cat_sculpt' }, { id: 'prod_set', cat: 'cat_sets' }, { id: 'prod_chaussette', cat: 'cat_sets' }];
  const ARTS = [{ id: 'var_sac', name: 'Sac Athletica', costPerUnit: 4 }, { id: 'var_poch', name: 'Pochette d’expédition', costPerUnit: 2.5 },
    { id: 'var_carte', name: 'Carte merci', costPerUnit: 0.5 }, { id: 'var_soie', name: 'Papier de soie', costPerUnit: 0.3 }];
  const r = P.compile({ on: true, all: true,
    channels: { magasin: [{ a: 'var_sac', q: 1 }], delivery: [{ a: 'var_poch', q: 1 }, { a: 'var_carte', q: 1 }] },
    cats: { cat_sets: [{ a: 'var_soie', q: 1 }] }, items: { prod_chaussette: [] } }, SHOP, ARTS);
  const q = (list, a) => (list.find((x) => x.a === a) || { q: 0 }).q;
  ok(r.all === true && P.chanOf(r, 'counter') === 'magasin' && P.chanOf(r, '') === 'magasin' && P.chanOf(r, 'delivery') === 'delivery',
    'boutique: a counter sale counts, under « en boutique »');
  ok(P.chanOf(r, 'historique') === null, 'boutique: past sales typed in by hand take nothing');
  const counter = P.forSale(r, { channel: 'counter', lines: [{ itemId: 'prod_set', qty: 2 }, { itemId: 'prod_chaussette', qty: 1 }] });
  ok(q(counter.order, 'var_sac') === 1 && q(counter.items, 'var_soie') === 2 && !q(counter.order, 'var_poch'), 'in store: one bag per sale, tissue for each set, the socks (exception) nothing');
  const ship = P.forSale(r, { channel: 'delivery', lines: [{ itemId: 'prod_legging', qty: 1 }] });
  ok(q(ship.order, 'var_poch') === 1 && q(ship.order, 'var_carte') === 1 && !q(ship.order, 'var_sac'), 'delivery: the mailer and the card, not the shop bag');
  ok(P.costOf(r, ship.order.concat(ship.items)).total === 3, 'the delivery packaging costs 3 MAD at purchase price');
  const resto = P.compile(RULES, MENU, ARTICLES);
  ok(resto.all === false && !P.forSale(resto, { channel: 'counter', lines: [{ itemId: 'it_tacos', qty: 1 }] }).items.length && P.chanOf(resto, 'counter') === null,
    'a restaurant is unchanged: the counter still takes nothing');
  vm.runInContext(R('assets/charges-engine.js'), c, { filename: 'charges-engine.js' });
  const E = c.window.KiwiChargesEngine || c.KiwiChargesEngine;
  const L = { gross: 900, refunds: 0, sales: [{ amount: 900, channel: 'counter', l0: 0, ln: 1, method: 'cash' }],
    lines: [{ itemId: 'prod_set', name: 'Set', qty: 2, collected: 900, cost: 468 }] };
  const doc = E.normalize({});
  doc.packStock = {
    sale: (s, rows) => { const f = P.forSale(r, { channel: s.channel, lines: rows }); return { order: P.costOf(r, f.order).total, items: P.costOf(r, f.items).total }; },
    item: (id) => P.costOf(r, r.byItem[id] || []).total,
    counts: (ch) => P.chanOf(r, ch) != null,
  };
  const st = E.steps(doc, { L });
  ok(near(st.packaging.total, 4 + 0.6) && near(st.byProduct.find((p) => p.key === 'prod_set').packaging, 0.6), 'the boutique margin counts the bag and the tissue of a counter sale');
}

/* ── 6 · La caisse boutique les sort du catalogue ─────────────────────── */
{
  const src = R('assets/pos-boutique.js'), po = R('assets/pos-boutique/pack-out.js');
  ok(/import \{ packOut \} from '\.\/pos-boutique\/pack-out\.js\?v=\d+'/.test(src) && /packOut\(sale, \(parts \|\| \[\]\)\.some\(\(x\) => x && x\.m === 'livraison'\), \{ demo: IS_DEMO, real: pvReal, pid: \(id\) => canonicalPid\(basePid\(id\)\)/.test(src),
    'the boutique till takes the packaging out with every sale, delivery or not');
  ok(/export function packOut\(sale, delivery, o\)/.test(po) && /r\.all/.test(po) && /o\.demo \|\| !o\.real\(\)/.test(po) && /'emballage'/.test(po), 'only boutique rules, real stores only, written as « emballage » movements');
  const ic = R('assets/inventory-consumption.js');
  ok(/pr\.on && !pr\.all/.test(ic), 'the restaurant consumption leaves boutique rules alone');
}

console.log(`\n✓ ${checks} contrôles d’emballage verts`);
