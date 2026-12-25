#!/usr/bin/env node
/* Les cartes cadeaux (functions/api/_gift-cards.js, action « gift » de /api/store-credits).
 *
 * Une carte cadeau est un avoir qu'on achète : l'argent entre, la boutique doit
 * la valeur. Ici, le registre seul, sur la vraie route et une vraie base SQLite
 * (son argent dans la journée : tools/gift-card-money-test.mjs) :
 *   · la caisse vend une carte : un code CC- sans sosies, le motif « Carte
 *     cadeau », la somme entière en solde, valable un an ;
 *   · le registre n'écrit aucune vente lui-même : c'est la caisse qui envoie la
 *     ligne « Carte cadeau CC-… », une fois ;
 *   · rejouer la même requête rend la même carte ; un autre montant sous le
 *     même identifiant est refusé ;
 *   · bornes : 10 à 20 000 MAD, un moyen connu (espèces, carte, virement) ;
 *   · la carte se dépense comme un avoir (action « redeem » existante), en
 *     plusieurs fois ;
 *   · vendre une carte crée une dette : même autorité qu'un avoir, l'accord
 *     signé d'un responsable lié à CETTE carte et à CE montant (ou une session
 *     de responsable) ; la caisse seule est refusée ;
 *   · la durée est celle du registre (un an), jamais « sans fin » à la demande ;
 *   · un magasin en attente sans essai ne vend pas de carte. */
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

const SECRET = 'gift-card-secret-0123456789abcdef';
const now = Date.now();
const db = new DatabaseSync(':memory:');
db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
for (const [m, status] of [['boutique-cc', 'active'], ['attente-cc', 'pending']]) {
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
/* L'accord qu'un responsable donne en frappant son code (/api/pin/verify). */
const approve = (id, cents, m = 'boutique-cc') => managerRefundProof(SECRET, { merchant: m, staffId: 'st-1', staffName: 'Responsable', staffRole: 'manager',
  refundId: id, originalSaleId: 'gift:' + id, amountCents: cents, refundMethod: 'avoir' });
const post = async (body, m = 'boutique-cc') => {
  if (body.action === 'gift' && body.approval === undefined) body = { ...body, approval: await approve(body.id, body.amountCents, m) };
  const res = await onRequestPost({ env, request: new Request('https://kiwi.test/api/store-credits', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: await till(m), 'CF-Connecting-IP': '10.2.2.2' }, body: JSON.stringify({ merchant: m, ...body }) }) });
  return { status: res.status, body: await res.json() };
};

/* 0 · l'autorité */
let r = await post({ action: 'gift', id: 'gift-0', amountCents: 20000, method: 'cash', approval: '' });
eq([r.status, r.body.error], [403, 'manager-required'], 'the till alone cannot sell a card: it creates a debt');
r = await post({ action: 'gift', id: 'gift-0', amountCents: 50000, method: 'cash', approval: await approve('gift-0', 20000) });
eq(r.status, 403, 'an approval for another amount does not cover this card');
r = await post({ action: 'gift', id: 'gift-0b', amountCents: 20000, method: 'cash', approval: await approve('gift-0', 20000) });
eq(r.status, 403, 'nor one given for another card');
{ /* L'accord ne lie que 64 signes : un identifiant plus long qu'il ne couvre en entier est refusé, sinon un seul accord vendrait plusieurs cartes. */
  const long = 'g'.repeat(59) + '-one', twin = 'g'.repeat(59) + '-two', proof = await approve(long, 20000);
  eq((await post({ action: 'gift', id: long, amountCents: 20000, method: 'cash', approval: proof })).status, 400, 'an id the approval cannot cover in full is refused');
  eq((await post({ action: 'gift', id: twin, amountCents: 20000, method: 'cash', approval: proof })).status, 400, 'so one approval never sells a twin card');
}
eq(db.prepare('SELECT COUNT(*) AS n FROM store_credits').get().n, 0, 'nothing was written');
r = await post({ action: 'gift', id: 'gift-forever', amountCents: 10000, method: 'card', noExpiry: true });
ok((r.body.credit.expiresAt - now) / 86400000 < 368, 'asking for no end date still gives one year');
db.prepare("DELETE FROM store_credits WHERE id = 'gift-forever'").run();
db.prepare("DELETE FROM store_credit_events WHERE credit_id = 'gift-forever'").run();

