// Le ticket de la socket temps réel (5 déc. 2026).
//
// Ce fichier ne sert aucune route (préfixe `_`). Il tient deux choses :
//   · liveMerchant() : QUI peut entrer dans la salle d'un commerce, et dans
//     laquelle. La règle d'origine de /api/live/socket, mot pour mot : une
//     caisse appairée (allowTill), un serveur en service, ou le commerçant.
//   · le ticket : une preuve courte, signée, que cette règle a dit oui.
//
// Pourquoi un ticket. Dans l'app iPad (WKWebView, origine capacitor://localhost)
// fetch et XHR passent par le pot à cookies natif d'iOS (CapacitorHttp) ; le
// WebSocket, lui, part de la vue web, SANS cookie. Chez Browse la socket se
// faisait refuser (401) chaque seconde et la caisse retombait sur un sondage
// d'une seconde : ~7 000 requêtes par heure pour un appareil. La caisse demande
// donc d'abord un ticket par fetch (qui porte les cookies, et passe par la même
// règle), puis ouvre la socket avec ce ticket dans l'adresse.
//
// Ce qu'un ticket ouvre : la salle de SON commerce, pour SON rôle, pendant une
// minute. Une salle ne transporte aucune donnée (« ça a bougé ») ; le client
// relit ensuite par ses routes habituelles, avec tous leurs contrôles.

import { hmacHex, entitledMerchant, activeServiceEmployee } from '../../auth/_lib.js';
import { isKitchenFor } from '../../auth/_kitchen-proof.js';
import { tenantFor } from '../_private.js';

export const TICKET_TTL_MS = 60 * 1000;
export const TICKET_SHAPE = /^v1\.\d{13}\.[0-9a-f]{64}$/;

const ROLE = /^[a-z]{0,16}$/;
const norm = (m) => String(m || '').trim().toLowerCase().slice(0, 64);

export async function liveMerchant(request, env, asked, role) {
  if (role === 'caisse') {
    /* allowTill : une caisse appairée n'a pas de session de compte, elle a un
     * jeton de terminal, le même qui lui ouvre déjà /api/service/events. */
    return await entitledMerchant(request, env, asked, { allowTill: true }) || '';
  }
  if (role === 'cuisine') {
    /* L'écran cuisine : sa propre preuve (auth/_kitchen-proof.js), pour son
     * commerce seulement ; sinon l'appareil est une caisse ou celui du patron. */
    const own = norm(asked);
    if (own && await isKitchenFor(request, env, own)) return own;
    return await entitledMerchant(request, env, asked, { allowTill: true }) || '';
  }
  if (role === 'service') {
    const employee = await activeServiceEmployee(request, env, asked);
    return employee ? employee.merchant : '';
  }
  return await tenantFor(request, env, asked) || '';
}

const message = (merchant, role, exp) => 'kiwi-live-ticket-v1:' + norm(merchant) + ':' + String(role || '') + ':' + exp;

export async function mintTicket(secret, merchant, role, now = Date.now()) {
  const exp = now + TICKET_TTL_MS;
  return 'v1.' + exp + '.' + await hmacHex(secret, message(merchant, role, exp));
}

function sameHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* Le commerce que le ticket ouvre, ou '' : mauvaise forme, échu, trop loin
 * dans le futur, autre commerce, autre rôle, autre secret. */
export async function ticketMerchant(secret, ticket, asked, role, now = Date.now()) {
  const t = String(ticket || '');
  if (!secret || !TICKET_SHAPE.test(t) || !ROLE.test(String(role || ''))) return '';
  const merchant = norm(asked);
  if (!merchant) return '';
  const [, expText, sig] = t.split('.');
  const exp = Number(expText);
  if (!(exp > now) || exp > now + TICKET_TTL_MS) return '';
  return sameHex(sig, await hmacHex(secret, message(merchant, role, exp))) ? merchant : '';
}
