#!/usr/bin/env node
/* Kiwi — banc d'essai local de la console opérateur.
 *
 *   node tools/live-mock-server.js        →  http://localhost:4181
 *
 * Sert le dépôt ET fait tourner les VRAIES Pages Functions (functions/api/*.js)
 * contre une base SQLite en mémoire chargée depuis schema.sql. Ce n'est donc pas
 * un faux backend qui imite les réponses : c'est le code qui part en production,
 * exécuté ici, ce qui est la seule façon de vérifier une règle comme « un
 * établissement neuf naît avec cinq modules coupés, un client existant n'est
 * jamais touché » sans déployer.
 *
 * Ce qu'on peut ouvrir :
 *   /kiwi-admin.html                   la console, en mode « Live · D1 »
 *   /dashboard.html                    le tableau de bord du client d'AVANT
 *   /dashboard.html?merchant=snack-rif un client créé APRÈS la bascule
 *   /kiwi-caisse.html                  la caisse (pastille Order Pro, PINs)
 *
 * Deux comptes sont amorcés au démarrage, et ils sont le contraste qui compte :
 *   · amira-boutique — compte ouvert bien avant la bascule, aucune configuration
 *     enregistrée : tout est allumé, exactement comme avant ce changement.
 *   · snack-rif — compte ouvert après : Terminaux, Conformité, Réservations,
 *     Dépenses et Order Pro coupés d'office.
 *
 * Le cookie opérateur n'est envoyé qu'aux routes /api/admin/* : le donner aussi
 * au tableau de bord ferait de chaque client un opérateur et /api/config
 * cesserait de résoudre le marchand depuis sa session.
 *
 * Nécessite node:sqlite (Node 22+). Rien à installer.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 4181);
const LOAD_TEST = process.env.KIWI_LOAD_TEST === '1';
const LOAD_MERCHANT = 'amira-loadtest';
/* Tiré au sort à chaque démarrage, jamais écrit nulle part : il ne signe que les
   cookies de CE processus, contre une base en mémoire qui disparaît avec lui.
   Une valeur en dur dans le dépôt n'aurait servi à rien et aurait fini par
   ressembler à un vrai secret. */
const AUTH_SECRET = crypto.randomUUID() + crypto.randomUUID();
const DAY = 86400000;

/* ── D1 → node:sqlite ─────────────────────────────────────────────────────── */

/* Charger schema.sql d'un bloc ne marche plus, et c'est instructif.
 *
 * Les colonnes ajoutées après coup à une table (`orders.session_id`,
 * `orders.client_ref`, …) sont écrites en COMMENTAIRE dans schema.sql : la base
 * déployée les a reçues par un ALTER passé à la main, et le fichier n'en garde
 * que la trace. Les INDEX qui les nomment, eux, sont bien exécutables — donc une
 * base NEUVE construite depuis ce fichier s'arrête net sur « no such column:
 * session_id », et tout ce qui suit dans le fichier n'est jamais créé.
 *
 * Le banc doit ressembler à la base DÉPLOYÉE, pas à une base neuve. On joue donc
 * les instructions une par une, on ré-applique les ALTER commentés, puis on
 * rejoue celles qui avaient échoué — et si l'une d'elles échoue encore, on la
 * laisse remonter. C'est un contournement DU BANC : provisionner une vraie base
 * D1 à partir de ce fichier bute sur exactement le même mur. */
function loadSchema(db) {
  const raw = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');

  const additive = raw.split('\n')
    .map((l) => l.replace(/^\s*--\s*/, '').trim())
    .filter((l) => /^ALTER TABLE \w+ ADD COLUMN /i.test(l))
    .map((l) => l.replace(/;.*$/, ''));

  /* Un CREATE TRIGGER … BEGIN … END porte ses propres « ; » : on recolle son
     corps jusqu'au END, sinon le banc exécute « END » seul et meurt au démarrage. */
  const stmts = [];
  let trig = null;
  for (const part of raw.replace(/--[^\n]*/g, '').split(';').map((s) => s.trim()).filter(Boolean)) {
    if (trig !== null) { trig += ';\n' + part; if (/^END$/i.test(part)) { stmts.push(trig); trig = null; } continue; }
    if (/^CREATE\s+TRIGGER\b/i.test(part) && /\bBEGIN\b/i.test(part)) { trig = part; continue; }
    stmts.push(part);
  }

  const deferred = [];
  for (const s of stmts) { try { db.exec(s); } catch (_) { deferred.push(s); } }
  for (const a of additive) { try { db.exec(a); } catch (_) {} }   // déjà présente ⇒ tant mieux
  for (const s of deferred) db.exec(s);                            // cette fois, ça doit passer
}

const settle = (fn) => { try { return Promise.resolve(fn()); } catch (e) { return Promise.reject(e); } };

