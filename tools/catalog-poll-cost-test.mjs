#!/usr/bin/env node
/* Kiwi · ce que coûte un gros catalogue à la caisse (La Maison en Vogue, 4 déc. 2026).
 *
 * Vogue : 3 051 articles, 2,8 Mo de JSON, un vieil iPad au comptoir, « la caisse
 * est très lente ». Mesuré sur leur catalogue réel, processeur ralenti 6 fois :
 *   · la caisse relisait le catalogue ENTIER toutes les 20 s (2,8 Mo téléchargés,
 *     analysés, et 6 parts lues dans D1), même quand rien n'avait bougé ;
 *   · chaque ligne d'une vente réécrivait tout le catalogue (stockage rapide,
 *     IndexedDB, envoi), et chaque écriture resérialisait 2,8 Mo juste pour
 *     savoir s'il fallait découper.
 * Ce test tient les trois corrections :
 *   1 · GET /api/catalog?have=N répond « same » sans le document (ni les parts)
 *       quand la révision N est la bonne, et le document entier sinon ;
 *   2 · la relecture périodique de la caisse envoie sa révision, garde sa copie
 *       sur « same », et fusionne toujours une vraie nouvelle révision ;
 *   3 · un catalogue déjà mesuré très au-dessus du seuil n'est plus resérialisé
 *       en entier à chaque écriture ; une vente maison n'écrit qu'une fois. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { onRequestPost as catalogPost, onRequestGet as catalogGet } from '../functions/api/catalog.js';
import { makeSession, SESS_COOKIE } from '../functions/auth/_lib.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0;
const ok = (v, m) => { if (!v) { console.error('  ✗ ' + m); process.exitCode = 1; } else { pass++; console.log('  ✓ ' + m); } };
const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

function bigDoc(n = 3100, stocked = 500) {
  const at = 1795000000000, pad = 'Plat à servir « Fès » '.repeat(12);
  const products = [], variants = [];
  for (let i = 0; i < n; i++) {
    products.push({ id: 'p' + i, name: 'SCN.' + i + ' ' + pad, categoryId: null, priceMAD: 100 + (i % 900), createdAt: at + i, metaAt: at + i });
    const stock = i < stocked ? 4 : 0;
    variants.push({ id: 'v' + i, productId: 'p' + i, colorId: 'sans_couleur', size: 'TU', stock, base: stock, baseAt: at, metaAt: at + i,
      barcodes: [{ code: String(1000000000 + i), type: 'imported', sym: 'numeric', primary: true, at: at + i }] });
  }
  return { v: 1, categories: [], products, variants, seq: n * 2 + 1, removed: {}, moves: [] };
}

/* ── 1 · le serveur ─────────────────────────────────────────────────────── */
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(src('schema.sql'));
const MERCHANT = 'vogue-like-shop';
sqlite.prepare("INSERT INTO accounts(id,email,business,salt,hash,created_ts,status) VALUES('poll-owner','owner@example.test','Poll','s','h',?,'active')").run(Date.now());
sqlite.prepare("INSERT INTO merchant_config(merchant,account_id,features,name,type,status,till_epoch,updated_ts) VALUES(?,'poll-owner','{}','Poll','maison','active',0,?)").run(MERCHANT, Date.now());
const seen = [];
const DB = {
  prepare(query) {
    seen.push(query); let args = [];
    const s = { bind(...v) { args = v; return s; }, first: () => sqlite.prepare(query).get(...args) || null,
      all: () => ({ results: sqlite.prepare(query).all(...args) }),
      run() { const r = sqlite.prepare(query).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; } };
    return s;
  },
  batch(list) { sqlite.exec('BEGIN'); try { const r = list.map((x) => x.run()); sqlite.exec('COMMIT'); return r; } catch (e) { sqlite.exec('ROLLBACK'); throw e; } },
};
const env = { DB, AUTH_SECRET: 'fake-poll-cost-secret' };
const cookie = `${SESS_COOKIE}=${await makeSession('poll-owner', env.AUTH_SECRET)}`;
const get = async (q) => {
  const res = await catalogGet({ request: new Request('https://kiwi.test/api/catalog?merchant=' + MERCHANT + (q || ''), { headers: { Cookie: cookie } }), env });
  const text = await res.text();
  return { status: res.status, bytes: text.length, body: JSON.parse(text) };
};
const big = bigDoc();
const put = await catalogPost({ request: new Request('https://kiwi.test/api/catalog', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' },
  body: JSON.stringify({ merchant: MERCHANT, baseRev: 0, data: big }) }), env, waitUntil() {} });
