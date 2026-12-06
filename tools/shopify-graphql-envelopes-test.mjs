#!/usr/bin/env node
/* Shopify · les enveloppes GraphQL qui ne sont pas un succès
 * (r22, shopify#B2, functions/api/shopify/_lib.js shopifyGraphQL et
 * flushShopifyOutbox).
 *
 * shopify-sync-properties-test prouve la file sur des réponses heureuses. Ici,
 * les enveloppes telles que l'Admin API les renvoie quand ça ne va pas (forme
 * documentée par Shopify, reprise champ pour champ, identifiants factices) :
 *  · THROTTLED à HTTP 200, avec extensions.cost.throttleStatus ;
 *  · 429 et 401 au format REST, où `errors` est une CHAÎNE et non un tableau ;
 *  · data partielle : des nœuds ET une erreur ACCESS_DENIED sur un champ ;
 *  · data null et INTERNAL_SERVER_ERROR, MAX_COST_EXCEEDED ;
 *  · errors: [] à côté de data (un succès) ;
 *  · userErrors STALE / INVALID_INVENTORY_ITEM d'inventorySetQuantities.
 * Chaque enveloppe passe par le vrai shopifyGraphQL, la vraie liste des
 * variantes et la vraie file d'envoi sur SQLite, jusqu'au journal des envois :
 * le statut et la cause (quota, auth, other) suivent, rien de partiel n'est pris
 * pour un succès, une ligne refusée revient plus tard au lieu de disparaître. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import { shopifyGraphQL, listShopifyVariants, flushShopifyOutbox, encryptToken } from '../functions/api/shopify/_lib.js';
import { failureCause, readPushLog } from '../functions/api/shopify/_push-log.js';

let checks = 0;
const ok = (c, m, d) => { assert.ok(c, m + (d !== undefined ? ' · ' + JSON.stringify(d) : '')); checks++; console.log('  ✓ ' + m); };
console.log('■ Shopify · enveloppes GraphQL hors succès (tools/shopify-graphql-envelopes-test.mjs)');

/* ── Les enveloppes ─────────────────────────────────────────────────────── */
const COST = (available) => ({ cost: { requestedQueryCost: 102, actualQueryCost: null, throttleStatus: { maximumAvailable: 2000, currentlyAvailable: available, restoreRate: 100 } } });
const E = {
  throttled: [200, { errors: [{ message: 'Throttled', extensions: { code: 'THROTTLED', documentation: 'https://shopify.dev/api/usage/rate-limits' } }], extensions: COST(42) }],
  restRate: [429, { errors: 'Exceeded 2 calls per second for api client. Reduce request rates to resume uninterrupted service.' }],
  restAuth: [401, { errors: '[API] Invalid API key or access token (unrecognized login or wrong password)' }],
  partialRead: [200, {
    data: { productVariants: { nodes: [
      { id: 'gid://shopify/ProductVariant/1', title: 'M', sku: 'CH-M', barcode: '', product: { id: 'gid://shopify/Product/1', title: 'Chemise' }, inventoryItem: { id: 'gid://shopify/InventoryItem/1', tracked: true, inventoryLevel: null } },
    ], pageInfo: { hasNextPage: false, endCursor: null } } },
    errors: [{ message: 'Access denied for inventoryLevel field. Required access: `read_inventory` access scope.', locations: [{ line: 7, column: 11 }], path: ['productVariants', 'nodes', 0, 'inventoryItem', 'inventoryLevel'], extensions: { code: 'ACCESS_DENIED', documentation: 'https://shopify.dev/api/usage/access-scopes', requiredAccess: '`read_inventory` access scope.' } }],
    extensions: COST(1900),
  }],
  partialWrite: [200, {
    data: { inventorySetQuantities: null },
    errors: [{ message: 'Access denied for inventorySetQuantities field. Required access: `write_inventory` access scope.', locations: [{ line: 2, column: 7 }], path: ['inventorySetQuantities'], extensions: { code: 'ACCESS_DENIED' } }],
  }],
  internal: [200, { data: null, errors: [{ message: 'Internal error. Looks like something went wrong on our end.\nRequest ID: 00000000-0000-0000-0000-000000000000 (include this in support requests).', extensions: { code: 'INTERNAL_SERVER_ERROR', requestId: '00000000-0000-0000-0000-000000000000' } }] }],
  maxCost: [200, { errors: [{ message: 'Query cost is 1502, which exceeds the single query max cost limit (1000).', extensions: { code: 'MAX_COST_EXCEEDED', cost: 1502, maxCost: 1000 } }] }],
  emptyErrors: [200, { data: { shop: { myshopifyDomain: 'boutique-g.myshopify.com' } }, errors: [], extensions: COST(1990) }],
  stale: [200, { data: { inventorySetQuantities: { inventoryAdjustmentGroup: null, userErrors: [{ code: 'CHANGE_FROM_QUANTITY_STALE', field: ['input', 'quantities', '0', 'changeFromQuantity'], message: 'The changeFromQuantity argument no longer matches the persisted quantity.' }] } }, extensions: COST(1980) }],
  pushed: [200, { data: { inventorySetQuantities: { inventoryAdjustmentGroup: { changes: [{ name: 'available', delta: -1, quantityAfterChange: 4 }] }, userErrors: [] } }, extensions: COST(1980) }],
};

