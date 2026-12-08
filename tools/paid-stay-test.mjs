#!/usr/bin/env node
/* tools/paid-stay-test.mjs · « Table réglée, clients encore à table »
 * (God mode › tableStaysPaid, Browse 5 déc. 2026).
 *
 * Ce banc tient :
 *   1. le défaut : éteint partout, allumé pour Browse seulement, et un réglage
 *      écrit dans God mode (true ou false) qui l'emporte toujours ;
 *   2. la même règle aux quatre endroits qui la lisent : le serveur
 *      (functions/api/_paid-stay.js), la caisse (assets/caisse/paid-stay.js),
 *      le téléphone serveur (store.tablesStayPaid de functions/api/employee.js)
 *      et l'interrupteur de kiwi-admin.html ;
 *   3. le filet des trente minutes appliqué à la lecture du plan ;
 *   4. le vrai settleServiceTable sur une base SQLite construite depuis
 *      schema.sql : un paiement laisse « Réglée » avec ses couverts quand
 *      l'option est allumée, libère comme avant quand elle est éteinte, et une
 *      visite vide close sans paiement libère toujours.
 *
 *   node tools/paid-stay-test.mjs
 */
import adminConsoleSource from './admin-console-test-source.cjs'; // kiwi-admin.html with its assets/admin/ code back in place
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import serveurSource from './serveur-source.cjs';

import { paidStayOn, expirePaidStates, PAID_STAY_MS } from '../functions/api/_paid-stay.js';
import { settleServiceTable } from '../functions/api/service/events.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

let failures = 0;
function check(label, condition, detail) {
  if (condition) { console.log(`  ✓ ${label}`); return; }
  failures++;
  console.log(`  ✗ ${label}${detail ? `\n      ${detail}` : ''}`);
}

/* ── 1. Le défaut ──────────────────────────────────────────────────────────── */
console.log('défaut et réglage God mode');
const CASES = [
  [{}, 'browse', true],
  [{}, ' Browse ', true],
  [{}, 'amira-cafe', false],
  [{}, '', false],
  [{ tableStaysPaid: false }, 'browse', false],
  [{ tableStaysPaid: true }, 'amira-cafe', true],
  [{ tableStaysPaid: 'yes' }, 'amira-cafe', false],
  [null, 'browse', true],
];
CASES.forEach(([f, m, want]) => check(`serveur : ${JSON.stringify(f)} · « ${m} » → ${want}`, paidStayOn(f, m) === want));

/* ── 2. La même règle partout ──────────────────────────────────────────────── */
console.log('caisse, téléphone et God mode disent la même chose');
['assets/caisse/paid-stay.js', 'assets/serveur-paid-stay.js'].forEach((f) => {
  let err = '';
  try { new vm.Script(read(f), { filename: f }); } catch (e) { err = e.message; }
  check(`${f} se charge sans erreur de syntaxe`, !err, err);
});
const caisseSrc = read('assets/caisse/paid-stay.js');
function caisseRule(features, merchant) {
  const ctx = {
    window: { KiwiConfig: { features: features || {} } },
    currentMerchantSlug: () => merchant,
    setInterval: () => 0,
  };
  ctx.window.__kiwiPaidStaySweep = 1;   // pas de minuterie dans le banc
  vm.createContext(ctx);
  vm.runInContext(caisseSrc, ctx);
  return vm.runInContext('paidStayOn()', ctx);
}
CASES.forEach(([f, m, want]) => check(`caisse : ${JSON.stringify(f)} · « ${m} » → ${want}`, caisseRule(f, m) === want));

