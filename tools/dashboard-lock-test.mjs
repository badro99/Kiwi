#!/usr/bin/env node
/* Kiwi · l'écran de code du tableau de bord tient AUSSI sur le serveur.
 *
 *   node tools/dashboard-lock-test.mjs
 *
 * Jusqu'ici la porte à quatre chiffres n'était qu'un écran : une session où
 * personne n'avait tapé de code se lisait « patron », et recharger la page (ou
 * l'inactivité, qui recharge) reverrouillait l'écran sans rien dire au serveur.
 * Désormais (functions/auth/_dashboard-lock.js) :
 *   A. charger le tableau de bord verrouille la session côté serveur ; verrouillée,
 *      elle n'obtient que la porte (pin/verify, pin/face, pin/lock, /api/me) et ce
 *      que le comptoir lit (TILL_PATHS + les routes de la caisse) : le reste répond
 *      423 { error: 'locked' }. Le bon code rouvre, au palier de ce code ;
 *   B. un compte sans aucun code n'est pas touché ;
 *   C. par appareil (sid) : un autre appareil du compte n'est pas touché ;
 *   D. Face ID ne rouvre qu'au palier qu'un code a prouvé sur CE sid, et jamais
 *      sans un tel code (409 needs-code, sans effacer l'enrôlement) ;
 *   E. un opérateur garde sa console, et la session verrouillée ne le suit pas ;
 *   F. une caisse appairée ou ouverte sur la session du patron continue de vendre :
 *      toutes les routes que la caisse appelle passent une session verrouillée ;
 *   G. POST /api/pin/lock (l'app native, dont la page ne passe pas le middleware) ;
 *   H. une base sans session_locks garde le comportement d'avant ;
 *   I. un compte dont tous les codes ont disparu n'est pas enfermé dehors.
 * Tout est exécuté : vrai middleware, vraies routes, D1 node:sqlite. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import { makeSession, readSession, SESS_COOKIE, tillToken, operatorToken, operatorIdToken, faceMarkState } from '../functions/auth/_lib.js';
import { onRequest as gate } from '../functions/_middleware.js';
import { CONSOLE_PASS_HEADER, mintConsolePass } from '../functions/auth/_console-pass.js';
import { onRequestPost as pinVerify } from '../functions/api/pin/verify.js';
import { onRequestPost as faceUnlock } from '../functions/api/pin/face.js';
import { onRequestGet as storeGet } from '../functions/api/store.js';
import { sessionTier } from '../functions/auth/_session-tier.js';
import { sessionMay } from '../functions/api/_permissions.js';

let failures = 0;
function ok(label, cond, detail) {
  if (cond) { console.log('  ✓ ' + label); return; }
  failures++;
  console.log('  ✗ ' + label + (detail ? ' · ' + detail : ''));
}
console.log('■ Verrou serveur du tableau de bord (tools/dashboard-lock-test.mjs)');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = 'dashboard-lock-test-secret-32byte!';
const SHOP = 'riad-verrou';
const NEXT = 'NEXT-REACHED';
const SCHEMA = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');

function freshEnv(schema = SCHEMA) {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  return {
    sql: db,
    AUTH_SECRET: SECRET,
    DB: {
      prepare(q) {
        let args = [];
        const st = {
          bind(...a) { args = a.map((v) => (v === undefined ? null : v)); return st; },
          async first() { const r = db.prepare(q).get(...args); return r === undefined ? null : r; },
          async all() { return { results: db.prepare(q).all(...args) }; },
          async run() { const r = db.prepare(q).run(...args); return { success: true, meta: { changes: r.changes } }; },
        };
        return st;
      },
      async batch(stmts) { const out = []; for (const s of stmts) out.push(await s.run()); return out; },
    },
  };
}

/* Codes de test (fixtures), jamais ceux d'un commerçant. */
const CODES = { owner: '4821', manager: '6142', reception: '5930' };

