/* Revue CodeRabbit du 10 déc. 2026 (moyennes et basses) : ce que chaque correctif
 * doit continuer de tenir. Les gardes sont appelées pour de bon (sessions signées,
 * palier inscrit dans session_tiers, base du banc d'argent) ; quelques lignes
 * vérifient seulement qu'une garde reste branchée là où une route ne se laisse
 * pas appeler seule. Triage complet : notes de session coderabbit/triage-summary.md. */
import assert from 'node:assert/strict';
import vm from 'node:vm';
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
import { priceOrder } from '../functions/api/order/_guest-pricing.js';
import { customerDebtStatements } from '../functions/api/_cheque-debt.js';
import { onRequestPost as commercialPost } from '../functions/api/hotel/commercial.js';
import { onRequestPost as touristTaxPost } from '../functions/api/hotel/tourist-tax.js';
import { crossSite } from '../functions/auth/_cross-site.js';
import { onRequestPost as salePost } from '../functions/api/sale.js';
import { bookShopifySale, saleIdFor } from '../functions/api/shopify/_book-sale.js';
import { reservedSaleId } from '../functions/api/_reserved-sale-id.js';
import { onRequestPost as loginPost } from '../functions/auth/login.js';
import { onRequestPost as signupPost } from '../functions/auth/signup.js';
import { onRequestPost as resetPost } from '../functions/auth/reset.js';
import { onRequest as logout } from '../functions/auth/logout.js';
import { onRequestPost as employeePost } from '../functions/api/employee.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };

const f = await fixture(ROOT);
const { env, merchant, sql } = f;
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
  const many = uniqueLineIds(Array.from({ length: 200 }, () => ({ uid: 'z'.repeat(70) })));
  ok(new Set(many.map((l) => String(l.uid).slice(0, 60))).size === 200, 'commande : 200 uid répétés, tous distincts tels que rangés');
  const over = Array.from({ length: 201 }, () => ({ uid: 'a' }));
  ok(uniqueLineIds(over) === over, 'commande : au-delà de la borne, rien n\'est calculé (l\'appelant refuse)');
}

/* #173 #335 · une vente déjà comptée à la caisse ne se recompte pas depuis l'appli équipe. */
ok(/NOT EXISTS \(SELECT 1 FROM client_purchase_events\s+WHERE merchant = \? AND \(\$\{purchaseKeySql\}\) = \? AND visits > 0\)/.test(read('functions/api/employee-clients.js')), 'fidélité : la garde inverse est dans la mise à jour atomique');

