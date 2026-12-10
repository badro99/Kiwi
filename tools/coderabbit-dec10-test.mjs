/* Revue CodeRabbit du 10 déc. 2026 (moyennes et basses) : ce que chaque correctif
 * doit continuer de tenir. Les gardes sont appelées pour de bon (sessions signées,
 * palier inscrit dans session_tiers, base du banc d'argent) ; quelques lignes
 * vérifient seulement qu'une garde reste branchée là où une route ne se laisse
 * pas appeler seule. Triage complet : notes de session coderabbit/triage-summary.md. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixture } from './server-money-fixture.mjs';
import { makeSession, SESS_COOKIE, tillToken, TILL_COOKIE } from '../functions/auth/_lib.js';
import { recordSessionTier, routeMinTier } from '../functions/auth/_session-tier.js';
import { mayMergeClients } from '../functions/api/_client-merge.js';
import { refundCreditBook } from '../functions/api/_credit-book-refund.js';
import { resolveHotelActor } from '../functions/api/inventory/_hotel-actor.js';
import { decideCorrection } from '../functions/api/_attendance-corrections.js';
import { onRequestPost as receivablesPost } from '../functions/api/receivables.js';
import { onRequestPost as ozonAccountPost } from '../functions/api/ozon/account.js';
import { onRequestPost as shopifyStatusPost } from '../functions/api/shopify/status.js';
import { onRequestPost as pressingCancelPost } from '../functions/api/pressing/cancel.js';
import { returnWindowError, RETURN_SYNC_GRACE_MS } from '../functions/api/_return-window.js';
import { uniqueLineIds } from '../functions/api/order/_line-ids.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };

const f = await fixture(ROOT);
const { env, merchant } = f;
const secret = env.AUTH_SECRET;
const request = (cookie, init = {}) => new Request('https://kiwi.test/api/x', { ...init, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(init.headers || {}) } });
const post = (cookie, body) => request(cookie, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
async function sessionAt(tier) {
  const cookie = SESS_COOKIE + '=' + await makeSession('money-owner', secret);
  if (tier !== 'owner') assert.ok(await recordSessionTier(request(cookie), env, tier, 'staff-fixture'), 'palier inscrit');
  return cookie;
}
const full = await sessionAt('owner'), manager = await sessionAt('manager'), reception = await sessionAt('reception');
const till = TILL_COOKIE + '=' + await tillToken(secret, merchant);

/* #28 #29 #48 #53 · routes du tableau de bord seulement : un palier à l'adresse. */
ok(routeMinTier('/api/order/activity') === 'manager', 'activité : gérant');
ok(routeMinTier('/api/catalog/batch') === 'manager', 'carte en masse : gérant');
ok(routeMinTier('/api/pair/devices') === 'manager', 'appareils : gérant, comme /api/pair/revoke');
ok(routeMinTier('/api/cost-variance') === 'owner', 'écarts de coût : patron, comme /api/foodcost');
ok(routeMinTier('/api/Cost-Variance/') === 'owner', 'écarts de coût : la forme du chemin ne contourne pas');

/* #16 #95 · fusionner des fiches : gérant au moins. */
ok(await mayMergeClients(request(full), env, merchant) === true, 'fusion : le patron');
ok(await mayMergeClients(request(manager), env, merchant) === true, 'fusion : le gérant');
ok(await mayMergeClients(request(reception), env, merchant) === false, 'fusion : pas la réception');

/* #17 · rembourser une avance du carnet : le palier du patron. */
{
  const bad = { id: 'x', clientId: '', amountCents: 0, method: 'cash' };
  ok((await refundCreditBook(request(reception), env, merchant, bad)).status === 403, 'carnet : la réception est refusée');
  ok((await refundCreditBook(request(manager), env, merchant, bad)).status === 403, 'carnet : le gérant est refusé');
  ok((await refundCreditBook(request(full), env, merchant, bad)).status === 400, 'carnet : le patron passe la porte (corps refusé ensuite)');
}

/* #32 #38 · la direction de l'hôtel : gérant au moins ; la réception lit sans gérer. */
{
  const boss = await resolveHotelActor(request(full), env, merchant);
  const desk = await resolveHotelActor(request(reception), env, merchant);
  ok(boss && boss.kind === 'hotel-manager' && boss.canManageUnit('u1'), 'hôtel : le patron dirige');
  ok(desk && desk.kind === 'hotel-reception', 'hôtel : la réception n\'est pas la direction');
  ok(desk.canReadUnit('u1') && !desk.canManageUnit('u1'), 'hôtel : la réception lit sans gérer');
}

/* #11 · corriger un pointage : gérant au moins. */
{
  const r = await decideCorrection(request(reception), env, merchant, { decision: 'approved', opId: 'op-1' });
  ok(r.status === 403 && (await r.json()).error === 'tier', 'pointage : pas la réception');
}

/* #62 · passer une dette de livraison en perte : le palier du patron, verrou ou pas. */
{
  const r = await receivablesPost({ request: post(reception, { merchant, saleId: 'sale-x', action: 'writeoff' }), env });
  ok(r.status === 403, 'perte : la réception est refusée');
  const m = await receivablesPost({ request: post(manager, { merchant, saleId: 'sale-x', action: 'writeoff' }), env });
  ok(m.status === 403, 'perte : le gérant est refusé');
  const o = await receivablesPost({ request: post(full, { merchant, saleId: 'sale-x', action: 'writeoff' }), env });
  ok(o.status !== 403, 'perte : le patron passe la porte');
}

