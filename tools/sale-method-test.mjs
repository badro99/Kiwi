#!/usr/bin/env node
/* « Corriger le paiement » · functions/api/sale/method.js, la vraie route sur
 * le schéma complet (schema.sql) dans un SQLite en mémoire.
 *
 * 30 nov. 2026 : un ticket payé en espèces avait été encaissé « carte » ; rien
 * ne permettait de le corriger sans l'annuler et le refaire sous un autre
 * numéro. La route change le mode d'une vente à paiement unique, dans un lot
 * avec sa ligne d'audit, et refuse tout ce qui toucherait un autre livre.
 *
 * Les codes à quatre chiffres ci-dessous sont des valeurs de banc, inventées
 * pour ce fichier ; ils ne correspondent à aucun commerçant.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { onRequestPost, singlePart } = await import(pathToFileURL(path.join(ROOT, 'functions/api/sale/method.js')).href);
const { onRequestPost: cancelPost } = await import(pathToFileURL(path.join(ROOT, 'functions/api/sale/cancel.js')).href);
const { makeSession, SESS_COOKIE, TILL_COOKIE, tillToken } = await import(pathToFileURL(path.join(ROOT, 'functions/auth/_lib.js')).href);

const SECRET = 'sale-method-bench-secret-0123456';
const SHOP = 'boutique-mode-banc';
const OTHER = 'boutique-voisine-banc';
const CODES = { manager: '6214', caisse: '6215', voisin: '6217' };
const H = 3600000;
let checks = 0;
const check = (yes, msg) => { assert.ok(yes, msg); checks++; console.log('  ✓ ' + msg); };

const SCHEMA_SQL = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
// A Node without DatabaseSync.serialize (24.15) replays schema.sql for each world: same database, a little slower.
const SCHEMA = typeof DatabaseSync.prototype.serialize === 'function'
  ? (() => { const s = new DatabaseSync(':memory:'); s.exec(SCHEMA_SQL); return s.serialize(); })() : null;

function world({ batch = true } = {}) {
  const sql = new DatabaseSync(':memory:');
  if (SCHEMA) sql.deserialize(SCHEMA); else sql.exec(SCHEMA_SQL);
  const now = Date.now();
  sql.prepare('INSERT INTO accounts (id,email,business,salt,hash,created_ts) VALUES (?,?,?,?,?,?)').run('acc-banc', 'o@banc.invalid', 'Boutique Banc', 's', 'h', now);
  sql.prepare('INSERT INTO accounts (id,email,business,salt,hash,created_ts) VALUES (?,?,?,?,?,?)').run('acc-voisin', 'v@banc.invalid', 'Voisin', 's', 'h', now);
  const cfg = sql.prepare('INSERT INTO merchant_config (merchant, features, plan, type, account_id, name, updated_ts) VALUES (?,?,?,?,?,?,?)');
  cfg.run(SHOP, '{}', 'plus', 'boutique', 'acc-banc', 'Boutique Banc', now);
  cfg.run(OTHER, '{}', 'plus', 'boutique', 'acc-voisin', 'Voisin', now);
  cfg.run('browse', '{}', 'plus', 'boutique', 'acc-banc', 'Browse Banc', now);   // seule boutique où les accords du patron sont ouverts
  const pin = sql.prepare('INSERT INTO staff_pins (id, merchant, pin, name, role, created_ts) VALUES (?,?,?,?,?,?)');
  pin.run('pin-ikram', SHOP, CODES.manager, 'Ikram', 'Manager', now);
  pin.run('pin-sami', SHOP, CODES.caisse, 'Sami', 'Caisse', now);
  pin.run('pin-leila', OTHER, CODES.voisin, 'Leila', 'Manager', now);
  pin.run('pin-nour', 'browse', CODES.manager, 'Nour', 'Manager', now);
  const sale = sql.prepare(`INSERT INTO sales (id, merchant, amount, amount_cents, method, payment_parts, label, ref, ts, lines) VALUES (?,?,?,?,?,?,?,?,?,?)`);
  const line = '[{"n":"Jean","q":1,"t":230}]';
  sale.run('s-card', SHOP, 230, 23000, 'card', '[{"method":"card","amountCents":23000}]', 'Jean', '2089', now - 60000, line);
  sale.run('s-cash', SHOP, 240, 24000, 'cash', null, 'Jean', '2090', now - 50000, line);
  sale.run('s-split', SHOP, 300, 30000, 'split', '[{"method":"cash","amountCents":10000},{"method":"card","amountCents":20000}]', 'Jean', '2091', now - 40000, line);
  sale.run('s-cheque', SHOP, 500, 50000, 'cheque', '[{"method":"cheque","amountCents":50000}]', 'Jean', '2092', now - 30000, line);
  sale.run('s-void', SHOP, 100, 10000, 'card', null, 'Jean', '2093', now - 20000, line);
  sale.run('s-refund', SHOP, 150, 15000, 'card', null, 'Jean', '2094', now - 10000, line);
  sale.run('s-old', SHOP, 120, 12000, 'card', null, 'Jean', '1990', now - 3 * 24 * H, line);
  sale.run('s-ancient', SHOP, 120, 12000, 'card', null, 'Jean', '1001', now - 40 * 24 * H, line);
  sale.run('s-voisin', OTHER, 300, 30000, 'card', null, 'Robe', 'B-7', now - 60000, line);
  sale.run('s-browse', 'browse', 230, 23000, 'cash', null, 'Robe', 'BR-1', now - 60000, line);
  sql.prepare('INSERT INTO owner_approval_settings (merchant, cash_out, cancel, manager_fallback, min_cents, updated_ts) VALUES (?,?,?,?,?,?)').run('browse', 0, 1, 0, 0, now);
  sql.prepare('UPDATE sales SET void_ts = ? WHERE id = ?').run(now - 1000, 's-void');
  sql.prepare(`INSERT INTO sale_audit (merchant, sale_id, action, reason, note, actor, actor_id, amount, amount_cents, method, ref, sale_ts, impact, ts)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(SHOP, 's-refund', 'refund', 'retour', 'r-1', 'Ikram', 'staff:pin-ikram', 50, 5000, 'card', '2094', now - 10000, '{}', now - 5000);

  const DB = {
    prepare(query) {
      const statement = sql.prepare(query);
      const bound = (args = []) => ({
        first: async () => statement.get(...args) || null,
        all: async () => ({ results: statement.all(...args) }),
        run: async () => { const r = statement.run(...args); return { success: true, meta: { changes: r.changes } }; },
        runSync: () => { const r = statement.run(...args); return { success: true, meta: { changes: r.changes } }; },
      });
      return { ...bound(), bind: (...args) => bound(args) };
    },
  };
  if (batch) {
    DB.batch = async (statements) => {
      sql.exec('BEGIN IMMEDIATE');
      try { const out = statements.map((s) => s.runSync()); sql.exec('COMMIT'); return out; }
      catch (error) { sql.exec('ROLLBACK'); throw error; }
    };
  }
  const row = (id) => sql.prepare('SELECT * FROM sales WHERE id = ?').get(id);
  const audits = (id) => sql.prepare("SELECT * FROM sale_audit WHERE sale_id = ? AND action = 'method' ORDER BY id").all(id);
  const changes = (id) => sql.prepare('SELECT COUNT(*) AS n FROM sale_changes WHERE sale_id = ?').get(id).n;
  return { sql, env: { DB, AUTH_SECRET: SECRET }, row, audits, changes };
}

const till = async (merchant) => `${TILL_COOKIE}=${await tillToken(SECRET, merchant)}`;
const owner = async (aid) => `${SESS_COOKIE}=${await makeSession(aid, SECRET)}`;
const fix = (w, body, cookie) => onRequestPost({ env: w.env, request: new Request('https://kiwi.test/api/sale/method', {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.9', ...(cookie ? { Cookie: cookie } : {}) },
  body: JSON.stringify(body),
}) });
const shopTill = await till(SHOP);

/* 0 · La forme d'une vente à paiement unique */
check(singlePart({ method: 'card', amount_cents: 23000, payment_parts: '[{"method":"card","amountCents":23000}]' })?.cents === 23000, 'one part that agrees with the method is a single payment');
check(singlePart({ method: 'cash', amount_cents: 24000, payment_parts: null })?.method === 'cash', 'a sale without parts is a single payment in its method');
check(singlePart({ method: 'split', amount_cents: 30000, payment_parts: '[{"method":"cash","amountCents":1},{"method":"card","amountCents":2}]' }) === null, 'two paid parts are a split payment');
check(singlePart({ method: 'cash', amount_cents: 100, payment_parts: '[{"method":"card","amountCents":100}]' }) === null, 'a part that contradicts the method is not trusted');

