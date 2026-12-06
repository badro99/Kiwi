#!/usr/bin/env node
/* Shopify · la minute du cron se partage entre les commerces
 * (r22, shopify#A1, functions/api/shopify/cron.js → flushShopifyOutbox).
 *
 * Le cron global prend 50 lignes de la file d'envoi par minute. Triées par
 * ancienneté seule, les lignes d'une grosse boutique (un import de 120 tailles)
 * passaient toutes avant celles des autres, et une boutique dont Shopify ne
 * répond pas brûlait un appel par ligne. Ici, quatre commerces sur la vraie
 * route du cron, la vraie file et le vrai schéma en SQLite ; seul Shopify est
 * simulé, boutique par boutique (son domaine dans l'URL) :
 *  · big    · 120 lignes, toutes plus anciennes que celles des autres ;
 *  · flaky  · 40 lignes, Shopify répond 503 ;
 *  · small1, small2 · 3 lignes chacune.
 * Témoins : à la première minute les deux petites boutiques sont à jour, la
 * boutique en panne ne coûte qu'un appel et ses autres lignes attendent sans
 * tentative comptée, la grosse prend le reste ; en trois minutes la grosse est
 * vidée. Un envoi pour un seul commerce garde son ordre d'ancienneté. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import { onRequestPost as cron } from '../functions/api/shopify/cron.js';
import { flushShopifyOutbox, encryptToken } from '../functions/api/shopify/_lib.js';

let checks = 0;
const ok = (c, m, d) => { assert.ok(c, m + (d !== undefined ? ' · ' + JSON.stringify(d) : '')); checks++; console.log('  ✓ ' + m); };
console.log('■ Shopify · la minute du cron se partage entre les commerces (tools/shopify-cron-fairness-test.mjs)');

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
const SECRET = 'secret-du-cron-factice-de-plus-de-32-caracteres';
const env = { DB, SHOPIFY_CRON_SECRET: SECRET, SHOPIFY_CLIENT_ID: 'id-factice', SHOPIFY_CLIENT_SECRET: 'secret-factice-cron', SHOPIFY_TOKEN_KEY: 'cle-de-chiffrement-factice-de-plus-de-24-caracteres' };

const SHOPS = { big: 120, flaky: 40, small1: 3, small2: 3 };
const now = Date.now();
async function seed() {
  for (const t of ['shopify_sync_outbox', 'shopify_variant_links', 'shopify_connections']) sql.exec('DELETE FROM ' + t);
  for (const [m, n] of Object.entries(SHOPS)) {
    sql.prepare(`INSERT INTO shopify_connections (merchant, shop_domain, access_token_enc, refresh_token_enc, token_expires_ts, refresh_expires_ts, status, location_id, connected_ts, updated_ts)
      VALUES (?, ?, ?, 'r', ?, ?, 'active', 'gid://shopify/Location/1', ?, ?)`).run(m, m + '.myshopify.com', await encryptToken('jeton-' + m, env.SHOPIFY_TOKEN_KEY), now + 86400000, now + 86400000 * 30, now, now);
    /* big est la plus ancienne : toutes ses lignes avant celles des autres. */
    const base = m === 'big' ? now - 600000 : now - 60000;
    for (let i = 0; i < n; i++) {
      const v = `${m}-v${String(i).padStart(3, '0')}`;
      sql.prepare(`INSERT INTO shopify_variant_links (merchant, kiwi_variant_id, shopify_variant_id, inventory_item_id, location_id, match_method, last_shopify_quantity, status, updated_ts)
        VALUES (?, ?, ?, ?, 'gid://shopify/Location/1', 'sku', 5, 'active', ?)`).run(m, v, 'gid://shopify/ProductVariant/' + v, 'gid://shopify/InventoryItem/' + v, now);
      sql.prepare(`INSERT INTO shopify_sync_outbox (id, merchant, kiwi_variant_id, target_quantity, status, attempts, next_attempt_ts, created_ts, updated_ts)
        VALUES (?, ?, ?, 4, 'pending', 0, 0, ?, ?)`).run(`o-${v}`, m, v, base + i, base + i);
    }
  }
}

/* Shopify, boutique par boutique : flaky est en panne, les autres acceptent. */
const calls = [];
globalThis.fetch = async (url) => {
  const shop = new URL(String(url)).hostname.replace('.myshopify.com', '');
  calls.push(shop);
  if (shop === 'flaky') return new Response('{"errors":"Service Unavailable"}', { status: 503, headers: { 'Content-Type': 'application/json' } });
  return Response.json({ data: { inventorySetQuantities: { inventoryAdjustmentGroup: { changes: [{ name: 'available', delta: -1, quantityAfterChange: 4 }] }, userErrors: [] } } });
};
const minute = async () => {
  const r = await cron({ request: new Request('https://kiwi.test/api/shopify/cron', { method: 'POST', headers: { Authorization: 'Bearer ' + SECRET } }), env });
  return { status: r.status, body: await r.json() };
};
const left = (m) => Number(sql.prepare('SELECT COUNT(*) AS n FROM shopify_sync_outbox WHERE merchant = ?').get(m).n);
const tried = (m) => Number(sql.prepare('SELECT COUNT(*) AS n FROM shopify_sync_outbox WHERE merchant = ? AND attempts > 0').get(m).n);
const callsTo = (m) => calls.filter((c) => c === m).length;

await seed();
const first = await minute();
ok(first.status === 200 && first.body.processed === 49 && first.body.failed === 1,
  'one cron minute: 50 rows tried, one failure (the shop that is down), its skipped rows take no place in the batch', first.body);
ok(left('small1') === 0 && left('small2') === 0, 'both small shops are up to date after the first minute, behind a 120-row backlog', { small1: left('small1'), small2: left('small2') });
ok(callsTo('flaky') === 1 && tried('flaky') === 1 && left('flaky') === SHOPS.flaky,
  'the shop that is down costs one Shopify call; its other rows wait untouched (no attempt counted)', { calls: callsTo('flaky'), tried: tried('flaky'), left: left('flaky') });
const bigFirst = SHOPS.big - left('big');
ok(bigFirst === 43 && callsTo('big') === bigFirst, 'the big backlog takes the rest of the minute (50 - 3 - 3 - 1)', { pushed: bigFirst });

const second = await minute();
const third = await minute();
ok(left('big') === 0, 'in three minutes the 120-row backlog is gone', { left: left('big'), second: second.body, third: third.body });
ok(callsTo('flaky') === 3 && tried('flaky') === 3, 'one probe per minute for the shop that is down, a different row each time', { calls: callsTo('flaky'), tried: tried('flaky') });

/* A flush for one merchant (the « Synchroniser » button) keeps its oldest-first order. */
await seed();
calls.length = 0;
const own = await flushShopifyOutbox(env, 'big', 10);
const pushedIds = sql.prepare("SELECT kiwi_variant_id FROM shopify_variant_links WHERE merchant = 'big' AND kiwi_variant_id NOT IN (SELECT kiwi_variant_id FROM shopify_sync_outbox WHERE merchant = 'big') ORDER BY kiwi_variant_id").all().map((r) => r.kiwi_variant_id);
ok(own.processed === 10 && JSON.stringify(pushedIds) === JSON.stringify(Array.from({ length: 10 }, (_, i) => `big-v${String(i).padStart(3, '0')}`)) && calls.every((c) => c === 'big'),
  'a single-merchant flush still sends its ten oldest rows, and only its own', { own, pushedIds });

console.log(`✓ shopify-cron-fairness · ${checks} checks`);
