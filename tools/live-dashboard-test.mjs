#!/usr/bin/env node
/* Une vente se voit partout en une seconde (24 déc. 2026).
 *
 * Mesuré ce jour-là, après deux minutes de calme : une vente mettait 15 à 55 s
 * à atteindre le tableau de bord, le stock jusqu'à 39 s dans l'inventaire et
 * 36 s sur une seconde caisse. Le tableau de bord n'avait jamais ouvert la ligne
 * directe, et aucune écriture de stock n'était annoncée. Pire dans un magasin
 * neuf, fermé depuis une semaine, ou un compte de test : le rythme calme fermait
 * la ligne et refusait les relectures pendant dix minutes.
 *
 * Tenu ici :
 *   · la ligne : ouverte aussi en rythme calme, jamais en démonstration ; une
 *     annonce lève le calme, sinon la relecture qu'elle demande est refusée ;
 *     un second on() ou un magasin changé pendant la demande ne la perd plus ;
 *   · le stock (live-stock.js) : seulement ce qui est nommé, une relecture à la
 *     fois, rien page cachée, et le tour régulier qui s'espace puis revient ;
 *   · le tableau de bord (dashboard-live.js) : après le code, pas en démo, un
 *     magasin à la fois ;
 *   · le serveur : une écriture de stock acceptée s'annonce, une refusée non, et
 *     aucun fichier n'écrit le catalogue ou le registre sans l'annoncer ;
 *   · les commandes : le bon de la caisse, le « prêt » de la cuisine, le QR de
 *     table, le site, Glovo et Shopify s'annoncent (au calme, la caisse et la
 *     cuisine ne relisaient leur file que toutes les deux minutes) ;
 *   · le prix : une annonce ne fait relire que ce qu'elle change. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let n = 0;
const same = (a, b, label) => { assert.deepEqual(a, b, label); n++; console.log('  ✓ ' + label); };

/* Un appareil : horloge à la main, vraie garde des lectures (kiwi-env.js), vraie ligne. */
function device({ real = true, ticket = async () => new Response(JSON.stringify({ ticket: 't' })) } = {}) {
  let now = 1e6, seq = 0;
  const timers = new Map(), on = {}, hits = [], sockets = [], scripts = [], wakes = [];
  const document = { hidden: false, visibilityState: 'visible', head: { appendChild: (s) => scripts.push(s.src) }, createElement: () => ({}),
    addEventListener: (t, f) => (on[t] ||= []).push(f), dispatchEvent: (e) => { if (e.type === 'kiwi:request-wake') wakes.push(e.detail); (on[e.type] || []).forEach((f) => f(e)); } };
  const window = { KiwiEnv: { isReal: () => real }, addEventListener() {}, dispatchEvent() {},
    fetch: async (u) => { hits.push(String(u)); return /live\/ticket/.test(u) ? ticket(String(u)) : new Response('{}'); } };
  class CustomEvent { constructor(type, o) { this.type = type; this.detail = o && o.detail; } }
  class WebSocket { constructor(url) { this.url = url; this.open = true; sockets.push(this); } send() {} close() { this.open = false; } }
  const add = (every) => (fn, ms) => { timers.set(++seq, { fn, at: now + (ms || 0), every: every ? ms : 0 }); return seq; };
  const drop = (id) => timers.delete(id);
  const box = vm.createContext({ window, document, WebSocket, CustomEvent, Response, URL, URLSearchParams, Promise, Map, Error, console, encodeURIComponent,
    location: { origin: 'https://kiwi.test', href: 'https://kiwi.test/dashboard.html', pathname: '/dashboard.html', protocol: 'https:', host: 'kiwi.test', search: '' },
    localStorage: { getItem: () => null }, Date: { now: () => now }, setTimeout: add(false), setInterval: add(true), clearTimeout: drop, clearInterval: drop });
  box.fetch = (...a) => window.fetch(...a);
  const run = (src) => vm.runInContext(src, box);
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(setImmediate); };
  return { window, document, hits, sockets, scripts, wakes, run, settle,
    say: (name) => sockets.at(-1).onmessage({ data: JSON.stringify({ feature: name }) }),
    async pass(ms) { const end = now + ms; for (;;) { const t = [...timers].sort((a, b) => a[1].at - b[1].at)[0]; if (!t || t[1].at > end) break;
      now = t[1].at; if (t[1].every) t[1].at += t[1].every; else timers.delete(t[0]); t[1].fn(); await settle(); } now = end; await settle(); } };
}
const GUARD = '/* Shared read admission.' + read('assets/kiwi-env.js').split('/* Shared read admission.')[1].split('/* Groupe des milliers')[0];
const LINE = read('assets/live-socket.js');
const REST = 31 * 60000;

