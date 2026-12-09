#!/usr/bin/env node
/* Qui peut écrire de l'argent ou du stock, et chez qui · the money and stock
 * write matrix.
 *
 * Chaque route qui écrit de l'argent ou du stock est appelée, contre le vrai
 * schéma (schema.sql dans node:sqlite), par chacun des appelants possibles :
 * le patron, une gérante qui a déverrouillé le tableau de bord avec son code,
 * une réceptionniste, l'app employé, la caisse appairée, la caisse d'une AUTRE
 * boutique, un opérateur Kiwi nommé, le patron d'un AUTRE compte, et personne.
 * Le corps de chaque appel porte déjà tout ce que la route demande d'autre
 * (un code de gérant valide, une preuve signée de gérant) : la seule question
 * posée est celle de l'appelant et du locataire. Chaque case dit « écrit » ou
 * « refusé », et un refus est vérifié en base : rien n'a bougé.
 *
 * Une case change ? Ce banc échoue, et la ligne dit pourquoi elle est ainsi.
 * Les codes à quatre chiffres et les noms ci-dessous sont des valeurs de banc,
 * inventées pour ce fichier. */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const PROBE = process.env.KIWI_PROBE === '1';

let fails = 0, checks = 0;
function ok(label, cond, detail) {
  checks++;
  if (cond) { if (!PROBE) console.log(`  \x1b[32m✓\x1b[0m ${label}`); return; }
  fails++;
  console.log(`  \x1b[31m✗\x1b[0m ${label}${detail ? `\n      ${detail}` : ''}`);
}

const lib = await imp('functions/auth/_lib.js');
const { makeSession, sessionCookie, tillToken, employeeToken, employeeCookie, operatorToken, operatorIdToken,
  managerRefundProof, managerStockProof, DEMO_MERCHANTS } = lib;
const { materialize } = await imp('functions/api/_rules-catalog.js');
const ROUTES = {
  sale: await imp('functions/api/sale.js'),
  cancel: await imp('functions/api/sale/cancel.js'),
  refund: await imp('functions/api/sale/refund.js'),
  method: await imp('functions/api/sale/method.js'),
  cash: await imp('functions/api/cash-sessions.js'),
  moves: await imp('functions/api/inventory/movements.js'),
  transfers: await imp('functions/api/stock-transfers.js'),
};

const SECRET = 'money-stock-bench-secret-0123456789';
const SHOP = 'banc-argent';
const SISTER = 'banc-argent-soeur';   // seconde boutique du MÊME compte
const OTHER = 'banc-voisin';          // la boutique d'un AUTRE compte
const MANAGER_CODE = '7401';
const SID = { manager: 'b'.repeat(32), reception: 'e'.repeat(32), locked: 'f'.repeat(32) };   // un sid est hexadécimal (_session-tier.js)
const SCHEMA_SQL = read('schema.sql');
const T0 = Date.now() - 3 * 86400000;

function catalog(stock) {
  return materialize({
    v: 1, seq: 20, removed: {},
    categories: [{ id: 'cat_1', name: 'Jeans', metaAt: T0 }],
    products: [{ id: 'prod_2', name: 'Jean banc', categoryId: 'cat_1', priceMAD: 299, metaAt: T0 }],
    variants: [{ id: 'var_3', productId: 'prod_2', colorId: 'bleu', colorFamily: 'bleu', size: '38', base: stock, baseAt: T0, metaAt: T0, barcodes: [] }],
    moves: [],
  });
}