/* Le concentrateur apprend la correction et l'annulation par leur nom : les autres caisses relisent leurs ventes tout de suite. */
{
  const w = world(); const pokes = [];
  w.env.LIVE = { idFromName: (n) => n, get: () => ({ fetch: async (_u, init) => { pokes.push(JSON.parse(init.body).feature); return new Response('ok'); } }) };
  const asked = await fix(w, { merchant: SHOP, id: 's-card', method: 'cash', pin: CODES.manager }, shopTill);
  check(asked.status === 200 && pokes.join() === 'sale-method', 'a corrected payment method is announced');
  const before = pokes.length;
  await fix(w, { merchant: SHOP, id: 'nope', method: 'cash', pin: CODES.manager }, shopTill);
  check(pokes.length === before, 'a refused correction announces nothing');
}

/* 1 · Qui ne peut pas corriger */
{
  const w = world();
  const cashier = await fix(w, { merchant: SHOP, id: 's-card', method: 'cash', pin: CODES.caisse }, shopTill);
  check(cashier.status === 403 && (await cashier.json()).error === 'manager-required', 'a cashier code cannot move a sale from card to cash (manager required)');
  const wrong = await fix(w, { merchant: SHOP, id: 's-card', method: 'cash', pin: '0000' }, shopTill);
  check(wrong.status === 401, 'a code that matches nobody is refused');
  const unpaired = await fix(w, { merchant: SHOP, id: 's-card', method: 'cash', pin: CODES.manager });
  check(unpaired.status === 403, 'a manager code on a device that is not the paired till is refused');
  const foreign = await fix(w, { merchant: SHOP, id: 's-card', method: 'cash', pin: CODES.voisin }, shopTill);
  check(foreign.status === 401, "another merchant's manager code does not open this till");
  const stranger = await fix(w, { merchant: SHOP, id: 's-card', method: 'cash', source: 'dashboard' }, await owner('acc-voisin'));
  check(stranger.status === 403, "another account's dashboard cannot correct this shop's sale");
  const cross = await fix(w, { merchant: SHOP, id: 's-voisin', method: 'cash', pin: CODES.manager }, shopTill);
  check(cross.status === 404, "a till cannot reach another merchant's sale by its id");
  check(w.row('s-card').method === 'card' && w.audits('s-card').length === 0 && w.row('s-voisin').method === 'card', 'none of the refusals changed a sale or wrote an audit row');
}