async function shop({ codes = true, schema } = {}) {
  const env = freshEnv(schema);
  const now = Date.now();
  env.sql.prepare("INSERT INTO accounts (id,email,name,business,salt,hash,created_ts) VALUES ('acc-v','v@riad.ma','V','Riad Verrou','00','00',?)").run(now);
  env.sql.prepare("INSERT INTO merchant_config (merchant,features,plan,type,account_id,name,updated_ts) VALUES (?,'{}','pro','hotel','acc-v','Riad Verrou',?)").run(SHOP, now);
  if (codes) {
    const pin = (id, code, name, role) => env.sql.prepare('INSERT INTO staff_pins (id,merchant,pin,name,role,created_ts) VALUES (?,?,?,?,?,?)').run(id, SHOP, code, name, role, now);
    pin('p1', CODES.owner, 'Patron', 'owner');
    pin('p2', CODES.reception, 'Yassine', 'Réceptionniste');
    pin('p3', CODES.manager, 'Karim', 'manager');
  }
  env.sql.prepare('INSERT INTO store_docs (merchant,feature,data,rev,updated_ts) VALUES (?,?,?,1,?)')
    .run(SHOP, 'team', JSON.stringify({ members: [{ id: 'm1', firstName: 'Yassine', function: 'Réceptionniste', pinCode: CODES.reception, password: CODES.reception }] }), now);
  const device = async (extraCookie = '') => {
    const token = await makeSession('acc-v', SECRET);
    const sess = await readSession(token, SECRET);
    const req = (url, init = {}) => new Request('https://kiwi.test' + url, {
      ...init,
      headers: {
        cookie: `${SESS_COOKIE}=${token}` + (extraCookie ? '; ' + extraCookie : ''),
        'CF-Connecting-IP': '192.0.2.61', 'Content-Type': 'application/json', Accept: 'application/json',
        ...(init.headers || {}),
      },
    });
    req.sid = sess.sid;
    return req;
  };
  return { env, device };
}

/* Le middleware, avec un next() qui dit ce qu'il a reçu. */
async function through(env, request) {
  let seen = null;
  const res = await gate({ request, env, next: async (r) => { seen = r || request; return new Response(NEXT, { status: 200 }); } });
  const text = await res.clone().text();
  let body = null; try { body = JSON.parse(text); } catch (_) {}
  return { status: res.status, passed: text === NEXT, body, seen };
}
const page = (req, url = '/dashboard.html') => req(url, { headers: { 'Sec-Fetch-Dest': 'document', Accept: 'text/html' } });
async function load(env, req, url) { return through(env, page(req, url)); }
async function unlock(env, req, code) {
  const res = await pinVerify({ request: req('/api/pin/verify', { method: 'POST', body: JSON.stringify({ pin: code }) }), env });
  let body = null; try { body = await res.json(); } catch (_) {}
  return { status: res.status, body };
}
const locked = (r) => r.status === 423 && r.body && r.body.error === 'locked';

