#!/usr/bin/env node
/* Shopify › « Activité récente », l'historique des envois (note Fable du
 * 30 nov. 2026 : « les envois réussis disparaissent : c'est un résumé d'état,
 * pas un historique » ; « nommer les variantes d'un envoi échoué » ; « les
 * commandes renvoient vers l'admin Shopify »).
 *
 * Sur une vraie base SQLite (schema.sql), la vraie file d'envoi
 * (flushShopifyOutbox) et la vraie route GET /api/shopify/status :
 *   - chaque envoi laisse une trace par heure : envoyé, échoué, écart, disparu ;
 *     compté, jusqu'à cent articles retenus pour les nommer (le document entier borné à 1 500), gardé 30 jours ;
 *   - le fil lit cette trace, nomme les articles par le catalogue Kiwi
 *     (produit · couleur taille) et les commandes par leur numéro Shopify
 *     (« #1047 »), avec l'id qui sert au lien vers l'admin ;
 *   - rangé dans store_docs, document serveur : aucune table neuve, rien que la
 *     prod n'ait déjà (tools/schema-minimum-test.mjs), et ni la caisse ni le
 *     navigateur ne peuvent le lire ou l'écrire par /api/store ;
 *   - si l'écriture échoue, l'envoi du stock marche comme avant et le fil
 *     retombe sur la file.
 *   node tools/shopify-push-log-test.mjs */
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { makeSession, SESS_COOKIE } from '../functions/auth/_lib.js';
import { encryptToken, flushShopifyOutbox } from '../functions/api/shopify/_lib.js';
import * as CP from '../functions/api/_catalog-parts.js';
import { logPushes, variantNames, readPushLog, PUSH_LOG, failureCause, CAUSES } from '../functions/api/shopify/_push-log.js';
import { activity } from '../functions/api/shopify/_activity.js';
import { enqueueInboundStock } from '../functions/api/shopify/_inbound-stock.js';
import { onRequestGet as statusGet } from '../functions/api/shopify/status.js';

let n = 0, bad = 0;
const ok = (c, m, d) => { if (c) { n++; console.log('  ✓ ' + m); } else { bad++; console.log('  ✗ ' + m + (d !== undefined ? ' · ' + JSON.stringify(d) : '')); } };
console.log('■ Shopify · historique des envois (tools/shopify-push-log-test.mjs)');

/* log : chaque instruction jouée (texte SQL et nombre de paramètres liés), pour
 * vérifier ce que la requête touche et la limite de 100 paramètres de D1. */
function database(withLog = true) {
  const sql = new DatabaseSync(':memory:');
  sql.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  if (!withLog) sql.exec('DROP TABLE store_docs');
  const log = [];
  const DB = {
    prepare(q) { let args = []; const rec = () => log.push({ q, n: args.length }); const st = { bind(...a) { args = a.map((v) => (v === undefined ? null : v)); return st; },
      first() { rec(); const r = sql.prepare(q).get(...args); return r === undefined ? null : r; },
      all() { rec(); return { results: sql.prepare(q).all(...args) }; },
      run() { rec(); const r = sql.prepare(q).run(...args); return { success: true, meta: { changes: r.changes } }; } }; return st; },
    async batch(stmts) { sql.exec('BEGIN'); try { const out = []; for (const s of stmts) out.push(await s.run()); sql.exec('COMMIT'); return out; } catch (e) { sql.exec('ROLLBACK'); throw e; } },
  };
  return { sql, DB, log };
}

const H = 3600e3, NOW = Date.UTC(2026, 10, 30, 21, 20);
const doc = (sql, m) => { const r = sql.prepare('SELECT data FROM store_docs WHERE merchant = ? AND feature = ?').get(m, PUSH_LOG); return r ? JSON.parse(r.data).rows : []; };
const put = (sql, m, rows) => sql.prepare('INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?) ON CONFLICT (merchant, feature) DO UPDATE SET data = excluded.data, rev = rev + 1').run(m, PUSH_LOG, JSON.stringify({ v: 1, rows }), NOW);