function makeDB() {
  const db = new DatabaseSync(':memory:');
  loadSchema(db);
  const prepare = (query) => {
    let args = [];
    const st = {
      bind(...a) { args = a.map((v) => (v === undefined ? null : v)); return st; },
      /* Comme D1 : une promesse, jamais une valeur nue. Une route qui écrit
         `.first().catch(() => null)` (shop/orders.js) mourait ici sur « null.catch ». */
      first() { return settle(() => { const r = db.prepare(query).get(...args); return r === undefined ? null : r; }); },
      all() { return settle(() => ({ results: db.prepare(query).all(...args) })); },
      /* `meta.changes` n'est pas décoratif : c'est ce que D1 renvoie toujours, et
         plusieurs endpoints s'en servent pour distinguer « la ligne a été mise à
         jour » de « aucune ligne ne correspondait » (404). Sans lui, ce banc
         faisait répondre 404 à des UPDATE qui avaient parfaitement abouti — la
         base changeait, l'appelant recevait un échec, et les traitements
         suivants (notifications, journal) étaient sautés. */
      run() { return settle(() => st._exec()); },
      _exec() { const r = db.prepare(query).run(...args); return { success: true, meta: { changes: r.changes } }; },
    };
    return st;
  };
  return { prepare, batch(s) { return s.map((x) => x._exec()); }, _db: db };
}

const db = makeDB();
/* Les photos (R2 en production, lié en MEDIA) : une mémoire, le temps du banc.
   Sans elle, POST /api/media répondait 404 et aucune photo d'article ne
   pouvait faire l'aller-retour tableau de bord → caisse. */
const mediaStore = new Map();
const MEDIA = {
  async put(key, bytes, opts) { mediaStore.set(key, { bytes: Buffer.from(bytes), meta: (opts && opts.httpMetadata) || {} }); },
  async head(key) { return mediaStore.has(key) ? { key } : null; },
  async get(key) {
    const o = mediaStore.get(key);
    if (!o) return null;
    return { body: o.bytes, httpEtag: '"' + o.bytes.length + '"', writeHttpMetadata(h) { if (o.meta.contentType) h.set('Content-Type', o.meta.contentType); } };
  },
};
const env = { DB: db, AUTH_SECRET, MEDIA };

/* La boîte d'envoi : MAIL_WEBHOOK pointe sur /__mail, ce serveur, et /__outbox
   rend ce qui en est sorti. C'est ce qui permet d'ouvrir POUR DE VRAI le lien de
   réinitialisation reçu « par le client », au lieu de s'arrêter au moment où le
   serveur affirme l'avoir envoyé. */
const outbox = [];
env.MAIL_WEBHOOK = `http://localhost:${PORT}/__mail`;