/* ── Une base et une boutique reliée ───────────────────────────────────── */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
const DB = {
  prepare(q) {
    let args = [];
    const st = {
      bind(...a) { args = a.map((v) => (v === undefined ? null : v)); return st; },
      async first() { const r = sql.prepare(q).get(...args); return r === undefined ? null : r; },
      async all() { return { results: sql.prepare(q).all(...args) }; },
      async run() { const r = sql.prepare(q).run(...args); return { success: true, meta: { changes: r.changes } }; },
    };
    return st;
  },
  async batch(stmts) { sql.exec('BEGIN'); try { const out = []; for (const s of stmts) out.push(await s.run()); sql.exec('COMMIT'); return out; } catch (e) { sql.exec('ROLLBACK'); throw e; } },
};
const env = { DB, SHOPIFY_CLIENT_ID: 'id-factice', SHOPIFY_CLIENT_SECRET: 'secret-factice-enveloppes', SHOPIFY_TOKEN_KEY: 'cle-de-chiffrement-factice-de-plus-de-24-caracteres' };
const now = Date.now();
const M = 'shop-env';
sql.prepare(`INSERT INTO shopify_connections (merchant, shop_domain, access_token_enc, refresh_token_enc, token_expires_ts, refresh_expires_ts, status, location_id, connected_ts, updated_ts)
  VALUES (?, 'boutique-g.myshopify.com', ?, 'r', ?, ?, 'active', 'gid://shopify/Location/1', ?, ?)`).run(M, await encryptToken('jeton-factice', env.SHOPIFY_TOKEN_KEY), now + 86400000, now + 86400000 * 30, now, now);
sql.prepare(`INSERT INTO shopify_variant_links (merchant, kiwi_variant_id, shopify_variant_id, inventory_item_id, location_id, match_method, last_shopify_quantity, status, updated_ts)
  VALUES (?, 'kv-1', 'gid://shopify/ProductVariant/1', 'gid://shopify/InventoryItem/1', 'gid://shopify/Location/1', 'sku', 5, 'active', ?)`).run(M, now);

let answer = null;
const calls = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => { calls.push(JSON.parse(String(init && init.body || '{}'))); const [status, body] = answer; return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }); };
const caught = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };
const gql = (name) => { answer = E[name]; return caught(() => shopifyGraphQL(env, M, '{ shop { myshopifyDomain } }')); };

/* One sale waiting, then one flush against the given envelope. */
const row = () => sql.prepare('SELECT status, attempts, next_attempt_ts, last_error FROM shopify_sync_outbox WHERE merchant = ?').get(M);
const link = () => sql.prepare('SELECT status, last_shopify_quantity FROM shopify_variant_links WHERE merchant = ?').get(M);
function queueSale(target = 4) {
  sql.prepare('DELETE FROM shopify_sync_outbox WHERE merchant = ?').run(M);
  sql.prepare("UPDATE shopify_variant_links SET status = 'active', last_shopify_quantity = 5 WHERE merchant = ?").run(M);
  sql.prepare("INSERT INTO shopify_sync_outbox (id, merchant, kiwi_variant_id, target_quantity, status, attempts, next_attempt_ts, created_ts, updated_ts) VALUES (?, ?, 'kv-1', ?, 'pending', 0, 0, ?, ?)")
    .run('o-' + Math.random().toString(36).slice(2), M, target, Date.now() - 1000, Date.now() - 1000);
}
async function flushWith(name) { queueSale(); answer = E[name]; return flushShopifyOutbox(env, M, 10); }
const causesNow = async () => { const rows = await readPushLog(DB, M, 0, 50); const failed = rows.find((r) => r.o === 'failed'); return failed ? failed.causeCounts || {} : {}; };

