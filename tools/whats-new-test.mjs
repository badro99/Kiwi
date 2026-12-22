/* « Nouveautés » : la vidéo de quinze secondes montrée au patron
 * (assets/whats-new.js, functions/api/whats-new.js ; règles du 22 déc. 2026).
 *  · passée, elle revient une fois un autre jour, puis reste dans la cloche ;
 *  · un patron de plusieurs commerces n'y répond qu'une fois ;
 *  · le patron seul ; le mode opérateur lit et n'écrit jamais ;
 *  · chaque film existe dans les trois langues, ordinateur et téléphone, léger ;
 *  · le service worker ne garde pas ces films, l'app ne les embarque pas. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { NEWS, mergeSeen, onRequestGet, onRequestPost } from '../functions/api/whats-new.js';
import { makeSession, sessionCookie } from '../functions/auth/_lib.js';

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('  ✓ ' + name); };
const src = fs.readFileSync('assets/whats-new.js', 'utf8'), ID = 'depenses-rapports';

/* ── navigateur ─────────────────────────────────────────────────────────── */
function load({ lang = 'fr', fetch = async () => ({ ok: false }) } = {}) {
  const store = new Map(), handlers = {};
  const window = { Kiwi: { handlers }, KiwiI18n: { getLang: () => lang }, KiwiEnv: { isReal: () => true }, KiwiMe: { merchant: 'shop' } };
  vm.runInNewContext(src, { window, document: { documentElement: { lang } }, fetch, setTimeout, clearTimeout, URLSearchParams, Date, Map, console,
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) } });
  return { api: window.KiwiWhatsNew, handlers };
}
await ok('skipped once it comes back once, on another day; watched it never does', () => {
  const { due } = load().api, day = 86400000, now = new Date(2026, 11, 22, 9).getTime();
  assert.equal(due(undefined, now), true);
  assert.equal(due({ shows: 1, last: now - 3600e3, done: false }, now), false, 'the same day stays quiet');
  assert.equal(due({ shows: 1, last: now - day, done: false }, now), true);
  assert.equal(due({ shows: 1, last: new Date(2026, 11, 21, 23, 50).getTime(), done: false }, now), true, 'last night is another day');
  assert.equal(due({ shows: 2, last: now - 9 * day, done: false }, now), false);
  assert.equal(due({ shows: 1, last: now - day, done: true }, now), false);
  assert.equal(due({ shows: 0, last: now - day, done: true }, now), false, 'watched from the bell first');
});
await ok('the bell keeps it, in three languages, once it was offered', async () => {
  for (const [lang, head] of [['fr', 'Nouveautés'], ['en', 'What’s new'], ['ar', 'الجديد']]) {
    for (const [seen, off, there] of [[{ [ID]: { shows: 2, last: 1, done: false } }, [], true], [{}, [], false], [{ [ID]: { shows: 1, last: 1, done: true } }, [ID], false]]) {
      const { api, handlers } = load({ lang, fetch: async () => ({ ok: true, json: async () => ({ ok: true, operator: false, seen, off }) }) });
      assert.equal(typeof handlers['whats-new-open'], 'function');
      assert.equal(api.bellHtml(), '', 'nothing before the server answered');
      await new Promise((r) => setTimeout(r, 5));
      const h = api.bellHtml();
      assert.equal(h.includes(head) && h.includes(`data-notif-arg="${ID}"`), there, lang);
      assert.ok(!/—|undefined|<em|<i>/.test(h));
    }
  }
});
await ok('every film exists, light enough, in H.264 with its index first', () => {
  const list = [...src.matchAll(/id: '([a-z0-9-]+)', v: (\d+)/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(list.map((x) => x[0]).sort(), Object.keys(NEWS).sort(), 'client and server know the same news');
  for (const [id, v] of list) for (const l of ['fr', 'en', 'ar']) for (const k of ['computer', 'phone']) {
    const b = fs.readFileSync(`assets/media/nouveautes/${id}-${v}-${l}-${k}.mp4`);
    assert.ok(b.length > 100000 && b.length < 5 * 1024 * 1024, `${l} ${k}: ${b.length}`);
    assert.ok(b.includes('avc1') && b.indexOf('moov') < b.indexOf('mdat'), l + ' ' + k);
    assert.ok(!b.includes('mp4a'), 'no sound in the morning');
  }
});
await ok('neither the service worker nor the app keeps the films', () => {
  assert.match(fs.readFileSync('kiwi-sw.js', 'utf8'), /indexOf\('\/assets\/media\/nouveautes\/'\) === 0\) return;/);
  assert.match(fs.readFileSync('tools/build-app-www.mjs', 'utf8'), /rel\.startsWith\('assets\/media\/'\)/);
});

/* ── serveur ────────────────────────────────────────────────────────────── */
const db = new DatabaseSync(':memory:');
db.exec(fs.readFileSync('schema.sql', 'utf8'));
const DB = { prepare(sql) { let a = []; const s = db.prepare(sql); const st = { bind(...v) { a = v; return st; },
  async first() { return s.get(...a) ?? null; }, async all() { return { results: s.all(...a) }; }, async run() { return s.run(...a); } }; return st; } };
await ok('several shops of one owner make one answer', () => {
  assert.deepEqual(mergeSeen([{ [ID]: { shows: 1, last: 5, done: false } }, { [ID]: { shows: 1, last: 9, done: true } }, { other: { shows: 4 } }, {}]), { [ID]: { shows: 2, last: 9, done: true } });
  assert.deepEqual(mergeSeen([{ [ID]: 'x' }, { [ID]: { shows: -3, last: 'soon', done: 'yes' } }]), { [ID]: { shows: 0, last: 0, done: false } });
});
await ok('the owner’s answer is counted, kept, and read in the other shop', async () => {
  const env = { DB, AUTH_SECRET: 'x'.repeat(40) };
  const cfg = (m, acc, f = '{}') => db.prepare('INSERT INTO merchant_config (merchant, features, account_id, name, updated_ts) VALUES (?, ?, ?, ?, 1)').run(m, f, acc, m);
  cfg('shop', 'acc-1'); cfg('shop-2', 'acc-1', '{"expenses":false}'); cfg('rival', 'acc-2');
  db.prepare("INSERT INTO accounts (id, email, business, salt, hash, created_ts, status, session_epoch) VALUES ('acc-1', 'o@shop.ma', 'shop', 's', 'h', 1, 'active', 0)").run();
  const cookie = sessionCookie(await makeSession('acc-1', env.AUTH_SECRET));
  const get = async (m) => { const r = await onRequestGet({ request: new Request('https://x/api/whats-new?merchant=' + m, { headers: { cookie } }), env }); return { status: r.status, body: await r.json() }; };
  const post = async (body) => (await onRequestPost({ request: new Request('https://x/api/whats-new', { method: 'POST', headers: { cookie }, body: typeof body === 'string' ? body : JSON.stringify(body) }), env })).status;
  assert.deepEqual((await get('shop')).body.seen, {});
  assert.equal(await post({ merchant: 'shop', id: ID, event: 'shown' }), 200);
  assert.equal(await post({ merchant: 'shop-2', id: ID, event: 'shown' }), 200);
  let s = (await get('shop')).body.seen[ID];
  assert.deepEqual([s.shows, s.done], [2, false]); assert.ok(s.last > Date.now() - 60e3);
  assert.equal(await post({ merchant: 'shop', id: ID, event: 'done' }), 200);
  assert.equal(await post({ merchant: 'shop', id: ID, event: 'shown' }), 200);
  s = (await get('shop-2')).body;
  assert.deepEqual([s.seen[ID].shows, s.seen[ID].done, s.off], [3, true, [ID]], 'done is never undone, Dépenses is off there');
  assert.equal((await get('rival')).status, 403);
  assert.equal(await post({ merchant: 'rival', id: ID, event: 'shown' }), 403);
  assert.equal((await get('../x')).status, 400);
  for (const bad of ['{nope', { merchant: 'shop', id: 'x"].a', event: 'shown' }, { merchant: 'shop', id: 'toString', event: 'shown' }, { merchant: 'shop', id: ID, event: 'reset' }]) assert.equal(await post(bad), 400);
  assert.equal(db.prepare("SELECT COUNT(*) c FROM store_docs WHERE feature = 'news-seen' AND merchant = 'rival'").get().c, 0);
});
await ok('the owner only, and God mode never answers for the owner', () => {
  assert.match(fs.readFileSync('functions/auth/_session-tier.js', 'utf8'), /\['\/api\/whats-new', 'owner'\]/);
  assert.match(fs.readFileSync('functions/api/whats-new.js', 'utf8'), /if \(g\.operator\) return json\(\{ ok: true, operator: true \}\)/);
  assert.match(src, /if \(!st \|\| st\.operator\) return;/);
});
console.log(`whats-new: ${n} ok`);
