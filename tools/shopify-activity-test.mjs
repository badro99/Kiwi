#!/usr/bin/env node
/* Shopify › « Activité récente » (functions/api/shopify/_activity.js, servi par
 * GET /api/shopify/status dans `activity`).
 *
 * Le panneau ne montrait qu'une ligne « dernière synchro » (note Fable du 30 nov.
 * 2026 : pas d'historique d'état). Le fil se lit dans les tables qui existent
 * déjà, sans migration. Tenu ici, sur une vraie base SQLite et la vraie route :
 *   - chaque commande Shopify qui touche le stock, avec son état (stock retiré,
 *     en attente, à traiter à la main, commande annulée) ;
 *   - l'envoi du stock Kiwi vers Shopify : en attente et en échec, comptés ;
 *   - ce que Shopify a signalé (stock changé là-bas, remboursement), regroupé
 *     par heure pour ne pas noyer le fil ;
 *   - la dernière synchro et la date de connexion ;
 *   - le plus récent d'abord, borné, et rien d'un autre commerce ni d'une autre
 *     boutique ; sans connexion, un fil vide.
 *   node tools/shopify-activity-test.mjs */
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { makeSession, SESS_COOKIE } from '../functions/auth/_lib.js';
import { onRequestPost as connectDirect } from '../functions/api/shopify/connect-direct.js';
import { onRequestGet as statusGet } from '../functions/api/shopify/status.js';
import { activity } from '../functions/api/shopify/_activity.js';