function world(setup) {
  const sql = new DatabaseSync(':memory:');
  sql.exec(SCHEMA_SQL);
  const now = Date.now();
  const acc = sql.prepare("INSERT INTO accounts (id,email,business,salt,hash,created_ts,status) VALUES (?,?,?,?,?,?,'active')");
  acc.run('acc-banc', 'o@banc-argent.invalid', 'Banc Argent', 's', 'h', now);
  acc.run('acc-voisin', 'v@banc-voisin.invalid', 'Banc Voisin', 's', 'h', now);
  const cfg = sql.prepare("INSERT INTO merchant_config (merchant,features,plan,type,account_id,name,status,till_epoch,updated_ts) VALUES (?,?,'pro','boutique',?,?,'active',0,?)");
  cfg.run(SHOP, '{"sharedCatalog":true}', 'acc-banc', 'Banc Argent', now);
  cfg.run(SISTER, '{"sharedCatalog":true}', 'acc-banc', 'Banc Argent Sœur', now);
  cfg.run(OTHER, '{"sharedCatalog":true}', 'acc-voisin', 'Banc Voisin', now);
  const pin = sql.prepare('INSERT INTO staff_pins (id, merchant, pin, name, role, created_ts) VALUES (?,?,?,?,?,?)');
  pin.run('pin-sara', SHOP, MANAGER_CODE, 'Sara Alaoui', 'Manager', now);
  pin.run('pin-rim', SHOP, '7402', 'Rim Bennani', 'Réception', now + 1);
  const team = JSON.stringify({ members: [
    { id: 'm-sara', firstName: 'Sara', lastName: 'Alaoui', function: 'Manager' },
    { id: 'm-rim', firstName: 'Rim', lastName: 'Bennani', function: 'Réception' },
    { id: 'm-lina', firstName: 'Lina', lastName: 'Saidi', function: 'Caissière' },
  ], hours: {}, shifts: {} });
  sql.prepare('INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?,?,?,?,?)').run(SHOP, 'team', team, 1, now);
  const tier = sql.prepare('INSERT INTO session_tiers (sid, account_id, tier, staff_id, updated_ts) VALUES (?,?,?,?,?)');
  tier.run(SID.manager, 'acc-banc', 'manager', 'pin-sara', now);
  tier.run(SID.reception, 'acc-banc', 'reception', 'pin-rim', now);
  sql.prepare('INSERT INTO session_locks (sid, account_id, locked_ts) VALUES (?,?,?)').run(SID.locked, 'acc-banc', now);
  sql.prepare("INSERT INTO operators (id,label,salt,hash,created_ts) VALUES ('op-banc','Banc','s','h',1)").run();
  const sale = sql.prepare("INSERT INTO sales (id, merchant, amount, amount_cents, method, ts) VALUES (?,?,?,?,'cash',?)");
  sale.run('sale-banc-1', SHOP, 50, 5000, now - 60000);
  sale.run('sale-voisin-1', OTHER, 50, 5000, now - 60000);
  const cat = sql.prepare('INSERT INTO catalogs (merchant,data,rev,updated_ts) VALUES (?,?,?,?)');
  cat.run(SHOP, JSON.stringify(catalog(7)), 3, now);
  cat.run(SISTER, JSON.stringify(catalog(2)), 3, now);
  if (setup) setup(sql, now);
  const DB = {
    prepare(query) {
      const statement = sql.prepare(query);
      const bound = (args = []) => ({
        first: async () => statement.get(...args) || null,
        all: async () => ({ results: statement.all(...args) }),
        run: async () => { const r = statement.run(...args); return { success: true, meta: { changes: r.changes } }; },
        runSync: () => { const r = statement.run(...args); return { success: true, meta: { changes: r.changes } }; },
      });
      return { ...bound(), bind: (...args) => bound(args) };
    },
    batch: async (statements) => {
      sql.exec('BEGIN IMMEDIATE');
      try { const out = statements.map((s) => s.runSync()); sql.exec('COMMIT'); return out; }
      catch (error) { sql.exec('ROLLBACK'); throw error; }
    },
  };
  return { sql, env: { DB, AUTH_SECRET: SECRET } };
}

const COOKIES = {
  owner: sessionCookie(await makeSession('acc-banc', SECRET)),
  manager: sessionCookie(await makeSession('acc-banc', SECRET, 0, SID.manager)),
  reception: sessionCookie(await makeSession('acc-banc', SECRET, 0, SID.reception)),
  locked: sessionCookie(await makeSession('acc-banc', SECRET, 0, SID.locked)),
  employee: employeeCookie(await employeeToken(SECRET, { merchant: SHOP, staffId: 'm-lina' })),
  till: `kiwi_till=${await tillToken(SECRET, SHOP)}`,
  sisterTill: `kiwi_till=${await tillToken(SECRET, SISTER)}`,
  otherTill: `kiwi_till=${await tillToken(SECRET, OTHER)}`,
  operator: `kiwi_op=${await operatorToken(SECRET)}; kiwi_op_id=${await operatorIdToken(SECRET, 'op-banc')}`,
  neighbour: sessionCookie(await makeSession('acc-voisin', SECRET)),
  nobody: '',
};
const ACTORS = Object.keys(COOKIES);
const req = (url, cookie, body) => new Request('https://kiwi.test' + url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.8', ...(cookie ? { Cookie: cookie } : {}) },
  body: JSON.stringify(body),
});
const manager = { staffId: 'pin-sara', staffName: 'Sara Alaoui', staffRole: 'Manager' };

