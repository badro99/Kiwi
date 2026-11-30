// L'historique de l'envoi du stock Kiwi vers Shopify. La file
// (shopify_sync_outbox) efface une ligne envoyée : sans ceci, un envoi réussi
// ne laissait aucune trace (note Fable du 30 nov. 2026). Une ligne par heure
// et issue ('pushed', 'failed', 'drift', 'gone'), comptée, avec au plus cinq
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

const HOUR = 3600e3;
const KEEP = 30 * 86400e3;
const MAX_IDS = 5;
const MAX_ROWS = 300;
export const PUSH_LOG = 'shopify-push-log';
export const OUTCOMES = ['pushed', 'failed', 'drift', 'gone'];

/** @typedef {{ h: number, o: string, n: number, ids: string[], t: number }} PushRow */

/**
 * @param {any} env with DB
 * @param {{ merchant: string, outcome: string, id: string }[]} entries
 * @param {number} [now]
 */
export async function logPushes(env, entries, now = Date.now()) {
  if (!env || !env.DB || !Array.isArray(entries) || !entries.length) return;
  const hour = Math.floor(now / HOUR) * HOUR;
  /** @type {Map<string, Map<string, { n: number, ids: string[] }>>} */
  const byMerchant = new Map();
  for (const e of entries) {
    if (!e || !e.merchant || !OUTCOMES.includes(e.outcome)) continue;
    const m = byMerchant.get(String(e.merchant)) || new Map();
    const g = m.get(e.outcome) || { n: 0, ids: [] };
    g.n++;
    const id = String(e.id || '').slice(0, 120);
    if (id && !g.ids.includes(id) && g.ids.length < MAX_IDS) g.ids.push(id);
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
          } else rows.push({ h: hour, o, n: g.n, ids: g.ids.slice(), t: now });
        }
        rows.sort((a, b) => b.t - a.t);
        return { v: 1, rows: rows.slice(0, MAX_ROWS) };
      });
    } catch (_) { /* best effort: the push itself already happened */ }
  }
}

/**
 * The log's rows since `since`, newest first.
 * @param {any} db @param {string} merchant @param {number} since @param {number} limit
 * @returns {Promise<PushRow[]>}
 */
export async function readPushLog(db, merchant, since, limit) {
  const { data } = await readDoc({ DB: db }, merchant, PUSH_LOG, { v: 1, rows: [] });
  return (Array.isArray(data && data.rows) ? data.rows : [])
    .filter((r) => r && OUTCOMES.includes(r.o) && Number(r.t) >= since)
    .sort((a, b) => b.t - a.t).slice(0, limit)
    .map((r) => ({ h: Number(r.h) || 0, o: r.o, n: Math.max(0, Number(r.n) || 0), ids: Array.isArray(r.ids) ? r.ids.map(String).slice(0, MAX_IDS) : [], t: Number(r.t) || 0 }));
}

/** @param {unknown} v */
const clean = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 80);
const QUIET = new Set(['standard', 'unique', 'default title', 'default']);

/**
 * Names Kiwi catalogue variants (« Chemise lin · Blanc M ») without parsing the
 * catalogue in the Worker: SQLite reads the few rows asked for. A catalogue
 * split into parts (_catalog-parts.js) keeps no variants on its head row and
 * simply gives no names.
 * @param {any} db
 * @param {string} merchant
 * @param {string[]} ids
 * @returns {Promise<Map<string, string>>}
 */
export async function variantNames(db, merchant, ids) {
  /** @type {Map<string, string>} */
  const out = new Map();
  const want = [...new Set((ids || []).map((x) => String(x || '')).filter(Boolean))].slice(0, 60);
  if (!db || !merchant || !want.length) return out;
  try {
    const marks = want.map(() => '?').join(', ');
    const vs = await db.prepare(
      `SELECT json_extract(v.value, '$.id') AS id, json_extract(v.value, '$.productId') AS pid,
              json_extract(v.value, '$.colorLabel') AS color, json_extract(v.value, '$.size') AS size
         FROM catalogs c, json_each(c.data, '$.variants') v
        WHERE c.merchant = ? AND json_valid(c.data) AND json_extract(v.value, '$.id') IN (${marks})`
    ).bind(merchant, ...want).all();
    const rows = vs.results || [];
    const pids = [...new Set(rows.map((r) => String(r.pid || '')).filter(Boolean))].slice(0, 60);
    /** @type {Map<string, string>} */
    const products = new Map();
    if (pids.length) {
      const ps = await db.prepare(
        `SELECT json_extract(p.value, '$.id') AS id, json_extract(p.value, '$.name') AS name
           FROM catalogs c, json_each(c.data, '$.products') p
          WHERE c.merchant = ? AND json_valid(c.data) AND json_extract(p.value, '$.id') IN (${pids.map(() => '?').join(', ')})`
      ).bind(merchant, ...pids).all();
      for (const p of ps.results || []) products.set(String(p.id), clean(p.name));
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
