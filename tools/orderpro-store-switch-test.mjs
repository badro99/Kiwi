#!/usr/bin/env node
/* orderpro-store-switch-test · a boutique never publishes over a restaurant.
 *
 *   node tools/orderpro-store-switch-test.mjs
 *
 * 28 Dec 2026: on an account holding a café and a boutique, changing shop could
 * send the boutique's stock to the café's online menu. For a moment after the
 * change, the config and the catalogue in memory are still the previous shop's,
 * and the request named no shop, so the server filed it under the main one.
 * Runs the shipped assets/orderpro-publish.js and assets/trades.js, then posts
 * what they send to the real /api/menu on schema.sql. Synthetic data only. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const PUBLISH = read('assets/orderpro-publish.js'), TRADES = read('assets/trades.js');
const { onRequestPost: menuPost } = await import(new URL('../functions/api/menu.js', import.meta.url).href);
const { makeSession, sessionCookie } = await import(new URL('../functions/auth/_lib.js', import.meta.url).href);
let n = 0;
const ok = (yes, msg, got) => { assert.ok(yes, msg + (got === undefined ? '' : ' · got ' + JSON.stringify(got))); n += 1; console.log('  ✓ ' + msg); };

/* Venue ids never equal the slug, exactly as assets/venues.js makes them. */
const CAFE = { id: 'v-nord-cafe', slug: 'nord-cafe', name: 'Nord Café', type: 'restaurant', subtype: 'cafe' };
const SHOP = { id: 'vk3x9', slug: 'nord-shop', name: 'Nord Shop', type: 'boutique', subtype: 'boutique' };

function page({ venue, config, held, bizType = '', products = [{ id: 'p1', name: 'Robe', categoryId: 'c1', priceMAD: 300 }] }) {
  const sent = [], subs = [];
  const st = { venue, held };
  const window = {
    KiwiEnv: { isReal: () => true }, KiwiConfig: config,
    KiwiVenue: { isCustom: () => true, getCurrentVenueData: () => st.venue },
    KiwiBoutiqueCatalog: {
      currentVenue: () => st.held, listProducts: () => products, listVariants: () => [{ id: 'x1', productId: 'p1', colorId: 'noir', size: 'M', stock: 4 }],
      listCategories: () => [{ id: 'c1', name: 'Robes' }], colors: () => [], cloudRev: () => 3, subscribe: (fn) => subs.push(fn),
    },
  };
  const box = Object.assign(window, { window, console, Promise,
    localStorage: { getItem: (k) => (k === 'kiwiBizType' ? bizType : null) },
    document: { readyState: 'loading', addEventListener() {}, documentElement: { lang: 'fr' } },
    setTimeout: () => 0, clearTimeout() {},
    fetch: async (url, init) => { sent.push(JSON.parse(init.body)); return { ok: true, json: async () => ({ ok: true }) }; } });
  vm.createContext(box);
  vm.runInContext(PUBLISH, box);
  return { st, sent, api: window.KiwiOrderPro, window };
}

console.log('\nThe page');
{
  const p = page({ venue: SHOP, config: { type: 'boutique', typeSlug: 'nord-shop' }, held: 'nord-shop' });
  const r = await p.api.publishNow();
  ok(r.ok && p.sent.length === 1 && p.sent[0].merchant === 'nord-shop', 'a boutique publishes its own catalogue, and names itself', r);
  p.st.venue = CAFE;
  const after = await p.api.publishNow();
  ok(!after.ok && p.sent.length === 1, 'just switched to the café, the boutique config and catalogue still in memory: nothing is sent', after);
}
{
  const p = page({ venue: CAFE, config: { type: 'cafe', typeSlug: 'nord-cafe' }, held: 'nord-shop', bizType: 'boutique' });
  const r = await p.api.publishNow();
  ok(!r.ok && !p.sent.length, 'an old « boutique » key of the account does not turn a café into a boutique', r);
}
{
  const p = page({ venue: SHOP, config: { type: 'boutique', typeSlug: 'nord-shop' }, held: 'other-shop' });
  const r = await p.api.publishNow();
  ok(r.error === 'catalogue-of-another-store' && !p.sent.length, 'two boutiques: the other one’s stock is not published here', r);
  ok(p.api.diagnose().blocker === 'catalogue-of-another-store', 'and diagnose() says why');
  p.st.held = 'nord-shop';
  ok((await p.api.publishNow()).ok && p.sent[0].merchant === 'nord-shop', 'once its own catalogue is loaded, it publishes');
}
/* Every trade Kiwi offers, from the one list: a new one must be named in the
 * publisher too, or its shops would silently stop publishing. « sport » is a
 * gym in the list and has always been let through as a sports shop. */
