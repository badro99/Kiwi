// Kiwi — full-site account gate (Cloudflare Pages Function).
//
// Server-side protection for private pages and APIs, with explicit public
// surfaces below. Public static resources bypass Functions through _routes.json.
// The account gate runs only on Cloudflare Pages (inert on the local static
// server and on GitHub Pages), before private content is served.
//
// Two ways in, checked in this order:
//   1. Account session — a merchant who signed up / logged in (email + password).
//      Handled by /auth/* (see functions/auth/*). Session = HMAC-signed cookie,
//      verified here with AUTH_SECRET.
//   2. Employee access — email + personal 4-digit code saved by the owner in
//      Dashboard → Équipe. It opens only the employee app, never the dashboard.
//
// ── Configure (Cloudflare Pages → Settings → Variables & Secrets) ─────────────
//   AUTH_SECRET   = <random 32-byte hex>   (secret; signs account sessions)
//   SITE_PASSWORD = (retired; its kiwi_gate cookie opens nothing since 2026-12-01)
//   LEADS_WEBHOOK = <Google Apps Script /exec URL>  (optional; mirrors signups)
// With NEITHER AUTH_SECRET nor SITE_PASSWORD set, the site serves openly (dev).
// Changing a variable requires a fresh deployment (not "Retry") to take effect.

import { partnerWebhookOpen } from './_partner-webhooks.js';
import { walletOpen } from './_wallet-public.js';
import {
  readSession, readCookie, SESS_COOKIE, clearSessionCookie,
  makeSession, sessionCookie, sessionNeedsRefresh, sessionRevocation,
  operatorToken, OP_COOKIE, operatorIdToken, OPID_COOKIE, namedOperatorId, verifyPassword,
  findEmployeeCredential, employeeEmailKey, employeeToken, employeeCookie, activeServiceEmployee,
  limitClear, limitReserve, limitRelease, targetKey,
  TILL_COOKIE, TILL_STORE_COOKIE, TILL_STORE, tillVerification, readEmployee,
} from './auth/_lib.js';
import { metadataResponse, protectedResourceMetadata, authorizationServerMetadata } from './api/agent/_oauth.js';
import { withFastNext } from './_fast-next.js';
import { isPublicUtilityPath, notFoundFor, isPublicDirectoryRequest } from './_public-pages.js';
import { visitorRedirect, recordOldOrigin } from './_origin-move.js';
import { tierBlock } from './auth/_session-tier.js';
import { DASHBOARD_PAGES, lockedMayPass, sessionLockState, lockSession, withoutSession, lockedResponse } from './auth/_dashboard-lock.js';
import { kitchenMayPass } from './auth/_kitchen-proof.js';

const UNLOCK_PATH = '/__unlock';
const OPERATOR_PATH = '/__operator';
const LANGUAGE_COOKIE = 'kiwi_lang';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days
const CANONICAL_HOST = 'kiwi-os.com';

/* ── UNE CAISSE APPAIRÉE N'A PAS BESOIN DU MOT DE PASSE DU PATRON ────────────
 * Jusqu'au 2026-08-05, une tablette appairée passait cette porte avec le code
 * équipe partagé (kiwi_gate). Ce code a été remplacé par l'accès employé
 * personnel, et rien n'a pris sa place pour les caisses : depuis, la page de la
 * caisse ne s'ouvrait QU'AVEC la session du propriétaire. Un « Sortir », un
 * mot de passe changé, trente jours sans rechargement, une base qui tousse au
 * lancement : la tablette retombait sur l'écran de connexion du patron, et
 * personne au comptoir ne pouvait la rouvrir sans ses identifiants.
 *
 * La preuve de caisse (`kiwi_till`, 365 jours, coupable par magasin et par
 * appareil) ouvre maintenant la PAGE de la caisse et les seules API qu'elle
 * appelle, et rien d'autre : ni le tableau de bord, ni /api/me, ni une route
 * qui ne sait pas reconnaître une caisse. Chaque handler de TILL_PATHS
 * revérifie lui-même la caisse contre le magasin demandé (tenantFor,
 * entitledMerchant allowTill, isTillFor, verifyStaffPin requireTill) ; passer
 * la porte ne lui donne aucun droit de plus. tools/till-gate-test.mjs tient la
 * liste : une route ajoutée ici dont le handler ignore les caisses fait échouer
 * le contrôle. */
const TILL_PAGES = new Set(['/kiwi-caisse', '/kiwi-caisse.html', '/kiwi-cuisine', '/kiwi-cuisine.html']);
export const TILL_PATHS = new Set([
  '/api/config', '/api/store', '/api/menu/availability', '/api/catalog', '/api/clients',
  '/api/operations', '/api/order/queue', '/api/feed', '/api/service/events', '/api/team/live',
  '/api/live/socket', '/api/live/ticket', '/api/inventory/movements', '/api/inventory/counts',
  '/api/cash-sessions', '/api/z-reconciliation', '/api/ticket-sequence',
  '/api/store-credits', '/api/receivables', '/api/retail-balances', '/api/invoice',
  '/api/pin/verify', '/api/pair/state', '/api/pair/create', '/api/pairs', '/api/print/bridges', '/api/print/jobs',
  '/api/hotel/room-charges', '/api/sister-stock', '/api/bestsellers', '/api/price-lists/snapshot', '/api/credit/till', '/api/cheques', '/api/channel/glovo/till',
  '/api/till-payees',
]);
/* Routes que la caisse appelle elle-même mais que le tableau de bord du patron
 * modifie aussi (droits, réglages d'accord) : une caisse appairée y passe, une
 * session verrouillée seulement avec une preuve de caisse et SANS sa session.
 * Hors de TILL_PATHS, qui laisse passer une session verrouillée telle quelle.
 * Leur 401 gelait toutes les lectures de la caisse trente minutes (kiwi-env.js,
 * nuit simulée 7) ; tools/till-shared-paths-test.mjs. */
export const TILL_SHARED_PATHS = new Set(['/api/forecast', '/api/approvals', '/api/permissions', '/api/day-reports',
  '/api/sellers', '/api/commissions', '/api/stock-transfers', '/api/sale/method', '/api/shop/orders', '/api/shop/decide',
  '/api/media', '/api/wallet/till-token', '/api/hotel/stays', '/api/hotel/stay-payments', '/api/hotel/tourist-tax',
  '/api/ozon/cities', '/api/ozon/notes', '/api/ozon/exchange', '/api/ozon/parcels']);
/* Restent au patron (leur handler ne reconnaît jamais une caisse) : /api/notifications,
 * /api/admin/roster, /api/stock/lookup (la caisse a /api/sister-stock), /api/ozon/account.
 * Leur refus ne gèle plus la caisse (kiwi-env.js, route par route). */
function tillStoreOf(request, url) {
  const saved = readCookie(request, TILL_STORE_COOKIE) || '';
  if (TILL_STORE.test(saved)) return saved;
  /* Une caisse appairée avant ce cookie ne l'a pas encore : ses appels d'API
   * nomment leur magasin. La page, elle, attend le cookie (GET /api/pair/state
   * le pose au premier appel). */
  const asked = (url.searchParams.get('merchant') || '').trim();
  return TILL_STORE.test(asked) ? asked : '';
}

/* One public origin, one landing URL. The previous static export served a full
 * second copy at `/`, while `www` could serve every page again under another
 * hostname. Redirect before the account gate so crawlers and visitors receive
 * the same single-hop answer without needing JavaScript or a session. The
 * destination host is fixed, never derived from an untrusted Host header. */
function canonicalSiteRedirect(request) {
  const url = new URL(request.url);
  const isRoot = url.pathname === '/' || url.pathname === '/index.html';
  const isApex = url.hostname === CANONICAL_HOST;
  const isWww = url.hostname === `www.${CANONICAL_HOST}`;
  const isHttp = url.protocol !== 'https:';
  if (!isWww && !(isApex && (isRoot || isHttp))) return null;

  url.protocol = 'https:';
  url.hostname = CANONICAL_HOST;
  url.port = '';
  if (isRoot) url.pathname = '/fr/';
  return new Response(null, {
    status: 308,
    headers: {
      Location: url.toString(),
      'Cache-Control': 'public, max-age=3600',
    },
  });
}

/* ── App native (Capacitor) — docs/roadmaps/KIWI_APP_PLAN.md §1.4 ───────────
 * Les surfaces embarquées dans l'app tournent sous capacitor://localhost (iOS)
 * ou https://localhost (Android) et appellent cette API en absolu (le shim
 * assets/api-base.js préfixe /api/ et /auth/). Avec CapacitorHttp la requête
 * part du natif — pas d'en-tête Origin, pas de CORS. Mais EventSource, WebSocket
 * et un bundle testé dans un navigateur de bureau passent par le moteur web,
 * qui exige un CORS explicite avec identifiants. On ne reflète QUE ces origines
 * locales, jamais `*`, et seulement sur /api/* et /auth/* : le gate de compte
 * des pages HTML n'est pas touché. Le port optionnel couvre Android (https
 * scheme sur localhost) et un serveur statique local ; un site tiers n'est
 * jamais « localhost ». */
const APP_ORIGIN = /^(?:capacitor|ionic):\/\/localhost$|^https?:\/\/localhost(?::\d{2,5})?$/;
function appOrigin(request) {
  const o = request.headers.get('Origin') || '';
  return APP_ORIGIN.test(o) ? o : '';
}
function appCorsHeaders(origin, request) {
  const h = new Headers();
  h.set('Access-Control-Allow-Origin', origin);
  h.set('Access-Control-Allow-Credentials', 'true');
  h.set('Vary', 'Origin');
  if (request && request.method === 'OPTIONS') {
    h.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    h.set('Access-Control-Allow-Headers', request.headers.get('Access-Control-Request-Headers') || 'Content-Type, Authorization, Accept');
    h.set('Access-Control-Max-Age', '86400');
  } else {
    h.set('Access-Control-Expose-Headers', 'Content-Disposition, Content-Type');
  }
  return h;
}
function isAppApiPath(path) {
  return path.indexOf('/api/') === 0 || path.indexOf('/auth/') === 0;
}

const SUPPORTED_LANGUAGES = new Set(['fr', 'en', 'ar']);

function landingDocumentLanguage(request) {
  if (!request || (request.method !== 'GET' && request.method !== 'HEAD')) return '';
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/index\.html$/, '/');
  const isDocument = request.headers.get('Sec-Fetch-Dest') === 'document'
    || (request.headers.get('Accept') || '').includes('text/html');
  if (!isDocument) return '';
  if (path === '/en' || path === '/en/') return 'en';
  if (path === '/ar' || path === '/ar/') return 'ar';
  if (path === '/' || path === '/fr' || path === '/fr/') return 'fr';
  return '';
}

function requestedLanguage(request) {
  try {
    const url = new URL(request.url);
    const explicit = (url.searchParams.get('lang') || '').toLowerCase();
    if (SUPPORTED_LANGUAGES.has(explicit)) return explicit;
    const saved = (readCookie(request, LANGUAGE_COOKIE) || '').toLowerCase();
    if (SUPPORTED_LANGUAGES.has(saved)) return saved;
    const ref = request.headers.get('Referer');
    if (ref) {
      const first = new URL(ref).pathname.split('/').filter(Boolean)[0];
      if (SUPPORTED_LANGUAGES.has(first)) return first;
    }
    const preferred = (request.headers.get('Accept-Language') || '').toLowerCase();
    if (/^ar(?:-|,|;|$)/.test(preferred)) return 'ar';
    if (/^en(?:-|,|;|$)/.test(preferred)) return 'en';
  } catch (_) {}
  return 'fr';
}

function languageCookie(lang) {
  return `${LANGUAGE_COOKIE}=${lang}; Path=/; Secure; SameSite=Lax; Max-Age=${MAX_AGE}`;
}

// Is this account still allowed in? The session token is stateless (signature +
// expiry only), so on its own it keeps working for up to 30 days even after we
// delete or suspend the client. This turns that trust into a live check:
//   · row missing  → the account was deleted   → revoke (return false)
//   · status suspended → the client is frozen   → revoke (return false)
//   · active       → allow
// A revocation read is an authorization dependency. If it is unavailable, the
// private request is denied; treating the error as active would keep a revoked
// token alive during the exact outage in which the check cannot be trusted.
/** @param {import('../types/tenant').AccountSession | null} [sess] */
async function accountActive(env, aid, sessionVersion = 0, sess = null) {
  if (!env || !env.DB || !aid) return { ok: false, unavailable: true };
  try {
    /* La session elle-même a pu être fermée par /auth/logout (sid révoqué). */
    const [row, revocation] = await Promise.all([
      env.DB.prepare('SELECT status, session_epoch FROM accounts WHERE id = ?').bind(aid).first(),
      sessionRevocation(env, sess),
    ]);
    if (revocation.unavailable) return { ok: false, unavailable: true };
    if (!row || revocation.revoked) return { ok: false };        // deleted, or this session logged out
    const expected = Math.max(0, Math.round(Number(row.session_epoch) || 0));
    const presented = Math.max(0, Math.round(Number(sessionVersion) || 0));
    return { ok: String(row.status || 'active').trim().toLowerCase() !== 'suspended' && expected === presented };
  } catch (_) {
    return { ok: false, unavailable: true };
  }
}