/* ── A · charger le tableau de bord verrouille ─────────────────────────── */
{
  const { env, device } = await shop();
  const a = await device();
  ok('avant tout chargement, le chiffre d\'affaires passe (comme avant)', (await through(env, a('/api/sales-summary?merchant=' + SHOP))).passed);

  const p = await load(env, a);
  ok('la page du tableau de bord est servie (c\'est l\'écran de code)', p.passed, JSON.stringify(p.body));
  for (const u of ['/api/sales-summary?merchant=' + SHOP, '/api/reports', '/api/pay-statements', '/api/past-sales',
    '/api/expenses/summary', '/api/permissions', '/api/day-reports', '/api/foodcost']) {
    const r = await through(env, a(u));
    ok(`verrouillée : ${u.split('?')[0]} → 423 locked`, locked(r), JSON.stringify({ s: r.status, b: r.body }));
  }
  const nav = await through(env, a('/api/sales-summary', { headers: { 'Sec-Fetch-Dest': 'document', Accept: 'text/html' } }));
  ok('verrouillée : taper l\'adresse d\'une API dans la barre ne passe pas non plus', !nav.passed && nav.status === 423, String(nav.status));
  const post = await through(env, a('/api/catalog/batch', { method: 'POST', body: '{}' }));
  ok('verrouillée : une écriture du tableau de bord → 423', locked(post), String(post.status));
  for (const u of ['/api/me', '/api/config?merchant=' + SHOP, '/api/clients', '/api/sellers?merchant=' + SHOP, '/api/stock/lookup']) {
    const r = await through(env, a(u));
    ok(`verrouillée : ${u.split('?')[0]} passe (porte ou comptoir)`, r.passed, JSON.stringify({ s: r.status, b: r.body }));
  }
  ok('verrouillée : la déconnexion reste ouverte', (await through(env, a('/auth/logout'))).passed);
  ok('verrouillée : une autre page (la caisse) se charge', (await load(env, a, '/kiwi-caisse.html')).passed);
  ok('verrouillée : le palier lu par les routes est « locked »', (await sessionTier(a('/api/me'), env)).tier === 'locked');
  ok('verrouillée : une permission demandée sans commerce est refusée', (await sessionMay(a('/api/me'), env, '', 'team.manage', true)).ok === false);
  ok('verrouillée : avec le commerce, elle se juge au rôle du comptoir (gestion d\'équipe refusée)', (await sessionMay(a('/api/me'), env, SHOP, 'team.manage', false)).ok === false);

  const team = await storeGet({ request: a('/api/store?feature=team&merchant=' + SHOP), env });
  const teamText = await team.text();
  ok('verrouillée : l\'équipe se lit sans aucun code personnel', !teamText.includes(CODES.reception), teamText.slice(0, 160));
  const comm = await through(env, a('/api/commissions?merchant=' + SHOP));
  ok('verrouillée : la paie des vendeurs (route de caisse au palier patron) ne s\'ouvre pas', !comm.passed && comm.status === 403, String(comm.status));

  const wrong = await unlock(env, a, '0000');
  ok('un mauvais code : 401, toujours verrouillée', wrong.status === 401 && locked(await through(env, a('/api/reports'))));

  const good = await unlock(env, a, CODES.owner);
  ok('le code du patron : 200 et « unlocked »', good.status === 200 && good.body && good.body.unlocked === true, JSON.stringify(good.body));
  for (const u of ['/api/sales-summary?merchant=' + SHOP, '/api/reports', '/api/foodcost', '/api/pay-statements'])
    ok(`déverrouillée (patron) : ${u.split('?')[0]} passe`, (await through(env, a(u))).passed);

  await load(env, a);
  ok('recharger la page reverrouille', locked(await through(env, a('/api/reports'))));

  await unlock(env, a, CODES.manager);
  ok('le code du gérant rouvre le chiffre d\'affaires', (await through(env, a('/api/sales-summary?merchant=' + SHOP))).passed);
  const food = await through(env, a('/api/foodcost'));
  ok('… au palier gérant seulement (les marges restent au patron)', food.status === 403 && food.body && food.body.need === 'owner', JSON.stringify(food.body));

  await load(env, a);
  await unlock(env, a, CODES.reception);
  const sales = await through(env, a('/api/sales-summary?merchant=' + SHOP));
  ok('le code de la réception rouvre, au palier réception (chiffre d\'affaires refusé 403)', sales.status === 403 && sales.body.error === 'tier', JSON.stringify(sales.body));
  ok('… et les séjours lui restent ouverts', (await through(env, a('/api/hotel/stays?merchant=' + SHOP))).passed);
}

/* ── B · un compte sans code n'est pas touché ──────────────────────────── */
{
  const { env, device } = await shop({ codes: false });
  const a = await device();
  await load(env, a);
  ok('sans aucun code : le chargement ne verrouille rien', (await through(env, a('/api/sales-summary?merchant=' + SHOP))).passed);
  ok('… le palier reste celui d\'avant (patron)', (await sessionTier(a('/api/me'), env)).tier === 'owner');
}

/* ── A2 · un rechargement relayé par le service worker verrouille aussi ─────
 * kiwi-sw.js sert les navigations par fetch(event.request) : Chrome l'envoie en
 * Sec-Fetch-Dest: empty, Sec-Fetch-Mode: navigate. Le middleware le prenait pour
 * un asset, et recharger le tableau de bord d'un navigateur déjà installé ne
 * verrouillait rien (pile locale, 5 déc.). */
{
  const { env, device } = await shop();
  const a = await device();
  const swLoad = a('/dashboard.html', { headers: { 'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Mode': 'navigate', Accept: 'text/html' } });
  const r = await through(env, swLoad);
  ok('chargement relayé par le service worker : la page est servie', r.passed);
  ok('… et la session est verrouillée', locked(await through(env, a('/api/reports'))));
  const b = await device();
  await through(env, b('/assets/kit/haptics.js?v=17', { headers: { 'Sec-Fetch-Dest': 'script', 'Sec-Fetch-Mode': 'no-cors' } }));
  await through(env, b('/kiwi-caisse.html', { headers: { 'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Mode': 'navigate', Accept: 'text/html' } }));
  ok('un asset, ou la caisse relayée par le service worker, ne verrouille rien', (await through(env, b('/api/reports'))).passed);
}