/* 2 · Le manager corrige : même ticket, autre mode, une trace */
{
  const w = world();
  const before = w.changes('s-card');
  const res = await fix(w, { merchant: SHOP, id: 's-card', method: 'cash', pin: CODES.manager }, shopTill);
  const body = await res.json();
  check(res.status === 200 && body.ok && body.from === 'card' && body.method === 'cash' && body.amountCents === 23000 && body.ref === '2089', 'a manager moves ticket 2089 from card to cash, same number, same amount');
  const sale = w.row('s-card');
  check(sale.method === 'cash' && JSON.parse(sale.payment_parts)[0].method === 'cash' && JSON.parse(sale.payment_parts)[0].amountCents === 23000 && sale.amount_cents === 23000 && !sale.void_ts,
    'the sale row now says cash in method and parts, keeps its amount and stays live');
  const trail = w.audits('s-card');
  check(trail.length === 1 && trail[0].actor === 'Ikram' && trail[0].actor_id === 'staff:pin-ikram' && trail[0].note === 'card->cash' && trail[0].amount_cents === 23000,
    'one audit row: method, Ikram (an id, never a code), card->cash, 230 MAD');
  check(w.changes('s-card') > before, 'the change log records the update, so the dashboard and the till read the new method');
  check(!JSON.stringify(body).includes(CODES.manager) && !JSON.stringify(trail).includes(CODES.manager), 'the manager code appears neither in the answer nor in the audit');
  const same = await fix(w, { merchant: SHOP, id: 's-card', method: 'cash', pin: CODES.manager }, shopTill);
  const sameBody = await same.json();
  check(same.status === 200 && sameBody.unchanged && w.audits('s-card').length === 1, 'asking again for the same method changes nothing and writes no second row');
  const back = await fix(w, { merchant: SHOP, id: 's-cash', method: 'transfer', pin: CODES.manager }, shopTill);
  check(back.status === 200 && w.row('s-cash').method === 'transfer' && JSON.parse(w.row('s-cash').payment_parts)[0].amountCents === 24000, 'a sale without parts moves too, and gains its one part');
}

