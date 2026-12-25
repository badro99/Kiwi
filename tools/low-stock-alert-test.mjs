#!/usr/bin/env node
/* « Fixez un seuil par article. En dessous, Kiwi vous alerte, et de nouveau si l'article tombe à zéro. »
 *
 * 25 déc. 2026. La promesse ne tenait qu'à la caisse. La cloche du tableau de bord ne parlait jamais du stock, le point
 * du matin et l'accueil comptaient une boutique avec un seuil de 5 pour tous, et un appareil neuf annonçait « aucune
 * alerte » tant que personne n'avait ouvert la page Stock. Les vrais fichiers tournent ici ; seul le stock est feint.
 *   node tools/low-stock-alert-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import briefingSource from './briefing-test-source.cjs';
import stockTestSource from './stock-test-source.cjs';

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('  ✓ ' + name); };
const plain = (v) => JSON.parse(JSON.stringify(v));

/* ── la cloche ─────────────────────────────────────────────────────────── */
function bell({ lang = 'fr', shop = 'shop', store = new Map(), server = [], seenAt = 0 } = {}) {
  const on = {}, dom = {}, timers = [], calls = { fetch: 0, chime: [], posted: [] };
  const live = { items: [], shop, now: 1_000_000, server, seenAt, badge: null };
  const button = { closest: () => null, querySelectorAll: () => [], querySelector: () => live.badge, appendChild: (b) => { live.badge = b; } };
  const window = { KiwiI18n: { getLang: () => lang }, KiwiEnv: { isReal: () => true }, KiwiLive: { merchant: () => live.shop }, KiwiStockBriefing: { items: () => live.items },
    addEventListener: (t, fn) => { (on[t] ||= []).push(fn); } };
  const document = { hidden: true, querySelector: () => null, querySelectorAll: (s) => (/notifications/i.test(s) ? [button] : []), body: {}, addEventListener: (t, fn) => { (dom[t] ||= []).push(fn); }, dispatchEvent: (e) => calls.chime.push(e.detail),
    createElement: () => ({ setAttribute() {}, textContent: '', remove() { live.badge = null; } }) };
  class Clock extends Date { static now() { return live.now; } }
  vm.runInNewContext(fs.readFileSync(process.env.BELL || 'assets/notifications-feed.js', 'utf8'), {
    window, document, setInterval: () => 0, setTimeout: (fn) => timers.push(fn), clearTimeout: (id) => { if (id) timers[id - 1] = null; }, MutationObserver: class { observe() {} }, Intl, Date: Clock,
    CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o.detail; } },
    fetch: async (_, o) => { if (o && o.method === 'POST') { calls.posted.push(JSON.parse(o.body)); live.seenAt = calls.posted.at(-1).seenAt; return { ok: true, json: async () => ({ ok: true, seenAt: live.seenAt }) }; } calls.fetch++; return { ok: true, status: 200, json: async () => ({ ok: true, items: live.server, seenAt: live.seenAt, now: live.now }) }; },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
  });
  const F = window.KiwiNotifFeed;
  const flush = () => timers.splice(0).forEach((fn) => fn && fn());
  return { F, live, calls, store, flush, read: async () => { const st = await F.read(true); return { ...st, n: F.unreadOf(st), line: st.items.find((i) => i.kind === 'stock-low') }; },
    changed: () => { on['kiwi-stock-changed'].forEach((fn) => fn()); flush(); return F._state(); } };
}
const item = (id, status, balance, more = {}) => ({ id, name: id, tracked: true, status, balance, threshold: 5, left: balance + ' pièces', ...more });

