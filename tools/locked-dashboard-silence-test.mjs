/* Le tableau de bord verrouillé n'écrit rien, et un refus ne se dit qu'à celui qui vient de
 * modifier quelque chose (18 déc. 2026).
 *
 * « Modification refusée par le serveur » et « Codes de l'équipe non enregistrés » revenaient à
 * chaque ouverture, sans aucune saisie : derrière l'écran de code, la page remontait ses documents
 * et ses codes avec une session sans droits. Trois corrections avaient fait taire un message à la
 * fois. Ce test tient la cause : les vrais cloud-doc.js, merchant-config.js, dashboard-pwa.js et
 * dashboard-startup-gate.js dans une même page, un serveur qui refuse tant que c'est verrouillé. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, 'assets', f), 'utf8');
let passed = 0, failed = 0;
const ok = (c, l) => { if (c) passed++; else { failed++; console.log('  ✗ ' + l); } };
const settle = async (ms = 40) => { await new Promise((r) => setTimeout(r, ms)); };

/* lock: true = écran de code levé, false = déjà ouvert, null = pas un tableau de bord (la caisse). */
function page({ wizard = false, lock = true, server, refuse = 'forbidden-feature', tierAfter = 'owner', dirty = false, store = new Map() }) {
  const on = {}, toasts = [], posts = [], gets = [], attrs = new Set();
  const listen = (type, fn, o) => { const l = on[type] = on[type] || []; const f = o && o.once ? (e) => { l.splice(l.indexOf(f), 1); fn(e); } : fn; l.push(f); };
  const gate = { isConnected: true, style: { display: lock ? '' : 'none' } };
  let tier = lock ? 'locked' : tierAfter;
  const el = () => ({ classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, removeAttribute() {}, appendChild() {}, remove() {}, style: {}, addEventListener() {} });
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] || null, get length() { return store.size; },
  };
  const reply = (status, body) => ({ ok: status < 300, status, headers: { get: () => null }, json: async () => body, clone() { return this; } });
  const window = {
    location: { search: '', href: 'https://shop.test/dashboard', protocol: 'https:', host: 'shop.test' },
    addEventListener: listen, removeEventListener() {},
    dispatchEvent(e) { (on[e.type] || []).slice().forEach((f) => f(e)); return true; },
    matchMedia: () => ({ matches: false }), navigator: {}, sessionStorage: localStorage, localStorage,
    getComputedStyle: (e) => e.style, requestIdleCallback: (f) => setTimeout(f, 0),
    KiwiEnv: { isReal: () => true }, KiwiI18n: { getLang: () => 'fr' },
    KiwiVenue: { isCustom: () => true, getCurrentVenueData: () => ({ id: 'v1', slug: 'shop', name: 'Shop', custom: true }), getVenueData: () => null, slugOf: () => 'shop' },
    Kiwi: { toast: (msg, opts) => toasts.push({ msg, opts }) },
    document: {
      readyState: 'complete', visibilityState: 'visible', body: el(), head: el(), addEventListener: listen, dispatchEvent() {},
      querySelector: (s) => (wizard && /kob-root/.test(s) ? {} : lock !== null && /kiwi-lock/.test(s) ? gate : null), querySelectorAll: () => [], getElementById: () => null,
      createElement: el, documentElement: Object.assign(el(), { lang: 'fr', setAttribute: (k) => attrs.add(k), removeAttribute: (k) => attrs.delete(k), hasAttribute: (k) => attrs.has(k) }),
    },
    fetch: async (url, init = {}) => {
      if ((init.method || 'GET') === 'GET') { gets.push(String(url)); return reply(200, /api\/store/.test(url) ? { rev: server.rev, data: tier === 'owner' ? server.data : server.redacted, ...(tier === 'owner' ? {} : { redacted: true }) } : {}); }
      const body = JSON.parse(init.body); posts.push({ url: String(url), body, tier });
      if (tier === 'locked' || tier === 'staff') return reply(403, { error: /config/.test(url) ? 'tier' : refuse });
      if (/api\/store/.test(url)) { server.rev++; server.data = body.data; return reply(200, { ok: true, rev: server.rev }); }
      return reply(200, { ok: true, pins: [] });
    },
    CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } }, Event: class { constructor(t) { this.type = t; } },
    console: { log() {}, warn() {}, error() {} }, setTimeout, clearTimeout, Promise, JSON, Date, Math, URL, URLSearchParams, Headers, AbortController,
    Storage: class { getItem() {} },
  };
  window.window = window.self = window;
  if (dirty) store.set('kiwiDocDirty:v1:recipes:shop', 'old:1');
  vm.createContext(window);
  const files = lock === null ? ['cloud-doc.js', 'merchant-config.js'] : ['dashboard-startup-gate.js', 'dashboard-pwa.js', 'merchant-config.js', 'cloud-doc.js'];
  for (const f of files) vm.runInContext(read(f), window, { filename: f });
  let doc = { items: { tajine: 1, couscous: 1 } };
  const h = window.KiwiCloudDoc.attach({ feature: 'recipes', slug: () => 'shop', read: () => doc, write: (d) => { doc = d; },
    merge: (a, b) => ({ items: { ...(b && b.items), ...(a && a.items) } }), isEmpty: (d) => !d || !Object.keys(d.items || {}).length });
  return {
    h, toasts, posts, gets, store, server, window,
    edit: (name) => { doc = { items: { ...doc.items, [name]: 1 } }; h.push(0); },
    unlock: (as = tierAfter) => { tier = as; gate.style.display = 'none'; window.dispatchEvent(new window.Event('kiwi:dashboard-unlocked')); },
  };
}
const same = () => ({ rev: 4, data: { items: { tajine: 1, couscous: 1 } }, redacted: { items: {} } });
const behind = () => ({ rev: 4, data: { items: { tajine: 1 } }, redacted: { items: { tajine: 1 } } });
const pins = [{ memberId: 'm1', code: '4826', name: 'Test' }];

