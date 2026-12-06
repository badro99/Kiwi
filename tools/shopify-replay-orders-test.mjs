#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · Shopify : les commandes en ligne jamais reçues sont rattrapées
 *
 * Maison 121 refusait ses webhooks depuis le 6 septembre (domaine permanent) :
 * les ventes en ligne ont baissé le stock Shopify, jamais le stock Kiwi.
 * L'action « replay-orders » relit les commandes chez Shopify et retire chaque
 * pièce une seule fois, datée de la commande ; une variante comptée après la
 * commande est sautée ; une variante ne passe jamais sous zéro (la pièce déjà
 * sortie de Kiwi n'est pas retirée deux fois) ; dryRun ne touche à rien.
 * ═══════════════════════════════════════════════════════════════════════════ */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import { makeSession, SESS_COOKIE, OP_COOKIE, operatorToken, operatorIdToken } from '../functions/auth/_lib.js';
import { onRequestPost as connectDirect } from '../functions/api/shopify/connect-direct.js';
import { onRequestPost as status, onRequestGet as getStatus } from '../functions/api/shopify/status.js';
import { planReplay } from '../functions/api/shopify/_replay-orders.js';
import { __test as catalogFns } from '../functions/api/catalog.js';
const catalogMaterialize = catalogFns.materialize;

let failures = 0;
function ok(label, cond, detail) {
  if (cond) { console.log('  ✓ ' + label); return; }
  failures++;
  console.log('  ✗ ' + label + (detail ? ' — ' + detail : ''));
}
console.log('■ Shopify · commandes en ligne rattrapées (tools/shopify-replay-orders-test.mjs)');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sql = new DatabaseSync(':memory:');
const raw = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
sql.exec(raw);
sql.prepare("INSERT INTO accounts (id,email,name,business,salt,hash,created_ts) VALUES ('acc-rp','rp@t.ma','S','Maison Test','00','00',?)").run(Date.now());
sql.prepare("INSERT INTO merchant_config (merchant,features,account_id,name,status,updated_ts) VALUES ('maison-test','{}','acc-rp','Maison Test','active',?)").run(Date.now());
const DB = {
  prepare(q) {
    let args = [];
    const st = {
      bind(...a) { args = a.map((v) => (v === undefined ? null : v)); return st; },
      first() { const r = sql.prepare(q).get(...args); return r === undefined ? null : r; },
      all() { return { results: sql.prepare(q).all(...args) }; },
      async run() { const r = sql.prepare(q).run(...args); return { success: true, meta: { changes: r.changes } }; },
    };
    return st;
  },
  async batch(stmts) { const out = []; for (const s of stmts) out.push(await s.run()); return out; },
};
/* Valeurs factices, volontairement sans la forme d'une vraie clé Shopify. */
const APP_SECRET = 'cle-factice-de-lapp-pour-le-test-seulement';
const env = {
  DB, AUTH_SECRET: 'shopify-direct-auth-secret-32-bytes!!',
  SHOPIFY_CLIENT_ID: 'id-factice', SHOPIFY_CLIENT_SECRET: APP_SECRET,
  SHOPIFY_TOKEN_KEY: 'cle-de-chiffrement-factice-de-plus-de-24-caracteres',
};

const T0 = Date.parse('2026-09-10T10:00:00Z');
const orders = [
  { id: 'gid://shopify/Order/5001', name: '#1001', createdAt: new Date(T0).toISOString(), cancelledAt: null, test: false,
    lineItems: { nodes: [
      { id: 'gid://shopify/LineItem/9001', currentQuantity: 2, variant: { id: 'gid://shopify/ProductVariant/701' } },
      { id: 'gid://shopify/LineItem/9002', currentQuantity: 1, variant: { id: 'gid://shopify/ProductVariant/799' } },
    ] } },
  { id: 'gid://shopify/Order/5002', name: '#1002', createdAt: new Date(T0 + 86400000).toISOString(), cancelledAt: null, test: false,
    lineItems: { nodes: [
      { id: 'gid://shopify/LineItem/9003', currentQuantity: 1, variant: { id: 'gid://shopify/ProductVariant/702' } },
      { id: 'gid://shopify/LineItem/9004', currentQuantity: 0, variant: { id: 'gid://shopify/ProductVariant/701' } },
    ] } },
  { id: 'gid://shopify/Order/5003', name: '#1003', createdAt: new Date(T0 + 2 * 86400000).toISOString(), cancelledAt: new Date().toISOString(), test: false,
    lineItems: { nodes: [{ id: 'gid://shopify/LineItem/9005', currentQuantity: 3, variant: { id: 'gid://shopify/ProductVariant/701' } }] } },
];
let orderCalls = 0;
let replayMode = '';
const BIG_PAGES = 76;
let linePages = 0;
const listAfter = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.endsWith('/admin/oauth/access_token')) {
    return new Response(JSON.stringify({ access_token: 'jeton-factice', scope: 'read_orders', expires_in: 86400 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  const q = String((init && init.body) || '');
  /* r22 shopify#A2 : une commande de 76 lignes en 76 pages (une ligne par page,
     pour que chaque page compte), plus que n'en lit un passage (30 appels). */
  if (q.includes('KiwiOrderLines') && replayMode === 'oversized') {
    const at = Number(JSON.parse(init.body).variables.after);
    linePages++;
    return Response.json({ data: { order: { lineItems: { nodes: [{ id: 'gid://shopify/LineItem/' + (70000 + at + 1), currentQuantity: 1, variant: { id: 'gid://shopify/ProductVariant/701' } }],
      pageInfo: { hasNextPage: at + 1 < BIG_PAGES - 1, endCursor: String(at + 1) } } } } });
  }
  if (q.includes('KiwiMissedOrders') && replayMode === 'failure') throw new Error('network-test');
  if (q.includes('KiwiMissedOrders') && replayMode === 'paged') {
    const after = JSON.parse(init.body).variables.after;
    const start = after ? Number(after.slice(2)) + 1 : 0;
    const end = Math.min(start + 50, 1002);
    return Response.json({ data: { orders: {
      pageInfo: { hasNextPage: end < 1002, endCursor: 'p:' + (end - 1) },
      edges: Array.from({ length: end - start }, (_, i) => ({ cursor: 'p:' + (start + i), node: {
        id: 'gid://shopify/Order/' + (10000 + start + i), createdAt: new Date(T0).toISOString(), lineItems: { nodes: [] },
      } })),
    } } });
  }
  if (q.includes('KiwiMissedOrders') && replayMode === 'oversized') {
    listAfter.push(JSON.parse(init.body).variables.after);
    const edges = [
      { cursor: 'big', node: { id: 'gid://shopify/Order/99999', name: '#BIG', createdAt: new Date(T0).toISOString(), lineItems: { nodes: [{ id: 'gid://shopify/LineItem/70000', currentQuantity: 1, variant: { id: 'gid://shopify/ProductVariant/701' } }], pageInfo: { hasNextPage: true, endCursor: '0' } } } },
      { cursor: 'small', node: { id: 'gid://shopify/Order/99998', createdAt: new Date(T0).toISOString(), lineItems: { nodes: [] } } },
    ];
    const from = edges.findIndex((e) => e.cursor === JSON.parse(init.body).variables.after) + 1;
    return Response.json({ data: { orders: { pageInfo: { hasNextPage: false }, edges: edges.slice(from) } } });
  }
  if (q.includes('KiwiMissedOrders')) {
    orderCalls++;
    return new Response(JSON.stringify({ data: { orders: { pageInfo: { hasNextPage: false, endCursor: 'c:' + (orders.length - 1) }, nodes: orders, edges: orders.map((node, i) => ({ cursor: 'c:' + i, node })) } } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  if (q.includes('myshopifyDomain')) return new Response(JSON.stringify({ data: { shop: { myshopifyDomain: 'maison-test.myshopify.com' } } }), { status: 200 });
  return new Response(JSON.stringify({ data: { webhookSubscriptionCreate: { userErrors: [] } } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
};

try {
  const cookie = `${SESS_COOKIE}=${await makeSession('acc-rp', env.AUTH_SECRET)}`;
  const res = await connectDirect({
    env,
    request: new Request('https://kiwi.test/api/shopify/connect-direct', {
      method: 'POST', headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ merchant: 'maison-test', shop: 'maison-test.myshopify.com' }),
    }),
  });
  ok('la boutique est reliée', res.status === 200);
  sql.prepare("UPDATE shopify_connections SET connected_ts = ?, location_id = 'gid://shopify/Location/1', status = 'active' WHERE merchant = 'maison-test'").run(T0 - 86400000);
  const link = (kiwi, shop, st = 'drift') => sql.prepare(`INSERT INTO shopify_variant_links (merchant,kiwi_variant_id,shopify_variant_id,inventory_item_id,location_id,match_method,last_shopify_quantity,status,updated_ts)
    VALUES ('maison-test', ?, ?, ?, 'gid://shopify/Location/1', 'barcode', 0, ?, ?)`).run(kiwi, shop, 'gid://shopify/InventoryItem/' + kiwi, st, Date.now());
  link('v-a', 'gid://shopify/ProductVariant/701');
  link('v-b', 'gid://shopify/ProductVariant/702');
  /* v-a : 10 pièces comptées avant les commandes. v-b : comptée APRÈS la commande #1002. */
  const catalog = { products: [{ id: 'p1', name: 'Coussin' }], variants: [
    { id: 'v-a', productId: 'p1', size: 'TU', stock: 10, base: 10, baseAt: T0 - 3600000 },
    { id: 'v-b', productId: 'p1', size: 'TU', stock: 4, base: 4, baseAt: T0 + 2 * 86400000 },
  ], moves: [] };
  sql.prepare("INSERT INTO catalogs (merchant, data, rev, updated_ts) VALUES ('maison-test', ?, 1, ?)").run(JSON.stringify(catalog), Date.now());
  const stockOf = (vid) => {
    const d = JSON.parse(sql.prepare("SELECT data FROM catalogs WHERE merchant = 'maison-test'").get().data);
    const v = d.variants.find((x) => x.id === vid);
    const moves = (d.moves || []).filter((m) => m.vid === vid && m.at > (v.baseAt || 0));
    return { stock: v.base + moves.reduce((n, m) => n + m.d, 0), moves: (d.moves || []).filter((m) => m.vid === vid) };
  };
  const call = async (extra) => {
    const r = await status({ env, request: new Request('https://kiwi.test/api/shopify/status', {
      method: 'POST', headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify(Object.assign({ merchant: 'maison-test', action: 'replay-orders' }, extra || {})),
    }) });
    return { status: r.status, body: await r.json() };
  };

  const dry = await call({ dryRun: true });
  const r = dry.body.result || {};
  ok('l\'aperçu lit les commandes depuis la connexion', dry.status === 200 && r.orders === 2 && r.skippedOrders === 1, JSON.stringify(dry.body));
  ok('… il annonce 2 pièces sur 1 ligne, 1 déjà comptée, 1 sans correspondance', r.pieces === 2 && r.lines === 1 && r.counted === 1 && r.unmatched === 1, JSON.stringify(r));
  ok('… et n\'écrit rien', stockOf('v-a').stock === 10 && !stockOf('v-a').moves.length);

  const real = await call();
  ok('le rattrapage retire les 2 pièces vendues en ligne', real.status === 200 && real.body.result.applied === 1 && stockOf('v-a').stock === 8, JSON.stringify(real.body));
  const mv = stockOf('v-a').moves[0];
  ok('le mouvement est daté de la commande et porte l\'identifiant du webhook', mv && mv.at === T0 && mv.id === 'so-5001-9001' && mv.why === 'vente', JSON.stringify(mv));
  ok('la variante comptée après la commande garde son chiffre', stockOf('v-b').stock === 4 && !stockOf('v-b').moves.length);
  ok('une commande annulée et une ligne rendue (quantité 0) ne retirent rien', stockOf('v-a').moves.length === 1);
  const twice = await call();
  ok('rejouer ne retire jamais deux fois', twice.status === 200 && twice.body.result.applied === 0 && twice.body.result.already === 1 && stockOf('v-a').stock === 8, JSON.stringify(twice.body.result));
  const before = orderCalls;
  const outsider = await status({ env, request: new Request('https://kiwi.test/api/shopify/status', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ merchant: 'maison-test', action: 'replay-orders' }),
  }) });
  ok('sans session du commerce, rien n\'est lu ni écrit', outsider.status === 401 && orderCalls === before);

  /* Avant la connexion : le propriétaire reste borné à la connexion ; seul un
   * opérateur NOMMÉ (présent dans la table) remonte plus tôt (CHICTRATEC, 27 nov.). */
  const connectedTs = T0 - 86400000, early = T0 - 10 * 86400000;
  const ownerEarly = await call({ since: early, dryRun: true });
  ok('le propriétaire ne remonte pas avant la connexion', ownerEarly.status === 200 && ownerEarly.body.result.since === connectedTs, JSON.stringify(ownerEarly.body.result && ownerEarly.body.result.since));
  sql.prepare("INSERT INTO operators (id,label,salt,hash,created_ts) VALUES ('op-test','Test','00','00',?)").run(Date.now());
  const asOp = async (opId, extra) => {
    const c = `${cookie}; ${OP_COOKIE}=${await operatorToken(env.AUTH_SECRET)}; kiwi_op_id=${await operatorIdToken(env.AUTH_SECRET, opId)}`;
    const r2 = await status({ env, request: new Request('https://kiwi.test/api/shopify/status', {
      method: 'POST', headers: { 'Content-Type': 'application/json', cookie: c },
      body: JSON.stringify(Object.assign({ merchant: 'maison-test', action: 'replay-orders' }, extra)),
    }) });
    return { status: r2.status, body: await r2.json() };
  };
  const opEarly = await asOp('op-test', { since: early, dryRun: true });
  ok('un opérateur nommé remonte avant la connexion', opEarly.status === 200 && opEarly.body.result.since === early, JSON.stringify(opEarly.body.result && opEarly.body.result.since));
  const ghostEarly = await asOp('op-retire', { since: early, dryRun: true });
  ok('un opérateur retiré de la table reste borné à la connexion', ghostEarly.status === 200 && ghostEarly.body.result.since === connectedTs, JSON.stringify(ghostEarly.body.result && ghostEarly.body.result.since));
  const opDefault = await asOp('op-test', { dryRun: true });
  ok('sans date, même l\'opérateur part de la connexion', opDefault.status === 200 && opDefault.body.result.since === connectedTs, JSON.stringify(opDefault.body.result && opDefault.body.result.since));

  /* Le même identifiant que le webhook : une commande reçue par webhook puis rejouée ne compte qu'une fois. */
  const plan = planReplay({ variants: [{ id: 'v-a', baseAt: 0 }], moves: [{ id: 'so-5001-9001', vid: 'v-a', d: -2, at: T0 }] },
    new Map([['gid://shopify/ProductVariant/701', 'v-a']]), orders.slice(0, 1));
  ok('une commande déjà reçue par webhook n\'est pas rejouée', plan.apply.length === 0 && plan.already === 1);

  /* Vu sur Maison 121 le 21 octobre : 16 variantes déjà à 0 chez Kiwi avaient une
     commande en ligne. La pièce était sortie (caisse ou correction) : on ne la
     retire pas une deuxième fois, et le stock ne passe jamais sous zéro. */
  const mk = (id, line, vid, qty, at) => ({ id: `gid://shopify/Order/${id}`, name: `#${id}`, createdAt: new Date(at).toISOString(),
    cancelledAt: null, test: false, lineItems: { nodes: [{ id: `gid://shopify/LineItem/${line}`, currentQuantity: qty, variant: { id: `gid://shopify/ProductVariant/${vid}` } }] } });
  const links2 = new Map([['gid://shopify/ProductVariant/801', 'v-zero'], ['gid://shopify/ProductVariant/802', 'v-one']]);
  const cat2 = () => ({ variants: [{ id: 'v-zero', base: 0, baseAt: 0, stock: 0 }, { id: 'v-one', base: 1, baseAt: 0, stock: 1 }], moves: [] });
  const zero = planReplay(cat2(), links2, [mk(6001, 9101, 801, 1, T0 + 1000)]);
  ok('une variante à zéro conserve toute la sortie dans le journal',
    zero.apply.length === 1 && zero.apply[0].qty === 1 && zero.pieces === 1 && zero.short === 1 && zero.shortLines === 1, JSON.stringify(zero));
  const partial = planReplay(cat2(), links2, [mk(6002, 9102, 802, 3, T0 + 1000)]);
  ok('une commande de 3 sur un stock de 1 inscrit les trois sorties',
    partial.apply.length === 1 && partial.apply[0].qty === 3 && partial.pieces === 3 && partial.short === 2, JSON.stringify(partial));
  const seq = planReplay(cat2(), links2, [mk(6003, 9103, 802, 1, T0 + 1000), mk(6004, 9104, 802, 1, T0 + 2000)]);
  ok('deux commandes sur la dernière pièce gardent les deux sorties et le déficit',
    seq.apply.length === 2 && seq.apply[0].order === '#6003' && seq.short === 1, JSON.stringify(seq));
  const neg = cat2(); neg.moves.push({ id: 'x', vid: 'v-one', d: -1, at: T0, why: 'vente' });
  catalogMaterialize(neg);
  const afterSale = planReplay(neg, links2, [mk(6005, 9105, 802, 1, T0 + 1000)]);
  ok('le stock lu est celui que Kiwi montre après ses ventes, pas la base de l\'inventaire',
    afterSale.apply.length === 1 && afterSale.apply[0].qty === 1 && afterSale.short === 1, JSON.stringify(afterSale));
  const deficit = cat2();
  deficit.moves = partial.apply.map(x => ({id:x.moveId,vid:x.vid,d:-x.qty,at:x.at,why:'vente'}));
  deficit.moves.push({id:'restock',vid:'v-one',d:1,at:T0+2000,why:'achat'});
  catalogMaterialize(deficit);
  ok('un réassort rembourse le déficit avant de devenir vendable', deficit.variants.find(v=>v.id==='v-one').stock === 0);
  ok('un rejeu ne répète pas la sortie déficitaire', planReplay(deficit,links2,[mk(6002,9102,802,3,T0+1000)]).already === 1);

  const progress = async () => (await (await getStatus({ env, request: new Request('https://kiwi.test/api/shopify/status?merchant=maison-test', { headers: { cookie } }) })).json()).replay;
  replayMode = 'paged';
  const capped = await call({ since: T0 });
  ok('un lot plafonné expose sa progression dans le statut', capped.status === 200 && (await progress())?.done === 1000 && (await progress())?.remaining === null && (await progress())?.more === true);
  replayMode = 'failure';
  const failed = await call({ since: T0 });
  ok('un échec conserve la progression et une erreur visible', failed.status === 502 && (await progress())?.done === 1000 && !!(await progress())?.lastError);
  replayMode = 'paged';
  const resumed = await call({ since: T0 });
  ok('la reprise termine les commandes restantes et conserve le bilan', resumed.status === 200 && resumed.body.result.resumed && (await progress())?.done === 1002 && (await progress())?.remaining === 0 && (await progress())?.lastError === '');
  /* r22 shopify#A2 (« SURE », 6 déc.) : une commande dont les lignes ne tiennent pas
     dans un passage était une exception, « aucun retrait partiel », et restait à la
     main d'un opérateur. Elle est maintenant importée par morceaux : chaque passage
     applique les lignes qu'il a lues, garde sa position DANS la commande, et le
     suivant reprend ses lignes avant les commandes d'après. */
  replayMode = 'oversized';
  const bigMoves = () => stockOf('v-a').moves.filter((m) => /^so-99999-/.test(m.id));
  const big = await call({ since: T0 + 1 });
  const p1 = await progress();
  ok('grande commande, 1er passage : les 30 premières lignes sont retirées, pas une exception',
    big.status === 200 && bigMoves().length === 30 && !(big.body.result.exceptions || []).length && big.body.result.applied === 30, JSON.stringify(big.body).slice(0, 300));
  ok('… le passage dit qu\'il reste de la commande (#BIG en cours) et ne la compte pas encore',
    big.body.result.more === true && big.body.result.partialOrder === '#BIG' && p1?.partialOrder === '#BIG' && p1?.done === 0 && p1?.more === true, JSON.stringify(p1));
  const preview = await call({ since: T0 + 1, dryRun: true });
  ok('l\'aperçu du morceau suivant montre les lignes restantes à retirer, sans rien écrire',
    preview.body.result.lines === 30 && preview.body.result.already === 0 && bigMoves().length === 30 && JSON.stringify(await progress()) === JSON.stringify(p1), JSON.stringify(preview.body.result).slice(0, 200));
  const big2 = await call({ since: T0 + 1 });
  ok('2e passage : il reprend dans la commande, 30 lignes de plus, aucune relue',
    big2.status === 200 && big2.body.result.applied === 30 && big2.body.result.already === 0 && bigMoves().length === 60 && big2.body.result.resumed === true, JSON.stringify(big2.body.result).slice(0, 300));
  listAfter.length = 0;
  const big3 = await call({ since: T0 + 1 });
  const p3 = await progress();
  const ids = bigMoves().map((m) => m.id);
  ok('3e passage : les 16 dernières lignes, puis les commandes qui suivent (liste reprise après #BIG)',
    big3.status === 200 && big3.body.result.applied === 16 && bigMoves().length === BIG_PAGES && listAfter.join() === 'big' && big3.body.result.more === false, JSON.stringify({ r: big3.body.result, listAfter }).slice(0, 300));
  ok('… chaque ligne retirée une fois, une pièce chacune, datée de la commande',
    new Set(ids).size === BIG_PAGES && bigMoves().every((m) => m.d === -1 && m.at === T0), ids.length);
  ok('… la commande compte une fois finie, le bilan est fermé',
    p3?.done === 2 && p3?.remaining === 0 && p3?.more === false && p3?.partialOrder === null && !(p3?.exceptions || []).length, JSON.stringify(p3));
  ok('… et la liste des commandes non résolues ne la porte pas',
    !(p3?.unresolved || JSON.parse(sql.prepare("SELECT data FROM store_docs WHERE merchant='maison-test' AND feature='shopify-replay-unresolved'").get()?.data || '[]'))
      .some((e) => e.orderId === 'gid://shopify/Order/99999'));
  const pagesBefore = linePages;
  const again = await call({ since: T0 + 1 });
  ok('rejouer la même fenêtre relit la commande entière sans retirer une pièce de plus',
    again.status === 200 && again.body.result.applied === 0 && bigMoves().length === BIG_PAGES && linePages > pagesBefore, JSON.stringify(again.body.result).slice(0, 300));
  const rawProgress = sql.prepare("SELECT data FROM store_docs WHERE merchant = 'maison-test' AND feature = 'shopify-replay'").get().data;
  sql.prepare("UPDATE store_docs SET data = ? WHERE merchant = 'maison-test' AND feature = 'shopify-replay'")
    .run(JSON.stringify({ since: T0 + 1, after: null, done: 0, more: true, partial: { id: 7 } }));
  const badPartial = await getStatus({ env, request: new Request('https://kiwi.test/api/shopify/status?merchant=maison-test', { headers: { cookie } }) });
  ok('une position dans la commande endommagée est une erreur d\'intégrité, pas une reprise au hasard', badPartial.status === 503);
  sql.prepare("UPDATE store_docs SET data = ? WHERE merchant = 'maison-test' AND feature = 'shopify-replay'").run(rawProgress);
  const beforePreview = JSON.stringify(await progress());
  await call({ since: T0, dryRun: true });
  ok('un aperçu ne modifie pas la progression enregistrée', JSON.stringify(await progress()) === beforePreview);
  const savedProgress = sql.prepare("SELECT data FROM store_docs WHERE merchant=? AND feature='shopify-replay'").get('maison-test').data;
  sql.prepare("UPDATE store_docs SET data='{' WHERE merchant=? AND feature='shopify-replay'").run('maison-test');
  try {
    const damaged = await getStatus({env, request:new Request('https://kiwi.test/api/shopify/status?merchant=maison-test',{headers:{cookie}})});
    ok('un curseur endommagé expose une erreur d’intégrité sans repartir de zéro', damaged.status===503 && (await damaged.json()).error==='replay-progress-corrupt');
  } finally { sql.prepare("UPDATE store_docs SET data=? WHERE merchant=? AND feature='shopify-replay'").run(savedProgress,'maison-test'); }

  /* r21 shopify#A0 : un journal de catalogue au-delà du seuil de repli ne bloque plus le rattrapage. */
  replayMode = '';
  const journal = (n) => Array.from({ length: n }, (_, i) => ({ id: 'old-' + i, vid: 'v-a', d: i % 2 ? -1 : 1, at: 1000 + i, why: 'ajustement' }));
  const putCatalog = (moves) => sql.prepare("UPDATE catalogs SET data = ?, rev = rev + 1 WHERE merchant = 'maison-test'").run(JSON.stringify({
    products: [{ id: 'p1', name: 'Coussin' }], variants: [{ id: 'v-a', productId: 'p1', size: 'TU', stock: 10, base: 10, baseAt: 0 }, { id: 'v-b', productId: 'p1', size: 'TU', stock: 4, base: 4, baseAt: T0 + 2 * 86400000 }], moves }));
  putCatalog(journal(11500));
  const folded = await call({ since: T0 - 1 });
  const after = JSON.parse(sql.prepare("SELECT data FROM catalogs WHERE merchant = 'maison-test'").get().data);
  ok('11 500 mouvements : le rattrapage replie lui-même le journal et retire les pièces', folded.status === 200 && folded.body.result.applied === 1 && stockOf('v-a').stock === 8, JSON.stringify(folded.body).slice(0, 300));
  ok('… le journal enregistré repasse sous le seuil de repli sans perdre de stock', after.moves.length <= 10001 && after.moves.some((m) => m.id === 'so-5001-9001'), 'moves=' + after.moves.length);
  putCatalog(journal(12500));
  const beforeHard = sql.prepare("SELECT data FROM catalogs WHERE merchant = 'maison-test'").get().data;
  const hard = await call({ since: T0 - 2 });
  ok('12 500 mouvements : refus actionnable (409, nombre, marche à suivre), pas une panne Shopify', hard.status === 409 && hard.body.detail === 'catalog-journal-too-long' && hard.body.recovery?.code === 'compact-catalog' && hard.body.recovery.moves === 12500 && /replié/.test(hard.body.recovery.fr), JSON.stringify(hard.body).slice(0, 300));
  ok('… et le catalogue n\'est pas touché', sql.prepare("SELECT data FROM catalogs WHERE merchant = 'maison-test'").get().data === beforeHard);

} finally {
  globalThis.fetch = realFetch;
}

console.log(failures ? `\n✗ ${failures} échec(s)\n` : '\n✓ Shopify : les commandes en ligne manquées sont rattrapées, une fois, tout est vert.\n');
process.exitCode = failures ? 1 : 0;