/* 3 · Ce qui touche un autre livre ne se corrige pas ici */
{
  const w = world();
  const want = async (id, method, error, status, msg) => {
    const r = await fix(w, { merchant: SHOP, id, method, pin: CODES.manager }, shopTill);
    const b = await r.json();
    check(r.status === status && b.error === error, msg);
  };
  await want('s-split', 'cash', 'split-payment', 409, 'a split payment is refused');
  await want('s-cheque', 'cash', 'method-not-correctable', 409, 'a cheque (cheque wallet) is refused');
  await want('s-card', 'cheque', 'bad-method', 400, 'moving to cheque is refused');
  await want('s-card', 'credit', 'bad-method', 400, 'moving to customer credit is refused');
  await want('s-void', 'cash', 'already-cancelled', 409, 'a cancelled sale is refused');
  await want('s-refund', 'cash', 'sale-has-refunds', 409, 'a refunded sale is refused (the refund keeps its own method)');
  await want('s-old', 'cash', 'sale-not-current-business-day', 409, "the till only corrects today's sales");
  check(w.row('s-split').method === 'split' && w.row('s-refund').method === 'card' && w.row('s-old').method === 'card', 'the refused sales are untouched');
  const dash = await fix(w, { merchant: SHOP, id: 's-old', method: 'cash', source: 'dashboard' }, await owner('acc-banc'));
  const dashBody = await dash.json();
  check(dash.status === 200 && w.row('s-old').method === 'cash' && w.audits('s-old')[0].actor_id === 'account:acc-banc', 'the owner corrects a sale of three days ago from the dashboard, under the account id');
  const ancient = await fix(w, { merchant: SHOP, id: 's-ancient', method: 'cash', source: 'dashboard' }, await owner('acc-banc'));
  check(ancient.status === 409 && (await ancient.json()).error === 'sale-too-old' && w.row('s-ancient').method === 'card', 'not one older than 31 days');
  check(dashBody.actor === 'propriétaire' && w.audits('s-old')[0].actor === 'propriétaire', 'the answer and the audit name the owner, not « equipe »');
}

/* 3b · Le patron qui accepte lui-même chaque annulation garde la main ici aussi */
{
  const w = world();
  const browseTill = await till('browse');
  const r = await fix(w, { merchant: 'browse', id: 's-browse', method: 'card', pin: CODES.manager }, browseTill);
  check(r.status === 403 && (await r.json()).error === 'owner-approval-required' && w.row('s-browse').method === 'cash' && w.audits('s-browse').length === 0,
    'where the owner approves cancellations himself, a manager code cannot move cash to card at the till');
  const d = await fix(w, { merchant: 'browse', id: 's-browse', method: 'card', source: 'dashboard' }, await owner('acc-banc'));
  check(d.status === 200 && w.row('s-browse').method === 'card', 'the owner still corrects it from the dashboard');
}