/* #51 · le compte Ozon (sa clé encaisse le contre-remboursement) : le palier du patron. */
for (const [who, cookie] of [['réception', reception], ['gérant', manager], ['caisse', till]]) {
  const r = await ozonAccountPost({ request: post(cookie, { merchant, customerId: '123', apiKey: 'k' }), env });
  ok(r.status === 403, 'ozon : ' + who + ' refusé');
}

/* #66 · Shopify : couper, activer, rejouer appartient au patron. */
for (const [who, cookie] of [['caisse', till], ['réception', reception], ['gérant', manager]]) {
  const r = await shopifyStatusPost({ request: post(cookie, { merchant, action: 'disconnect' }), env, waitUntil: () => {} });
  ok(r.status === 403 || r.status === 401, 'shopify : ' + who + ' refusé');
}

/* #58 · annuler un pressing sans code : gérant au moins, jamais signé « Propriétaire » en dessous. */
{
  const call = async (cookie) => { const r = await pressingCancelPost({ request: post(cookie, { merchant, orderId: 'P-1' }), env, waitUntil: () => {} }); return { status: r.status, body: await r.json() }; };
  const desk = await call(reception), boss = await call(full);
  ok(desk.status === 400 && desk.body.error === 'bad-request', 'pressing : la réception sans code n\'a aucune preuve');
  ok(boss.body.error !== 'bad-request', 'pressing : le patron connecté passe la porte');
}

/* Gardes branchées là où la route ne s'appelle pas seule. */
ok(/authorize\(request, env, b\?\.merchant, 'manager'\)/.test(read('functions/api/hotel/commercial.js')), 'tarifs hôtel : gérant (#37)');
ok(/authorize\(request, env, String\(b\.merchant \|\| ''\)\.slice\(0, 64\), 'manager'\)/.test(read('functions/api/hotel/tourist-tax.js')), 'taxe de séjour : gérant (#37)');
ok(/sessionTierAtLeast\(request, env, 'manager'\)\) return \{ merchant: asked, till: false \}/.test(read('functions/api/channel/glovo/till.js')), 'glovo : fermer sans code demande le gérant (#206)');
ok(/=== asked\s*&& sessionTierAtLeast\(request, env, 'manager'\)/.test(read('functions/api/channel/glovo/menu.js')), 'glovo : publier la carte, gérant (#205)');
for (const fname of ['functions/api/shopify/connect.js', 'functions/api/shopify/connect-direct.js']) {
  ok(read(fname).includes('ownerMerchant(request, env, body && body.merchant, { strict: true })'), fname + ' : la session du patron, pas une caisse (#240 #241)');
}

/* #64 · une heure de retour antidatée ne rouvre pas la fenêtre ; un retour synchronisé en retard, si. */
{
  const day = 86400000, sold = Date.now() - 400 * day;
  ok(await returnWindowError(env, merchant, sold, null, sold + day) === 'return-window-closed', 'retour : heure antidatée bornée à trois jours');
  const recent = Date.now() - 5 * day;   // fenêtre par défaut : 7 jours
  ok(await returnWindowError(env, merchant, recent, null, Date.now() - RETURN_SYNC_GRACE_MS + 60000) === '', 'retour : synchronisé en retard, dans la grâce, reste valable');
  ok(await returnWindowError(env, merchant, sold, { windowOverride: true }, Date.now()) === '', 'retour : l\'accord du responsable lève toujours la fenêtre');
}

/* #167 · deux lignes d'une commande ne partagent plus un uid. */
{
  const out = uniqueLineIds([{ uid: 'a', id: 'p1' }, { uid: 'a', id: 'p2' }, { uid: 'f', kind: 'formula' }, { uid: 'c', formulaUid: 'f' }, { uid: 'f', kind: 'formula' }, { uid: 'd', formulaUid: 'f' }]);
  ok(new Set(out.map((l) => l.uid)).size === out.length, 'commande : un uid par ligne');
  ok(out[0].uid === 'a' && out[2].uid === 'f', 'commande : la première occurrence ne change pas');
  ok(out[3].formulaUid === 'f' && out[5].formulaUid === out[4].uid, 'commande : chaque composant suit sa formule');
  const honest = [{ uid: 'x' }, { uid: 'y' }];
  ok(JSON.stringify(uniqueLineIds(honest)) === JSON.stringify(honest), 'commande : une commande honnête ressort identique');
  ok(read('functions/api/order/index.js').includes('uniqueLineIds(b.lines)'), 'commande publique : uid dédoublés à l\'entrée');
}

/* #173 #335 · une vente déjà comptée à la caisse ne se recompte pas depuis l'appli équipe. */
ok(/NOT EXISTS \(SELECT 1 FROM client_purchase_events\s+WHERE merchant = \? AND \(\$\{purchaseKeySql\}\) = \? AND visits > 0\)/.test(read('functions/api/employee-clients.js')), 'fidélité : la garde inverse est dans la mise à jour atomique');

console.log(`coderabbit-dec10: ${n} checks`);