console.log('La ligne directe');
{
  const d = device(); d.run(GUARD); d.run(LINE);
  await d.pass(REST);   // un écran qu'on vient d'allumer reste en direct une demi-heure
  d.window.KiwiPoll.hint('quiet');
  d.window.KiwiLiveSocket.on('shop', 'dashboard', () => {}); await d.settle();
  same(d.sockets.length, 1, 'un magasin au rythme calme ouvre la ligne');
  d.sockets[0].onopen(); await d.pass(500);
  await d.window.fetch('/api/feed?merchant=shop'); await d.window.fetch('/api/feed?merchant=shop');
  same(d.hits.filter((u) => /feed/.test(u)).length, 2, 'la ligne qui s\'ouvre laisse une minute pour relire ce qu\'elle a pu manquer');
  await d.pass(61000); d.hits.length = 0;
  await assert.rejects(d.window.fetch('/api/feed?merchant=shop'), 'le calme tient tant que rien ne bouge');
  d.say('sales'); await d.pass(500);
  same(d.window.KiwiPoll.mode(), 'live', 'une annonce lève le calme');
  same([...d.wakes.at(-1).features], ['sales'], 'et le réveil dit ce qui a bougé');
  await d.window.fetch('/api/feed?merchant=shop');
  same(d.hits.filter((u) => /feed/.test(u)).length, 1, 'la relecture qu\'elle demande part vraiment (refusée dix minutes avant)');
  same(d.window.KiwiPoll.mode(), 'live', 'et la boutique qui vient de bouger reste en direct');
  d.sockets[0].onmessage({ data: 'pong' }); await d.pass(REST); d.window.KiwiPoll.hint('quiet'); await d.settle();
  same(d.sockets[0].open, true, 'le calme qui revient ne ferme pas la ligne');
  d.sockets[0].onmessage({ data: 'pong' }); await d.pass(500);
  same(d.window.KiwiPoll.mode(), 'quiet', 'un battement de la ligne n\'est pas une annonce');
}
{
  const d = device({ real: false }); d.run(GUARD); d.run(LINE);
  d.window.KiwiLiveSocket.on('shop', 'dashboard', () => {}); await d.pass(5000);
  same([d.sockets.length, d.hits.length], [0, 0], 'en démonstration, ni ligne ni requête');
}
{
  let answer; const d = device({ ticket: () => new Promise((ok) => { answer = () => ok(new Response('{"ticket":"t"}')); }) }); d.run(LINE);
  d.window.KiwiLiveSocket.on('shop', 'caisse', () => {}); await d.settle();
  d.window.KiwiLiveSocket.on('shop', 'caisse', () => {}); answer(); await d.settle();
  same(d.sockets.length, 1, 'un second on() pendant la demande ne perd plus la ligne');
}
{
  const wait = []; const d = device({ ticket: () => new Promise((ok) => wait.push(() => ok(new Response('{"ticket":"t"}')))) }); d.run(LINE);
  d.window.KiwiLiveSocket.on('shop-a', 'dashboard', () => {}); await d.settle();
  d.window.KiwiLiveSocket.on('shop-b', 'dashboard', () => {}); await d.settle();
  while (wait.length) { wait.shift()(); await d.settle(); }
  same(d.sockets.map((s) => new URL(s.url).searchParams.get('merchant')), ['shop-b'], 'magasin changé pendant la demande : la ligne du nouveau, une seule');
}
for (const [role, asks] of [['dashboard', 1], ['caisse', 1], ['service', 0], ['cuisine', 0]]) {
  const d = device(); d.run(LINE); d.window.KiwiLiveSocket.on('shop', role, () => {}); await d.settle();
  same(d.scripts.length, 0, role + ' : rien de plus avant l\'ouverture');
  d.sockets[0].onopen(); d.sockets[0].onclose(); await d.pass(3000); d.sockets.at(-1).onopen();
  same(d.scripts.filter((s) => /live-stock\.js\?v=\d+$/.test(s)).length, asks, role + (asks ? ' : le stock suit, chargé une fois' : ' : n\'affiche pas de stock, ne le relit pas'));
}

