#!/usr/bin/env node
/* « Modifier l'avoir » (Mabs, 28 nov. 2026) : un bon « Porteur du bon » se
 * rattache à une fiche depuis la caisse, son motif se corrige, et le journal
 * garde l'avant et l'après. Le montant ne bouge jamais par cette voie, et
 * passer un avoir d'une cliente à une autre demande un responsable.
 * Serveur : functions/api/store-credits.js (action « edit »).
 * Caisse : assets/pos-boutique/avoir-edit.js. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequestPost } from '../functions/api/store-credits.js';
import { makeSession, SESS_COOKIE, tillToken, TILL_COOKIE } from '../functions/auth/_lib.js';
import { needsManager, editMessage, BEARER } from '../assets/pos-boutique/avoir-edit.js';

const MERCHANT = 'boutique-avoir-edit';
const SECRET = 'avoir-edit-test-secret';
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
const DB = {
  prepare(sql) {
    let args = [];
    const statement = {
      bind(...values) { args = values; return statement; },
      run() { const r = sqlite.prepare(sql).run(...args); return { meta: { changes: r.changes } }; },
      first() { return sqlite.prepare(sql).get(...args) || null; },
      all() { return { results: sqlite.prepare(sql).all(...args) }; },
    };
    return statement;
  },
  batch(statements) {
    sqlite.exec('BEGIN IMMEDIATE');
    try { const out = statements.map((statement) => statement.run()); sqlite.exec('COMMIT'); return out; }
    catch (error) { sqlite.exec('ROLLBACK'); throw error; }
  },
};
const env = { DB, AUTH_SECRET: SECRET };
const t0 = Date.now();
sqlite.prepare(`INSERT INTO merchant_config (merchant, features, name, type, status, till_epoch, updated_ts)
  VALUES (?, '{}', 'Boutique Avoir Edit', 'boutique', 'active', 0, ?)`).run(MERCHANT, t0);
sqlite.prepare(`INSERT INTO accounts (id, email, business, salt, hash, created_ts, status)
  VALUES ('acc-edit-owner', 'edit-owner@example.test', 'Boutique Avoir Edit', 'salt', 'hash', ?, 'active')`).run(t0);
sqlite.prepare('UPDATE merchant_config SET account_id=? WHERE merchant=?').run('acc-edit-owner', MERCHANT);
sqlite.prepare(`INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ref, ts, void_ts, lines)
  VALUES ('sale-exch-1', ?, 500, 50000, 'card', 'Échange', '2049', ?, NULL, '[]')`).run(MERCHANT, t0);

const till = `${TILL_COOKIE}=${await tillToken(SECRET, MERCHANT)}`;
const owner = `${SESS_COOKIE}=${await makeSession('acc-edit-owner', SECRET)}`;
let controls = 0;
const ok = (value, message) => { assert.ok(value, message); controls += 1; console.log('  ✓ ' + message); };
async function post(body, cookie = till) {
  const response = await onRequestPost({ request: new Request('https://kiwi.test/api/store-credits', {
    method: 'POST', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ merchant: MERCHANT, ...body }),
  }), env });
  return { status: response.status, body: await response.json() };
}
const events = (code) => sqlite.prepare("SELECT * FROM store_credit_events WHERE merchant=? AND code=? AND action='edit' ORDER BY ts, id").all(MERCHANT, code);

console.log('■ Modifier un avoir émis');
let reply = await post({ action: 'issue', id: 'issue:exch:2049', originalSaleId: 'sale-exch-1', originalRef: '2049',
  amountCents: 7000, reason: 'Différence échange 2049', noExpiry: true }, owner);
ok(reply.status === 200 && reply.body.credit.customerName === BEARER && !reply.body.credit.customerId,
  'an exchange with no customer leaves a bearer credit (the Mabs case)');
const code = reply.body.credit.code;

reply = await post({ action: 'edit', id: 'edit:attach:1', code, customerId: 'client-mabs-1', customerName: 'Cliente Mabs',
  reason: 'Avance robe bleue M', amountCents: 999999, deltaCents: 999999 });
ok(reply.status === 200 && reply.body.credit.customerId === 'client-mabs-1' && reply.body.credit.customerName === 'Cliente Mabs',
  'the till alone attaches a bearer credit to a customer file');
ok(reply.body.credit.reason === 'Avance robe bleue M', 'the motif becomes the note the cashier typed');
ok(reply.body.credit.balanceCents === 7000 && reply.body.credit.amountCents === 7000, 'amount fields sent with an edit change nothing');
let log = events(code);
ok(log.length === 1 && log[0].amount_cents === 0 && log[0].balance_after_cents === 7000, 'the edit is one zero-amount ledger event');
const detail = JSON.parse(log[0].detail);
ok(detail.before.customerName === BEARER && detail.before.reason === 'Différence échange 2049'
  && detail.after.customerId === 'client-mabs-1', 'the event keeps the holder and motif before and after');

reply = await post({ action: 'edit', id: 'edit:attach:1', code, customerId: 'client-mabs-1', customerName: 'Cliente Mabs', reason: 'Avance robe bleue M' });
ok(reply.status === 200 && reply.body.replay && events(code).length === 1, 'a lost-response retry writes nothing twice');

reply = await post({ action: 'edit', id: 'edit:move:1', code, customerId: 'client-other', customerName: 'Autre cliente' });
ok(reply.status === 403 && reply.body.error === 'manager-required', 'moving a named credit to another customer needs a manager');
reply = await post({ action: 'edit', id: 'edit:bearer:1', code, customerId: '' });
ok(reply.status === 403 && reply.body.error === 'manager-required', 'turning a named credit back into a bearer voucher needs a manager');
ok(sqlite.prepare('SELECT customer_id FROM store_credits WHERE code=?').get(code).customer_id === 'client-mabs-1', 'a refused move leaves the holder as it was');

reply = await post({ action: 'edit', id: 'edit:motif:1', code, reason: 'Avance robe bleue M, gardée jusqu’au 5/12' });
ok(reply.status === 200 && reply.body.credit.customerId === 'client-mabs-1' && /5\/12/.test(reply.body.credit.reason),
  'the till corrects the motif of a named credit without touching its holder');

reply = await post({ action: 'edit', id: 'edit:noop:1', code, reason: 'Avance robe bleue M, gardée jusqu’au 5/12' });
ok(reply.status === 200 && reply.body.unchanged && events(code).length === 2, 'an edit that changes nothing writes no event');

reply = await post({ action: 'edit', id: 'edit:move:owner', code, customerId: 'client-other', customerName: 'Autre cliente' }, owner);
ok(reply.status === 200 && reply.body.credit.customerId === 'client-other', 'the owner session may move a credit to another customer');

reply = await post({ action: 'edit', id: 'edit:rename:1', code, customerId: 'client-other', customerName: 'Nom inventé' });
ok(reply.status === 403 && reply.body.error === 'manager-required', 'renaming the holder of a named credit, same file, needs a manager');

reply = await post({ action: 'issue', id: 'issue:exch:named-nofile', originalSaleId: 'sale-exch-1', amountCents: 1000,
  customerName: 'Cliente sans fiche', reason: 'Retour', noExpiry: true }, owner);
const namedCode = reply.body.credit.code;
reply = await post({ action: 'edit', id: 'edit:named-nofile:1', code: namedCode, customerId: 'client-x', customerName: 'Quelqu’un' });
ok(reply.status === 403 && reply.body.error === 'manager-required', 'a credit issued to a name without a file is not a bearer voucher');
reply = await post({ action: 'edit', id: 'edit:named-nofile:2', code: namedCode, reason: 'Note de caisse' });
ok(reply.status === 200 && reply.body.credit.customerName === 'Cliente sans fiche', 'its motif still changes from the till, holder untouched');

reply = await post({ action: 'edit', id: 'edit:nocode', customerId: 'x' });
ok(reply.status === 400 && reply.body.error === 'code-required', 'an edit names the credit it changes');

reply = await post({ action: 'cancel', id: 'cancel:edit:1', code, reason: 'test' }, owner);
ok(reply.status === 200 && reply.body.credit.status === 'cancelled', 'setup: the credit is cancelled');
reply = await post({ action: 'edit', id: 'edit:after-cancel', code, reason: 'trop tard' });
ok(reply.status === 409 && reply.body.error === 'credit-cancelled', 'a cancelled credit cannot be edited');

console.log('■ La règle côté caisse');
ok(needsManager({ holderId: 'a' }, { holderId: 'b' }) && needsManager({ holderId: 'a' }, { holderId: null }),
  'the till warns before a move the server will refuse');
ok(needsManager({ holderId: null, holderName: 'Cliente sans fiche' }, { holderId: 'b', holderName: 'B' }),
  'the till treats a credit named without a file as nominative too');
ok(!needsManager({ holderId: null, holderName: BEARER }, { holderId: 'b', holderName: 'B' }) && !needsManager({ holderId: 'a', holderName: 'A' }, { holderId: 'a', holderName: 'A' }),
  'attaching a bearer credit or keeping the holder needs no manager');
ok(/responsable/.test(editMessage('manager-required')) && /Rien n’a changé/.test(editMessage('http-503')),
  'refusals read as sentences, and a network failure says nothing changed');

sqlite.close();
console.log(`\n✓ ${controls} avoir-edit controls passed.`);
