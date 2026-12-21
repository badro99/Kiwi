/* Pages publiques « utilitaires » et réponse 404 du site public.
 *
 * Audit du site public (8 nov 2026) : kiwi-os.com/zzz, /404 et /status
 * répondaient tous 401 avec l'écran de connexion marchand. Un visiteur
 * croyait qu'on lui demandait un compte, un robot indexait un 401, et la page
 * de statut (faite pour être lue PENDANT une panne, par quelqu'un qui n'arrive
 * justement pas à se connecter) était inaccessible.
 *
 * Vit hors de functions/_middleware.js, qui est épinglé à sa taille
 * (tools/file-size-ratchet-test.mjs). Test : tools/public-404-test.mjs. */

/* /api/status : la mesure en direct que lit la page de statut (functions/api/status.js), sans donnée marchande. */
/* /demo et /demo/till : la caisse d'essai, sans compte, dans son bac à sable
 * (functions/demo/, tools/public-demo-browser-test.mjs). */
const DEMO_PATHS = new Set(['/demo', '/demo/', '/demo/till']);
const UTILITY_PATHS = new Set(['/status.html', '/status', '/api/status', '/404.html', '/404', '/404/']);

export function isPublicUtilityPath(path) {
  return UTILITY_PATHS.has(path) || DEMO_PATHS.has(path);
}

/* Un lien mort (faute de frappe, ancienne URL, lien partagé tronqué) reçoit la
 * page 404 du site au lieu du gate. On demande à la couche statique si le
 * chemin existe : Cloudflare Pages répond 404 avec notre 404.html quand il
 * n'existe pas ; une page de l'application qui EXISTE répond 200 et reste
 * derrière le gate (l'appelant). Rien n'est révélé : les deux dépôts sont
 * publics. Renvoie null quand le chemin existe ou que la couche statique ne
 * répond pas. Jamais pour /api : une API garde ses réponses JSON. */
export async function notFoundFor(request, env, path) {
  if (path.startsWith('/api/') || !env || !env.ASSETS || typeof env.ASSETS.fetch !== 'function') return null;
  let probe = null;
  try { probe = await env.ASSETS.fetch(new Request(request.url, { method: 'GET' })); } catch (_) { return null; }
  if (!probe || probe.status !== 404) return null;
  return new Response(request.method === 'HEAD' ? null : probe.body, {
    status: 404,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/* L'annuaire Kiwi (functions/api/_directory-page.js). Ses pages vivent sous
 * /fr/, /en/ et /ar/, déjà publics en lecture. Ce qui reste à ouvrir, et
 * rien d'autre : les deux envois d'un visiteur sans compte (inscrire un
 * commerce, signaler une fiche), qui se défendent eux-mêmes (piège, temps de
 * saisie signé, limiteur par IP, champs bornés) et n'écrivent qu'en
 * modération ; et le sitemap de l'annuaire. La fiche premium d'un client
 * (/api/directory/listing) et la modération (/api/admin/directory) restent
 * derrière la porte. Le logo d'une fiche client se lit aussi sans compte
 * (/api/directory/logo, images intégrées seulement, tools/directory-logo-test.mjs).
 * Test : tools/directory-api-test.mjs. */
const DIRECTORY_POSTS = new Set(['/api/directory/submit', '/api/directory/report']);
export function isPublicDirectoryRequest(method, path) {
  // Le compte des clics du site, sans rien sur le visiteur (functions/api/site-event.js).
  if (method === 'POST') return DIRECTORY_POSTS.has(path) || path === '/api/site-event';
  return (method === 'GET' || method === 'HEAD') && (path === '/sitemap-annuaire.xml' || path === '/api/directory/logo');
}

/* Les adresses retirées du site public et leur remplaçante (21 déc. 2026).
 * Cloudflare Pages sert encore pendant une semaine, depuis son cache, un
 * fichier qui a quitté le dépôt : seule la porte peut le retirer vraiment.
 * Test : tools/retired-pages-test.mjs. */
export const RETIRED = Object.freeze({
  '/fr/clients/': '/fr/annuaire/',
  '/fr/donnees-et-assistance/': '/support',
  '/fr/guides/changer-logiciel-caisse/': '/fr/guides/logiciel-caisse-restaurant-maroc/',
  '/en/customers/': '/en/directory/',
  '/en/data-and-support/': '/support',
  '/en/guides/switch-pos/': '/en/guides/restaurant-pos-software-morocco/',
});

/* Le lien entre le site et l'app Kiwi Pro : un lien du tableau de bord ouvert
 * depuis un e-mail ouvre l'app, et le téléphone propose le mot de passe déjà
 * enregistré. L'identifiant d'équipe Apple n'entre jamais dans Git
 * (app/ios/ExportOptions.plist) : on lit celui des notifications. */
const APP_ID = 'com.kiwios.pro';
const ANDROID_UPLOAD_CERT = 'E7:C6:2A:AF:89:53:38:0E:EC:67:A1:5A:EC:18:00:24:AE:80:B9:E2:65:4D:F7:38:CE:E8:54:E2:45:2E:49:79';
const wellKnown = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': status === 200 ? 'public, max-age=3600' : 'no-store' },
});

/* Ce que la porte répond elle-même, sans fichier ni session ; null sinon. */
export function publicSiteAnswer(path, env) {
  const to = RETIRED[path.replace(/index\.html$/, '').replace(/\/?$/, '/')];
  if (to) return new Response(null, { status: 301, headers: { Location: to, 'Cache-Control': 'public, max-age=3600' } });
  if (path === '/.well-known/apple-app-site-association') {
    const team = String((env && env.APNS_TEAM_ID) || '').trim();
    if (!/^[A-Z0-9]{10}$/.test(team)) return wellKnown(404, {});
    const app = `${team}.${APP_ID}`;
    return wellKnown(200, {
      applinks: { details: [{ appIDs: [app], components: [
        // Une adresse avec des paramètres (retour Shopify, offre choisie, langue) reste au navigateur : l'app les perdrait.
        { '/': '/dashboard', '?': '?*', exclude: true }, { '/': '/dashboard.html', '?': '?*', exclude: true },
        { '/': '/dashboard' }, { '/': '/dashboard.html' },
      ] }] },
      webcredentials: { apps: [app] },
    });
  }
  if (path === '/.well-known/assetlinks.json') return wellKnown(200, [{
    relation: ['delegate_permission/common.handle_all_urls', 'delegate_permission/common.get_login_creds'],
    target: { namespace: 'android_app', package_name: APP_ID, sha256_cert_fingerprints: [ANDROID_UPLOAD_CERT] },
  }]);
  return null;
}