console.log('Le stock suit');
function stock() {
  const d = device(), c = { ledger: 0, shelf: 0, pace: [], busy: 0, took: 0, ledgerSays: true, queued: 0 };
  d.window.KiwiPoll = { pushed: () => c.open !== false };
  d.window.KiwiInventory = { sync: async () => { c.ledger++; return c.ledgerSays; }, pace: (ms) => c.pace.push(ms), pending: () => c.queued };
  d.window.KiwiBoutiqueCatalog = { freshen: () => { if (c.busy-- > 0) return null; c.shelf++; return c.took ? new Promise((ok) => d.run('setTimeout')(ok, c.took)) : Promise.resolve(false); } };
  d.run(read('assets/live-stock.js'));
  const hear = (...features) => d.document.dispatchEvent({ type: 'kiwi:request-wake', detail: { source: 'socket', features: features.length ? features : null } });
  return { d, c, hear, reset: async () => { await d.pass(30000); c.ledger = c.shelf = 0; } };
}
{
  const { d, c, hear, reset } = stock(); await d.pass(1);
  same([c.ledger, c.shelf], [1, 1], 'chargé avec la ligne : ce qui a bougé avant se relit');
  await reset(); hear('catalog'); await d.pass(1); same([c.ledger, c.shelf], [0, 1], '« catalog » relit le rayon, et lui seul, sans attendre');
  await reset(); hear('movements'); await d.pass(1); same([c.ledger, c.shelf], [1, 0], '« movements » relit le registre, et lui seul');
  await reset(); hear('service', 'attendance'); d.document.dispatchEvent({ type: 'kiwi:request-wake' }); await d.pass(5000);
  same([c.ledger, c.shelf], [0, 0], 'une table, un pointage ou un geste local ne relisent pas le stock');
  await reset(); for (let i = 0; i < 40; i++) { hear('catalog', 'movements'); await d.pass(100); } await d.pass(3000);
  assert.ok(c.shelf >= 2 && c.shelf <= 4 && c.ledger >= 4 && c.ledger <= 6, 'rafale : ' + c.shelf + ' / ' + c.ledger); same(true, true, 'quarante ventes en quatre secondes : trois ou quatre relectures, et la dernière est vue');
  await reset(); c.busy = 3; hear('catalog'); await d.pass(1700); same(c.shelf, 0, 'pendant un envoi, le rayon attend'); await d.pass(400); same(c.shelf, 1, 'puis se relit');
  await reset(); c.took = 1500; hear('catalog'); await d.pass(2000); hear('catalog'); await d.pass(5000); same(c.shelf, 1, 'catalogue lourd : la relecture suivante s\'écarte'); await d.pass(8000); same(c.shelf, 2, 'sans se perdre');
  c.took = 0; await reset(); c.ledgerSays = false; hear('movements'); await d.pass(9000); same(c.ledger, 2, 'registre déjà en route : un second tour, pas une boucle');
  await reset(); d.document.hidden = true; hear('catalog', 'movements'); await d.pass(5000); same([c.ledger, c.shelf], [0, 0], 'page cachée : rien ne part');
  d.document.hidden = false; await d.pass(20000); same(c.pace.at(-1), 120000, 'ligne ouverte : le tour régulier n\'est qu\'un filet');
  c.queued = 1; await d.pass(20000); same(c.pace.at(-1), 20000, 'un mouvement à envoyer garde ses vingt secondes');
  c.queued = 0; c.open = false; await d.pass(20000); same(c.pace.at(-1), 20000, 'ligne coupée : les vingt secondes reviennent');
}

