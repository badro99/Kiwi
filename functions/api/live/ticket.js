// GET /api/live/ticket?merchant=…&role=… → { ticket, expires }
//
// Le laissez-passer d'une minute de la socket temps réel : voir _ticket.js pour
// le pourquoi (l'app iPad ouvre ses WebSocket sans cookie). La règle est celle
// de la socket elle-même, liveMerchant() : une caisse appairée (allowTill), un
// serveur en service, ou le commerçant. Le ticket nomme le commerce que le
// serveur a résolu, jamais celui que le client a demandé.

import { json } from '../../auth/_lib.js';
import { liveMerchant, mintTicket, TICKET_TTL_MS } from './_ticket.js';

export async function onRequestGet({ request, env }) {
  if (!env.AUTH_SECRET || !env.DB) return json({ error: 'not-configured' }, 503);
  const url = new URL(request.url);
  const asked = String(url.searchParams.get('merchant') || '').trim().toLowerCase().slice(0, 64);
  const role = String(url.searchParams.get('role') || '').toLowerCase().slice(0, 16);
  const merchant = await liveMerchant(request, env, asked, role);
  if (!merchant) return json({ error: 'forbidden-merchant' }, 403);
  const now = Date.now();
  return json({ ticket: await mintTicket(env.AUTH_SECRET, merchant, role, now), merchant, expires: now + TICKET_TTL_MS });
}
