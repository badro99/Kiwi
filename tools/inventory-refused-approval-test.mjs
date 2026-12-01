#!/usr/bin/env node
/* Kiwi · stock refusé à la caisse, solde initial avant la première synchro
 * (tools/inventory-refused-approval-test.mjs)
 *
 * 1er décembre 2026. Trois trous dans le registre de stock :
 *   A. Une perte ou une réception saisie au comptoir sans code responsable est
 *      refusée par le serveur (reason-forbidden) et restait sur la tablette,
 *      hors du stock central, sans que personne ne le voie. Le registre la
 *      rend maintenant (refused()), l'annonce (kiwi-inventory-refused), et
 *      l'envoie avec la capacité signée qu'un code responsable vérifié par
 *      /api/pin/verify a délivrée (approveRefused). Jamais de code ici.
 *   B. Le serveur rend au patron les lignes refusées que les caisses ont
 *      rapportées à leur battement (GET ?view=refused), sans celles qui ont
 *      atterri depuis, et refuse cette lecture à une caisse.
 *   C. ledgerOpeningFor écrivait un solde initial avant la première synchro :
 *      horodaté maintenant, il masquait celui du serveur et revenait en 409.
 *      Le registre sait maintenant s'il a déjà synchronisé (synced()), garde
 *      l'id d'un solde initial fondu par le compactage, et la version serveur
 *      d'une ligne remplace la copie locale refusée ou encore en file.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
console.log('■ Stock refusé en caisse, autorisation et solde initial (tools/inventory-refused-approval-test.mjs)');
let pass = 0, fail = 0;
function ok(cond, name, detail) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (detail ? ' · ' + detail : '')); }
}

const AUTOMATIC = new Set(['sale', 'sale-reversal', 'opening', 'return']);
function makeServer() {
  const stored = new Map();
  const srv = { stored, pulls: [], posts: [] };
  const res = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
  srv.fetch = async (url, opts = {}) => {
    if (!opts.method || opts.method === 'GET') {
      const movements = srv.pulls.splice(0);
      return res(200, { movements, cursor: movements.length ? 10 : 0, more: false });
    }
    const body = JSON.parse(opts.body);
    srv.posts.push(body);
    const discretionary = body.movements.filter((m) => !AUTOMATIC.has(m.reason));
    if (discretionary.length && body.approval !== 'signed-proof:' + discretionary.map((m) => m.id).sort().join(',')) {
      return res(403, { error: 'reason-forbidden' });
    }
    for (const m of body.movements) {
      const prior = stored.get(m.id);
      if (prior && (prior.qty !== m.qty || prior.occurredTs !== m.occurredTs)) return res(409, { error: 'id-conflict', ids: [m.id] });
    }
    const accepted = body.movements.map((m) => { stored.set(m.id, m); return { id: m.id, cursor: stored.size }; });
    return res(200, { ok: true, accepted });
  };
  return srv;
}
function till(srv) {
  const memory = new Map();
  const localStorage = {
    getItem: (k) => (memory.has(k) ? memory.get(k) : null),
    setItem: (k, v) => memory.set(k, String(v)),
    removeItem: (k) => memory.delete(k),
  };
  const events = [], timers = [];
  class CustomEvent { constructor(type, init) { this.type = type; this.detail = init && init.detail; } }
  const window = {
    localStorage, KiwiEnv: { isReal: () => true },
    KiwiCloudDoc: { currentSlug: () => 'test-resto' },
    addEventListener() {}, dispatchEvent: (e) => events.push(e),
  };
  window.window = window;
  const ctx = vm.createContext({
    window, localStorage, navigator: { onLine: true }, crypto: globalThis.crypto, fetch: srv.fetch, CustomEvent,
    console, Date, Math, JSON, Map, Set, Promise, Number, String, Array, Object, Error,
    setTimeout(fn) { timers.push(fn); return timers.length; }, setInterval() { return 0; }, clearTimeout() {},
  });
  vm.runInContext(read('assets/inventory-ledger.js'), ctx, { filename: 'inventory-ledger.js' });
  const flush = () => { const fns = timers.splice(0); fns.forEach((fn) => { try { fn(); } catch (_) {} }); };
  return { I: window.KiwiInventory, memory, events, flush };
}

/* A · une perte refusée est rendue, annoncée, puis autorisée avec la capacité signée */
{
  const srv = makeServer();
  const { I, events, flush } = till(srv);
  I.add({ id: 'loss-1', itemId: 'tomate', qty: -2, reason: 'loss', refType: 'loss', refId: 'L-1', note: 'Casse', occurredTs: 1790800000000 });
  I.add({ id: 'sale-1', itemId: 'penne', qty: -1, reason: 'sale', refType: 'sale', refId: 'T-1', occurredTs: 1790800000001 });
  await I.sync();
  ok(srv.stored.has('sale-1') && !srv.stored.has('loss-1'), 'la vente passe, la perte sans code est refusée');
  const refused = I.refused();
  ok(refused.length === 1 && refused[0].id === 'loss-1' && refused[0].why === 'reason-forbidden', 'refused() rend la ligne refusée et pourquoi', JSON.stringify(refused));
  flush();
  const ev = events.find((e) => e.type === 'kiwi-inventory-refused');
  ok(!!ev && ev.detail.ids.includes('loss-1') && ev.detail.why === 'reason-forbidden', 'kiwi-inventory-refused annonce la ligne à la caisse');
  ok(I.balance('tomate') === -2, 'la ligne refusée compte toujours au stock local');
  const none = await I.approveRefused('');
  ok(!none.ok && none.reason === 'non-autorise', 'sans capacité, rien ne part');
  const wrong = await I.approveRefused('signed-proof:other-id');
  ok(!wrong.ok && wrong.reason === 'reason-forbidden' && I.refused().length === 1, 'une capacité qui ne couvre pas ces ids est refusée, la ligne reste à autoriser');
  const good = await I.approveRefused('signed-proof:loss-1', ['loss-1']);
  ok(good.ok && good.accepted === 1 && srv.stored.has('loss-1'), 'avec la capacité signée, la perte atteint le serveur');
  ok(I.refused().length === 0 && I.status().refused === 0, 'la ligne autorisée sort de la liste et du battement');
  const sent = srv.posts[srv.posts.length - 1].movements[0];
  ok(!('blocked' in sent) && !('refused' in sent) && !('cursor' in sent), 'la ligne renvoyée ne porte pas ses marques locales');
  const approvalCode = read('assets/inventory-ledger.js').split('function refused()')[1].split('function startBackgroundSync')[0].replace(/\/\*[\s\S]*?\*\//g, '');
  ok(!/pin|password|verify/i.test(approvalCode), 'aucun code n\'est lu, envoyé ni comparé dans le registre : seule la capacité signée part');
}

/* C1 · synced() n'est vrai qu'après une synchro complète */
{
  const srv = makeServer();
  const { I } = till(srv);
  ok(I.synced() === false, 'un registre neuf ne se dit pas synchronisé');
  await I.sync();
  ok(I.synced() === true, 'après push + pull, synced() est vrai');
}

/* C2 · la version serveur remplace une copie locale refusée sur 409 */
{
  const srv = makeServer();
  const { I } = till(srv);
  const id = I.ensureOpening('farine', 7, { occurredTs: 1790800009999 }).id;
  srv.stored.set(id, { id, qty: 12, occurredTs: 1790800000000 });
  await I.sync();
  ok(I.refused().some((r) => r.id === id), 'le solde initial local, différent du serveur, est mis de côté (409)');
  srv.pulls.push({ id, itemId: 'farine', qty: 12, reason: 'opening', refType: 'opening', refId: 'farine', occurredTs: 1790800000000, locationId: 'principal', cursor: 3 });
  await I.sync();
  ok(I.balance('farine') === 12, 'la ligne du serveur remplace la copie locale (12, pas 7)', `balance ${I.balance('farine')}`);
  ok(I.refused().length === 0, 'la ligne remplacée n\'est plus « refusée »');
}

/* C3 · un solde initial fondu par le compactage n'est jamais réécrit */
{
  const srv = makeServer();
  const { I } = till(srv);
  const first = I.ensureOpening('huile', 5, { occurredTs: 1790700000000 });
  await I.sync();
  const rows = [];
  for (let i = 0; i < 6100; i++) rows.push({ id: 'old-' + i, itemId: 'sel', qty: -0.001, reason: 'sale', refType: 'sale', refId: 'T' + i, occurredTs: 1790700000001 + i, cursor: 100 + i });
  I.acknowledge(rows);
  ok(I.history('huile').length === 0 && I.balance('huile') === 5, 'le solde initial acquitté est fondu dans la base, le solde reste 5');
  const again = I.ensureOpening('huile', 5);
  ok(again === null && I.balance('huile') === 5 && I.pending() === 0, 'ensureOpening ne réécrit pas un solde initial fondu (pas de double, pas de 409)', `balance ${I.balance('huile')}, again ${JSON.stringify(again)}`);
  ok(!!first, 'le premier solde initial a bien été écrit');
}

/* C4 · ledgerOpeningFor n'écrit rien avant la première synchro */
{
  const src = read('assets/stock/state.js');
  const fn = src.slice(src.indexOf('function ledgerOpeningFor'), src.indexOf('function moveStock'));
  const guard = fn.indexOf('L.synced()'), seed = fn.indexOf('L.ensureOpening(');
  ok(guard > 0 && seed > guard && /return \(L\.history\?\.\([^)]*\) \|\| \[\]\)\.length \? L\.balance/.test(fn), 'ledgerOpeningFor rend le solde hérité, sans écrire de solde initial, tant que le registre n\'a pas synchronisé');
}

