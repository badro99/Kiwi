#!/usr/bin/env node
/* Un plat en plus sur une commande à emporter déjà partie, joué sur les vraies
 * routes et une vraie base (SQLite).
 *
 *   node tools/takeaway-more-test.mjs
 *
 * Jusqu'au 24 décembre 2026, une harira ajoutée au comptoir était facturée sans
 * que la cuisine la voie : ni bon, ni tablette, ni serveur. Elle rejoint
 * maintenant SA commande (functions/api/order/_queue-more.js). Ce qui doit tenir :
 *  · un geste rejoué (réseau tombé) n'ajoute rien, même quand le plat a été
 *    annulé entre-temps ;
 *  · ce que la cuisine a fini reste fini, seul le plat en plus est à faire ;
 *  · une commande de téléphone corrigée au comptoir arrive en cuisine telle que
 *    la note la dit ;
 *  · une fois acceptée, aucun plat ne part par ce chemin : il faut l'annulation,
 *    au code d'une personne ;
 *  · une boisson remise au comptoir ne passe pas par la cuisine ;
 *  · un refus n'écrit rien. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequestPost as queue } from '../functions/api/order/queue.js';
import { MAX_LINES } from '../functions/api/order/_queue-shared.js';
import { tillToken, TILL_COOKIE, tillActorProof } from '../functions/auth/_lib.js';

const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
const SHOP = 'more-fixture', OTHER = 'more-other', secret = 'synthetic-more-secret', now = Date.now();
let onWrite = null;   // une fois : ce qui se passe entre la lecture et l'écriture
const DB = {
  prepare(query) { let args = []; return {
    bind(...values) { args = values.map((v) => (v === undefined ? null : v)); return this; },
    first() { if (onWrite && /^UPDATE orders SET lines/.test(query)) { const go = onWrite; onWrite = null; go(); } return sql.prepare(query).get(...args) || null; },
    all() { return { results: sql.prepare(query).all(...args) }; },
    run() { return { meta: { changes: sql.prepare(query).run(...args).changes } }; },
  }; },
  batch(statements) {
    sql.exec('BEGIN IMMEDIATE');
    try { const out = statements.map((s) => s.run()); sql.exec('COMMIT'); return out; } catch (e) { sql.exec('ROLLBACK'); throw e; }
  },
};
const env = { DB, AUTH_SECRET: secret };
for (const m of [SHOP, OTHER]) sql.prepare("INSERT INTO merchant_config(merchant,features,type,name,status,updated_ts) VALUES (?, '{}', 'restaurant', 'Fixture', 'active', ?)").run(m, now);
const actorProof = await tillActorProof(secret, SHOP, { id: 'fixture-manager', name: 'Fixture Manager', role: 'manager' });
const cookies = { [SHOP]: `${TILL_COOKIE}=${await tillToken(secret, SHOP)}`, [OTHER]: `${TILL_COOKIE}=${await tillToken(secret, OTHER)}` };
async function post(body, merchant = SHOP) {
  const request = new Request('https://kiwi.test/api/order/queue', { method: 'POST', headers: { Cookie: cookies[merchant], 'Content-Type': 'application/json' }, body: JSON.stringify({ merchant, ...body }) });
  const r = await queue({ env, request, waitUntil() {} });
  return { status: r.status, body: await r.json() };
}
let seq = 0;
const mint = (at = Date.now()) => `ord-${at.toString(36)}-t${String(++seq).padStart(7, '0')}`;
const dish = (uid, name, unitPrice, more = {}) => ({ uid, id: 'p_' + name.toLowerCase(), name, qty: 1, unitPrice, station: 'cuisine', ...more });
const kefta = () => dish('u-kefta', 'Kefta', 68), tea = () => dish('u-the', 'Thé', 15, { station: 'bar' }), harira = (uid = 'u-har') => dish(uid, 'Harira', 25);
const row = (id) => { const o = sql.prepare('SELECT * FROM orders WHERE id = ?').get(id); return o && { ...o, lines: JSON.parse(o.lines) }; };
const names = (id) => row(id).lines.map((l) => `${l.qty} ${l.name}`).join(', ');
async function sent(lines, extra = {}) {
  const id = mint(), r = await post({ create: { id, mode: 'takeout', lines, ...extra } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return id;
}
const more = (order, lines, extra = {}, id = mint()) => post({ create: { id, more: order, mode: 'takeout', lines, ...extra } });
/* Une commande de téléphone attend le comptoir, frais compris dans son total. */
function phoned(lines, total) {
  const id = mint();
  sql.prepare("INSERT INTO orders(id,merchant,number,mode,status,lines,total,channel,created_ts,updated_ts) VALUES (?,?,77,'takeout','pending',?,?,'kiwi',?,?)").run(id, SHOP, JSON.stringify(lines), total, now, now);
  return id;
}