/* 3c · Un gérant qui a déverrouillé le tableau de bord avec son code n'est pas le
 * patron. operatorActor() rend un objet même sans opérateur : l'annulation le
 * prenait pour une preuve et dispensait ce gérant de l'accord du patron. */
{
  const w = world();
  const managerAt = async (sid, staffId) => {
    w.sql.prepare('INSERT INTO session_tiers (sid, account_id, tier, staff_id, updated_ts) VALUES (?,?,?,?,?)').run(sid, 'acc-banc', 'manager', staffId, Date.now());
    return `${SESS_COOKIE}=${await makeSession('acc-banc', SECRET, 0, sid)}`;
  };
  const nour = await managerAt('a'.repeat(32), 'pin-nour');
  const m = await fix(w, { merchant: 'browse', id: 's-browse', method: 'card', source: 'dashboard' }, nour);
  check(m.status === 403 && (await m.json()).error === 'owner-approval-required' && w.row('s-browse').method === 'cash',
    'a dashboard manager is held to the owner approval rule for a payment correction');
  const c = await cancelPost({ env: w.env, request: new Request('https://kiwi.test/api/sale/cancel', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: nour }, body: JSON.stringify({ merchant: 'browse', id: 's-browse', source: 'dashboard' }) }) });
  check(c.status === 403 && (await c.json()).error === 'owner-approval-required' && !w.row('s-browse').void_ts,
    'and, the bug this closes, for a cancellation too: a manager code at the dashboard no longer skips the owner');
  const oc = await cancelPost({ env: w.env, request: new Request('https://kiwi.test/api/sale/cancel', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: await owner('acc-banc') }, body: JSON.stringify({ merchant: 'browse', id: 's-browse', source: 'dashboard' }) }) });
  const ocBody = await oc.json();
  check(oc.status === 200 && ocBody.actor === 'propriétaire' && w.row('s-browse').void_ts, 'the owner still cancels it from the dashboard, logged as the owner, not « equipe »');
  const ikram = await managerAt('b'.repeat(32), 'pin-ikram');
  const elsewhere = await fix(w, { merchant: SHOP, id: 's-card', method: 'cash', source: 'dashboard' }, ikram);
  const eb = await elsewhere.json();
  check(elsewhere.status === 200 && eb.actor === 'Ikram' && w.audits('s-card')[0].actor === 'Ikram' && JSON.parse(w.audits('s-card')[0].impact).role === 'dashboard-manager',
    'in a shop without that rule the manager corrects it, and the audit names him as a manager');
}

/* 4 · La course : deux corrections lues avant qu'aucune n'écrive */
{
  const w = world();
  const stale = { ...w.row('s-card') };
  const first = await fix(w, { merchant: SHOP, id: 's-card', method: 'cash', pin: CODES.manager }, shopTill);
  const realPrepare = w.env.DB.prepare;
  w.env.DB.prepare = (q) => (/FROM sales WHERE id = \? AND merchant = \?/.test(q) ? { bind: () => ({ first: async () => stale }) } : realPrepare(q));
  const second = await fix(w, { merchant: SHOP, id: 's-card', method: 'transfer', pin: CODES.manager }, shopTill);
  w.env.DB.prepare = realPrepare;
  check(first.status === 200 && second.status === 409 && (await second.json()).error === 'sale-changed', 'a second correction read before the first wrote loses');
  check(w.row('s-card').method === 'cash' && w.audits('s-card').length === 1, 'and the sale keeps the first correction with exactly one audit row');
  const noBatch = world({ batch: false });
  const r = await fix(noBatch, { merchant: SHOP, id: 's-card', method: 'cash', pin: CODES.manager }, shopTill);
  check(r.status === 503 && noBatch.row('s-card').method === 'card', 'without an atomic batch the route refuses instead of writing half a correction');
}

console.log(`\nsale-method-test · ${checks} checks passed`);
