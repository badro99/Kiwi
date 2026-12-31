#!/usr/bin/env node
/* Kiwi · un gros catalogue part compressé (assets/big-body.mjs, functions/api/_big-body.js).
 *
 * Un supermarché de 5 000 articles renvoyait 4,9 Mo à chaque vente, avec 15 s pour
 * passer : sur une ligne lente, le stock ne quittait jamais la caisse (31 déc. 2026).
 *   1 · le vrai envoi du navigateur arrive entier dans la vraie route, à une fraction du poids ;
 *   2 · sans CompressionStream, ou face à un serveur qui refuse l'enveloppe, le document part tel quel ;
 *   3 · le serveur borne ce qui sort de la compression et refuse un corps abîmé ;
 *   4 · la caisse n'emploie ce chemin que pour un gros document : une petite boutique n'y passe jamais. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { onRequestPost, onRequestGet } from '../functions/api/catalog.js';
import { readJson } from '../functions/api/_big-body.js';
import { makeSession, SESS_COOKIE } from '../functions/auth/_lib.js';

const src = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const fresh = async () => import('data:text/javascript;base64,' + Buffer.from(src('assets/big-body.mjs') + '\n// ' + Math.random()).toString('base64'));
let pass = 0; const t = async (name, fn) => { await fn(); pass++; console.log('  ✓ ' + name); };

const sqlite = new DatabaseSync(':memory:'); sqlite.exec(src('schema.sql'));
sqlite.prepare("INSERT INTO accounts(id,email,business,salt,hash,created_ts,status) VALUES('big-owner','owner@example.test','Big','s','h',?,'active')").run(Date.now());
sqlite.prepare("INSERT INTO merchant_config(merchant,account_id,features,name,type,status,till_epoch,updated_ts) VALUES('big-shop','big-owner','{}','Big','epicerie','active',0,?)").run(Date.now());
const DB = {
  prepare(q) { let a = []; const s = { bind(...v) { a = v; return s; }, first: () => sqlite.prepare(q).get(...a) || null, all: () => ({ results: sqlite.prepare(q).all(...a) }),
    run() { const r = sqlite.prepare(q).run(...a); return { success: true, meta: { changes: Number(r.changes) } }; } }; return s; },
  batch(l) { sqlite.exec('BEGIN'); try { const r = l.map((x) => x.run()); sqlite.exec('COMMIT'); return r; } catch (e) { sqlite.exec('ROLLBACK'); throw e; } },
};
const env = { DB, AUTH_SECRET: 'fake-big-body-secret' }, cookie = `${SESS_COOKIE}=${await makeSession('big-owner', env.AUTH_SECRET)}`;
const at = 1798672160382, N = 5200;
const doc = { v: 1, categories: [{ id: 'c', name: 'Épicerie · بقالة', order: 0, metaAt: at }],
  products: Array.from({ length: N }, (_, i) => ({ id: 'p' + i, name: 'Thé « Sultan » شاي n° ' + i, categoryId: 'c', priceMAD: 23, cost: 19.75, kind: 'tu', format: 'piece', createdAt: at, metaAt: at })),
  variants: Array.from({ length: N }, (_, i) => ({ id: 'v' + i, productId: 'p' + i, colorId: 'unique', colorLabel: 'Sans couleur', size: 'TU', stock: i % 9, base: i % 9, baseAt: at, metaAt: at, barcodes: [{ code: String(6111000000000 + i), type: 'imported', sym: 'ean13', primary: true, at }] })),
  seq: 1, removed: {}, moves: [] };
const text = (baseRev) => JSON.stringify({ merchant: 'big-shop', baseRev, data: doc });
const wire = [];
const real = async (url, o) => {
  const request = new Request('https://kiwi.test' + url, { method: o.method, headers: { ...o.headers, Cookie: cookie }, body: o.body });
  wire.push({ url, bytes: o.body.size ?? Buffer.byteLength(o.body) });
  return onRequestPost({ request, env, waitUntil() {} });
};

console.log('\n1 · du navigateur à la base');
await t('5,200 products arrive whole through the real route, at under a tenth of the weight', async () => {
  const { postBig } = await fresh(), body = text(0), res = await postBig(real, '/api/catalog', body), j = await res.json();
  assert.equal(res.status, 200, JSON.stringify(j)); assert.equal(j.products, N); assert.equal(j.variants, N);
  assert.equal(wire.length, 1); assert.equal(wire[0].url, '/api/catalog?body=gzip');
  assert.ok(wire[0].bytes < Buffer.byteLength(body) / 10, wire[0].bytes + ' octets');
  const back = await (await onRequestGet({ request: new Request('https://kiwi.test/api/catalog?merchant=big-shop', { headers: { Cookie: cookie } }), env })).json();
  assert.equal(back.data.products[N - 1].name, 'Thé « Sultan » شاي n° ' + (N - 1)); assert.equal(back.data.variants[8].stock, 8);
});
await t('a stale revision still answers 409 with the server copy, never retried as plain', async () => {
  wire.length = 0; const { postBig } = await fresh(), res = await postBig(real, '/api/catalog', text(0));
  assert.equal(res.status, 409); assert.equal((await res.json()).rev, 1); assert.equal(wire.length, 1);
});

console.log('\n2 · quand la compression ne passe pas');
await t('no CompressionStream: the document leaves as it is, with time to arrive', async () => {
  const kept = globalThis.CompressionStream; globalThis.CompressionStream = undefined; const seen = [];
  try { const { postBig } = await fresh(); await postBig(async (url, o, ms) => { seen.push([url, typeof o.body, ms]); return { status: 200 }; }, '/api/catalog', text(1)); }
  finally { globalThis.CompressionStream = kept; }
  assert.deepEqual(seen, [['/api/catalog', 'string', 90000]]);
});
await t('a server that does not know the envelope (400): sent again plain, and plain from then on', async () => {
  const seen = [], { postBig } = await fresh(), old = async (url, o) => { seen.push(url); return { status: typeof o.body === 'string' ? 200 : 400 }; };
  assert.equal((await postBig(old, '/api/catalog', text(1))).status, 200); await postBig(old, '/api/catalog', text(1));
  assert.deepEqual(seen, ['/api/catalog?body=gzip', '/api/catalog', '/api/catalog']);
});
await t('a cut line stays an error: nothing is counted as saved', async () => {
  const { postBig } = await fresh(); await assert.rejects(postBig(async () => { throw new Error('request-timeout'); }, '/api/catalog', text(1)), /request-timeout/);
});

console.log('\n3 · le serveur');
const zipped = async (s) => new Response(new Blob([s]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
const ask = (body, q = '?body=gzip') => new Request('https://kiwi.test/api/catalog' + q, { method: 'POST', body });
await t('a small file that opens into a huge one is refused, not opened', async () => {
  const bomb = await zipped('"' + 'a'.repeat(3e6) + '"'); assert.ok(bomb.byteLength < 20000);
  await assert.rejects(readJson(ask(bomb), 1e6), /body-too-large/);
});
await t('a damaged body is refused with 400 and the stored catalogue does not move', async () => {
  const cut = (await zipped(text(1))).slice(0, 5000), before = sqlite.prepare("SELECT rev FROM catalogs WHERE merchant='big-shop'").get().rev;
  const res = await onRequestPost({ request: new Request('https://kiwi.test/api/catalog?body=gzip', { method: 'POST', headers: { Cookie: cookie }, body: cut }), env, waitUntil() {} });
  assert.equal(res.status, 400); assert.equal(sqlite.prepare("SELECT rev FROM catalogs WHERE merchant='big-shop'").get().rev, before);
});
await t('an ordinary request is read as before', async () => { assert.deepEqual(await readJson(ask('{"a":1}', '')), { a: 1 }); });

console.log('\n4 · la caisse');
/* pushNow, tel que livré, avec ses deux imports comptés. */
async function push(size, opts) {
  const s = src('assets/boutique-catalog-till.js'), a = s.indexOf('  function pushNow(opts) {'), z = s.indexOf('\n  }\n', a) + 4, calls = [];
  const code = s.slice(a, z).replace(/import\('([^']+)'\)/g, 'load("$1")');
  const cloud = { rev: 3, read: { shop: 1 }, tries: 0 }, core = { VENUE: 'shop', db: { products: [], pad: 'x'.repeat(size) } };
  const deadlineFetch = async (url, o, ms) => { calls.push({ url, keepalive: o.keepalive, ms }); return { status: 200, json: async () => ({ ok: true, rev: 4 }) }; };
  const mods = { './request-deadline.mjs': { deadlineFetch }, './big-body.mjs': { postBig: async (send, url, body) => { calls.push('big'); return send(url + '?body=gzip', { body }, 1); } } };
  const load = async (m) => { m = m.split('?')[0]; calls.push(m); return mods[m]; };
  vm.runInNewContext(code + '\npushNow(opts);', { cloud, core, opts, load, cloudOn: () => true, dirtyToken: () => 'd', clearCatalogDirty: () => { cloud.clean = true; }, writeRev() {}, schedulePush() {}, pull() {}, mergeDocs() {}, tooLarge() {}, tooLargeSaid: {} });
  await new Promise((r) => setTimeout(r, 20)); return { calls, cloud };
}
await t('a small shop never loads the new file and sends exactly what it sent', async () => {
  const { calls, cloud } = await push(1000); assert.deepEqual(JSON.parse(JSON.stringify(calls)), ['./request-deadline.mjs', { url: '/api/catalog', keepalive: false }]); assert.equal(cloud.rev, 4); assert.ok(cloud.clean && !cloud.busy);
});
await t('a big shop goes through it, and the revision and the « à remonter » flag follow', async () => {
  const { calls, cloud } = await push(300000); assert.ok(calls.includes('big')); assert.equal(calls.at(-1).url, '/api/catalog?body=gzip'); assert.equal(cloud.rev, 4); assert.ok(cloud.clean && !cloud.busy);
});
await t('a closing page keeps its direct send', async () => { const { calls } = await push(300000, { keepalive: true }); assert.ok(!calls.includes('./big-body.mjs')); assert.equal(calls.at(-1).keepalive, true); });
console.log(`\n✓ big-body : ${pass} vérifications`);
