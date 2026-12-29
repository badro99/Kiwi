// Kiwi · GET /api/cash-counts?merchant=<slug>&month=AAAA-MM
//
// Les comptages du tiroir d'un mois, pour la page « Écarts de caisse » du
// tableau de bord (assets/cash-gaps.js) : chaque clôture et chaque passation,
// avec l'attendu, le compté, l'écart et la personne. Lecture seule, dans le
// registre que les caisses écrivent (cash_session_events).
//
// Le propriétaire (ou l'opérateur Kiwi) seulement. Une caisse appairée est
// refusée : sur un commerce qui compte à l'aveugle, cette page est justement ce
// que l'équipe ne doit pas voir. Aucun code n'est lu ni rendu, des noms seulement.
import { entitledMerchant, json } from '../auth/_lib.js';
import { businessDate, merchantCutoff, merchantZone } from './_business-day.js';

const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const MARGIN = 2 * 86400000;   // le fuseau et la journée de 5 h débordent du mois civil
const MAX = 1000;

const ref = (v) => String(v || '').replace(/[^A-Za-z0-9._:-]/g, '').slice(0, 96);   // cash-identity.js › cashActorRef

/* L'auteur d'un comptage : l'identifiant du code qui tient la caisse, ou le nom
   épuré que la passation envoie quand le responsable du tiroir n'est pas au clavier. */
async function namesOf(db, merchant) {
  const names = new Map();
  try {
    for (const p of (await db.prepare('SELECT id, name FROM staff_pins WHERE merchant = ?').bind(merchant).all()).results || []) {
      if (!p.name) continue;
      names.set(String(p.id), String(p.name));
      if (!names.has(ref(p.name))) names.set(ref(p.name), String(p.name));
    }
  } catch (_) {}
  return names;
}

export async function onRequestGet({ request, env }) {
  if (!env || !env.DB) return json({ error: 'no-db' }, 503);
  const url = new URL(request.url);
  const asked = String(url.searchParams.get('merchant') || '').slice(0, 64), month = String(url.searchParams.get('month') || '');
  if (!SLUG.test(asked) || !MONTH.test(month)) return json({ error: 'invalid' }, 400);
  if ((await entitledMerchant(request, env, asked)) !== asked) return json({ error: 'forbidden' }, 403);

  const [y, m] = month.split('-').map(Number);
  let rows;
  try {
    rows = (await env.DB.prepare(`SELECT id, event_type AS type, expected_cents AS expected, counted_cents AS counted, gap_cents AS gap,
        gap_reason AS reason, actor_id AS actor, counterparty_actor_id AS other, occurred_ts AS at
      FROM cash_session_events WHERE merchant = ? AND event_type IN ('close', 'handover') AND occurred_ts >= ? AND occurred_ts < ?
      ORDER BY occurred_ts DESC LIMIT ${MAX}`)
      .bind(asked, Date.UTC(y, m - 1, 1) - MARGIN, Date.UTC(y, m, 1) + MARGIN).all()).results || [];
  } catch (_) { return json({ error: 'unavailable' }, 503); }

  const names = await namesOf(env.DB, asked), zone = await merchantZone(env, asked), cutoff = await merchantCutoff(env, asked);
  let seen = {};
  try { seen = JSON.parse((await env.DB.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'z-reviewed'").bind(asked).first()).data).seen || {}; } catch (_) {}
  const cents = (v) => (v == null ? null : Number(v) || 0);
  const counts = rows.map((r) => {
    const proven = Object.hasOwn(seen, r.id) ? seen[r.id] : null;   // prouvé par un code à la réception (_close-gap-alert.js)
    return {
      id: r.id, type: r.type, at: Number(r.at) || 0, day: businessDate(Number(r.at) || 0, cutoff, zone),
      expected: cents(r.expected), counted: cents(r.counted), gap: cents(r.gap), reason: r.reason || '',
      by: String((proven && proven.name) || names.get(String(r.actor)) || '').slice(0, 60),
      to: r.type === 'handover' ? String(names.get(String(r.other)) || '').slice(0, 60) : '',
    };
  }).filter((c) => c.day.slice(0, 7) === month);
  return json({ ok: true, month, counts }, 200, { 'Cache-Control': 'private, no-store' });
}
