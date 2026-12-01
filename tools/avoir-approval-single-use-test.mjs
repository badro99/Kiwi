#!/usr/bin/env node
/* Un accord de responsable pour un avoir ne sert qu'une fois
 * (functions/api/store-credits.js, action « issue »).
 *
 * L'accord signé (/api/pin/verify, managerRefundProof) porte l'identifiant de la
 * requête, mais coupé à 64 caractères, alors qu'un identifiant de retour de la
 * caisse (stableCreditIssueId : « credit-issue: » + ticket + révision + montant)
 * en fait souvent plus. Deux retours du même ticket, même montant, dont les 64
 * premiers caractères coïncident (un deuxième article de la même ligne) se
 * seraient donc partagé un seul accord : le caissier émettait le deuxième avoir
 * sans le code du responsable. Tenu ici :
 *   · un accord déjà utilisé pour un avoir est refusé pour un autre avoir du même ticket ;
 *   · un nouvel accord pour ce deuxième retour passe ;
 *   · rejouer la même requête (réponse perdue) rend le même avoir, sans nouvel accord. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
const { onRequestPost, onRequestGet } = await imp('functions/api/store-credits.js');
const { tillToken, managerRefundProof } = await imp('functions/auth/_lib.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };

const SECRET = 'avoir-single-use-secret-0123456789ab';
const now = Date.now();
const db = new DatabaseSync(':memory:');
db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
for (const [m, status] of [['boutique-av', 'active']]) {
  db.prepare(`INSERT INTO merchant_config (merchant,features,type,name,status,till_epoch,updated_ts) VALUES (?,'{}','boutique',?,?,0,?)`).run(m, m, status, now);
}
const env = { AUTH_SECRET: SECRET, DB: {
  prepare(q) {
    const st = db.prepare(q);
    return { bind(...p) { return {
      async first() { const r = st.get(...p); return r === undefined ? null : r; },
      async all() { return { results: st.all(...p) }; },
      async run() { const r = st.run(...p); return { meta: { changes: Number(r.changes) }, success: true }; },
    }; } };
  },
  async batch(stmts) {
    db.exec('BEGIN');
    try { const out = []; for (const s of stmts) out.push(await s.run()); db.exec('COMMIT'); return out; }
    catch (e) { try { db.exec('ROLLBACK'); } catch (_) {} throw e; }
  },
} };
const till = async (m) => `kiwi_till=${await tillToken(SECRET, m)}`;

const SALE = 'S'.repeat(40) + '-ticket1';      // 48 caractères, comme la caisse les coupe
db.prepare('INSERT INTO sales (id, merchant, amount, amount_cents, method, ts) VALUES (?,?,?,?,?,?)').run(SALE, 'boutique-av', 200, 20000, 'cash', now - 60000);
const idA = 'credit-issue:' + SALE + ':0-1:5000', idB = 'credit-issue:' + SALE + ':0-2:5000';
assert.equal(idA.slice(0, 64), idB.slice(0, 64), 'fixture: the two return ids share their first 64 characters');
const approve = (id) => managerRefundProof(SECRET, { merchant: 'boutique-av', staffId: 'st-1', staffName: 'Responsable', staffRole: 'manager',
  refundId: id, originalSaleId: SALE, amountCents: 5000, refundMethod: 'avoir' });
const issue = async (id, approval) => {
  const res = await onRequestPost({ env, request: new Request('https://kiwi.test/api/store-credits', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: await till('boutique-av'), 'CF-Connecting-IP': '10.2.2.9' },
    body: JSON.stringify({ merchant: 'boutique-av', action: 'issue', id, amountCents: 5000, originalSaleId: SALE, customerName: 'Salma', reason: 'Retour', approval }) }) });
  return { status: res.status, body: await res.json() };
};

const proofA = await approve(idA);
let r = await issue(idA, proofA);
eq(r.status, 200, 'the manager approves the first return');
const first = r.body.credit;
r = await issue(idB, proofA);
eq([r.status, r.body.error], [403, 'manager-required'], 'the same approval cannot issue a second avoir on the same ticket');
eq(db.prepare("SELECT COUNT(*) n FROM store_credits WHERE merchant = 'boutique-av'").get().n, 1, 'no second avoir was written');
r = await issue(idA, proofA);
eq([r.status, r.body.credit && r.body.credit.id, r.body.credit && r.body.credit.code], [200, first.id, first.code], 'a lost response replays the same avoir');
r = await issue(idB, await approve(idB));
eq(r.status, 200, 'a fresh approval for the second return goes through');
eq(db.prepare("SELECT COUNT(*) n FROM store_credits WHERE merchant = 'boutique-av'").get().n, 2, 'two returns, two approvals, two avoirs');

console.log(`✓ avoir approval single use · ${checks} checks`);