const lib = await import(pathToFileURL(path.join(ROOT, 'functions/auth/_lib.js')).href);
const ROUTES = {
  '/api/config': await import(pathToFileURL(path.join(ROOT, 'functions/api/config.js')).href),
  '/api/feed': await import(pathToFileURL(path.join(ROOT, 'functions/api/feed.js')).href),
  // Qui est connecté, et quels établissements il tient. Sans cette route le banc
  // renvoyait {} : identity.js repartait sur « pas de compte », donc ni God mode,
  // ni liste de magasins — les deux choses qu'on vient vérifier ici.
  '/api/me': await import(pathToFileURL(path.join(ROOT, 'functions/api/me.js')).href),
  /* Et le RESTE des routes du client, pour la même raison poussée un cran plus
     loin : tout ce qui traverse deux appareils — un reçu réglé au bureau qui
     doit sortir au comptoir, un stock que la caisse tient et que le bureau lit —
     n'avait aucun banc du tout. Ce sont pourtant exactement les pannes qu'on ne
     voit pas en lisant le code : chaque bout a l'air juste isolément. */
  '/api/store': await import(pathToFileURL(path.join(ROOT, 'functions/api/store.js')).href),
  '/api/catalog': await import(pathToFileURL(path.join(ROOT, 'functions/api/catalog.js')).href),
  '/api/clients': await import(pathToFileURL(path.join(ROOT, 'functions/api/clients.js')).href),
  '/api/menu': await import(pathToFileURL(path.join(ROOT, 'functions/api/menu.js')).href),
  '/api/sale': await import(pathToFileURL(path.join(ROOT, 'functions/api/sale.js')).href),
  /* Le relais OrderPro au complet — les trois portes ensemble, parce que c'est
     leur RELATION qui casse, jamais l'une d'elles isolément : le prix recalculé
     contre la carte publiée, la présence du comptoir qui autorise une session,
     la session qu'encaisser referme. Aucune de ces règles ne se vérifie en
     lisant un seul fichier, et aucune ne se vérifiait sans déployer. */
  '/api/order': await import(pathToFileURL(path.join(ROOT, 'functions/api/order/index.js')).href),
  '/api/order/session': await import(pathToFileURL(path.join(ROOT, 'functions/api/order/session.js')).href),
  '/api/order/queue': await import(pathToFileURL(path.join(ROOT, 'functions/api/order/queue.js')).href),
  '/api/pair/create': await import(pathToFileURL(path.join(ROOT, 'functions/api/pair/create.js')).href),
  '/api/pair/redeem': await import(pathToFileURL(path.join(ROOT, 'functions/api/pair/redeem.js')).href),
  '/api/admin/config': await import(pathToFileURL(path.join(ROOT, 'functions/api/admin/config.js')).href),
  /* « Introductions » : le God mode envoie, le patron voit une fois (functions/api/_news-campaigns.js). */
  '/api/admin/introductions': await import(pathToFileURL(path.join(ROOT, 'functions/api/admin/introductions.js')).href),
  '/api/whats-new': await import(pathToFileURL(path.join(ROOT, 'functions/api/whats-new.js')).href),
  '/api/admin/audit': await import(pathToFileURL(path.join(ROOT, 'functions/api/admin/audit.js')).href),
  '/api/admin/pins': await import(pathToFileURL(path.join(ROOT, 'functions/api/admin/pins.js')).href),
  '/api/admin/clients': await import(pathToFileURL(path.join(ROOT, 'functions/api/admin/clients.js')).href),
  '/api/admin/operators': await import(pathToFileURL(path.join(ROOT, 'functions/api/admin/operators.js')).href),
  '/api/admin/sales': await import(pathToFileURL(path.join(ROOT, 'functions/api/admin/sales.js')).href),
  '/api/admin/account': await import(pathToFileURL(path.join(ROOT, 'functions/api/admin/account.js')).href),
  '/api/admin/reset': await import(pathToFileURL(path.join(ROOT, 'functions/api/admin/reset.js')).href),
  // Le diagnostic d'établissement. Absent du banc jusqu'ici, donc la seule chose
  // qu'on pouvait y voir de ces cartes était « Diagnostic indisponible. » — et
  // pas leur mise en page, ce qui a laissé passer des cartes claires en mode
  // sombre jusque sur le site en ligne.
  '/api/admin/health': await import(pathToFileURL(path.join(ROOT, 'functions/api/admin/health.js')).href),
  '/auth/reset': await import(pathToFileURL(path.join(ROOT, 'functions/auth/reset.js')).href),
  /* Les photos d'articles et la boutique en ligne (Kiwi Commerce) : un article
     relié à une pièce du site reçoit sa photo, la commande passée sur le site
     arrive au tableau de bord et à la caisse. */
  '/api/media': await import(pathToFileURL(path.join(ROOT, 'functions/api/media/index.js')).href),
  '/api/shop/catalog': await import(pathToFileURL(path.join(ROOT, 'functions/api/shop/catalog.js')).href),
  '/api/shop/orders': await import(pathToFileURL(path.join(ROOT, 'functions/api/shop/orders.js')).href),
  '/api/shop/decide': await import(pathToFileURL(path.join(ROOT, 'functions/api/shop/decide.js')).href),
};
const MEDIA_KEY = await import(pathToFileURL(path.join(ROOT, 'functions/api/media/[[key]].js')).href);
const CHANNEL_ORDER = await import(pathToFileURL(path.join(ROOT, 'functions/api/channel/order.js')).href);
const CHANNEL_SHOPIFY = await import(pathToFileURL(path.join(ROOT, 'functions/api/channel/shopify/[link].js')).href);

/* ── amorce : un client d'avant, un client d'après ────────────────────────── */
// NEW_ACCOUNT_FROM dans functions/api/config.js. Lu ici pour que le banc suive
// automatiquement la constante plutôt que d'en garder une copie qui dérive.
const NEW_FROM = Number(
  (fs.readFileSync(path.join(ROOT, 'functions/api/config.js'), 'utf8')
    .match(/NEW_ACCOUNT_FROM\s*=\s*(\d+)/) || [])[1] || Date.now());

const acc = (id, email, business, createdTs) =>
  db.prepare('INSERT INTO accounts (id,email,name,business,salt,hash,created_ts) VALUES (?,?,?,?,?,?,?)')
    .bind(id, email, email.split('@')[0], business, 'ff', 'ff', createdTs).run();

acc('acc-old', 'amira@kiwi.test', 'Amira Boutique', NEW_FROM - 300 * DAY);
db.prepare('INSERT INTO merchant_config (merchant,features,plan,type,account_id,name,updated_ts) VALUES (?,?,?,?,?,?,?)')
  .bind('amira-boutique', '{}', 'pro', 'boutique', 'acc-old', 'Amira Boutique', Date.now()).run();
