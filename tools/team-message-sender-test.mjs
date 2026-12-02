#!/usr/bin/env node
/* team-message-sender-test · a message sent from the till to staff carries the
 * name of the person who proved their code at the till (scorecard 661).
 *
 * Before: every message read « Caisse », whoever typed it. Now the till sends
 * the signed identity /api/pin/verify gave the person at the counter
 * (actorProof, five minutes, bound to this merchant) and /api/team/live writes
 * that name as the sender. A missing, tampered, expired or foreign proof never
 * blocks the message and never lends a name: it is sent as « Caisse », as
 * before. A display name typed by the client is never trusted.
 *
 * Runs the real route against the server fixture's SQLite. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fixture } from './server-money-fixture.mjs';
import { tillToken, TILL_COOKIE, tillActorProof } from '../functions/auth/_lib.js';
import { onRequestPost as teamLive } from '../functions/api/team/live.js';

const ROOT = path.resolve(import.meta.dirname, '..');
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const f = await fixture(ROOT), { merchant } = f;
const prepare = f.DB.prepare.bind(f.DB);
f.DB.prepare = (query) => { const statement = prepare(query); for (const method of ['first', 'all']) { const run = statement[method].bind(statement); statement[method] = async (...a) => run(...a); } return statement; };
const till = `${TILL_COOKIE}=${await tillToken(f.env.AUTH_SECRET, merchant)}`;
const send = async (body) => {
  const res = await teamLive({ env: f.env, request: new Request('https://kiwi.test/api/team/live', { method: 'POST', headers: { Cookie: till, 'Content-Type': 'application/json' }, body: JSON.stringify({ merchant, action: 'message', target: 'ALL', text: 'Réunion à 15 h', ...body }) }) });
  return { status: res.status, body: await res.json() };
};

const nadia = { id: 'mgr-nadia', name: 'Nadia Alaoui', role: 'manager' };
const proof = await tillActorProof(f.env.AUTH_SECRET, merchant, nadia);

let r = await send({});
ok(r.status === 200 && r.body.message.sender === 'Caisse' && !r.body.message.senderId, 'no proof: sent as « Caisse », as before');

r = await send({ actorProof: proof });
ok(r.status === 200 && r.body.message.sender === 'Nadia Alaoui', 'a proven code at the till signs the message with that name (got ' + r.body.message.sender + ')');
ok(r.body.message.senderId === 'mgr-nadia', 'and the staff id travels with it');

r = await send({ actorProof: proof, sender: 'Le patron', senderName: 'Le patron' });
ok(r.body.message.sender === 'Nadia Alaoui', 'a name typed by the client is ignored');
r = await send({ sender: 'Le patron' });
ok(r.body.message.sender === 'Caisse', 'even without a proof');

const [payload, sig] = proof.split('.');
const forged = Buffer.from(JSON.stringify({ merchant, id: 'owner', name: 'Propriétaire', role: 'owner', exp: Date.now() + 60000 })).toString('base64url') + '.' + sig;
r = await send({ actorProof: forged });
ok(r.status === 200 && r.body.message.sender === 'Caisse' && !r.body.message.senderId, 'a tampered proof lends no name and does not block the message');
r = await send({ actorProof: await tillActorProof(f.env.AUTH_SECRET, 'server-other-shop', nadia) });
ok(r.body.message.sender === 'Caisse', 'a proof from another shop lends no name');
r = await send({ actorProof: payload });
ok(r.status === 200 && r.body.message.sender === 'Caisse', 'a malformed proof neither');

const stored = JSON.parse(f.sql.prepare("SELECT data FROM store_docs WHERE merchant=? AND feature='team-messages'").get(merchant).data).messages;
ok(stored.filter((m) => m.sender === 'Nadia Alaoui').length === 2 && stored.every((m) => !/patron/i.test(m.sender)), 'the stored messages carry the proven names only');
ok(!JSON.stringify(stored).includes(proof), 'the proof itself is never stored');

/* The till sends the identity it holds; the employee app already shows message.sender. */
const app = fs.readFileSync(path.join(ROOT, 'assets/caisse-app.js'), 'utf8');
ok(/action: 'message', target: msgTargetId, text, actorProof: window\.KiwiCaissePairing\?\.lastOperator\?\.\(\)\?\.actorProof \|\| ''/.test(app), 'the till sends the proof of the person at the counter');
ok(/esc\(message\.sender \|\| data\.store\.name\)/.test(fs.readFileSync(path.join(ROOT, 'assets/employee-trade-shell.js'), 'utf8')), 'the employee app shows the sender');

f.close();
console.log('✓ team message sender: ' + checks + ' checks');
