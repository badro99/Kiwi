/* Revue CodeRabbit du 9 déc. 2026 : ce que chaque correctif doit continuer de tenir.
 * Les gardes sont appelées pour de bon (vraies sessions signées, palier inscrit
 * dans session_tiers, base du banc d'argent) ; quelques lignes vérifient
 * seulement qu'une garde reste branchée là où une route ne se laisse pas
 * appeler seule. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixture } from './server-money-fixture.mjs';
import { DEMO_MERCHANTS, makeSession, SESS_COOKIE, tillToken, TILL_COOKIE } from '../functions/auth/_lib.js';
import { recordSessionTier } from '../functions/auth/_session-tier.js';
import { keepServerFolios, foliosFromDesk } from '../functions/api/hotel/_folio-paid-guard.js';
import { namesServiceVisit, replayVisit } from '../functions/api/_sale-visit-guards.js';
import { expireAvance } from '../functions/api/_retail-balances.js';
import { owner as agentOwner } from '../functions/api/agent/_core.js';
import { resolveStayActor } from '../functions/api/hotel/_stay-events.js';
import { authorise as pastSalesAuthorise } from '../functions/api/past-sales.js';
import { canManage } from '../functions/api/_price-lists.js';
import { readsIdentityDocuments } from '../functions/api/_client-identity.js';
import { voidSentRefusal } from '../functions/api/order/_void-permission.js';
import { advanceOrder } from '../functions/api/order/_queue-status.js';
import { cancelTable } from '../functions/api/order/_queue-tables.js';
import { onRequestPost as configPost } from '../functions/api/config.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };

const f = await fixture(ROOT);
const { sql, env, merchant } = f;
const secret = env.AUTH_SECRET;
const request = (cookie, init = {}) => new Request('https://kiwi.test/api/x', { ...init, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(init.headers || {}) } });
/* Une session du patron par palier : sans ligne, le palier du patron ; sinon celui qu'un code a prouvé. */
async function sessionAt(tier) {
  const cookie = SESS_COOKIE + '=' + await makeSession('money-owner', secret);
  if (tier !== 'owner') assert.ok(await recordSessionTier(request(cookie), env, tier, 'staff-fixture'), 'palier inscrit');
  return cookie;
}
const full = await sessionAt('owner'), manager = await sessionAt('manager'), reception = await sessionAt('reception');
const till = TILL_COOKIE + '=' + await tillToken(secret, merchant);

/* #16-18 · une boutique de démo est un nom, pas une propriété héritée. */
for (const k of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) ok(!Object.hasOwn(DEMO_MERCHANTS, k), 'démo : ' + k);
ok(Object.hasOwn(DEMO_MERCHANTS, 'cafe-atlas'), 'démo : cafe-atlas reste une démo');

/* #2 · les clés et accords de l'assistant : le palier du patron seulement. */
ok(!!(await agentOwner(request(full), env, merchant)), 'assistant : le patron');
ok(!(await agentOwner(request(manager), env, merchant)), 'assistant : pas le gérant');
ok(!(await agentOwner(request(reception), env, merchant)), 'assistant : pas la réception');

/* #6 · un séjour n'est signé « patron » que par le palier du patron. */
ok((await resolveStayActor(request(full), env, merchant)).role === 'owner', 'séjour : le patron signe patron');
ok((await resolveStayActor(request(reception), env, merchant))?.role !== 'owner', 'séjour : la réception ne signe pas patron');

/* #11 · ventes antérieures : écrire au palier du patron, lire au palier gérant. */
ok(await pastSalesAuthorise(request(full), env, merchant, true) === merchant, 'antérieures : le patron écrit');
ok(await pastSalesAuthorise(request(manager), env, merchant, true) === '', 'antérieures : le gérant n\'écrit pas');
ok(await pastSalesAuthorise(request(manager), env, merchant, false) === merchant, 'antérieures : le gérant lit');
ok(await pastSalesAuthorise(request(reception), env, merchant, false) === '', 'antérieures : la réception ne lit pas');

