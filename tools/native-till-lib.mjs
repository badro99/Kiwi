/* Une caisse iPad en temps simulé, pour les épreuves d'impression directe.
 *
 * Les vrais fichiers de la caisse (escpos, printer/transports, printer-bridge,
 * kitchen-print-queue, printer-health) tournent ensemble dans un bac à sable, avec une
 * horloge virtuelle et des imprimantes qui se comportent comme celles mesurées chez les
 * commerçants (Browse, 28 nov. au 21 déc. 2026) :
 *   · elles s'endorment après quelques minutes de silence et ratent alors la première
 *     demande de connexion ; TCP en renvoie une par seconde ;
 *   · le réveil prend de zéro à plusieurs secondes ;
 *   · elles ne tiennent qu'UNE connexion à la fois : une seconde est refusée, et l'appli iPad
 *     jusqu'à la version 1.0.11 ne le dit qu'au bout de son délai (`refusesAtOnce` : l'appli
 *     Android, et l'iPad ensuite, le disent tout de suite). */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/* La file charge request-deadline.mjs à la demande : le bac à sable en rend l'équivalent. */
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replaceAll("import('./request-deadline.mjs')", '__deadline()');
const turns = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };

const name = (fn, ms) => ms + ' ms ' + String(fn).replace(/\s+/g, ' ').slice(0, 90);

export function makeClock(start = 1_798_200_000_000) {
  let now = start, seq = 0;
  const due = [];
  const drop = (id) => { const i = due.findIndex((x) => x.id === id); if (i >= 0) due.splice(i, 1); };
  /* Une requête au vrai serveur prend du temps réel (chiffrement compris) : le temps simulé
     l'attend, sinon un Mac chargé la fait passer pour une réponse en retard. */
  const settle = async () => { do { await turns(); } while (clock.busy > 0); };
  const clock = {
    steps: 0, busy: 0,
    now: () => now,
    setTimeout: (fn, ms, ...args) => { const id = ++seq; due.push({ id, at: now + Math.max(0, Number(ms) || 0), who: name(fn, ms), fn: () => fn(...args) }); return id; },
    setInterval: (fn, ms) => { const id = ++seq; const who = name(fn, ms); const arm = () => due.push({ id, at: now + Math.max(1, Number(ms) || 0), who, fn: () => { arm(); fn(); } }); arm(); return id; },
    clearTimeout: drop,
    wait: (ms) => new Promise((r) => clock.setTimeout(r, ms)),
    /* Avance d'un minuteur à l'autre : les promesses se posent entre deux. */
    async run(ms) {
      const end = now + ms, asked = new Map();
      for (let steps = 0; ; steps++) {
        if (steps > 40000) throw new Error('l’horloge simulée s’emballe : ' + [...asked].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => n + ' × ' + k).join(' ; '));
        await settle();
        due.sort((a, b) => a.at - b.at || a.id - b.id);
        if (!due.length || due[0].at > end) break;
        const next = due.shift();
        clock.steps++;
        now = Math.max(now, next.at);
        asked.set(next.who, (asked.get(next.who) || 0) + 1);
        next.fn();
      }
      now = end;
      await settle();
    },
  };
  return clock;
}

export class Printer {
  constructor(clock, { ip, sleepsAfter = 120000, wakes = 0, dead = false, prints = 100, cutOnce = false, javaError = '', refusesAtOnce = false } = {}) {
    Object.assign(this, { clock, ip, sleepsAfter, wakes, dead, prints, cutOnce, javaError, refusesAtOnce });
    this.lastTraffic = -Infinity; this.wakeAt = Infinity; this.busyUntil = 0;
    this.paper = []; this.knocks = []; this.refused = 0;
  }
  awake() { return this.clock.now() < this.lastTraffic + this.sleepsAfter; }
  /* Une demande de connexion : la réponse vient à la première relance TCP après le réveil. */
  async connect(limit) {
    const t0 = this.clock.now();
    if (this.dead) { await this.clock.wait(limit); return { ok: false, code: 'timeout', message: '' }; }
    if (!this.awake() && this.wakeAt === Infinity) this.wakeAt = t0 + this.wakes;
    const ready = this.awake() ? t0 : Math.max(t0, this.wakeAt);
    const answered = t0 + (ready <= t0 && this.awake() ? 0 : Math.max(1, Math.ceil((ready - t0) / 1000)) * 1000);
    if (answered - t0 >= limit) { await this.clock.wait(limit); return { ok: false, code: 'timeout', message: '' }; }
    await this.clock.wait(answered - t0 + 8);
    this.lastTraffic = this.clock.now(); this.wakeAt = Infinity;
    if (this.clock.now() < this.busyUntil) { this.refused++; if (!this.refusesAtOnce) await this.clock.wait(limit - (this.clock.now() - t0)); return { ok: false, code: 'refused', message: '' }; }
    return { ok: true, ms: this.clock.now() - t0 };
  }
}

