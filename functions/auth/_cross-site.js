/* Une requête qu'un AUTRE site a fait partir de ce navigateur.
 *
 * Les cookies sont SameSite=Lax : un formulaire venu d'ailleurs n'emporte pas
 * la session. Il reste deux gestes qu'il peut faire sans elle : ouvrir une
 * session au nom de l'attaquant (connexion, inscription, lien de réinitialisation
 * ou code d'employé postés en text/plain, puis Set-Cookie accepté sur une
 * navigation) et fermer celle de la victime (GET /auth/logout dans une image ou
 * un lien). Revue CodeRabbit du 10 déc. 2026 (#148, #150, GPT 297, 298).
 *
 * Refusé : un Origin d'un autre hôte, l'Origin opaque « null », ou
 * Sec-Fetch-Site: cross-site. Admis : la même origine, une requête sans aucun
 * de ces en-têtes (appel natif, outil, ancien navigateur), et les origines
 * locales de l'app native (même liste que functions/_middleware.js). */
const APP_ORIGIN = /^(?:capacitor|ionic):\/\/localhost$|^https?:\/\/localhost(?::\d{2,5})?$/;

export function crossSite(request) {
  const headers = request && request.headers;
  if (!headers) return false;
  const origin = headers.get('Origin');
  if (origin) {
    if (APP_ORIGIN.test(origin)) return false;
    if (origin === 'null') return true;
    try { return new URL(origin).host !== new URL(request.url).host; } catch (_) { return true; }
  }
  return headers.get('Sec-Fetch-Site') === 'cross-site';
}