['5555', '4444'].forEach((pin, i) =>
  db.prepare('INSERT INTO staff_pins (id,merchant,pin,name,role,created_ts) VALUES (?,?,?,?,?,?)')
    .bind('pin-' + i, 'amira-boutique', pin, i ? 'Sara' : 'Amira', i ? 'vendeur_conseil' : 'proprietaire', i).run());

acc('acc-new', 'rif@kiwi.test', 'Snack Rif', NEW_FROM + DAY);
// Un code propriétaire, sinon l'écran de verrouillage barre la route au premier
// coup d'œil et on ne voit jamais le tableau de bord qu'on venait vérifier.
db.prepare('INSERT INTO staff_pins (id,merchant,pin,name,role,created_ts) VALUES (?,?,?,?,?,?)')
  .bind('pin-rif', 'snack-rif', '1234', 'Youssef', 'proprietaire', 0).run();
db.prepare('INSERT INTO operators (id,label,salt,hash,created_ts) VALUES (?,?,?,?,?)')
  .bind('op-dev', 'Opérateur local', 'ff', 'ff', Date.now()).run();

/* ── de quoi exercer les VENTES DE TEST ────────────────────────────────────
   Un deuxième établissement sur le même compte (pour vérifier que rien ne
   traverse), des ventes qui couvrent les cas difficiles, une journée déjà
   clôturée, un carnet clients et un registre d'équipe. Les cas faciles se
   testent tout seuls ; ceux-ci sont semés exprès. */
const NOW = Date.now();
/* Le café est le SECOND magasin du compte, et c'est lui qui porte Order Pro.
   Sa fiche est recopiée sur celle d'un vrai client en production : les cinq
   modules par défaut coupés, `orderpro` rallumé à la main par l'opérateur, et
   `type` laissé NULL — la console n'écrit ce champ qu'au moment où le client
   choisit son métier à l'inscription, donc un magasin ajouté ensuite n'en a
   pas. C'est la configuration exacte dans laquelle l'entrée Order Pro
   n'apparaissait pas sur la page Carte. */
db.prepare('INSERT INTO merchant_config (merchant,features,plan,type,account_id,name,updated_ts) VALUES (?,?,?,?,?,?,?)')
  .bind('amira-cafe',
        '{"terminaux":false,"conformite":false,"reservations":false,"depenses":false,"orderpro":true}',
        'pro', null, 'acc-old', 'Amira Café', NOW).run();
/* Une carte non vide : sans elle la page Carte rend son état « vide », qui n'a
   jamais eu de bouton Order Pro et masquerait le vrai symptôme. */
db.prepare('INSERT INTO menus (merchant,name,type,data,updated_ts) VALUES (?,?,?,?,?)')
  .bind('amira-cafe', 'Amira Café', 'restaurant', JSON.stringify({
    seq: 32,
    cats: [{ id: 'cat_24', name: 'Drinks', sub: [{ id: 'sub_27', name: 'Cold Drinks' }] },
           { id: 'cat_25', name: 'Shawarma', sub: [] }],
    items: [
      { id: 'it_29', name: 'Soda', price: 20, catId: 'cat_24', subId: 'sub_27', desc: '', avail: true, station: '', photo: '', video: '' },
      { id: 'it_31', name: 'Café', price: 10, catId: 'cat_24', subId: 'sub_27', desc: '', avail: true, station: '', photo: '', video: '' },
      { id: 'it_33', name: 'Shawarma poulet', price: 45, catId: 'cat_25', subId: '', desc: '', avail: true, station: '', photo: '', video: '' },
    ],
  }), NOW).run();

/* Un code patron déposé sous le SECOND magasin, pas sous celui d'inscription.
   C'est le cas qui cassait : le dashboard n'interrogeait que le magasin affiché
   et le magasin primaire, donc un code rangé ailleurs n'ouvrait rien. Il doit
   maintenant ouvrir le tableau de bord depuis n'importe lequel des deux. */
db.prepare('INSERT INTO staff_pins (id,merchant,pin,name,role,created_ts) VALUES (?,?,?,?,?,?)')
  .bind('pin-cafe', 'amira-cafe', '7777', 'Amira', 'proprietaire', 0).run();

const seedSale = (id, m, amount, method, label, ref, ts, lines) =>
  db.prepare('INSERT INTO sales (id,merchant,amount,method,label,ref,ts,lines) VALUES (?,?,?,?,?,?,?,?)')
    .bind(id, m, amount, method, label, ref, ts, lines ? JSON.stringify(lines) : null).run();

seedSale('s-onboard', 'amira-boutique', 1, 'cash', 'Test', 'T-001-A7', NOW - 2 * 3600000,
         [{ n: 'Test imprimante', q: 1, t: 1 }]);