/* The guest app in the 2027 skin. Since 2026-12-01 it is the only design: the
 * store switch (features.skin2027) is gone, so nothing is looked up. The page
 * has to know before its first paint, so the server marks
 * <html data-store-skin="2027"> as it serves OrderPro, and the page's head
 * check does the rest (the kit's sheets, or the basic page for a browser below
 * the guest minimum). A HEAD request gets the page untouched.
 * The conditional headers go: a copy cached before 2027 must not come back as
 * a 304 without the mark. */
async function guestApp(request, env, next) {
  const on = request.method === 'GET';
  if (!on) return next(request);
  const ask = new Headers(request.headers);
  ask.delete('If-None-Match');
  ask.delete('If-Modified-Since');
  const res = await next(new Request(request, { headers: ask }));
  if (!res || !res.ok || !/text\/html/i.test(res.headers.get('Content-Type') || '')) return res;
  const html = (await res.text()).replace(/<html\b/i, '<html data-store-skin="2027"');
  const headers = new Headers(res.headers);
  headers.delete('Content-Length');
  headers.delete('ETag');
  headers.set('Cache-Control', 'no-cache');
  return new Response(html, { status: res.status, headers });
}

async function routeRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);
  const path = url.pathname;
  const movingVisitor = visitorRedirect(request);
  if (movingVisitor) return movingVisitor;
  const canonicalRedirect = canonicalSiteRedirect(request);
  if (canonicalRedirect) return canonicalRedirect;
  const authSecret = env.AUTH_SECRET;
  const sitePassword = env.SITE_PASSWORD;
  const isApi = path.indexOf('/api/') === 0;

  // Le projet Capacitor (app/) vit dans le dépôt, donc dans le déploiement
  // Pages : il n'y a rien à y servir — ni le projet Xcode, ni le bundle.
  if (path === '/app' || path.startsWith('/app/')) {
    return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  // Préflight CORS de l'app native (voir APP_ORIGIN) : répondre avant le gate,
  // un OPTIONS ne porte ni cookie ni données.
  const nativeAppOrigin = appOrigin(request);
  if (nativeAppOrigin && request.method === 'OPTIONS' && isAppApiPath(path)) {
    return new Response(null, { status: 204, headers: appCorsHeaders(nativeAppOrigin, request) });
  }

  // ── Public customer surface (unauthenticated by design) ────────────────────
  // A diner who scans a table QR has NO account and NO gate cookie, so the whole
  // gate below would lock them out. The self-order page and its READ-ONLY menu
  // endpoint are the only surfaces a customer legitimately reaches with no
  // session — allow-list them precisely (exact path, GET/HEAD only) and nothing
  // else. The page carries no merchant secrets (it fetches its menu by slug), and
  // GET /api/menu returns only the published carte + display name (never PINs,
  // sales, or account data — see functions/api/menu.js). POST /api/menu is NOT
  // here: publishing still requires the merchant's authenticated dashboard
  // session, which passes the normal gate below.
  //
  // OrderPro (the NFC white-label app) extends the same allow-list, on the same
  // terms. Its capability is the merchant slug written into the tag's URL — the
  // model /api/pair/redeem already uses for its 6-digit code. Every entry is an
  // EXACT path: '/api/order' is open, '/api/order/queue' — the staff view that
  // lists tickets with items and totals, and accepts them — is NOT, because
  // nothing here does a prefix match on it. /api/media/ is the one prefix, and
  // only because uploaded files have generated keys; it is a read-only object
  // fetch under a merchant-namespaced path (functions/api/media/[[key]].js).
  //
  // Reads are open; the ONLY public write is placing an order, and that handler
  // independently refuses unless the merchant has Order Pro switched on — being
  // allow-listed past the gate is not the same as being enabled.
  // Both spellings of each page are listed on purpose. Cloudflare Pages serves
  // `/foo.html` by 308-redirecting to the extension-less `/foo`, so a customer
  // who opens the .html link we generate arrives a second time on a path that
  // never matched this list — and met the staff login screen. Allow-listing the
  // clean URL adds no surface: it is the same document, GET/HEAD only.
  const method = request.method;
  if (method === 'POST' && path === '/api/origin-move') return next();
  if ((method === 'GET' || method === 'HEAD') && (path === '/origin-move.html' || path === '/origin-move')) return next();
  const isRead = method === 'GET' || method === 'HEAD';

  // Search engines reach these files without a merchant session. The landing
  // was public already, but sitemap.xml still fell through to the account gate
  // and returned 401, so no crawler could discover the public guide URLs named
  // by robots.txt; llms.txt is the same map for AI assistants. Exact GET/HEAD
  // paths only; the files are static and contain no merchant data.
  if ((isRead && (path === '/sitemap.xml' || path === '/robots.txt' || path === '/llms.txt')) || isPublicDirectoryRequest(method, path)) return next();

  /* ── /guide et /guides · la bibliothèque publique, pas l'écran de connexion
   * Ces deux chemins n'ont jamais existé. Sans préfixe de langue ils ne
   * correspondaient à aucune entrée de la liste publique ci-dessous, donc ils
   * tombaient dans le gate de compte et répondaient par l'écran de connexion
   * marchand : un visiteur qui tapait kiwi-os.com/guides, ou un lien partagé
   * sans la langue, atterrissait sur un formulaire de mot de passe au lieu des
   * guides. La bibliothèque vit sous /fr/guides/, /en/guides/ et /ar/guides/.
   *
   * On redirige AVANT le gate, en permanent, pour que robots et visiteurs
   * reçoivent la même réponse en un seul saut et sans JavaScript. La langue est
   * négociée comme ailleurs sur le site (?lang, cookie, référent, puis
   * Accept-Language), d'où le Vary : la cible dépend de l'en-tête, et un cache
   * partagé ne doit pas servir /ar/guides/ à un visiteur francophone.
   * `/guide` reste au singulier pour les liens déjà imprimés. */
  if (isRead && (path === '/guide' || path === '/guides' || path === '/guide/' || path === '/guides/')) {
    const guidesLanguage = requestedLanguage(request);
    return new Response(null, {
      status: 308,
      headers: {
        Location: `/${guidesLanguage}/guides/`,
        'Cache-Control': 'public, max-age=3600',
        Vary: 'Accept-Language',
      },
    });
  }

  // The marketing landing page is public. Keep the merchant application and
  // its APIs behind the account/staff gate below, but let visitors reach the
  // homepage (and the static Next assets it renders) before signing in.
  //
  // Chaque dossier de langue est ouvert EN ENTIER, pas seulement son index.
  // Un export Next ne se réduit pas à `/fr/index.html` : à côté vivent la
  // charge RSC de navigation (`index.txt`, `__next._tree.txt`,
  // `__next.$d$locale.__PAGE__.txt` …) et `opengraph-image`. N'autoriser que
  // le chemin exact `/fr/` les laissait tous en 401, et rien ne le signalait :
  // Next voit échouer sa navigation douce, retombe sur un rechargement complet
  // de la page — qui, lui, répond 200 — et le site paraît fonctionner. Le prix
  // était invisible : un aller-retour 401 gaspillé à chaque préchargement, un
  // rechargement complet à chaque changement de langue, et surtout aucun
  // aperçu de lien, puisque le scraper WhatsApp recevait l'écran de connexion
  // à la place de l'image OG.
  //
  // Ça n'ouvre rien : ces six dossiers sont la sortie statique du site
  // vitrine, ils ne contiennent ni données marchandes ni API.
  const isLandingPath = path === '/'
    || path === '/fr' || path.startsWith('/fr/')
    || path === '/en' || path.startsWith('/en/')
    || path === '/ar' || path.startsWith('/ar/')
    || path === '/de' || path.startsWith('/de/')
    || path === '/it' || path.startsWith('/it/')
    || path === '/nl' || path.startsWith('/nl/')
    || path === '/es' || path.startsWith('/es/')
    || path.startsWith('/_next/') || path.startsWith('/images/')
    || path.startsWith('/model/') || path.startsWith('/draco/')
    // La favicone du site vitrine vit a la racine, pas sous /assets : Next la
    // demande en `/icon.svg`, et les navigateurs vont chercher `/favicon.ico`
    // tout seuls meme quand personne ne l'a declaree. Ni l'une ni l'autre ne
    // correspondait a un prefixe autorise, donc les deux repartaient en 401 --
    // et un 401 sur une favicone ne se signale nulle part : la page repond 200,
    // la console reste muette, l'onglet affiche simplement le globe gris par
    // defaut. C'est ce qu'on voyait sur kiwi-os.com. Un fichier d'icone ne
    // contient rien de prive.
    || path === '/icon.svg' || path === '/favicon.ico' || path === '/apple-icon.png';
  if (isRead && isLandingPath) return next();

  /* Les fichiers statiques que ces pages CHARGENT. Allow-lister la page sans ses
   * scripts, c'est servir un document qui demande ensuite `assets/material-icons.js`
   * et reçoit l'écran de connexion à la place : le navigateur tente de lire du
   * HTML comme du JavaScript, `window.KiwiIcon` reste undefined, et le client qui
   * scanne le QR voit vingt-deux carrés vides à la place des icônes. C'est ce
   * qui se passait en production — la page répondait 200, donc rien ne le
   * signalait.
   *
   * Ça n'ouvre aucune donnée. /assets ne contient que du JS, du CSS et des
   * polices, servis tels quels à tous les navigateurs, et les deux dépôts Kiwi
   * sont PUBLICS sur GitHub : ces fichiers sont déjà lisibles par n'importe qui,
   * et GitHub Pages les sert en clair. Les fermer ici ne protégeait rien — ça ne
   * cassait que la seule page qu'un client voit. Ce qui est privé vit derrière
   * /api, qui reste entièrement gardé.
   *
   * GET/HEAD uniquement, et en préfixe car les pages publiques évoluent : un
   * quinzième script ajouté à kiwi-order.html ne doit pas re-casser la commande
   * client en silence (tools/public-assets-test.js tient cette promesse). */
  if (isRead && path.startsWith('/assets/')) return next();
  // The owner and partner deliberately use this board by link, without the
  // account or staff gate. Keep the exception exact, method-scoped, and limited
  // to the board, its API, and its no-store image reader.
  if (isRead && (path === '/tickets.html' || path === '/tickets')) return next();
  if (isRead && path.startsWith('/api/ticket-images/')) return next();
  if (path === '/api/tickets' && (method === 'GET' || method === 'POST')) return next();
  if (/^\/api\/tickets\/\d+$/.test(path) && method === 'PATCH') return next();
  if (path === '/api/tickets/cleanup' && method === 'POST') return next();
  // Private agent bearer endpoints authenticate and authorize their own
  // merchant-bound keys. Never grant these keys access to other /api routes.
  if ((path === '/api/agent/query' || path === '/api/agent/action') && method === 'POST') return next();
  /* The REMOTE Kiwi connector (functions/api/agent/mcp.js) and its OAuth
   * flow (functions/api/agent/_oauth.js). claude.ai reaches these with no
   * Kiwi cookie, by design:
   *   - /api/agent/mcp authenticates the same `kwa.` bearer itself and only
   *     forwards to query.js / action.js;
   *   - register hands out a client id that grants nothing on its own;
   *   - token only swaps a one-time, PKCE-bound code the OWNER approved;
   *   - agent-connect.html is a static consent page with no data in it — it
   *     asks /api/agent/oauth/authorize, which requires the owner's session.
   * The two discovery documents are answered right here: they are the same
   * for everyone and a Pages Function under a dot-directory is not something
   * to rely on. Exact paths and methods only. */
  if (path === '/api/agent/mcp' && (method === 'POST' || method === 'GET' || method === 'OPTIONS' || method === 'DELETE')) return next();
  if ((path === '/api/agent/oauth/register' || path === '/api/agent/oauth/token') && (method === 'POST' || method === 'OPTIONS')) return next();
  if (isRead && (path === '/agent-connect.html' || path === '/agent-connect')) return next();
  if (isRead && (path === '/.well-known/oauth-protected-resource' || path === '/.well-known/oauth-protected-resource/api/agent/mcp'))
    return metadataResponse(protectedResourceMetadata(request));
  if (isRead && path === '/.well-known/oauth-authorization-server')
    return metadataResponse(authorizationServerMetadata(request));

  /* Même raisonnement, pour les quatre fichiers que le navigateur va chercher
   * TOUT SEUL et qui, eux, ne peuvent pas vivre sous /assets.
   *
   * Le service worker d'abord : sa portée est celle de son URL, donc contrôler
   * tout le site impose de le servir depuis la racine. Ici il recevait 401 avec
   * l'écran de connexion en text/html — `register()` échoue en silence, aucune
   * console ne s'ouvre, et le SW déjà installé sur le poste du marchand ne se
   * met JAMAIS à jour : il continue de servir l'ancienne génération de cache
   * indéfiniment. Toute la mécanique de `?v=` en amont ne sert à rien si le
   * fichier qui la lit n'est pas joignable.
   *
   * Puis les trois manifestes restants. `serveur.webmanifest` était déjà
   * allow-listé plus bas — les autres ont simplement été oubliés, et un
   * manifeste en 401 retire l'installation PWA de la caisse et du dashboard.
   * Leurs icônes pointent toutes vers /assets, déjà ouvert.
   *
   * Aucune donnée : ce sont quatre fichiers statiques identiques pour tous les
   * marchands, déjà publics sur les dépôts GitHub. */
  if (isRead && (path === '/kiwi-sw.js'
    || path === '/dashboard.webmanifest' || path === '/manifest.webmanifest'
    || path === '/cuisine.webmanifest')) return next();
  /* L'APK Android est distribué par un lien Kiwi direct. Il ne contient aucune
   * donnée marchande ni aucun secret ; exiger une session ici renverrait la
   * page de connexion (401) au gestionnaire de téléchargements Android. Chemin
   * exact + lecture seule : aucun dossier ni autre artefact n'est ouvert. */
  if (isRead && path === '/downloads/kiwi-print-bridge.apk') return next();
  /* Same for the Node print bridge's own file: it fetches it to update itself
   * (bridge/server.js › maybeSelfUpdate) and checks its sha256 before use. */
  if (isRead && path === '/downloads/kiwi-printer-bridge.js') return next();
  /* One guest-ordering app (spec §21.1, stage 3c). A table QR printed before
   * it reads /kiwi-order.html?merchant=<slug>&table=N; it now opens OrderPro
   * through /order, the NFC short link, with the same store and table. Without
   * ?merchant it was the pitch demo, now OrderPro's (?s=demo). 302, not 301:
   * no browser keeps it, so the move can be undone. */
  if (isRead && (path === '/kiwi-order.html' || path === '/kiwi-order')) {
    const store = (url.searchParams.get('merchant') || '').trim().slice(0, 64) || 'demo';
    const table = (url.searchParams.get('table') || '').replace(/\D/g, '').slice(0, 4);
    const to = new URL('/order', url);
    to.searchParams.set('s', store);
    if (table) to.searchParams.set('t', table);
    return new Response(null, { status: 302, headers: { Location: to.pathname + to.search, 'Cache-Control': 'no-store' } });
  }
  if (isRead && (path === '/kiwi-order.html' || path === '/kiwi-order' || path === '/api/menu'
    || path === '/booking.html' || path === '/booking' || path === '/api/booking')) return next();
  // A guest may create one booking against the merchant's published services.
  // The handler performs its own availability, rate, tenancy and conflict checks;
  // no private list or customer record is exposed through this exception.
  if (method === 'POST' && path === '/api/booking') return next();
  /* « Demander une démo » sur le site public : un visiteur sans compte envoie
   * sa demande. Écriture seule, chemin exact ; la route se défend elle-même
   * (même origine, champ piège, limiteur par IP, champs bornés) et ne renvoie
   * qu'une référence. La lecture des demandes reste sous /api/admin. */
  if (method === 'POST' && path === '/api/demo-request') return next();
  // Employee/service app. The page itself contains no merchant data; its single
  // API independently validates a store PIN and then an httpOnly employee
  // session. Exact paths only — no other private API is opened by this exception.
  if (isRead && (path === '/kiwi-serveur.html' || path === '/kiwi-serveur'
    || path === '/serveur.webmanifest' || path === '/api/employee')) return next();
  if (method === 'POST' && path === '/api/employee') return next();
  /* Only a clocked-in floor-service employee may cross from the private
   * employee app into the shared operational channels. Kitchen/dishwasher and
   * off-shift accounts remain limited to schedule, hours and pointage. */
  if ((path === '/api/order/queue' || path === '/api/service/events' || path === '/api/employee-clients' || path === '/api/live/ticket')
      && authSecret && await activeServiceEmployee(request, env)) return next();
  /* A paired terminal may restore its revocable till proof even when it has no
   * account/staff session. The exact route authenticates the HttpOnly,
   * merchant-and-device-bound `kiwi_terminal` cookie itself and exposes no
   * data. This is what stops a kiosk with one lost cookie from minting a new
   * pairing every minute forever. */
  if (method === 'POST' && path === '/api/pair/recover') return next();
  /* Appairer une tablette ne demande plus d'ouvrir la session du patron dessus.
   * Le code à six chiffres EST l'autorisation : émis par le tableau de bord du
   * propriétaire, valable quinze minutes, utilisable une seule fois, et la route
   * plafonne elle-même les essais par adresse. La page qui le fait taper est la
   * coquille de la caisse en mode appairage : statique, publique sur les miroirs
   * GitHub, et sur l'app hébergée elle n'affiche que le pavé d'appairage tant
   * que l'appareil n'est la caisse de personne. Aucune donnée n'y est servie ;
   * tout passe par les API ci-dessus, qui exigent la preuve de caisse. */
  if (method === 'POST' && path === '/api/pair/redeem') return next();
  if (isRead && TILL_PAGES.has(path) && url.searchParams.get('pair') === '1') return next();
  /* Espace comptable : l'expert-comptable d'un commerçant n'a AUCUN compte Kiwi.
   * Trois entrées, exactes, et rien d'autre sous /api/comptable/ :
   *   - la page (comptable.html / comptable), statique, sans donnée ;
   *   - POST /api/comptable/session, qui échange le jeton du lien (43 car.,
   *     SHA-256 en base, limiteur d'essais) contre le cookie `kiwi_acct` ;
   *   - GET /api/comptable/books, qui exige ce cookie, lié à UN accès non
   *     révoqué, et ne lit que le magasin de cet accès.
   * La création, la liste et la révocation des accès (/api/comptable/access)
   * restent derrière la porte normale : session propriétaire ou opérateur. Le
   * cookie `kiwi_acct` n'ouvre rien d'autre : ni ici, ni dans entitledMerchant. */
  if (isRead && (path === '/comptable.html' || path === '/comptable')) return next();
  if (method === 'POST' && path === '/api/comptable/session') return next();
  if (isRead && path === '/api/comptable/books') return next();
  /* Les écritures financières de caisse (/api/sale, /api/sale/refund, /api/sale/cancel).
   * Les caisses appairées détiennent un cookie `kiwi_till` (Max-Age 365j) mais
   * n'ont pas forcément de session commerçant `kiwi_sess` active. Les trois
   * handlers authentifient eux-mêmes strictement l'appelant via
   * `entitledMerchant(..., { allowTill: true })` ou `verifyStaffPin(..., { requireTill: true })`
   * et rejettent tout accès illégitime en 403. POST seulement — les lectures
   * d'audit (GET /api/sale/cancel) restent gardées derrière la session propriétaire. */
  if (method === 'POST' && (path === '/api/sale' || path === '/api/sale/refund' || path === '/api/sale/cancel'
    || path === '/api/pressing/cancel' || path === '/api/quarantine')) return next();
  // The till reports its device time zone; the handler accepts only a till
  // proven for that merchant (isTillFor) and writes nothing else.
  if (method === 'POST' && path === '/api/timezone') return next();
  /* Crash reports. A paired till (kiwi_till only) and an employee session carry
   * no account session, so the gate swallowed their reports and the owner lost
   * every crash of the device that actually serves the customers. Exact path,
   * POST only: functions/api/error.js decides the filing bucket itself (a store
   * the caller does not hold goes to the anonymous bucket), rate-limits per
   * store+IP, sanitises every field and caps the body. */
  if (method === 'POST' && path === '/api/error') return next();
  // La page de réinitialisation de mot de passe. Quelqu'un qui a perdu son mot
  // de passe n'a par définition AUCUNE session : la porte du site la lui
  // refuserait, et le lien qu'on vient de lui envoyer tomberait sur l'écran de
  // connexion — c'est-à-dire exactement l'écran qu'il ne peut pas passer.
  // Les deux orthographes, comme les pages ci-dessous : Pages sert /foo.html en
  // redirigeant vers /foo, et l'URL propre n'aurait jamais croisé cette liste.
  // N'ouvre aucune donnée : la page est un formulaire, tout se joue dans
  // /auth/reset (déjà accessible, comme tout /auth/*) qui exige un jeton signé
  // et ne renvoie jamais d'adresse e-mail.
  if (isRead && (path === '/reset.html' || path === '/reset')) return next();
  /* Les pages légales et la page d'assistance. Elles sont écrites pour être lues
   * par quelqu'un qui n'a PAS de compte : un prospect qui veut savoir ce qu'on
   * fait de ses données, et surtout les équipes de revue d'Apple et de Google,
   * qui ouvrent l'URL de politique de confidentialité et l'URL d'assistance
   * déclarées sur la fiche de l'app Kiwi Pro sans aucune session. Un 401 sur
   * l'une ou l'autre, c'est un refus de publication. Les deux orthographes,
   * comme au-dessus. Aucune donnée : ce sont des pages statiques identiques
   * pour tous, déjà publiques sur les dépôts GitHub. */
  if (isRead && (path === '/privacy.html' || path === '/privacy'
    || path === '/terms.html' || path === '/terms'
    || path === '/mentions-legales.html' || path === '/mentions-legales'
    || path === '/cookies.html' || path === '/cookies'
    || path === '/support.html' || path === '/support' || isPublicUtilityPath(path))) return next();
  if (isRead && (
    /* La page de base (design 2027 §4.1) : la carte en liste, pour un
     * navigateur sous le minimum client. functions/order/basic.js. */
    path === '/order/basic'
    || path === '/api/order' || path === '/api/order/session'
    /* La page d'accueil du client (Wi-Fi, avis, jeux, ftour) et ses quiz,
     * et l'écran de la salle qui affiche le classement. Rien de nominatif :
     * voir functions/api/order/guest.js et game.js. */
    || path === '/api/order/guest' || path === '/api/order/game'
    || path === '/order-tv.html' || path === '/order-tv'
    || path.startsWith('/api/media/'))) return next();
  /* Shopify revient ici après son écran d'autorisation. Le navigateur a bien
   * une session Kiwi, mais le callback ne doit pas dépendre du cookie : son
   * propre état aléatoire, stocké sous forme de hash pendant dix minutes, lie
   * la boutique au commerçant. Chemin exact + GET/HEAD seulement. */
  if (method === 'GET' && path === '/api/hotel/ical') return next();
  if (isRead && path === '/api/shopify/callback') return next();
  /* The minute Shopify retry worker has no merchant browser session. It owns a
   * single random bearer secret and can reach only this exact POST route; the
   * handler verifies that secret again before touching the durable outbox. */
  if (method === 'POST' && path === '/api/shopify/cron') return next();
  if (method === 'POST' && path === '/api/print/heartbeat') return next();   // workers/print-heartbeat · le handler exige PRINT_WATCH_SECRET
  /* Le Worker planifié « Le point du matin » (workers/morning-push/) n'a ni
   * session ni cookie. Chemin exact, POST seulement : le handler exige son
   * propre secret partagé (MORNING_PUSH_SECRET, comparé en temps constant) et
   * répond 503 tant qu'il n'est pas configuré. */
  if (method === 'POST' && path === '/api/push/morning') return next();
  /* Les deux seules écritures publiques : déposer une commande, et s'asseoir.
   * Chemins EXACTS — surtout pas le préfixe /api/order/, qui ouvrirait
   * /api/order/queue, c'est-à-dire la file du personnel avec ses articles, ses
   * totaux et le pouvoir d'accepter.
   *
   * Ouvrir une session ne prouve rien non plus : le handler refuse si Order Pro
   * est coupé, ET si le comptoir n'a pas donné signe de vie depuis cinq minutes.
   * C'est ce deuxième verrou qui empêche de commander de chez soi la nuit — il
   * se ferme tout seul quand la caisse s'éteint. */
  if (method === 'POST' && (path === '/api/order' || path === '/api/order/session')) return next();
  /* Rendre une partie de quiz : le handler exige une session de table
   * OUVERTE (celle du tag), note lui-même les réponses, et refuse quand les
   * jeux sont coupés. Chemin exact. */
  if (method === 'POST' && path === '/api/order/game') return next();
  if (partnerWebhookOpen(method, path)) return next(); // canaux extérieurs : functions/_partner-webhooks.js
  if (walletOpen(method, path)) return next(); // carte Wallet des clients : functions/_wallet-public.js
  if ((method === 'POST' && path === '/api/shop/orders') || (method === 'GET' && (path === '/api/shop/catalog' || path === '/api/shop/status'))) return next(); // boutique en ligne : clé storefront vérifiée par chaque handler (GET /api/shop/orders et /api/shop/decide restent derrière la porte)
  /* Le relais d'impression (functions/api/print/*). Le Kiwi Printer Bridge du
   * comptoir n'est pas un navigateur : pas de cookie de porte, jamais. Il
   * échange son code d'appairage (POST /api/print/bridges — le handler exige un
   * code vivant, ou une session pour les autres actions, et ne rend rien
   * sinon), puis présente un jeton porteur `kpb_…` que le handler vérifie
   * lui-même contre print_bridges. Chemins EXACTS, et la porte ne s'ouvre au
   * GET/POST des jobs QUE si ce jeton est présenté : sans lui, la caisse passe
   * par la porte normale comme pour n'importe quelle API. */
  if (method === 'POST' && path === '/api/print/bridges') return next();
  if ((path === '/api/print/jobs' || path === '/api/print/bridges')
      && /^Bearer\s+kpb_[0-9a-f]{64}$/i.test(request.headers.get('Authorization') || '')) return next();
  /* La socket temps réel de l'app iPad (5 déc. 2026). Son WebSocket part de la
   * vue web sans cookie : la caisse demande d'abord, par fetch (qui porte les
   * cookies), un ticket d'une minute à GET /api/live/ticket, derrière la porte
   * normale. Ici on ne regarde que la FORME du ticket, chemin exact, GET
   * seulement ; functions/api/live/socket.js le vérifie (signature, commerce,
   * rôle, échéance) avant d'ouvrir quoi que ce soit, et une salle ne transporte
   * aucune donnée. tools/live-socket-ticket-test.mjs. */
  if (method === 'GET' && path === '/api/live/socket'
      && /^v1\.\d{13}\.[0-9a-f]{64}$/.test(url.searchParams.get('ticket') || '')) return next();

  // /order is the short link written onto NFC tags — every byte counts on an
  // NTAG213, and it is what a guest glimpses as their phone buzzes. Rewrite
  // (not redirect) so the query survives untouched and there is no extra round
  // trip. Target the clean URL, not OrderPro.html, or Pages answers the rewrite
  // with the 308 we just went out of our way to avoid.
  // Before the auth checks so it behaves the same on an open dev deploy.
  if (isRead && path === '/order') {
    const rewritten = new URL(request.url);
    rewritten.pathname = '/OrderPro';
    return guestApp(new Request(rewritten, request), env, next);
  }
  // The guest app itself is public, for a signed-in owner too: same mark.
  if (isRead && (path === '/OrderPro.html' || path === '/OrderPro')) return guestApp(request, env, next);

  // Nothing configured → open site (local dev / preview without secrets).
  if (!authSecret && !sitePassword) return next();

  // 1. Valid account session? Assets pass on the signed token alone. Page loads
  // and API calls also confirm the account exists and isn't suspended, so a
  // deleted or frozen client is cut off on the next request; an owner-only API
  // also checks who unlocked this device (functions/auth/_session-tier.js). A
  // revoked account falls through so a stray staff/operator cookie can still be
  // honoured, then lands on the lockout screen with the dead cookie cleared.
  let sessionRevoked = false;
  let sessionVerificationUnavailable = false;
  let sessionLocked = false;   // le tableau de bord attend son code (auth/_dashboard-lock.js)
  if (authSecret) {
    const token = readCookie(request, SESS_COOKIE);
    const sess = token ? await readSession(token, authSecret) : null;
    if (sess) {
      const dest = request.headers.get('Sec-Fetch-Dest');
      const wantsDoc = dest === 'document' ||
        (!dest && (request.headers.get('Accept') || '').indexOf('text/html') !== -1);
      if (!(wantsDoc || isApi)) {
        /* Un chargement relayé par le service worker (fetch(event.request)) part
         * en Sec-Fetch-Dest: empty, Sec-Fetch-Mode: navigate, et suit le chemin
         * d'un asset : sans ce test, recharger le tableau de bord ne verrouillait
         * rien (pile locale, 5 déc.). Le chemin reste celui d'avant, le verrou
         * s'y ajoute, au mieux. */
        if (DASHBOARD_PAGES.has(path) && request.headers.get('Sec-Fetch-Mode') === 'navigate') await lockSession(env, sess);
        return (await tierBlock(request, env, path)) || next(); // asset: the token
      }
      /* Verrouillée, la session n'a que la porte et ce que le comptoir lit ; le
       * reste continue plus bas comme sans session (opérateur), puis 423. */
      const [accountState, lockState] = await Promise.all([accountActive(env, sess.aid, sess.sv, sess),
        isApi && !lockedMayPass(path, TILL_PATHS) ? sessionLockState(env, sess) : { locked: false, unavailable: false }]);
      if (accountState.ok && lockState.unavailable) {
        return new Response(JSON.stringify({ error: 'auth-verification-unavailable' }), { status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
      }
      if (accountState.ok && lockState.locked) sessionLocked = true;
      else if (accountState.ok) {
        /* L'écran de code rejoue à chaque chargement du tableau de bord : le
         * serveur reverrouille avec lui, avant de servir la page. */
        if (wantsDoc && DASHBOARD_PAGES.has(path)) await lockSession(env, sess);
        const blocked = await tierBlock(request, env, path); if (blocked) return blocked; // before any next()
        /* Fenêtre glissante — voir sessionNeedsRefresh(). Uniquement sur un
         * CHARGEMENT DE PAGE arrivé à mi-vie : jamais sur un asset (le cookie
         * repartirait sur chaque fichier), jamais sur une réponse 101, parce
         * que reconstruire une réponse tue la bascule WebSocket. */
        if (wantsDoc && sessionNeedsRefresh(sess)) {
          const res = await next();
          if (res.status === 101) return res;
          const out = new Response(res.body, res);
          out.headers.append('Set-Cookie', sessionCookie(await makeSession(sess.aid, authSecret, sess.sv, sess.sid)));
          return out;
        }
        return next();
      } else {
        sessionVerificationUnavailable = !!accountState.unavailable;
        sessionRevoked = !sessionVerificationUnavailable; // only a confirmed revoke purges identity
      }
    }
  }

  // 2. (retiré le 1er déc. 2026) Le cookie d'équipe kiwi_gate n'ouvre plus rien : plus
  // aucun écran ne le délivre depuis août, et sa valeur se recalculait depuis le code
  // partagé seul. L'accès employé personnel (/__unlock) l'a remplacé.

  // 3. Valid NAMED operator session? The common kiwi_op HMAC alone is not
  // enough: kiwi_op_id must be signed and still exist in the operators table.
  // Removing an operator therefore cuts off their open browsers immediately.
  /* Une session verrouillée ne suit pas l'opérateur (cookie retiré), sauf le
   * tableau de bord du compte lui-même (X-Kiwi-Surface), qui attend son code. */
  if (sessionLocked && request.headers.get('X-Kiwi-Surface') === 'dashboard') return lockedResponse();
  if (authSecret && await namedOperatorId(request, env)) return sessionLocked ? next(withoutSession(request)) : next();

  // 4. Paired till? See TILL_PATHS above: the caisse page and its own APIs only.
  let tillUnavailable = false;
  let liveTill = false;
  const shared = TILL_SHARED_PATHS.has(path);
  const tillPath = TILL_PAGES.has(path) || TILL_PATHS.has(path) || shared;
  if (authSecret && readCookie(request, TILL_COOKIE) && (tillPath || sessionRevoked)) {
    const store = tillStoreOf(request, url);
    if (store) {
      const till = await tillVerification(request, env, store);
      if (till.ok && tillPath) {
        if (!sessionRevoked) return sessionLocked && shared ? next(withoutSession(request)) : next();
        /* Le cookie du patron est mort : on l'efface au passage, sinon chaque
         * requête de la caisse le refait vérifier en base. Jamais sur une
         * réponse 101 : la reconstruire tue la bascule WebSocket. */
        const res = await next();
        if (!res || res.status === 101 || res.webSocket) return res;
        const out = new Response(res.body, res);
        out.headers.append('Set-Cookie', clearSessionCookie());
        return out;
      }
      liveTill = !!till.ok;
      tillUnavailable = !!till.unavailable;
    }
  }

  // 4b. Écran cuisine appairé (auth/_kitchen-proof.js) : sa page et ses deux API, rien d'autre.
  if (authSecret && await kitchenMayPass(request, env, path, tillStoreOf(request, url))) return sessionLocked ? next(withoutSession(request)) : next();
  if (sessionLocked) return lockedResponse();

  // Not authorized. The /auth/* endpoints must still run so the screen works.
  if (path.startsWith('/auth/')) return next();

  // Employee login. The old shared SITE_PASSWORD form opened the whole product;
  // this route now accepts only the email + personal PIN from the private team
  // roster and creates a store-scoped employee session.
  if (request.method === 'POST' && path === UNLOCK_PATH) {
    if (!authSecret || !env.DB) return htmlResponse(authPage({ staffError: true, allowStaff: false, lang: requestedLanguage(request) }));
    const form = await request.formData();
    const email = (form.get('email') || '').toString();
    const pin = (form.get('pin') || '').toString().replace(/\D/g, '').slice(0, 4);
    /* Le plafond ne tenait qu'à l'adresse IP : changer d'adresse remettait le
     * compteur à zéro sur un même compte, et un code à quatre chiffres se
     * devine. La CIBLE (l'e-mail, empreinte tronquée) garde son propre compteur,
     * le même scope et la même clé que POST /api/employee : l'attaquant ne gagne
     * rien à passer d'une porte à l'autre. */
    const target = await targetKey(authSecret, 'employee', employeeEmailKey(email));
    /* Essais RÉSERVÉS avant la comparaison : lire puis compter laissait passer une rafale (audit du 26 nov.). */
    const sourceHold = await limitReserve(request, env, 'employee');
    if (!sourceHold.ok) return sourceHold.response;
    const targetHold = target ? await limitReserve(request, env, 'employee', target) : { ok: true, key: '' };
    if (!targetHold.ok) { await limitRelease(env, sourceHold); return targetHold.response; }
    const employee = await findEmployeeCredential(env, email, pin);
    if (employee && !employee.ambiguous && String(employee.status || 'active') !== 'suspended') {
      // Seul le compteur de la cible s'efface ; la source rend sa réservation et garde sa mémoire.
      if (target) await limitClear(request, env, 'employee', target);
      await limitRelease(env, sourceHold);
      const token = await employeeToken(authSecret, { merchant: employee.merchant, staffId: employee.id, authVersion: employee.authVersion });
      return new Response(null, {
        status: 303,
        headers: {
          Location: '/kiwi-serveur',
          'Set-Cookie': employeeCookie(token),
        },
      });
    }
    return htmlResponse(authPage({ staffError: true, allowStaff: true, lang: requestedLanguage(request) }));
  }

  // Operator unlock attempt — a code from the `operators` table, revealed by the
  // hidden long-press gesture on the logo. Lands on the operator console.
  if (authSecret && request.method === 'POST' && path === OPERATOR_PATH) {
    // Même plafond que /auth/operator, et le même compteur ('op') : sans quoi
    // il suffisait de revenir sur l'écran verrouillé pour repartir à zéro.
    const opHold = await limitReserve(request, env, 'op');   // réservé avant la comparaison (audit du 26 nov.)
    if (!opHold.ok) return opHold.response;
    const form = await request.formData();
    const tried = (form.get('code') || '').toString();
    let ok = false;
    // On retient QUEL code a répondu, pas seulement qu'un code a répondu : c'est
    // le nom qui s'inscrira en face d'une coupure de module dans config_audit.
    let opId = '';
    if (env.DB && tried) {
      try {
        const rows = await env.DB.prepare('SELECT id, salt, hash FROM operators').all();
        for (const r of (rows.results || [])) {
          if (await verifyPassword(tried, r.salt, r.hash)) { ok = true; opId = r.id || ''; break; }
        }
      } catch (_) { /* table missing / db error → treated as no match */ }
    }
    if (ok) {
      await limitClear(request, env, 'op');
      const op = await operatorToken(authSecret);
      const headers = new Headers({ Location: '/kiwi-admin.html' });
      headers.append('Set-Cookie', `${OP_COOKIE}=${op}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${MAX_AGE}`);
      if (opId) {
        const idTok = await operatorIdToken(authSecret, opId);
        headers.append('Set-Cookie', `${OPID_COOKIE}=${idTok}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${MAX_AGE}`);
      }
      return new Response(null, { status: 303, headers });
    }
    return htmlResponse(authPage({ allowStaff: !!(authSecret && env.DB), operatorError: true, lang: requestedLanguage(request) }));
  }

  // Locked → show the account screen. If we got here because a signed session
  // pointed at a deleted/suspended account, clear that dead cookie so the browser
  // stops replaying it, and answer API callers with JSON instead of a login page.
  const lockHeaders = { 'Cache-Control': 'no-store' };
  if (sessionRevoked) lockHeaders['Set-Cookie'] = clearSessionCookie();
  /* Une caisse appairée dont la session propriétaire a été coupée reste une
   * caisse. Le signal « account-revoked » ferait effacer son appairage par
   * assets/auth-guard.js et l'enverrait sur la page d'accueil : on garde
   * l'effacement du cookie mort, sans le signal. */
  if (sessionRevoked && isApi && !liveTill) {
    return new Response(JSON.stringify({ error: 'account-revoked' }), {
      status: 401,
      headers: { ...lockHeaders, 'Content-Type': 'application/json' },
    });
  }
  if ((sessionVerificationUnavailable || tillUnavailable) && isApi) {
    return new Response(JSON.stringify({ error: 'auth-verification-unavailable' }), {
      status: 503,
      headers: { ...lockHeaders, 'Content-Type': 'application/json' },
    });
  }
  /* La base n'a pas pu répondre : on ne sait pas si ce visiteur est entré.
   * L'écran de connexion qu'on servait ici ressemblait à une déconnexion, et au
   * comptoir on allait chercher le patron. Cet écran-ci dit la vérité et
   * réessaie tout seul. */
  if (sessionVerificationUnavailable || tillUnavailable) {
    return new Response(retryPage(requestedLanguage(request)), {
      status: 503,
      headers: { ...lockHeaders, 'Content-Type': 'text/html; charset=utf-8', 'Retry-After': '5' },
    });
  }
  return (isRead && !isApi && await notFoundFor(request, env, path)) || new Response(authPage({ allowStaff: !!(authSecret && env.DB), revoked: sessionRevoked && !liveTill, lang: requestedLanguage(request) }), {
    status: 401,
    headers: { ...lockHeaders, 'Content-Type': 'text/html; charset=utf-8' },
  });
}

/* Apply baseline response hardening to every route, including Pages Functions
 * reached through next(). SAMEORIGIN preserves the intentional same-site
 * iframes in the business plan while blocking third-party clickjacking. A full
 * CSP needs the inline-heavy app to be migrated first; pretending otherwise
 * would either break the product or require unsafe-inline everywhere. */
function secureResponse(response) {
  if (!response) return response;
  /* Une réponse 101 porte la socket sur `response.webSocket` : la reconstruire
   * perd cette propriété (et 101 n'est pas un statut constructible), donc le
   * navigateur ne voit jamais la poignée de main et ferme en 1006. Le Live Link
   * passe par là — on la laisse intacte. */
  if (response.status === 101 || response.webSocket) return response;
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'SAMEORIGIN');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/* The staff apps in the 2027 skin. The classic caisse, kitchen screen and team
 * app are gone (owner, 2026-12-01: « classic till gets removed once and for
 * all »): every staff page is marked <html data-store-skin="2027">, and no
 * store setting, cookie or database answer can bring the old one back. The
 * kit's own readiness checks stay in the pages as their fail-soft path when a
 * script cannot load, not as a choice.
 *
 * The dashboard is deliberately NOT in this map (owner, 2026-10-27): it keeps
 * the screens it shipped with, and its kit stays reachable for testing by
 * ?skin=2027 or kiwiSkin2027:dashboard only. */
const STAFF_SKIN_PAGES = new Map([
  ['/kiwi-caisse', 'device'], ['/kiwi-caisse.html', 'device'],
  ['/kiwi-cuisine', 'device'], ['/kiwi-cuisine.html', 'device'],
  ['/kiwi-serveur', 'employee'], ['/kiwi-serveur.html', 'employee'],
]);
export async function staffSkinOn(_request, _env, kind) {
  return !!kind;
}
async function withStaffSkin(context, response) {
  const { request, env } = context;
  if (!response || request.method !== 'GET' || response.webSocket) return response;
  if (response.status !== 200 && response.status !== 304) return response;
  const kind = STAFF_SKIN_PAGES.get(new URL(request.url).pathname);
  if (!kind || !(await staffSkinOn(request, env, kind))) return response;
  let source = response;
  /* A copy cached before the switch must not come back as a 304 without the
     mark: fetch the file again, unconditionally. */
  if (response.status === 304) {
    if (!env.ASSETS || typeof env.ASSETS.fetch !== 'function') return response;
    const ask = new Headers(request.headers);
    ask.delete('If-None-Match');
    ask.delete('If-Modified-Since');
    try { source = await env.ASSETS.fetch(new Request(request.url, { headers: ask })); } catch (_) { return response; }
    if (!source || !source.ok) return response;
  }
  const type = source.headers.get('Content-Type') || '';
  if (!/text\/html/i.test(type)) return response;
  const html = (await source.text()).replace(/<html\b/i, '<html data-store-skin="2027"');
  const headers = new Headers(response.headers);
  headers.set('Content-Type', type);
  headers.delete('Content-Length');
  headers.delete('ETag');
  headers.delete('Last-Modified');
  headers.set('Cache-Control', 'no-cache');
  return new Response(html, { status: 200, headers });
}

export async function onRequest(context) {
  withFastNext(context); // exact static routes skip the Pages router (docs/ops/CPU.md)
  const record = recordOldOrigin(context.request, context.env);
  if (context.waitUntil) context.waitUntil(record);
  else await record;
  const response = await withStaffSkin(context, secureResponse(await routeRequest(context)));
  const lang = landingDocumentLanguage(context.request);
  const nativeAppOrigin = appOrigin(context.request);
  const corsPath = nativeAppOrigin && isAppApiPath(new URL(context.request.url).pathname);
  if ((!lang && !corsPath) || !response || response.status === 101 || response.webSocket) return response;
  const headers = new Headers(response.headers);
  if (lang) headers.append('Set-Cookie', languageCookie(lang));
  if (corsPath) appCorsHeaders(nativeAppOrigin).forEach((v, k) => (k === 'vary' ? headers.append(k, v) : headers.set(k, v)));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function retryPage(lang) {
  const copy = {
    fr: { t: 'Connexion au serveur…', p: 'Kiwi n’a pas pu vérifier cet appareil. Nouvel essai dans quelques secondes, rien à faire.', b: 'Réessayer maintenant' },
    en: { t: 'Reaching the server…', p: 'Kiwi could not check this device. It tries again in a few seconds, nothing to do.', b: 'Try again now' },
    ar: { t: 'جارٍ الاتصال بالخادم…', p: 'تعذّر على Kiwi التحقق من هذا الجهاز. ستتم إعادة المحاولة بعد ثوانٍ، لا داعي لأي إجراء.', b: 'إعادة المحاولة الآن' },
  };
  const c = copy[lang] || copy.fr;
  const l = copy[lang] ? lang : 'fr';
  return `<!doctype html><html lang="${l}" dir="${l === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8">`
    + '<meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="5">'
    + `<title>${c.t}</title><style>:root{color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-items:center;`
    + 'background:#F7F5F0;color:#0A0F0D;font:400 16px/1.6 "Inter Tight",system-ui,-apple-system,"Segoe UI",sans-serif;padding:24px}'
    + '@media(prefers-color-scheme:dark){body{background:#0A0F0D;color:#F7F5F0}}main{max-width:30rem;text-align:center}'
    + 'h1{font-size:1.4rem;font-weight:600;letter-spacing:-.02em;margin:0 0 .5rem}p{margin:0 0 1.5rem;opacity:.72}'
    + 'button{min-height:48px;padding:0 22px;border:0;border-radius:12px;background:#0B6E4F;color:#F7F5F0;font:600 15px system-ui,sans-serif;cursor:pointer}</style></head>'
    + `<body><main><h1>${c.t}</h1><p>${c.p}</p><button type="button" onclick="location.reload()">${c.b}</button></main></body></html>`;
}

function htmlResponse(body) {
  return new Response(body, {
    status: 401,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

// Login / signup screen. /assets/* is explicitly public above, so the opt-in
// Vexel layer and its two cropped wordmarks can load while the gate is closed;
// the complete legacy palette remains inlined as the no-skin fallback. Tab pill uses the
// signature spring easing. Vertical centering uses `margin: auto` inside a
// flex column so the card centers when it fits and lets the body scroll when
// the "Créer un compte" form pushes it past the viewport (fixes the previous
// clipping where the top of the card was cut off on shorter windows). Client
// JS posts JSON to /auth/* and reloads on success; no innerHTML, no eval.
function authPage(opts) {
  const staffError = opts && opts.staffError;
  const allowStaff = opts && opts.allowStaff;
  const operatorError = opts && opts.operatorError;
  const revoked = opts && opts.revoked;
  const lang = SUPPORTED_LANGUAGES.has(opts && opts.lang) ? opts.lang : 'fr';
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const copy = {
    fr: {
      title: 'Kiwi · Votre compte', welcome: 'Bienvenue <em>chez Kiwi</em>.',
      sub: 'Votre espace commerçant, en un seul lien.', login: 'Se connecter', signup: 'Créer un compte',
      email: 'E-mail', password: 'Mot de passe', forgot: 'Mot de passe oublié ?', name: 'Nom', business: 'Établissement', phone: 'Numéro WhatsApp',
      language: 'Langue', emailPlaceholder: 'vous@exemple.ma',
      namePlaceholder: 'Prénom Nom', businessPlaceholder: 'Café Atlas', passwordHint: 'Au moins 10 caractères.', showPassword: 'Afficher le mot de passe', hidePassword: 'Masquer le mot de passe',
      create: 'Créer mon compte', staff: 'Accès équipe', till: 'Caisse · appairer cette tablette avec un code', revoked: 'Votre session a été fermée. Reconnectez-vous.',
      encrypted: 'Données chiffrées', private: 'Jamais revendues', flexible: 'Sans engagement',
      operatorBad: 'Code opérateur incorrect.', operatorCode: 'Code opérateur', enter: 'Entrer',
      strength: { label: 'Force', weak: 'faible', medium: 'moyen', strong: 'fort' },
      errors: { email: 'Adresse e-mail invalide.', name: 'Indiquez votre nom.', business: 'Indiquez le nom de votre commerce.', phone: 'Numéro invalide. Exemple : 06 12 34 56 78, ou +33… avec l’indicatif.', weak: 'Mot de passe : 10 caractères minimum.', short: 'Au moins 10 caractères.', common: 'Ce mot de passe est trop courant.', personal: 'Évitez votre e-mail ou le nom de votre commerce.', long: 'Mot de passe trop long.', exists: 'Cet e-mail a déjà un compte · connectez-vous.', 'bad-creds': 'E-mail ou mot de passe incorrect.', 'cross-site': 'Cette demande arrive depuis un autre site. Ouvrez kiwi-os.com directement.', 'bad-json': 'Requête invalide.', 'not-configured': 'Service momentanément indisponible.', 'business-taken': 'Ce nom de commerce est déjà utilisé. Choisissez-en un autre ou connectez-vous.', too_many_attempts: 'Trop de tentatives. Patientez quelques minutes puis réessayez.', 'signup-unavailable': 'Création de compte momentanément indisponible. Réessayez dans un instant.', 'rate-limit-unavailable': 'Service momentanément indisponible. Réessayez dans un instant.', 'auth-unavailable': 'Connexion momentanément indisponible. Réessayez dans un instant.', 'totp-required': 'Entrez le code à 6 chiffres de votre application, ou un code de secours.', 'bad-code': 'Code incorrect ou déjà utilisé.', codeLabel: 'Code de vérification', fallback: 'Une erreur est survenue. Réessayez.', network: 'Erreur réseau. Réessayez.' }
    },
    en: {
      title: 'Kiwi · Your account', welcome: 'Welcome <em>to Kiwi</em>.',
      sub: 'Your entire business, one secure sign-in.', login: 'Sign in', signup: 'Create an account',
      email: 'Email', password: 'Password', forgot: 'Forgot your password?', name: 'Name', business: 'Business', phone: 'WhatsApp number',
      language: 'Language', emailPlaceholder: 'you@example.com',
      namePlaceholder: 'First and last name', businessPlaceholder: 'Atlas Café', passwordHint: 'Use at least 10 characters.', showPassword: 'Show password', hidePassword: 'Hide password',
      create: 'Create my account', staff: 'Team access', till: 'Till · pair this tablet with a code', revoked: 'Your session has ended. Please sign in again.',
      encrypted: 'Encrypted data', private: 'Never sold', flexible: 'No commitment',
      operatorBad: 'Incorrect operator code.', operatorCode: 'Operator code', enter: 'Enter',
      strength: { label: 'Strength', weak: 'weak', medium: 'medium', strong: 'strong' },
      errors: { email: 'Enter a valid email address.', name: 'Enter your name.', business: 'Enter your business name.', phone: 'Invalid number. Example: 06 12 34 56 78, or +33… with the country code.', weak: 'Password must contain at least 10 characters.', short: 'At least 10 characters.', common: 'This password is too common.', personal: 'Avoid your email or business name.', long: 'Password is too long.', exists: 'This email already has an account · sign in instead.', 'bad-creds': 'Incorrect email or password.', 'cross-site': 'This request came from another site. Open kiwi-os.com directly.', 'bad-json': 'Invalid request.', 'not-configured': 'Service temporarily unavailable.', 'business-taken': 'This business name is already in use. Choose another one or sign in.', too_many_attempts: 'Too many attempts. Wait a few minutes, then try again.', 'signup-unavailable': 'Account creation is temporarily unavailable. Try again in a moment.', 'rate-limit-unavailable': 'Service temporarily unavailable. Try again in a moment.', 'auth-unavailable': 'Sign-in is temporarily unavailable. Try again in a moment.', 'totp-required': 'Enter the 6-digit code from your app, or a recovery code.', 'bad-code': 'Wrong code, or already used.', codeLabel: 'Verification code', fallback: 'Something went wrong. Please try again.', network: 'Network error. Please try again.' }
    },
    ar: {
      title: 'Kiwi · حسابك', welcome: 'مرحباً بك <em>في Kiwi</em>.',
      sub: 'كل ما تحتاجه لإدارة نشاطك، بحساب واحد.', login: 'تسجيل الدخول', signup: 'إنشاء حساب',
      email: 'البريد الإلكتروني', password: 'كلمة المرور', forgot: 'نسيت كلمة المرور؟', name: 'الاسم', business: 'اسم النشاط', phone: 'رقم الواتساب',
      language: 'اللغة', emailPlaceholder: 'name@example.com',
      namePlaceholder: 'الاسم الكامل', businessPlaceholder: 'مقهى أطلس', passwordHint: 'استعمل 10 أحرف على الأقل.', showPassword: 'إظهار كلمة المرور', hidePassword: 'إخفاء كلمة المرور',
      create: 'إنشاء حسابي', staff: 'دخول فريق العمل', till: 'الصندوق · ربط هذا الجهاز برمز', revoked: 'انتهت جلستك. يرجى تسجيل الدخول من جديد.',
      encrypted: 'بيانات مشفّرة', private: 'لا نبيع بياناتك', flexible: 'دون التزام',
      operatorBad: 'رمز المشغّل غير صحيح.', operatorCode: 'رمز المشغّل', enter: 'دخول',
      strength: { label: 'القوة', weak: 'ضعيفة', medium: 'متوسطة', strong: 'قوية' },
      errors: { email: 'أدخل بريداً إلكترونياً صحيحاً.', name: 'أدخل اسمك.', business: 'أدخل اسم نشاطك التجاري.', phone: 'رقم غير صحيح. مثال: 06 12 34 56 78، أو +33… مع رمز الدولة.', weak: 'يجب أن تتكون كلمة المرور من 10 أحرف على الأقل.', short: '10 أحرف على الأقل.', common: 'كلمة المرور هذه شائعة جداً.', personal: 'تجنب بريدك الإلكتروني أو اسم نشاطك.', long: 'كلمة المرور طويلة جداً.', exists: 'يوجد حساب بهذا البريد · سجّل الدخول.', 'bad-creds': 'البريد الإلكتروني أو كلمة المرور غير صحيحة.', 'cross-site': 'هذا الطلب جاء من موقع آخر. افتح kiwi-os.com مباشرة.', 'bad-json': 'الطلب غير صالح.', 'not-configured': 'الخدمة غير متاحة مؤقتاً.', 'business-taken': 'اسم النشاط هذا مستعمل من قبل. اختر اسماً آخر أو سجّل الدخول.', too_many_attempts: 'محاولات كثيرة. انتظر بضع دقائق ثم حاول مرة أخرى.', 'signup-unavailable': 'إنشاء الحساب غير متاح مؤقتاً. حاول بعد قليل.', 'rate-limit-unavailable': 'الخدمة غير متاحة مؤقتاً. حاول بعد قليل.', 'auth-unavailable': 'تسجيل الدخول غير متاح مؤقتاً. حاول بعد قليل.', 'totp-required': 'أدخل الرمز المكوّن من 6 أرقام من تطبيقك، أو رمزاً احتياطياً.', 'bad-code': 'الرمز غير صحيح أو سبق استعماله.', codeLabel: 'رمز التحقق', fallback: 'حدث خطأ. حاول مرة أخرى.', network: 'تعذر الاتصال بالشبكة. حاول مرة أخرى.' }
    }
  };
  const t = copy[lang];
  // Operator prompt — no visible affordance. Revealed only by a long-press on the
  // wordmark (see the script below), or shown pre-open when a code was rejected.
  const operatorBlock = `
    <form class="staff op" id="op-form" method="POST" action="${OPERATOR_PATH}"${operatorError ? '' : ' hidden'}>
      ${operatorError ? `<p class="err staff-err" role="alert">${t.operatorBad}</p>` : ''}
      <div class="staff-row">
        <input name="code" type="password" inputmode="numeric" autocomplete="off" placeholder="${t.operatorCode}" aria-label="${t.operatorCode}" />
        <button type="submit">${t.enter}</button>
      </div>
    </form>`;
  /* Une tablette de comptoir qui tombe ici n'a besoin ni du mot de passe du
   * patron ni d'un compte employé : un code d'appairage suffit. */
  const staffBlock = allowStaff ? `
    <a class="staff-link" id="staff-toggle" href="/kiwi-serveur">${t.staff}</a>
    <a class="staff-link" id="till-pair" href="/kiwi-caisse?pair=1">${t.till}</a>` : '';

  return `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head>
<script src="/assets/origin-move.js?r=3"></script>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="robots" content="noindex, nofollow" />
<title>${t.title}</title>
<script>try{localStorage.setItem('kiwiLang','${lang}');document.cookie='kiwi_lang=${lang}; Path=/; Max-Age=2592000; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'')}catch(_){}</script>
<!-- design-vexel.css habille la porte (33 règles .vx-auth-card) mais consomme les
     jetons --n-*, --sans, --elev-* qui vivent dans tokens.css. Sans ce lien, ces
     règles gagnaient la cascade puis échouaient en silence sur des var() vides,
     et la porte s'affichait en page blanche sans carte ni bouton vert. Placé
     AVANT le style en ligne : la palette propre à la porte reste la référence si
     un skin optionnel ne charge pas. -->
<link rel="stylesheet" href="/assets/tokens.css" />
<style>
  :root {
    /* Déclaré explicitement : sans ça, un Mac en mode nuit fait rendre à Chrome
       les champs et la barre de défilement en sombre par-dessus notre palette
       claire. Le sombre est repris plus bas, sur html[data-theme="dark"]. */
    color-scheme: light;
    --atlas:#0B6E4F; --riad:#053B2C; --mint:#7DF2B0;
    /* --paper is the brand's cream · must stay CREAM in both themes so the
       wordmark's "on-dark" variant (paper text on dark surface) still reads.
       --bg is the page background token, which is what actually flips. */
    --paper:#F7F5F0; --ink:#0A0F0D;
    --bg:#F7F5F0;
    --surface:#ffffff; --line:#e6e2d8; --muted:#6c766e;
    --field:#faf8f2; --field-focus:#ffffff;
    --danger:#b0402f;
    --sans: "Inter Tight", -apple-system, BlinkMacSystemFont, "SF Pro Display",
            "Segoe UI Variable", "Segoe UI", Inter, Roboto, sans-serif;
    --serif: "Inter Tight", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
  }

    /* Emphasis is roman. <em>/<i>/<cite> default to italic in every browser, and a
       sheared sans at UI sizes reads as a rendering fault rather than as emphasis·
       the colour and face already set on each em rule carry the emphasis instead.
       Italics that DEPICT something (icing piped on a cake, an imitated masthead)
       set font-style on their own class, which outranks this. */
    em, i, cite, dfn, var { font-style: normal; }
    
  * { box-sizing: border-box; }
  html { -webkit-text-size-adjust: 100%; }
  html, body { margin: 0; }
  /* Vertical layout: min-height fills viewport, padding gives breathing room,
     margin:auto on the card centers when it fits and lets the body scroll when
     the signup form is taller than the viewport (the previous "top of card is
     cut off" bug came from align-items:center clipping the overflow). */
  body {
    min-height: 100vh;
    padding: 40px 20px;
    display: flex;
    flex-direction: column;
    background:
      radial-gradient(1200px 720px at 50% -180px, rgba(125,242,176,.22), transparent 62%),
      radial-gradient(900px 560px at 92% 108%, rgba(11,110,79,.10), transparent 56%),
      var(--bg);
    color: var(--ink);
    font: 15px/1.5 var(--sans);
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
  }
  .card {
    width: 100%;
    max-width: 440px;
    margin: auto;                 /* centers when short, scrolls when tall */
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 24px;
    padding: 40px 36px 30px;
    box-shadow:
      0 40px 80px -34px rgba(5,59,44,.34),
      0 8px 24px -14px rgba(5,59,44,.20),
      0 1px 0 rgba(255,255,255,.6) inset;
  }
  .brand-row { display:flex; align-items:center; justify-content:space-between; gap:20px; }
  .auth-langs { display:inline-flex; align-items:center; gap:2px; padding:3px; border:1px solid var(--line); border-radius:999px; background:var(--field); }
  .auth-langs a { min-width:31px; padding:5px 7px; border-radius:999px; color:var(--muted); font-size:11px; font-weight:650; text-align:center; text-decoration:none; }
  .auth-langs a[aria-current="true"] { color:var(--surface); background:var(--atlas); }
  /* Canonical Kiwi vector. Long-press this to open the operator prompt. */
  .brand {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    font-family: var(--sans);
    font-size: 34px;
    font-weight: 700;
    letter-spacing: -0.06em;
    color: var(--atlas);
    line-height: 1;
    -webkit-user-select: none; user-select: none; -webkit-touch-callout: none;
    cursor: default;
  }
  .brand i {
    width: 9px; height: 9px;
    background: var(--mint);
    border-radius: 50%;
    display: inline-block;
    translate: 0 -1px;
    box-shadow: 0 0 0 4px rgba(125,242,176,.22);
  }
  .auth-brand-legacy img { display:block; width:auto; height:34px; }
  .brand .vx-entry-logo { display: none; }
  .head { margin: 26px 0 24px; }
  h1 {
    font-size: 26px;
    font-weight: 640;
    letter-spacing: -0.025em;
    line-height: 1.15;
    margin: 0 0 6px;
    color: var(--ink);
  }
  h1 em {
    font-family: var(--serif);
    font-weight: 400;
    letter-spacing: -0.01em;
    color: var(--atlas);
  }
  .sub {
    margin: 0;
    font-size: 14.5px;
    color: var(--muted);
    line-height: 1.55;
  }
  .revoked {
    margin: 0 0 20px;
    padding: 12px 14px;
    background: rgba(176,64,47,.08);
    border: 1px solid rgba(176,64,47,.22);
    border-radius: 10px;
    color: var(--danger);
    font-size: 13.5px;
    font-weight: 540;
    text-align: left;
  }
  .tabs {
    position: relative;
    display: grid;
    grid-template-columns: 1fr 1fr;
    background: var(--field);
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 4px;
    margin: 0 0 22px;
  }
  .tab {
    position: relative;
    z-index: 1;
    border: 0;
    background: transparent;
    font: inherit;
    font-weight: 600;
    padding: 10px 8px;
    border-radius: 9px;
    cursor: pointer;
    color: var(--muted);
    transition: color .2s;
  }
  .tab[aria-selected="true"] { color: var(--riad); }
  .pill {
    position: absolute;
    z-index: 0;
    top: 4px; bottom: 4px; left: 4px;
    width: calc(50% - 4px);
    background: var(--surface);
    border-radius: 9px;
    box-shadow: 0 2px 10px rgba(5,59,44,.14), 0 0 0 1px rgba(11,110,79,.08);
    transition: transform .31s cubic-bezier(0.34, 1.45, 0.5, 1);
  }
  .tabs[data-mode="signup"] .pill { transform: translateX(100%); }
  html[dir="rtl"] .tabs[data-mode="signup"] .pill { transform: translateX(-100%); }
  form.pane {
    display: flex;
    flex-direction: column;
    gap: 14px;
    text-align: left;
    margin: 0;
  }
  html[dir="rtl"] form.pane, html[dir="rtl"] .revoked { text-align:right; }
  form.pane.hidden { display: none; }
  label {
    display: flex;
    flex-direction: column;
    gap: 7px;
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.03em;
    color: var(--riad);
    text-transform: uppercase;
  }
  input {
    font: inherit;
    font-size: 15px;
    text-transform: none;
    letter-spacing: normal;
    padding: 13px 15px;
    border: 1.5px solid var(--line);
    border-radius: 11px;
    background: var(--field);
    color: var(--ink);
    transition: border-color .18s, box-shadow .18s, background .18s;
  }
  input::placeholder { color: #a7b0aa; }
  input:hover { border-color: #d5cec1; }
  input:focus {
    outline: none;
    background: var(--field-focus);
    border-color: var(--atlas);
    box-shadow: 0 0 0 4px rgba(11,110,79,.14);
  }
  /* Show / hide the password (eye, as in app/src/native-shell.css). */
  .pw-field { position: relative; display: flex; flex-direction: column; }
  .pw-field input { padding-inline-end: 52px; }
  .pw-toggle {
    position: absolute; inset-block: 0; inset-inline-end: 2px;
    width: 46px; padding: 0; display: grid; place-items: center;
    border: 0; border-radius: 9px; background: transparent;
    color: var(--muted); cursor: pointer;
  }
  .pw-toggle:hover { color: var(--atlas); } .pw-toggle:focus-visible { outline: 2px solid var(--atlas); outline-offset: -4px; }
  .pw-toggle span {
    width: 20px; height: 20px; background: currentColor;
    -webkit-mask: url(/assets/icons/material/visibility.svg) center / contain no-repeat;
            mask: url(/assets/icons/material/visibility.svg) center / contain no-repeat;
  }
  .pw-toggle[aria-pressed="true"] span {
    -webkit-mask-image: url(/assets/icons/material/visibility_off.svg);
            mask-image: url(/assets/icons/material/visibility_off.svg);
  }
  html[data-theme="dark"] .pw-toggle:hover { color: var(--mint); } html[data-theme="dark"] .pw-toggle:focus-visible { outline-color: var(--mint); }
  .hint {
    margin: -6px 0 0;
    font-size: 12.5px;
    color: var(--muted);
  }
  .err {
    margin: 4px 0 0;
    color: var(--danger);
    font-weight: 540;
    font-size: 13px;
    min-height: 1.1em;
  }
  .go {
    margin-top: 8px;
    font: inherit;
    font-size: 15px;
    font-weight: 640;
    letter-spacing: -0.005em;
    color: #eafff4;
    cursor: pointer;
    padding: 14px 18px;
    border: 0;
    border-radius: 12px;
    background: linear-gradient(135deg, var(--atlas), var(--riad));
    box-shadow:
      0 12px 26px -14px rgba(11,110,79,.85),
      0 2px 4px rgba(5,59,44,.14),
      inset 0 1px 0 rgba(255,255,255,.14);
    transition: transform .12s, box-shadow .2s, filter .2s;
  }
  .go:hover { transform: translateY(-1px); filter: brightness(1.05); }
  .go:active { transform: translateY(0); }
  .go:disabled { opacity: .55; cursor: default; transform: none; filter: none; }
  .forgot {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    margin: -10px 0 -4px;
    color: var(--atlas);
    font-size: 13px;
    font-weight: 540;
    text-decoration: underline;
    text-underline-offset: 3px;
    text-decoration-thickness: 1px;
  }
  .forgot:hover { color: var(--riad); }
  .forgot:focus-visible { outline: 2px solid var(--atlas); outline-offset: 2px; border-radius: 4px; }
  .staff-link {
    margin: 20px auto 0;
    display: block;
    background: none;
    border: 0;
    color: var(--muted);
    font: inherit;
    font-size: 12.5px;
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 3px;
    text-decoration-color: rgba(93,107,99,.35);
    text-decoration-thickness: 1px;
    transition: color .15s, text-decoration-color .15s;
  }
  .staff-link:hover { color: var(--riad); text-decoration-color: rgba(5,59,44,.6); }
  #till-pair { margin-top: 8px; }
  .op { margin-top: 14px; }
  .staff { margin: 14px 0 0; }
  .staff-row { display: flex; flex-wrap: wrap; gap: 8px; }
  .staff input { flex: 1; padding: 11px 13px; font-size: 14px; }
  .staff input[name="email"] { flex-basis: 100%; }
  .staff button {
    border: 0;
    border-radius: 10px;
    padding: 0 18px;
    background: var(--riad);
    color: #eafff4;
    font: inherit;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    transition: background .15s;
  }
  .staff button:hover { background: #044030; }
  .staff-err { text-align: left; margin: 0 0 8px; }
  .foot {
    margin: 26px -10px 0;
    padding-top: 20px;
    border-top: 1px solid var(--line);
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    font-size: 11.5px;
    color: var(--muted);
    letter-spacing: 0.02em;
    flex-wrap: wrap;
  }
  .foot .dot-sep {
    width: 3px; height: 3px;
    background: currentColor;
    border-radius: 50%;
    opacity: .45;
  }
  @media (max-width: 460px) {
    body { padding: 24px 16px; }
    .card { padding: 32px 22px 24px; border-radius: 18px; }
    h1 { font-size: 22px; }
    .brand { font-size: 30px; }
  }
  /* Le sombre est un CHOIX du commerçant, pas une conséquence des réglages de son
     Mac. La porte suivait prefers-color-scheme, donc un poste en mode nuit
     ouvrait Kiwi sur un écran noir alors que le tableau de bord, lui, démarre en
     clair · deux surfaces du même produit qui ne se ressemblaient pas. On s'aligne
     donc sur data-theme, écrit par design-vexel.js depuis la clé kiwiDashTheme
     avant le premier rendu : clair par défaut, sombre uniquement si le commerçant
     a basculé l'interrupteur. Si le script ne charge pas, on reste en clair. */
  html[data-theme="dark"] {
    color-scheme: dark;
    /* Only --bg / --surface / structural tokens flip · --paper stays cream so
       the wordmark's on-dark variant (paper text on dark card) still reads. */
    --bg:#0c1310;
    --ink:#e8efe9;
    --surface:#141b17;
    --line:#26302b;
    --muted:#93a89c;
    --field:#0e1613;
    --field-focus:#131d18;
  }
  html[data-theme="dark"] body {
    background:
      radial-gradient(1200px 720px at 50% -180px, rgba(125,242,176,.14), transparent 62%),
      radial-gradient(900px 560px at 92% 108%, rgba(11,110,79,.10), transparent 56%),
      var(--bg);
  }
  /* Wordmark in dark = paper cream on dark surface · matches brand.html §01
     "Inverse" logo variant. */
  html[data-theme="dark"] .brand { color: var(--paper); }
  html[data-theme="dark"] .brand i { box-shadow: 0 0 0 4px rgba(125,242,176,.15); }
  html[data-theme="dark"] h1 { color: var(--paper); }
  html[data-theme="dark"] h1 em { color: var(--mint); }
  html[data-theme="dark"] .card {
    box-shadow:
      0 40px 80px -34px rgba(0,0,0,.55),
      0 8px 24px -14px rgba(0,0,0,.40);
  }
  /* Liquid Glass · DARK MODE ONLY. Here the card floats over the dark green-tinted
     gradient, so real refraction reads beautifully. Light mode keeps its crisp
     white card (glass would wash out on cream). Fill stays high (70%) so the login
     form remains a legible reading/input surface. Falls back to the opaque dark
     card wherever url() backdrop filters aren't supported. */
  @supports ((-webkit-backdrop-filter: url("#k")) or (backdrop-filter: url("#k"))) {
    html[data-theme="dark"] .card {
      background: color-mix(in srgb, var(--surface) 70%, transparent);
      border-color: rgba(255,255,255,.10);
      -webkit-backdrop-filter: url(#kiwi-lg) blur(22px) saturate(1.5);
              backdrop-filter: url(#kiwi-lg) blur(22px) saturate(1.5);
    }
  }
  html[data-theme="dark"] .tab[aria-selected="true"] { color: var(--paper); }
  html[data-theme="dark"] .pill { background: #1c2622; box-shadow: 0 2px 10px rgba(0,0,0,.5), 0 0 0 1px rgba(125,242,176,.08); }
  html[data-theme="dark"] input::placeholder { color: #6a7770; }
  html[data-theme="dark"] .err, html[data-theme="dark"] .staff-err { color: #ff9d8a; }
  html[data-theme="dark"] .revoked { background: rgba(255,157,138,.08); border-color: rgba(255,157,138,.28); color: #ff9d8a; }
  html[data-theme="dark"] .staff button { background: var(--atlas); }
  html[data-theme="dark"] .staff button:hover { background: #0e8560; }
  html[data-theme="dark"] .auth-langs a[aria-current="true"] { color:#0A0F0D; background:var(--mint); }
  html[data-theme="dark"] .forgot { color: var(--mint); }
  html[data-theme="dark"] .forgot:hover { color: var(--paper); }
  html[data-theme="dark"] .forgot:focus-visible { outline-color: var(--mint); }
</style>
<link rel="stylesheet" href="/assets/design-vexel.css" />
<link rel="stylesheet" href="/assets/design-vexel-home.css" /><link rel="stylesheet" href="/assets/design-vexel-entry.css" />
<link rel="stylesheet" href="/assets/design-vexel-system.css" /><link rel="stylesheet" href="/assets/design-vexel-light.css" />
<link rel="stylesheet" href="/assets/design-vexel-subpages.css" /><link rel="stylesheet" href="/assets/design-vexel-rail.css" />
<!-- La porte, page à elle (décembre 2026). Après les couches Vexel pour les
     dominer ; avant le kit 2027, qui garde la main quand son drapeau est mis :
     tout ce qui repeint la carte est préfixé par html:not([data-skin-2027]). -->
<style>
  @font-face { font-family: "Inter Tight"; src: url("/assets/fonts/inter-tight-latin-ext.woff2?v=1") format("woff2"); font-weight: 100 900; font-display: swap; unicode-range: U+0100-02AF, U+0304, U+0308, U+0329, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF; }
  @font-face { font-family: "Inter Tight"; src: url("/assets/fonts/inter-tight-latin.woff2?v=1") format("woff2"); font-weight: 100 900; font-display: swap; unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }
  @font-face { font-family: "IBM Plex Sans Arabic"; src: url("/assets/fonts/plex-arabic-400.woff2") format("woff2"); font-weight: 400; font-display: swap; unicode-range: U+0600-06FF, U+0750-077F, U+08A0-08FF, U+FB50-FDFF, U+FE70-FEFF; }
  @font-face { font-family: "IBM Plex Sans Arabic"; src: url("/assets/fonts/plex-arabic-500.woff2") format("woff2"); font-weight: 500; font-display: swap; unicode-range: U+0600-06FF, U+0750-077F, U+08A0-08FF, U+FB50-FDFF, U+FE70-FEFF; }
  @font-face { font-family: "IBM Plex Sans Arabic"; src: url("/assets/fonts/plex-arabic-600.woff2") format("woff2"); font-weight: 600; font-display: swap; unicode-range: U+0600-06FF, U+0750-077F, U+08A0-08FF, U+FB50-FDFF, U+FE70-FEFF; }

  /* La mise en page : une barre en haut (logo, langue), le formulaire au centre. */
  body.vx-auth-page { padding: 0; display: block; min-height: 100vh; }
  .gate { position: relative; isolation: isolate; min-height: 100vh; min-height: 100dvh; display: flex; flex-direction: column; }
  .gate::before { content: ""; position: absolute; inset: 0 0 auto; height: 420px; z-index: -1; pointer-events: none;
    background: radial-gradient(60% 100% at 50% 0%, rgba(125, 242, 176, .22), transparent 70%); }
  .gate-bar { display: flex; align-items: center; justify-content: space-between; gap: 16px; width: 100%; max-width: 1200px; margin: 0 auto; padding: 22px clamp(20px, 4vw, 40px); }
  .gate-brand { display: inline-flex; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
  .gate-brand img { display: block; width: auto; height: 32px; }
  .gate-brand .gate-logo-dark { display: none; }
  html[data-theme="dark"] .gate-brand .gate-logo-light { display: none; }
  html[data-theme="dark"] .gate-brand .gate-logo-dark { display: block; }
  .gate > .card { margin: auto; }
  .gate-bar .auth-langs { display: inline-flex; gap: 2px; padding: 3px; border: 1px solid var(--line); border-radius: 999px; background: transparent; }
  .gate-bar .auth-langs a { min-width: 34px; padding: 6px 9px; border-radius: 999px; color: var(--muted); font-size: 12px; font-weight: 600; text-align: center; text-decoration: none; }
  .gate-bar .auth-langs a[aria-current="true"] { color: #F7F5F0; background: var(--ink); }
  html[data-theme="dark"] .gate-bar .auth-langs a[aria-current="true"] { color: #0A0F0D; background: #7DF2B0; }

  /* Le formulaire, au goût du site. */
  html:not([data-skin-2027]) body.vx-auth-page {
    --bg: #F7F5F0; --surface: #fff; --line: #e3ded3; --muted: #5d6862; --field: #fff; --field-focus: #fff;
    font-family: "Inter Tight", "IBM Plex Sans Arabic", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }
  /* Le fond du skin Vexel est posé en !important sur body : la porte peint donc
     son propre fond sur .gate, qui couvre tout l'écran. */
  html:not([data-skin-2027]) body.vx-auth-page .gate { background: var(--bg); }
  html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card .err:empty { min-height: 0; margin: -16px 0 0; }
  html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card {
    width: 100%; max-width: 440px; margin: auto; padding: 24px 24px clamp(48px, 10vh, 96px);
    background: transparent; border: 0; border-radius: 0; box-shadow: none;
    -webkit-backdrop-filter: none; backdrop-filter: none;
  }
  html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card .head { margin: 0 0 28px; }
  html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card h1 { font-size: 34px; font-weight: 600; letter-spacing: -.035em; line-height: 1.08; color: var(--ink); margin: 0 0 10px; }
  html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card h1 em { color: var(--atlas); font-weight: 600; letter-spacing: inherit; }
  html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card .sub { font-size: 15.5px; color: var(--muted); }
  html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card .tabs { margin: 0 0 26px; padding: 4px; border: 0; border-radius: 14px; background: rgba(10, 15, 13, .06); }
  html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card .tab { padding: 11px 8px; font-size: 15px; font-weight: 600; color: var(--muted); }
  html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card .tab[aria-selected="true"] { color: var(--ink); }
  html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card .pill { left: auto; right: auto; inset-inline-start: 4px; border-radius: 10px; background: #fff; box-shadow: 0 1px 2px rgba(10, 15, 13, .08), 0 4px 14px rgba(10, 15, 13, .06); }
  html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card form.pane { gap: 16px; }
  html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card label { gap: 8px; font-size: 14px; font-weight: 500; letter-spacing: 0; text-transform: none; color: var(--ink); }
  html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card input { height: 52px; padding: 0 16px; font-size: 16px; border: 1px solid var(--line); border-radius: 12px; background: var(--field); color: var(--ink); box-shadow: none; }
  html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card .staff input { height: 46px; font-size: 15px; }
  html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card input::placeholder { color: #8f9893; }
  html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card input:hover { border-color: #cfc8ba; }
  html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card input:focus { border-color: var(--atlas); box-shadow: 0 0 0 4px rgba(11, 110, 79, .14); }
  html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card .forgot { margin: -6px 0 -6px; color: var(--atlas); font-weight: 500; font-size: 14px; }
  html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card .go { min-height: 54px; margin-top: 6px; border-radius: 14px; background: var(--atlas); color: #F7F5F0; font-size: 16px; font-weight: 600; box-shadow: 0 10px 24px -12px rgba(11, 110, 79, .7); }
  html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card .go:hover { background: var(--riad); filter: none; }
  html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card .staff-link { font-size: 14px; color: var(--muted); }
  html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card .staff-link:hover { color: var(--ink); }
  html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card .foot { margin: 32px 0 0; padding-top: 20px; border-color: var(--line); font-size: 12.5px; color: var(--muted); }

  /* Le sombre, quand le commerçant l'a choisi : la nuit du site des deux côtés. */
  html:not([data-skin-2027])[data-theme="dark"] body.vx-auth-page { --bg: #0A0D0C; --surface: #111614; --line: #26302b; --muted: #9aaba1; --field: #111614; --field-focus: #111614; --ink: #F7F5F0; }
  html:not([data-skin-2027])[data-theme="dark"] body.vx-auth-page .vx-auth-card h1 em { color: #7DF2B0; }
  html:not([data-skin-2027])[data-theme="dark"] body.vx-auth-page .vx-auth-card .tabs { background: rgba(255, 255, 255, .06); }
  html:not([data-skin-2027])[data-theme="dark"] body.vx-auth-page .vx-auth-card .pill { background: #1b221f; }
  html:not([data-skin-2027])[data-theme="dark"] body.vx-auth-page .vx-auth-card .go { background: #7DF2B0; color: #0A0F0D; }
  html:not([data-skin-2027])[data-theme="dark"] body.vx-auth-page .vx-auth-card .go:hover { background: #9af5c3; }
  html:not([data-skin-2027])[data-theme="dark"] body.vx-auth-page .vx-auth-card :is(.forgot) { color: #7DF2B0; }

  /* Téléphone : le formulaire monte sous la barre. */
  @media (max-width: 600px) {
    .gate-bar { padding: 16px 20px; }
    .gate-brand img { height: 28px; }
    .gate > .card { margin: 0 auto auto; }
    html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card { margin: 0 auto auto; padding: 12px 20px 32px; }
    html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card .head { margin: 8px 0 22px; }
    html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card h1 { font-size: 28px; }
  }
  @media (prefers-reduced-motion: reduce) { html:not([data-skin-2027]) body.vx-auth-page .vx-auth-card .pill { transition: none; } }
</style>
<script src="/assets/design-vexel.js"></script>
<!-- Design 2027, stage 6: the gate on the kit's tokens, behind the access flag
     only (localStorage kiwiSkin2027:access = '1', or ?skin=2027 for one load).
     Off, nothing below loads. After design-vexel.css, so the repaint wins. -->
<script>
  (function () {
    var on = false;
    try { on = /[?&]skin=2027(?:&|$)/.test(location.search) || localStorage.getItem('kiwiSkin2027:access') === '1'; } catch (_) { on = false; }
    if (!on) return;
    var html = document.documentElement;
    html.setAttribute('data-skin-2027', 'access');
    /* Dark is the merchant's choice here, not the system's: design-vexel.js
       writes data-theme="dark" when it is chosen and nothing otherwise, and
       the tokens would then follow the system. Light until it says dark. */
    if (!html.hasAttribute('data-theme')) html.setAttribute('data-theme', 'light');
    document.write('<link rel="stylesheet" href="/assets/kit/tokens-2027.css?v=1"><link rel="stylesheet" href="/assets/kit/access.css?v=1">');
  })();
</script>
</head>
<body class="vx-auth-page">
  <script>
    window.KiwiDesignVexel && window.KiwiDesignVexel.prime();
    /* design-vexel.css range ses palettes claire et sombre derriere
       body.design-vexel[data-vexel-mode="…"] : sans cet attribut aucune des
       deux couches ne s'active et les regles .vx-auth-card tombent sur des
       var() vides. C'est desormais syncMode() dans design-vexel.js qui le
       pose, pour la porte comme pour le tableau de bord. On garde ce miroir
       local en ceinture : la porte est servie par le middleware et doit rester
       lisible meme si le skin ne se charge pas. */
    (function () {
      var root = document.documentElement;
      var mirror = function () {
        document.body.setAttribute('data-vexel-mode', root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
      };
      mirror();
      new MutationObserver(mirror).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    })();
  </script>
  <!-- Liquid Glass displacement filter stays inline so the legacy dark fallback
       remains autonomous even if an optional skin asset fails to load. -->
  <svg width="0" height="0" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">
    <filter id="kiwi-lg" x="-35%" y="-35%" width="170%" height="170%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="0.006 0.011" numOctaves="2" seed="12" result="n"/>
      <feGaussianBlur in="n" stdDeviation="1.4" result="nb"/>
      <feDisplacementMap in="SourceGraphic" in2="nb" scale="46" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
  </svg>
  <!-- La porte, décembre 2026 : une page à elle, pas un écran partagé. En haut le
       logo et la langue, au centre le formulaire. Le logo garde id="brand-mark" :
       un appui long ouvre toujours l'invite opérateur. -->
  <div class="gate">
  <header class="gate-bar">
    <div class="brand gate-brand" id="brand-mark" aria-label="Kiwi"><img class="gate-logo-light" src="/images/kiwi-logo-ink.svg" alt="" draggable="false" /><img class="gate-logo-dark" src="/images/kiwi-logo.svg" alt="" draggable="false" /></div>
    <nav class="auth-langs" aria-label="${t.language}">
      <a href="/dashboard?lang=fr" aria-current="${lang === 'fr'}">FR</a>
      <a href="/dashboard?lang=en" aria-current="${lang === 'en'}">EN</a>
      <a href="/dashboard?lang=ar" aria-current="${lang === 'ar'}">AR</a>
    </nav>
  </header>
  <main class="card vx-auth-card">
    <div class="head">
      <h1>${t.welcome}</h1>
      <p class="sub">${t.sub}</p>
    </div>
    ${revoked ? `<p class="revoked" role="alert">${t.revoked}</p>` : ''}

    <div class="tabs" data-mode="login">
      <button type="button" class="tab" id="tab-login" aria-selected="true">${t.login}</button>
      <button type="button" class="tab" id="tab-signup" aria-selected="false">${t.signup}</button>
      <span class="pill" aria-hidden="true"></span>
    </div>

    <form class="pane" id="form-login" novalidate>
      <label>${t.email}
        <input id="li-email" type="email" autocomplete="email" placeholder="${t.emailPlaceholder}" required />
      </label>
      <label>${t.password}
        <span class="pw-field"><input id="li-pass" type="password" autocomplete="current-password" placeholder="••••••••" required /><button type="button" class="pw-toggle" aria-controls="li-pass" aria-pressed="false" aria-label="${t.showPassword}"><span aria-hidden="true"></span></button></span>
      </label>
      <label id="li-2fa" style="display:none">${t.errors.codeLabel}<input id="li-code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="11" /></label>
      <a class="forgot" id="li-forgot" href="/reset.html?lang=${lang}">${t.forgot}</a>
      <p class="err" id="li-err" role="alert"></p>
      <button class="go" type="submit">${t.login}</button>
    </form>

    <form class="pane hidden" id="form-signup" novalidate>
      <label>${t.name}
        <input id="su-name" type="text" autocomplete="name" placeholder="${t.namePlaceholder}" required />
      </label>
      <label>${t.business}
        <input id="su-biz" type="text" autocomplete="organization" required placeholder="${t.businessPlaceholder}" />
      </label>
      <label>${t.email}
        <input id="su-email" type="email" autocomplete="email" placeholder="${t.emailPlaceholder}" required />
      </label>
      <label>${t.phone}<input id="su-phone" type="tel" dir="ltr" inputmode="tel" autocomplete="tel" placeholder="06 12 34 56 78" required /></label>
      <label>${t.password}
        <span class="pw-field"><input id="su-pass" type="password" autocomplete="new-password" placeholder="${t.passwordHint}" minlength="10" required /><button type="button" class="pw-toggle" aria-controls="su-pass" aria-pressed="false" aria-label="${t.showPassword}"><span aria-hidden="true"></span></button></span>
      </label>
      <p class="hint">${t.passwordHint}</p>
      <p class="err" id="su-err" role="alert"></p>
      <button class="go" type="submit">${t.create}</button>
    </form>
    ${staffBlock}
    ${operatorBlock}
    <div class="foot">
      <span>${t.encrypted}</span>
      <span class="dot-sep" aria-hidden="true"></span>
      <span>${t.private}</span>
      <span class="dot-sep" aria-hidden="true"></span>
      <span>${t.flexible}</span>
    </div>
  </main>
  </div>
<script>
(function(){
  var tabs = document.querySelector('.tabs');
  var tLogin = document.getElementById('tab-login');
  var tSignup = document.getElementById('tab-signup');
  var fLogin = document.getElementById('form-login');
  var fSignup = document.getElementById('form-signup');
  function setMode(m){
    var login = m === 'login';
    if (typeof hideAllPw === 'function') hideAllPw();
    tabs.setAttribute('data-mode', m);
    fLogin.classList.toggle('hidden', !login);
    fSignup.classList.toggle('hidden', login);
    tLogin.setAttribute('aria-selected', login ? 'true' : 'false');
    tSignup.setAttribute('aria-selected', login ? 'false' : 'true');
  }
  // Eye button on both password fields. Back to hidden on submit and on a
  // tab switch, so the browser saves a password field and nothing stays shown.
  var PW = { show: ${JSON.stringify(t.showPassword)}, hide: ${JSON.stringify(t.hidePassword)} };
  var pwToggles = Array.prototype.slice.call(document.querySelectorAll('.pw-toggle'));
  var showPw = function(btn, on){
    var input = document.getElementById(btn.getAttribute('aria-controls'));
    if (!input) return;
    var a = input.selectionStart, b = input.selectionEnd;
    input.type = on ? 'text' : 'password';
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.setAttribute('aria-label', on ? PW.hide : PW.show);
    if (document.activeElement === input && a != null) { try { input.setSelectionRange(a, b); } catch (_) {} }
  };
  var hideAllPw = function(){ pwToggles.forEach(function(btn){ showPw(btn, false); }); };
  pwToggles.forEach(function(btn){
    btn.addEventListener('mousedown', function(e){ e.preventDefault(); });
    btn.addEventListener('click', function(){ showPw(btn, btn.getAttribute('aria-pressed') !== 'true'); });
  });
  tLogin.addEventListener('click', function(){ setMode('login'); });
  tSignup.addEventListener('click', function(){ setMode('signup'); });

  var requested = new URLSearchParams(location.search);
  if (['basic','plus','pro','ultra','ultimate'].indexOf(requested.get('plan')) >= 0) setMode('signup');
  var MSG = ${JSON.stringify(t.errors)};
  function fail(code){ return MSG[code] || MSG.fallback; }
  function val(id){ var el = document.getElementById(id); return el ? el.value : ''; }

  // On success we go straight INTO the product, never a bare location.reload()
  // (users land on the auth screen at "/", so a reload dropped them back on the
  // marketing landing page instead of the dashboard). Login → the dashboard
  // (their PIN lock). Signup → the dashboard with ?onboarding=1, which forces
  // the setup wizard to open (assets/onboarding.js) even over any stale demo
  // state · a brand-new merchant has no PIN yet and must reach setup, not a
  // PIN prompt for a code they never chose.
  function post(u, data, errEl, btn, dest){
    errEl.textContent = '';
    btn.disabled = true;
    fetch(u, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(data) })
      .then(function(r){
        if (r.ok){ location.assign(dest || '/dashboard'); return; }
        return r.json().then(function(j){
          if (j && (j.error === 'totp-required' || j.error === 'bad-code')) { var z = document.getElementById('li-2fa'); if (z) { z.style.display = ''; document.getElementById('li-code').focus(); } }
          var msg = (j && j.reason && MSG[j.reason]) || fail(j && j.error);
          errEl.textContent = msg;
          btn.disabled = false;
        }, function(){ errEl.textContent = fail(); btn.disabled = false; });
      })
      .catch(function(){ errEl.textContent = MSG.network; btn.disabled = false; });
  }

  fLogin.addEventListener('submit', function(e){
    e.preventDefault();
    hideAllPw();
    // Un lien de vue (assets/view-link.js, « #/finance?r=trenteJours ») reçu
    // avant connexion survit à la connexion. Seule cette forme stricte est
    // gardée : une page et une période, jamais autre chose.
    var view = /^[/]dashboard/.test(location.pathname) && new RegExp('^#/[a-z][a-z0-9-]{1,30}([?]r=[a-zA-Z]{2,20})?$').test(location.hash) ? location.hash : '';
    post('/auth/login', { email: val('li-email'), password: val('li-pass'), code: val('li-code') },
         document.getElementById('li-err'), fLogin.querySelector('.go'), '/dashboard?lang=${lang}' + view);
  });
  fSignup.addEventListener('submit', function(e){
    e.preventDefault();
    hideAllPw();
    post('/auth/signup', { plan: requested.get('plan'), period: requested.get('period'), name: val('su-name'), business: val('su-biz'), email: val('su-email'), phone: val('su-phone'), password: val('su-pass') },
         document.getElementById('su-err'), fSignup.querySelector('.go'), '/dashboard?onboarding=1&lang=${lang}');
  });

  var suPass = document.getElementById('su-pass');
  var suHint = document.querySelector('#form-signup .hint');
  if (suPass && suHint) {
    var STR = ${JSON.stringify(t.strength)};
    suPass.addEventListener('input', function() {
      var v = suPass.value || '';
      if (!v) { suHint.textContent = '${t.passwordHint}'; return; }
      if (v.length < 10) {
        suHint.textContent = '${t.errors.short}' + ' · ' + STR.weak;
        return;
      }
      var variety = 0;
      if (/[a-z]/.test(v)) variety++;
      if (/[A-Z]/.test(v)) variety++;
      if (/[0-9]/.test(v)) variety++;
      if (/[^a-zA-Z0-9]|\s/.test(v)) variety++;
      var st = (v.length >= 16 || (v.length >= 12 && variety >= 2) || (v.length >= 10 && variety >= 3)) ? STR.strong : STR.medium;
      suHint.textContent = STR.label + ' : ' + st;
    });
  }

  // Hidden operator entry · long-press (~1.4s) the wordmark to reveal the code
  // prompt. No visible affordance; clients never stumble onto it.
  var mark = document.getElementById('brand-mark');
  var opForm = document.getElementById('op-form');
  if (mark && opForm){
    var hold = null;
    var reveal = function(){ opForm.hidden = false; var i = opForm.querySelector('input'); if (i) i.focus(); };
    var start = function(){ cancel(); hold = setTimeout(reveal, 1400); };
    var cancel = function(){ if (hold){ clearTimeout(hold); hold = null; } };
    mark.addEventListener('mousedown', start);
    mark.addEventListener('touchstart', start, { passive: true });
    ['mouseup','mouseleave','touchend','touchcancel'].forEach(function(ev){ mark.addEventListener(ev, cancel); });
  }
})();
</script>
</body>
</html>`;
}