let passed = 0;
async function check(label, run) { await run(); passed++; console.log('  ✓ ' + label); }

console.log('■ Plats en plus sur une commande à emporter');

await check('le plat rejoint sa commande : même numéro, note plus haute, aucune seconde commande', async () => {
  const id = await sent([kefta(), tea()]), was = row(id), gesture = mint();
  const r = await more(id, [harira()], {}, gesture);
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.id, r.body.more, r.body.number, r.body.total, r.body.status], [id, gesture, was.number, 108, 'accepted']);
  assert.equal(names(id), '1 Kefta, 1 Thé, 1 Harira');
  assert.deepEqual(row(id).lines.map((l) => l.more || ''), ['', '', gesture], 'seul le nouveau plat est « en plus »');
  assert.equal(row(gesture), undefined, 'le geste n\'est pas une commande');
  assert.ok(row(id).updated_ts > was.updated_ts, 'les autres écrans le relisent');
});

await check('le même geste rejoué ne double rien', async () => {
  const id = await sent([kefta()]), gesture = mint();
  await more(id, [harira()], {}, gesture);
  const once = row(id), again = await more(id, [harira()], {}, gesture);
  assert.equal(again.body.replayed, true);
  assert.equal(again.body.total, 93);
  assert.deepEqual(row(id), once);
});

await check('un plat en plus annulé ne revient pas quand la caisse redit son geste', async () => {
  const id = await sent([kefta()]), gesture = mint();
  const uid = (await more(id, [harira()], {}, gesture)).body.remainingLines.at(-1).uid;
  const gone = await post({ actorProof, voidLine: { orderId: id, lineId: uid, qty: 1, reason: 'item_cancelled', immediate: true, requestId: 'voi-0123456789abcdef-' + seq } });
  assert.equal(gone.status, 200, JSON.stringify(gone.body));
  assert.equal(names(id), '1 Kefta');
  const again = await more(id, [harira()], {}, gesture);
  assert.equal(again.body.replayed, true);
  assert.equal(names(id), '1 Kefta');
  assert.equal(row(id).total, 68);
});

await check('deux fois le même plat, deux gestes : deux plats, chacun son identifiant', async () => {
  const id = await sent([kefta()]);
  await more(id, [harira('same')]);
  await more(id, [harira('same')]);
  const lines = row(id).lines;
  assert.equal(names(id), '1 Kefta, 1 Harira, 1 Harira');
  assert.equal(new Set(lines.map((l) => l.uid)).size, 3);
});

await check('commande déjà prête : l\'ancien reste prêt, seul le plat en plus est à faire', async () => {
  const id = await sent([kefta(), tea()]);
  assert.equal((await post({ id, status: 'ready' })).status, 200);
  assert.equal(row(id).status, 'ready');
  const r = await more(id, [harira()]);
  assert.equal(r.body.status, 'accepted');
  assert.deepEqual(row(id).lines.map((l) => !!l.stationReady), [true, true, false]);
  assert.equal(sql.prepare('SELECT ready_ts FROM order_course WHERE order_id = ?').get(id)?.ready_ts ?? null, null, '« prête » n\'est plus vrai');
});

