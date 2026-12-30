/* Caisse boutique · la fenêtre de retour du commerçant.
 *
 * Le réglage (0 à 90 jours, 7 par défaut) se pose au tableau de bord et vit
 * dans le document `policies` (assets/merchant-policies.js). Ici la caisse le
 * lit et l'applique sur la journée d'activité (05:00), comme le Z :
 *  · le journal garde assez de jours pour retrouver les ventes de la fenêtre
 *    (au moins 7 jours, au plus 30 : au-delà le journal local dépasserait le
 *    quota du navigateur ; une vente plus ancienne se lit sur le serveur, une
 *    journée à la fois, quand la caissière choisit cette date : old-sales.js) ;
 *  · une vente hors fenêtre se retourne seulement avec l'accord d'un
 *    responsable : la caisse l'annonce et signe `windowOverride` dans
 *    l'accord (/api/pin/verify), que le serveur exige au remboursement et à
 *    l'émission d'un avoir (functions/api/_return-window.js). */
import '../merchant-policies.js?v=4';
import { tillNow } from './till-clock.js?v=2';

const MIN_KEPT = 7, MAX_KEPT = 30;
const policies = () => globalThis.KiwiPolicies || null;

export const windowDays = () => { const P = policies(); return P ? P.returnWindowDays() : 7; };
/* Le nombre de jours de ventes que le journal local conserve. */
export const retainDays = () => Math.max(MIN_KEPT, Math.min(MAX_KEPT, windowDays()));
/* Vrai quand la vente est hors de la fenêtre. `dayKeyOf` est la clé de journée
   d'activité de la caisse (retDayKey) ; une date inconnue ne bloque pas. */
export function outsideWindow(at, dayKeyOf) {
  const P = policies();
  if (!P || !at) return false;
  return !P.inReturnWindow(dayKeyOf(at), dayKeyOf(tillNow()), windowDays());
}
/* Jusqu'où le calendrier de la page Échanges remonte : la plus longue fenêtre
   qu'un commerçant peut poser (90 jours), quelle que soit la sienne. Il
   s'arrêtait au bout de la fenêtre, si bien qu'une cliente venue un jour trop
   tard n'avait plus de ticket à retrouver, même avec l'accord d'un responsable
   (Mabs, 4 déc. 2026). Au-delà du journal local, la journée se lit sur le
   serveur (old-sales.js). */
export const REACH_DAYS = 90;
export const reachDays = () => Math.max(retainDays(), REACH_DAYS);
/* Échanger une pièce d'une vente hors fenêtre demande l'accord d'un
   responsable, comme l'avoir (dont le serveur exige `windowOverride`) : la
   carte l'annonce déjà, « Hors fenêtre de retour · accord d'un responsable ».
   Rend false quand cette caisse ne peut pas demander de code : la caissière
   ne doit alors pas pouvoir passer outre. `go` n'est appelé qu'après l'accord. */
export function askLateExchange(ticketRef, go, w = globalThis.window) {
  if (!w || typeof w.requireManager !== 'function') return false;
  const tr = (w.KiwiCaisseLang && w.KiwiCaisseLang.tr) || ((s) => s);
  w.requireManager(`${tr('Échange')} · ticket ${ticketRef} · ${tr('hors fenêtre de retour')}`, () => go());
  return true;
}
/* Le sous-titre de la page Échanges, avec la vraie fenêtre. */
export function windowSentence(market) {
  const n = windowDays();
  if (market) return n === 0 ? 'Retour sur accord d’un responsable' : n === 1 ? 'Retour le jour de l’achat, avec le ticket' : `Retour sous ${n} jours, avec le ticket`;
  if (n === 0) return 'Retour sur accord d’un responsable seulement, échange ou avoir, jamais de remboursement espèces';
  if (n === 1) return 'Retour le jour de l’achat avec ticket, échange ou avoir, jamais de remboursement espèces';
  return `Retour sous ${n} jours avec ticket, échange ou avoir, jamais de remboursement espèces`;
}
