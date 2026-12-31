/* « Introductions » : les campagnes vidéo ou image envoyées depuis le God mode
 * (functions/api/_news-campaigns.js, functions/api/whats-new.js,
 *  functions/api/admin/introductions.js, assets/whats-new.js,
 *  assets/admin/desk-introductions.js ; règles du patron de Kiwi, 22 déc. 2026).
 *  · rien ne s'ouvre chez un commerce sans un envoi depuis le God mode, jamais à tous d'office ;
 *  · un envoi se montre une fois, au patron ; vu dans un de ses commerces, il ne s'ouvre plus dans l'autre ;
 *  · renvoyer la remontre une fois ; retirer l'arrête ; le module coupé l'empêche ;
 *  · une petite croix dès la première seconde ;
 *  · le patron seul ; un opérateur qui regarde le commerce lit et n'écrit jamais ;
 *  · chaque fichier existe dans les trois langues, ordinateur et téléphone, léger ;
 *  · le service worker ne garde pas ces fichiers, l'app ne les embarque pas. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { CAMPAIGNS, KINDS, forOwner } from '../functions/api/_news-campaigns.js';
import { onRequestGet, onRequestPost } from '../functions/api/whats-new.js';
import * as admin from '../functions/api/admin/introductions.js';
import { makeSession, sessionCookie, operatorToken, operatorIdToken } from '../functions/auth/_lib.js';

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('  ✓ ' + name); };
const src = fs.readFileSync('assets/whats-new.js', 'utf8'), desk = fs.readFileSync('assets/admin/desk-introductions.js', 'utf8');
const ID = CAMPAIGNS[0].id, C = CAMPAIGNS[0];

/* ── la règle, pure ─────────────────────────────────────────────────────── */
await ok('nothing opens without a send; a send opens once; a new send once more', () => {
  const at = (sent, shown = 0, done = false) => ({ [ID]: { sent, shows: shown ? 1 : 0, shown, done } });
  assert.deepEqual(forOwner({}, [{}], []), [], 'never sent: nothing, not even in the bell');
  assert.deepEqual(forOwner(at(0, 5), [at(0, 5)], []), [], 'withdrawn: nothing');
  assert.equal(forOwner(at(10), [at(10)], [])[0].due, true);
  assert.equal(forOwner(at(10, 20), [at(10, 20)], [])[0].due, false, 'shown after the send: never again');
  assert.equal(forOwner(at(30, 20), [at(30, 20)], [])[0].due, true, 'sent again after it was seen: once more');
  const [c] = forOwner(at(10, 20, true), [at(10, 20, true)], []);
  assert.deepEqual([c.seen, c.done], [true, true]);
  assert.equal(c.needs, undefined, 'the browser is not told the module rule');
});
await ok('an owner of several shops sees one send once', () => {
  const here = { [ID]: { sent: 10, shows: 0, shown: 0, done: false } }, there = { [ID]: { sent: 10, shows: 1, shown: 15, done: false } };
  assert.equal(forOwner(here, [here, there], [])[0].due, false, 'seen in the other shop after the send');
  assert.equal(forOwner(here, [here, { [ID]: { sent: 0, shown: 5 } }], [])[0].due, true, 'seen there before this send');
});
await ok('a shop with the page switched off never gets the window', () => {
  const doc = { [ID]: { sent: 10 } }, [c] = forOwner(doc, [doc], [C.needs]);
  assert.deepEqual([c.due, c.off], [false, true]);
});

