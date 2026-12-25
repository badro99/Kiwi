#!/usr/bin/env node
/* Une clôture avec un écart prévient le patron (29 nov. 2026, demandé par un
 * commerçant : « il me faut un message, un mail »). Passe par la vraie route
 * (functions/api/cash-sessions.js) et le vrai module (_close-gap-alert.js) sur
 * une base SQLite au schéma réel ; fetch est remplacé : aucun appel réseau,
 * aucune vraie clé (clé P-256 jetable). Ce qui est tenu :
 *  - le téléphone du patron (jeton `dashboard` iOS) et son adresse de contact
 *    reçoivent l'écart, dans la langue de l'appareil ;
 *  - ni la caisse, ni un autre commerce ne reçoivent rien ;
 *  - une clôture renvoyée par la file (même identifiant) ne prévient pas deux fois ;
 *  - sous 1 MAD, ou sans écart, personne n'est dérangé ;
 *  - fermée sans compter : le patron le sait, sauf s'il ferme lui-même ou si ce
 *    commerce ne compte jamais (son rapport du jour dit « non compté ») ;
 *  - un envoi en panne ne fait jamais échouer la clôture. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import { onRequestPost as postCashSession } from '../functions/api/cash-sessions.js';
import { gapMessage, alertCloseGap, GAP_ALERT_MIN_CENTS } from '../functions/api/_close-gap-alert.js';
import { terminalToken } from '../functions/auth/_lib.js';
import { resetApnsJwtCache } from '../functions/api/push/_dispatch.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = 'close-gap-alert-test-secret-0123456789';
const MERCHANT = 'boutique-atlas', OTHER = 'cafe-voisin';
const hex = (c) => c.repeat(64);
const TOK = { owner: hex('a'), ownerAr: hex('b'), caisse: hex('c'), other: hex('d') };

/* 1. Le texte. */
const fr = gapMessage('fr', { gapCents: -12000, expectedCents: 140000, countedCents: 128000, by: 'Sara', reason: 'change' });
assert.equal(fr.title, 'Écart à la clôture · il manque 120 MAD');
assert.equal(fr.body, 'Attendu 1 400 MAD, compté 1 280 MAD. Clôture faite par Sara. Motif : erreur de monnaie rendue.');
assert.match(gapMessage('fr', { gapCents: 5050, expectedCents: 1, countedCents: 1 }).title, /50,50 MAD en trop$/);
assert.match(gapMessage('en', { gapCents: 5050, expectedCents: 1, countedCents: 1 }).title, /over by 50,50 MAD$/);
const ar = gapMessage('ar', { gapCents: -12000, expectedCents: 140000, countedCents: 128000 });
assert.match(ar.title, /نقص 120 MAD$/);
assert.ok(ar.body.includes('، '), 'Arabic body uses the Arabic comma');
for (const lang of ['fr', 'en', 'ar', 'xx']) {
  const m = gapMessage(lang, { gapCents: -100, expectedCents: 100, countedCents: 0, by: 'A', reason: 'other' });
  assert.ok(!/—/.test(m.title + m.body), lang + ': no em dash in the alert');
}
assert.equal(gapMessage('xx', { gapCents: -100, expectedCents: 0, countedCents: 0 }).title.startsWith('Écart'), true, 'unknown language falls back to French');

/* 2. La base, les jetons, le compte du patron. */
function normalize(sql) { return String(sql).replace(/\s+/g, ' ').trim(); }
const db = new DatabaseSync(':memory:');
db.exec(fs.readFileSync(path.join(root, 'schema.sql'), 'utf8'));
const now = Date.now();
db.prepare("INSERT INTO accounts (id, email, name, business, salt, hash, created_ts, contact_email) VALUES ('acc-owner', 'login@owner.test', 'Owner', 'Boutique Atlas', 's', 'h', ?, 'patron@owner.test')").run(now);
db.prepare("INSERT INTO merchant_config (merchant, features, status, till_epoch, updated_ts, account_id) VALUES (?, '{}', 'active', 0, ?, 'acc-owner')").run(MERCHANT, now);
const tok = db.prepare("INSERT INTO push_tokens (merchant, token, role, platform, created_at, updated_at, lang) VALUES (?, ?, ?, ?, ?, ?, ?)");
tok.run(MERCHANT, TOK.owner, 'dashboard', 'ios', now, now, 'fr');
tok.run(MERCHANT, TOK.ownerAr, 'dashboard', 'ios', now, now, 'ar');
tok.run(MERCHANT, TOK.caisse, 'caisse', 'ios', now, now, 'fr');
tok.run(OTHER, TOK.other, 'dashboard', 'ios', now, now, 'fr');