console.log('Le tableau de bord entre dans la salle');
{
  const go = (real, shop) => {
    const d = device({ real }), said = []; let unlock, moved, at = shop;
    d.window.KiwiLive = { isOn: () => !!at, merchant: () => at }; d.window.KiwiVenue = { subscribe: (f) => { moved = f; } };
    d.window.KiwiDashboardBoot = { whenUnlocked: (f) => { unlock = f; } };
    d.window.KiwiLiveSocket = { on: (m, role) => said.push(m + ':' + role), stop: () => said.push('stop') };
    d.run(read('assets/dashboard-live.js'));
    return { d, said, unlock: () => unlock(), move: async (to) => { moved(); at = to; await d.pass(1); } };
  };
  const a = go(true, 'shop-a'); same(a.said, [], 'rien avant le code du tableau de bord');
  a.unlock(); same(a.said, ['shop-a:dashboard'], 'le code fait, la ligne de son magasin');
  await a.move('shop-a'); await a.move('shop-b'); same(a.said, ['shop-a:dashboard', 'shop-b:dashboard'], 'le magasin affiché change, la salle aussi');
  await a.move(''); same(a.said.at(-1), 'stop', 'plus de magasin, plus de ligne');
  const demo = go(false, 'shop-a'); demo.unlock(); same(demo.said, [], 'jamais en démonstration');
}

