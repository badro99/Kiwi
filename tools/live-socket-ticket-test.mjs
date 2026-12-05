#!/usr/bin/env node
/* La socket temps réel de l'app iPad, et la boucle qui coûtait (5 déc. 2026).
 *
 * Browse : l'app native (WKWebView, origine capacitor://localhost) ouvre sa
 * socket sans cookie. fetch et XHR passent par le pot à cookies natif
 * (CapacitorHttp), le WebSocket non. Le serveur répondait donc 401 à chaque
 * ouverture, et la caisse rouvrait une socket À CHAQUE TOUR de sa salle (une
 * seconde), parce que KiwiLiveSocket.on() appelait open() sans regarder le repli
 * de trente minutes. Sans socket, la caisse relisait aussi /api/service/events
 * chaque seconde : ~7 000 requêtes par heure pour un iPad, le gros de la facture
 * CPU Workers de décembre.
 *
 * Tenu ici :
 *   · un refus à froid tient trente minutes, même si la salle rappelle on()
 *     chaque seconde et même sous les réveils `kiwi:request-wake` ; le retour
 *     réseau et le retour au premier plan relancent toujours ;
 *   · avant d'ouvrir, la socket demande un ticket court (60 s) par fetch, qui
 *     porte les cookies dans l'app ; un ticket refusé ne coûte qu'une requête
 *     par repli ; une route absente (déploiement en cours) retombe sur
 *     l'ouverture d'avant ;
 *   · le ticket est signé, lié au commerce et au rôle, expire, et ouvre la
 *     socket sans cookie ; un ticket faux, échu ou d'un autre commerce, non ;
 *   · la porte laisse passer la socket qui présente un ticket bien formé, et
 *     rien d'autre ; la route du ticket reste derrière la porte de caisse ;
 *   · une commande du téléphone serveur réveille les sockets du commerce ;
 *   · le hub d'impression de Browse relève sa file toutes les 3 s.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { deadlineVmSource, deadlineVmContext } from './deadline-vm-source.mjs';
import { TILL_COOKIE, TILL_STORE_COOKIE, tillDeviceToken } from '../functions/auth/_lib.js';
import { onRequest as middleware, TILL_PATHS } from '../functions/_middleware.js';
import { mintTicket, ticketMerchant, TICKET_TTL_MS } from '../functions/api/live/_ticket.js';
import { onRequestGet as ticketRoute } from '../functions/api/live/ticket.js';
import { onRequestGet as socketRoute } from '../functions/api/live/socket.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let n = 0;
const ok = (cond, label) => { assert.ok(cond, label); n++; console.log('  ✓ ' + label); };
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

/* ── Client · assets/live-socket.js ─────────────────────────────────────── */
function client({ fetchImpl = null } = {}) {
  let timerId = 0;
  const timers = new Map();
  const sockets = [];
  const docHandlers = {}, winHandlers = {};
  const fetches = [];
  class FakeWebSocket { constructor(url) { this.url = url; sockets.push(this); } send() {} close() {} }
  const document = {
    visibilityState: 'visible', hidden: false,
    addEventListener(type, fn) { (docHandlers[type] ||= []).push(fn); },
    dispatchEvent(e) { (docHandlers[e.type] || []).forEach((fn) => fn(e)); },
  };
  const window = { addEventListener(type, fn) { (winHandlers[type] ||= []).push(fn); } };
  const context = {
    window, document, WebSocket: FakeWebSocket, CustomEvent: class { constructor(type) { this.type = type; } },
    location: { protocol: 'https:', host: 'kiwi.test' }, encodeURIComponent,
    setTimeout(fn, delay) { const id = ++timerId; timers.set(id, { fn, delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
    setInterval() { return ++timerId; }, clearInterval() {},
  };
  if (fetchImpl) context.fetch = (url, init) => { fetches.push(url); return fetchImpl(url, init); };
  vm.runInNewContext(deadlineVmSource(read('assets/live-socket.js')), deadlineVmContext(context));
  const runLongest = () => {
    const next = [...timers.entries()].sort((a, b) => b[1].delay - a[1].delay)[0];
    if (!next) return 0;
    timers.delete(next[0]); next[1].fn(); return next[1].delay;
  };
  return { window, document, sockets, fetches, timers, docHandlers, winHandlers, runLongest,
    fire: (type) => (docHandlers[type] || []).forEach((fn) => fn({ type })),
    fireWin: (type) => (winHandlers[type] || []).forEach((fn) => fn({ type })) };
}

console.log('Client · a refused socket stays quiet');
{
  const c = client();
  const tick = () => c.window.KiwiLiveSocket.on('browse', 'caisse', () => {});
  tick();
  ok(c.sockets.length === 1, 'the first join opens one socket');
  c.sockets[0].onclose();
  for (let i = 0; i < 60; i++) tick();   // une minute de tours de salle
  ok(c.sockets.length === 1, 'sixty floor ticks after a refusal open no new socket (was one per second)');
  for (let i = 0; i < 20; i++) c.fire('kiwi:request-wake');
  ok(c.sockets.length === 1, 'wake signals from taps and sales do not cancel the thirty-minute pause');
  c.fire('kiwi:poll-mode');
  ok(c.sockets.length === 1, 'nor does a poll-mode change');
  ok([...c.timers.values()].some((t) => t.delay >= 30 * 60000), 'the pause is still armed');
  c.fireWin('online');
  ok(c.sockets.length === 2, 'coming back online retries at once');
  c.sockets[1].onclose();
  c.document.visibilityState = 'visible';
  c.fire('visibilitychange');
  ok(c.sockets.length === 3, 'so does coming back to the foreground');
  c.sockets[2].onclose();
  c.window.KiwiLiveSocket.on('other-shop', 'caisse', () => {});
  ok(c.sockets.length === 4, 'a till re-paired to another shop opens at once');
}

console.log('Client · a short ticket before the socket');
{
  const c = client({ fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ticket: 'v1.1765000000000.' + 'a'.repeat(64) }) }) });
  c.window.KiwiLiveSocket.on('browse', 'caisse', () => {});
  await flush();
  ok(c.fetches.length === 1 && /^\/api\/live\/ticket\?merchant=browse&role=caisse$/.test(c.fetches[0]), 'asks /api/live/ticket for its shop and role');
  ok(c.sockets.length === 1 && c.sockets[0].url.endsWith('&ticket=v1.1765000000000.' + 'a'.repeat(64)), 'and opens the socket with the ticket');
  ok(c.sockets[0].url.startsWith('wss://kiwi.test/api/live/socket?merchant=browse&role=caisse'), 'on the same address as before');
}
{
  const c = client({ fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({}) }) });
  for (let i = 0; i < 30; i++) { c.window.KiwiLiveSocket.on('browse', 'caisse', () => {}); await flush(); }
  ok(c.fetches.length === 1 && c.sockets.length === 0, 'a refused ticket costs one request, then the thirty-minute pause');
  c.runLongest(); await flush();
  ok(c.fetches.length === 2, 'and one more after the pause');
}
{
  const c = client({ fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({}) }) });
  c.window.KiwiLiveSocket.on('browse', 'caisse', () => {}); await flush();
  ok(c.sockets.length === 1 && !/ticket=/.test(c.sockets[0].url), 'no ticket route yet (a deploy in flight): the socket opens as before');
}
{
  const c = client({ fetchImpl: async () => { throw new Error('offline'); } });
  c.window.KiwiLiveSocket.on('browse', 'caisse', () => {}); await flush();
  ok(c.sockets.length === 1, 'a ticket request that fails on the network still tries the socket');
}

