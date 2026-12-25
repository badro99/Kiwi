#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · Boutique : chaque changement de stock laisse une ligne datée, signée
 *
 *   node tools/shop-stock-witness-test.mjs
 *
 * La promesse du site : « Chaque correction devient un mouvement daté, avec son
 * auteur, et jamais une vente. » Le 25 décembre 2026, une boutique la tenait mal :
 *   · trois pièces reçues au comptoir entraient au stock, et le serveur refusait
 *     leur ligne faute de code responsable ;
 *   · un comptage validé, un transfert, une livraison, une commande en ligne
 *     bougeaient le stock sans rien écrire ;
 *   · une taille vendue sous zéro puis comptée à 5 finissait à 4.
 * Ici : les scripts livrés de la caisse et du tableau de bord, devant les vraies
 * routes, sur le vrai schéma. (Côté tablette seule : maison-till-stock-journal-test.)
 * ═══════════════════════════════════════════════════════════════════════════ */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { deadlineVmSource, deadlineVmContext } from './deadline-vm-source.mjs';
import { fixture } from './server-money-fixture.mjs';
import * as catalog from '../functions/api/catalog.js';
import * as movements from '../functions/api/inventory/movements.js';
import * as counts from '../functions/api/inventory/counts.js';
import { countMoveId, lineKind, saidLabel, writeStockLines } from '../functions/api/_stock-lines.js';
import { reasonOfMove } from '../functions/api/_stock-author.js';
import { tillSellerProof } from '../functions/api/_seller.js';
import { makeSession, SESS_COOKIE, tillToken, TILL_COOKIE } from '../functions/auth/_lib.js';

const ROOT = new URL('../', import.meta.url).pathname;
const f = await fixture(ROOT);
const SHOP = f.merchant, OTHER = 'server-other-shop', SECRET = f.env.AUTH_SECRET;
const OWNER = `${SESS_COOKIE}=${await makeSession('money-owner', SECRET)}`;
const TILL = `${TILL_COOKIE}=${await tillToken(SECRET, SHOP)}`;
const SARA = { name: 'Sara Test', sellerProof: await tillSellerProof(SECRET, SHOP, { id: 'staff-sara', name: 'Sara Test' }) };

async function call(route, method, body, cookie, raw) {
  const url = new URL('https://kiwi.test/api/' + route);
  if (method === 'GET') for (const [k, v] of Object.entries({ merchant: SHOP, ...body })) url.searchParams.set(k, v);
  const response = await { catalog, movements, counts }[route]['onRequest' + (method === 'GET' ? 'Get' : 'Post')]({
    env: f.env, waitUntil() {}, request: new Request(url, { method, headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      ...(method === 'POST' ? { body: JSON.stringify({ merchant: SHOP, ...body }) } : {}) }) });
  return raw ? response : { status: response.status, body: await response.json() };
}

/* Un appareil : les scripts livrés, un stockage à lui, le vrai serveur derrière. */
const scripts = ['color-palette', 'boutique-catalog-parts', 'boutique-catalog', 'inventory-ledger', 'maison-stock-movements']
  .map((name) => new vm.Script(deadlineVmSource(fs.readFileSync(`${ROOT}assets/${name}.js`, 'utf8')), { filename: name + '.js' }));