const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const pkcs8 = Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64');
const PEM = `-----BEGIN PRIVATE KEY-----\n${pkcs8.match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----`;
const pending = [];
const env = {
  AUTH_SECRET: SECRET,
  APNS_KEY_ID: 'KEYID12345', APNS_TEAM_ID: 'TEAMID6789', APNS_PRIVATE_KEY: PEM,
  MAIL_WEBHOOK: 'https://mail.kiwi.test/hook',
  DB: {
    prepare(sql) {
      const query = normalize(sql); let args = [];
      const st = {
        bind(...values) { args = values; return st; },
        async first() { return db.prepare(query).get(...args) || null; },
        async all() { return { results: db.prepare(query).all(...args) }; },
        async run() { const r = db.prepare(query).run(...args); return { meta: { changes: Number(r.changes) } }; },
      };
      return st;
    },
  },
};

let pushes = [], mails = [], failMail = false;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u.startsWith('https://api.push.apple.com/3/device/') || u.startsWith('https://api.sandbox.push.apple.com/3/device/')) {
    pushes.push({ token: u.split('/').pop(), payload: JSON.parse(init.body) });
    return new Response('', { status: 200 });
  }
  if (u === env.MAIL_WEBHOOK) {
    if (failMail) throw new Error('mail down');
    mails.push(JSON.parse(init.body));
    return new Response('{}', { status: 200 });
  }
  throw new Error('unexpected fetch ' + u);
};
const reset = () => { pushes = []; mails = []; };

/* 3. Le module seul. */
resetApnsJwtCache();
const direct = await alertCloseGap(env, MERCHANT, { gapCents: -12000, expectedCents: 140000, countedCents: 128000, by: 'Sara', terminalId: 'comptoir', at: now, ref: 'x' });
assert.equal(direct.sent, 2, 'both owner phones are told');
assert.deepEqual(pushes.map((p) => p.token).sort(), [TOK.owner, TOK.ownerAr].sort(), 'only the owner dashboard phones, never the till or another shop');
const frPush = pushes.find((p) => p.token === TOK.owner).payload, arPush = pushes.find((p) => p.token === TOK.ownerAr).payload;
assert.equal(frPush.aps.alert.title, 'Écart à la clôture · il manque 120 MAD');
assert.match(arPush.aps.alert.title, /^فرق عند إقفال الصندوق/, 'each phone gets its own language');
assert.equal(frPush.kiwi && frPush.kiwi.kind, 'close-gap');
assert.match(fs.readFileSync('assets/notifications-feed.js', 'utf8'), new RegExp(`'${frPush.kiwi.nav}': \\['notif-feed-open'\\]`), 'the notice, tapped, opens the bell where that closing is');
assert.equal(mails.length, 1, 'one email');
assert.equal(mails[0].to, 'patron@owner.test', 'the contact address wins over the login address');
assert.match(mails[0].subject, /il manque 120 MAD · Boutique Atlas$/);
assert.match(mails[0].text, /Attendu 1 400 MAD, compté 1 280 MAD\. Clôture faite par Sara\./);
assert.match(mails[0].text, /Poste : comptoir/);
assert.ok(!/—/.test(mails[0].subject + mails[0].text), 'no em dash in the email');

reset();
const tiny = await alertCloseGap(env, MERCHANT, { gapCents: -(GAP_ALERT_MIN_CENTS - 1), expectedCents: 1000, countedCents: 901 });
assert.equal(tiny.skipped, 'no-gap', 'under 1 MAD is change, not a gap');
assert.equal(pushes.length + mails.length, 0, 'nobody is disturbed for change');

/* 4. Par la route : une vraie clôture d'une caisse appairée. */
const legacyTill = async (merchant) => {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`kiwi-till-v1:${merchant}`)));
  return Array.from(bytes, (v) => v.toString(16).padStart(2, '0')).join('');
};
const cookie = `kiwi_till=${await legacyTill(MERCHANT)}; kiwi_terminal=${await terminalToken(SECRET, MERCHANT, 'term-gap-123456')}`;
const event = (o) => ({ merchant: MERCHANT, terminalId: 'term-gap-123456', sessionId: 'session-gap', actorId: 'cashier-1',
  openedAt: now - 3600000, occurredAt: now - 1000, ...o });
const post = (body, waitUntil) => postCashSession({ env, waitUntil, request: new Request('https://kiwi.test/api/cash-sessions', {
  method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) }) });

reset();
assert.equal((await post(event({ id: 'gap-open', eventType: 'open', expectedCents: 20000 }))).status, 201);
assert.equal(pushes.length + mails.length, 0, 'opening the till alerts nobody');
const later = [];
const closed = await post(event({ id: 'gap-close', eventType: 'close', expectedCents: 160000, countedCents: 150000, gapCents: -10000, gapReason: 'unrecorded' }), (p) => later.push(p));
assert.equal(closed.status, 201, 'the close is taken');
assert.equal(later.length, 1, 'the alert runs after the response (waitUntil), never before it');
await Promise.all(later);
assert.equal(pushes.length, 2, 'the close with a gap reaches the owner phones');
assert.match(pushes[0].payload.aps.alert.title, /100 MAD/);
assert.equal(mails.length, 1, 'and the owner email');
assert.match(mails[0].text, /Motif : vente ou sortie non saisie\./);