/* B · GET ?view=refused : le patron voit les refus rapportés, la caisse non */
{
  let DatabaseSync = null;
  try { ({ DatabaseSync } = await import('node:sqlite')); } catch (_) {}
  if (!DatabaseSync) ok(false, 'node:sqlite indisponible');
  else {
    const db = new DatabaseSync(':memory:');
    const merchant = 'resto-test';
    db.exec(`CREATE TABLE operational_commands (id TEXT, merchant TEXT, domain TEXT, action TEXT, payload TEXT, updated_ts INTEGER);
      CREATE TABLE inventory_movements (id TEXT PRIMARY KEY, merchant TEXT NOT NULL, item_id TEXT NOT NULL, variant_id TEXT NOT NULL DEFAULT '',
        location_id TEXT NOT NULL DEFAULT 'principal', qty_milli INTEGER NOT NULL, reason TEXT NOT NULL, unit_cost_cents INTEGER,
        currency TEXT NOT NULL DEFAULT 'MAD', ref_type TEXT NOT NULL DEFAULT '', ref_id TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
        actor TEXT NOT NULL DEFAULT '', occurred_ts INTEGER NOT NULL, srv_ts INTEGER NOT NULL, reversal_of TEXT NOT NULL DEFAULT '',
        meta TEXT NOT NULL DEFAULT '', created_ts INTEGER NOT NULL);
      CREATE TABLE inventory_sync_sequences (merchant TEXT PRIMARY KEY, last_ts INTEGER NOT NULL);
      CREATE TABLE accounts (id TEXT PRIMARY KEY, email TEXT NOT NULL, business TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', session_epoch INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE merchant_config (merchant TEXT PRIMARY KEY, features TEXT NOT NULL DEFAULT '{}', type TEXT, account_id TEXT, name TEXT, status TEXT, till_epoch INTEGER NOT NULL DEFAULT 0);
      INSERT INTO accounts VALUES ('${merchant}', 'resto@kiwi-os.com', '${merchant}', 'active', 0);
      INSERT INTO merchant_config VALUES ('${merchant}', '{}', 'restaurant', '${merchant}', 'Resto Test', 'active', 7);`);
    const D1 = {
      prepare: (sql) => {
        const stmt = (args) => ({
          bind: (...a) => stmt(a),
          first: async () => db.prepare(sql).get(...args) ?? null,
          all: async () => ({ results: db.prepare(sql).all(...args) }),
          run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
        });
        return stmt([]);
      },
      batch: async (list) => Promise.all(list.map((s) => s.run())),
      exec: async (sql) => db.exec(sql),
    };
    const AUTH_SECRET = 'test-secret-refused-view';
    const lib = await import(pathToFileURL(path.join(root, 'functions/auth/_lib.js')).href);
    const route = await import(pathToFileURL(path.join(root, 'functions/api/inventory/movements.js')).href);
    const env = { DB: D1, AUTH_SECRET };
    const beat = (id, at, ts, payload) => db.prepare(`INSERT INTO operational_commands VALUES (?, ?, 'device', 'heartbeat', ?, ?)`).run(id, merchant, JSON.stringify(payload), ts);
    const now = Date.now();
    beat('b1', now - 60000, now - 60000, { deviceId: 'till-1', label: 'Caisse 1', at: now - 60000, stock: { refusedEntries: [
      { id: 'loss-a', itemId: 'tomate', qty: -2, reason: 'loss', why: 'reason-forbidden', ts: now - 70000 },
      { id: 'rcpt-b', itemId: 'farine', qty: 10, reason: 'receipt', why: 'reason-forbidden', ts: now - 80000 },
    ] } });
    beat('b0', now - 600000, now - 600000, { deviceId: 'till-1', at: now - 600000, stock: { refusedEntries: [{ id: 'stale', itemId: 'x', qty: -1, reason: 'loss', ts: 1 }] } });
    const call = async (cookie) => {
      const h = new Headers(); if (cookie) h.set('Cookie', cookie);
      const res = await route.onRequestGet({ request: new Request(`https://kiwi-os.com/api/inventory/movements?merchant=${merchant}&view=refused`, { headers: h }), env });
      let j = null; try { j = await res.json(); } catch (_) {}
      return { status: res.status, j };
    };
    const owner = lib.SESS_COOKIE + '=' + (await lib.makeSession(merchant, AUTH_SECRET));
    const first = await call(owner);
    ok(first.status === 200 && Array.isArray(first.j.refused), 'le propriétaire lit la vue des refus', JSON.stringify(first));
    if (first.status === 200) {
      ok(first.j.refused.map((r) => r.id).sort().join(',') === 'loss-a,rcpt-b', 'seul le dernier battement de chaque caisse compte', JSON.stringify(first.j.refused));
      ok(first.j.refused[0].label === 'Caisse 1' && first.j.refused.every((r) => !('pin' in r)), 'chaque ligne nomme sa caisse');
      db.prepare(`INSERT INTO inventory_movements (id, merchant, item_id, qty_milli, reason, occurred_ts, srv_ts, created_ts) VALUES ('loss-a', ?, 'tomate', -2000, 'loss', ?, ?, ?)`).run(merchant, now - 70000, now, now);
      const after = await call(owner);
      ok(after.j && after.j.refused.map((r) => r.id).join(',') === 'rcpt-b', 'une ligne autorisée depuis (dans D1) sort de la vue', JSON.stringify(after.j));
    }
    const tillCookie = 'kiwi_till=' + (await lib.tillToken(AUTH_SECRET, merchant, 7));
    const asTill = await call(tillCookie);
    ok(asTill.status === 403, 'une caisse appairée ne lit pas la vue des refus', `status ${asTill.status}`);
  }
}

console.log(`\n${fail ? '✗' : '✓'} ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
