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
  operatorToken, OP_COOKIE, operatorIdToken, OPID_COOKIE, OPERATOR_SESSION_MS, namedOperatorId, verifyPassword,
  findEmployeeCredential, employeeEmailKey, employeeToken, employeeCookie, activeServiceEmployee,
  limitClear, limitReserve, limitRelease, targetKey,
  TILL_COOKIE, TILL_STORE_COOKIE, TILL_STORE, tillVerification, readEmployee,
} from './auth/_lib.js';
import { metadataResponse, protectedResourceMetadata, authorizationServerMetadata } from './api/agent/_oauth.js';
import { withFastNext } from './_fast-next.js';
import { isPublicUtilityPath, notFoundFor, isPublicDirectoryRequest, publicSiteAnswer } from './_public-pages.js';
import { visitorRedirect, recordOldOrigin } from './_origin-move.js';
import { tierBlock } from './auth/_session-tier.js';
import { DASHBOARD_PAGES, lockedMayPass, sessionLockState, lockSession, withoutSession, lockedResponse } from './auth/_dashboard-lock.js';
import { kitchenMayPass } from './auth/_kitchen-proof.js';
import { consoleDoor, mintConsolePass } from './auth/_console-pass.js';
import { authPage as renderAuthPage } from './_auth-page.js';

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
const TILL_PAGES = new Set(['/kiwi-caisse', '/kiwi-caisse.html', '/kiwi-cuisine', '/kiwi-cuisine.html', '/kiwi-ecran-client', '/kiwi-ecran-client.html']);
export const TILL_PATHS = new Set([
  '/api/config', '/api/store', '/api/menu/availability', '/api/catalog', '/api/clients',
  '/api/operations', '/api/order/queue', '/api/feed', '/api/service/events', '/api/team/live',
  '/api/live/socket', '/api/live/ticket', '/api/inventory/movements', '/api/inventory/counts',
  '/api/cash-sessions', '/api/z-reconciliation', '/api/ticket-sequence',
  '/api/store-credits', '/api/receivables', '/api/retail-balances', '/api/invoice',
  '/api/pin/verify', '/api/pair/state', '/api/pair/create', '/api/pairs', '/api/print/bridges', '/api/print/jobs',
  '/api/hotel/room-charges', '/api/sister-stock', '/api/bestsellers', '/api/price-lists/snapshot', '/api/credit/till', '/api/cheques', '/api/channel/glovo/till',
  '/api/till-payees', '/api/product-lookup',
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
  const siteAnswer = isRead && publicSiteAnswer(path, env);
  if (siteAnswer) return siteAnswer;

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
  /* « Kiwi Imprimante », and the signed file it reads to update itself. */
  if (isRead && path === '/downloads/Kiwi-Imprimante.exe') return next();
  if (isRead && path === '/downloads/Kiwi-Imprimante-32.exe') return next();
  if (isRead && path === '/downloads/Kiwi-Imprimante-Windows-7.exe') return next();
  if (isRead && path === '/downloads/Kiwi-Imprimante-Mac.zip') return next();
  if (isRead && path === '/downloads/kiwi-imprimante-mac') return next();
  if (isRead && path === '/downloads/kiwi-imprimante.json') return next();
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

  // Console opérateur : le code à chaque entrée, avant toute session (auth/_console-pass.js).
  const door = authSecret ? await consoleDoor(request, env, path) : null;
  if (door) return door;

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

  // 4b. Écran cuisine appairé (auth/_kitchen-proof.js) : sa page et ses trois API, rien d'autre.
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
      const headers = new Headers({ Location: '/kiwi-admin.html' + (opId ? '#pass=' + await mintConsolePass(authSecret, opId) : '') });
      headers.append('Set-Cookie', `${OP_COOKIE}=${op}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${OPERATOR_SESSION_MS / 1000}`);
      if (opId) {
        const idTok = await operatorIdToken(authSecret, opId);
        headers.append('Set-Cookie', `${OPID_COOKIE}=${idTok}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${OPERATOR_SESSION_MS / 1000}`);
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

// The account gate lives in functions/_auth-page.js (December 2026 redesign:
// three-step signup, live shop preview, assets/gate/). Same ids, same routes.
function authPage(opts) { return renderAuthPage(Object.assign({ operatorPath: OPERATOR_PATH }, opts)); }