/* Un DOM juste assez grand pour les messages de la caisse. */
function makeDocument(onScript) {
  const byId = new Map();
  class El {
    constructor(tag) { this.tagName = String(tag).toUpperCase(); this.children = []; this.attrs = {}; this.style = { cssText: '' }; this.dataset = {}; this.listeners = {}; this._text = ''; this.parentNode = null; this.className = ''; this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false }; }
    set id(v) { this.attrs.id = v; byId.set(v, this); } get id() { return this.attrs.id || ''; }
    setAttribute(k, v) { if (k === 'id') { this.id = v; return; } this.attrs[k] = String(v); } getAttribute(k) { return this.attrs[k] ?? null; }
    appendChild(c) { c.parentNode = this; this.children.push(c); if (c.tagName === 'SCRIPT') onScript(c); return c; }
    remove() { if (this.parentNode) this.parentNode.removeChild(this); } removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parentNode = null; if (c.id && byId.get(c.id) === c) byId.delete(c.id); return c; }
    get isConnected() { return !!this.parentNode; }
    all() { return this.children.flatMap((c) => [c, ...c.all()]); }
    querySelector(sel) { const m = /^\[([\w-]+)\]$/.exec(sel); return (m && this.all().find((c) => m[1] in c.attrs)) || null; }
    querySelectorAll() { return []; }
    addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); } removeEventListener() {}
    click() { (this.listeners.click || []).forEach((fn) => fn({ target: this })); if (typeof this.onclick === 'function') this.onclick({ target: this }); }
    set textContent(v) { this._text = String(v); this.children = []; } get textContent() { return this._text + this.children.map((c) => c.textContent).join(' '); }
    set innerHTML(v) {
      this._text = ''; this.children = [];
      const open = [this];
      for (const [, close, tag, attrs, text] of String(v).matchAll(/<(\/?)([a-z][\w-]*)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*\/?>|([^<]+)/gi)) {
        const top = open[open.length - 1];
        if (text !== undefined) { const t = new El('#text'); t._text = text; t.parentNode = top; top.children.push(t); continue; }
        if (close) { if (open.length > 1) open.pop(); continue; }
        const el = new El(tag);
        for (const [, k, val] of attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) el.setAttribute(k, val ?? '');
        el.parentNode = top; top.children.push(el);
        if (!/^(br|img|input|hr)$/i.test(tag)) open.push(el);
      }
    }
  }
  const listeners = {};
  const doc = {
    hidden: false, visibilityState: 'visible', readyState: 'complete', title: 'Kiwi Caisse', scripts: [],
    createElement: (t) => new El(t), getElementById: (id) => byId.get(id) || null, querySelector: () => null, querySelectorAll: () => [],
    addEventListener(t, fn) { (listeners[t] ||= []).push(fn); }, removeEventListener() {},
    emit(t) { (listeners[t] || []).forEach((fn) => fn({ type: t })); },
  };
  doc.head = new El('head'); doc.body = new El('body'); doc.documentElement = new El('html');
  const stack = new El('div'); stack.id = 'toast-stack'; doc.body.appendChild(stack);
  return doc;
}

function fakeD1(db) {
  const stmt = (sql, args) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => { const r = db.prepare(sql).get(...(args || [])); return r === undefined ? null : r; },
    all: async () => ({ results: db.prepare(sql).all(...(args || [])) }),
    run: async () => { const r = db.prepare(sql).run(...(args || [])); return { meta: { changes: Number(r.changes) } }; },
  });
  return { prepare: (sql) => stmt(sql, []), batch: async (list) => { const out = []; for (const s of list) out.push(await s.run()); return out; } };
}
const route = (rel) => import(pathToFileURL(path.join(root, rel)).href);

