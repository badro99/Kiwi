// L'historique de l'envoi du stock Kiwi vers Shopify. La file
// (shopify_sync_outbox) efface une ligne envoyée : sans ceci, un envoi réussi
// ne laissait aucune trace (note Fable du 30 nov. 2026). Une ligne par heure
// et issue ('pushed', 'failed', 'drift', 'gone'), comptée, avec au plus cent
// articles pour les nommer, gardée 30 jours.
//
// Rangé dans store_docs (document serveur 'shopify-push-log', comme
// 'weather-log') plutôt qu'une table neuve : chaque requête doit tourner sur
// le schéma minimal de production (tools/schema-minimum-test.mjs), et une
// table que la prod n'a pas encore bloquerait le déploiement. Ce document
// n'est pas dans FEATURES (api/store.js) : ni la caisse ni le navigateur ne le
// lisent ou l'écrivent, seul GET /api/shopify/status en sort des lignes.
//
// Toujours « au mieux » : écrit APRÈS le lot de la file, jamais dedans. Une
// écriture refusée ne touche jamais l'envoi du stock lui-même.
// tools/shopify-push-log-test.mjs le tient.
import { mutateDoc, readDoc } from '../_doc-cas.js';
import { catalogItemsWhere } from '../_catalog-parts.js';

const HOUR = 3600e3;
const KEEP = 30 * 86400e3;
// Cent articles nommés par ligne (un envoi de quarante articles se lit en
// entier). Le document entier est réécrit à chaque envoi, et une ligne tient
// dans une cellule D1 : au-delà, on coupe les lignes les plus anciennes à
// FEW articles (leur compte reste juste) pour que le total reste borné, sinon
// le coût de réécriture à chaque lot grandit avec l'historique.
const MAX_IDS = 100;
const MAX_DOC_IDS = 1500;
const FEW = 5;
const MAX_ROWS = 300;
export const PUSH_LOG = 'shopify-push-log';
export const OUTCOMES = ['pushed', 'failed', 'drift', 'gone'];
/* Pourquoi un envoi a échoué, en un mot : le fil l'écrit en clair, FR/EN/AR. */
/* 'refused' : Shopify a répondu et a dit non, avec un code d'erreur que Kiwi
   ne range pas ailleurs (quantité refusée, stock non suivi à cet emplacement,
   400/422). « Shopify n'a pas dit pourquoi » ('other') n'est vrai que sans code. */
export const CAUSES = ['quota', 'auth', 'missing', 'refused', 'other'];

const AUTH_PREFIX = ['shopify-reauthorize', 'shopify-not-connected', 'shopify-refresh-', 'shopify-token-', 'shopify-client-credentials-', 'shopify-oauth-', 'shopify-graphql-401', 'shopify-graphql-403'];
const AUTH_CODE = /^(ACCESS_DENIED|UNAUTHORIZED|FORBIDDEN)$/;
const AUTH_TEXT = /access denied|invalid api key|access token|unauthori[sz]ed|forbidden/i;
const QUOTA_CODE = /^THROTTLED$/;
const QUOTA_TEXT = /throttl|rate.?limit|too many requests|exceeded .*(cost|limit)/i;
const MISSING_CODE = /^NOT_FOUND$/;
const MISSING_TEXT = /not found|could not be found|does not exist|introuvable/i;
/* Une panne de Shopify n'est pas un refus : ces codes restent « sans raison ». MAX_COST_EXCEEDED est le code que l'Admin API écrit vraiment (r22, shopify#B2) : une requête de Kiwi trop chère, pas un refus de la boutique. */
const OUTAGE_CODE = /^(INTERNAL_SERVER_ERROR|SERVICE_UNAVAILABLE|TIMEOUT|BAD_GATEWAY|GATEWAY_TIMEOUT|MAX_COST_EXCEEDED(_ERROR)?)$/;
/* Ce que Shopify écrit quand il refuse une quantité (le texte seul reste après coup, dans last_error). */
const REFUSED_TEXT = /not stocked at|isn'?t stocked|not tracked|invalid quantity|quantity (must|cannot|is invalid)|cannot be (set|adjusted|changed)|not allowed/i;

