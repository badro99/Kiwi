#!/usr/bin/env node
/* Sortie de caisse nommée (functions/api/_till-payee.js), routes réelles sur le
 * vrai schéma. Amira Cafe, 30 nov. 2026 : « Personnel » doit donner la liste
 * des employés et l'avance doit se retrouver déduite à la paie ; « Fournisseurs »
 * pareil, sur le relevé du fournisseur.
 *
 * Tenu ici : la liste de la caisse (noms et rôles, jamais un code), refusée sans
 * caisse ni patron ; le bénéficiaire accepté seulement sur une sortie de la
 * bonne catégorie ; l'avance relue par la paie de la période (journée à 5 h) ;
 * le fournisseur payé reçoit une ligne en attente, une seule même si la caisse
 * renvoie ; une fiche inconnue ne refuse jamais la sortie. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { makeSession, SESS_COOKIE, tillToken, TILL_COOKIE, terminalToken, TERMINAL_COOKIE } from '../functions/auth/_lib.js';
import { onRequestPost as postCash } from '../functions/api/cash-sessions.js';
import { onRequestGet as getPayees, onRequestPost as postPayees, staffFromTeam } from '../functions/api/till-payees.js';
import { onRequestGet as getPay } from '../functions/api/pay-statements.js';
import { readPayee, foldToTeam } from '../functions/api/_till-payee.js';
import { onRequest as middleware, TILL_PATHS } from '../functions/_middleware.js';

const M = 'payee-cafe', OTHER = 'payee-other', SECRET = 'till-payees-test-secret-0123456789';
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
const DB = {
  prepare(sql) {
    const q = String(sql).replace(/\s+/g, ' ').trim();
    let args = [];
    const st = {
      bind(...v) { args = v; return st; },
      async run() { const r = sqlite.prepare(q).run(...args); return { meta: { changes: Number(r.changes) } }; },
      async first() { return sqlite.prepare(q).get(...args) || null; },
      async all() { return { results: sqlite.prepare(q).all(...args) }; },
    };
    return st;
  },
};
const env = { DB, AUTH_SECRET: SECRET };
const now = Date.now();
for (const [m, acc] of [[M, 'acc-payee'], [OTHER, 'acc-other']]) {
  sqlite.prepare(`INSERT INTO accounts (id, email, business, salt, hash, created_ts, status) VALUES (?, ?, 'TEST KIWI', 's', 'h', ?, 'active')`).run(acc, acc + '@example.test', now);
  sqlite.prepare(`INSERT INTO merchant_config (merchant, account_id, features, name, type, status, till_epoch, updated_ts) VALUES (?, ?, '{}', 'TEST KIWI', 'restaurant', 'active', 0, ?)`).run(m, acc, now);
}
const team = { members: [
  { id: 'mem-saad', name: 'Saad Bennani', role: 'serveur', pinCode: '9911', password: 'hunter2', phone: '0600000000' },
  { id: 'mem-aya', firstName: 'Aya', lastName: 'Idrissi', function: 'Cuisine' },
  { id: 'mem-gone', name: 'Ancien', deleted: true },
  { id: 'bad id!', name: 'Bad' },
] };
sqlite.prepare(`INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, 'team', ?, 1, ?)`).run(M, JSON.stringify(team), now);
sqlite.prepare(`INSERT INTO suppliers (id, merchant, name, archived, created_ts, updated_ts) VALUES ('sup-boucher', ?, 'Boucherie Atlas', 0, ?, ?)`).run(M, now, now);
sqlite.prepare(`INSERT INTO suppliers (id, merchant, name, archived, created_ts, updated_ts) VALUES ('sup-old', ?, 'Ancien grossiste', 1, ?, ?)`).run(M, now, now);

const till = `${TILL_COOKIE}=${await tillToken(SECRET, M)}; ${TERMINAL_COOKIE}=${await terminalToken(SECRET, M, 'term-payee-123456')}`;
const tillOther = `${TILL_COOKIE}=${await tillToken(SECRET, OTHER)}`;
const owner = `${SESS_COOKIE}=${await makeSession('acc-payee', SECRET)}`;
const get = async (fn, path, cookie) => {
  const r = await fn({ request: new Request('https://kiwi.test' + path, { headers: cookie ? { Cookie: cookie } : {} }), env });
  return { status: r.status, body: await r.json() };
};
const cash = async (body) => {
  const r = await postCash({ env, request: new Request('https://kiwi.test/api/cash-sessions', { method: 'POST', headers: { 'content-type': 'application/json', cookie: till }, body: JSON.stringify(body) }) });
  return r.status;
};
let n = 0;
const ok = async (name, fn) => { await fn(); n++; };

const t0 = now - 60000;
const base = { merchant: M, terminalId: 'term-payee-123456', sessionId: 'shift-payee', actorId: 'cashier-1', openedAt: t0 };
const sortie = (id, extra) => ({ ...base, id, eventType: 'movement', movementKind: 'out', movementAmountCents: 30000, movementReason: 'Avance · Saad Bennani', occurredAt: t0 + 1000, ...extra });

await ok('the till reads names and roles, never a code, a password or a phone', async () => {
  const r = await get(getPayees, '/api/till-payees?merchant=' + M, till);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.staff.map((s) => [s.id, s.name, s.role]), [['mem-aya', 'Aya Idrissi', 'Cuisine'], ['mem-saad', 'Saad Bennani', 'serveur']]);
  const raw = JSON.stringify(r.body);
  for (const secret of ['9911', 'hunter2', '0600000000', 'pinCode', 'password']) assert.ok(!raw.includes(secret), secret);
  assert.deepEqual(r.body.suppliers, [{ id: 'sup-boucher', name: 'Boucherie Atlas' }], 'archived suppliers stay out');
});
/* Jon's Burgers, 6 déc. 2026 : la caisse du comptoir (appairée, sans session
   du patron) affichait « Liste indisponible » devant 13 fournisseurs. La porte
   du site (functions/_middleware.js › TILL_PATHS) ne laissait pas passer
   /api/till-payees : le handler n'était jamais atteint. */
