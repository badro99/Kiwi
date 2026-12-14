// POST /auth/signup — create a merchant account, start a session, mirror the
// lead. Body JSON: { email, name, business, phone, password }. `phone` is
// required (11 Dec 2026): a trial nobody can reach by WhatsApp is a lost trial.
import {
  PASSWORD_MAX, hashPassword, makeSession, sessionCookie, json, normEmail, mirrorLead,
  limitCheck, limitFail, passwordProblem, slugMerchant, rateLimitUnavailable,
} from './_lib.js';
import { legacyNameTaken } from './_slug-backfill.js';
import { sendVerifyMail } from './_email-verify.js';
import { crossSite } from './_cross-site.js';
import { normalizePhone } from '../api/_phone.js';   // même règle que le formulaire de démo et l'annuaire

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/* Le métier et la ville donnés sur la porte (functions/_auth-page.js, étape 1),
 * rangés avec le numéro : la console opérateur les lit (api/admin/clients.js). */
const TRADE_IDS = ['restaurant', 'cafe', 'fastfood', 'bakery', 'pizzeria', 'traiteur', 'foodtruck', 'boutique', 'epicerie', 'pharmacie', 'librairie', 'fleuriste', 'maison', 'pressing', 'autre', 'spa', 'coiffure', 'sport', 'hotel'];
function signupContext(body) {
  const trade = TRADE_IDS.includes(body && body.trade) ? body.trade : '';
  const city = String((body && body.city) || '').replace(/[<>]/g, '').trim().slice(0, 60);
  return { ...(trade ? { trade } : {}), ...(city ? { city } : {}) };
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const secret = env.AUTH_SECRET;
  if (!env.DB || !secret) return json({ error: 'not-configured' }, 503);
  if (crossSite(request)) return json({ error: 'cross-site' }, 403);   // functions/auth/_cross-site.js

  let body;
  try { body = await request.json(); } catch (_) { return json({ error: 'bad-json' }, 400); }
  if (String(body && body.email || '').length > 254) return json({ error: 'email' }, 400);
  if (String(body && body.password || '').length > PASSWORD_MAX) return json({ error: 'weak', reason: 'long' }, 400);

  const blocked = await limitCheck(request, env, 'signup');
  if (blocked) return blocked;

  const email = normEmail(body.email);
  /* Names are rendered in dashboards that build HTML from them: no angle brackets. */
  const name = String(body.name || '').replace(/[<>]/g, '').trim().slice(0, 120);
  const business = String(body.business || '').replace(/[<>]/g, '').trim().slice(0, 120);
  const password = String(body.password || '');
  /* Le numéro est obligatoire : un essai que personne ne peut joindre sur WhatsApp
   * est un essai perdu (Taplink, 5 déc. : e-mail parti, aucune réponse). Mêmes
   * formats que partout (functions/api/_phone.js) : 06 12 34 56 78, +212 6…, ou un
   * numéro étranger avec son indicatif. */
  const phone = normalizePhone(body.phone);

  if (email.length > 254 || !EMAIL_RE.test(email)) {
    if (!await limitFail(request, env, 'signup')) return rateLimitUnavailable();
    return json({ error: 'email' }, 400);
  }
  if (!name) {
    if (!await limitFail(request, env, 'signup')) return rateLimitUnavailable();
    return json({ error: 'name' }, 400);
  }
  if (!business) {   // le nom du commerce EST le magasin : sans lui, rien ne le désigne (audit du 26 nov.)
    if (!await limitFail(request, env, 'signup')) return rateLimitUnavailable();
    return json({ error: 'business' }, 400);
  }
  if (!phone) {
    if (!await limitFail(request, env, 'signup')) return rateLimitUnavailable();
    return json({ error: 'phone' }, 400);
  }
  const problem = passwordProblem(password, { email, business });
  if (problem) {
    if (!await limitFail(request, env, 'signup')) return rateLimitUnavailable();
    return json({ error: 'weak', reason: problem }, 400);
  }

  const existing = await env.DB.prepare('SELECT id FROM accounts WHERE email = ?').bind(email).first();
  if (existing) {
    if (!await limitFail(request, env, 'signup')) return rateLimitUnavailable();
    return json({ error: 'exists' }, 409);
  }

  /* Le nom d'établissement N'EST PAS un simple libellé : tout le backend en
   * dérive l'identité du locataire (slugMerchant → tenantFor → entitledMerchant).
   * Le laisser libre revenait à laisser n'importe qui choisir de quel commerçant
   * il fait partie : s'inscrire sous le nom d'une enseigne existante suffisait à
   * hériter de son tenant. Les résolveurs refusent désormais un slug que le
   * registre attribue à un autre compte ; on ferme ici l'autre moitié, le cas
   * d'une boutique qui existe mais n'a jamais été enregistrée.
   *
   * On ne consulte que des comptes, jamais un secret, et on ne dit pas à qui
   * appartient le nom — seulement qu'il est pris. */
  const wantedSlug = slugMerchant(business);
  /* Plus d'exemption pour 'client' : un nom sans lettre latine recevait ce slug
   * partagé et sautait la vérification, si bien que deux boutiques arabes se
   * retrouvaient dans le même tenant (ou s'excluaient l'une l'autre). Un tel nom
   * a désormais un slug propre « shop-… » et passe par le même contrôle. Le
   * littéral 'client' reste interdit aux NOUVEAUX comptes : il n'appartient qu'aux
   * anciens (accountSlug). */
  if (business && wantedSlug === 'client') {
    if (!await limitFail(request, env, 'signup')) return rateLimitUnavailable();
    return json({ error: 'business-taken' }, 409);
  }
  if (business && wantedSlug) {
    let taken = false;
    try {
      const claimed = await env.DB.prepare(
        'SELECT account_id FROM merchant_config WHERE merchant = ? LIMIT 1'
      ).bind(wantedSlug).first();
      if (claimed && claimed.account_id) taken = true;
    } catch (_) { return json({ error: 'signup-unavailable' }, 503); }
    /* Les comptes récents portent leur slug (index unique) : une lecture
     * indexée, de coût constant. Seuls les comptes d'avant la réservation
     * (business_slug NULL, un ensemble qui ne grossit plus) se balaient encore ;
     * relire le nom de chaque compte à chaque inscription coûtait de plus en
     * plus de CPU à mesure que la base grossissait. */
    if (!taken) {
      try {
        const reserved = await env.DB.prepare(
          'SELECT 1 AS hit FROM accounts WHERE business_slug = ? LIMIT 1'
        ).bind(wantedSlug).first();
        if (reserved) taken = true;
      } catch (_) { return json({ error: 'signup-unavailable' }, 503); }
    }
    if (!taken) {
      try { taken = await legacyNameTaken(env, wantedSlug); }
      catch (_) { return json({ error: 'signup-unavailable' }, 503); }
    }
    if (taken) {
      if (!await limitFail(request, env, 'signup')) return rateLimitUnavailable();
      return json({ error: 'business-taken' }, 409);
    }
  }

  const { salt, hash } = await hashPassword(password);
  const id = 'acc-' + crypto.randomUUID();
  const ts = Date.now();

  /* Le contrôle ci-dessus lit, l'INSERT écrit : entre les deux, une autre
   * inscription (autre e-mail, même nom) pouvait passer le même contrôle et les
   * deux comptes héritaient du même locataire. Le slug est donc réservé PAR
   * l'INSERT lui-même (accounts.business_slug, index unique) : la seconde
   * écriture échoue et reçoit la même réponse « nom pris ». */
  const reservedSlug = business && wantedSlug ? wantedSlug : null;
  try {
    const accountInsert = env.DB.prepare(
      'INSERT INTO accounts (id, email, name, business, salt, hash, created_ts, business_slug) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(id, email, name, business, salt, hash, ts, reservedSlug);
    /* Le numéro vit dans une ligne `store_docs` au nom du compte (feature
     * « signup-contact »), comme « signup-plan » : aucune migration à appliquer
     * avant le déploiement, et aucune route /api/store ne la sert (elle n'est pas
     * dans FEATURES). Seule la console opérateur la lit (admin/clients.js). */
    const writes = [accountInsert, env.DB.prepare(
      "INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, 'signup-contact', ?, 1, ?)"
    ).bind(id, JSON.stringify({ phone, ...signupContext(body) }), ts)];
    const requestedPlan = ['basic', 'plus', 'pro', 'ultra', 'ultimate'].includes(body.plan) ? body.plan : null;
    if (requestedPlan) {
      const period = ['monthly', 'annual'].includes(body.period) ? body.period : null;
      // Account-scoped, operator-only metadata. Never changes entitlements or billing.
      writes.push(env.DB.prepare(
        "INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, 'signup-plan', ?, 1, ?)"
      ).bind(id, JSON.stringify({ plan: requestedPlan, period }), ts));
    }
    await env.DB.batch(writes);
  } catch (e) {
    const msg = String((e && e.message) || e);
    if (!/UNIQUE constraint failed/i.test(msg)) return json({ error: 'signup-unavailable' }, 503);
    if (!await limitFail(request, env, 'signup')) return rateLimitUnavailable();
    // Course perdue sur le slug : nom pris ; sur l'e-mail : compte existant.
    if (/business_slug/i.test(msg)) return json({ error: 'business-taken' }, 409);
    return json({ error: 'exists' }, 409);
  }

  /* Effacer le compteur à chaque succès rendait la création de comptes
   * illimitée : un script alternait les inscriptions réussies et n'était jamais
   * freiné. Un compte créé compte donc comme une tentative. */
  if (!await limitFail(request, env, 'signup')) return rateLimitUnavailable();

  // Best-effort lead mirror to the Google Sheet — never blocks the response.
  context.waitUntil(mirrorLead(env, { email, name, business, phone, ts }));
  /* Bienvenue + lien de confirmation de l'adresse (functions/auth/_email-verify.js) :
     après la réponse, jamais bloquant ; sans sortie e-mail, rien ne part. */
  context.waitUntil(sendVerifyMail(env, new URL(request.url).origin, { id, email, name, business }, { welcome: true }).catch(() => {}));

  const token = await makeSession(id, secret);
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Set-Cookie': sessionCookie(token),
    },
  });
}
