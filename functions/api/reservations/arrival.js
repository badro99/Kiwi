/* POST /api/reservations/arrival · { merchant, id, status }
 *
 * La caisse dit « ils sont là » (checked_in), « ils ne sont pas venus »
 * (no_show), ou revient en arrière (confirmed). Elle n'a qu'une vue du carnet
 * sans téléphone, courriel ni lien de gestion (_reservations-view.js) et ne le
 * réécrit jamais en entier : le carnet est un document à arbitrage, gardé
 * contre la double réservation, qu'un comptoir n'a pas à remonter pour changer
 * un statut. Ici, une seule réservation change, et seulement son statut et sa
 * date de mise à jour. Un séjour d'hôtel a ses propres registres (réception,
 * hotel_reservations) : il est refusé. tools/till-reservation-arrival-test.mjs */
import { json } from '../../auth/_lib.js';
import { tenantFor } from '../_private.js';
import { mutateDoc } from '../_doc-cas.js';
import { poke } from '../_live.js';

const ID = /^[a-zA-Z0-9_-]{1,64}$/;
/* D'où l'on peut partir vers chaque statut demandé. */
const FROM = {
  checked_in: new Set(['requested', 'confirmed', 'no_show']),
  no_show: new Set(['requested', 'confirmed', 'checked_in']),
  confirmed: new Set(['checked_in', 'no_show']),
};

export async function onRequestPost({ request, env }) {
  if (!env || !env.DB) return json({ error: 'not-configured' }, 503);
  let body;
  try { body = await request.json(); } catch (_) { return json({ error: 'invalid' }, 400); }
  const asked = String(body && body.merchant || '').trim().toLowerCase().slice(0, 64);
  const id = String(body && body.id || ''), status = String(body && body.status || '');
  if (!asked || !ID.test(id) || !FROM[status]) return json({ error: 'invalid' }, 400);
  const merchant = await tenantFor(request, env, asked, { strict: true });
  if (!merchant || merchant !== asked) return json({ error: 'forbidden' }, 403);

  /** @type {[number, string] | null} */ let refusal = null;
  /** @type {any} */ let result = null;
  const now = Date.now();
  const next = await mutateDoc(env, merchant, 'reservations', null, (doc) => {
    refusal = null; result = null;
    const list = doc && Array.isArray(doc.bookings) ? doc.bookings : null;
    const rec = list && list.find((b) => b && b.id === id);
    if (!rec) { refusal = [404, 'not-found']; return null; }
    if (rec.hotel) { refusal = [409, 'hotel-stay']; return null; }
    if (rec.status === status) { result = rec; return null; }
    if (!FROM[status].has(rec.status)) { refusal = [409, 'transition']; return null; }
    if (status === 'no_show' && now < (+rec.startAt || 0)) { refusal = [409, 'too-early']; return null; }
    rec.status = status;
    rec.updatedAt = Math.max(now, (+rec.updatedAt || 0) + 1);
    result = rec;
    return doc;
  });
  if (refusal) return json({ error: refusal[1] }, refusal[0]);
  if (!result) return json({ error: 'unavailable' }, 503);
  if (next) await poke(env, merchant, 'reservations');
  return json({ ok: true, id: result.id, status: result.status, updatedAt: result.updatedAt });
}