/**
 * Le mot de CAUSES d'un échec. Entrée : une Error (status, codes), un objet
 * { status, codes, message }, ou le texte d'une dernière erreur stockée. Le
 * premier critère qui tient gagne, dans l'ordre auth, quota, absent, autre.
 * @param {any} input
 * @returns {string}
 */
export function failureCause(input) {
  const src = typeof input === 'string' ? { message: input } : (input && typeof input === 'object' ? input : {});
  const status = Number(src.status) || 0;
  const codes = (Array.isArray(src.codes) ? src.codes : []).map((c) => String(c || ''));
  const msg = String(src.message == null ? '' : src.message);
  if (status === 401 || status === 403 || codes.some((c) => AUTH_CODE.test(c)) || AUTH_PREFIX.some((p) => msg.startsWith(p)) || AUTH_TEXT.test(msg)) return 'auth';
  if (status === 429 || codes.some((c) => QUOTA_CODE.test(c)) || msg === 'shopify-graphql-429' || QUOTA_TEXT.test(msg)) return 'quota';
  if (status === 404 || codes.some((c) => MISSING_CODE.test(c)) || msg === 'shopify-graphql-404' || MISSING_TEXT.test(msg)) return 'missing';
  if (status === 400 || status === 422 || codes.some((c) => c.trim() !== '' && !OUTAGE_CODE.test(c)) || REFUSED_TEXT.test(msg)) return 'refused';
  return 'other';
}

/**
 * Les causes présentes dans des comptes, la plus fréquente d'abord (à égalité,
 * dans l'ordre de CAUSES). Une cause inconnue n'est jamais retenue.
 * @param {Record<string, number> | null | undefined} counts
 * @returns {string[]}
 */
export function rankCauses(counts) {
  const c = counts && typeof counts === 'object' ? counts : {};
  return CAUSES.map((k, i) => /** @type {[string, number, number]} */ ([k, Math.max(0, Math.floor(Number(c[k]) || 0)), i]))
    .filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map(([k]) => k);
}

/** Additionne deux comptes par cause ; seules les causes connues restent.
 * @param {Record<string, number> | null | undefined} a @param {Record<string, number> | null | undefined} b
 * @returns {Record<string, number>} */
function addCounts(a, b) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const k of CAUSES) {
    const v = (Number(a && a[k]) || 0) + (Number(b && b[k]) || 0);
    if (v > 0) out[k] = v;
  }
  return out;
}

/** @typedef {{ h: number, o: string, n: number, ids: string[], t: number, c?: Record<string, number> }} PushRow */

/**
 * @param {any} env with DB
 * @param {{ merchant: string, outcome: string, id: string, cause?: string }[]} entries
 * @param {number} [now]
 */
export async function logPushes(env, entries, now = Date.now()) {
  if (!env || !env.DB || !Array.isArray(entries) || !entries.length) return;
  const hour = Math.floor(now / HOUR) * HOUR;
  /** @type {Map<string, Map<string, { n: number, ids: string[], c: Record<string, number> }>>} */
  const byMerchant = new Map();
  for (const e of entries) {
    if (!e || !e.merchant || !OUTCOMES.includes(e.outcome)) continue;
    const m = byMerchant.get(String(e.merchant)) || new Map();
    const g = m.get(e.outcome) || { n: 0, ids: [], c: {} };
    g.n++;
    const id = String(e.id || '').slice(0, 120);
    if (id && !g.ids.includes(id) && g.ids.length < MAX_IDS) g.ids.push(id);
    /* Seul un échec porte une cause ; une cause inconnue ne compte pas. */
    const cause = String(e.cause || '');
    if (e.outcome === 'failed' && CAUSES.includes(cause)) g.c = addCounts(g.c, { [cause]: 1 });
    m.set(e.outcome, g);
    byMerchant.set(String(e.merchant), m);
  }
  for (const [merchant, groups] of byMerchant) {
    try {
      await mutateDoc(env, merchant, PUSH_LOG, { v: 1, rows: [] }, (doc) => {
        /** @type {PushRow[]} */
        const rows = (Array.isArray(doc && doc.rows) ? doc.rows : []).filter((r) => r && Number(r.h) >= now - KEEP);
        for (const [o, g] of groups) {
          const row = rows.find((r) => r.h === hour && r.o === o);
          if (row) {
            row.n = (Number(row.n) || 0) + g.n; row.t = now;
            for (const id of g.ids) if (row.ids.length < MAX_IDS && !row.ids.includes(id)) row.ids.push(id);
            if (o === 'failed') row.c = addCounts(row.c, g.c);
          } else {
            /** @type {PushRow} */
            const fresh = { h: hour, o, n: g.n, ids: g.ids.slice(), t: now };
            if (o === 'failed' && Object.keys(g.c).length) fresh.c = addCounts(null, g.c);
            rows.push(fresh);
          }
        }
        rows.sort((a, b) => b.t - a.t);
        const kept = rows.slice(0, MAX_ROWS);
        /* Coupe les plus anciennes d'abord ; les plus récentes gardent leur liste. */
        let total = kept.reduce((sum, r) => sum + (Array.isArray(r.ids) ? r.ids.length : 0), 0);
        for (let i = kept.length - 1; i >= 0 && total > MAX_DOC_IDS; i--) {
          const r = kept[i];
          if (Array.isArray(r.ids) && r.ids.length > FEW) { total -= r.ids.length - FEW; r.ids = r.ids.slice(0, FEW); }
        }
        return { v: 1, rows: kept };
      });
    } catch (_) { /* best effort: the push itself already happened */ }
  }
}