seedSale('s-basket', 'amira-boutique', 640, 'card', 'Caftan +2 art.', 'T-014-A7', NOW - 3 * 3600000,
         [{ n: 'Caftan coton', q: 1, t: 520, c: 'Prêt-à-porter' }, { n: 'Ceinture brodée', q: 2, t: 120, c: 'Accessoires' }]);
seedSale('s-return', 'amira-boutique', 230, 'card', 'Retour · avoir AV-2031', 'T-031-A7', NOW - 4 * 3600000, null);
seedSale('s-plain', 'amira-boutique', 410, 'tap', 'Table 4', 'T-044-A7', NOW - 5 * 3600000, null);
seedSale('s-closed', 'amira-boutique', 300, 'cash', 'Vente', 'T-009-A7', NOW - DAY, null);
seedSale('s-cafe', 'amira-cafe', 88, 'cash', 'Café allongé', 'C-003-B2', NOW - 3600000, null);

const yUTC = new Date(NOW - DAY).toISOString().slice(0, 10);
db.prepare('INSERT INTO store_docs (merchant,feature,data,rev,updated_ts) VALUES (?,?,?,?,?)')
  .bind('amira-boutique', 'dayreports', JSON.stringify({
    days: { [yUTC]: { day: yUTC, cutoff: 0, gross: 300, txns: 1, closedAt: NOW - DAY + 3600000,
                      closedBy: 'Sara', closedCount: 1, refunds: { count: 1, amount: 230 } } },
  }), 1, NOW).run();

db.prepare('INSERT INTO store_docs (merchant,feature,data,rev,updated_ts) VALUES (?,?,?,?,?)')
  .bind('amira-boutique', 'team', JSON.stringify({ members: [
    { name: 'Sara Idrissi', role: 'Vendeuse', email: 'sara@amira.test' },
    { name: 'Nadia Alami', role: 'Manager', email: 'nadia@amira.test' },
  ] }), 1, NOW).run();

db.prepare('INSERT INTO clients (merchant,id,name,points,spend,deleted,updated_ts,srv_ts) VALUES (?,?,?,?,?,?,?,?)')
  .bind('amira-boutique', 'c1', 'Lalla Khadija', 1240, 1240, 0, NOW, NOW).run();

/* k6 never needs a production credential.  In load-test mode this process adds
   one deliberately synthetic merchant to the already-ephemeral SQLite DB.  The
   tenant, token and Shopify signing secret disappear when the process exits. */
let loadChannelToken = '';
let loadShopifySecret = '';
let loadShopifyLink = '';
const loadStockAccepted = new Map();
if (LOAD_TEST) {
  acc('acc-load', 'capacity@kiwi.test', 'Amira Load Test', NOW);
  db.prepare('INSERT INTO merchant_config (merchant,features,plan,type,account_id,name,updated_ts) VALUES (?,?,?,?,?,?,?)')
    .bind(LOAD_MERCHANT, '{"orderpro":true}', 'pro', 'restaurant', 'acc-load', 'Amira Load Test', NOW).run();
  db.prepare('INSERT INTO menus (merchant,name,type,data,updated_ts) VALUES (?,?,?,?,?)')
    .bind(LOAD_MERCHANT, 'Amira Load Test', 'restaurant', JSON.stringify({
      seq: 3,
      cats: [{ id: 'cat-load', name: 'Load test', sub: [] }],
      items: [{ id: 'item-load', name: 'Article synthétique', price: 25, catId: 'cat-load', avail: true }],
    }), NOW).run();
  db.prepare('INSERT INTO store_docs (merchant,feature,data,rev,updated_ts) VALUES (?,?,?,?,?)')
    .bind(LOAD_MERCHANT, 'stock', JSON.stringify({ items: [], movements: [] }), 1, NOW).run();

  const digest = async (value) => {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
  };
  const channelSecret = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
  const channelId = 'chl-load-order';
  loadChannelToken = `kwc.${channelId}.${channelSecret}`;
  await db.prepare(
    'INSERT INTO channel_links (id,merchant,channel,label,hash,status,created_ts) VALUES (?,?,?,?,?,\'active\',?)'
  ).bind(channelId, LOAD_MERCHANT, 'kiwi', 'k6 local order replay', await digest(channelSecret), NOW).run();

  loadShopifySecret = crypto.randomUUID() + crypto.randomUUID();
  loadShopifyLink = 'chl-load-shopify';
  await db.prepare(
    'INSERT INTO channel_links (id,merchant,channel,label,hash,config,status,created_ts) VALUES (?,?,?,?,?,?,\'active\',?)'
  ).bind(loadShopifyLink, LOAD_MERCHANT, 'shopify', 'k6 local Shopify replay',
    await digest(crypto.randomUUID()), JSON.stringify({ shopifySecret: loadShopifySecret, shop: 'amira-loadtest.myshopify.com' }), NOW).run();
}