/* Gardes d'argent branchées dans des routes qui ne s'appellent pas seules. */
ok(/row\.event_type === 'open'\) floorCents \+= Number\(row\.expected_cents != null \? row\.expected_cents : row\.counted_cents\)/.test(read('functions/api/cash-sessions.js')), 'caisse : le fond compté de la boutique entre dans le plancher (#171)');
{
  const cancel = read('functions/api/sale/cancel.js');
  const reopen = cancel.slice(cancel.indexOf("audit(true, 'reopen'") - 400, cancel.indexOf("audit(true, 'reopen'") + 200);
  ok(reopen.includes('...creditBack'), 'réouverture : l\'avoir qui payait la note revient à la cliente (#177)');
}
ok(/AND total IS \? AND lines IS \?`,[\s\S]{0,200}current\.total, current\.lines\)/.test(read('functions/api/order/_queue-status.js')), 'annulation : liée au montant et aux lignes approuvés (#195)');
{
  const gp = read('functions/api/order/_guest-pricing.js');
  ok(/kind: promoKind \}/.test(gp) && /ref\.formula\.slots\.length \? 'formula' : kind/.test(gp), 'menu : jamais remisé, selon le catalogue (#350)');
}

/* #325 · deux gestes distincts ne nomment plus la même ligne de retour de chèque. */
{
  const ids = [];
  const fake = { DB: { prepare: () => ({ bind: (...a) => { ids.push(a[0]); return {}; } }) } };
  const plan = { kind: 'close', counted: true, backCents: 1000, method: 'cash', note: null };
  const cheque = { id: 'chq_1', number: '0001' };
  for (const key of ['a'.repeat(60) + ':x1', 'a'.repeat(60) + '.x1']) customerDebtStatements(fake, merchant, cheque, plan, { histId: 'h', now: 1, requestId: key });
  const backs = ids.filter((id) => String(id).startsWith('chqback-'));
  ok(backs.length === 2 && backs[0] !== backs[1], 'chèque : une ligne de retour par geste (#325)');
}

/* #348 · le supplément d'un menu suit les unités de ses composants. */
{
  const menu = { items: [
    { id: 'menu', name: 'Menu', price: 50, formula: { slots: [{ id: 'drink', label: 'Boisson', min: 1, max: 2,
      choices: [{ itemId: 'cola', extra: 0 }, { itemId: 'jus', extra: 10 }] }] } },
    { id: 'cola', name: 'Cola', price: 15 }, { id: 'jus', name: 'Jus', price: 20 }] };
  const menuEnv = { DB: { prepare: () => ({ bind: () => ({ first: async () => ({ data: JSON.stringify(menu), updated_ts: 1 }) }) }) } };
  const order = (lines) => priceOrder(menuEnv, merchant, lines, { now: Date.UTC(2026, 11, 10, 12) });
  const parent = { id: 'menu', qty: 1, kind: 'formula', formulaUid: 'f1' };
  const part = (qty) => ({ id: 'jus', qty, kind: 'formula-part', formulaUid: 'f1', formulaSlotId: 'drink' });
  ok((await order([parent, part(1)])).total === 60, 'menu : un jus, un supplément');
  ok((await order([parent, part(2)])).total === 70, 'menu : deux jus sur une ligne, deux suppléments');
  ok((await order([{ ...parent, qty: 2 }, part(2)])).total === 120, 'menu : deux menus, un jus chacun, comme avant');
}

/* #37 · tarifs et taxe de séjour de l'hôtel : le palier gérant pour écrire, la lecture reste ouverte. */
{
  sql.prepare("INSERT INTO merchant_config (merchant, features, type, updated_ts) VALUES (?, '{}', 'hotel', 1) ON CONFLICT(merchant) DO UPDATE SET type = 'hotel'").run(merchant);
  const rates = (cookie) => touristTaxPost({ request: post(cookie, { merchant, action: 'rates', defaultCents: 1000 }), env });
  ok((await rates(reception)).status === 401, 'taxe de séjour : la réception ne la change pas');
  ok((await rates(manager)).status !== 401, 'taxe de séjour : le gérant passe la porte');
  const tariffs = (cookie) => commercialPost({ request: post(cookie, { merchant, action: 'quote' }), env });
  ok((await tariffs(reception)).status === 401 && (await tariffs(full)).status !== 401, 'tarifs : gérant ou patron, pas la réception');
}

/* #148 #150 GPT 297 298 · un autre site n'ouvre ni ne ferme une session. */
{
  const at = (headers, init = {}) => new Request('https://kiwi-os.com/auth/x', { method: 'POST', ...init, headers: { 'Content-Type': 'text/plain', ...headers } });
  ok(crossSite(at({ Origin: 'https://evil.example' })), 'csrf : un autre hôte');
  ok(crossSite(at({ Origin: 'null' })), 'csrf : une origine opaque');
  ok(crossSite(at({ 'Sec-Fetch-Site': 'cross-site' })), 'csrf : Sec-Fetch-Site sans Origin');
  ok(!crossSite(at({ Origin: 'https://kiwi-os.com' })) && !crossSite(at({})) && !crossSite(at({ Origin: 'capacitor://localhost' })), 'csrf : même origine, appel natif, app native');
  const body = JSON.stringify({ email: 'a@b.test', password: 'x'.repeat(12), name: 'A', business: 'B', token: 't', code: '1234', action: 'login' });
  for (const [name, route] of [['connexion', loginPost], ['inscription', signupPost], ['réinitialisation', resetPost], ['code employé', employeePost]]) {
    const evil = await route({ request: at({ Origin: 'https://evil.example' }, { body }), env, waitUntil: () => {} });
    ok(evil.status === 403 && (await evil.json()).error === 'cross-site', 'csrf : ' + name + ' refusée depuis un autre site');
    const home = await route({ request: at({ Origin: 'https://kiwi-os.com', 'Content-Type': 'application/json' }, { body }), env, waitUntil: () => {} });
    ok(home.status !== 403 || (await home.json()).error !== 'cross-site', 'csrf : ' + name + ' admise depuis le site');
  }
  const outEvil = await logout({ request: new Request('https://kiwi-os.com/auth/logout', { headers: { Cookie: full, 'Sec-Fetch-Site': 'cross-site' } }), env });
  ok(outEvil.status === 303 && !outEvil.headers.get('Set-Cookie'), 'csrf : un lien d\'ailleurs ne déconnecte pas');
  const outHome = await logout({ request: new Request('https://kiwi-os.com/auth/logout', { headers: { Cookie: full, 'Sec-Fetch-Site': 'same-origin' } }), env });
  ok(/Max-Age=0/.test(outHome.headers.get('Set-Cookie') || ''), 'csrf : « Sortir » depuis le site déconnecte');
}

/* GPT 258 · une rafale parallèle de mauvais mots de passe ne dépasse plus le
   budget : chaque essai est compté et refusé dans la même instruction. */
{
  const burst = await Promise.all(Array.from({ length: 12 }, () => loginPost({ env, request: new Request('https://kiwi.test/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.7' },
    body: JSON.stringify({ email: 'rafale@kiwi.test', password: 'pas-le-bon-mot' }) }) })));
  const codes = await Promise.all(burst.map(async (r) => r.status + ':' + (await r.json()).error));
  ok(codes.filter((c) => c === '401:bad-creds').length === 8 && codes.filter((c) => c === '429:too_many_attempts').length === 4,
    'connexion : douze essais simultanés, huit comptés puis refusés (' + codes.join(' ') + ')');
}

/* #180 · un nom de client ou d'article ne pilote plus l'imprimante. */
{
  const box = { window: {}, btoa: (x) => Buffer.from(x, 'binary').toString('base64') };
  vm.runInNewContext(read('assets/escpos.js'), box);
  const P = box.window.KiwiEscPos;
  const kick = '\u001Bp\u0000\u0019\u00FA', cut = '\u001DV\u0000';
  const textBytes = Array.from(P.builder('80').text('Sara' + kick + cut + 'Bennani').bytes());
  ok(!textBytes.includes(0x1B) && !textBytes.includes(0x1D) && !textBytes.includes(0x00), 'ticket : ESC p et GS V dans un nom sortent en espaces');
  const ticket = Array.from(P.receipt({ shop: 'Kiwi', customer: 'Omar' + kick, items: [{ name: 'Thé' + cut, qty: 1, price: 10 }], total: 10 }));
  const kicks = ticket.reduce((k, b, i) => k + (b === 0x1B && ticket[i + 1] === 0x70 ? 1 : 0), 0);
  ok(kicks === 0, 'ticket : aucun ordre de tiroir dans un reçu sans tiroir demandé');
  ok(Array.from(P.builder('80').drawer().bytes()).includes(0x70), 'ticket : le vrai ordre de tiroir passe toujours par drawer()');
}

/* GPT 239 · l'id d'une commande Shopify n'est ni réservable par une vente, ni
   cru écrit quand un autre commerce le tient. */
{
  const res = await salePost({ env, request: post(till, { merchant, id: 'shp:' + merchant + ':1001', amount: 10, method: 'cash', ts: Date.now() }), waitUntil: () => {} });
  ok(res.status === 400 && (await res.json()).error === 'reserved-id', 'shopify : une vente ne prend pas un id shp:');
  const order = { name: '#2002', financial_status: 'paid', total_price: '12.00', processed_at: new Date().toISOString(), line_items: [] };
  sql.prepare("INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ref, ts, lines, channel) VALUES (?, 'autre-commerce', 1, 100, 'cash', 'x', 'x', 1, '[]', 'shopify')")
    .run(saleIdFor(merchant, '2002'));
  ok((await bookShopifySale(env, merchant, order)).error === 'id-conflict', 'shopify : un id tenu par un autre commerce n\'est pas « écrit »');
  const own = await bookShopifySale(env, merchant, { ...order, name: '#2003' });
  ok(own.booked === true, 'shopify : la commande payée du commerce s\'écrit toujours');
  ok(['shp:x:1', 'SHP:x', 'hist:1', 'chqback-1', 'chqbounce-2'].every(reservedSaleId) && !['sale-1', 'dlv-1', 'shop-1', ''].some(reservedSaleId),
    'ids réservés : shp:, hist:, chqback-, chqbounce- (remboursement, encaissement de livraison)');
}

/* #147 : la page hors ligne du service worker ne recopie plus ?lang= tel quel. */
{
  const sw = fs.readFileSync(path.join(ROOT, 'kiwi-sw.js'), 'utf8');
  const from = sw.indexOf('function offlineNotice(url) {');
  const to = sw.indexOf('\n  }\n', sw.indexOf('return new Response(html', from)) + 4;
  const realm = { Response: function (body) { this.body = body; }, URL };
  vm.runInNewContext(sw.slice(from, to) + '\nthis.offlineNotice = offlineNotice;', realm);
  const page = (q) => realm.offlineNotice(new URL('https://kiwi-os.com/dashboard' + q)).body;
  const evil = page('?lang=' + encodeURIComponent('x"><img src=x onerror=alert(1)>'));
  ok(evil.includes('<html lang="fr"') && !evil.includes('onerror'), 'hors ligne : une langue inconnue retombe sur fr, rien de la requête dans la page');
  ok(page('?lang=ar').includes('<html lang="ar" dir="rtl"') && page('?lang=__proto__').includes('<html lang="fr"'), 'hors ligne : ar reste ar, __proto__ retombe sur fr');
}

console.log(`coderabbit-dec10: ${n} checks`);
