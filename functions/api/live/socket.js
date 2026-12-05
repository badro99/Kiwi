// /api/live/socket — la porte du concentrateur temps réel.
//
// Pourquoi passer par ici plutôt que d'ouvrir la socket directement sur l'URL
// workers.dev du Worker : le cookie de session est posé sur kiwi-os.com. Une
// socket ouverte vers un autre domaine ne l'emporterait pas, et on se
// retrouverait à réinventer un jeton d'accès rien que pour ça. En passant par
// une Pages Function du même domaine, on réutilise TELLE QUELLE l'autorisation
// déjà écrite pour /api/service/events — même fonction, mêmes règles, même
// comportement en cas de refus.
//
// Et c'est important que ce soit exactement les mêmes : ce sont elles qui
// décident dans QUELLE salle on entre. La salle porte le slug du commerçant tel
// que le serveur l'a résolu, jamais celui que le client a demandé.
//
// Ce que la socket donne une fois ouverte : un signal creux, « ça a bougé ».
// Aucune donnée. Le client relit ensuite par sa route habituelle, qui refait
// tous ses contrôles — y compris le filtrage par employé de /api/service/events,
// qui ne montre à un serveur que ses tables et celles qu'il couvre.

// Depuis le 5 déc. 2026, la même règle vit dans _ticket.js (liveMerchant), et
// une socket peut aussi présenter un ticket d'une minute que cette règle a signé
// par GET /api/live/ticket : l'app iPad ouvre ses WebSocket sans cookie.

import { json } from '../../auth/_lib.js';
import { liveMerchant, ticketMerchant } from './_ticket.js';

export async function onRequestGet({ request, env }) {
  if (request.headers.get('Upgrade') !== 'websocket') {
    return json({ error: 'expected-websocket' }, 426);
  }

  /* Pas de binding = fonctionnalité pas encore déployée. On le DIT, et le
   * navigateur reste sur ses sondages sans réessayer en boucle. */
  if (!env.LIVE) return json({ error: 'unbound' }, 503);
  if (!env.DB || !env.AUTH_SECRET) return json({ error: 'not-configured' }, 503);

  const url = new URL(request.url);
  const asked = String(url.searchParams.get('merchant') || '').trim().toLowerCase().slice(0, 64);
  const role = String(url.searchParams.get('role') || '').toLowerCase();
  const ticket = url.searchParams.get('ticket');

  /* Un ticket présenté décide seul : la porte (functions/_middleware.js) l'a
   * laissé passer sans cookie sur sa seule forme, c'est ici qu'il est vérifié.
   * Sinon, la règle d'origine sur les cookies : une caisse appairée
   * (allowTill), un serveur en service, ou le commerçant. */
  const merchant = ticket != null
    ? await ticketMerchant(env.AUTH_SECRET, ticket, asked, role)
    : await liveMerchant(request, env, asked, role);
  if (!merchant) return json({ error: 'forbidden-merchant' }, 403);

  return env.LIVE.get(env.LIVE.idFromName(merchant)).fetch(request);
}