/* ── B2 · une installation interrompue n'est pas verrouillée ────────────────
 * Des codes, mais la boutique est encore « pending » sans type : /api/me la dit
 * non installée et l'assistant s'ouvre par-dessus l'écran de code. Verrouiller
 * enfermait l'assistant (423 sur ses écritures) et la page rechargeait en boucle
 * (vu sur la pile locale, 5 déc.). Le type écrit, le chargement suivant verrouille. */
{
  const { env, device } = await shop();
  env.sql.prepare("UPDATE merchant_config SET status = 'pending', type = '' WHERE merchant = ?").run(SHOP);
  const a = await device();
  await load(env, a);
  ok('installation interrompue (pending, sans type) : le chargement ne verrouille pas', (await through(env, a('/api/sales-summary?merchant=' + SHOP))).passed);
  env.sql.prepare("UPDATE merchant_config SET type = 'hotel' WHERE merchant = ?").run(SHOP);
  await load(env, a);
  ok('… une fois le type écrit (installée, même « pending »), le chargement suivant verrouille', locked(await through(env, a('/api/sales-summary?merchant=' + SHOP))));
}

/* ── C · par appareil ──────────────────────────────────────────────────── */
{
  const { env, device } = await shop();
  const desk = await device();
  const office = await device();
  await load(env, desk);
  ok('le comptoir qui a chargé la page est verrouillé', locked(await through(env, desk('/api/reports'))));
  ok('le bureau (autre appareil, même compte) n\'est pas touché', (await through(env, office('/api/reports'))).passed);
  const naked = await through(env, new Request('https://kiwi.test/api/reports', { headers: { 'CF-Connecting-IP': '192.0.2.61' } }));
  ok('sans cookie : toujours personne', !naked.passed && naked.status !== 423, String(naked.status));
}

/* ── D · Face ID : jamais au-dessus du code prouvé sur ce sid ──────────── */
{
  const { env, device } = await shop();
  const markFor = async (req, access) => (await faceMarkState(req('/api/pin/face', { method: 'POST' }), env, access)).mark;
  const face = async (req, access) => {
    const res = await faceUnlock({ request: req('/api/pin/face', { method: 'POST', body: JSON.stringify({ access, mark: await markFor(req, access) }) }), env });
    let body = null; try { body = await res.json(); } catch (_) {}
    return { status: res.status, body };
  };

  const fresh = await device();
  await load(env, fresh);
  const f0 = await face(fresh, 'owner');
  ok('Face ID sur un appareil où aucun code n\'a été tapé : 409 needs-code', f0.status === 409 && f0.body && f0.body.error === 'needs-code', JSON.stringify(f0));
  ok('… et la session reste verrouillée', locked(await through(env, fresh('/api/reports'))));

  const mgr = await device();
  await unlock(env, mgr, CODES.manager);
  await load(env, mgr);
  const f1 = await face(mgr, 'owner');
  ok('un gérant a prouvé son code ici : Face ID « patron » rouvre au palier gérant', f1.status === 200 && f1.body && f1.body.access === 'manager' && f1.body.unlocked === true, JSON.stringify(f1));
  ok('… le chiffre d\'affaires passe', (await through(env, mgr('/api/sales-summary?merchant=' + SHOP))).passed);
  ok('… les marges, non (403 palier patron)', (await through(env, mgr('/api/foodcost'))).status === 403);

  const own = await device();
  await unlock(env, own, CODES.owner);
  await load(env, own);
  const f2 = await face(own, 'manager');
  ok('le patron a prouvé son code ici : Face ID « gérant » rouvre au palier gérant', f2.status === 200 && f2.body.access === 'manager', JSON.stringify(f2));
  ok('… et ne rend pas le palier patron', (await through(env, own('/api/foodcost'))).status === 403);

  const recep = await device();
  await unlock(env, recep, CODES.reception);
  await load(env, recep);
  const f3 = await face(recep, 'manager');
  ok('réception prouvée ici : Face ID ne rouvre pas (409, le code reste à taper)', f3.status === 409, JSON.stringify(f3));
  ok('… toujours verrouillée', locked(await through(env, recep('/api/hotel/performance?merchant=' + SHOP))));

  const bad = await faceUnlock({ request: own('/api/pin/face', { method: 'POST', body: JSON.stringify({ access: 'owner', mark: 'x'.repeat(64) }) }), env });
  ok('une marque fausse : 403 (comme avant)', bad.status === 403);
}