/* 1. The log itself. */
{
  const { sql, DB } = database();
  await logPushes({ DB }, [
    { merchant: 'atlas', outcome: 'pushed', id: 'v1' }, { merchant: 'atlas', outcome: 'pushed', id: 'v2' },
    { merchant: 'atlas', outcome: 'pushed', id: 'v1' }, { merchant: 'atlas', outcome: 'failed', id: 'v3' },
    { merchant: 'other', outcome: 'pushed', id: 'z1' },
  ], NOW);
  const rows = doc(sql, 'atlas');
  ok(rows.length === 2 && doc(sql, 'other').length === 1, 'one line per outcome and hour, in each store\'s own document', rows);
  const pushed = rows.find((r) => r.o === 'pushed');
  ok(pushed.n === 3 && JSON.stringify(pushed.ids.slice().sort()) === '["v1","v2"]', 'every push is counted, each article kept once', pushed);
  ok(pushed.h === Math.floor(NOW / H) * H && pushed.t === NOW, 'grouped on the hour');
  await logPushes({ DB }, ['v4', 'v5', 'v6', 'v7', 'v2'].map((id) => ({ merchant: 'atlas', outcome: 'pushed', id })), NOW + 60e3);
  const merged = doc(sql, 'atlas').find((r) => r.o === 'pushed');
  ok(merged.n === 8 && merged.ids.join() === 'v1,v2,v4,v5,v6,v7', 'the same hour adds up; the articles kept in order, once each', merged);
  put(sql, 'atlas', doc(sql, 'atlas').concat([{ h: NOW - 40 * 86400e3, o: 'pushed', n: 1, ids: [], t: NOW - 40 * 86400e3 }]));
  await logPushes({ DB }, [{ merchant: 'atlas', outcome: 'failed', id: 'v3' }], NOW + 120e3);
  ok(!doc(sql, 'atlas').some((r) => r.h < NOW - 31 * 86400e3), 'kept thirty days');
  ok(doc(sql, 'other').length === 1, 'pruning one store leaves the others alone');
  ok(!fs.readFileSync(new URL('../functions/api/store.js', import.meta.url), 'utf8').includes("'" + PUSH_LOG + "'"), 'a server document: not in /api/store, so no till or browser reads or writes it');
  let threw = false;
  try { await logPushes(database(false), [{ merchant: 'atlas', outcome: 'pushed', id: 'v1' }], NOW); } catch (_) { threw = true; }
  ok(!threw, 'the log cannot be written: skipped, nothing throws');

  sql.prepare('INSERT INTO catalogs (merchant, data, rev, updated_ts) VALUES (?, ?, 1, ?)').run('atlas', JSON.stringify({
    products: [{ id: 'p1', name: 'Chemise lin' }, { id: 'p2', name: 'Jean droit' }],
    variants: [{ id: 'v1', productId: 'p1', colorLabel: 'Blanc', size: 'M' }, { id: 'v2', productId: 'p2', colorLabel: 'Standard', size: '32' }, { id: 'v3', productId: 'p1', colorLabel: '', size: 'Unique' }],
  }), NOW);
  const names = await variantNames(DB, 'atlas', ['v1', 'v2', 'v3', 'ghost']);
  ok(names.get('v1') === 'Chemise lin · Blanc M' && names.get('v2') === 'Jean droit · 32' && names.get('v3') === 'Chemise lin', 'articles are named from the Kiwi catalogue: product · colour size, without « Standard » or « Unique »', [...names]);
  ok(!names.has('ghost') && (await variantNames(DB, 'nobody', ['v1'])).size === 0, 'an unknown article or store gives no name, and no error');
  ok((await variantNames(database(false).DB, 'atlas', [])).size === 0, 'nothing asked, nothing read');
}

/* 1b. Caps: a line keeps 100 articles, the whole document 1 500. Above that,
 * the oldest lines are cut to 5 articles, the newest keep their full list. */
{
  const { sql, DB } = database();
  const many = Array.from({ length: 140 }, (_, i) => 'f' + i);
  await logPushes({ DB }, many.map((id) => ({ merchant: 'big-log', outcome: 'failed', id })), NOW);
  const failed = doc(sql, 'big-log').find((r) => r.o === 'failed');
  ok(failed.n === 140 && failed.ids.length === 100 && failed.ids[0] === 'f0' && failed.ids[99] === 'f99', 'one hour, 140 failed articles: the first 100 kept, the count stays 140', { n: failed.n, len: failed.ids.length });
  await logPushes({ DB }, many.map((id) => ({ merchant: 'big-log', outcome: 'failed', id: 'g' + id })), NOW + 60e3);
  const again = doc(sql, 'big-log').find((r) => r.o === 'failed');
  ok(again.ids.length === 100 && again.n === 280 && again.ids[0] === 'f0', 'logged again in the same hour: still 100 ids, the count adds up', { n: again.n, len: again.ids.length });
  ok((await readPushLog(DB, 'big-log', 0, 10))[0].ids.length === 100, 'readPushLog hands back the 100 ids');

  const old = Array.from({ length: 20 }, (_, i) => ({ h: NOW - (i + 1) * H, o: 'pushed', n: 100, ids: Array.from({ length: 100 }, (__, k) => 'r' + i + '-' + k), t: NOW - (i + 1) * H + 60e3 }));
  const wide = database();
  put(wide.sql, 'cap', old);
  await logPushes({ DB: wide.DB }, [{ merchant: 'cap', outcome: 'pushed', id: 'new' }], NOW);
  const capped = doc(wide.sql, 'cap');
  const total = capped.reduce((s, r) => s + r.ids.length, 0);
  ok(total <= 1500 && total > 1000, 'a document of 2 001 ids is brought under 1 500 (' + total + ')');
  ok(capped.find((r) => r.h === NOW - H).ids.length === 100 && capped.find((r) => r.h === NOW - 14 * H).ids.length === 100, 'the newest lines keep their full list');
  const oldest = capped.find((r) => r.h === NOW - 20 * H);
  ok(oldest.ids.length === 5 && oldest.n === 100, 'the oldest line is cut to five articles, its count untouched', oldest);
  const thisHour = Math.floor(NOW / H) * H;
  ok(capped.every((r) => r.h === thisHour || r.ids.length >= 5), 'no old line is cut below five articles');

  const dbWide = database();
  const cat = { products: [], variants: [] };
  for (let i = 0; i < 140; i++) { cat.products.push({ id: 'q' + i, name: 'Article ' + i }); cat.variants.push({ id: 'x' + i, productId: 'q' + i, colorLabel: 'Blanc', size: 'M' }); }
  dbWide.sql.prepare('INSERT INTO catalogs (merchant, data, rev, updated_ts) VALUES (?, ?, 1, ?)').run('wide', JSON.stringify(cat), NOW);
  await logPushes({ DB: dbWide.DB }, many.map((_, i) => ({ merchant: 'wide', outcome: 'failed', id: 'x' + i })), NOW);
  const feed = await activity(dbWide.DB, 'wide', { shop_domain: 'wide.myshopify.com', connected_ts: NOW - 48 * H, last_sync_ts: 0 }, 30);
  const f = feed.find((x) => x.kind === 'push' && x.state === 'failed');
  ok(f && f.n === 140 && f.names.length === 100 && f.names[0] === 'Article 0 · Blanc M' && f.names[99] === 'Article 99 · Blanc M', 'the feed names 100 of 140 failed articles, from 140 products (the products cap is no longer 60)', f && f.names && f.names.length);
}