{ // 1. Le cas du propriétaire : une copie « modifiée » d'une autre visite, écran verrouillé.
  const p = page({ server: behind(), dirty: true });
  await p.h.bind(); p.h.push(0); p.window.KiwiConfig.syncPins(pins); p.window.KiwiConfig.syncPins(pins, { auto: true });
  await settle();
  p.window.document.visibilityState = 'visible';
  ok(p.posts.length === 0, 'verrouillé : aucune écriture ne part (' + p.posts.map((x) => x.url) + ')');
  ok(p.toasts.length === 0, 'verrouillé : aucun message');
  ok([...p.store.keys()].some((k) => k.startsWith('kiwiDocDirty:v1:recipes')), 'la modification reste marquée sur cet appareil');
  p.unlock(); await settle(60);
  const docs = p.posts.filter((x) => /store/.test(x.url));
  ok(docs.length === 1 && docs[0].tier === 'owner' && docs[0].body.data.items.couscous === 1, 'déverrouillé : la copie en attente part une fois, complète');
  ok(p.posts.filter((x) => /config/.test(x.url)).length === 1, 'déverrouillé : les codes partent une fois');
  ok(p.toasts.length === 0, 'déverrouillé : aucun message');
  ok(![...p.store.keys()].some((k) => k.startsWith('kiwiDocDirty:v1:recipes')), 'la marque tombe quand le serveur a accepté');
}
{ // 2. La lecture verrouillée est expurgée : elle ne doit pas fabriquer une écriture.
  const p = page({ server: same() });
  await p.h.bind(); await settle(); p.unlock(); await settle(60);
  ok(p.posts.length === 0 && p.toasts.length === 0, 'rien à dire au serveur : aucune écriture après le code (' + p.posts.length + ')');
}
{ // 3. Un code sans droit sur ce document : la reprise automatique se tait, une saisie se dit une fois.
  const p = page({ server: behind(), dirty: true, tierAfter: 'staff' });
  await p.h.bind(); await settle(); p.unlock('staff'); await settle(60);
  ok(p.toasts.length === 0 && p.posts.length === 0, 'document caché à cette session : rien ne part, aucun message');
  p.edit('harira'); await settle();
  ok(p.toasts.length === 1 && /^Fiches techniques · /.test(p.toasts[0].msg) && /gérant ou de propriétaire/.test(p.toasts[0].msg), 'une saisie refusée se dit, avec le nom du document et quoi faire');
  p.edit('briouate'); await settle();
  ok(p.toasts.length === 1, 'une seule fois');
  const again = page({ server: behind(), tierAfter: 'staff', store: p.store });
  await again.h.bind(); await settle(); again.unlock('staff'); await settle(60);
  ok(again.toasts.length === 0, 'et plus à l’ouverture suivante');
}
{ // 3 bis. Un serveur qui refuse sans avoir prévenu : la reprise automatique se tait quand même.
  const p = page({ lock: false, server: behind(), dirty: true, tierAfter: 'owner' });
  const real = p.window.fetch;
  p.window.fetch = async (u, i = {}) => (i.method === 'POST' ? { ok: false, status: 403, headers: { get: () => null }, json: async () => ({ error: 'forbidden-feature' }), clone() { return this; } } : real(u, i));
  await p.h.bind(); await settle(60);
  ok(p.toasts.length === 0, 'fusion automatique refusée : aucun message');
  p.edit('harira'); await settle();
  ok(p.toasts.length === 1, 'la saisie qui suit, elle, se dit');
}
{ // 3 ter. L'assistant d'installation s'ouvre par-dessus l'écran de code et attend la réponse des codes.
  const p = page({ server: behind(), wizard: true, refuse: 'tier' });
  let answered = false;
  p.window.KiwiConfig.syncPins(pins, { quiet: true }).then(() => { answered = true; });
  await settle();
  ok(answered && p.posts.some((x) => /config/.test(x.url)), 'l’assistant d’installation enregistre tout de suite, sans attendre un déverrouillage');
}
{ // 4. La caisse n'a pas de verrou de tableau de bord : rien ne change.
  const p = page({ lock: null, server: behind(), tierAfter: 'owner' });
  await p.h.bind(); await settle();
  ok(p.posts.length === 1, 'caisse : la fusion remonte tout de suite');
}
console.log(`locked-dashboard-silence-test · ${passed} ok, ${failed} échec(s)`);
process.exit(failed ? 1 : 0);