/* Le vrai serveur du commerce « shop » : les vraies routes, schema.sql entier, l'horloge simulée. */
export async function makeServer(clock) {
  Date.now = () => clock.now();
  const db = new DatabaseSync(':memory:');
  db.exec(read('schema.sql'));
  db.prepare("INSERT INTO merchant_config (merchant, features, till_epoch, status, updated_ts) VALUES ('shop', '{}', 0, 'active', 0)").run();
  const env = { DB: fakeD1(db), AUTH_SECRET: 'test-secret-journey' };
  const routes = { '/api/print/jobs': await route('functions/api/print/jobs.js'), '/api/print/bridges': await route('functions/api/print/bridges.js'), '/api/store': await route('functions/api/store.js') };
  const cookie = 'kiwi_till=' + (await (await route('functions/auth/_lib.js')).tillToken(env.AUTH_SECRET, 'shop'));
  const waits = [];
  const ask = async (method, url, { body, bearer } = {}) => {
    const u = new URL(url, 'https://kiwi-os.com'), hit = routes[u.pathname];
    if (!hit) return null;
    const headers = new Headers({ 'Content-Type': 'application/json' });
    if (bearer) headers.set('Authorization', 'Bearer ' + bearer); else headers.set('Cookie', cookie);
    const request = new Request(u.href, { method, headers, body: body ? JSON.stringify(body) : undefined });
    clock.busy++;
    try {
      const res = await hit[method === 'POST' ? 'onRequestPost' : 'onRequestGet']({ request, env, waitUntil: (p) => waits.push(p) });
      return { status: res.status, body: await res.json() };
    } finally { clock.busy--; }
  };
  /* Une tablette avec l'appli du pont : elle vient chercher les bons, essaie l'imprimante, rend son verdict. */
  const pairBridge = async (printers) => {
    const code = (await ask('POST', '/api/print/bridges?merchant=shop', { body: { action: 'pair-code' } })).body.code;
    const bearer = (await ask('POST', '/api/print/bridges', { body: { action: 'redeem', code, name: 'tablette', platform: 'android', version: '1.0.11' } })).body.token;
    const tablet = { on: true };
    const turn = async () => {
      if (!tablet.on) { clock.setTimeout(turn, 1000); return; }
      const r = await ask('GET', '/api/print/jobs', { bearer });
      for (const j of r.body.jobs || []) {
        const p = Object.values(printers).find((x) => x.ip === j.target.ip), out = p.dead ? { ok: false } : await p.connect(8000);
        if (out.ok) p.paper.push({ at: clock.now(), out: clock.now(), kind: j.kind, text: Buffer.from(j.dataB64, 'base64').toString('latin1') });
        await ask('POST', '/api/print/jobs', { bearer, body: { action: 'ack', id: j.id, ok: out.ok, bytes: 9, error: out.ok ? '' : p.javaError || 'failed to connect to /' + j.target.ip } });
      }
      clock.setTimeout(turn, r.body.poll || 1000);
    };
    await turn();
    return tablet;
  };
  return { db, env, ask, pairBridge, answer: (call) => ask(call.method, call.url, { body: call.body }), settled: () => Promise.all(waits),
    hub: () => { const r = db.prepare("SELECT data FROM store_docs WHERE feature = 'printhub'").get(); return (r && JSON.parse(r.data).hub) || null; },
    tasks: () => db.prepare('SELECT title, detail, status FROM operator_tasks ORDER BY created_ts').all() };
}

/* `printers` : { caisse: Printer, cuisine: Printer, … } ; `stations` lie un poste à l'une d'elles.
   `localBridge` : { up } simule le pont installé sur le même ordinateur (127.0.0.1). */