await ok('un article au seuil : une ligne, une pastille, et le chemin vers la page Stock', async () => {
  const b = bell(); b.live.items = [item('Foulard', 'low', 4), item('Lina', 'ok', 20), { id: 'x', name: 'Sans seuil', tracked: false, status: '', balance: 0 }];
  const r = await b.read();
  assert.equal(r.n, 1); assert.equal(r.line.n, 1); assert.equal(r.line.nav.action, 'nav-stock');
  const html = b.F.itemHtml(r.line, b.live.now, 0);
  assert.ok(html.includes('1 article en stock bas') && html.includes('Foulard (4 pièces).') && html.includes('data-notif-go="nav-stock"') && !html.includes('Sans seuil'), html);
});
await ok('lu reste lu, puis redevient non lu quand l’article tombe à zéro', async () => {
  const b = bell(); b.live.items = [item('Foulard', 'low', 4)];
  const first = await b.read(); b.live.seenAt = b.live.now; b.live.now += 60e3;
  assert.equal((await b.read()).n, 0, 'le patron l’a vu'); b.live.now += 60e3;
  b.live.items = [item('Foulard', 'low', 2)]; assert.equal((await b.read()).n, 0, 'encore bas : pas une nouvelle alerte à chaque vente'); b.live.now += 60e3;
  b.live.items = [item('Foulard', 'out', 0)]; const gone = await b.read();
  assert.equal(gone.n, 1, 'épuisé : on prévient de nouveau'); assert.ok(gone.line.at > first.line.at);
  assert.ok(b.F.itemHtml(gone.line, b.live.now, 0).includes('Foulard (épuisé)'));
  b.live.seenAt = b.live.now; b.live.now += 60e3;
  b.live.items = [item('Foulard', 'low', 1)]; assert.equal((await b.read()).n, 0, 'un retour remis en rayon ne sonne pas'); b.live.now += 60e3;
  b.live.items = [item('Foulard', 'ok', 30)]; assert.equal((await b.read()).line, undefined, 'réassorti : la ligne part'); b.live.now += 60e3;
  b.live.items = [item('Foulard', 'low', 5)]; assert.equal((await b.read()).n, 1, 'et le prochain passage sous le seuil prévient');
});
await ok('un deuxième article prévient, le premier ne se répète pas', async () => {
  const b = bell(); b.live.items = [item('A', 'low', 3)]; await b.read(); b.live.seenAt = b.live.now; b.live.now += 60e3;
  b.live.items = [item('A', 'low', 3), item('B', 'out', 0), item('C', 'low', 1), item('D', 'low', 4), item('E', 'low', 5)];
  const r = await b.read(); assert.equal(r.n, 1); assert.equal(r.line.n, 5);
  assert.ok(b.F.itemHtml(r.line, b.live.now, 0).includes('B (épuisé), C (1 pièces), A (3 pièces) et 2 autres.'), b.F.itemHtml(r.line, b.live.now, 0));
});
await ok('la pastille suit le stock sans redemander le serveur', async () => {
  const b = bell(); await b.F.tick(); assert.equal(b.calls.fetch, 1); assert.equal(b.live.badge, null);
  b.live.items = [item('Tomates', 'low', 4)]; const s = b.changed();                         // le stock arrive après la page, ou une vente passe
  assert.equal(b.calls.fetch, 1, 'aucune requête de plus'); assert.equal(s.count, 1); assert.equal(b.live.badge.textContent, '1');
  b.live.items = [item('Tomates', 'ok', 40)]; b.changed(); assert.equal(b.live.badge, null, 'réassorti : plus de pastille');
});
await ok('chaque commerce garde sa mémoire, et un stock pas encore arrivé ne l’efface pas', async () => {
  const store = new Map(), b = bell({ store }); b.live.items = [item('A', 'low', 3)]; await b.read(); const kept = store.get('kiwi:notif-stock:v1:shop'); assert.ok(kept);
  b.live.items = []; assert.equal((await b.read()).line, undefined); assert.equal(store.get('kiwi:notif-stock:v1:shop'), kept);
  b.live.shop = 'other'; b.live.items = [item('A', 'low', 3)]; const r = await b.read(); assert.equal(r.n, 1, 'l’autre commerce est prévenu de son côté'); assert.ok(store.has('kiwi:notif-stock:v1:other'));
});
await ok('la ligne ne fait pas sonner, et ne couvre pas une alarme du serveur', async () => {
  const b = bell(); await b.read(); b.live.now += 60e3; b.live.items = [item('A', 'out', 0)]; await b.read(); assert.deepEqual(b.calls.chime, []);
  b.live.server = [{ kind: 'till-offline', severity: 'action', n: 1, at: b.live.now - 5e3 }]; b.live.now += 60e3; await b.read(); b.flush();   // partie avant la ligne du stock, reçue après
  assert.deepEqual(plain(b.calls.chime), [{ kind: 'alert' }]);
});
await ok('les trois langues, sans mot français ailleurs', async () => {
  for (const [lang, one, many, gone] of [['fr', '1 article en stock bas', '2 articles en stock bas', 'épuisé'], ['en', '1 item low in stock', '2 items low in stock', 'sold out'], ['ar', 'مخزون منخفض: 1', 'مخزون منخفض: 2', 'نفد']]) {
    const b = bell({ lang }); b.live.items = [item('A', 'low', 3)]; assert.ok(b.F.itemHtml((await b.read()).line, b.live.now, 0).includes(one), lang);
    b.live.items = [item('A', 'low', 3), item('B', 'out', 0)]; const h = b.F.itemHtml((await b.read()).line, b.live.now, 0); assert.ok(h.includes(many) && h.includes(gone) && !/—|\{\w+\}|undefined/.test(h), lang + ' ' + h);
  }
});