/* ── E · l'opérateur garde sa console ──────────────────────────────────── */
{
  const { env, device } = await shop();
  env.sql.prepare("INSERT INTO operators (id,label,salt,hash,created_ts) VALUES ('op-v','Test','s','h',?)").run(Date.now());
  const opCookie = `kiwi_op=${await operatorToken(SECRET)}; kiwi_op_id=${await operatorIdToken(SECRET, 'op-v')}`;
  const a = await device(opCookie);
  await load(env, a);
  ok('session verrouillée + opérateur sans le code de cet onglet : refusée', (await through(env, a('/api/admin/overview'))).status === 403);
  const r = await through(env, a('/api/admin/overview', { headers: { [CONSOLE_PASS_HEADER]: await mintConsolePass(SECRET, 'op-v') } }));
  ok('session verrouillée + opérateur : la console passe', r.passed, JSON.stringify({ s: r.status, b: r.body }));
  ok('… et la session verrouillée ne suit pas la requête (cookie retiré)', r.seen && !String(r.seen.headers.get('cookie') || '').includes(SESS_COOKIE + '='), String(r.seen && r.seen.headers.get('cookie')));
  const own = await through(env, a('/api/reports', { headers: { 'X-Kiwi-Surface': 'dashboard' } }));
  ok('le tableau de bord du compte lui-même (en-tête de surface) reste verrouillé', locked(own), String(own.status));
}

/* ── F · la caisse continue de vendre ──────────────────────────────────── */
{
  const { env, device } = await shop();
  const till = await tillToken(SECRET, SHOP);
  const a = await device(`kiwi_till=${till}; kiwi_till_store=${SHOP}`);
  await load(env, a);
  const r = await through(env, a('/api/config?merchant=' + SHOP));
  ok('caisse appairée sur un navigateur verrouillé : ses routes passent', r.passed, JSON.stringify(r.body));

  /* Toutes les routes que la caisse peut appeler (sa page, la cuisine, chaque
     vertical du REGISTRY), en GET et en POST, avec une session verrouillée : aucune
     ne répond 423. Une route ajoutée à la caisse sans l'ajouter au comptoir
     (functions/auth/_dashboard-lock.js › COUNTER_PATHS) fait échouer ce test. */
  const routes = caisseRoutes();
  ok(`la caisse appelle ${routes.size} routes (scan de sa page, de la cuisine et du REGISTRY)`, routes.size > 40, String(routes.size));
  const b = await device();
  await load(env, b);
  /* Le verrou ne dépend pas de la méthode : une route manquée répond 423 en GET
     ET en POST. Une seule des deux, c'est une route publique d'une seule méthode
     (POST /api/sale passe avant la porte), pas un oubli. */
  const stuck = [];
  for (const route of routes) {
    let both = true;
    for (const method of ['GET', 'POST']) {
      const res = await through(env, b(route + '?merchant=' + SHOP, method === 'POST' ? { method, body: '{}' } : { method }));
      if (res.status !== 423) both = false;
    }
    if (both) stuck.push(route);
  }
  ok('aucune route de la caisse ne répond 423 à une session verrouillée', !stuck.length, stuck.join(', '));
}

/* ── G · POST /api/pin/lock (l'app native) ─────────────────────────────── */
{
  const { env, device } = await shop();
  const a = await device();
  const res = await through(env, a('/api/pin/lock', { method: 'POST', body: '{}' }));
  ok('pin/lock passe la porte (session)', res.passed, String(res.status));
  const { onRequestPost: pinLock } = await import('../functions/api/pin/lock.js');
  const out = await pinLock({ request: a('/api/pin/lock', { method: 'POST', body: '{}' }), env });
  const body = await out.json().catch(() => null);
  ok('pin/lock verrouille cette session', out.status === 200 && body && body.locked === true, JSON.stringify(body));
  ok('… le chiffre d\'affaires répond 423', locked(await through(env, a('/api/reports'))));
  const anon = await pinLock({ request: new Request('https://kiwi.test/api/pin/lock', { method: 'POST', body: '{}' }), env });
  ok('pin/lock sans session : 401', anon.status === 401, String(anon.status));
}