/* ── Serveur · ticket, socket, porte ─────────────────────────────────────── */
const SECRET = 'live-ticket-fixture-only';
const sql = new DatabaseSync(':memory:');
sql.exec(read('schema.sql'));
const now = Date.now();
for (const m of ['browse', 'other-shop']) {
  sql.prepare("INSERT INTO merchant_config (merchant, features, status, updated_ts) VALUES (?, '{}', 'active', ?)").run(m, now);
}
const DB = { prepare(q) { let a = []; return {
  bind(...v) { a = v.map((x) => (x === undefined ? null : x)); return this; },
  async first() { return sql.prepare(q).get(...a) ?? null; },
  async all() { return { results: sql.prepare(q).all(...a) }; },
  async run() { const r = sql.prepare(q).run(...a); return { success: true, meta: { changes: Number(r.changes) } }; },
}; } };
const reached = [];
const LIVE = { idFromName: (name) => name, get: (id) => ({ fetch: async (req) => { reached.push({ id, url: typeof req === 'string' ? req : req.url }); return new Response('hub', { status: 200 }); } }) };
const env = { AUTH_SECRET: SECRET, DB, LIVE };
const DEVICE = 'term_liveticket000000001';
const tillCookie = `${TILL_COOKIE}=${await tillDeviceToken(SECRET, 'browse', 0, DEVICE)}; ${TILL_STORE_COOKIE}=browse`;