const rev = (await put.json()).rev;
ok(put.status === 200 && rev >= 1 && sqlite.prepare('SELECT count(*) n FROM catalog_parts WHERE merchant = ?').get(MERCHANT).n >= 2,
  `un catalogue de ${big.products.length} articles est rangé en parts (rev ${rev})`);
let g = await get();
ok(g.body.data && g.body.data.products.length === big.products.length && g.bytes > 1_500_000, `sans « have », le document entier revient (${(g.bytes / 1e6).toFixed(1)} Mo)`);
seen.length = 0;
g = await get('&have=' + rev);
ok(g.status === 200 && g.body.same === true && g.body.rev === rev && !('data' in g.body), '« have » = la révision serveur : réponse « same », sans document');
ok(g.bytes < 400, `réponse « same » minuscule (${g.bytes} octets)`);
ok(!seen.some((q) => /catalog_parts/.test(q)), '« same » ne lit aucune part dans D1');
g = await get('&have=' + (rev - 1));
ok(g.body.data && g.body.data.products.length === big.products.length && !g.body.same, 'une révision périmée reçoit le document entier');
g = await get('&have=abc');
ok(g.body.data && !g.body.same, 'un « have » illisible est ignoré');
const empty = await catalogGet({ request: new Request('https://kiwi.test/api/catalog?merchant=other-shop&have=0', { headers: { Cookie: cookie } }), env });
ok(empty.status === 401 || !(await empty.json()).same, 'un autre magasin ne reçoit jamais « same »');

/* ── 2 · la caisse ──────────────────────────────────────────────────────── */
const tick = () => new Promise((r) => setTimeout(r, 2));
async function settle(n = 60) { for (let i = 0; i < n; i++) await tick(); }
function idbShim() {
  const docs = new Map();
  return { docs, open() {
    const request = {};
    setTimeout(() => {
      request.result = { createObjectStore() {}, transaction() {
        const tx = {}, changes = []; let pending = 0;
        const finish = () => setTimeout(() => { if (pending) return; changes.forEach((fn) => fn()); tx.oncomplete?.(); }, 1);
        const op = (fn) => { const r = {}; pending++; setTimeout(() => { r.result = fn(); r.onsuccess?.(); pending--; finish(); }, 0); return r; };
        tx.objectStore = () => ({ get: (k) => op(() => structuredClone(docs.get(k))), put: (v, k) => op(() => { const c = structuredClone(v); changes.push(() => docs.set(k, c)); }),
          delete: (k) => op(() => { changes.push(() => docs.delete(k)); }) });
        return tx;
      } };
      request.onupgradeneeded?.(); request.onsuccess?.();
    }, 0);
    return request;
  } };
}
function storage() {
  const data = new Map(), writes = [];
  return { data, writes, getItem: (k) => (data.has(k) ? data.get(k) : null), setItem(k, v) { writes.push(k); data.set(k, String(v)); }, removeItem: (k) => data.delete(k) };
}
const helper = src('assets/request-deadline.mjs').replace('export ', '');
const parts = src('assets/boutique-catalog-parts.js').replaceAll("import('./request-deadline.mjs')", 'Promise.resolve({ deadlineFetch })');
function browser({ idb, ls, fetch }) {
  const el = () => ({ style: {}, classList: { add() {}, remove() {} }, appendChild() {}, setAttribute() {} });
  const timers = [];
  const w = { indexedDB: idb, localStorage: ls, console, AbortController, __skew: 0, __timers: timers,
    document: { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: el, head: el(), body: el(), visibilityState: 'visible' },
    location: { href: 'https://kiwi.test/kiwi-caisse.html' },
    KiwiEnv: { isReal: () => true }, navigator: {}, addEventListener() {}, dispatchEvent() { return true; },
    CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } },
    setTimeout: (fn, ms) => setTimeout(fn, ms >= 2000 ? ms : Math.min(ms || 0, 3)), clearTimeout,
    setInterval: (fn) => { timers.push(fn); return timers.length; }, fetch };
  w.window = w; w.self = w;
  vm.createContext(w);
  vm.runInContext('const __now = Date.now; Date.now = () => __now() + globalThis.__skew; globalThis.__fullJson = 0; const __str = JSON.stringify; JSON.stringify = function (v) { if (v && Array.isArray(v.products) && v.products.length >= 3000) globalThis.__fullJson++; return __str.apply(JSON, arguments); };', w);
  vm.runInContext(src('assets/color-palette.js'), w);
  vm.runInContext(helper + '\n' + parts, w);
  vm.runInContext(src('assets/boutique-catalog-shelf.js'), w);
  vm.runInContext(src('assets/boutique-catalog.js'), w);
  return w;
}
const calls = [];
let serverRev = 7, serverDoc = bigDoc();
const fetch = (url, opts) => {
  const u = String(url); calls.push({ url: u, method: (opts && opts.method) || 'GET' });
  if ((opts && opts.method) === 'POST') { serverRev++; return Promise.resolve(new Response(JSON.stringify({ ok: true, rev: serverRev }), { status: 200 })); }
  const have = /[?&]have=(\d+)/.exec(u);
  const body = have && +have[1] === serverRev ? { merchant: 'vogue-like', rev: serverRev, same: true } : { merchant: 'vogue-like', rev: serverRev, data: serverDoc };
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
};
const idb = idbShim(), ls = storage();
const w = browser({ idb, ls, fetch });
const K = w.KiwiBoutiqueCatalog;
K.use('vogue-like');
await settle();
ok(K.listProducts().length === 3100 && calls.length === 1 && !/have=/.test(calls[0].url), 'premier contact : le catalogue entier, sans « have »');
const poll = async () => { w.__skew += 25000; w.__timers.forEach((fn) => fn()); await settle(); };
calls.length = 0;
await poll();
ok(calls.length === 1 && /[?&]have=7\b/.test(calls[0].url), `la relecture des 20 s envoie sa révision (${calls[0] && calls[0].url.split('?')[1]})`);
ok(K.listProducts().length === 3100 && K.cloudRev() === 7, '« same » : la copie locale reste entière, à la même révision');
serverRev = 8; serverDoc = JSON.parse(JSON.stringify(serverDoc)); serverDoc.variants[0].stock = 1; serverDoc.variants[0].base = 1; serverDoc.variants[0].baseAt += 5;
calls.length = 0;
await poll();
ok(calls.length >= 1 && K.cloudRev() === 8 && K.listVariants('p0')[0].stock === 1, 'une vraie nouvelle révision est toujours lue et fusionnée');