await check('payée et finie en cuisine : elle reste payée, et le plat en plus est à faire', async () => {
  const id = await sent([kefta()]);
  await post({ id, status: 'ready' });
  assert.equal((await post({ id, status: 'served', paid: true })).status, 200);
  const r = await more(id, [harira()]);
  assert.equal(r.status, 200);
  assert.equal(row(id).status, 'served');
  assert.ok(row(id).paid_ts, 'toujours payée');
  assert.deepEqual(row(id).lines.map((l) => !!l.stationReady), [true, false]);
  assert.equal(sql.prepare('SELECT ready_ts FROM order_course WHERE order_id = ?').get(id).ready_ts, null);
});

await check('une vente remise au comptoir : la boisson en plus est remise aussi', async () => {
  const id = await sent([{ ...tea(), handNow: true, stationAccepted: true, stationReady: true }], { handNow: true });
  const first = row(id).lines[0];
  assert.equal(first.handNow, true, 'la vente est bien « remise tout de suite »');
  await more(id, [dish('u-jus', 'Jus', 22.5, { station: 'bar' })]);
  const last = row(id).lines.at(-1);
  assert.deepEqual([last.handNow, last.stationAccepted, last.stationReady], [true, true, true]);
});

await check('téléphone corrigé avant la cuisine : quantités, note et plat retiré suivent, les frais restent', async () => {
  const id = phoned([{ ...kefta(), qty: 2 }, tea(), harira()], 191);   // 176 de plats, 15 de livraison
  const r = await more(id, [dish('u-jus', 'Jus', 22.5)], { keep: [{ uid: 'u-kefta', qty: 1, note: 'sans oignon' }, { uid: 'u-har', qty: 1 }] });
  assert.equal(r.status, 200);
  assert.equal(names(id), '1 Kefta, 1 Harira, 1 Jus');
  assert.equal(row(id).lines[0].note, 'sans oignon');
  assert.equal(row(id).total, 130.5, '68 + 25 + 22,50 + 15 de livraison');
  assert.equal(row(id).status, 'pending');
  assert.ok(row(id).lines.every((l) => !l.more), 'rien n\'est « en plus » pour une cuisine qui n\'a rien reçu');
});

await check('un plat que la cuisine a déjà pris ne part pas par ce chemin', async () => {
  const id = phoned([{ ...kefta(), stationAccepted: true }, tea()], 83);
  await more(id, [], { keep: [{ uid: 'u-the', qty: 1 }] });
  assert.equal(names(id), '1 Kefta, 1 Thé');
});

await check('acceptée entre-temps par une autre caisse : rien ne part sans code, le plat en plus arrive et la réponse le dit', async () => {
  const id = phoned([kefta(), tea()], 83);
  assert.equal((await post({ id, status: 'accepted' })).status, 200);
  const r = await more(id, [harira()], { keep: [{ uid: 'u-kefta', qty: 1 }] });
  assert.deepEqual([r.status, r.body.uncut, r.body.total], [200, true, 108]);
  assert.equal(names(id), '1 Kefta, 1 Thé, 1 Harira');
  assert.ok(row(id).lines.at(-1).more, 'la cuisine a déjà le reste : celui-ci est « en plus »');
  const was = row(id), alone = await more(id, [], { keep: [{ uid: 'u-kefta', qty: 1 }] });
  assert.deepEqual([alone.status, alone.body.uncut, alone.body.remainingLines.length], [200, true, 3]);
  assert.deepEqual(row(id), was, 'rien à écrire');
  sql.prepare('UPDATE orders SET status = \'pending\', paid_ts = ? WHERE id = ?').run(now, id);
  assert.equal((await more(id, [], { keep: [{ uid: 'u-kefta', qty: 1 }] })).body.uncut, true, 'payée non plus');
  assert.equal(names(id), '1 Kefta, 1 Thé, 1 Harira');
});

await check('la commande d\'une table ne se complète pas par ici', async () => {
  const id = mint();
  sql.prepare("INSERT INTO orders(id,merchant,number,mode,table_no,status,lines,total,created_ts,updated_ts) VALUES (?,?,78,'table','4','pending',?,68,?,?)").run(id, SHOP, JSON.stringify([kefta()]), now, now);
  const r = await more(id, [harira()], { keep: [] });
  assert.deepEqual([r.status, r.body.error], [409, 'not-takeaway']);
  assert.equal(names(id), '1 Kefta');
});