/* ── H · base sans session_locks : sous le minimum de production (0044,
 *     functions/_schema-version.js), rien ne s'ouvre par défaut ─────────── */
{
  /* An old base has neither the table nor its key guard (0046, a trigger ON session_locks). */
  const legacy = SCHEMA.replace(/CREATE TABLE IF NOT EXISTS session_locks[\s\S]*?\);\s*/, '')
    .replace(/CREATE TRIGGER IF NOT EXISTS \w+ BEFORE INSERT ON session_locks [^\n]*END;\n?/g, '');
  const { env, device } = await shop({ schema: legacy });
  const a = await device();
  const p = await load(env, a);
  ok('sans la table : la page se charge (l\'écran de code)', p.passed, String(p.status));
  const r = await through(env, a('/api/reports'));
  ok('… mais une route du patron ne s\'ouvre pas : 503, jamais les chiffres', !r.passed && r.status === 503, String(r.status));
  ok('… le comptoir continue de lire sa carte', (await through(env, a('/api/config?merchant=' + SHOP))).passed);
  const u = await unlock(env, a, CODES.manager);
  ok('… un bon code ne prétend pas avoir rouvert', u.status !== 200 || !(u.body && u.body.unlocked), JSON.stringify({ s: u.status, b: u.body }));
}

/* ── I · un compte dont les codes ont disparu n'est pas enfermé dehors ─── */
{
  const { env, device } = await shop();
  const a = await device();
  await load(env, a);
  env.sql.prepare('DELETE FROM staff_pins').run();
  const r = await unlock(env, a, '1234');
  ok('plus aucun code : pin/verify dit « configured: false » et rouvre', r.status === 401 && r.body && r.body.configured === false && r.body.unlocked === true, JSON.stringify(r.body));
  ok('… et la session n\'est plus verrouillée', (await through(env, a('/api/reports'))).passed);
}

function caisseRoutes() {
  const scriptsOf = (html) => [...fs.readFileSync(path.join(ROOT, html), 'utf8').matchAll(/<script[^>]*src="([^"?]+)/g)].map((m) => m[1].replace(/^\//, ''));
  const registry = [...fs.readFileSync(path.join(ROOT, 'assets/pos-dispatch.js'), 'utf8').matchAll(/file:\s*'([\w/.-]+)'/g)].map((m) => 'assets/' + m[1] + '.js');
  const seen = new Set();
  const queue = [...scriptsOf('kiwi-caisse.html'), ...scriptsOf('kiwi-cuisine.html'), ...registry];
  while (queue.length) {
    const f = queue.pop();
    if (seen.has(f) || !/\.m?js$/.test(f) || !fs.existsSync(path.join(ROOT, f))) continue;
    seen.add(f);
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of src.matchAll(/(?:import\s*(?:[^'"]*from\s*)?|import\()\s*['"]([^'"?]+)/g)) queue.push(path.normalize(path.join(path.dirname(f), m[1])));
    for (const m of src.matchAll(/['"`](\/?assets\/[\w/.-]+\.js)/g)) queue.push(m[1].replace(/^\//, ''));
  }
  const routes = new Set();
  for (const f of [...seen, 'kiwi-caisse.html', 'kiwi-cuisine.html']) {
    for (const m of fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(/['"`](\/api\/[a-zA-Z0-9_\-/]+)/g)) routes.add(m[1].replace(/\/$/, ''));
  }
  /* '/api/pair' devant '/api/pair/state' : un préfixe d'adresse, pas une route. */
  for (const r of [...routes]) if ([...routes].some((o) => o.startsWith(r + '/'))) routes.delete(r);
  return routes;
}

if (failures) { console.log(`\n✗ ${failures} échec(s)`); process.exit(1); }
console.log('\n✓ verrou serveur du tableau de bord : tenu');