/* ── navigateur ─────────────────────────────────────────────────────────── */
function load({ lang = 'fr', sky = false, fetch = async () => ({ ok: false }) } = {}) {
  const store = new Map(), handlers = {};
  const window = { Kiwi: { handlers }, KiwiI18n: { getLang: () => lang }, KiwiEnv: { isReal: () => true }, KiwiMe: { merchant: 'shop' } };
  vm.runInNewContext(src, { window, document: { documentElement: { lang, hasAttribute: (k) => sky && k === 'data-sky' } }, fetch, setTimeout, clearTimeout, URLSearchParams, Date, Map, console,
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) } });
  return { api: window.KiwiWhatsNew, handlers };
}
await ok('the bell keeps what was sent, in three languages, and nothing else', async () => {
  const pub = { id: ID, v: C.v, kind: C.kind, go: C.go, fr: C.fr, en: C.en, ar: C.ar };
  for (const [lang, head] of [['fr', 'Nouveautés'], ['en', 'What’s new'], ['ar', 'الجديد']]) {
    for (const [campaigns, there] of [[[{ ...pub, due: false, seen: true, off: false }], true], [[], false], [[{ ...pub, due: false, off: true }], false]]) {
      const { api, handlers } = load({ lang, fetch: async () => ({ ok: true, json: async () => ({ ok: true, operator: false, campaigns }) }) });
      assert.equal(typeof handlers['whats-new-open'], 'function');
      assert.equal(api.bellHtml(), '', 'nothing before the server answered');
      await new Promise((r) => setTimeout(r, 5));
      const h = api.bellHtml();
      assert.equal(h.includes(head) && h.includes(`data-notif-arg="${ID}"`), there, lang);
      assert.ok(!/—|undefined|<em|<i>/.test(h));
    }
  }
});
await ok('a shop on the new dashboard is never shown a film of the old one, and gets those made for it', async () => {
  const pub = { id: ID, v: C.v, kind: C.kind, go: C.go, fr: C.fr, en: C.en, ar: C.ar, due: true, off: false };
  for (const [sky, film, there] of [[true, pub, false], [true, { ...pub, sky: true }, true], [false, pub, true]]) {
    const { api } = load({ sky, fetch: async () => ({ ok: true, json: async () => ({ ok: true, operator: false, campaigns: [film] }) }) });
    api.bellHtml(); await new Promise((r) => setTimeout(r, 5));
    assert.equal(api.bellHtml().includes(`data-notif-arg="${ID}"`), there, `${sky} ${film.sky}`);
  }
});
await ok('the window: a small cross, top right in every language; a light dim that fades; a file served as octet-stream still plays', () => {
  assert.ok(/class="nw-x" data-nw="close"/.test(src) && /\.nw-x\{position:absolute;z-index:2;top:10px;right:10px;/.test(src) && src.includes('/^text\\//.test(b.type)') && !/SKIP_MS|const NEWS = \[|goodsSold/.test(src)
    && /::backdrop\{background:rgba\(10,15,13,\.3\);[^}]*blur\(2px\);animation:nw-fade/.test(src) && /\.kw-news\.out::backdrop/.test(src) && /class="nw-tag"/.test(src), 'a light dim that fades in and out, the Kiwi label; never the old fog');
});
await ok('the bell keeps « Nouveautés » when the other notifications fail', () => {
  const feed = fs.readFileSync('assets/notifications-feed.js', 'utf8');
  const body = feed.slice(feed.indexOf('async function render('), feed.indexOf('markSeen(st);'));
  assert.ok(body.indexOf('bellHtml()') < body.indexOf("st.error === 'denied'") && (body.match(/\+ news;/g) || []).length === 3, 'denied, error and ok all end with the news');
});
await ok('every campaign has its six files, light enough', () => {
  const bad = [];
  for (const c of CAMPAIGNS) {
    if (!KINDS[c.kind] || !(c.fr.t && c.en.t && c.ar.t) || JSON.stringify(c).includes('—')) bad.push(c.id + ' words');
    for (const l of ['fr', 'en', 'ar']) for (const k of ['computer', 'phone']) {
      const b = fs.readFileSync(`assets/media/nouveautes/${c.id}-${c.v}-${l}-${k}.${KINDS[c.kind]}`);
      const good = c.kind === 'video'
        ? b.length > 100000 && b.length < 5 * 1024 * 1024 && b.includes('avc1') && b.indexOf('moov') < b.indexOf('mdat') && !b.includes('mp4a')
        : b.length > 2000 && b.length < 400 * 1024 && b.subarray(8, 12).toString() === 'WEBP';
      if (!good) bad.push(`${c.id} ${l} ${k} (${b.length} bytes): H.264, index first, no sound, under 5 MB; or WebP under 400 KB`);
    }
  }
  assert.deepEqual(bad, []);
});
await ok('neither the service worker nor the app keeps the files; God mode is wired and loads today’s pop-up', () => {
  const read = (f) => fs.readFileSync(f, 'utf8');
  assert.ok(/indexOf\('\/assets\/media\/nouveautes\/'\) === 0\) return;/.test(read('kiwi-sw.js')) && /rel\.startsWith\('assets\/media\/'\)/.test(read('tools/build-app-www.mjs')), 'no copy in the SW or the app');
  const loader = read('assets/pages/dashboard-loader.js').match(/assets\/whats-new\.js\?v=(\d+)/)[1];
  assert.equal(desk.match(/POPUP = '\/assets\/whats-new\.js\?v=(\d+)'/)[1], loader, 'run bump-stamp, then copy the stamp into desk-introductions.js');
  assert.ok(!/tout cocher|select-all|selectAll/i.test(desk) && /data-op-route="introductions"/.test(read('kiwi-admin.html')) && /introductions:1/.test(read('assets/admin-workspace.js')), 'nav and route, no « send to all »');
});

/* ── serveur ────────────────────────────────────────────────────────────── */
const db = new DatabaseSync(':memory:');
db.exec(fs.readFileSync('schema.sql', 'utf8'));
const DB = { prepare(sql) { let a = []; const s = db.prepare(sql); const st = { bind(...v) { a = v; return st; },
  async first() { return s.get(...a) ?? null; }, async all() { return { results: s.all(...a) }; }, async run() { return s.run(...a); } }; return st; },
  async batch(list) { const out = []; db.exec('BEGIN'); try { for (const s of list) out.push(await s.run()); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } return out; } };
const env = { DB, AUTH_SECRET: 'x'.repeat(40) };
const cfg = (m, acc, f = '{}') => db.prepare('INSERT INTO merchant_config (merchant, features, account_id, name, updated_ts) VALUES (?, ?, ?, ?, 1)').run(m, f, acc, m);
cfg('shop', 'acc-1'); cfg('shop-2', 'acc-1'); cfg('shop-3', 'acc-1', '{"expenses":false}'); cfg('rival', 'acc-2');
db.prepare("INSERT INTO accounts (id, email, business, salt, hash, created_ts, status, session_epoch) VALUES ('acc-1', 'o@shop.ma', 'shop', 's', 'h', 1, 'active', 0)").run();
db.prepare("INSERT INTO operators (id, label, salt, hash, created_ts) VALUES ('op-1', 'Badr', 's', 'h', 1)").run();
const owner = sessionCookie(await makeSession('acc-1', env.AUTH_SECRET));
const op = `kiwi_op=${await operatorToken(env.AUTH_SECRET)}; kiwi_op_id=${await operatorIdToken(env.AUTH_SECRET, 'op-1')}`;
const req = (url, cookie, body, method) => new Request('https://x' + url, { method: method || (body ? 'POST' : 'GET'), headers: { cookie, 'Content-Type': 'application/json' }, body: body == null ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
const get = async (m, cookie = owner) => { const r = await onRequestGet({ request: req('/api/whats-new?merchant=' + m, cookie), env }); return { status: r.status, body: await r.json() }; };
const tell = async (body, cookie = owner) => (await onRequestPost({ request: req('/api/whats-new', cookie, body), env })).status;
const send = async (body, cookie = op) => { const r = await admin.onRequestPost({ request: req('/api/admin/introductions', cookie, body), env }); return { status: r.status, body: await r.json() }; };
const due = async (m) => ((await get(m)).body.campaigns.find((c) => c.id === ID) || {}).due;

await ok('before any send the owner gets nothing, and seeing writes nothing', async () => {
  assert.deepEqual((await get('shop')).body.campaigns, []);
  assert.equal(await tell({ merchant: 'shop', id: ID, event: 'shown' }), 200);
  assert.equal(db.prepare("SELECT COUNT(*) c FROM store_docs WHERE feature = 'news-seen'").get().c, 0);
});
await ok('God mode sends to the ticked shops only, and it opens once', async () => {
  assert.equal((await send({ id: ID, merchants: ['shop'], action: 'send' })).status, 200);
  assert.equal(await due('shop'), true);
  assert.deepEqual((await get('shop-2')).body.campaigns, [], 'the owner’s other shop was not ticked');
  assert.deepEqual((await get('rival')).status, 403);
  assert.equal(db.prepare("SELECT COUNT(*) c FROM store_docs WHERE feature = 'news-seen' AND merchant != 'shop'").get().c, 0);
  assert.equal(await tell({ merchant: 'shop', id: ID, event: 'shown' }), 200);
  assert.equal(await due('shop'), false, 'once');
  assert.equal(await tell({ merchant: 'shop', id: ID, event: 'done' }), 200);
  const c = (await get('shop')).body.campaigns[0];
  assert.deepEqual([c.due, c.seen, c.done], [false, true, true]);
});
await ok('sent to two shops of one owner: seen in one, quiet in the other; sent again: once more', async () => {
  await send({ id: ID, merchants: ['shop-2'], action: 'send' });
  assert.equal(await due('shop-2'), true, 'sent after it was seen in shop');
  await tell({ merchant: 'shop-2', id: ID, event: 'shown' });
  assert.equal(await due('shop-2'), false);
  await new Promise((r) => setTimeout(r, 3));
  await send({ id: ID, merchants: ['shop', 'shop-2'], action: 'send' });
  assert.equal(await due('shop'), true); assert.equal(await due('shop-2'), true);
  await tell({ merchant: 'shop-2', id: ID, event: 'shown' });
  assert.equal(await due('shop'), false, 'one person: seen once for the pair');
  const doc = JSON.parse(db.prepare("SELECT data FROM store_docs WHERE merchant = 'shop' AND feature = 'news-seen'").get().data)[ID];
  assert.deepEqual([doc.shows, doc.done], [1, true], 'a send keeps what was seen');
});
await ok('withdraw stops it; a switched-off page stops it', async () => {
  await new Promise((r) => setTimeout(r, 3));
  await send({ id: ID, merchants: ['shop'], action: 'send' });
  await send({ id: ID, merchants: ['shop'], action: 'withdraw' });
  assert.deepEqual((await get('shop')).body.campaigns, []);
  await send({ id: ID, merchants: ['shop-3'], action: 'send' });
  const c = (await get('shop-3')).body.campaigns[0];
  assert.deepEqual([c.due, c.off], [false, true]);
});
await ok('God mode reads every shop and refuses the wrong things', async () => {
  const r = await admin.onRequestGet({ request: req('/api/admin/introductions', op), env }), b = await r.json();
  assert.equal(r.status, 200);
  assert.deepEqual(b.campaigns.map((c) => c.id), CAMPAIGNS.map((c) => c.id));
  const s3 = b.stores.find((s) => s.merchant === 'shop-3');
  assert.ok(s3.seen[ID].sent > 0 && s3.off.includes('expenses'));
  assert.ok(!JSON.stringify(b).match(/pin|password|salt|hash/i), 'nothing credential-shaped');
  assert.equal((await admin.onRequestGet({ request: req('/api/admin/introductions', owner), env })).status, 403, 'an owner is not God mode');
  assert.equal((await send({ id: ID, merchants: ['shop'], action: 'send' }, owner)).status, 403);
  for (const [body, code] of [[{ id: 'nope', merchants: ['shop'], action: 'send' }, 400], [{ id: ID, merchants: [], action: 'send' }, 400], [{ id: ID, action: 'send' }, 400],
    [{ id: ID, merchants: ['shop'], action: 'all' }, 400], [{ id: ID, merchants: ['ghost'], action: 'send' }, 404], ['{nope', 400]]) assert.equal((await send(body)).status, code, JSON.stringify(body));
  const cross = new Request('https://x/api/admin/introductions', { method: 'POST', headers: { cookie: op, Origin: 'https://evil.example' }, body: JSON.stringify({ id: ID, merchants: ['shop'], action: 'send' }) });
  assert.equal((await admin.onRequestPost({ request: cross, env })).status, 403);
});
await ok('the owner only, and God mode never answers for the owner', async () => {
  assert.match(fs.readFileSync('functions/auth/_session-tier.js', 'utf8'), /\['\/api\/whats-new', 'owner'\]/);
  await send({ id: ID, merchants: ['shop'], action: 'send' });
  const before = db.prepare("SELECT data FROM store_docs WHERE merchant = 'shop' AND feature = 'news-seen'").get().data;
  const g = await get('shop', op);
  assert.equal(g.body.operator, true);
  assert.equal(await tell({ merchant: 'shop', id: ID, event: 'shown' }, op), 200);
  assert.equal(db.prepare("SELECT data FROM store_docs WHERE merchant = 'shop' AND feature = 'news-seen'").get().data, before, 'an operator’s look does not use up the send');
  for (const bad of ['{nope', { merchant: 'shop', id: 'x"].a', event: 'shown' }, { merchant: 'shop', id: 'toString', event: 'shown' }, { merchant: 'shop', id: ID, event: 'reset' }]) assert.equal(await tell(bad), 400);
  assert.equal((await get('../x')).status, 400);
  assert.equal(await tell({ merchant: 'rival', id: ID, event: 'shown' }), 403);
});
await ok('an owner also signed in to God mode in the same browser is the owner on their own shop, God mode on the others', async () => {
  await send({ id: ID, merchants: ['shop', 'rival'], action: 'send' });
  const both = owner + '; ' + op, doc = (m) => db.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'news-seen'").get(m).data;
  const mine = await get('shop', both);
  assert.deepEqual([mine.body.operator, mine.body.campaigns[0].due], [false, true], 'the window opens on their own dashboard');
  assert.equal(await tell({ merchant: 'shop', id: ID, event: 'shown' }, both), 200);
  assert.equal((await get('shop', both)).body.campaigns[0].due, false, 'and it counts as seen');
  const before = doc('rival'), theirs = await get('rival', both);
  assert.equal(theirs.body.operator, true, 'a client’s shop opened from God mode stays a look');
  assert.equal(await tell({ merchant: 'rival', id: ID, event: 'shown' }, both), 200);
  assert.equal(doc('rival'), before, 'and does not use up the client’s send');
});
console.log(`whats-new: ${n} ok`);