console.log('Server · the ticket');
const t = await mintTicket(SECRET, 'browse', 'caisse', now);
ok(/^v1\.\d{13}\.[0-9a-f]{64}$/.test(t), 'a ticket is v1.<expiry>.<hmac>');
ok(await ticketMerchant(SECRET, t, 'browse', 'caisse', now) === 'browse', 'it opens its own shop and role');
ok(await ticketMerchant(SECRET, t, 'other-shop', 'caisse', now) === '', 'never another shop');
ok(await ticketMerchant(SECRET, t, 'browse', 'service', now) === '', 'never another role');
ok(await ticketMerchant(SECRET, t, 'browse', 'caisse', now + TICKET_TTL_MS + 1) === '', 'it expires after a minute');
ok(TICKET_TTL_MS <= 60000, 'and lives one minute at most');
ok(await ticketMerchant('other-secret', t, 'browse', 'caisse', now) === '', 'it is signed with the server secret');
const forged = t.replace(/\.(\d{13})\./, (_, e) => '.' + String(Number(e) + 3600000) + '.');
ok(await ticketMerchant(SECRET, forged, 'browse', 'caisse', now) === '', 'a pushed-back expiry breaks the signature');

const ticketReq = (q, cookie = tillCookie) => new Request('https://k.invalid/api/live/ticket?' + q, { headers: cookie ? { Cookie: cookie } : {} });
let res = await ticketRoute({ request: ticketReq('merchant=browse&role=caisse'), env });
const minted = res.status === 200 ? await res.json() : {};
ok(res.status === 200 && typeof minted.ticket === 'string' && /no-store/.test(res.headers.get('Cache-Control') || ''), 'a paired till gets a ticket, never cached');
res = await ticketRoute({ request: ticketReq('merchant=other-shop&role=caisse'), env });
ok(res.status === 403, "a till never gets another shop's ticket");
res = await ticketRoute({ request: ticketReq('merchant=browse&role=caisse', ''), env });
ok(res.status === 403, 'no proof, no ticket');

console.log('Server · the socket with a ticket and no cookie');
const sockReq = (q) => new Request('https://k.invalid/api/live/socket?' + q, { headers: { Upgrade: 'websocket', Origin: 'capacitor://localhost' } });
reached.length = 0;
res = await socketRoute({ request: sockReq('merchant=browse&role=caisse&ticket=' + minted.ticket), env });
ok(res.status === 200 && reached.length === 1 && reached[0].id === 'browse', "a cookieless socket with its ticket joins its shop's room");
res = await socketRoute({ request: sockReq('merchant=other-shop&role=caisse&ticket=' + minted.ticket), env });
ok(res.status === 403 && reached.length === 1, "the same ticket does not open another shop's room");
res = await socketRoute({ request: sockReq('merchant=browse&role=caisse&ticket=v1.9999999999999.' + '0'.repeat(64)), env });
ok(res.status === 403 && reached.length === 1, 'a made-up ticket is refused');

console.log('Server · the gate');
async function gate(p, headers = {}) {
  let passed = false;
  const r = await middleware({ request: new Request('https://k.invalid' + p, { headers: { Accept: 'application/json', ...headers } }), env, next: async () => { passed = true; return new Response('app'); } });
  return { passed, status: r.status };
}
ok((await gate('/api/live/socket?merchant=browse&role=caisse&ticket=' + minted.ticket, { Upgrade: 'websocket' })).passed, 'a socket carrying a well-formed ticket reaches its handler without a cookie');
ok(!(await gate('/api/live/socket?merchant=browse&role=caisse', { Upgrade: 'websocket' })).passed, 'a socket without ticket or cookie stays out');
ok(!(await gate('/api/live/socket?merchant=browse&role=caisse&ticket=nope', { Upgrade: 'websocket' })).passed, 'a malformed ticket stays out');
ok(!(await gate('/api/live/ticket?merchant=browse&role=caisse')).passed, 'the ticket route stays behind the gate');
ok((await gate('/api/live/ticket?merchant=browse&role=caisse', { Cookie: tillCookie })).passed, 'a paired till reaches it');
ok(TILL_PATHS.has('/api/live/ticket'), 'it is one of the till routes');
ok(/"\/api\/live\/ticket"/.test(read('functions/_fast-routes.js')), 'and in the fast route table');

console.log('Server · a waiter order wakes the room');
{
  const src = read('functions/api/order/queue.js');
  ok(/import \{ poke \} from '\.\.\/_live\.js'/.test(src) && /poke\(env, merchant, 'orders'\)/.test(src),
    'a ticket created from the floor pokes the live room, so the print hub reads it at once');
}

console.log('Client · Browse print hub');
{
  const src = read('assets/orderpro-inbox.js');
  ok(/HUB_POLL_BY_MERCHANT = \{ browse: 3000 \}/.test(src), 'Browse’s print hub reads its queue every 3 s');
}

console.log(`\n${n} checks green.`);
