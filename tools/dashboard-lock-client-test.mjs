#!/usr/bin/env node
/* Kiwi · le verrou serveur côté page (sa section de assets/dashboard-startup-gate.js).
 *
 *   node tools/dashboard-lock-client-test.mjs
 *
 *   A. une requête qui reçoit 423 locked pendant l'écran de code est retenue,
 *      puis rejouée quand /api/pin/verify répond « unlocked » : l'appelant reçoit
 *      la vraie réponse ; deux GET identiques n'en font qu'un, un POST garde son corps ;
 *   B. un 423 quand le tableau de bord était ouvert recharge la page (l'écran de
 *      code rejoue) ; un 423 qui n'est pas « locked » passe tel quel ;
 *   C. les appels d'API de ce site sont signés X-Kiwi-Surface: dashboard, pas ceux
 *      d'un autre site ;
 *   D. dans l'app native, POST /api/pin/lock part au chargement, et un code
 *      n'est envoyé qu'après lui ;
 *   E. une vue portée (?op=, ?merchant=) n'est pas touchée.
 * Le fichier tourne pour de vrai dans un bac à sable vm. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

let failures = 0;
function ok(label, cond, detail) {
  if (cond) { console.log('  ✓ ' + label); return; }
  failures++;
  console.log('  ✗ ' + label + (detail ? ' · ' + detail : ''));
}
console.log('■ Verrou du tableau de bord côté page (tools/dashboard-lock-client-test.mjs)');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/* La section du verrou, et elle seule : le reste du fichier attend un vrai document. */
const GATE = fs.readFileSync(path.join(ROOT, 'assets/dashboard-startup-gate.js'), 'utf8');
const AT = GATE.indexOf('/* Kiwi · le tableau de bord face à son verrou serveur');
if (AT <= 0) throw new Error('la section du verrou manque dans assets/dashboard-startup-gate.js');
const SRC = GATE.slice(AT);
const tick = () => new Promise((r) => setTimeout(r, 0));
const settle = async () => { for (let i = 0; i < 12; i++) await tick(); };

function tabStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
}
function page({ href = 'https://kiwi-os.com/dashboard.html', native = false, session = tabStorage() } = {}) {
  const calls = [];
  const delays = [];
  const listeners = {};
  let state = 'locked';
  let reloads = 0;
  const loc = new URL(href);
  const location = { href, origin: loc.origin, protocol: loc.protocol, host: loc.host, search: loc.search, reload() { reloads++; } };
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  async function server(input, init = {}) {
    if (init.signal && init.signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    const url = new URL(typeof input === 'string' ? input : input.url, href);
    const headers = new Headers(init.headers || (typeof input === 'object' ? input.headers : undefined));
    const body = init.body == null ? null : String(init.body);
    calls.push({ path: url.pathname, method: String(init.method || 'GET').toUpperCase(), surface: headers.get('X-Kiwi-Surface'), body });
    if (url.pathname === '/api/pin/lock') { state = 'locked'; return json(200, { ok: true, locked: true }); }
    if (url.pathname === '/api/pin/verify') {
      if (JSON.parse(body || '{}').pin === '4821') { state = 'open'; return json(200, { ok: true, staff: { role: 'owner' }, unlocked: true }); }
      return json(401, { error: 'bad-pin' });
    }
    if (url.pathname === '/api/weird') return json(423, { error: 'something-else' });
    if (url.pathname === '/api/me') return json(200, { ok: true });
    if (url.origin !== loc.origin) return json(200, { foreign: true });
    if (state === 'locked') return json(423, { error: 'locked' });
    return json(200, { path: url.pathname, body });
  }
  const window = {
    fetch: server,
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    dispatchEvent(ev) { (listeners[ev.type] || []).forEach((fn) => fn(ev)); return true; },
    Capacitor: native ? { isNativePlatform: () => true } : undefined,
  };
  const heard = {}, document = { addEventListener(type, fn) { (heard[type] = heard[type] || []).push(fn); } };
  /* Un délai nul part tout de suite ; un délai réel est noté, pas attendu. */
  const timer = (fn, ms) => { if (ms > 0) { delays.push(ms); return 0; } return setTimeout(fn, 0); };
  const ctx = vm.createContext({ window, document, location, URL, URLSearchParams, Headers, Response, Promise, AbortSignal, setTimeout: timer, sessionStorage: session, Date, console, Event });
  vm.runInContext(SRC, ctx, { filename: 'assets/dashboard-startup-gate.js' });
  return {
    window, calls, session, delays,
    reloads: () => reloads,
    identity: () => (heard['kiwi-identity'] || []).forEach((fn) => fn({ type: 'kiwi-identity' })),
    relockServer() { state = 'locked'; },
    fetch: (...a) => window.fetch(...a),
  };
}

/* ── A · retenir puis rejouer ──────────────────────────────────────────── */
{
  const p = page();
  const outcomes = [];
  const a = p.fetch('/api/sales-summary?merchant=x').then((r) => r.json()).then((j) => outcomes.push(['a', j]));
  const b = p.fetch('/api/sales-summary?merchant=x').then((r) => r.json()).then((j) => outcomes.push(['b', j]));
  const c = p.fetch('/api/catalog/batch', { method: 'POST', body: '{"n":1}' }).then((r) => r.json()).then((j) => outcomes.push(['c', j]));
  await settle();
  ok('verrouillé : les trois appels attendent (aucune réponse 423 rendue)', outcomes.length === 0, JSON.stringify(outcomes));
  ok('… deux GET identiques n\'en font qu\'un en attente', p.window.KiwiDashLock.pending() === 2, String(p.window.KiwiDashLock.pending()));
  const wrong = await p.fetch('/api/pin/verify', { method: 'POST', body: JSON.stringify({ pin: '0000' }) });
  await settle();
  ok('un mauvais code ne libère rien', wrong.status === 401 && outcomes.length === 0);
  const before = p.calls.length;
  const good = await p.fetch('/api/pin/verify', { method: 'POST', body: JSON.stringify({ pin: '4821' }) });
  await Promise.all([a, b, c]);
  ok('le bon code (unlocked) libère tout', good.status === 200 && outcomes.length === 3, JSON.stringify(outcomes));
  ok('… chacun reçoit la vraie réponse', outcomes.every(([, j]) => j && j.path), JSON.stringify(outcomes));
  const replays = p.calls.slice(before + 1);
  ok('… le GET partagé n\'est rejoué qu\'une fois, le POST avec son corps', replays.filter((x) => x.path === '/api/sales-summary').length === 1
    && replays.some((x) => x.path === '/api/catalog/batch' && x.method === 'POST' && x.body === '{"n":1}'), JSON.stringify(replays));
  ok('aucun rechargement pendant l\'écran de code', p.reloads() === 0);
}

/* ── A bis · la même carte, relancée trois fois, ne part qu'une fois ; deux ventes restent deux ventes ─ */
{
  const p = page();
  const all = ['{"rev":1}', '{"rev":1}', '{"rev":1}', '{"rev":2}'].map((body) => p.fetch('/api/menu', { method: 'POST', body }))
    .concat([1, 2].map(() => p.fetch('/api/catalog/batch', { method: 'POST', body: '{"n":1}' })));
  await settle();
  const before = p.calls.length;
  await p.fetch('/api/pin/verify', { method: 'POST', body: JSON.stringify({ pin: '4821' }) });
  const got = await Promise.all(all);
  const sent = p.calls.slice(before + 1);
  ok('la carte identique n\'est publiée qu\'une fois, la suivante aussi', sent.filter((x) => x.path === '/api/menu').length === 2, JSON.stringify(sent));
  ok('deux autres écritures au même corps partent toutes les deux', sent.filter((x) => x.path === '/api/catalog/batch').length === 2, JSON.stringify(sent));
  ok('chaque appelant reçoit sa réponse', got.length === 6 && got.every((r) => r.status === 200));
}

/* ── B · reverrouillé ailleurs pendant que le tableau de bord est ouvert ─ */
{
  const p = page();
  await p.fetch('/api/pin/verify', { method: 'POST', body: JSON.stringify({ pin: '4821' }) });
  p.window.dispatchEvent({ type: 'kiwi:dashboard-unlocked' });
  ok('ouvert : les appels passent', (await p.fetch('/api/reports')).status === 200);
  p.relockServer();
  let settled = false;
  p.fetch('/api/reports').then(() => { settled = true; });
  await settle();
  ok('un 423 sur un tableau de bord ouvert recharge la page', p.reloads() === 1, String(p.reloads()));
  ok('… et l\'appel ne rend pas le 423 à son auteur', !settled);
  const weird = await p.fetch('/api/weird');
  ok('un 423 qui n\'est pas « locked » passe tel quel', weird.status === 423);

  /* Le même onglet, rechargé, se rouvre et se refait reverrouiller dans la
     minute : pas de deuxième rechargement immédiat (garde anti-boucle), il
     attend la fin de la minute. */
  const q = page({ session: p.session });
  await q.fetch('/api/pin/verify', { method: 'POST', body: JSON.stringify({ pin: '4821' }) });
  q.window.dispatchEvent({ type: 'kiwi:dashboard-unlocked' });
  q.relockServer();
  q.fetch('/api/reports');
  await settle();
  ok('deuxième reverrouillage dans la minute : pas de rechargement immédiat', q.reloads() === 0, String(q.reloads()));
  ok('… il est remis à la fin de la minute', q.delays.length === 1 && q.delays[0] > 50000 && q.delays[0] <= 60000, JSON.stringify(q.delays));
  ok('… et la requête attend dans la file', q.window.KiwiDashLock.pending() === 1);

  /* On part vers une autre adresse : le serveur se verrouille en la servant, et la page qui s'en va
     ne se recharge pas par-dessus le départ. Si le départ n'a pas lieu, elle se recharge ensuite. */
  const r = page();
  await r.fetch('/api/pin/verify', { method: 'POST', body: JSON.stringify({ pin: '4821' }) });
  r.window.dispatchEvent({ type: 'kiwi:dashboard-unlocked' });
  r.window.dispatchEvent({ type: 'beforeunload' });
  r.relockServer();
  r.fetch('/api/reports');
  await settle();
  ok('une page qui s’en va ne se recharge pas', r.reloads() === 0, String(r.reloads()));
  ok('… elle regarde de nouveau cinq secondes après, au plus', r.delays.length === 1 && r.delays[0] > 0 && r.delays[0] <= 5000, JSON.stringify(r.delays));
}

/* ── C · la signature ──────────────────────────────────────────────────── */
{
  const p = page();
  await p.fetch('/api/pin/verify', { method: 'POST', body: JSON.stringify({ pin: '4821' }) });
  await p.fetch('/api/me');
  await p.fetch('https://example.org/api/x');
  await p.fetch(new Request('https://kiwi-os.com/api/config?merchant=x'));
  const me = p.calls.find((x) => x.path === '/api/me');
  const foreign = p.calls.find((x) => x.path === '/api/x');
  const req = p.calls.find((x) => x.path === '/api/config');
  ok('un appel d\'API du site est signé X-Kiwi-Surface: dashboard', me && me.surface === 'dashboard', JSON.stringify(me));
  ok('… un objet Request aussi', req && req.surface === 'dashboard', JSON.stringify(req));
  ok('… pas un appel vers un autre site', foreign && !foreign.surface, JSON.stringify(foreign));
}

/* ── D · l'app native verrouille elle-même, avant tout code ────────────── */
{
  const p = page({ href: 'capacitor://localhost/dashboard.html', native: true });
  const pin = p.fetch('/api/pin/verify', { method: 'POST', body: JSON.stringify({ pin: '4821' }) });
  await pin;
  const order = p.calls.map((x) => x.path);
  ok('app native : POST /api/pin/lock part au chargement', order[0] === '/api/pin/lock' && p.calls[0].method === 'POST', order.join(','));
  ok('… et le code ne part qu\'après lui', order.indexOf('/api/pin/verify') > order.indexOf('/api/pin/lock'), order.join(','));
  const web = page();
  await web.fetch('/api/me');
  ok('sur le web, pas d\'appel à pin/lock (le middleware verrouille au chargement)', !web.calls.some((x) => x.path === '/api/pin/lock'));
}

/* ── A bis · un code tapé après le délai de la requête (« Hier · À actualiser ») ── */
{
  const p = page();
  const read = new AbortController(), write = new AbortController();
  const got = p.fetch('/api/table-time?merchant=x', { signal: read.signal }).then((r) => r.json());
  const twin = p.fetch('/api/table-time?merchant=x').then((r) => r.json());
  const sent = p.fetch('/api/reports', { method: 'POST', body: '1', signal: write.signal }).then(() => 'sent', () => 'cancelled');
  await settle();
  read.abort(); write.abort();   // 15 s passées derrière l'écran de code
  await p.fetch('/api/pin/verify', { method: 'POST', body: JSON.stringify({ pin: '4821' }) });
  const [a, b, c] = await Promise.all([got, twin, sent].map((x) => x.catch((e) => e.name)));
  ok('une lecture dont le délai a couru derrière l\'écran de code reçoit sa réponse', a.path === '/api/table-time', JSON.stringify(a));
  ok('… et sa jumelle aussi', b.path === '/api/table-time', JSON.stringify(b));
  ok('une écriture annulée par son appelant reste annulée', c === 'cancelled', c);
}

/* ── E · vue portée ────────────────────────────────────────────────────── */
{
  const p = page({ href: 'https://kiwi-os.com/dashboard.html?op=1&merchant=santos' });
  const r = await p.fetch('/api/reports');
  ok('vue portée : le 423 revient tel quel (la console a ses propres règles)', r.status === 423);
  ok('… sans signature ni attente', !p.calls[0].surface && p.window.KiwiDashLock.pending() === 0);
}

/* ── F · le serveur rouvre : l'accueil peut demander ses chiffres ──────── */
{
  const p = page(); let opened = 0;
  p.window.addEventListener('kiwi:server-unlocked', () => { opened++; });
  await p.fetch('/api/pin/verify', { method: 'POST', body: JSON.stringify({ pin: '0000' }) }); await settle();
  ok('un mauvais code n\'annonce rien', opened === 0);
  await p.fetch('/api/pin/verify', { method: 'POST', body: JSON.stringify({ pin: '4821' }) }); await settle();
  ok('le bon code annonce « kiwi:server-unlocked », une fois', opened === 1, String(opened));
}
{
  const p = page(); let ahead = 0;
  p.window.addEventListener('kiwi:shop-open', () => { ahead++; });
  p.identity(); await settle();
  ok('commerce connu, code pas encore tapé : rien ne part d\'avance', ahead === 0, String(ahead));
  await p.fetch('/api/pin/verify', { method: 'POST', body: JSON.stringify({ pin: '4821' }) }); await settle();
  ok('code accepté : « kiwi:shop-open »', ahead === 1, String(ahead));
  p.identity(); await settle();
  ok('… et de nouveau quand le commerce n\'est connu qu\'après (première visite)', ahead === 2, String(ahead));
}

/* ── G · l'accueil part avec la page, le reste attend la fin du bonjour ── */
{
  const boot = () => {
    const on = {}, idle = [];
    const document = { documentElement: { setAttribute() {}, removeAttribute() {} }, readyState: 'complete', body: {}, querySelector: () => ({ isConnected: true }), addEventListener() {} };
    const window = { addEventListener: (t, fn) => { on[t] = fn; }, dispatchEvent() {}, requestIdleCallback: (fn) => { idle.push(fn); } };
    const ctx = vm.createContext({ window, document, getComputedStyle: () => ({ display: 'block' }), requestIdleCallback: window.requestIdleCallback, setTimeout: () => 0, clearTimeout() {}, Event });
    vm.runInContext(GATE.slice(0, GATE.indexOf('/* Vue opérateur (?op=1')), ctx, { filename: 'assets/dashboard-startup-gate.js' });
    const order = [], B = window.KiwiDashboardBoot;
    B.whenUnlocked(() => order.push('stock')); B.whenUnlocked(() => order.push('accueil'), true); B.whenUnlocked(() => order.push('équipe'));
    return { order, ahead: () => on['kiwi:home-ahead'](), shown: () => on['kiwi:app-shown'](), ready: () => on['kiwi:dashboard-unlocked'](), rest: () => { while (idle.length) idle.shift()(); } };
  };
  const a = boot(); a.shown();
  ok('showApp ouvre l\'accueil, et lui seul', a.order.join() === 'accueil', a.order.join());
  a.ready(); a.rest();
  ok('… la suite vient après le bonjour, l\'accueil n\'est pas rejoué', a.order.join() === 'accueil,stock,équipe', a.order.join());
  const c = boot(); c.ahead(); c.shown();
  ok('code accepté : l\'accueil se dessine derrière la porte, une seule fois', c.order.join() === 'accueil', c.order.join());
  c.ready(); c.rest(); ok('… et la suite attend toujours la fin du bonjour', c.order.join() === 'accueil,stock,équipe', c.order.join());
  const b = boot(); b.ready();
  ok('sans showApp (vue portée) : l\'accueil d\'abord, sans attendre un instant libre', b.order.join() === 'accueil', b.order.join());
  b.rest(); ok('… puis le reste', b.order.join() === 'accueil,stock,équipe', b.order.join());
}

if (failures) { console.log(`\n✗ ${failures} échec(s)`); process.exit(1); }
console.log('\n✓ le tableau de bord retient et rejoue ce que le verrou serveur a arrêté');