/* #1 · listes de prix : le droit de la personne compte, palier gérant ou non. */
{
  const deps = (may) => ({ isOperator: async () => false, sessionTierAtLeast: async () => true, ownerMerchant: async () => merchant, sessionMay: async () => ({ ok: may }) });
  ok(await canManage(request(full), env, merchant, deps(true)) === true, 'listes de prix : avec le droit');
  ok(await canManage(request(full), env, merchant, deps(false)) === false, 'listes de prix : sans le droit');
}

/* #19 · numéros de pièce d'identité hors hôtel : palier gérant ou plus. */
ok(await readsIdentityDocuments(request(full), env, merchant) === true, 'pièces : le patron');
ok(await readsIdentityDocuments(request(reception), env, merchant) === false, 'pièces : pas la réception hors hôtel');
ok(await readsIdentityDocuments(request(till), env, merchant) === false, 'pièces : pas la caisse hors hôtel');

/* #5 · une caisse ne marque pas un folio réglé ; la réception, si. */
ok(await foliosFromDesk(request(reception), env, merchant) === true, 'folio : la réception marque réglé');
ok(await foliosFromDesk(request(till), env, merchant) === false, 'folio : pas la caisse');
ok(await foliosFromDesk(request(''), env, merchant) === false, 'folio : pas un inconnu');
{
  const line = (label, paid, amt = 500, src = 'room') => ({ t: '10h', label, qty: '×1', amt, src, paid });
  const current = { folios: [{ stayId: 's-12', room: 12, lines: [line('Nuit 1', true), line('Nuit 2', false), line('Minibar', false, 120, 'fee')] }] };
  const server = JSON.parse(JSON.stringify(current.folios));
  const tries = [
    [{ stayId: 's-12', room: 12, lines: [line('Nuit 1', true), line('Nuit 2', true), line('Minibar', true, 120, 'fee')] }],   // tout marqué réglé
    [{ stayId: 's-12', room: 12, lines: [line('Nuit 1', true), line('Nuit 2', false)] }],                                     // ligne due retirée
    [{ stayId: 's-12', room: 12, lines: [...server[0].lines, line('Remise', false, -620, 'fee')] }],                          // ligne négative
    [{ stayId: 's-12', room: 12, lines: [line('Nuit 1', true), line('Nuit 2', false), line('Minibar', false, 1, 'fee')] }],   // montant baissé
    [],                                                                                                                        // folio retiré
  ];
  for (const folios of tries) {
    const next = { rooms: [], folios };
    keepServerFolios(current, next);
    assert.deepEqual(next.folios, server, 'hors réception, les folios restent la copie serveur'); n++;
  }
  const first = { rooms: [], folios: [{ stayId: 's-9', room: 9, lines: [line('Nuit 1', true)] }] };
  keepServerFolios(null, first);
  ok(Array.isArray(first.folios) && first.folios.length === 0, 'sans copie serveur, une caisse ne crée pas de folio');
}

/* #9 · sans personne nommée (caisse seule, accord du patron), rien à relire : la règle du patron décide. */
ok(await voidSentRefusal(env, merchant, null, null) === null, 'annulation : caisse seule');
ok(await voidSentRefusal(env, merchant, null, { id: 'owner-approval', name: 'Patron' }) === null, 'annulation : accord du patron');
ok(await voidSentRefusal(env, merchant, null, { id: 'p-1', name: 'TEST KIWI Serveur', role: 'serveur' }) === null, 'annulation : droits non activés, règle d\'avant');