/* 2. The real queue writes the log, and a push still works without the table. */
const KEY = 'push-log-test-encryption-key-with-32-bytes!';
async function seeded(withLog) {
  const db = database(withLog);
  db.sql.prepare(`INSERT INTO shopify_connections (merchant, shop_domain, access_token_enc, token_expires_ts, scopes, location_id, location_name, channel_link_id, status, connected_ts, updated_ts)
    VALUES ('atlas-test', 'atlas-test.myshopify.com', ?, ?, 'write_inventory', 'loc-1', 'Boutique', '', 'active', ?, ?)`).run(await encryptToken('jeton-factice', KEY), Date.now() + 86400e3, NOW - 48 * H, NOW);
  for (const id of ['v1', 'v2', 'v3']) {
    db.sql.prepare(`INSERT INTO shopify_variant_links (merchant, kiwi_variant_id, shopify_variant_id, inventory_item_id, location_id, match_method, last_shopify_quantity, status, updated_ts)
      VALUES ('atlas-test', ?, ?, ?, 'loc-1', 'sku', 5, 'active', ?)`).run(id, 'sv-' + id, 'gid://shopify/InventoryItem/' + id.slice(1), NOW);
    db.sql.prepare(`INSERT INTO shopify_sync_outbox (id, merchant, kiwi_variant_id, target_quantity, status, attempts, next_attempt_ts, created_ts, updated_ts)
      VALUES (?, 'atlas-test', ?, 4, 'pending', 0, 0, ?, ?)`).run('o-' + id, id, NOW, NOW);
  }
  return db;
}
const realFetch = globalThis.fetch;
globalThis.fetch = async (_url, init) => {
  const item = JSON.parse(init.body).variables.input.quantities[0].inventoryItemId;
  const userErrors = item.endsWith('/2') ? [{ code: 'CHANGE_FROM_QUANTITY_STALE', message: 'stale' }] : item.endsWith('/3') ? [{ code: 'INVALID_QUANTITY_TOO_HIGH', message: 'too high' }] : [];
  return new Response(JSON.stringify({ data: { inventorySetQuantities: { inventoryAdjustmentGroup: { changes: [] }, userErrors } } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
};
const env = (DB) => ({ DB, SHOPIFY_TOKEN_KEY: KEY, SHOPIFY_CLIENT_ID: 'id', SHOPIFY_CLIENT_SECRET: 'secret', AUTH_SECRET: 'push-log-auth-secret-with-32-bytes!!' });
{
  const { sql, DB } = await seeded(true);
  const out = await flushShopifyOutbox(env(DB), 'atlas-test', 10);
  ok(out.processed === 1 && out.failed === 2, 'the queue runs as before: one sent, a drift and a passing failure', out);
  const log = Object.fromEntries(doc(sql, 'atlas-test').map((r) => [r.o, r]));
  ok(log.pushed?.n === 1 && log.pushed.ids.join() === 'v1', 'a successful push leaves a trace, with its article', log.pushed);
  ok(log.drift?.ids.join() === 'v2' && log.failed?.ids.join() === 'v3', 'a drift and a failure are told apart, each with its article', log);
}
{
  const { sql, DB } = await seeded(false);
  const out = await flushShopifyOutbox(env(DB), 'atlas-test', 10);
  ok(out.processed === 1 && out.failed === 2 && !sql.prepare("SELECT 1 FROM shopify_sync_outbox WHERE kiwi_variant_id = 'v1'").get(), 'when the log cannot be written, pushes still go through and leave the queue');
}
globalThis.fetch = realFetch;

/* 3. The feed reads it. */
{
  const { sql, DB } = database();
  const row = { shop_domain: 'atlas-test.myshopify.com', channel_link_id: '', connected_ts: NOW - 48 * H, last_sync_ts: NOW - H };
  sql.prepare('INSERT INTO catalogs (merchant, data, rev, updated_ts) VALUES (?, ?, 1, ?)').run('atlas-test', JSON.stringify({
    products: [{ id: 'p1', name: 'Chemise lin' }], variants: [{ id: 'v1', productId: 'p1', colorLabel: 'Blanc', size: 'M' }, { id: 'v3', productId: 'p1', colorLabel: 'Noir', size: 'L' }],
  }), NOW);
  put(sql, 'atlas-test', [{ h: NOW - 3 * H, o: 'pushed', n: 4, ids: ['v1'], t: NOW - 3 * H + 600e3 }, { h: NOW - 2 * H, o: 'failed', n: 2, ids: ['v3', 'v1'], t: NOW - 2 * H + 60e3 }, { h: NOW - 60 * H, o: 'pushed', n: 9, ids: [], t: NOW - 60 * H }]);
  put(sql, 'other-test', [{ h: NOW - H, o: 'failed', n: 1, ids: ['v1'], t: NOW - H }]);
  sql.prepare("INSERT INTO shopify_sync_outbox (id, merchant, kiwi_variant_id, target_quantity, status, attempts, created_ts, updated_ts) VALUES ('q1', 'atlas-test', 'v1', 3, 'failed', 2, ?, ?)").run(NOW - 2 * H, NOW - 2 * H);
  await enqueueInboundStock({ DB }, 'atlas-test', { id: 5688123456789, name: '#1047', created_at: '2026-11-30T19:00:00Z', line_items: [] });
  sql.prepare("UPDATE shopify_inbound_stock SET updated_ts = ? WHERE order_ref = '5688123456789'").run(NOW - 30 * 60e3);
  sql.prepare("INSERT INTO shopify_inbound_stock (merchant, order_ref, payload, status, attempts, last_error, created_ts, updated_ts) VALUES ('atlas-test', '5688000000001', '{}', 'dead', 3, '', ?, ?)").run(NOW - 4 * H, NOW - 4 * H);
  const a = await activity(DB, 'atlas-test', row, 30);
  const pushed = a.find((x) => x.kind === 'push' && x.state === 'pushed'), failed = a.filter((x) => x.kind === 'push' && x.state === 'failed');
  ok(pushed && pushed.n === 4 && pushed.ts === NOW - 3 * H + 600e3 && pushed.names.join() === 'Chemise lin · Blanc M', 'a successful push is in the feed, counted and named', pushed);
  ok(failed.length === 1 && failed[0].n === 2 && failed[0].names.join(' | ') === 'Chemise lin · Noir L | Chemise lin · Blanc M', 'a failed push names its articles, and the queue does not repeat it', failed);
  ok(!a.some((x) => x.ts < row.connected_ts), 'nothing from before this connection');
  ok(!JSON.stringify(a).includes('other-test') && a.filter((x) => x.state === 'failed').length === 1, 'nothing from another store');
  ok(!failed[0].causes, 'a failure logged without a cause says nothing about why (no causes key)');
  const order = a.find((x) => x.kind === 'order' && x.ref === '5688123456789');
  ok(order && order.name === '#1047', 'an order reads by its Shopify number, and keeps its id for the admin link', order);
  const old = a.find((x) => x.kind === 'order' && x.ref === '5688000000001');
  ok(old && !old.name && old.state === 'dead', 'an order recorded before names were kept still shows, by its id');
  ok(a.every((x) => Object.keys(x).every((k) => ['kind', 'ts', 'state', 'ref', 'n', 'topic', 'shop', 'names', 'name', 'causes', 'causeCounts'].includes(k))), 'only display fields leave the server');

  const noLog = database(true);
  noLog.sql.prepare("INSERT INTO shopify_sync_outbox (id, merchant, kiwi_variant_id, target_quantity, status, attempts, created_ts, updated_ts) VALUES ('q1', 'atlas-test', 'v1', 3, 'failed', 2, ?, ?)").run(NOW - 2 * H, NOW - 2 * H);
  const fallback = await activity(noLog.DB, 'atlas-test', row, 30);
  ok(fallback.some((x) => x.kind === 'push' && x.state === 'failed' && x.n === 1), 'failures from before the log existed: the failing queue still shows', fallback);

  /* The route asks for a longer list: the card shows the latest and opens the rest. */
  sql.prepare("INSERT INTO accounts (id,email,name,business,salt,hash,created_ts) VALUES ('acc-a','a@t.ma','S','atlas-test','00','00',?)").run(NOW);
  sql.prepare("INSERT INTO merchant_config (merchant,features,account_id,name,status,updated_ts) VALUES ('atlas-test','{}','acc-a','atlas-test','active',?)").run(NOW);
  sql.prepare(`INSERT INTO shopify_connections (merchant, shop_domain, access_token_enc, token_expires_ts, scopes, location_id, location_name, channel_link_id, status, connected_ts, updated_ts, last_sync_ts)
    VALUES ('atlas-test', 'atlas-test.myshopify.com', 'x', 0, '', 'loc-1', 'Boutique', '', 'active', ?, ?, ?)`).run(row.connected_ts, NOW, row.last_sync_ts);
  for (let i = 0; i < 25; i++) sql.prepare("INSERT INTO shopify_inbound_stock (merchant, order_ref, payload, status, attempts, last_error, created_ts, updated_ts) VALUES ('atlas-test', ?, '{}', 'done', 0, '', ?, ?)").run('77' + i, NOW - 5 * H - i * 60e3, NOW - 5 * H - i * 60e3);
  const e = env(DB);
  const cookie = `${SESS_COOKIE}=${await makeSession('acc-a', e.AUTH_SECRET)}`;
  globalThis.fetch = async () => new Response(JSON.stringify({ data: {} }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  const res = await statusGet({ env: e, request: new Request('https://kiwi.test/api/shopify/status?merchant=atlas-test', { headers: { cookie } }), waitUntil() {} });
  globalThis.fetch = realFetch;
  const body = await res.json();
  ok(Array.isArray(body.activity) && body.activity.length === 30 && body.activity.at(-1).kind === 'connected', 'the panel gets thirty lines, the connection still last', body.activity && body.activity.length);
}

/* 4. A catalogue split into catalog_parts (over SPLIT_BYTES): the names come
 * from the current generation only, a missing part gives fewer names and no
 * error, a small catalogue never touches catalog_parts, and no statement binds
 * more than 100 parameters. */
const BIG = {
  products: Array.from({ length: 40 }, (_, k) => ({ id: 'p' + k, name: 'Chemise lin ' + k, note: 'y'.repeat(200) })),
  variants: Array.from({ length: 4000 }, (_, i) => ({ id: 'v' + i, productId: 'p' + (i % 40), colorLabel: 'Blanc', size: String(i % 50), note: 'x'.repeat(400) })),
  moves: [],
};
function bigDb() {
  const db = database();
  const packed = CP.packCatalog(BIG);
  db.sql.prepare('INSERT INTO catalogs (merchant, data, rev, updated_ts) VALUES (?, ?, 1, ?)').run('big-shop', packed.head, NOW);
  packed.parts.forEach((p, i) => db.sql.prepare('INSERT INTO catalog_parts (merchant, gen, part, data) VALUES (?, ?, ?, ?)').run('big-shop', packed.gen, i, p));
  db.packed = packed;
  return db;
}
const sixtyIds = Array.from({ length: 60 }, (_, i) => 'v' + i);
const maxBound = (log) => Math.max(0, ...log.map((s) => s.n));
{
  const db = bigDb();
  ok(db.packed.parts.length >= 3 && db.packed.gen, 'the fixture is really split: head plus several parts', db.packed.parts.length);
  const home = db.sql.prepare('SELECT part FROM catalog_parts WHERE merchant = ? AND gen = ? AND instr(data, ?) > 0').get('big-shop', db.packed.gen, '"id":"v3999"');
  ok(home && home.part > 0, 'variant v3999 sits in a later part, not the first', home);
  const names = await variantNames(db.DB, 'big-shop', ['v3999', 'v0', 'ghost']);
  ok(names.get('v3999') === 'Chemise lin 39 · Blanc 49' && names.get('v0') === 'Chemise lin 0 · Blanc 0', 'a split catalogue is named: product from the products parts, colour size from the variants part', [...names]);
  ok(!names.has('ghost'), 'an unknown id in a split catalogue gives no name');

  /* An old generation still in catalog_parts must not name anything. */
  db.sql.prepare('INSERT INTO catalog_parts (merchant, gen, part, data) VALUES (?, ?, ?, ?)').run('big-shop', 'OLDGEN', 0,
    '{"k":"variants","items":[{"id":"v3999","productId":"p39","colorLabel":"Ancien","size":"Z"}]}');
  db.sql.prepare('INSERT INTO catalog_parts (merchant, gen, part, data) VALUES (?, ?, ?, ?)').run('big-shop', 'OLDGEN', 1,
    '{"k":"products","items":[{"id":"p39","name":"Ancienne chemise"}]}');
  const current = await variantNames(db.DB, 'big-shop', ['v3999']);
  ok(current.get('v3999') === 'Chemise lin 39 · Blanc 49', 'leftover parts of an old generation are ignored', [...current]);

  /* A part that went missing: what remains is still named, nothing throws. */
  const holed = bigDb();
  holed.sql.prepare("DELETE FROM catalog_parts WHERE merchant = ? AND gen = ? AND instr(data, '\"id\":\"v0\"') > 0").run('big-shop', holed.packed.gen);
  let threw = false, holeNames = null;
  try { holeNames = await variantNames(holed.DB, 'big-shop', ['v0', 'v3999']); } catch (_) { threw = true; }
  ok(!threw && holeNames && !holeNames.has('v0') && holeNames.get('v3999') === 'Chemise lin 39 · Blanc 49', 'a missing part: the names left are returned, no throw', holeNames && [...holeNames]);

  /* The bound: one statement per call, never more than 100 parameters. */
  db.log.length = 0;
  await variantNames(db.DB, 'big-shop', sixtyIds);
  ok(db.log.length > 0 && maxBound(db.log) <= 100, 'split catalogue, 60 ids: every statement binds at most 100 parameters', { n: db.log.length, max: maxBound(db.log) });

  /* catalogItemsWhere: the one reader, with its guards. */
  ok(typeof CP.catalogItemsWhere === 'function', 'catalogItemsWhere is exported from _catalog-parts.js');
  if (typeof CP.catalogItemsWhere === 'function') {
    const items = await CP.catalogItemsWhere(db.DB, 'big-shop', 'variants', 'id', ['v3999', 'v3999', '', 'ghost'], ['id', 'size']);
    ok(Array.isArray(items) && items.length === 1 && items[0].id === 'v3999' && items[0].size === '49' && !('note' in items[0]), 'catalogItemsWhere returns only the fields asked for, deduped, empty values dropped', items);
    ok((await CP.catalogItemsWhere(db.DB, 'big-shop', 'variants', 'id', ['v1'])).length === 0, 'no field asked, nothing read');
    db.log.length = 0;
    const r1 = await CP.catalogItemsWhere(db.DB, 'big-shop', 'catalogs', 'id', ['v1'], ['id']).catch(() => []);
    const r2 = await CP.catalogItemsWhere(db.DB, 'big-shop', 'variants', "id') OR 1=1 --", ['v1'], ['id']).catch(() => []);
    ok(Array.isArray(r1) && r1.length === 0 && Array.isArray(r2) && r2.length === 0 && db.log.length === 0, 'a key outside products/variants/moves, or a field with odd characters, reads nothing');
    db.log.length = 0;
    await CP.catalogItemsWhere(db.DB, 'big-shop', 'variants', 'id', sixtyIds, ['id']);
    ok((await CP.catalogItemsWhere(db.DB, 'big-shop', 'variants', 'id', ['v1'], ['id', "size') AS x --"])).length === 0, 'an odd column name reads nothing either');
    ok(db.log.length > 0 && maxBound(db.log) <= 100, 'catalogItemsWhere binds one list parameter, not one per value', { max: maxBound(db.log) });
  }
}
{
  /* A small catalogue keeps its exact old behaviour and never reads catalog_parts. */
  const db = database();
  db.sql.prepare('INSERT INTO catalogs (merchant, data, rev, updated_ts) VALUES (?, ?, 1, ?)').run('atlas', JSON.stringify({
    products: [{ id: 'p1', name: 'Chemise lin' }, { id: 'p2', name: 'Jean droit' }],
    variants: [{ id: 'v1', productId: 'p1', colorLabel: 'Blanc', size: 'M' }, { id: 'v2', productId: 'p2', colorLabel: 'Standard', size: '32' }, { id: 'v3', productId: 'p1', colorLabel: '', size: 'Unique' }],
  }), NOW);
  db.log.length = 0;
  const names = await variantNames(db.DB, 'atlas', ['v1', 'v2', 'v3', 'ghost']);
  ok(names.get('v1') === 'Chemise lin · Blanc M' && names.get('v2') === 'Jean droit · 32' && names.get('v3') === 'Chemise lin' && !names.has('ghost'), 'a small catalogue: names unchanged', [...names]);
  ok(db.log.length > 0 && !db.log.some((s) => s.q.includes('catalog_parts')), 'a small catalogue: no statement mentions catalog_parts', db.log.map((s) => s.q.slice(0, 80)));
  db.log.length = 0;
  await variantNames(db.DB, 'atlas', sixtyIds);
  ok(maxBound(db.log) <= 100, 'small catalogue, 60 ids: every statement binds at most 100 parameters', maxBound(db.log));
  db.sql.prepare('INSERT INTO catalogs (merchant, data, rev, updated_ts) VALUES (?, ?, 1, ?)').run('numbers', JSON.stringify({
    products: [{ id: 12, name: 'Babouche' }], variants: [{ id: 7, productId: 12, colorLabel: 'Rouge', size: '40' }],
  }), NOW);
  ok((await variantNames(db.DB, 'numbers', ['7'])).get('7') === 'Babouche · Rouge 40', 'a catalogue with numeric ids is named too (the push log keeps ids as text)');
}

/* 5. Causes: why a push failed. A failure keeps counts per cause in its hour's
 * row (c), the feed names the causes present, most frequent first. Only the
 * pure classifier sees the raw error; the browser gets the cause word. */
{
  ok(JSON.stringify(CAUSES) === '["quota","auth","missing","refused","other"]', 'the causes, in the order ties are shown');
  const table = [
    [{ status: 429 }, 'quota'], [{ codes: ['THROTTLED'] }, 'quota'], [new Error('Throttled'), 'quota'],
    ['shopify-graphql-429', 'quota'], ['Too many requests, slow down', 'quota'], ['You exceeded the cost limit', 'quota'],
    [{ status: 401 }, 'auth'], [{ status: 403 }, 'auth'], [{ codes: ['ACCESS_DENIED'] }, 'auth'], [{ codes: ['FORBIDDEN'] }, 'auth'],
    [new Error('shopify-reauthorize'), 'auth'], [new Error('shopify-not-connected'), 'auth'], [new Error('shopify-refresh-failed'), 'auth'],
    ['shopify-graphql-401', 'auth'], ['shopify-graphql-403', 'auth'], ['Invalid API key or access token', 'auth'],
    [new Error('shopify-graphql-404'), 'missing'], [{ codes: ['NOT_FOUND'] }, 'missing'], ['Item could not be found', 'missing'],
    ['Article introuvable', 'missing'], [Object.assign(new Error('x'), { status: 404 }), 'missing'],
    [new Error('Internal error'), 'other'], ['shopify-graphql-500', 'other'], [{ codes: ['INVALID_QUANTITY_TOO_HIGH'], message: 'too high' }, 'refused'], [{ status: 200, codes: ['INTERNAL_SERVER_ERROR'] }, 'other'], [{ codes: ['SERVICE_UNAVAILABLE'] }, 'other'], ['The specified inventory item is not stocked at the location.', 'refused'], [{ status: 422 }, 'refused'], [{ status: 400 }, 'refused'], [{ codes: [''] }, 'other'],
    [{ status: 429, codes: ['ACCESS_DENIED'] }, 'auth'], [undefined, 'other'], [null, 'other'], ['', 'other'],
  ];
  const wrong = table.filter(([input, want]) => failureCause(input) !== want);
  ok(wrong.length === 0, 'failureCause: every case classified (first match wins)', wrong.map(([i, w]) => [String(i && i.message || i), w, failureCause(i)]));
  ok(CAUSES.includes(failureCause({ message: 'anything at all' })), 'failureCause only ever answers one of the five causes');

  /* The real queue: 429 (throttled), 401 (token refused), a userError that is
   * neither stale nor gone, a gone article, a drift, a pushed row. */
  const cdb = database();
  cdb.sql.prepare(`INSERT INTO shopify_connections (merchant, shop_domain, access_token_enc, token_expires_ts, scopes, location_id, location_name, channel_link_id, status, connected_ts, updated_ts)
    VALUES ('cause-shop', 'cause-shop.myshopify.com', ?, ?, 'write_inventory', 'loc-1', 'Boutique', '', 'active', ?, ?)`).run(await encryptToken('jeton-factice', KEY), Date.now() + 86400e3, NOW - 48 * H, NOW);
  const hits = { h1: 'throttled', h2: 'refused', h3: 'toohigh', h4: 'gone', h5: 'stale', h6: 'ok' };  /* h1..h6: see the fetch below */
  for (const tail of Object.keys(hits)) {
    cdb.sql.prepare(`INSERT INTO shopify_variant_links (merchant, kiwi_variant_id, shopify_variant_id, inventory_item_id, location_id, match_method, last_shopify_quantity, status, updated_ts)
      VALUES ('cause-shop', ?, ?, ?, 'loc-1', 'sku', 5, 'active', ?)`).run(tail, 'sv-' + tail, 'gid://shopify/InventoryItem/' + tail, NOW);
    cdb.sql.prepare(`INSERT INTO shopify_sync_outbox (id, merchant, kiwi_variant_id, target_quantity, status, attempts, next_attempt_ts, created_ts, updated_ts)
      VALUES (?, 'cause-shop', ?, 4, 'pending', 0, 0, ?, ?)`).run('o-' + tail, tail, NOW, NOW);
  }
  const json = { headers: { 'Content-Type': 'application/json' } };
  const realFetch2 = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    const item = JSON.parse(init.body).variables.input.quantities[0].inventoryItemId;
    const tail = item.slice(item.lastIndexOf('/') + 1);
    if (tail === 'h1') return new Response(JSON.stringify({ errors: [{ message: 'Throttled', extensions: { code: 'THROTTLED' } }] }), { status: 429, ...json });
    if (tail === 'h2') return new Response(JSON.stringify({ errors: [{ message: 'Invalid API key or access token', extensions: { code: 'UNAUTHORIZED' } }] }), { status: 401, ...json });
    const userErrors = tail === 'h3' ? [{ code: 'INVALID_QUANTITY_TOO_HIGH', message: 'too high' }]
      : tail === 'h4' ? [{ code: 'INVALID_INVENTORY_ITEM', message: 'gone' }]
        : tail === 'h5' ? [{ code: 'CHANGE_FROM_QUANTITY_STALE', message: 'stale' }] : [];
    return new Response(JSON.stringify({ data: { inventorySetQuantities: { inventoryAdjustmentGroup: { changes: [] }, userErrors } } }), { status: 200, ...json });
  };
  let flushed;
  try { flushed = await flushShopifyOutbox(env(cdb.DB), 'cause-shop', 10); } finally { globalThis.fetch = realFetch2; }
  ok(flushed.processed === 1 && flushed.failed === 5, 'the queue: one sent, five not (throttled, refused, too high, gone, drift)', flushed);
  const clog = doc(cdb.sql, 'cause-shop');
  const failedRow = clog.find((r) => r.o === 'failed');
  ok(failedRow && JSON.stringify(failedRow.c) === '{"quota":1,"auth":1,"refused":1}', 'a failed hour keeps its counts per cause: quota, auth and refused (Shopify gave a code) once each', failedRow && failedRow.c);
  ok(clog.filter((r) => r.o !== 'failed').every((r) => !('c' in r)), 'pushed, drift and gone rows carry no cause');
  const cfeed = await activity(cdb.DB, 'cause-shop', { shop_domain: 'cause-shop.myshopify.com', connected_ts: NOW - 48 * H, last_sync_ts: 0 }, 30);
  const cf = cfeed.find((x) => x.kind === 'push' && x.state === 'failed');
  ok(cf && JSON.stringify(cf.causes) === '["quota","auth","refused"]', 'the feed names the causes of the failed line, ties in the order quota, auth, refused', cf && cf.causes);
  ok(cf && JSON.stringify(cf.causeCounts) === '{"quota":1,"auth":1,"refused":1}', 'and how many articles each cause covers', cf && cf.causeCounts);
  ok(cfeed.filter((x) => x.kind === 'push' && x.state !== 'failed').every((x) => !('causes' in x)), 'pushed, drift and gone lines carry no causes');

  /* The log itself: counts add up per hour, the most frequent cause first, an
   * unknown cause is dropped, and a non-failure never takes a cause. */
  const rdb = database();
  await logPushes({ DB: rdb.DB }, [
    { merchant: 'rank', outcome: 'failed', id: 'a', cause: 'auth' }, { merchant: 'rank', outcome: 'failed', id: 'b', cause: 'auth' },
    { merchant: 'rank', outcome: 'failed', id: 'c', cause: 'quota' }, { merchant: 'rank', outcome: 'failed', id: 'd', cause: 'bogus' },
    { merchant: 'rank', outcome: 'pushed', id: 'e', cause: 'quota' },
  ], NOW);
  const rank = (await readPushLog(rdb.DB, 'rank', 0, 10)).find((r) => r.o === 'failed');
  ok(rank && JSON.stringify(rank.causes) === '["auth","quota"]', 'the most frequent cause first; an unknown cause is dropped', rank);
  ok((await readPushLog(rdb.DB, 'rank', 0, 10)).find((r) => r.o === 'pushed').causes === undefined, 'a pushed line never has causes');
  await logPushes({ DB: rdb.DB }, [{ merchant: 'rank', outcome: 'failed', id: 'f', cause: 'quota' }, { merchant: 'rank', outcome: 'failed', id: 'g', cause: 'quota' }], NOW + 60e3);
  const merged = (await readPushLog(rdb.DB, 'rank', 0, 10)).find((r) => r.o === 'failed');
  ok(JSON.stringify(merged.causes) === '["quota","auth"]', 'the same hour: counts merge, quota now ahead (3 against 2)', merged && merged.causes);

  /* Failures from the queue before the log held a cause: the fallback line
   * takes its causes from the stored last_error. */
  const fdb = database();
  const ins = (id, err) => fdb.sql.prepare(`INSERT INTO shopify_sync_outbox (id, merchant, kiwi_variant_id, target_quantity, status, attempts, next_attempt_ts, last_error, created_ts, updated_ts)
    VALUES (?, 'fallback', ?, 3, 'failed', 2, 0, ?, ?, ?)`).run(id, id, err, NOW, NOW);
  ins('f1', 'shopify-graphql-429'); ins('f2', 'Invalid API key or access token'); ins('f3', 'shopify-graphql-429');
  const fback = await activity(fdb.DB, 'fallback', { shop_domain: 'fallback.myshopify.com', connected_ts: NOW - 48 * H, last_sync_ts: 0 }, 30);
  const fl = fback.find((x) => x.kind === 'push' && x.state === 'failed');
  ok(fl && fl.n === 3 && JSON.stringify(fl.causes) === '["quota","auth"]', 'the fallback failed line: causes from last_error, most frequent first', fl);
  const sdb = database();
  sdb.sql.prepare(`INSERT INTO shopify_sync_outbox (id, merchant, kiwi_variant_id, target_quantity, status, attempts, next_attempt_ts, last_error, created_ts, updated_ts)
    VALUES ('s1', 'fallback2', 's1', 3, 'failed', 2, 0, 'shopify-graphql-404', ?, ?)`).run(NOW, NOW);
  const sfb = (await activity(sdb.DB, 'fallback2', { shop_domain: 'fallback2.myshopify.com', connected_ts: NOW - 48 * H, last_sync_ts: 0 }, 30)).find((x) => x.kind === 'push' && x.state === 'failed');
  ok(sfb && JSON.stringify(sfb.causes) === '["missing"]', 'a single fallback failure, a missing article: causes missing', sfb && sfb.causes);
}

console.log(bad ? `✗ shopify-push-log · ${bad} failed` : `✓ shopify-push-log · ${n} checks`);
process.exit(bad ? 1 : 0);