function device(cookie, staff) {
  const memory = new Map(), timers = new Map(), requests = new Set();
  let timer = 0;
  const el = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {} }, setAttribute() {}, appendChild() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
  const w = { console, crypto: globalThis.crypto, writes: 0, down: '', KiwiEnv: { isReal: () => true }, KiwiCloudDoc: { currentSlug: () => SHOP },
    navigator: { onLine: true },
    localStorage: { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => { if (/inventory/i.test(k)) w.writes++; memory.set(k, String(v)); }, removeItem: (k) => memory.delete(k), key: (i) => [...memory.keys()][i] ?? null, get length() { return memory.size; } },
    sessionStorage: { getItem: (k) => (k === 'kiwiTillStaff' && staff ? JSON.stringify(staff) : null), setItem() {}, removeItem() {} },
    document: { readyState: 'complete', visibilityState: 'visible', documentElement: { lang: 'fr' }, addEventListener() {}, dispatchEvent() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: el, head: el(), body: el() },
    addEventListener() {}, dispatchEvent() {},
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
    /* Les attentes se jouent tout de suite ; les délais de garde du réseau (4 s et plus), jamais. */
    setTimeout(fn, ms) { if (!(ms >= 4000)) timers.set(++timer, fn); return timer; }, clearTimeout(id) { timers.delete(id); }, setInterval() {},
    fetch(input, options = {}) {
      const url = new URL(input, 'https://kiwi.test'), route = url.pathname.endsWith('/catalog') ? 'catalog' : 'movements', method = options.method || 'GET';
      const pending = (async () => {
        if (w.down === route) return new Response('{"error":"db"}', { status: 503, headers: { 'Content-Type': 'application/json' } });
        return call(route, method, method === 'POST' ? JSON.parse(options.body) : Object.fromEntries(url.searchParams), cookie, true);
      })();
      requests.add(pending); pending.then(() => requests.delete(pending), () => requests.delete(pending));
      return pending;
    } };
  w.window = w; w.self = w;
  vm.createContext(deadlineVmContext(w));
  scripts.forEach((script) => script.runInContext(w));
  w.KiwiBoutiqueCatalog.use(SHOP);
  w.KiwiMaisonStock.enable('boutique');
  async function drain() {
    for (let i = 0, quiet = 0; i < 60 && quiet < 4; i++) {
      const due = [...timers.values()]; timers.clear();
      due.forEach((fn) => fn());
      await Promise.allSettled([...requests]);
      await new Promise((resolve) => setImmediate(resolve));
      quiet = timers.size || requests.size ? 0 : quiet + 1;
    }
  }
  const d = { w, C: w.KiwiBoutiqueCatalog, L: w.KiwiInventory, M: w.KiwiMaisonStock, drain,
    async sync() { await d.C.sync(); await drain(); await d.L.sync(); await drain(); } };
  return d;
}