/* #9 suite (revue du 10 déc.) · refuser un bon déjà pris ou annuler une table aux bons envoyés relit le même droit. */
{
  const asked = [];
  const deny = async (_e, _m, employee, pinActor) => { asked.push(pinActor && pinActor.name); return new Response(JSON.stringify({ error: 'permission-denied', permission: 'sales.void-sent' }), { status: 403 }); };
  const order = (id, status) => sql.prepare("INSERT INTO orders(id,merchant,number,mode,total,lines,status,created_ts,updated_ts) VALUES(?,?,7,'table',90,'[]',?,1,1)").run(id, merchant, status);
  const serveur = { id: 'p-9', name: 'TEST KIWI Serveur', role: 'serveur' };
  order('ord-sent', 'accepted');
  const r1 = await advanceOrder({ env, b: {}, merchant, now: Date.now(), pinActor: serveur, voidSentRefusal: deny }, 'ord-sent', 'rejected');
  ok(r1.status === 403 && asked.length === 1, 'bon déjà pris : le droit de la personne est relu');
  ok(sql.prepare('SELECT status FROM orders WHERE id = ?').get('ord-sent').status === 'accepted', 'bon déjà pris : refusé, il reste en cuisine');
  order('ord-new', 'pending');
  await advanceOrder({ env, b: {}, merchant, now: Date.now(), pinActor: serveur, voidSentRefusal: deny }, 'ord-new', 'rejected');
  ok(asked.length === 1, 'bon neuf : refuser reste libre');
  const approvals = { gate: async () => ({ ok: true }), tableVisitCents: async () => ({ cents: 9000, count: 2 }) };
  const r2 = await cancelTable({ env, b: { cancelTable: { table: '4', expectedSession: 'tsx-' + 'a'.repeat(22) } }, merchant, now: Date.now(), pinActor: serveur, ownerApprovals: approvals, voidSentRefusal: deny });
  ok(r2 && r2.status === 403 && asked.length === 2, 'table aux bons envoyés : le droit de la personne est relu');
}

/* #12 / #13 · la visite qu'une vente solde. */
ok(namesServiceVisit({ session: 'v-1' }, '') && namesServiceVisit({}, '4') && !namesServiceVisit({}, ''), 'une visite nommée passe par les contrôles du service');
ok(replayVisit({ session_id: 'v-1' }, { id: 'v-1' })?.id === 'v-1', 'un rejeu solde sa propre visite');
ok(replayVisit({ session_id: 'v-1' }, { id: 'v-2' }) === null, 'un rejeu ne solde pas une autre visite');
ok(replayVisit({ session_id: null }, { id: 'v-2' }) === null, 'une vente sans visite ne solde pas une visite au rejeu');

/* #4 · un slug réservé par un autre compte à son inscription ne se prend pas. */
{
  sql.prepare("INSERT INTO accounts(id,email,business,business_slug,salt,hash,created_ts,status) VALUES('reserver','r@example.test','Reserved Shop','reserved-shop','s','h',?,'active')").run(Date.now());
  const res = await configPost({ request: request(full, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ merchant: 'reserved-shop', name: 'Reserved Shop' }) }), env });
  const body = await res.json();
  assert.equal(res.status, 403, 'slug réservé refusé'); n++;
  assert.equal(body.error, 'merchant-reserved'); n++;
  ok(!sql.prepare("SELECT 1 FROM merchant_config WHERE merchant = 'reserved-shop'").get(), 'aucune fiche créée sur le slug réservé');
}