let n = 0, bad = 0;
const ok = (c, m, d) => { if (c) { n++; console.log('  ✓ ' + m); } else { bad++; console.log('  ✗ ' + m + (d !== undefined ? ' · ' + JSON.stringify(d) : '')); } };
console.log('■ Shopify · activité récente (tools/shopify-activity-test.mjs)');
const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
for (const [acc, m] of [['acc-a', 'atlas-test'], ['acc-b', 'other-test']]) {
  sql.prepare("INSERT INTO accounts (id,email,name,business,salt,hash,created_ts) VALUES (?,?,?,?,'00','00',?)").run(acc, acc + '@t.ma', 'S', m, Date.now());
  sql.prepare("INSERT INTO merchant_config (merchant,features,account_id,name,status,updated_ts) VALUES (?,'{}',?,?,'active',?)").run(m, acc, m, Date.now());
}
const DB = {
  prepare(q) { let args = []; const st = { bind(...a) { args = a.map((v) => (v === undefined ? null : v)); return st; },
    first() { const r = sql.prepare(q).get(...args); return r === undefined ? null : r; },
    all() { return { results: sql.prepare(q).all(...args) }; },
    run() { const r = sql.prepare(q).run(...args); return { success: true, meta: { changes: r.changes } }; } }; return st; },
  async batch(stmts) { const out = []; for (const s of stmts) out.push(await s.run()); return out; },
};
const env = { DB, AUTH_SECRET: 'shopify-activity-auth-secret-32bytes!', SHOPIFY_CLIENT_ID: 'id-factice', SHOPIFY_CLIENT_SECRET: 'secret-factice-de-test', SHOPIFY_TOKEN_KEY: 'cle-de-chiffrement-factice-de-plus-de-24-caracteres', SHOPIFY_APP_URL: 'https://kiwi.test' };
globalThis.fetch = async (url, init) => {
  const reply = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json' } });
  if (String(url).endsWith('/admin/oauth/access_token')) return reply({ access_token: 'jeton-factice', scope: 'read_orders', expires_in: 86400 });
  const q = String(JSON.parse(init && init.body || '{}').query || '');
  if (/webhookSubscriptionCreate/.test(q)) return reply({ data: { webhookSubscriptionCreate: { userErrors: [] } } });
  if (/shop\s*\{/.test(q)) return reply({ data: { shop: { myshopifyDomain: 'atlas-test.myshopify.com' } } });
  return reply({ data: {} });
};
const cookie = async (acc) => `${SESS_COOKIE}=${await makeSession(acc, env.AUTH_SECRET)}`;
const get = async (acc, m) => { const r = await statusGet({ env, request: new Request('https://kiwi.test/api/shopify/status?merchant=' + m, { headers: { cookie: await cookie(acc) } }), waitUntil() {} }); return r.json(); };

let body = await get('acc-a', 'atlas-test');
ok(Array.isArray(body.activity) && body.activity.length === 0, 'not connected: the activity list is there and empty', body.activity);

const c = await connectDirect({ env, request: new Request('https://kiwi.test/api/shopify/connect-direct', { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: await cookie('acc-a') }, body: JSON.stringify({ merchant: 'atlas-test', shop: 'atlas-test.myshopify.com' }) }), waitUntil() {} });
ok(c.status === 200, 'the shop connects');
const H = 3600e3, T0 = 1_764_000_000_000;
sql.prepare("UPDATE shopify_connections SET connected_ts = ?, last_sync_ts = ? WHERE merchant = 'atlas-test'").run(T0, T0 + 20 * H);
const inbound = sql.prepare("INSERT INTO shopify_inbound_stock (merchant, order_ref, payload, status, attempts, last_error, created_ts, updated_ts) VALUES (?, ?, '{}', ?, 0, ?, ?, ?)");
inbound.run('atlas-test', '#1041', 'done', '', T0 + H, T0 + H);
inbound.run('atlas-test', '#1042', 'pending', '', T0 + 2 * H, T0 + 2 * H);
inbound.run('atlas-test', '#1043', 'dead', '{"code":"x"}', T0 + 3 * H, T0 + 3 * H);
inbound.run('atlas-test', '#1044', 'done', 'commande-annulee', T0 + 4 * H, T0 + 4 * H);
inbound.run('other-test', '#9999', 'done', '', T0 + 30 * H, T0 + 30 * H);
const outbox = sql.prepare("INSERT INTO shopify_sync_outbox (id, merchant, kiwi_variant_id, target_quantity, status, attempts, created_ts, updated_ts) VALUES (?, ?, ?, 3, ?, 1, ?, ?)");
outbox.run('o1', 'atlas-test', 'p:1', 'pending', T0 + 5 * H, T0 + 5 * H);
outbox.run('o2', 'atlas-test', 'p:2', 'processing', T0 + 5 * H + 60e3, T0 + 5 * H + 60e3);
outbox.run('o3', 'atlas-test', 'p:3', 'failed', T0 + 6 * H, T0 + 6 * H);
const hook = sql.prepare('INSERT INTO shopify_webhook_events (shop_domain, webhook_id, topic, received_ts) VALUES (?, ?, ?, ?)');
hook.run('atlas-test.myshopify.com', 'w1', 'inventory_levels/update', T0 + 7 * H);
hook.run('atlas-test.myshopify.com', 'w2', 'inventory_levels/update', T0 + 7 * H + 600e3);
hook.run('atlas-test.myshopify.com', 'w3', 'inventory_levels/update', T0 + 9 * H);
hook.run('atlas-test.myshopify.com', 'w4', 'refunds/create', T0 + 8 * H);
hook.run('atlas-test.myshopify.com', 'w5', 'orders/create', T0 + 8 * H);
hook.run('elsewhere.myshopify.com', 'w6', 'refunds/create', T0 + 31 * H);
/* GPT audit, 30 Nov: the same shop, earlier, under another merchant (it was
   disconnected there and connected here at T0). Its history is not ours. */
hook.run('atlas-test.myshopify.com', 'w7', 'refunds/create', T0 - 5 * H);
hook.run('atlas-test.myshopify.com', 'w8', 'inventory_levels/update', T0 - 4 * H);
/* Shopify signs webhooks with the shop's permanent domain, which can differ
   from the one typed at connection (Maison 121, 21 Oct). The channel link
   keeps it once known. */
const linkId = sql.prepare("SELECT channel_link_id AS id FROM shopify_connections WHERE merchant = 'atlas-test'").get().id;
sql.prepare("UPDATE channel_links SET config = json_set(COALESCE(config, '{}'), '$.myshopifyDomain', 'qtrh13-p1.myshopify.com') WHERE id = ?").run(linkId);
hook.run('qtrh13-p1.myshopify.com', 'w9', 'refunds/create', T0 + 10 * H);
hook.run('qtrh13-p1.myshopify.com', 'w10', 'refunds/create', T0 - 3 * H);