export function bootNativeTill({ clock = makeClock(), printers, stations = {}, unbound = {}, native = true, id = 'term_test', localBridge = null, server, files } = {}) {
  const calls = [], toasts = [], events = [], shown = [];
  const byIp = Object.fromEntries([...Object.values(printers), ...Object.values(unbound)].map((p) => [p.ip, p]));
  const plugin = {
    async probe({ host, timeoutMs = 4000 }) {
      const p = byIp[host], at = clock.now();
      if (!p) { await clock.wait(timeoutMs); return { ok: false, code: 'timeout', message: '' }; }
      const r = await p.connect(timeoutMs);
      p.knocks.push({ at, ok: r.ok });
      return r;
    },
    async send({ host, data, timeoutMs = 4000 }) {
      const p = byIp[host];
      if (!p) { await clock.wait(timeoutMs); return { ok: false, code: 'timeout', message: '' }; }
      const at = clock.now(), r = await p.connect(timeoutMs);
      if (!r.ok) return r;
      p.busyUntil = clock.now() + p.prints;
      if (p.cutOnce) { p.cutOnce = false; return { ok: false, code: 'send-failed', message: '', uncertain: true }; }
      const bytes = Buffer.from(data, 'base64');
      p.paper.push({ at, out: clock.now(), text: bytes.toString('latin1'), bytes: bytes.length });
      return { ok: true, bytes: bytes.length, ms: clock.now() - at };
    },
    async scan() { await clock.wait(600); return { ok: true, hosts: Object.values(byIp).filter((p) => !p.dead && p.awake()).map((p) => ({ host: p.ip, ms: 5 })) }; },
    ledgerRead: () => Promise.resolve({ value: null }), ledgerWrite: () => Promise.resolve(),
  };
  const names = Object.keys(printers);
  const profiles = names.filter((n) => n !== 'caisse').map((n) => ({ id: 'p-' + n, name: n[0].toUpperCase() + n.slice(1), type: 'ip', ip: printers[n].ip, port: 9100, paper: '80' }))
    .concat(Object.keys(unbound).map((n) => ({ id: 'p-' + n, name: n, type: 'ip', ip: unbound[n].ip, port: 9100, paper: '80' })));
  const bindings = Object.fromEntries(Object.entries(stations).map(([st, n]) => [st, 'p-' + n]));
  const store = new Map([
    ['kiwiPrinterCfg', JSON.stringify({ ip: printers.caisse.ip, port: 9100, paper: '80' })],
    ['kiwiStationPrinters:shop', JSON.stringify({ profiles, bindings })], ['kiwiStationPrinters', JSON.stringify({ profiles, bindings })],
    ['kiwiPaired', '1'], ['kiwiLiveMerchant', 'shop'], ['kiwi:caisse:terminal-id:v1', id],
  ]);
  const json = (body, status = 200) => ({ ok: status < 400, status, headers: { get: () => null }, json: () => Promise.resolve(body), text: () => Promise.resolve(JSON.stringify(body)) });
  const fetch = async (url, opts = {}) => {
    url = String(url);
    const call = { at: clock.now(), url, method: opts.method || 'GET', body: opts.body ? JSON.parse(opts.body) : null };
    calls.push(call);
    if (/^http:\/\/127\.0\.0\.1/.test(url)) {
      if (!localBridge || !localBridge.up || !/^http:\/\/127\.0\.0\.1:9110\//.test(url)) throw new TypeError('Failed to fetch');
      if (/\/kiwi\/ping$/.test(url)) return json({ ok: true, name: 'kiwi-printer-bridge', version: '1.4.8', capability: 'kbc_' + 'a'.repeat(64) });
      if (/\/kiwi\/print$/.test(url)) {
        const p = byIp[call.body.printerIp], r = await p.connect(8000), bytes = Buffer.from(call.body.dataB64, 'base64');
        if (r.ok) p.paper.push({ at: call.at, out: clock.now(), text: bytes.toString('latin1'), bytes: bytes.length });
        return json(r.ok ? { ok: true, bytes: bytes.length } : { ok: false, error: r.code });
      }
      return json({ ok: true });
    }
    await clock.wait(120);
    const answer = server && await server(call);
    if (answer) return json(answer.body, answer.status || 200);
    if (/\/api\/print\/jobs/.test(url) && call.method === 'POST') return json({ ok: false, error: 'relay-offline' }, 409);
    if (/\/api\/print\/jobs/.test(url)) return json({ ok: true, jobs: [] });
    if (/\/api\/print\/bridges/.test(url)) return json({ ok: true, online: false, bridges: [] });
    return json({ ok: false }, 404);
  };
  /* Un appareil verrouillé ou passé à une autre appli : ses minuteurs attendent son réveil. */
  let asleep = false;
  const held = new Map(), later = (fn) => (...a) => { if (asleep) held.set(fn, a); else fn(...a); };
  const listeners = {};
  const RealDate = Date;
  class FakeDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(clock.now()); } static now() { return clock.now(); } }
  let ctx;
  const document = makeDocument((script) => {
    const m = /^\/(assets\/printer-health\.js)/.exec(String(script.src || '').replace(/^https:\/\/kiwi-os\.com/, ''));
    if (m) vm.runInContext(read(m[1]), ctx, { filename: m[1] });
    if (typeof script.onload === 'function') script.onload();
  });
  ctx = {
    console, Promise, JSON, Math, Object, Array, String, Number, Boolean, RegExp, Error, TypeError, Map, Set, Uint8Array, ArrayBuffer, DataView, TextEncoder, TextDecoder,
    AbortController, Symbol, isFinite, isNaN, parseInt, parseFloat, encodeURIComponent, decodeURIComponent, URLSearchParams, Intl,
    Date: FakeDate, setTimeout: (fn, ms, ...a) => clock.setTimeout(later(fn), ms, ...a), clearTimeout: clock.clearTimeout, setInterval: (fn, ms) => clock.setInterval(later(fn), ms), clearInterval: clock.clearTimeout,
    btoa: (s) => Buffer.from(s, 'latin1').toString('base64'), atob: (s) => Buffer.from(s, 'base64').toString('latin1'),
    localStorage: { get length() { return store.size; }, key: (i) => [...store.keys()][i] ?? null, getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    fetch, navigator: { onLine: true, language: 'fr' }, location: { origin: 'https://kiwi-os.com', href: 'https://kiwi-os.com/kiwi-caisse.html', pathname: '/kiwi-caisse.html', search: '' }, document,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } }, Event: class { constructor(type) { this.type = type; } },
    addEventListener(t, fn) { (listeners[t] ||= []).push(fn); }, removeEventListener() {},
    dispatchEvent(e) { events.push({ at: clock.now(), type: e.type, detail: e.detail }); (listeners[e.type] || []).forEach((fn) => fn(e)); return true; },
    KiwiKitchenRelay: { merchant: () => 'shop' }, KiwiPoll: { mode: () => 'live' },
    __deadline: () => Promise.resolve({ deadlineFetch: (url, init) => fetch(url, init) }),
    KiwiCaisseToast: (title, ms, kind, desc) => { toasts.push({ at: clock.now(), title: String(title), desc: String(desc || '') }); },
  };
  if (native) ctx.Capacitor = { isNativePlatform: () => true, isPluginAvailable: () => true, Plugins: { KiwiPrinterSocket: plugin } };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  const stack = document.getElementById('toast-stack'), put = stack.appendChild.bind(stack);
  stack.appendChild = (el) => { shown.push(el.textContent); return put(el); };   // gardé : ces messages partent seuls après 4,5 s
  for (const f of files || ['assets/escpos.js', 'assets/printer/transports.js', 'assets/printer-bridge.js', 'assets/kitchen-print-queue.js']) vm.runInContext(read(f), ctx, { filename: f });
  const slip = (station, n) => ({ id: 'ord-' + n + ':' + station, station, createdAt: clock.now(), payload: { title: station.toUpperCase(), station, table: 'Table ' + n, order: '#' + n, time: '12:00', items: [{ qty: 1, name: 'PLAT ' + n }] } });
  return {
    clock, ctx, calls, toasts, events, store, document, plugin,
    Q: ctx.KiwiKitchenPrint, P: ctx.KiwiPrinter, health: () => ctx.KiwiPrinterHealth,
    relayTickets: () => calls.filter((c) => /\/api\/print\/jobs/.test(c.url) && c.method === 'POST' && c.body && c.body.kind !== 'wake' && c.body.kind !== 'probe'),
    order: (station, n) => ctx.KiwiKitchenPrint.enqueue([slip(station, n)]),
    begin: () => ctx.dispatchEvent(new ctx.CustomEvent('kiwi:sale-activity', {})),
    hide(v) { document.hidden = v; document.visibilityState = v ? 'hidden' : 'visible'; document.emit('visibilitychange'); },
    sleep() { this.hide(true); asleep = true; },
    wake() { asleep = false; const list = [...held]; held.clear(); list.forEach(([fn, a]) => fn(...a)); this.hide(false); },
    slip: (station, n) => slip(station, n),
    relayBanner: () => document.body.all().filter((e) => e.className === 'kiwi-printer-alert').map((e) => e.textContent).join(' | '),
    said: () => [...toasts.map((x) => x.title + ' ' + x.desc), ...shown].join(' | '),
    alert: () => { const el = document.getElementById('caisse-printer-health'); return el ? el.textContent : ''; },
  };
}