reset();
const again = await post(event({ id: 'gap-close', eventType: 'close', expectedCents: 160000, countedCents: 150000, gapCents: -10000 }));
assert.equal(again.status, 201, 'a resent close is still accepted');
assert.equal(pushes.length + mails.length, 0, 'the same close resent from the queue does not alert twice');

reset();
await post(event({ id: 'even-open', sessionId: 'session-even', eventType: 'open', expectedCents: 20000 }));
const even = await post(event({ id: 'even-close', sessionId: 'session-even', eventType: 'close', expectedCents: 20000, countedCents: 20000, gapCents: 0 }));
assert.equal(even.status, 201);
assert.equal(pushes.length + mails.length, 0, 'a close without a gap alerts nobody');

reset(); failMail = true;
await post(event({ id: 'down-open', sessionId: 'session-down', eventType: 'open', expectedCents: 20000 }));
const down = await post(event({ id: 'down-close', sessionId: 'session-down', eventType: 'close', expectedCents: 20000, countedCents: 15000, gapCents: -5000 }));
assert.equal(down.status, 201, 'a failing mail never fails the close');
assert.equal(pushes.length, 2, 'the phones are still told when the mail is down');
failMail = false;

/* 5. Fermer sans compter : pas d'écart à montrer, donc c'est là qu'un manque se cacherait. */
const blind = (lang) => gapMessage(lang, { gapCents: null, countedCents: null, expectedCents: 79950, by: 'Sara' });
assert.equal(blind('fr').title, 'Caisse fermée sans compter · 799,50 MAD attendus');
assert.equal(blind('fr').body, 'Personne n’a compté le tiroir à la clôture. Clôture faite par Sara.');
assert.equal(blind('en').title, 'Till closed without a count · 799,50 MAD expected');
assert.match(blind('ar').title, /^أُقفل الصندوق دون عدّ · المتوقع 799,50 MAD$/);
const blindClose = async (id, extra = {}) => {
  reset();
  await post(event({ id: id + '-open', sessionId: 's-' + id, eventType: 'open', expectedCents: 50000 }));
  return post(event({ id, sessionId: 's-' + id, eventType: 'close', expectedCents: 79950, ...extra }));
};
assert.equal((await blindClose('blind-1')).status, 201, 'a close without a count is taken');
assert.equal(db.prepare("SELECT counted_cents c, gap_cents g FROM cash_session_events WHERE id = 'blind-1'").get().c, null, 'and kept as not counted, never as a perfect count');
assert.equal(pushes.length, 2, 'the owner phones are told');
assert.match(pushes.find((p) => p.token === TOK.owner).payload.aps.alert.title, /sans compter · 799,50 MAD attendus$/);
assert.equal(pushes[0].payload.kiwi.gapCents, null, 'no made-up gap in the notice');
assert.match(mails[0].text, /clôturée sans compter le tiroir/); assert.match(mails[0].text, /Attendu : 799,50 MAD/);
await post(event({ id: 'blind-1', sessionId: 's-blind-1', eventType: 'close', expectedCents: 79950 }));
assert.equal(pushes.length + mails.length, 3, 'the same close resent does not alert twice');
await blindClose('blind-empty', { expectedCents: 0 }); assert.equal(pushes.length, 2, 'the server raises what the till declares to the opening cash it knows: 500 MAD are in that drawer');
assert.match(pushes[0].payload.aps.alert.title, /500 MAD/);
const blindOf = async (ev) => { reset(); return alertCloseGap(env, ev.merchant || MERCHANT, { gapCents: null, countedCents: null, expectedCents: 79950, at: now, ...ev }); };
db.prepare("INSERT INTO staff_pins (id, merchant, pin, name, role, created_ts) VALUES ('p-owner', ?, 'x', 'Nadia', 'Propriétaire', ?), ('p-cash', ?, 'x', 'Sara', 'Caissier', ?)").run(MERCHANT, now, MERCHANT, now);
assert.equal((await blindOf({ byId: 'p-owner' })).skipped, 'uncounted', 'the owner closing their own till is not told about it');
assert.equal((await blindOf({ byOwner: true })).skipped, 'uncounted', 'nor when they agreed from their phone');
assert.equal((await blindOf({ byId: 'p-cash' })).sent, 2, 'anybody else is');
assert.equal((await blindOf({ expectedCents: 0 })).skipped, 'uncounted', 'an empty drawer needs no count');
assert.equal((await blindOf({ merchant: OTHER })).skipped, 'uncounted', 'a shop that never counts is not disturbed every evening');
assert.equal((await blindOf({ at: now + 31 * 86400000 })).skipped, 'uncounted', 'nor one that stopped counting a month ago');

globalThis.fetch = realFetch;
console.log('close-gap-alert: ok (message FR/EN/AR, owner phones + email, once per close, no alert under 1 MAD or without a gap, a close without a count is told, never blocks the close)');