/* ── 3 · ce que coûte une écriture ──────────────────────────────────────── */
/* Avant : deux sérialisations complètes par écriture (la mesure, puis la copie
   pour IndexedDB). Après : la seule copie pour IndexedDB. */
w.__fullJson = 0;
K.adjustStock('v1', -1, 'vente');
ok(w.__fullJson === 1, `une écriture ne remesure pas le catalogue entier (${w.__fullJson} sérialisation complète, 2 avant)`);
await settle(5);
const KEY = 'kiwiBoutiqueCatalog:v1:vogue-like';
ls.writes.length = 0;
K.batch(() => { K.adjustStock('v3', -1, 'vente'); K.adjustStock('v4', -1, 'vente'); K.adjustStock('v5', -1, 'vente'); });
ok(ls.writes.filter((k) => k === KEY).length === 1, 'trois lignes dans batch() : une seule écriture locale');
const maison = src('assets/pos-maison.js');
const sale = maison.split('\n').find((l) => /sale\.lines\.forEach\(\(ln\) => persistStock\(ln\.pid, ln\.size, ln\.color, -\(ln\.units/.test(l)) || '';
ok(/bc\.batch\(outLines\)/.test(sale), 'la vente maison passe ses lignes dans KiwiBoutiqueCatalog.batch()');
const boutique = src('assets/pos-boutique.js').split('\n').find((l) => /sale\.lines\.forEach\(\(ln\) => persistStock\(ln\.pid, ln\.size, ln\.color, -ln\.qty, sale\.id, 'vente', true\)\)/.test(l)) || '';
const workspaces = src('assets/pos-workspaces.js') + src('assets/trade-workspace-schema.js');
ok(/bc\.batch\(outLines\)/.test(boutique) && /if\(c\.batch\)c\.batch\(go\)/.test(workspaces) && /once\(\(\) => parts\.forEach/.test(workspaces), 'la boutique et les caisses métier aussi : une vente = une écriture');
ok(src('assets/boutique-catalog-till.js') === src('assets/boutique-catalog-parts.js') + src('assets/boutique-catalog-shelf.js'), 'le paquet de la caisse est à jour');

console.log(process.exitCode ? `\n✗ catalog-poll-cost-test` : `\n✓ catalog-poll-cost-test green (${pass} checks)`);