await check('un menu gardé garde ses parts, un menu retiré les emporte', async () => {
  const menu = [dish('m', 'Formule', 90, { kind: 'formula', formulaUid: 'f1', qty: 2 }), dish('m1', 'Salade', 0, { kind: 'formula-part', formulaUid: 'f1', qty: 2 }), dish('m2', 'Eau', 0, { kind: 'formula-part', formulaUid: 'f1', qty: 2 })];
  const kept = phoned([...menu, tea()], 195);
  await more(kept, [], { keep: [{ uid: 'm', qty: 1 }, { uid: 'u-the', qty: 1 }] });
  assert.equal(names(kept), '1 Formule, 1 Salade, 1 Eau, 1 Thé');
  assert.equal(row(kept).total, 105);
  const left = phoned([...menu, tea()], 195);
  await more(left, [], { keep: [{ uid: 'u-the', qty: 1 }] });
  assert.equal(names(left), '1 Thé');
  assert.equal(row(left).total, 15);
});

await check('trop de lignes : refus, rien d\'écrit', async () => {
  const id = await sent(Array.from({ length: MAX_LINES - 1 }, (_, i) => dish('l' + i, 'Plat' + i, 10))), was = row(id);
  const r = await more(id, [harira('a'), harira('b')]);
  assert.deepEqual([r.status, r.body.error, r.body.max, r.body.sent], [400, 'too-many-lines', MAX_LINES, MAX_LINES + 1]);
  assert.deepEqual(row(id), was);
  assert.equal((await more(id, [harira('a')])).status, 200, 'la dernière place reste ouverte');
});

await check('commande inconnue : à réessayer si elle vient de naître, jamais sinon', async () => {
  const young = await more(mint(), [harira()]), old = await more(mint(now - 3600000), [harira()]);
  assert.deepEqual([young.status, young.body.error, young.body.retry], [409, 'order-not-found', true]);
  assert.deepEqual([old.status, old.body.error, old.body.retry], [409, 'order-not-found', undefined]);
});

await check('commande annulée ou d\'un autre commerce : rien ne s\'y ajoute', async () => {
  const id = await sent([kefta()]);
  const stranger = await post({ create: { id: mint(), more: id, mode: 'takeout', lines: [harira()] } }, OTHER);
  assert.equal(stranger.body.error, 'order-not-found');
  sql.prepare("UPDATE orders SET status = 'rejected' WHERE id = ?").run(id);
  const r = await more(id, [harira()]);
  assert.deepEqual([r.status, r.body.error, r.body.status], [409, 'order-closed', 'rejected']);
  assert.equal(names(id), '1 Kefta');
});

await check('un geste vide, ou qui viderait la commande, est refusé', async () => {
  const id = phoned([kefta()], 68);
  assert.equal((await more(id, [])).body.error, 'empty-order');
  assert.equal((await more(id, [], { keep: [] })).body.error, 'empty-order');
  assert.equal((await more(id, [harira()], {}, id)).body.error, 'bad-id', 'une commande ne se complète pas elle-même');
  assert.equal(names(id), '1 Kefta');
});

await check('la cuisine marque un plat au même instant : on relit, aucun des deux gestes ne se perd', async () => {
  const id = await sent([kefta(), tea()]);
  onWrite = () => {
    const o = row(id); o.lines[0].stationAccepted = true;
    sql.prepare('UPDATE orders SET lines = ?, updated_ts = updated_ts + 5 WHERE id = ?').run(JSON.stringify(o.lines), id);
  };
  const r = await more(id, [harira()]);
  assert.equal(r.status, 200);
  assert.equal(onWrite, null, 'la course a bien eu lieu');
  assert.equal(names(id), '1 Kefta, 1 Thé, 1 Harira');
  assert.equal(row(id).lines[0].stationAccepted, true);
});

console.log(`\n✓ takeaway-more : ${passed} cas`);