try {
  /* ── 1 · shopifyGraphQL, enveloppe par enveloppe ── */
  let e = await gql('throttled');
  ok(e && e.message === 'Throttled' && e.status === 200 && JSON.stringify(e.codes) === '["THROTTLED"]' && failureCause(e) === 'quota',
    'THROTTLED at HTTP 200: an error with its code, classed as quota', e && { m: e.message, s: e.status, c: e.codes });
  e = await gql('restRate');
  ok(e && e.status === 429 && /Exceeded 2 calls per second/.test(e.message) && failureCause(e) === 'quota',
    '429 with `errors` as a string (REST shape): its own message and status, quota, not a TypeError', e && { m: e.message, s: e.status });
  e = await gql('restAuth');
  ok(e && e.status === 401 && /Invalid API key or access token/.test(e.message) && failureCause(e) === 'auth',
    '401 with `errors` as a string: its own message, classed as auth', e && { m: e.message, s: e.status });
  e = await gql('internal');
  ok(e && /^Internal error/.test(e.message) && JSON.stringify(e.codes) === '["INTERNAL_SERVER_ERROR"]' && failureCause(e) === 'other',
    'data null + INTERNAL_SERVER_ERROR: an outage, not a refusal', e && { m: e.message, c: e.codes });
  e = await gql('maxCost');
  ok(e && JSON.stringify(e.codes) === '["MAX_COST_EXCEEDED"]' && failureCause(e) === 'other', 'MAX_COST_EXCEEDED: an error, classed other', e && e.codes);
  e = await gql('partialRead');
  ok(e && JSON.stringify(e.codes) === '["ACCESS_DENIED"]' && failureCause(e) === 'auth', 'partial data with ACCESS_DENIED on a field is an error, not a success', e && e.codes);
  answer = E.emptyErrors;
  const good = await shopifyGraphQL(env, M, '{ shop { myshopifyDomain } }');
  ok(good.data.shop.myshopifyDomain === 'boutique-g.myshopify.com', 'data with `errors: []` is a success');

  /* ── 2 · la liste des variantes ne se contente pas d'un morceau ── */
  answer = E.partialRead;
  e = await caught(() => listShopifyVariants(env, M, 'gid://shopify/Location/1'));
  ok(e && failureCause(e) === 'auth', 'listing variants refuses a partial page (no variant read with an unknown stock)', e && e.message);

  /* ── 3 · la file d'envoi, jusqu'au journal ── */
  let r = await flushWith('throttled');
  let o = row();
  ok(r.processed === 0 && r.failed === 1 && o && o.status === 'failed' && o.attempts === 1 && o.next_attempt_ts > Date.now() && link().status === 'active',
    'THROTTLED push: the sale stays queued for later, the link stays active', { r, o, link: link() });
  ok((await causesNow()).quota === 1, 'and the push log counts it as quota');

  r = await flushWith('restAuth');
  o = row();
  ok(r.failed === 1 && o.status === 'failed' && /Invalid API key or access token/.test(o.last_error), 'string 401: the queued sale records Shopify\'s own words', o);
  ok((await causesNow()).auth === 1, 'and the push log counts it as auth (not other)');

  r = await flushWith('partialWrite');
  o = row();
  ok(r.processed === 0 && r.failed === 1 && o && o.status === 'failed' && link().last_shopify_quantity === 5,
    'a write answered with data null and ACCESS_DENIED is not counted as pushed, stock kept as known', { r, o, link: link() });

  r = await flushWith('internal');
  o = row();
  ok(r.failed === 1 && o.status === 'failed' && link().status === 'active', 'an outage leaves the sale queued and the link active');

  r = await flushWith('stale');
  o = row();
  ok(r.failed === 1 && o && o.status === 'drift' && link().status === 'drift', 'userErrors CHANGE_FROM_QUANTITY_STALE: the sale leaves the queue as drift, the link says drift', { o, link: link() });

  calls.length = 0;
  r = await flushWith('pushed');
  ok(r.processed === 1 && !row() && link().last_shopify_quantity === 4 && link().status === 'active', 'control: a real success removes the sale and records the new quantity', { r, link: link() });
  ok(calls.length === 1 && calls[0].variables.input.quantities[0].changeFromQuantity === 5 && typeof calls[0].variables.key === 'string', 'the mutation carried changeFromQuantity and an idempotency key');
} finally {
  globalThis.fetch = realFetch;
}
console.log(`✓ shopify-graphql-envelopes · ${checks} checks`);