await ok('a paired till with no owner session gets through the site gate', async () => {
  assert.ok(TILL_PATHS.has('/api/till-payees'), 'listed in TILL_PATHS');
  let passed = false;
  const r = await middleware({ request: new Request('https://kiwi.test/api/till-payees?merchant=' + M, { headers: { Accept: 'application/json', Cookie: till } }), env, next: async () => { passed = true; return new Response('{}'); } });
  assert.ok(passed, 'gate status ' + r.status);
  let stranger = false;
  await middleware({ request: new Request('https://kiwi.test/api/till-payees?merchant=' + M, { headers: { Accept: 'application/json' } }), env, next: async () => { stranger = true; return new Response('{}'); } });
  assert.ok(!stranger, 'no cookie stays out');
});
await ok('the owner reads it too; another shop’s till, a stranger and no cookie do not', async () => {
  assert.equal((await get(getPayees, '/api/till-payees?merchant=' + M, owner)).status, 200);
  assert.equal((await get(getPayees, '/api/till-payees?merchant=' + M, tillOther)).status, 403);
  assert.equal((await get(getPayees, '/api/till-payees?merchant=' + M, '')).status, 403);
  assert.equal((await get(getPayees, '/api/till-payees?merchant=../x', till)).status, 400);
});
await ok('a payee goes with its own category, on a sortie only', async () => {
  assert.equal(await cash({ ...base, id: 'open-1', eventType: 'open', expectedCents: 100000, occurredAt: t0 }), 201);
  assert.equal(await cash(sortie('out-saad', { movementCategory: 'staff', counterpartyActorId: 'staff:mem-saad' })), 201);
  assert.equal(sqlite.prepare("SELECT counterparty_actor_id AS c FROM cash_session_events WHERE id = 'out-saad'").get().c, 'staff:mem-saad');
  assert.equal(await cash(sortie('out-wrong-kind', { movementCategory: 'staff', counterpartyActorId: 'supplier:sup-boucher' })), 422);
  assert.equal(await cash(sortie('out-no-cat', { counterpartyActorId: 'staff:mem-saad' })), 422);
  assert.equal(await cash(sortie('out-meat', { movementCategory: 'meat', counterpartyActorId: 'staff:mem-saad' })), 422);
  assert.equal(await cash(sortie('in-payee', { movementKind: 'in', counterpartyActorId: 'staff:mem-saad' })), 422);
  assert.equal(await cash(sortie('out-bad-id', { movementCategory: 'supplier', counterpartyActorId: 'supplier:x' })), 422);
  assert.equal(await cash(sortie('out-plain', { movementCategory: 'staff' })), 201, 'a staff sortie without a name is still taken');
  assert.equal(readPayee('staff:mem-1', { eventType: 'close' }).error, 'payee-on-non-sortie');
});
await ok('what each person took this month: the owner sees it, the shared till does not', async () => {
  assert.equal(await cash(sortie('out-saad-2', { movementAmountCents: 10000, movementCategory: 'staff', counterpartyActorId: 'staff:mem-saad', occurredAt: t0 + 2000 })), 201);
  const r = await get(getPayees, '/api/till-payees?merchant=' + M, owner);
  /* out-plain (no payee, « Avance · Saad Bennani ») counts for Saad too. */
  assert.equal(r.body.staff.find((s) => s.id === 'mem-saad').monthCents, 70000);
  assert.equal(r.body.staff.find((s) => s.id === 'mem-aya').monthCents, 0);
  const t = await get(getPayees, '/api/till-payees?merchant=' + M, till);
  assert.ok(t.body.staff.every((s) => !('monthCents' in s)), 'no pay figure reaches the till');
});
await ok('payroll reads the till advances of the period, per member, with each line', async () => {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t0 - 5 * 3600000));
  const r = await get(getPay, `/api/pay-statements?merchant=${M}&periodStart=${day}&periodEnd=${day}`, owner);
  assert.equal(r.status, 200);
  assert.equal(r.body.tillAdvances['mem-saad'].cents, 70000);
  assert.equal(r.body.tillAdvances['mem-saad'].count, 3);
  assert.equal(r.body.tillAdvances['mem-saad'].lines[0].reason, 'Avance · Saad Bennani');
  assert.equal(r.body.tillAdvances['mem-aya'], undefined);
  const before = await get(getPay, `/api/pay-statements?merchant=${M}&periodStart=2026-01-01&periodEnd=2026-01-07`, owner);
  assert.deepEqual(before.body.tillAdvances, {}, 'another period sees none');
  assert.equal((await get(getPay, `/api/pay-statements?merchant=${M}&periodStart=${day}&periodEnd=${day}`, till)).status, 403, 'the till never reads payroll');
});
await ok('a supplier paid from the drawer lands on their statement, pending, once', async () => {
  const body = sortie('out-boucher', { movementAmountCents: 85000, movementReason: 'Fournisseur · Boucherie Atlas', movementCategory: 'supplier', counterpartyActorId: 'supplier:sup-boucher' });
  assert.equal(await cash(body), 201);
  assert.equal(await cash(body), 201, 'a replay is taken');
  const rows = sqlite.prepare("SELECT * FROM money_ledger WHERE merchant = ? AND party_type = 'supplier'").all(M);
  assert.equal(rows.length, 1, 'one ledger line, even after a replay');
  const r = rows[0];
  assert.deepEqual([r.party_id, r.direction, r.kind, r.method, r.amount_cents, r.status, r.idem_key], ['sup-boucher', 'out', 'payment', 'cash', 85000, 'pending', 'cash:out-boucher']);
  assert.match(r.created_by, /^Caisse/);
  /* The id of a stored staff advance, replayed as a supplier payment. */
  const forged = sortie('out-saad', { movementAmountCents: 999999, movementCategory: 'supplier', counterpartyActorId: 'supplier:sup-legume' });
  sqlite.prepare(`INSERT INTO suppliers (id, merchant, name, archived, created_ts, updated_ts) VALUES ('sup-legume', ?, 'Primeur', 0, ?, ?)`).run(M, now, now);
  assert.equal(await cash(forged), 201, 'a replay reusing the id is taken (and ignored)');
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS c FROM money_ledger WHERE merchant = ?").get(M).c, 1, 'it reaches no other supplier’s statement');
});
await ok('an unknown or archived supplier never refuses the sortie and writes no ledger line', async () => {
  assert.equal(await cash(sortie('out-ghost', { movementCategory: 'supplier', counterpartyActorId: 'supplier:sup-ghost' })), 201);
  assert.equal(await cash(sortie('out-archived', { movementCategory: 'supplier', counterpartyActorId: 'supplier:sup-old' })), 201);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS c FROM money_ledger WHERE merchant = ?").get(M).c, 1);
});
await ok('someone not in the list: the cashier types the name, the owner is asked to add them', async () => {
  assert.equal(await cash(sortie('out-karim', { movementAmountCents: 20000, movementReason: 'Avance · Karim', movementCategory: 'staff', counterpartyActorId: 'staff:_new', occurredAt: t0 + 3000 })), 201);
  assert.equal(await cash(sortie('out-karim-2', { movementAmountCents: 5000, movementReason: 'Avance · karim · taxi', movementCategory: 'staff', counterpartyActorId: 'staff:_new', occurredAt: t0 + 4000 })), 201);
  assert.equal(await cash(sortie('out-souk', { movementAmountCents: 12000, movementReason: 'Fournisseur · Épicerie du Souk', movementCategory: 'supplier', counterpartyActorId: 'supplier:_new', occurredAt: t0 + 5000 })), 201);
  assert.equal(await cash(sortie('out-saad-typed', { movementAmountCents: 1000, movementReason: 'Avance · Saad Bennani', movementCategory: 'staff', counterpartyActorId: 'staff:_new', occurredAt: t0 + 6000 })), 201);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS c FROM money_ledger WHERE merchant = ?").get(M).c, 1, 'an unknown supplier writes nothing yet');
  const r = await get(getPayees, '/api/till-payees?merchant=' + M + '&newcomers=1', owner);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.newcomers.map((x) => [x.kind, x.name, x.cents, x.count]),
    [['supplier', 'Épicerie du Souk', 12000, 1], ['staff', 'karim', 25000, 2]], 'one proposal per name; a name already in the team is not proposed');
  assert.equal((await get(getPayees, '/api/till-payees?merchant=' + M + '&newcomers=1', till)).status, 403, 'the till never reads the proposals');
});
await ok('payroll finds the typed name once that person is in the team', async () => {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t0 - 5 * 3600000));
  const r = await get(getPay, `/api/pay-statements?merchant=${M}&periodStart=${day}&periodEnd=${day}`, owner);
  assert.equal(r.body.tillAdvances['name:karim'].cents, 25000);
});
await ok('« add » for a supplier creates the card and puts the past till payments on its statement', async () => {
  const post = async (cookie, body) => {
    const res = await postPayees({ env, request: new Request('https://kiwi.test/api/till-payees', { method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) }) });
    return { status: res.status, body: await res.json() };
  };
  assert.equal((await post(till, { merchant: M, action: 'adopt-supplier', name: 'Épicerie du Souk' })).status, 403, 'the till cannot add a supplier');
  const done = await post(owner, { merchant: M, action: 'adopt-supplier', name: 'Épicerie du Souk' });
  assert.equal(done.status, 200);
  assert.equal(done.body.posted, 1);
  const line = sqlite.prepare("SELECT * FROM money_ledger WHERE merchant = ? AND idem_key = 'cash:out-souk'").get(M);
  assert.deepEqual([line.party_id, line.amount_cents, line.status], [done.body.supplier.id, 12000, 'pending']);
  const again = await post(owner, { merchant: M, action: 'adopt-supplier', name: 'epicerie du souk' });
  assert.equal(again.body.supplier.id, done.body.supplier.id, 'the same name finds the same card');
  assert.equal(again.body.posted, 0, 'and writes nothing twice');
  const r = await get(getPayees, '/api/till-payees?merchant=' + M + '&newcomers=1', owner);
  assert.deepEqual(r.body.newcomers.map((x) => x.name), ['karim'], 'once added, no longer proposed');
});
/* Supermarché, 30 déc. 2026 : payé hors du tiroir, ou plus tard (./_till-paid.js). */
await ok('« paid » : another shop is refused, the team waits for approval, the owner posts, a replay changes nothing', async () => {
  const post = async (cookie, body) => {
    const res = await postPayees({ env, request: new Request('https://kiwi.test/api/till-payees', { method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify({ merchant: M, action: 'paid', ...body }) }) });
    return { status: res.status, body: await res.json() };
  };
  const rows = (key) => sqlite.prepare('SELECT kind, direction, method, amount_cents, status, ref, party_id FROM money_ledger WHERE merchant = ? AND idem_key LIKE ? ORDER BY idem_key').all(M, key + '%');
  const drawer = () => sqlite.prepare("SELECT COUNT(*) AS n FROM cash_session_events WHERE merchant = ?").get(M).n;
  const was = drawer();
  const later = { id: 'paid-later-0001', method: 'later', category: 'drinks', amountCents: 40000, occurredAt: Date.now(), supplierId: 'sup-boucher', dueDays: 15 };
  assert.equal((await post('', later)).status, 403, 'nobody');
  assert.equal((await post(tillOther, later)).status, 403, 'the till of another shop');
  assert.equal((await post(till, later)).status, 200);
  assert.equal((await post(till, later)).status, 200, 'sent again');
  let l = rows('paid:paid-later-0001');
  assert.equal(l.length, 1, 'one bill');
  assert.deepEqual([l[0].kind, l[0].direction, l[0].amount_cents, l[0].status], ['bill', 'in', 40000, 'pending'], 'a till without a proven owner waits for approval');
  assert.match(l[0].ref, /^due:\d{4}-\d{2}-\d{2}$/);
  assert.equal((await post(owner, { ...later, id: 'paid-own-000001', method: 'transfer', dueDays: undefined })).status, 200);
  l = rows('paid:paid-own-000001');
  assert.deepEqual(l.map((x) => [x.kind, x.method, x.status]), [['payment', 'transfer', 'posted'], ['bill', 'other', 'posted']], 'today\'s delivery: its bill and what pays it');
  assert.equal((await post(owner, { id: 'paid-light-0001', method: 'own', category: 'energy', amountCents: 25000, occurredAt: Date.now() })).status, 200);
  await post(owner, { id: 'paid-light-0001', method: 'own', category: 'energy', amountCents: 25000, occurredAt: Date.now() });
  const list = JSON.parse(sqlite.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'expenses'").get(M).data).list.filter((x) => x.id === 'xp_till_paid-light-0001');
  assert.deepEqual(list.map((x) => [x.amountCents, x.method, x.category]), [[25000, 'own', 'energy']], 'one expense, once');
  assert.equal((await post(owner, { ...later, id: 'paid-noone-0001', supplierId: '' })).body.error, 'supplier-required', 'paying later needs to know whom');
  assert.equal((await post(owner, { ...later, id: 'paid-cash-00001', method: 'cash' })).body.error, 'bad-method', 'drawer cash never goes this way');
  assert.equal((await post(owner, { ...later, id: 'paid-neg-000001', amountCents: -5 })).body.error, 'bad-amount');
  assert.equal(drawer(), was, 'the drawer journal never moved');
});
await ok('the roster helper drops deleted members and malformed ids', async () => {
  assert.deepEqual(staffFromTeam({ members: [{ id: 'a1', name: ' Nora  B ' }, { id: 'a1', name: 'dup' }, null, { id: 'x' }] }), [{ id: 'a1', name: 'Nora B', role: '' }]);
  assert.deepEqual(staffFromTeam(null), []);
});

/* Mabs Outfitters, 7 déc. 2026 : le patron ouvrait Équipe et ne voyait pas
   ce que chacun avait pris à la caisse. La plupart des avances portaient un
   nom tapé (« Touiba ») ou rien qu'un motif (« Ikram ») : elles rejoignent la
   fiche, et la page Équipe lit le mois par employé. */
await ok('typed names and bare motifs join the team card; the Team page reads the month', async () => {
  const f = foldToTeam({
    'mem-x': { cents: 100, count: 1, lines: [{ at: 2, amountCents: 100, reason: 'Avance · Touaiba · loyer' }] },
    'name:touiba': { cents: 50, count: 1, lines: [{ at: 1, amountCents: 50, reason: 'Avance · Touiba' }] },
    'name:ikram': { cents: 20, count: 1, lines: [{ at: 3, amountCents: 20, reason: 'Ikram' }] },
    'name:mbarek': { cents: 7, count: 1, lines: [{ at: 4, amountCents: 7, reason: 'Mbarek' }] },
  }, [{ id: 'mem-x', firstName: 'Touaiba' }, { id: 'mem-i', firstName: 'Ikram', lastName: 'Alaoui' }, { id: 'mem-z', name: 'Zed', deleted: true }]);
  assert.deepEqual([f['mem-x'].cents, f['mem-x'].count, f['mem-x'].lines.map((l) => l.at)], [150, 2, [1, 2]], 'one letter off, same card');
  assert.equal(f['mem-i'].cents, 20, 'first name alone finds the card');
  assert.deepEqual([f['name:mbarek'].cents, f['name:mbarek'].name], [7, 'Mbarek'], 'nobody by that name stays under it');
  const two = foldToTeam({ 'name:sara': { cents: 5, count: 1, lines: [] } }, [{ id: 'a', firstName: 'Sara', lastName: 'A' }, { id: 'b', firstName: 'Sara', lastName: 'B' }]);
  assert.ok(two['name:sara'], 'two Saras: the money is not given to either');

  assert.equal(await cash(sortie('out-typed', { movementAmountCents: 5000, movementReason: 'Avance · aya idrissi', movementCategory: 'staff', counterpartyActorId: 'staff:_new', occurredAt: t0 + 3000 })), 201);
  assert.equal(await cash(sortie('out-stranger', { movementAmountCents: 2500, movementReason: 'Avance · Mbarek', movementCategory: 'staff', counterpartyActorId: 'staff:_new', occurredAt: t0 + 4000 })), 201);
  assert.equal(await cash(sortie('out-motif', { movementAmountCents: 999, movementReason: 'avance salaire du mois', movementCategory: 'staff', occurredAt: t0 + 5000 })), 201);
  const month = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit' }).format(new Date(t0 - 5 * 3600000));
  const r = await get(getPayees, `/api/till-payees?merchant=${M}&advances=${month}`, owner);
  assert.equal(r.status, 200);
  const list = await get(getPayees, '/api/till-payees?merchant=' + M, owner);
  assert.deepEqual([r.body.members['mem-saad'].name, r.body.members['mem-saad'].cents], ['Saad Bennani', list.body.staff.find((s) => s.id === 'mem-saad').monthCents], 'the Team page and the till agree');
  assert.deepEqual([r.body.members['mem-aya'].name, r.body.members['mem-aya'].cents], ['Aya Idrissi', 5000], 'the typed full name lands on Aya');
  assert.deepEqual(r.body.others.find((o) => o.name === 'Mbarek')?.cents, 2500, 'a stranger stays apart, under the typed name');
  assert.ok(!r.body.others.some((o) => /salaire/.test(o.name)), 'a sentence is not a name');
  const raw = JSON.stringify(r.body);
  for (const secret of ['9911', 'hunter2', '0600000000']) assert.ok(!raw.includes(secret), secret);
  assert.equal((await get(getPayees, `/api/till-payees?merchant=${M}&advances=${month}`, till)).status, 403, 'pay figures never reach the till');
  assert.equal((await get(getPayees, `/api/till-payees?merchant=${M}&advances=2026-13`, owner)).status, 400);
  assert.deepEqual((await get(getPayees, `/api/till-payees?merchant=${M}&advances=2026-01`, owner)).body.members, {}, 'another month sees none');
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t0 - 5 * 3600000));
  const pay = await get(getPay, `/api/pay-statements?merchant=${M}&periodStart=${day}&periodEnd=${day}`, owner);
  assert.equal(pay.body.tillAdvances['mem-aya'].cents, 5000, 'payroll offers it on her card too');
});
console.log(`✓ till-payees-test · ${n} checks, sorties nommées (équipe, fournisseurs, paie)`);