/* Une route : son appel, et ce qui prouve en base qu'elle a écrit. */
const CASES = {
  'vente (POST /api/sale)': {
    call: (w, c) => ROUTES.sale.onRequestPost({ env: w.env, request: req('/api/sale', c, { id: 'banc-sale-new', merchant: SHOP, amountCents: 1500, method: 'cash' }), waitUntil() {} }),
    wrote: (w) => !!w.sql.prepare("SELECT 1 FROM sales WHERE id = 'banc-sale-new' AND merchant = ?").get(SHOP),
    elsewhere: (w) => (w.sql.prepare("SELECT merchant FROM sales WHERE id = 'banc-sale-new' AND merchant <> ?").get(SHOP) || {}).merchant || '',
  },
  'annulation au comptoir (code du gérant)': {
    call: (w, c) => ROUTES.cancel.onRequestPost({ env: w.env, request: req('/api/sale/cancel', c, { merchant: SHOP, id: 'sale-banc-1', source: 'cashier', pin: MANAGER_CODE }) }),
    wrote: (w) => !!w.sql.prepare("SELECT void_ts FROM sales WHERE id = 'sale-banc-1'").get().void_ts,
  },
  'annulation depuis le tableau de bord': {
    call: (w, c) => ROUTES.cancel.onRequestPost({ env: w.env, request: req('/api/sale/cancel', c, { merchant: SHOP, id: 'sale-banc-1', source: 'dashboard' }) }),
    wrote: (w) => !!w.sql.prepare("SELECT void_ts FROM sales WHERE id = 'sale-banc-1'").get().void_ts,
  },
  'remboursement (preuve signée du gérant)': {
    call: async (w, c) => {
      const approval = await managerRefundProof(SECRET, { merchant: SHOP, ...manager, refundId: 'banc-refund-1', originalSaleId: 'sale-banc-1', amountCents: 1000, refundMethod: 'cash' });
      return ROUTES.refund.onRequestPost({ env: w.env, request: req('/api/sale/refund', c, { merchant: SHOP, id: 'banc-refund-1', originalSaleId: 'sale-banc-1', amountCents: 1000, refundMethod: 'cash', approval }) });
    },
    wrote: (w) => !!w.sql.prepare("SELECT 1 FROM sales WHERE id = 'banc-refund-1'").get(),
  },
  'moyen de paiement corrigé au comptoir (code du gérant)': {
    call: (w, c) => ROUTES.method.onRequestPost({ env: w.env, request: req('/api/sale/method', c, { merchant: SHOP, id: 'sale-banc-1', method: 'card', source: 'cashier', pin: MANAGER_CODE }) }),
    wrote: (w) => w.sql.prepare("SELECT method FROM sales WHERE id = 'sale-banc-1'").get().method === 'card',
  },
  'moyen de paiement corrigé depuis le tableau de bord': {
    call: (w, c) => ROUTES.method.onRequestPost({ env: w.env, request: req('/api/sale/method', c, { merchant: SHOP, id: 'sale-banc-1', method: 'card', source: 'dashboard' }) }),
    wrote: (w) => w.sql.prepare("SELECT method FROM sales WHERE id = 'sale-banc-1'").get().method === 'card',
  },
  'entrée et sortie de caisse (ouverture du tiroir)': {
    call: (w, c) => ROUTES.cash.onRequestPost({ env: w.env, request: req('/api/cash-sessions', c, {
      merchant: SHOP, terminalId: 'poste-banc', sessionId: 'session-banc', id: 'evt-banc-open', eventType: 'open',
      expectedCents: 10000, openedAt: Date.now() - 1000, occurredAt: Date.now() - 1000, actorId: 'm-lina' }), waitUntil() {} }),
    wrote: (w) => !!w.sql.prepare("SELECT 1 FROM cash_session_events WHERE id = 'evt-banc-open'").get(),
  },
  'mouvement de stock d’une vente': {
    call: (w, c) => ROUTES.moves.onRequestPost({ env: w.env, request: req('/api/inventory/movements', c, { merchant: SHOP, movement: { id: 'mv-banc-sale', itemId: 'it-banc', reason: 'sale', qty: -1 } }) }),
    wrote: (w) => !!w.sql.prepare("SELECT 1 FROM inventory_movements WHERE id = 'mv-banc-sale'").get(),
  },
  'mouvement de stock à la main (perte)': {
    call: (w, c) => ROUTES.moves.onRequestPost({ env: w.env, request: req('/api/inventory/movements', c, { merchant: SHOP, movement: { id: 'mv-banc-loss', itemId: 'it-banc', reason: 'loss', qty: -1 } }) }),
    wrote: (w) => !!w.sql.prepare("SELECT 1 FROM inventory_movements WHERE id = 'mv-banc-loss'").get(),
  },
  'mouvement à la main avec la preuve signée du gérant': {
    call: async (w, c) => {
      const approval = await managerStockProof(SECRET, { merchant: SHOP, ...manager, movementIds: ['mv-banc-proof'] });
      return ROUTES.moves.onRequestPost({ env: w.env, request: req('/api/inventory/movements', c, { merchant: SHOP, approval, movement: { id: 'mv-banc-proof', itemId: 'it-banc', reason: 'loss', qty: -1 } }) });
    },
    wrote: (w) => !!w.sql.prepare("SELECT 1 FROM inventory_movements WHERE id = 'mv-banc-proof'").get(),
  },
  'transfert entre boutiques du compte': {
    call: (w, c) => ROUTES.transfers.onRequestPost({ env: w.env, request: req('/api/stock-transfers', c, { merchant: SHOP, action: 'send', to: SISTER, ref: 'banc-1', lines: [{ vid: 'var_3', qty: 1 }] }), waitUntil() {} }),
    wrote: (w) => /banc-1|en-route/.test(String((w.sql.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature LIKE '%transfer%'").get(SHOP) || {}).data || '')),
  },
};

/* Ce qui ne doit pas bouger quand une écriture est refusée. */
const FINGERPRINT = [
  'SELECT id, merchant, amount_cents, method, void_ts FROM sales ORDER BY id',
  'SELECT COUNT(*) AS n FROM sale_audit', 'SELECT COUNT(*) AS n FROM inventory_movements',
  'SELECT COUNT(*) AS n FROM cash_session_events', 'SELECT COUNT(*) AS n FROM store_credit_events',
  'SELECT merchant, feature, rev FROM store_docs ORDER BY merchant, feature', 'SELECT merchant, rev, data FROM catalogs ORDER BY merchant',
];
const fingerprint = (w) => JSON.stringify(FINGERPRINT.map((q) => w.sql.prepare(q).all()));

async function probe(name, actor, setup) {
  const w = world(setup);
  const before = fingerprint(w);
  const res = await CASES[name].call(w, COOKIES[actor]);
  let body = '';
  try { body = JSON.stringify(await res.json()).slice(0, 120); } catch (_) {}
  return { wrote: CASES[name].wrote(w), elsewhere: CASES[name].elsewhere ? CASES[name].elsewhere(w) : '', untouched: fingerprint(w) === before, status: res.status, body };
}

if (PROBE) {
  for (const name of Object.keys(CASES)) {
    console.log(`\n${name}`);
    for (const actor of ACTORS) {
      const r = await probe(name, actor);
      console.log(`  ${actor.padEnd(10)} ${r.wrote ? 'ÉCRIT  ' : 'refusé '} ${r.status} ${r.elsewhere ? '[écrit chez ' + r.elsewhere + '] ' : ''}${r.body}`);
    }
  }
  process.exit(0);
}

/* ── La matrice ─────────────────────────────────────────────────────────────
 * Pour chaque route, les appelants qui ÉCRIVENT ; tous les autres sont refusés
 * (4xx) et la base n'a pas bougé. Pourquoi chaque ligne est ainsi :
 *   · la caisse tourne aussi sur l'appareil connecté du patron : une session du
 *     compte, verrouillée ou à n'importe quel palier, est le comptoir. Elle
 *     encaisse, et elle annule ou corrige un paiement AU COMPTOIR avec le code
 *     d'un responsable, comme la caisse appairée ;
 *   · depuis le TABLEAU DE BORD, annuler ou corriger un paiement est un geste de
 *     gestion : le patron, une gérante, un opérateur nommé. Ni un tableau de bord
 *     verrouillé (ce n'est que le comptoir), ni le palier réception
 *     (functions/api/_permissions.js › dashboardMay) ;
 *   · une sortie de stock à la main (perte, casse, offert) sans preuve : le patron,
 *     une gérante, un opérateur. Avec la preuve signée d'un responsable : tout
 *     appareil de la boutique ;
 *   · le tiroir-caisse : la caisse appairée et son poste seulement ;
 *   · l'app employé hors service, une autre caisse (même compte ou non), le patron
 *     d'un autre compte et l'inconnu : rien, nulle part. Une vente qui nomme une
 *     boutique ne retombe jamais dans celle du compte qui l'envoie. */
const COUNTER = ['owner', 'manager', 'reception', 'locked', 'till', 'operator'];
const MANAGEMENT = ['owner', 'manager', 'operator'];
const EXPECT = {
  'vente (POST /api/sale)': COUNTER,
  'annulation au comptoir (code du gérant)': COUNTER,
  'annulation depuis le tableau de bord': MANAGEMENT,
  'remboursement (preuve signée du gérant)': COUNTER,
  'moyen de paiement corrigé au comptoir (code du gérant)': COUNTER,
  'moyen de paiement corrigé depuis le tableau de bord': MANAGEMENT,
  'entrée et sortie de caisse (ouverture du tiroir)': ['till'],
  'mouvement de stock d’une vente': COUNTER,
  'mouvement de stock à la main (perte)': MANAGEMENT,
  'mouvement à la main avec la preuve signée du gérant': COUNTER,
  'transfert entre boutiques du compte': COUNTER,
};
ok('chaque route du banc a sa ligne attendue', Object.keys(EXPECT).sort().join('|') === Object.keys(CASES).sort().join('|'));
ok('les boutiques du banc ne sont pas des slugs de démo (sinon tout passe)', !DEMO_MERCHANTS[SHOP] && !DEMO_MERCHANTS[SISTER] && !DEMO_MERCHANTS[OTHER]);

for (const [name, writers] of Object.entries(EXPECT)) {
  console.log(`\n\x1b[1m${name}\x1b[0m`);
  for (const actor of ACTORS) {
    const r = await probe(name, actor);
    const allowed = writers.includes(actor);
    if (allowed) ok(`${actor} écrit`, r.wrote && r.status < 300, `${r.status} ${r.body}`);
    else ok(`${actor} est refusé et rien n’a bougé`, !r.wrote && !r.elsewhere && r.untouched && r.status >= 400,
      `${r.status} ${r.elsewhere ? '[écrit chez ' + r.elsewhere + '] ' : ''}${r.body}`);
  }
}

/* Les droits que le patron a configurés restent la loi, dans les deux sens. */
console.log('\n\x1b[1mdroits configurés par le patron\x1b[0m');
const configured = (rows) => (sql, now) => {
  sql.prepare('INSERT INTO staff_permission_settings (merchant, activated_ts, updated_ts) VALUES (?,?,?)').run(SHOP, now, now);
  const put = sql.prepare('INSERT INTO staff_permissions (merchant, staff_key, preset, grants, denies, name, updated_ts) VALUES (?,?,?,?,?,?,?)');
  for (const r of rows) put.run(SHOP, r.key, r.preset, JSON.stringify(r.grants || []), JSON.stringify(r.denies || []), r.name, now);
};
const saraDenied = configured([{ key: 'm-sara', preset: 'manager', denies: ['sales.cancel', 'stock.adjust'], name: 'Sara Alaoui' }]);
const rimGranted = configured([{ key: 'm-rim', preset: 'cashier', grants: ['sales.cancel', 'stock.adjust'], name: 'Rim Bennani' }]);
let r = await probe('annulation depuis le tableau de bord', 'manager', saraDenied);
ok('une gérante privée d’« annuler une vente » n’annule pas depuis le tableau de bord', !r.wrote && r.untouched && r.status === 403, `${r.status} ${r.body}`);
r = await probe('mouvement de stock à la main (perte)', 'manager', saraDenied);
ok('…ni ne sort du stock sans preuve', !r.wrote && r.untouched && r.status === 403, `${r.status} ${r.body}`);
r = await probe('annulation depuis le tableau de bord', 'owner', saraDenied);
ok('le patron, lui, annule toujours', r.wrote, `${r.status} ${r.body}`);
r = await probe('annulation depuis le tableau de bord', 'reception', rimGranted);
ok('la réception à qui le patron a DONNÉ « annuler une vente » annule depuis le tableau de bord', r.wrote, `${r.status} ${r.body}`);
r = await probe('mouvement de stock à la main (perte)', 'reception', rimGranted);
ok('…et sort du stock si le patron lui a donné « corriger le stock »', r.wrote, `${r.status} ${r.body}`);
r = await probe('annulation depuis le tableau de bord', 'reception', configured([{ key: 'm-rim', preset: 'cashier', name: 'Rim Bennani' }]));
ok('sans ce droit, le préréglage caisse de la réception n’annule pas', !r.wrote && r.untouched && r.status === 403, `${r.status} ${r.body}`);

console.log(fails
  ? `\x1b[31m✗ money and stock access: ${fails} of ${checks} checks failed\x1b[0m`
  : `\x1b[32m✓ money and stock access: ${checks} checks (${Object.keys(CASES).length} routes × ${ACTORS.length} callers, refusals leave the books untouched, owner-configured rights)\x1b[0m`);
process.exit(fails ? 1 : 0);
