/* Banc commun : de vraies pages (les vrais modules de assets/ dans un contexte vm) devant la vraie
 * route /api/store, sur une base en mémoire. Sert aux suites qui vérifient qu'aucun écran n'efface
 * ce que le serveur garde (partial-copy-test, storage-full-edit-test, save-loss-log-test).
 * Aucun réseau, aucune boutique réelle. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { onRequestGet, onRequestPost } = await import('../functions/api/store.js');
const { makeSession, sessionCookie, tillToken } = await import('../functions/auth/_lib.js');
const SECRET = 'banc-copies-partielles-0123456789', SID = 'f'.repeat(32);
export const SHOP = 'banc-atlas';
/* Attend `ms`, puis la fin des requêtes en route : une machine chargée les rend plus tard, pas autrement. */
let inFlight = 0;
const tick = (ms) => new Promise((r) => setTimeout(r, ms));
export const settle = async (ms = 60) => { await tick(ms); for (let quiet = 0; quiet < 3;) { quiet = inFlight ? 0 : quiet + 1; await tick(10); } };

/* Une boutique et son serveur : `lock(true)` verrouille la session comme l'ouverture d'un tableau de bord. */
export async function shop(type = 'restaurant') {
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(path.join(root, 'schema.sql'), 'utf8'));
  const now = Date.now();
  const insert = (table, row) => {
    const keys = Object.keys(row);
    db.prepare(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`).run(...Object.values(row));
  };
  insert('accounts', { id: 'acc-1', email: 'banc@example.test', business: 'Banc Atlas', salt: 's', hash: 'h', created_ts: now, status: 'active' });
  insert('merchant_config', { merchant: SHOP, features: '{}', plan: 'pro', type, account_id: 'acc-1', name: 'Banc Atlas', status: 'active', updated_ts: now });
  const env = { AUTH_SECRET: SECRET, DB: {
    prepare(sql) {
      const st = db.prepare(sql);
      const bound = (...p) => ({
        async first() { return st.get(...p) ?? null; },
        async all() { return { results: st.all(...p) }; },
        async run() { return { success: true, meta: { changes: st.run(...p).changes } }; },
      });
      return { bind: bound, ...bound() };
    },
    async batch(list) { const out = []; for (const s of list) out.push(await (s.all && /^\s*SELECT/i.test(s.sql || '') ? s.all() : s.run())); return out; },
  } };
  const owner = sessionCookie(await makeSession('acc-1', SECRET, 0, SID)).split(';')[0];
  const till = `kiwi_till=${await tillToken(SECRET, SHOP)}`;
  const s = {
    db, env, owner, till, requests: [],
    lock(on) { db.exec('DELETE FROM session_locks'); if (on) insert('session_locks', { sid: SID, account_id: 'acc-1', locked_ts: now }); },
    put(feature, data, rev = 38) { db.prepare('DELETE FROM store_docs WHERE feature=?').run(feature); insert('store_docs', { merchant: SHOP, feature, data: JSON.stringify(data), rev, updated_ts: now }); },
    doc(feature) { const r = db.prepare('SELECT data FROM store_docs WHERE merchant=? AND feature=?').get(SHOP, feature); return r ? JSON.parse(r.data) : null; },
    rev(feature) { return db.prepare('SELECT rev FROM store_docs WHERE merchant=? AND feature=?').get(SHOP, feature)?.rev || 0; },
    async call(url, init = {}, cookie = owner) {
      const method = init.method || 'GET';
      inFlight++;
      try {
      const request = new Request('https://kiwi.test' + url, { method, headers: { ...(init.headers || {}), Cookie: cookie }, body: init.body });
      const res = await (method === 'GET' ? onRequestGet : onRequestPost)({ request, env });
      s.requests.push({ method, url, status: res.status, body: init.body ? JSON.parse(init.body) : null });
      return res;
      } finally { inFlight--; }
    },
    posts: (feature) => s.requests.filter((r) => r.method === 'POST' && r.body.feature === feature),
  };
  return s;
}

/* Un navigateur : `store` est son localStorage (repris d'une page à l'autre), `full()` dit si l'écriture déborde. */
export function page(server, { files, till = false, dashboard = true, locked = dashboard, store = new Map(), cookie, type = 'restaurant', full = () => false } = {}) {
  const on = Object.create(null), attrs = new Map(), nodes = [], toasts = [], observers = [];
  const listen = (t, fn, o) => { const l = on[t] = on[t] || []; const f = o && o.once ? (e) => { l.splice(l.indexOf(f), 1); fn(e); } : fn; l.push(f); };
  const el = () => {
    const a = new Map(), n = { style: {}, className: '', dataset: {}, children: [], classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
      setAttribute: (k, v) => a.set(k, v), getAttribute: (k) => a.get(k) ?? null, removeAttribute: (k) => a.delete(k), addEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
      appendChild: (c) => { n.children.push(c); nodes.push(c); c.parentNode = n; observers.slice().forEach((o) => o.target === n && o.fn([{ addedNodes: [c] }])); return c; }, append: (...c) => c.forEach(n.appendChild), remove: () => { const i = nodes.indexOf(n); if (i >= 0) nodes.splice(i, 1); if (n.parentNode) n.parentNode.children = n.parentNode.children.filter((c) => c !== n); } };
    return n;
  };
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { if (full(k, String(v), store)) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' }); store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); }, key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; },
  };
  const gate = { isConnected: true, style: { display: locked ? '' : 'none' } };
  const venue = { id: 'v1', slug: SHOP, name: 'Banc Atlas', custom: true, type, subtype: type };
  let offline = false;
  const window = {
    location: { search: '', href: 'https://kiwi.test/', protocol: 'https:', host: 'kiwi.test', pathname: '/' }, navigator: { onLine: true }, localStorage, sessionStorage: localStorage,
    addEventListener: listen, removeEventListener() {}, dispatchEvent(e) { (on[e.type] || []).slice().forEach((f) => f(e)); return true; },
    matchMedia: () => ({ matches: false, addEventListener() {} }), getComputedStyle: (e) => e.style, requestIdleCallback: (f) => setTimeout(f, 0), requestAnimationFrame: (f) => setTimeout(f, 0),
    MutationObserver: class { constructor(fn) { this.fn = fn; } observe(target) { this.target = target; observers.push(this); } disconnect() { const i = observers.indexOf(this); if (i >= 0) observers.splice(i, 1); } },
    KiwiEnv: { isReal: () => true }, KiwiI18n: { getLang: () => 'fr', apply() {} }, KiwiMe: {}, Kiwi: { handlers: {}, toast: (m, o) => toasts.push({ m, o }) },
    KiwiVenue: { isCustom: () => true, getCurrentVenueData: () => venue, getVenue: () => 'v1', getVenueData: () => null, slugOf: () => SHOP, subscribe() {}, list: () => [venue] },
    CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } }, Event: class { constructor(t) { this.type = t; this.preventDefault = () => { this.prevented = true; }; } },
    console: { log() {}, info() {}, warn() {}, error() {} }, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, queueMicrotask, Promise, Intl, URL, URLSearchParams, Headers, AbortController, crypto, structuredClone,
    fetch: async (url, init) => { if (offline || !/^\/api\/store/.test(url)) throw new Error('offline'); return server.call(url, init, cookie || (till && dashboard ? server.owner + '; ' + server.till : till ? server.till : server.owner)); },
  };
  window.document = {
    readyState: 'complete', visibilityState: 'visible', body: el(), head: el(), addEventListener: listen, dispatchEvent() {}, createElement: el,
    querySelector: (s) => (dashboard && /kiwi-lock/.test(s) ? gate : null), querySelectorAll: () => [], getElementById: (id) => nodes.find((n) => n.id === id) || null,
    documentElement: Object.assign(el(), { lang: 'fr', setAttribute: (k, v) => attrs.set(k, v), getAttribute: (k) => attrs.get(k) ?? null, removeAttribute: (k) => attrs.delete(k), hasAttribute: (k) => attrs.has(k) }),
  };
  window.window = window.self = window;
  vm.createContext(window);
  for (const f of [...(dashboard ? ['dashboard-startup-gate.js'] : []), 'cloud-doc.js', 'venue-store.js', ...files]) {
    vm.runInContext(fs.readFileSync(path.join(root, 'assets', f), 'utf8'), window, { filename: f });
  }
  return {
    window, store, nodes, toasts, attrs, fire: (t, detail) => { const e = new window.Event(t); e.detail = detail; window.dispatchEvent(e); return e; },
    offline(v) { offline = v; },
    unlock() { gate.style.display = 'none'; window.dispatchEvent(new window.Event('kiwi:dashboard-unlocked')); },
    show() { window.document.visibilityState = 'visible'; (on.visibilitychange || []).forEach((f) => f({})); },
  };
}

export function score(name) {
  let passed = 0, failed = 0;
  return {
    ok(cond, label) { if (cond) passed++; else { failed++; console.log('  ✗ ' + label); } },
    done() { console.log(`${name} · ${passed} ok, ${failed} échec(s)`); process.exit(failed ? 1 : 0); },
  };
}

/* Les documents que les modules de assets/ attachent eux-mêmes à cloud-doc.js. */
export function attachedFeatures() {
  const dir = path.join(root, 'assets'), found = new Set();
  for (const f of fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.js') && !/vendor/.test(f))) {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const m of text.matchAll(/(?:KiwiCloudDoc|\bC)\.attach\(\s*\{/g)) {
      const n = text.slice(m.index, m.index + 400).match(/\bfeature\s*:\s*(?:'([a-z-]+)'|FEATURE\b)/);
      if (n) found.add(n[1] || text.match(/FEATURE = '([a-z-]+)'/)[1]);
    }
  }
  return [...found];
}