/* ── le point du matin ─────────────────────────────────────────────────── */
const memory = {}, silent = { getItem: (k) => memory[k] || null, setItem: (k, v) => { memory[k] = String(v); } };
const page = { readyState: 'loading', documentElement: { lang: 'fr' }, head: { appendChild() {} }, querySelector: () => null, createElement: () => ({ setAttribute() {}, addEventListener() {} }), addEventListener() {} };
const win = { document: page, localStorage: silent, KiwiEnv: { isReal: () => true }, KiwiMe: { accountId: 'a' }, KiwiCloudDoc: { currentSlug: () => 'shop' }, KiwiDayReport: { businessDay: () => '2026-12-25', cutoff: () => 5 }, KiwiAgentTier: () => 'manager', addEventListener() {} };
win.window = win;
vm.runInNewContext(briefingSource(), { window: win, document: page, localStorage: silent, console, Date, setTimeout, clearTimeout });
const T = win.KiwiBriefing._test;
await ok('le matin, une boutique compte à partir du seuil compris, sans proposer un bon de commande au total', () => {
  const shop = (balance) => ({ id: 'f', name: 'Foulard', unit: 'pièce', retail: true, tracked: true, balance, threshold: 17, supplier: 'Atelier' });
  assert.match(T.lowStockRule({ items: [shop(17)] }).copy.fr, /^1 article est en stock bas : Foulard/);
  assert.match(T.lowStockRule({ items: [shop(17)] }).copy.en, /^1 item is low in stock: /); assert.match(T.lowStockRule({ items: [shop(17)] }).copy.ar, /مخزونها منخفض/);
  assert.equal(T.lowStockRule({ items: [shop(18)] }), null); assert.ok(!T.lowStockRule({ items: [shop(3)] }).action, 'un vêtement se commande par taille');
  const kitchen = { ...shop(17), retail: false }; assert.equal(T.lowStockRule({ items: [kitchen] }), null, 'une cuisine est basse sous le seuil, pas dessus');
  assert.ok(T.lowStockRule({ items: [{ ...kitchen, balance: 3 }] }).action, 'et propose son bon de commande');
});

/* ── la page Stock ─────────────────────────────────────────────────────── */
const stock = stockTestSource();
const piece = (from, to) => { const i = stock.indexOf(from); assert.ok(i > 0, from); return stock.slice(i, stock.indexOf(to, i) + to.length); };
await ok('le premier qui lit le stock le fait venir, une fois par commerce, jamais pour une boutique', () => {
  const run = (retail, real = true) => {
    const ctx = { slug: 'resto', bound: [], ensured: 0 }, waiting = [];
    const wanted = new Function('window', 'stShowReal', 'isRetailStock', 'currentVenueId', 'stCloudBind', 'stEnsureOverlay', 'setTimeout', piece("  let stWantedSlug = '';", '\n  };\n') + '\nreturn stWanted;')(
      { KiwiCloudDoc: { slugFor: () => ctx.slug } }, () => real, () => retail, () => 'v', () => ctx.bound.push(ctx.slug), () => { ctx.ensured++; }, (fn) => waiting.push(fn));
    return { ctx, wanted: () => { wanted(); waiting.splice(0).forEach((fn) => fn()); } };
  };
  const resto = run(false); resto.wanted(); resto.wanted(); resto.wanted();
  assert.deepEqual(resto.ctx.bound, ['resto']); assert.equal(resto.ctx.ensured, 3);
  resto.ctx.slug = 'resto-2'; resto.wanted(); resto.wanted(); assert.deepEqual(resto.ctx.bound, ['resto', 'resto-2'], 'un autre établissement a son stock');
  const shop = run(true); shop.wanted(); assert.deepEqual(shop.ctx.bound, []); assert.equal(shop.ctx.ensured, 1);
  const demo = run(false, false); demo.wanted(); assert.deepEqual(demo.ctx.bound, []);
  for (const who of ['function briefingStockItems() {\n    stWanted();', 'items: () => {\n      stWanted();', 'rows: () => {\n      stWanted();']) assert.ok(stock.includes(who), who);
});
await ok('sans recette ni vente, aucun écart et aucun « 0 j » inventés', () => {
  const variance = new Function('theoreticalUsageFor', piece('  const variance = (it) => {', '\n  };\n') + '\nreturn variance;');
  assert.equal(variance(() => 0)({ usageThisWeek: 4 }), null); assert.equal(variance(() => 4)({ usageThisWeek: 5 }), 25);
  assert.ok(stock.includes('const days = daysOfStock(it) ?? 999;'));
});

/* ── dit une seule fois ────────────────────────────────────────────────── */
await ok('une analyse en panne porte son propre nom, dans l’assistant comme sur la carte', () => {
  const name = new Function(briefingSource().match(/  function ruleName\(t, key\) \{[\s\S]*?\n  \}/)[0] + '\nreturn ruleName;')();
  const t = { ruleNames: ['Ventes', 'Stock', 'Marge', 'Planning', 'Annulations', 'Remises', 'Caisse', 'Commandes', 'Météo'] };
  assert.deepEqual(['salesDropRule', 'low-stock', 'lowStockRule', 'marginErosionRule', 'cash-gap', 'late-orders', 'inconnue'].map((k) => name(t, k)), ['Ventes', 'Stock', 'Stock', 'Marge', 'Caisse', 'Commandes', undefined]);
  assert.equal(plain(T.copy().ruleNames).length, 9);
});

console.log(`low-stock-alert: ${n} passed`);