const SESSIONS = {
  'amira-boutique': await lib.makeSession('acc-old', AUTH_SECRET),
  'snack-rif': await lib.makeSession('acc-new', AUTH_SECRET),
};
if (LOAD_TEST) SESSIONS[LOAD_MERCHANT] = await lib.makeSession('acc-load', AUTH_SECRET);
const OP = await lib.operatorToken(AUTH_SECRET);
const OPID = await lib.operatorIdToken(AUTH_SECRET, 'op-dev');

/* La boutique du compte neuf s'enregistre au premier chargement, comme le ferait
   le navigateur du client — ce qui déclenche les valeurs par défaut. */
await ROUTES['/api/config'].onRequestPost({
  env,
  request: new Request('https://kiwi.test/api/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: `kiwi_sess=${SESSIONS['snack-rif']}` },
    body: JSON.stringify({ type: 'fastfood' }),
  }),
});

/* KIWI_BENCH_SHOP=1 : la boutique en ligne d'amira-boutique, ouverte (module
   commerce) avec une clé de vitrine de banc, pour passer une commande comme le
   ferait un site relié et la voir arriver au tableau de bord et à la caisse :
     curl -X POST localhost:4181/api/shop/orders -H 'Authorization: Bearer <clé>' … */
let BENCH_SHOP_KEY = '';
if (process.env.KIWI_BENCH_SHOP === '1') {
  const { createHash } = await import('node:crypto');
  const secret = 'bench' + 'S'.repeat(32);
  db.prepare("UPDATE merchant_config SET features = json_set(COALESCE(features,'{}'), '$.commerce', json('true')) WHERE merchant = ?")
    .bind('amira-boutique').run();
  db.prepare("INSERT INTO channel_links (id, merchant, channel, label, hash, status, created_ts) VALUES (?, ?, 'storefront', 'banc', ?, 'active', ?)")
    .bind('chl-bench-shop', 'amira-boutique', createHash('sha256').update(secret).digest('hex'), Date.now()).run();
  BENCH_SHOP_KEY = 'kwc.chl-bench-shop.' + secret;
}

/* ── serveur ──────────────────────────────────────────────────────────────── */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.woff2': 'font/woff2',
  '.ico': 'image/x-icon', '.txt': 'text/plain' };