body = await get('acc-a', 'atlas-test');
const a = body.activity;
const key = (x) => [x.kind, x.state || x.topic || '', x.ref || '', x.n || 0].join(':');
ok(a.every((x, i) => i === 0 || a[i - 1].ts >= x.ts), 'newest first', a.map((x) => x.ts));
ok(key(a[0]) === 'sync:::0' && a[0].ts === T0 + 20 * H, 'the last sync heads the list', a[0]);
ok(a.some((x) => key(x) === 'push:pending::2' && x.ts === T0 + 5 * H + 60e3), 'pending and in-flight pushes count together, at the latest time');
ok(a.some((x) => key(x) === 'push:failed::1'), 'a failed push is counted');
ok(a.some((x) => key(x) === 'hook:inventory_levels/update::2') && a.some((x) => key(x) === 'hook:inventory_levels/update::1'), 'Shopify stock changes are grouped by the hour');
ok(a.some((x) => key(x) === 'hook:refunds/create::1'), 'a refund received is shown');
ok(!a.some((x) => x.topic === 'orders/create'), 'order webhooks are not repeated: the order line already says it');
ok(!JSON.stringify(a).includes('9999'), 'nothing from another store');
ok(a.length === 12 && a[0].kind === 'sync' && a.at(-1).kind === 'connected', 'the route sends every line it has (up to thirty: the card shows the latest and opens the rest), sync first, connection last', a.map(key));
const eight = await activity(DB, 'atlas-test', { shop_domain: 'atlas-test.myshopify.com', connected_ts: T0, last_sync_ts: T0 + 20 * H }, 8);
ok(eight.length === 8 && eight[0].kind === 'sync' && eight.at(-1).kind === 'connected', 'with a limit of eight, the last sync and the connection still keep their place', eight.map(key));
const all = await activity(DB, 'atlas-test', { shop_domain: 'atlas-test.myshopify.com', channel_link_id: linkId, connected_ts: T0, last_sync_ts: T0 + 20 * H }, 20);
ok(all.some((x) => key(x) === 'order:cancelled:#1044:0'), 'a cancelled order reads as cancelled, not as stock taken');
const refunds = all.filter((x) => x.topic === 'refunds/create');
ok(refunds.length === 2 && refunds.every((x) => x.ts >= T0), 'refunds: ours under the typed domain and under the permanent one, none from before this connection', refunds);
ok(!all.some((x) => x.ts < T0), 'a shop that changed merchant: nothing the previous owner received shows here', all.filter((x) => x.ts < T0));
ok(all.some((x) => x.topic === 'refunds/create' && x.ts === T0 + 10 * H), 'a webhook signed with the permanent domain is in the feed');
ok(all.some((x) => key(x) === 'order:done:#1041:0') && all.some((x) => key(x) === 'order:pending:#1042:0') && all.some((x) => key(x) === 'order:dead:#1043:0'), 'each order with its stock state');
ok(!(await activity(DB, 'atlas-test', { shop_domain: 'atlas-test.myshopify.com', connected_ts: T0 }, 20)).some((x) => x.ts === T0 + 10 * H), 'without the channel link the permanent domain is not guessed');
ok(all.at(-1).kind === 'connected' && all.at(-1).ts === T0 && all.at(-1).shop === 'atlas-test.myshopify.com', 'with room, the list ends on the connection, with the shop name');
ok(Object.keys(all[0]).every((k) => ['kind', 'ts', 'state', 'ref', 'n', 'topic', 'shop', 'causes'].includes(k)), 'only display fields leave the server (no payload, no error text)');
ok((await activity(DB, 'atlas-test', null)).length === 0, 'no connection row: empty');

console.log(bad ? `✗ shopify-activity · ${bad} failed` : `✓ shopify-activity · ${n} checks`);
process.exit(bad ? 1 : 0);