/**
 * The log's rows since `since`, newest first.
 * @param {any} db @param {string} merchant @param {number} since @param {number} limit
 * @returns {Promise<(PushRow & { causes?: string[], causeCounts?: Record<string, number> })[]>}
 */
export async function readPushLog(db, merchant, since, limit) {
  const { data } = await readDoc({ DB: db }, merchant, PUSH_LOG, { v: 1, rows: [] });
  return (Array.isArray(data && data.rows) ? data.rows : [])
    .filter((r) => r && OUTCOMES.includes(r.o) && Number(r.t) >= since)
    .sort((a, b) => b.t - a.t).slice(0, limit)
    .map((r) => {
      /** @type {PushRow & { causes?: string[], causeCounts?: Record<string, number> }} */
      const out = { h: Number(r.h) || 0, o: r.o, n: Math.max(0, Number(r.n) || 0), ids: Array.isArray(r.ids) ? r.ids.map(String).slice(0, MAX_IDS) : [], t: Number(r.t) || 0 };
      if (r.o === 'failed') { const causes = rankCauses(r.c); if (causes.length) { out.causes = causes; out.causeCounts = addCounts(r.c, {}); } }
      return out;
    });
}

/** @param {unknown} v */
const clean = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 80);
const QUIET = new Set(['standard', 'unique', 'default title', 'default']);

/**
 * Names Kiwi catalogue variants (« Chemise lin · Blanc M ») without parsing the
 * whole catalogue in the Worker: catalogItemsWhere reads only the elements
 * asked for. A catalogue split into parts (_catalog-parts.js) is read from the
 * parts of its current generation; a part that is missing leaves some names out.
 * @param {any} db
 * @param {string} merchant
 * @param {string[]} ids
 * @returns {Promise<Map<string, string>>}
 */
export async function variantNames(db, merchant, ids) {
  /** @type {Map<string, string>} */
  const out = new Map();
  const want = [...new Set((ids || []).map((x) => String(x || '')).filter(Boolean))].slice(0, 1000);
  if (!db || !merchant || !want.length) return out;
  try {
    const rows = (await catalogItemsWhere(db, merchant, 'variants', 'id', want, ['id', 'productId', 'colorLabel', 'size'])).map((v) => ({
      id: v.id, pid: v.productId, color: v.colorLabel, size: v.size,
    }));
    const pids = [...new Set(rows.map((r) => String(r.pid || '')).filter(Boolean))].slice(0, 1000);
    /** @type {Map<string, string>} */
    const products = new Map();
    if (pids.length) {
      for (const p of await catalogItemsWhere(db, merchant, 'products', 'id', pids, ['id', 'name'])) products.set(String(p.id), clean(p.name));
    }
    for (const r of rows) {
      const detail = [r.color, r.size].map(clean).filter((x) => x && !QUIET.has(x.toLowerCase())).join(' ');
      const product = products.get(String(r.pid || '')) || '';
      const label = [product, detail].filter(Boolean).join(' · ');
      if (label) out.set(String(r.id), label.slice(0, 120));
    }
  } catch (_) { /* no catalogue, or an old one: lines just go unnamed */ }
  return out;
}