let passed = 0;
const ok = (label, value, detail) => { assert.ok(value, label + (detail === undefined ? '' : ' : ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)))); passed++; console.log('  ✓ ' + label); };
const stored = (shop = SHOP) => f.sql.prepare('SELECT * FROM inventory_movements WHERE merchant = ? ORDER BY srv_ts').all(shop)
  .map((r) => ({ id: r.id, vid: r.variant_id, q: r.qty_milli / 1000, cost: r.unit_cost_rate == null ? null : r.unit_cost_rate / 10000, actor: r.actor, note: r.note, at: r.occurred_ts, reason: r.reason, ...JSON.parse(r.meta || '{}') }));
const say = (l) => `${l.type} ${l.vid} ${l.q} ${l.before}>${l.after} ${l.actor}`;

const T0 = Date.now() - 86400000;
const seed = { v: 1, seq: 9, removed: {}, moves: [], categories: [{ id: 'c1', name: 'Robes', metaAt: T0 }],
  products: [{ id: 'p1', name: 'Robe Lina', categoryId: 'c1', priceMAD: 300, cost: 120, metaAt: T0 }],
  variants: [['v38', '38', 6], ['v40', '40', 0], ['v42', '42', 4]].map(([id, size, n]) => ({ id, productId: 'p1', colorId: 'bleu', colorLabel: 'Bleu', size, stock: n, base: n, baseAt: T0, metaAt: T0, barcodes: [] })) };
assert.equal((await call('catalog', 'POST', { data: seed, baseRev: 0 }, OWNER)).status, 200);
const till = device(TILL, SARA), owner = device(OWNER);
await till.sync(); await owner.sync();
const stock = (vid) => { const v = owner.C._doc().variants.find((x) => x.id === vid); return v && (v.ledgerStock ?? v.stock); };   // le compte réel, sous zéro compris

console.log('■ Une réception au comptoir, sans code responsable');
till.C.adjustStock('v38', 3, 'reception', { actor: 'Sara Test' });
await till.sync();
let lines = stored();
ok('le serveur garde la ligne : le type, le stock avant et après, et la personne en poste',
  lines.length === 1 && say(lines[0]) === 'reception v38 3 6>9 Sara Test' && !lines[0].unproven, lines);
ok('la caisse n’a plus rien en attente, rien de refusé', till.L.pending() === 0 && till.L.refused().length === 0);
await owner.sync();
const seen = owner.M.list({ module: 'boutique', shared: true });
ok('le propriétaire la lit sur son tableau de bord', seen.length === 1 && seen[0].actor === 'Sara Test' && seen[0].typeLabel === 'Réception fournisseur' && seen[0].sourceLabel === 'Caisse', seen);

console.log('■ Un nom que personne ne prouve');
const plain = device(TILL);
await plain.sync();
plain.C.adjustStock('v38', 1, 'reception', { actor: 'Karim' });
await plain.sync(); await owner.sync();
lines = stored();
ok('la ligne passe, avec la mention « Nom non vérifié »', lines[1].actor === 'Karim' && lines[1].unproven === 1
  && owner.M.list({ module: 'boutique', shared: true }).find((l) => l.actor === 'Karim').aside === 'Nom non vérifié', lines[1]);

console.log('■ Une ligne ne peut rien inventer');
const lie = (id, over = {}) => ({ id, itemId: 'p1', variantId: 'v38', qty: 5, reason: 'receipt', actor: 'Karim', occurredTs: Date.now(), meta: { module: 'boutique', type: 'reception', before: 10, after: 15 }, ...over });
const realMove = owner.C._doc().moves.find((m) => m.vid === 'v38' && m.d === 3);
for (const [label, line, later] of [
  ['un mouvement que le catalogue n’a pas', lie('mz-invente'), true],
  ['un vrai mouvement, une autre quantité', lie('mz-' + realMove.id), true],
  ['un vrai mouvement, une autre taille', lie('mz-' + realMove.id, { variantId: 'v42', qty: 3 }), true],
  ['une réception racontée en cadeau', lie('mz-' + realMove.id, { qty: 3, reason: 'gift' }), true],
  ['un numéro que seul le serveur donne', lie('sv0123abcd-so-1'), false],
  ['une correction ordinaire de registre', lie('inv-ordinaire', { meta: null }), false],
]) {
  const r = await call('movements', 'POST', { movements: [line] }, TILL);
  ok('refusé : ' + label, r.status === 403 && r.body.error === 'reason-forbidden' && r.body.ids.join() === line.id && (r.body.later.length === 1) === later, r);
}
ok('et rien n’est écrit, même depuis le tableau de bord pour ce numéro', (await call('movements', 'POST', { movements: [lie('sv0123abcd-so-1')] }, OWNER)).status === 403 && stored().length === 2);
const words = owner.M.types().flatMap((t) => [t.why, t.id]).concat('receipt', 'return', 'supplier-return', 'loss', 'expiry', 'gift', 'staff-meal', 'count', 'inventaire', 'vente-scan', 'transfert', 'retour avance', 'ajust');
const apart = words.flatMap((why) => [1, -1].map((d) => [why, d, owner.M.typeForMove(why, d).reason, reasonOfMove(why, d)])).filter((x) => x[2] !== 'manual' && x[2] !== x[3]);
ok('la caisse et le serveur lisent chaque motif de la même façon', words.length > 40 && !apart.length, apart);

console.log('■ La ligne arrive avant le changement qu’elle raconte');
till.w.down = 'catalog';
till.C.adjustStock('v42', -1, 'casse', { actor: 'Sara Test' });
await till.sync();
ok('elle attend sur la caisse, elle n’est pas mise de côté', stored().length === 2 && till.L.pending() === 1 && till.L.refused().length === 0);
till.w.down = '';
await till.sync();
ok('le changement arrivé, elle part toute seule', stored().length === 3 && say(stored()[2]) === 'casse v42 -1 4>3 Sara Test' && till.L.pending() === 0, stored()[2]);

console.log('■ Vendue sous zéro, comptée à 5, validée');
till.C.adjustStock('v40', -1, 'vente', { ref: '1000', actor: 'Sara Test' });
await till.sync();
const count = { action: 'submit', id: 'count:un', engine: 'boutique', employeeName: 'Sara Test', lines: [{ itemId: 'p1', variantId: 'v40', countedQty: 5, reason: 'autre', explanation: 'Cinq trouvées en réserve' }] };
assert.equal((await call('counts', 'POST', count, TILL)).status, 200);
ok('rien ne bouge avant la validation', stored().length === 4);
assert.equal((await call('counts', 'POST', { action: 'review', id: 'count:un', decision: 'approved' }, OWNER)).status, 200);
await owner.sync(); await till.sync();
ok('la taille est à 5, au tableau de bord et à la caisse', stock('v40') === 5 && till.C.variantStock('p1', '40', 'bleu') === 5, { bord: stock('v40'), caisse: till.C.variantStock('p1', '40', 'bleu') });
lines = stored();
ok('une ligne : de −1 à 5, qui a validé, qui a compté, pourquoi', lines.length === 5 && say(lines[4]) === 'comptage-in v40 6 -1>5 Propriétaire'
  && lines[4].by === 'Sara Test' && lines[4].note === 'Cinq trouvées en réserve' && lines[4].reason === 'count', lines[4]);
await call('counts', 'POST', { action: 'review', id: 'count:un', decision: 'approved' }, OWNER);
await owner.sync();
ok('valider deux fois ne compte pas deux fois', stored().length === 5 && stock('v40') === 5);
const counted = owner.C._doc().moves.find((m) => m.vid === 'v40' && m.d === 6);
const twice = await call('movements', 'POST', { movements: [lie('mz-' + counted.id, { variantId: 'v40', qty: 6, reason: 'count', meta: { module: 'boutique', type: 'comptage-in', before: -1, after: 5 } })] }, TILL);
ok('un appareil ne raconte pas une seconde fois ce que le serveur a écrit', twice.status === 403 && stored().length === 5, twice);

console.log('■ Une taille supprimée avec des pièces dedans');
const early = await call('movements', 'POST', { movements: [lie('mz-del-v42', { variantId: 'v42', qty: -3, reason: 'manual', occurredTs: T0 - 5000, meta: { module: 'boutique', type: 'retrait', before: 3, after: 0 } })] }, TILL);
ok('la ligne ne passe pas tant que la taille existe', early.status === 403 && early.body.later.join() === 'mz-del-v42', early);
owner.C.deleteVariant('v42');
await owner.sync();
lines = stored();
ok('supprimée : ses 3 pièces sortent, avec une date et un auteur', lines.length === 6 && say(lines[5]).startsWith('retrait v42 -3 3>0 ') && lines[5].actor, lines[5]);

console.log('■ Un import de 400 articles');
owner.w.writes = 0;
owner.C.batch(() => { for (let i = 0; i < 400; i++) { const p = owner.C.addProduct({ name: 'Import ' + i, categoryId: 'c1', priceMAD: 10 }); owner.C.addVariant({ productId: p.id, colorId: 'noir', size: 'TU', stock: 2 }); } });
const writes = owner.w.writes;
await owner.sync(); await owner.sync();
ok('400 lignes « Stock initial », écrites en une fois et non une par une', stored().length === 406 && stored().slice(6).every((l) => l.type === 'initial' && l.q === 2) && writes <= 3, { lignes: stored().length, ecritures: writes });

console.log('■ Une ligne qui en dit trop, une ligne qui arrive trop tard');
const other1 = device(TILL);
await other1.sync();
other1.w.down = 'movements';
other1.C.adjustStock('v38', 2, 'reception', { actor: 'Karim' });
await other1.sync();
const delivered = other1.C._doc().moves.find((m) => m.vid === 'v38' && m.d === 2);
const loud = await call('movements', 'POST', { movements: [lie('mz-' + delivered.id, { qty: 2, unitCost: 99999, meta: { module: 'boutique', type: 'casse', before: 10, after: 12, by: 'Le patron', refLabel: '#1' } })] }, TILL);
lines = stored();
ok('le coût vient du catalogue ; « compté par », le numéro et un type qui contredit le motif tombent', loud.status === 200 && lines.length === 407
  && lines[406].cost === 120 && lines[406].told === 1 && !lines[406].by && !lines[406].refLabel && !lines[406].type && !lines[406].late, lines[406]);
await till.sync();
till.w.down = 'catalog';   // hors ligne : une perte, puis un comptage de la même taille, qui la remplace dans le catalogue
till.C.adjustStock('v38', -1, 'perte', { actor: 'Sara Test' });
till.C.setStock('v38', 9);
await till.sync();
till.w.down = '';
await till.sync(); await owner.sync();
const lost = stored().find((l) => l.type === 'perte');
ok('une perte que le comptage suivant a remplacée reste à l’historique, et la page dit qu’elle n’est pas vérifiée', lost && lost.late === 1 && lost.q === -1
  && [till, owner].every((d) => d.M.list({ module: 'boutique', shared: true }).find((l) => l.type === 'perte').aside === 'Reçue en retard, non vérifiée') && stock('v38') === 9, lost);
ok('le comptage, lui, est vérifié : son stock est celui du catalogue', stored().some((l) => l.vid === 'v38' && l.reason === 'count' && l.after === 9 && !l.late) && stored().filter((l) => l.late).length === 1, stored().filter((l) => l.late || l.vid === 'v38'));

console.log('■ Ce que le serveur écrit lui-même');
ok('seuls ses propres mouvements ont une ligne à lui : un appareil raconte les siens',
  ['cnt-a', 'trf-a', 'so-a', 'sx-a', 'sr-a', 'ini-a'].every((id) => lineKind({ id, d: 1 }) || lineKind({ id, d: -1 })) && !lineKind({ id: 'zma83u-my2w', d: 3 }) && !lineKind({ id: 'cnt-a', d: 0 }));
const now = Date.now(), H = 3600000;
const doc = { categories: [], products: [{ id: 'p9', name: 'Sac' }], variants: [{ id: 'v9', productId: 'p9', size: 'TU', base: 10, baseAt: now - 90 * 24 * H }],
  moves: [{ id: 'so-vieux', vid: 'v9', d: -1, at: now - 96 * H }, { id: 'so-manque', vid: 'v9', d: -2, at: now - 2 * H }, { id: 'zma83u-my2w', vid: 'v9', d: 4, at: now - H }, { id: 'so-neuf', vid: 'v9', d: -3, at: now - 3 * H }] };
const fresh = [doc.moves[3]];
await writeStockLines(f.env, OTHER, doc, fresh, { say: () => ({ ref: 'shopify:9', label: '#1042' }) });
let other = stored(OTHER);
ok('une ligne manquée revient avec la suivante ; pas les plus vieilles, pas celles des appareils', other.length === 2 && other.every((l) => /so-(neuf|manque)$/.test(l.id)), other);
ok('la commande reçue à l’instant part du stock d’aujourd’hui : de 11 à 8', other[0].before === 11 && other[0].after === 8, other[0]);
await writeStockLines(f.env, OTHER, doc, fresh);
ok('rejouée, elle n’a pas de double', stored(OTHER).length === 2);
await writeStockLines(f.env, SHOP, doc, fresh, { say: () => ({ label: '#77' }) });
ok('la même commande suivie par deux boutiques a une ligne dans chacune', stored(OTHER).length === 2 && stored().filter((l) => /so-neuf$/.test(l.id)).length === 1);
ok('et un remboursement retrouve le numéro de sa boutique', await saidLabel(f.env, OTHER, 'so-neuf') === '#1042' && await saidLabel(f.env, SHOP, 'so-neuf') === '#77' && await saidLabel(f.env, OTHER, 'so-inconnu') === '');
const long = 'v_' + 'manteau_laine_double_boutonnage_beige_clair_'.repeat(2);
const a = await countMoveId('count:' + 'a'.repeat(36), long + 'S'), b = await countMoveId('count:' + 'a'.repeat(36), long + 'M');
ok('deux tailles au nom très long gardent chacune leur écart', a !== b && a.length <= 64 && b.length <= 64 && await countMoveId('c1', 'v1') === 'cnt-c1-v1', { a, b });

f.close();
console.log(`shop-stock-witness : ${passed} contrôles`);