const server = http.createServer(async (rq, rs) => {
  const url = new URL(rq.url, 'http://localhost:' + PORT);
  const p = decodeURIComponent(url.pathname);

  /* La sortie e-mail simulée. On garde le message entier — c'est là qu'on va
     relire le lien de réinitialisation pour l'ouvrir comme le ferait le client. */
  if (p === '/__mail') {
    const chunks = [];
    for await (const c of rq) chunks.push(c);
    try { outbox.push(JSON.parse(Buffer.concat(chunks).toString())); } catch (_) {}
    rs.writeHead(200, { 'Content-Type': 'application/json' });
    return rs.end('{}');
  }
  if (p === '/__outbox') {
    rs.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return rs.end(JSON.stringify({ mail: outbox }));
  }

  /* These endpoints exist only on a loopback process explicitly started with
     KIWI_LOAD_TEST=1.  They let k6 discover throwaway credentials and verify
     invariants without ever storing or printing a production secret. */
  if (LOAD_TEST && p === '/__loadtest/config') {
    rs.writeHead(200, {
      'Content-Type': 'application/json', 'Cache-Control': 'no-store',
      'X-Kiwi-Load-Fixture': 'amira-loadtest',
    });
    return rs.end(JSON.stringify({
      merchant: LOAD_MERCHANT,
      channelToken: loadChannelToken,
      shopifyLink: loadShopifyLink,
      shopifySecret: loadShopifySecret,
      shopifyDomain: 'amira-loadtest.myshopify.com',
    }));
  }
  if (LOAD_TEST && p === '/__loadtest/stats') {
    const runId = String(url.searchParams.get('runId') || '').replace(/[^0-9]/g, '').slice(0, 24);
    if (!runId) { rs.writeHead(400, { 'Content-Type': 'application/json' }); return rs.end('{"error":"run-required"}'); }
    const orders = db._db.prepare(
      'SELECT channel, COUNT(*) AS n FROM orders WHERE merchant = ? AND ext_ref IN (?, ?) GROUP BY channel'
    ).all(LOAD_MERCHANT, `k6-channel-${runId}`, `k6-shopify-${runId}`);
    const sales = db._db.prepare(
      'SELECT COUNT(*) AS n FROM sales WHERE merchant = ? AND id LIKE ?'
    ).get(LOAD_MERCHANT, `k6-sale-${runId}-%`);
    const orderPro = db._db.prepare(
      `SELECT COUNT(*) AS n,
              COUNT(DISTINCT client_ref) AS refs,
              SUM(CASE WHEN status = 'served' THEN 1 ELSE 0 END) AS served,
              SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending
         FROM orders WHERE merchant = ? AND client_ref LIKE ?`
    ).get(LOAD_MERCHANT, `k6-orderpro-${runId}-%`);
    const stockRow = db._db.prepare(
      "SELECT data, rev FROM store_docs WHERE merchant = ? AND feature = 'stock'"
    ).get(LOAD_MERCHANT);
    let stock = { movements: [] };
    try { stock = JSON.parse(stockRow && stockRow.data || '{}'); } catch (_) {}
    const byChannel = Object.fromEntries(orders.map((row) => [row.channel || '', Number(row.n) || 0]));
    rs.writeHead(200, {
      'Content-Type': 'application/json', 'Cache-Control': 'no-store',
      'X-Kiwi-Load-Fixture': 'amira-loadtest',
    });
    return rs.end(JSON.stringify({
      merchant: LOAD_MERCHANT,
      sales: Number(sales && sales.n) || 0,
      orderProOrders: Number(orderPro && orderPro.n) || 0,
      orderProRefs: Number(orderPro && orderPro.refs) || 0,
      orderProServed: Number(orderPro && orderPro.served) || 0,
      orderProPending: Number(orderPro && orderPro.pending) || 0,
      channelOrders: byChannel.kiwi || 0,
      shopifyOrders: byChannel.shopify || 0,
      stockAccepted: loadStockAccepted.get(runId) || 0,
      stockMovements: Array.isArray(stock.movements)
        ? stock.movements.filter((movement) => String(movement && movement.id || '').startsWith(`k6-stock-${runId}-`)).length
        : 0,
      stockRev: Number(stockRow && stockRow.rev) || 0,
    }));
  }

  /* LE SERVICE WORKER, NEUTRALISÉ ICI — et seulement ici.
     Les deux pages enregistrent /kiwi-sw.js au chargement, et il sert les assets
     en « stale-while-revalidate » : sur un banc d'essai, le fichier qu'on vient
     de corriger n'arrive donc qu'au DEUXIÈME rechargement. On ne teste plus son
     code mais celui d'avant, sans le savoir — j'ai lu deux fois de suite un
     correctif « qui ne marche pas » alors que la page ne l'avait pas encore. Le
     banc renvoie donc un worker qui se désinscrit lui-même : ce qui est mesuré
     ici est toujours l'état du dépôt. La stratégie de cache réelle se vérifie en
     déploiement, pas ici. */
  if (p === '/kiwi-sw.js') {
    rs.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' });
    return rs.end("self.addEventListener('install', function () { self.skipWaiting(); });\n"
      + "self.addEventListener('activate', function (e) {\n"
      + "  e.waitUntil(caches.keys().then(function (ks) {\n"
      + "    return Promise.all(ks.map(function (k) { return caches.delete(k); }));\n"
      + "  }).then(function () { return self.registration.unregister(); }));\n"
      + '});\n');
  }

  let params = {};
  let mod = ROUTES[p];
  if (p === '/api/channel/order') mod = CHANNEL_ORDER;
  const shopifyMatch = /^\/api\/channel\/shopify\/([A-Za-z0-9-]{6,64})$/.exec(p);
  if (shopifyMatch) { mod = CHANNEL_SHOPIFY; params = { link: shopifyMatch[1] }; }
  const mediaMatch = /^\/api\/media\/(.+)$/.exec(p);
  if (mediaMatch) { mod = MEDIA_KEY; params = { key: mediaMatch[1].split('/') }; }

  if (mod) {
    const chunks = [];
    for await (const c of rq) chunks.push(c);
    // Quelle session ? ?merchant= choisit le commerçant qu'on incarne, ce qui
    // permet d'ouvrir les deux tableaux de bord côte à côte dans deux onglets.
    /* …et sur une ÉCRITURE le magasin est dans le CORPS, pas dans l'adresse.
       Sans cette ligne, tout POST repartait sur la session par défaut : un
       commerçant enregistrait ses horaires depuis son propre tableau de bord et
       le banc les rangeait chez amira-boutique. Le symptôme ressemblait trait
       pour trait à une fuite entre clients dans le produit — c'en était une,
       mais elle était ICI. Un banc qui se trompe de locataire fait condamner du
       code juste, ce qui est pire que pas de banc du tout. */
    let bodyMerchant = '';
    if (rq.method !== 'GET' && rq.method !== 'HEAD') {
      try { bodyMerchant = String(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}').merchant || ''); }
      catch (_) {}
    }
    const who = SESSIONS[url.searchParams.get('merchant')] || SESSIONS[bodyMerchant]
      || SESSIONS['amira-boutique'];
    // Le cookie opérateur va aux routes /api/admin/*, et à TOUT appel venu d'une
    // page ouverte en God mode (?op=1 dans le Referer). En production ce cookie
    // est posé sur l'origine et part avec chaque requête ; le restreindre aux
    // seules routes admin rendait /api/me « pas opérateur » sur un dashboard
    // porté, donc intestable ici. On lit le Referer parce que le paramètre est
    // sur la PAGE, pas sur l'appel d'API que la page émet.
    const opView = /[?&]op=1(?:&|$)/.test(String(rq.headers.referer || ''));
    // KIWI_DEBUG_REF=1 pour voir qui appelle quoi, et si l'appel est reconnu comme
    // venant d'une page God mode. C'est la première chose qu'on veut savoir quand
    // une vue portée répond comme une vue ordinaire.
    if (process.env.KIWI_DEBUG_REF) {
      console.log('[ref]', rq.url, '←', JSON.stringify(rq.headers.referer || null), 'opérateur=' + opView);
    }
    const cookie = `kiwi_sess=${who}`
      + ((p.startsWith('/api/admin/') || opView) ? `; kiwi_op=${OP}; kiwi_op_id=${OPID}` : '');
    const fn = mod['onRequest' + rq.method[0] + rq.method.slice(1).toLowerCase()];
    if (!fn) { rs.writeHead(405); return rs.end(); }
    try {
      const headers = new Headers();
      Object.entries(rq.headers).forEach(([key, value]) => {
        if (Array.isArray(value)) value.forEach((item) => headers.append(key, item));
        else if (value != null) headers.set(key, String(value));
      });
      headers.set('Cookie', cookie);
      /* La page du banc écrit depuis http://localhost:PORT, la fonction se croit sur https://kiwi.test :
         sans ceci, toute écriture de la console (guard › cross-origin) répondait 403 ici, et seulement ici. */
      if (headers.get('Origin') === 'http://' + rq.headers.host) headers.set('Origin', 'https://kiwi.test');
      const out = await fn({ env, request: new Request('https://kiwi.test' + rq.url, {
        method: rq.method,
        headers,
        body: (rq.method === 'GET' || rq.method === 'HEAD') ? null : Buffer.concat(chunks),
      }), params, waitUntil: (w) => { if (w && w.catch) w.catch(() => {}); } });
      if (LOAD_TEST && p === '/api/store' && rq.method === 'POST' && out.status === 200) {
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
          if (parsed.merchant === LOAD_MERCHANT && parsed.feature === 'stock') {
            const movements = parsed.data && Array.isArray(parsed.data.movements) ? parsed.data.movements : [];
            const lastId = String(movements.length && movements[movements.length - 1].id || '');
            const match = /^k6-stock-([0-9]+)-/.exec(lastId);
            if (match) loadStockAccepted.set(match[1], (loadStockAccepted.get(match[1]) || 0) + 1);
          }
        } catch (_) {}
      }
      rs.writeHead(out.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return rs.end(Buffer.from(await out.arrayBuffer()));
    } catch (e) {
      rs.writeHead(500, { 'Content-Type': 'application/json' });
      return rs.end(JSON.stringify({ error: String((e && e.message) || e) }));
    }
  }
  if (p.startsWith('/api/')) { rs.writeHead(404, { 'Content-Type': 'application/json' }); return rs.end('{}'); }

  const file = path.join(ROOT, p === '/' ? '/dashboard.html' : p);
  if (!file.startsWith(ROOT)) { rs.writeHead(403); return rs.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { rs.writeHead(404); return rs.end('Not found'); }
    rs.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store, must-revalidate' });
    rs.end(data);
  });
});

const announce = () => {
  console.log(`Kiwi · banc d'essai sur http://localhost:${PORT}`);
  console.log('  /kiwi-admin.html                    console opérateur (Live · D1)');
  console.log('  /dashboard.html                     Amira Boutique — client d’AVANT, tout allumé');
  console.log('  /dashboard.html?merchant=snack-rif  Snack Rif — client d’APRÈS, cinq modules coupés');
  console.log('  /__outbox                           les e-mails « envoyés » (liens de réinitialisation)');
  if (BENCH_SHOP_KEY) console.log('  boutique en ligne ouverte · clé de vitrine : ' + BENCH_SHOP_KEY);
  if (LOAD_TEST) console.log('  /__loadtest/config                  fixture k6 locale · amira-loadtest');
  console.log('\nLe service worker sert des fichiers en cache : première ouverture,');
  console.log('videz-le (DevTools › Application › Service Workers › Unregister).');
};

// The load-test endpoints expose ephemeral fixture credentials. Never make
// them reachable from the LAN, even if the developer's firewall is permissive.
if (LOAD_TEST) server.listen(PORT, '127.0.0.1', announce);
else server.listen(PORT, announce);