/* 1 · vendre une carte */
r = await post({ action: 'gift', id: 'gift-1', amountCents: 20000, method: 'cash', customerName: 'Pour Salma' });
eq(r.status, 200, 'the till sells a gift card');
const card = r.body.credit;
ok(/^CC-[0-9A-HJKMNP-TV-Z]{12}$/.test(card.code), 'a CC- code with no look-alike signs: ' + card.code);
eq([card.amountCents, card.balanceCents, card.status, card.reason], [20000, 20000, 'active', 'Carte cadeau'], 'full value owed, labelled');
eq(card.customerName, 'Pour Salma', 'the name written on it');
eq(card.issuedBy, 'Responsable', 'the manager who approved it is the issuer');
const days = (card.expiresAt - now) / 86400000;
ok(days > 364 && days < 368, 'valid one year: ' + days.toFixed(1) + ' days');
eq(db.prepare('SELECT COUNT(*) AS n FROM sales').get().n, 0, 'the register writes no sale itself: the till sends that line, once');
const ev = db.prepare("SELECT action, amount_cents, detail FROM store_credit_events WHERE credit_id = 'gift-1'").get();
eq([ev.action, ev.amount_cents], ['issue', 20000], 'the issue is in the ledger');
eq(JSON.parse(ev.detail).gift, true, 'marked as a gift card');
eq(JSON.parse(ev.detail).method, 'cash', 'with the way it was paid');

/* 2 · rejeu et conflits */
r = await post({ action: 'gift', id: 'gift-1', amountCents: 20000, method: 'cash' });
eq([r.status, r.body.replay, r.body.credit.code], [200, true, card.code], 'a retried request gives back the same card');
eq(db.prepare('SELECT COUNT(*) AS n FROM store_credits').get().n, 1, 'one card, not two');
r = await post({ action: 'gift', id: 'gift-1', amountCents: 30000, method: 'cash' });
eq(r.status, 409, 'another amount under the same id is refused');

/* 3 · bornes */
eq((await post({ action: 'gift', id: 'gift-low', amountCents: 500, method: 'cash' })).status, 400, 'under 10 MAD: refused');
eq((await post({ action: 'gift', id: 'gift-high', amountCents: 2000001, method: 'cash' })).status, 400, 'over 20 000 MAD: refused');
eq((await post({ action: 'gift', id: 'gift-how', amountCents: 10000, method: 'cheque-en-bois' })).status, 400, 'unknown way to pay: refused');
r = await post({ action: 'gift', id: 'gift-card-pay', amountCents: 10000, method: 'card' });
eq([r.status, r.body.credit.customerName], [200, 'Porteur du bon'], 'paid by card, no name: a bearer card');

/* 4 · elle se dépense comme un avoir */
r = await post({ action: 'redeem', id: 'pay-1', code: card.code, amountCents: 12000, saleId: 'sale-1' });
eq([r.status, r.body.credit.balanceCents], [200, 8000], 'spent in part');
r = await post({ action: 'redeem', id: 'pay-2', code: card.code, amountCents: 8000, saleId: 'sale-2' });
eq([r.body.credit.balanceCents, r.body.credit.status], [0, 'consumed'], 'then the rest');
r = await post({ action: 'redeem', id: 'pay-3', code: card.code, amountCents: 100, saleId: 'sale-3' });
eq(r.status, 409, 'an empty card pays nothing more');

/* 5 · la liste de la caisse la montre */
const list = await (await onRequestGet({ env, request: new Request('https://kiwi.test/api/store-credits?merchant=boutique-cc', { headers: { Cookie: await till('boutique-cc'), 'CF-Connecting-IP': '10.2.2.2' } }), params: {} })).json();
ok((list.credits || []).some((c) => c.reason === 'Carte cadeau'), 'the register lists gift cards with the avoirs');

/* 6 · magasin en attente */
eq((await post({ action: 'gift', id: 'gift-p', amountCents: 10000, method: 'cash' }, 'attente-cc')).status, 402, 'a pending store sells no card');

console.log(`✓ gift cards · ${checks} checks`);