console.log('Chacun entend ce qui le concerne');
{
  const rule = (file, marker) => { const s = read(file), at = s.indexOf(marker); assert.ok(at > 0, marker); return new RegExp(s.slice(at).match(/!\/(\(\^\|,\)\([^/]+\))\//)[1]); };
  const kitchen = rule('assets/cuisine/screen.js', 'function wakePoll(e)'), team = rule('assets/team.js', 'function wakeTeam(e)'), floor = rule('assets/floorplan-live.js', 'function wake(e)');
  const hears = (re, names) => names.filter((x) => re.test(x));
  const NAMES = ['orders', 'service', 'menu', 'config', 'sale-void', 'sales', 'catalog', 'movements', 'attendance', 'team', 'reservations', 'floorplan'];
  same(hears(kitchen, NAMES), ['orders', 'service', 'menu', 'config', 'sale-void'], 'la cuisine : commandes, tables, carte, annulations');
  same(hears(team, NAMES), ['attendance', 'team'], 'l\'équipe : pointages et fiches');
  same(hears(floor, NAMES), ['orders', 'service', 'sale-void', 'sales', 'reservations', 'floorplan'], 'la salle : tables, commandes, ventes, réservations');
}

console.log('Une annonce ne fait relire que ce qu\'elle change');
{
  const d = device(), LINK = read('assets/live-link.js'), INBOX = read('assets/orderpro-inbox.js');
  const part = (src, from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));
  d.window.KiwiPoll = { mode: () => 'live', hint() {}, delay: (ms) => ms, pushed: () => true };
  d.run(`var on = () => true, merchant = () => 'shop', orderProOn = () => true, FAST_MS = 2500, SLOW_MS = 60000, VOID_MS = 15000, feedComplete = {}, feedSeen = {}, feedSales = [],
      kept = null, voidedEvents = [], PING_KEY = 'p', chan = null, lastSync = 0, lastFeedError = '', state = { orders: {} }, linked = [];
    function flushQueue() {} function applyVoids() {} function publishTill() {} function paint() {}
    function readFeed(u) { return fetch(u).then(() => ({ merchant: 'shop', sales: [], voided: [], cursor: 0, changeFence: 0 })); }`);
  d.run(part(LINK, '  function watchFeed(', '  /* ─── announce a sale')); d.run(part(LINK, '  function watchVoids()', '  function boot()'));
  d.run(part(INBOX, '  /* ── Glovo à la caisse', '  (function glvCss()'));
  d.window.fetch = async (u) => { d.hits.push(String(u)); return { ok: true, json: async () => (/glovo/.test(u) ? { ok: true, stores: d.run('linked'), orders: [] } : { voided: [] }) }; };
  d.run('watchFeed(() => {}); watchVoids();'); await d.pass(2000);
  const after = async (...names) => { d.hits.length = 0; d.document.dispatchEvent({ type: 'kiwi:request-wake', detail: { source: 'socket', features: names } }); await d.pass(1);
    return d.hits.map((u) => (/voids=1/.test(u) ? 'annulations' : /glovo/.test(u) ? 'glovo' : 'ventes')).sort(); };
  same(await after('orders'), [], 'un bon de cuisine ne fait relire ni les ventes, ni les annulations, ni Glovo');
  same(await after('sales'), ['ventes'], 'une vente fait relire les ventes, une fois');
  same(await after('sale-void'), ['annulations', 'ventes'], 'une annulation fait relire les deux');
  d.run("linked = [{ storeId: 'g-1' }]"); await d.pass(300000);
  same(await after('orders'), ['glovo'], 'un magasin Glovo relié après coup est vu, puis chaque bon le relit');
  same(await after('orders'), ['glovo'], 'et ainsi de suite tant qu\'il est relié');
}
{
  const d = device(); d.run(GUARD); d.run(LINE); let told = 0;
  d.window.KiwiLiveSocket.on('shop', 'caisse', () => told++); await d.settle(); d.sockets.at(-1).onopen(); await d.pass(400); told = 0;
  d.say('catalog'); d.say('movements'); await d.pass(400);
  same([told, [...d.wakes.at(-1).features]], [0, ['catalog', 'movements']], 'une annonce de stock seule ne fait pas relire la salle');
  d.say('movements'); d.say('sales'); await d.pass(400);
  same(told, 1, 'dès qu\'autre chose a bougé avec, la salle se relit');
}

console.log('Le serveur annonce');
{
  const imp = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
  const db = new DatabaseSync(':memory:'); db.exec(read('schema.sql'));
  const stmt = (q, p = []) => ({ bind: (...b) => stmt(q, b.map((x) => (x === undefined ? null : x))),
    async first(col) { const r = db.prepare(q).get(...p); return r === undefined ? null : (col ? r[col] : r); },
    async all() { return { results: db.prepare(q).all(...p), meta: {} }; },
    async run() { const r = db.prepare(q).run(...p); return { success: true, meta: { changes: Number(r.changes) } }; } });
  const said = [];
  const env = { AUTH_SECRET: 'live-dashboard-fixture-0123456789abcdef', DB: { prepare: (q) => stmt(q), batch: async (l) => { const o = []; for (const s of l) o.push(await s.run()); return o; } },
    LIVE: { idFromName: (m) => m, get: (m) => ({ fetch: async (_u, init) => { said.push(m + ':' + JSON.parse(init.body).feature); return new Response('ok'); } }) } };
  const lib = await imp('functions/auth/_lib.js'), now = Date.now();
  db.prepare("INSERT INTO accounts (id, email, business, salt, hash, created_ts, status) VALUES ('acc', 'owner@shop.invalid', 'Shop', 'x', 'y', ?, 'active')").run(now);
  db.prepare("INSERT INTO merchant_config (merchant, features, status, account_id, type, updated_ts) VALUES ('shop', '{}', 'active', 'acc', 'boutique', ?)").run(now);
  const cookie = lib.SESS_COOKIE + '=' + await lib.makeSession('acc', env.AUTH_SECRET);
  const catalog = await imp('functions/api/catalog.js'), moves = await imp('functions/api/inventory/movements.js');
  const post = async (route, url, body, cookies = cookie) => { said.length = 0; const late = [];
    const request = new Request('https://kiwi.test' + url, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookies, Origin: 'https://kiwi.test' }, body: JSON.stringify(body) });
    const r = await route.onRequestPost({ request, env, waitUntil: (p) => late.push(p) }); await Promise.all(late); return { status: r.status, body: await r.json(), said: [...said] }; };
  const doc = (stock) => ({ v: 2, seq: 1, removed: {}, moves: [], categories: [{ id: 'c', name: 'Robes' }], products: [{ id: 'p', categoryId: 'c', name: 'Robe', priceMAD: 100 }],
    variants: [{ id: 'v', productId: 'p', colorId: 'noir', colorFamily: 'noir', colorLabel: 'Noir', colorHex: '#111111', size: 'M', stock, opening: stock }] });
  const first = await post(catalog, '/api/catalog', { merchant: 'shop', baseRev: 0, data: doc(5) });
  same([first.status, first.said], [200, ['shop:catalog']], 'un catalogue enregistré s\'annonce, à son magasin');
  const stale = await post(catalog, '/api/catalog', { merchant: 'shop', baseRev: 0, data: doc(9) });
  same([stale.status, stale.said], [409, []], 'un envoi refusé (révision dépassée) ne réveille personne');
  const held = await post(catalog, '/api/catalog', { merchant: 'shop', stockAction: 'reserve', ref: 'sale-live-1', lines: [{ pid: 'p', size: 'M', color: 'noir', qty: 1, price: 100 }] });
  same([held.status, held.said], [200, ['shop:catalog']], 'une pièce réservée par une caisse sort du rayon des autres');
  const none = await post(catalog, '/api/catalog', { merchant: 'shop', stockAction: 'reserve', ref: 'sale-live-2', lines: [{ pid: 'p', size: 'M', color: 'noir', qty: 99, price: 100 }] });
  same([none.status, none.said], [409, []], 'stock insuffisant : rien n\'a bougé, rien n\'est dit');
  const queue = await imp('functions/api/order/queue.js'), QUEUE = '/api/order/queue';
  const ticket = { id: 'ord-live0001', mode: 'takeout', lines: [{ name: 'Tajine', qty: 1, unitPrice: 72.5, station: 'cuisine' }] };
  const sent = await post(queue, QUEUE, { merchant: 'shop', create: ticket });
  same([sent.status, sent.said], [200, ['shop:orders']], 'le bon de la caisse s\'annonce : la cuisine l\'a dans la seconde');
  const ready = await post(queue, QUEUE, { merchant: 'shop', id: 'ord-live0001', status: 'ready' });
  same([ready.status, ready.said], [200, ['shop:orders']], 'le « prêt » de la cuisine aussi');
  const lost = await post(queue, QUEUE, { merchant: 'shop', id: 'ord-inconnu1', status: 'ready' });
  same([lost.status >= 400, lost.said], [true, []], 'un geste refusé ne réveille personne');
  const stranger = await post(moves, '/api/inventory/movements', { merchant: 'shop', movements: [] }, '');
  same([stranger.status >= 400, stranger.said], [true, []], 'un inconnu n\'annonce rien');
}
{
  const files = fs.readdirSync(path.join(ROOT, 'functions'), { recursive: true }).map((f) => 'functions/' + f.split(path.sep).join('/')).filter((f) => f.endsWith('.js'));
  const SILENT = new Set(['functions/api/inventory/internal-requests/_movement-probe.js']);   // sonde : écrit puis efface sa propre ligne
  const mute = files.filter((f) => { const s = read(f); return /(?:INTO|UPDATE)\s+(?:catalogs|inventory_movements)\b/.test(s) && !/\bpoke\(\s*env\s*,[^;]*'(?:catalog|movements)'/.test(s) && !SILENT.has(f); });
  same(mute, [], 'aucun fichier n\'écrit le catalogue ou le registre de stock sans l\'annoncer');
  /* _queue-create.js : ses bons passent tous par queue.js, qui annonce. */
  const deaf = files.filter((f) => { const s = read(f); return /INSERT INTO orders\b/.test(s) && !/\bpoke\(\s*env\s*,[^;]*'orders'/.test(s) && f !== 'functions/api/order/_queue-create.js'; });
  same(deaf, [], 'aucune commande n\'entre (QR, site, Glovo, Shopify) sans sonner au comptoir');
  const undeclared = files.filter((f) => { const s = read(f); return /\bpoke\(/.test(s) && !/import \{[^}]*\bpoke\b[^}]*\} from|export async function poke/.test(s); });
  same(undeclared, [], 'et chacun importe poke (un nom absent coupait la réponse après l\'écriture)');
}
console.log('\n' + n + ' vérifications · une vente se voit partout en une seconde');