const T = { window: {}, document: { documentElement: {} }, localStorage: { getItem: () => null } };
vm.runInNewContext(TRADES, T);
for (const { id, base } of T.window.KiwiTrades.LIST) {
  if (id === 'sport') continue;
  const sells = base === 'boutique';
  const p = page({ venue: sells ? CAFE : SHOP, config: { type: id, typeSlug: sells ? 'nord-cafe' : 'nord-shop' }, held: sells ? 'nord-cafe' : 'nord-shop' });
  const r = await p.api.publishNow();
  ok(r.ok === sells && p.sent.length === (sells ? 1 : 0), `server says « ${id} »: ${sells ? 'it publishes' : 'it does not'}, whatever the local record says`, r);
}
{
  const p = page({ venue: SHOP, config: { type: '' }, held: 'nord-shop' });
  ok((await p.api.publishNow()).ok, 'no type on the server yet: the shop’s own record decides');
}

console.log('\nThe server');
const db = new DatabaseSync(':memory:');
db.exec(read('schema.sql'));
const stmt = (q, p = []) => ({
  bind: (...b) => stmt(q, b),
  first: async () => db.prepare(q).get(...p) ?? null,
  all: async () => ({ results: db.prepare(q).all(...p) }),
  run: async () => ({ success: true, meta: { changes: Number(db.prepare(q).run(...p).changes) } }),
});
const env = { AUTH_SECRET: 'store-switch-secret-0123456789abcdef', DB: { prepare: (q) => stmt(q), batch: async (l) => { const o = []; for (const s of l) o.push(await s.run()); return o; } } };
const now = Date.now();
for (const [acc, business] of [['acc-nord', 'Nord Café'], ['acc-sud', 'Sud Mode']]) db.prepare('INSERT INTO accounts (id,email,business,salt,hash,created_ts,status) VALUES (?,?,?,?,?,?,?)').run(acc, acc + '@example.test', business, 's', 'h', now, 'active');
for (const [acc, slug, name, type] of [['acc-nord', 'nord-cafe', 'Nord Café', 'cafe'], ['acc-nord', 'nord-shop', 'Nord Shop', 'boutique'], ['acc-sud', 'sud-mode', 'Sud Mode', 'boutique']]) {
  db.prepare("INSERT INTO merchant_config (merchant,features,plan,type,account_id,name,status,subscription_kind,updated_ts) VALUES (?,'{}','pro',?,?,?,'active','paid',?)").run(slug, type, acc, name, now);
}
const carte = JSON.stringify({ cats: [{ id: 'c1', name: 'Plats' }], items: [{ id: 'i1', cat: 'c1', name: 'Tajine', price: 60 }] });
db.prepare("INSERT INTO menus (merchant,name,type,data,updated_ts) VALUES ('nord-cafe','Nord Café','cafe',?,?)").run(carte, now);
const menuOf = (slug) => db.prepare('SELECT type, data FROM menus WHERE merchant = ?').get(slug);
const post = async (acc, body) => {
  const headers = { 'Content-Type': 'application/json', Origin: 'https://kiwi-os.com' };
  if (acc) headers.Cookie = String(sessionCookie(await makeSession(acc, env.AUTH_SECRET))).split(';')[0];
  return menuPost({ request: new Request('https://kiwi-os.com/api/menu', { method: 'POST', headers, body: JSON.stringify(body) }), env, waitUntil() {} });
};
const p = page({ venue: SHOP, config: { type: 'boutique', typeSlug: 'nord-shop' }, held: 'nord-shop' });
await p.api.publishNow();
const body = p.sent[0];
{
  const r = await post('acc-nord', body);
  ok(r.status === 200 && menuOf('nord-shop').type === 'boutique', 'the second shop of the account is accepted under its own name', r.status);
  ok(menuOf('nord-cafe').data === carte, 'and the café’s menu is untouched, to the letter');
}
{
  const r = await post('acc-sud', body), before = menuOf('nord-shop').data;
  ok(r.status === 404 && menuOf('nord-shop').data === before && !menuOf('sud-mode'), 'another account naming this shop is refused, and nothing is written anywhere', r.status);
  ok((await post('acc-sud', { ...body, merchant: 'nord-cafe' })).status === 404 && menuOf('nord-cafe').data === carte, 'nor can it reach the café');
  ok((await post('', body)).status === 401, 'without a session: refused');
}
console.log(`orderpro-store-switch · ${n} ok`);