/* #41 · une avance expirée ne rend en avoir que l'argent gardé. */
{
  const now = Date.now();
  sql.prepare("INSERT INTO retail_balances (merchant,id,customer_id,ticket_ref,total_cents,created_ts,kind,expires_ts) VALUES (?,?,?,?,?,?,?,?)")
    .run(merchant, 'avance-test-0001', 'client-fixture', 'T-1', 30000, now - 9e8, 'avance', now - 1000);
  f.insert('avance-sale-1', 10000);
  sql.prepare("INSERT INTO retail_balance_receipts (merchant,balance_id,sale_id,amount_cents,method,status,created_ts) VALUES (?,?,?,?,?,?,?)")
    .run(merchant, 'avance-test-0001', 'avance-sale-1', 10000, 'cash', 'posted', now - 9e8);
  sql.prepare("INSERT INTO sale_audit (merchant,sale_id,action,amount,amount_cents,ts) VALUES (?,?,?,?,?,?)")
    .run(merchant, 'avance-sale-1', 'refund', 40, 4000, now - 5e8);
  const credits = { generatedCode: () => 'AVXTEST1', creditExpiry: async () => now + 9e9, view: (c) => c };
  const res = await expireAvance(env, merchant, { id: 'avance-test-0001' }, 'TEST KIWI', now, credits);
  assert.equal(res.status, 200, 'avance expirée'); n++;
  const credit = sql.prepare("SELECT amount_cents FROM store_credits WHERE merchant = ? AND id = 'avx-avance-test-0001'").get(merchant);
  assert.equal(Number(credit.amount_cents), 6000, 'avoir = versé moins remboursé'); n++;
}

/* Branchements que seule une route complète atteindrait. */
const wired = [
  ['functions/api/operations.js', /kind: 'manager-session'/, '#7/#8 operations : le gérant ne lit pas la paie'],
  ['functions/api/store-credits.js', /sessionTierAtLeast\(request, env, 'manager'\)/, '#14/#15 annulation d\'avoir au palier gérant'],
  ['functions/api/order/_queue-status.js', /b\.paid === true && \(!!pairedTill \|\| !employee\)/, '#10 « déjà payée » hors téléphone'],
  ['functions/api/order/_queue-tables.js', /NOT EXISTS \(SELECT 1 FROM orders WHERE merchant = \? AND session_id = \? AND paid_ts IS NOT NULL/, '#42 fusion : paiements consommés restent'],
  ['functions/api/sale.js', /if \(namesServiceVisit\(b, employeeTable\)\)[\s\S]*stored = true; serviceSession = replayVisit\(existing, serviceSession\)/, '#12/#13 sale.js applique les deux règles'],
  ['functions/api/store.js', /feature === 'rooms' && !\(await foliosFromDesk\(request, env, merchant\)\)\) keepServerFolios\(current \? mine : null, clean\.value\)/, '#5 store.js applique la garde aux écritures de rooms'],
  ['functions/api/order/_queue-quantities.js', /ctx\.voidSentRefusal \? await ctx\.voidSentRefusal\(env, merchant, employee, pinActor\)[\s\S]*ctx\.voidSentRefusal \? await ctx\.voidSentRefusal\(env, merchant, employee, pinActor\)/, '#9 voidLine et editLine relisent le droit'],
  ['functions/api/hotel/stays.js', /function tillStay\(s\) \{\n  return \{ id: s\.id, resourceId[^\n]*customer: \{ name: s\.customer\?\.name \|\| '' \}[^\n]*\n\}[\s\S]*const project = \(s\) => tillOnly \? tillStay\(s\) : s;[\s\S]*const view = \(s\) => \(tillOnly && s \? \{ \.\.\.tillStay\(s\),[\s\S]*booking: view\(rec\)/, '#20 une caisse relit une liste fermée de champs du séjour, en lecture comme en écriture'],
  ['assets/agent/ui.js', /fa-bubble">\$\{\(\(window\.Kiwi && window\.Kiwi\.safeHtml\) \|\|[^\n]*\)\(html\)\}/, '#21 bulle de l\'assistant assainie'],
  ['assets/agent-truth.js', /window\.Kiwi\.safeHtml = safeHtml/, '#21 Kiwi.safeHtml défini avant ui.js'],
];
for (const [file, re, label] of wired) ok(re.test(read(file)), label + ' (' + file + ')');

console.log(`✓ coderabbit-dec9 · ${n} vérifications (paliers, droits, démos, folio réglé, visites, slug réservé, avance, branchements)`);