const employeeSrc = read('functions/api/employee.js');
check('téléphone : /api/employee donne store.tablesStayPaid par la règle du serveur',
  /tablesStayPaid:\s*tablesStayPaidOn\(cfg, merchant\)/.test(employeeSrc)
  && /function tablesStayPaidOn\(cfg, merchant\)[\s\S]{0,200}paidStayOn\(/.test(employeeSrc));
const phoneSrc = read(serveurSource.fileOf('renderServiceClients'));
/* Étape 5 du rework : le paiement entier et la dernière part d'un partage
   passent par svReleasePaidTable, seul lecteur de la règle. */
check('téléphone : le paiement lit store.tablesStayPaid === true, rien d’autre, à un seul endroit',
  (phoneSrc.match(/liveEmployeeState\?\.store\?\.tablesStayPaid === true/g) || []).length === 1
  && (phoneSrc.match(/svReleasePaidTable\(/g) || []).length === 3);
check('téléphone : la bundle serveur porte les mêmes parties',
  serveurSource.bundlesMatch());

const admin = adminConsoleSource();
const modLine = (admin.match(/\{ key:'tableStaysPaid'[^\n]*/) || [''])[0];
check('God mode : interrupteur tableStaysPaid, éteint par défaut', /off:true/.test(modLine), modLine);
check('God mode : allumé par défaut pour Browse, la même liste que le serveur',
  /onForMerchants:\['browse'\]/.test(modLine));
const featStateSrc = (admin.match(/function featState\(feats, mod, type, merchant\)\{[\s\S]*?\n  \}/) || [''])[0];
let adminState = null;
try { adminState = new Function(featStateSrc + '; return featState;')(); } catch (e) { adminState = null; }
check('God mode : featState se charge', typeof adminState === 'function');
if (adminState) {
  const mod = { key: 'tableStaysPaid', off: true, onForMerchants: ['browse'] };
  CASES.filter(([f]) => !f || typeof f.tableStaysPaid !== 'string').forEach(([f, m, want]) => {
    const st = adminState(f || {}, mod, 'restaurant', String(m).trim());
    check(`God mode : ${JSON.stringify(f)} · « ${m} » affiche ${want ? 'Activé' : 'Désactivé'}`, !!st.on === want, JSON.stringify(st));
  });
  check('God mode : une autre option éteinte reste éteinte pour Browse',
    !adminState({}, { key: 'x', off: true }, 'restaurant', 'browse').on);
}

/* ── 3. Le filet des trente minutes ────────────────────────────────────────── */
console.log('filet des trente minutes');
const now = 1_800_000_000_000;
const states = {
  '4': { table: '4', status: 'khlass', covers: 3, ts: now - PAID_STAY_MS - 1 },
  '5': { table: '5', status: 'khlass', covers: 2, ts: now - PAID_STAY_MS + 60_000 },
  '6': { table: '6', status: 'ka-yaklo', covers: 4, ts: now - 3 * PAID_STAY_MS },
};
const out = expirePaidStates(states, now);
check('réglée depuis plus de 30 min : se lit libre, sans couverts', out['4'].status === 'khawya' && out['4'].covers === 0, JSON.stringify(out['4']));
check('réglée depuis plus de 30 min : horodatage avancé de 30 min (plus récent que la copie des appareils)', out['4'].ts === states['4'].ts + PAID_STAY_MS);
check('réglée depuis 29 min : reste réglée', out['5'] === states['5']);
check('une table occupée n’est jamais touchée', out['6'] === states['6']);
check('le document lu n’est pas modifié', states['4'].status === 'khlass');
check('entrée vide ou absente : objet vide', JSON.stringify(expirePaidStates(null, now)) === '{}');

/* ── 4. Le vrai settleServiceTable ─────────────────────────────────────────── */
console.log('settleServiceTable sur schema.sql');
function makeEnv() {
  const db = new DatabaseSync(':memory:');
  db.exec(read('schema.sql'));
  const DB = {
    prepare(query) {
      let args = [];
      const st = {
        bind(...a) { args = a.map((v) => (v === undefined ? null : v)); return st; },
        first() { const r = db.prepare(query).get(...args); return r === undefined ? null : r; },
        all() { return { results: db.prepare(query).all(...args) }; },
        run() { const r = db.prepare(query).run(...args); return { meta: { changes: Number(r.changes) } }; },
      };
      return st;
    },
    batch: async (list) => Promise.all(list.map((s) => s.run())),
  };
  return { db, env: { DB } };
}
function seed(db, merchant, features) {
  const put = (feature, data) => db.prepare('INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)')
    .run(merchant, feature, JSON.stringify(data), Date.now());
  put('floorplan', { tables: [{ id: 't7', num: 7, seats: 4 }] });
  put('service-events', { events: [], states: { '7': { table: '7', status: 'bgha-ykhlass', covers: 3, ts: Date.now() - 5000, source: 'employee' } } });
  if (features) db.prepare('INSERT INTO merchant_config (merchant, features, updated_ts) VALUES (?, ?, ?)').run(merchant, JSON.stringify(features), Date.now());
}
async function settled(merchant, features, opts) {
  const { db, env } = makeEnv();
  seed(db, merchant, features);
  const res = await settleServiceTable(env, merchant, '7', null, opts);
  const row = db.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'service-events'").get(merchant);
  return { res, state: JSON.parse(row.data).states['7'] };
}

let r = await settled('browse', null, { paid: true });
check('Browse, payé : la table reste « Réglée »', r.res.ok && r.state.status === 'khlass', JSON.stringify(r));
check('Browse, payé : les couverts restent', r.state.covers === 3, JSON.stringify(r.state));
r = await settled('browse', null, {});
check('Browse, visite vide close sans paiement : libre', r.res.ok && r.state.status === 'khawya' && r.state.covers === 0, JSON.stringify(r));
r = await settled('browse', { tableStaysPaid: false }, { paid: true });
check('Browse éteint dans God mode : libre comme avant', r.res.ok && r.state.status === 'khawya' && r.state.covers === 0, JSON.stringify(r));
r = await settled('amira-cafe', null, { paid: true });
check('autre commerce, défaut : libre comme avant', r.res.ok && r.state.status === 'khawya', JSON.stringify(r));
r = await settled('amira-cafe', { tableStaysPaid: true }, { paid: true });
check('autre commerce allumé dans God mode : « Réglée »', r.res.ok && r.state.status === 'khlass' && r.state.covers === 3, JSON.stringify(r));

check('/api/sale passe { paid: true } au règlement du plan',
  /settleServiceTable\(env, merchant, settledTable, serviceSession, \{ paid: true \}\)/.test(read('functions/api/sale.js')));
check('le sondage des visites vides ne passe pas paid',
  !/paid:\s*true/.test(read('functions/api/order/_queue-poll.js')));

if (failures) { console.log(`\npaid-stay: ${failures} échec(s)`); process.exit(1); }
console.log('\npaid-stay: tout passe');
