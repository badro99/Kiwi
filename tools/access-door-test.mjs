#!/usr/bin/env node
/* La porte des codes (functions/api/_access.js) · one door for credentials.
 *
 * L'effacement des codes de Mabs (7 déc. 2026) est venu de deux routes qui
 * répondaient différemment à « qui peut lire les codes » et « qui peut les
 * publier ». Ce banc tient les deux moitiés de la réponse :
 *
 *   1. L'INVENTAIRE. Chaque fichier sous functions/ qui touche un code du
 *      personnel ou un document qui en porte est soit une route qui passe par la
 *      porte (elle importe _access.js et l'appelle), soit un vérificateur ou une
 *      primitive interne déclarée ci-dessous avec sa raison, dont les appelants
 *      passent eux-mêmes par la porte. Un nouveau fichier qui touche un code sans
 *      passer par la porte fait échouer ce banc : il faut l'y faire passer, ou le
 *      déclarer ici avec la raison pour laquelle il n'en a pas besoin.
 *   2. LA MATRICE. Pour chaque appelant (patron, gérant chez lui, gérant chez la
 *      boutique sœur, gérant privé de « Gérer l'équipe », réception, caisse,
 *      employé, opérateur nommé, autre compte, inconnu), contre les vraies
 *      routes : lire les codes (/api/store), réécrire l'équipe (/api/store), et
 *      publier des codes (/api/config, ou /api/admin/roster pour l'opérateur)
 *      donnent LA MÊME réponse. Qui ne lit pas n'écrit pas.
 *
 * Les codes à quatre chiffres ci-dessous sont des valeurs de banc, inventées
 * pour ce fichier ; ils ne correspondent à aucun commerçant. */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

let fails = 0, checks = 0;
function ok(label, cond, detail) {
  checks++;
  if (cond) { console.log(`  \x1b[32m✓\x1b[0m ${label}`); return; }
  fails++;
  console.log(`  \x1b[31m✗\x1b[0m ${label}${detail ? `\n      ${detail}` : ''}`);
}

/* ── 1 · L'inventaire ──────────────────────────────────────────────────────── */
console.log('\n\x1b[1mLa porte des codes · inventaire\x1b[0m');

function walk(dir) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = path.posix.join(dir, e.name);
    return e.isDirectory() ? walk(rel) : (e.name.endsWith('.js') ? [rel] : []);
  });
}
const FILES = walk('functions');

/* Ce qui fait d'un fichier un fichier « à codes » : une primitive de code, une
 * écriture SQL sur staff_pins, la lecture de la colonne `pin`, un champ de code
 * d'un membre, ou le miroir de connexion de l'app employé. */
const SIGNALS = [
  /\b(?:codeDocument|revealCodes|publishStaffCredentials|changeCode|pinHashes|sealMerchantStaff|hashStaffCode|withExistingTeam|rotateStaffRow|matchingStaffCodes|accountStaffCodes)\s*\(/,
  /(?:INSERT\s+(?:OR\s+\w+\s+)?INTO|UPDATE|DELETE\s+FROM)\s+staff_pins\b/i,
  /SELECT\s+(?:\*|[^'"`;]*\bpin\b)[^'"`;]*FROM\s+staff_pins\b/i,
  /\bpinCode\b/,
  /['"]employee-access['"]/,
];
const touches = (src) => SIGNALS.some((re) => re.test(src));

/* Les routes qui demandent à la porte. */
const DOOR_CALL = /\b(?:holdsDoc|mayReadCodes|mayWriteCodes|codeWriteRefusal|operatorCodeDesk)\s*\(/;
const DOOR_IMPORT = /from\s+['"](?:\.\.?\/)+(?:api\/)?_access\.js['"]/;
const DOOR_ROUTES = [
  'functions/api/store.js',            // GET/POST d'un document fermé : holdsDoc (editsRoster)
  'functions/api/config.js',           // POST pins : codeWriteRefusal
  'functions/api/permissions.js',      // owner-row-remove : codeWriteRefusal
  'functions/api/admin/pins.js',       // console : operatorCodeDesk
  'functions/api/admin/roster.js',     // vue opérateur : operatorCodeDesk + codeWriteRefusal
  'functions/api/admin/codes/seal.js', // scellement : operatorCodeDesk
];
/* Les vérificateurs et les primitives : ils manipulent un code côté serveur et
 * n'en rendent jamais un. Chacun dit pourquoi il n'a pas besoin de la porte, et
 * quand il n'est atteint que par une route, laquelle (`only`). */
const INTERNAL = {
  'functions/api/_access.js': 'la porte elle-même',
  'functions/auth/_lib.js': 'les trois vérificateurs (verifyStaffPin, verifyAccountPin, findEmployeeCredential) : comparent côté serveur, rendent une identité',
  'functions/auth/_staff-codes.js': 'scellement et descellement des codes (primitives)',
  'functions/auth/_dashboard-door.js': 'vérifie un code qui ouvre le tableau de bord, rend un palier',
  'functions/api/_rules-staff-credential.js': 'forme d’un membre (code canonique), règle partagée',
  'functions/api/_team-fields.js': 'rend à une fiche les champs qu’elle n’a pas reçus ; nomme les codes pour ne jamais les toucher',
  'functions/api/_employee-auth.js': 'révisions de connexion de l’app employé, écrites dans le batch de la publication',
  'functions/api/_staff-publication.js': 'LA publication : n’est appelée que derrière la porte (voir callers)',
  'functions/api/_team-doors.js': 'qui quitte l’équipe perd son code : efface une ligne ou l’ôte de la liste, derrière la porte (voir callers), ne rend jamais un code',
  'functions/api/_wizard-keeps-team.js': 'l’assistant relancé garde l’équipe : appelé par config.js après la porte',
  'functions/api/admin/_pin-change.js': 'voir/changer un code en console : appelé par admin/pins.js après la porte',
  'functions/api/_permissions.js': 'codeHolds compare en SQL, ne rend que des noms',
  'functions/api/_tenant-guard.js': 'historique des documents : rescelle team et employee-access avant de les garder',
  'functions/api/_doc-cas.js': 'mutation serveur d’un document : rescelle, ne prend jamais un code du corps',
  'functions/api/_attendance-corrections.js': 'crédit d’heures dans team, côté serveur : rescelle, ne touche pas aux codes',
  'functions/api/employee.js': 'session employé : vérifie la révision de connexion, ne rend jamais un code',
  'functions/api/team/live.js': 'présence de l’équipe : lit le miroir pour les noms, ne rend jamais un code',
  'functions/api/hotel/room-charges.js': 'identité du réceptionniste prouvée côté serveur, rend un nom',
  'functions/api/inventory/_hotel-actor.js': 'identité de l’acteur hôtel prouvée côté serveur, rend un nom',
  'functions/api/merchant-health.js': 'compte les membres qui ont un code (un nombre, jamais le code), console',
};
/* Les primitives qui ÉCRIVENT des codes, et les seuls fichiers qui les appellent. */
const CALLERS = {
  publishStaffCredentials: ['functions/api/config.js', 'functions/api/admin/roster.js', 'functions/api/admin/_pin-change.js'],
  withExistingTeam: ['functions/api/config.js'],
  revealCodes: ['functions/api/admin/pins.js', 'functions/api/admin/_pin-change.js'],
  changeCode: ['functions/api/admin/pins.js'],
  closeLeavers: ['functions/api/store.js'],
  dropLeavers: ['functions/api/_staff-publication.js'],
};
const MODULE_ONLY = { 'functions/api/admin/_pin-change.js': ['functions/api/admin/pins.js'] };

/* L'inventaire est UNE règle (tout fichier à codes passe par la porte, ou est
 * déclaré) : chaque contrôle ci-dessous y verse sa ligne, et la règle tombe dès
 * qu'une seule manque, en les nommant toutes. */
const touching = FILES.filter((f) => touches(read(f)));
const inventory = [];
const unknown = touching.filter((f) => !DOOR_ROUTES.includes(f) && !INTERNAL[f]);
if (unknown.length) inventory.push('à faire passer par functions/api/_access.js, ou à déclarer dans INTERNAL avec sa raison : ' + unknown.join(', '));
if (touching.length < DOOR_ROUTES.length + 10) inventory.push(`l’inventaire est presque vide : ${touching.length} fichiers à codes trouvés`);
for (const f of DOOR_ROUTES) {
  const src = read(f);
  if (!(DOOR_IMPORT.test(src) && DOOR_CALL.test(src))) inventory.push(`${f} n’importe pas la porte ou ne l’appelle pas`);
}
const stale = Object.keys(INTERNAL).filter((f) => !fs.existsSync(path.join(ROOT, f)));
if (stale.length) inventory.push('primitive déclarée disparue (l’inventaire ment) : ' + stale.join(', '));
for (const [fn, allowed] of Object.entries(CALLERS)) {
  const re = new RegExp(`(?<![\\w.])${fn}\\s*\\(`);
  const callers = FILES.filter((f) => re.test(read(f).replace(new RegExp(`(?:export\\s+)?(?:async\\s+)?function\\s+${fn}\\s*\\(`, 'g'), '')));
  const extra = callers.filter((f) => !allowed.includes(f));
  if (extra.length) inventory.push(`${fn}() appelée hors de la porte : ${extra.join(', ')}`);
}
for (const [mod, only] of Object.entries(MODULE_ONLY)) {
  const base = path.posix.basename(mod).replace(/\.js$/, '');
  const importers = FILES.filter((f) => f !== mod && new RegExp(`from\\s+['"][./]*[^'"]*/${base}\\.js['"]`).test(read(f)));
  if (!(importers.length === only.length && importers.every((f) => only.includes(f)))) inventory.push(`${mod} importé par ${importers.join(', ')} (seul ${only.join(', ')} y a droit)`);
}
ok(`chaque fichier qui touche un code (${touching.length}) passe par la porte ou est une primitive déclarée, ${DOOR_ROUTES.length} routes l’appellent, ${Object.keys(CALLERS).length} primitives n’ont que leurs appelants`,
  inventory.length === 0, inventory.join('\n      '));

/* La décision n'est prise qu'à un endroit : ni storeEditorTier ni la règle de
   l'opérateur ne décident ailleurs d'un document fermé. */
{
  const deciders = FILES.filter((f) => /\bstoreEditorTier\s*\(/.test(read(f)) && f !== 'functions/api/_store-tier.js');
  ok('storeEditorTier n’est demandé que par la porte', deciders.length === 1 && deciders[0] === 'functions/api/_access.js', deciders.join(', '));
  const store = read('functions/api/store.js');
  ok('store.js › editsRoster délègue à la porte, sans règle à lui',
    /function editsRoster\(request, env, merchant, feature\) \{ return holdsDoc\(request, env, merchant, feature\); \}/.test(store)
    && !/\b(?:entitledMerchant|isSeniorOperator|storeEditorTier)\s*\(/.test(store));
  const door = await imp('functions/api/_access.js');
  ok('écrire les codes EST les lire : mayWriteCodes === mayReadCodes', door.mayWriteCodes === door.mayReadCodes);
  const redact = (store.match(/const REDACT = \{([^}]*)\}/) || [])[1] || '';
  const redactKeys = [...redact.matchAll(/(\w+):\s*\w+/g)].map((m) => m[1]).sort();
  ok('les documents fermés de store.js (REDACT) sont ceux de la porte (CLOSED_DOCS)',
    JSON.stringify(redactKeys) === JSON.stringify([...door.CLOSED_DOCS].sort()), redactKeys.join(','));
  const partialBlock = (store.match(/const PARTIAL = \{\n([\s\S]*?)\n\};/) || [])[1] || '';
  const partialKeys = [...partialBlock.matchAll(/^ {2}(\w+): \{/gm)].map((m) => m[1]).sort();
  ok('les documents partiels de store.js (PARTIAL) sont ceux de la porte (PARTIAL_DOCS)',
    JSON.stringify(partialKeys) === JSON.stringify([...door.PARTIAL_DOCS].sort()), partialKeys.join(','));
  const features = (store.match(/const FEATURES = \{([\s\S]*?)\n\};/) || [])[1] || '';
  ok('employee-access n’est pas un document de /api/store (le serveur seul le tient)',
    features.length > 0 && !/['"]?employee-access['"]?\s*:/.test(features) && door.CODE_DOCS.includes('employee-access'));
}

/* ── 2 · La matrice ────────────────────────────────────────────────────────── */
console.log('\n\x1b[1mLa porte des codes · qui lit écrit, qui ne lit pas n’écrit pas\x1b[0m');

const store = await imp('functions/api/store.js');
const config = await imp('functions/api/config.js');
const roster = await imp('functions/api/admin/roster.js');
const { makeSession, sessionCookie, tillToken, employeeToken, employeeCookie, operatorToken, operatorIdToken, DEMO_MERCHANTS } = await imp('functions/auth/_lib.js');

const SECRET = 'access-door-bench-secret-0123456789';
const SHOP = 'cafe-porte-banc';
const SISTER = 'cafe-porte-soeur';     // seconde boutique du MÊME compte
const OTHER = 'boutique-porte-voisine';
const CODES = /(?<![0-9])(7311|7312|7313|7321|7322)(?![0-9])/;
const SID = { sara: 'a'.repeat(32), reception: 'c'.repeat(32), denied: 'd'.repeat(32) };
const SCHEMA_SQL = read('schema.sql');
ok('les boutiques du banc ne sont pas des slugs de démo (sinon tout passe)', !DEMO_MERCHANTS[SHOP] && !DEMO_MERCHANTS[SISTER]);

function world() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(SCHEMA_SQL);
  const now = Date.now();
  const acc = sql.prepare('INSERT INTO accounts (id,email,business,salt,hash,created_ts) VALUES (?,?,?,?,?,?)');
  acc.run('acc-porte', 'o@banc.invalid', 'Café Porte Banc', 's', 'h', now);
  acc.run('acc-voisin', 'v@banc.invalid', 'Boutique Porte Voisine', 's', 'h', now);
  const cfg = sql.prepare('INSERT INTO merchant_config (merchant, features, plan, type, account_id, name, updated_ts) VALUES (?,?,?,?,?,?,?)');
  cfg.run(SHOP, '{}', 'pro', 'restaurant', 'acc-porte', 'Café Porte Banc', now);
  cfg.run(SISTER, '{}', 'pro', 'restaurant', 'acc-porte', 'Café Porte Sœur', now);
  cfg.run(OTHER, '{}', 'pro', 'boutique', 'acc-voisin', 'Voisine', now);
  const pin = sql.prepare('INSERT INTO staff_pins (id, merchant, pin, name, role, created_ts) VALUES (?,?,?,?,?,?)');
  pin.run('pin-nadia', SHOP, '7301', 'Nadia Patron', 'Propriétaire', now);
  pin.run('pin-sara', SHOP, '7302', 'Sara Alaoui', 'Manager', now + 1);
  pin.run('pin-rim', SHOP, '7303', 'Rim Bennani', 'Réception', now + 2);
  const team = (codes) => JSON.stringify({ members: [
    { id: 'm-sara', firstName: 'Sara', lastName: 'Alaoui', function: 'Manager', pinCode: codes[0], password: codes[0] },
    { id: 'm-lina', firstName: 'Lina', lastName: 'Saidi', function: 'Caissière', pinCode: codes[1], password: codes[1] },
  ], hours: {}, shifts: {} });
  const doc = sql.prepare('INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?,?,?,?,?)');
  doc.run(SHOP, 'team', team(['7311', '7312']), 1, now);
  doc.run(SISTER, 'team', team(['7321', '7322']), 1, now);
  const tier = sql.prepare('INSERT INTO session_tiers (sid, account_id, tier, staff_id, updated_ts) VALUES (?,?,?,?,?)');
  tier.run(SID.sara, 'acc-porte', 'manager', 'pin-sara', now);
  tier.run(SID.denied, 'acc-porte', 'manager', 'pin-sara', now);
  tier.run(SID.reception, 'acc-porte', 'reception', 'pin-rim', now);
  sql.prepare("INSERT INTO operators (id,label,salt,hash,created_ts) VALUES ('op-porte','Banc','s','h',1)").run();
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
/* Le patron retire « Gérer l'équipe » à Sara (droits activés sur cette boutique). */
function denyTeamManage(w) {
  const now = Date.now();
  w.sql.prepare('INSERT INTO staff_permission_settings (merchant, activated_ts, updated_ts) VALUES (?,?,?)').run(SHOP, now, now);
  w.sql.prepare('INSERT INTO staff_permissions (merchant, staff_key, preset, denies, name, updated_ts) VALUES (?,?,?,?,?,?)')
    .run(SHOP, 'm-sara', 'manager', '["team.manage"]', 'Sara Alaoui', now);
}

const op = `kiwi_op=${await operatorToken(SECRET)}; kiwi_op_id=${await operatorIdToken(SECRET, 'op-porte')}`;
const COOKIES = {
  owner: sessionCookie(await makeSession('acc-porte', SECRET)),
  sara: sessionCookie(await makeSession('acc-porte', SECRET, 0, SID.sara)),
  denied: sessionCookie(await makeSession('acc-porte', SECRET, 0, SID.denied)),
  reception: sessionCookie(await makeSession('acc-porte', SECRET, 0, SID.reception)),
  till: `kiwi_till=${await tillToken(SECRET, SHOP)}`,
  employee: employeeCookie(await employeeToken(SECRET, { merchant: SHOP, staffId: 'm-lina' })),
  operator: op,
  neighbour: sessionCookie(await makeSession('acc-voisin', SECRET)),
  nobody: '',
};
const req = (url, cookie, body) => new Request('https://kiwi.test' + url, {
  method: body ? 'POST' : 'GET',
  headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.7', ...(cookie ? { Cookie: cookie } : {}) },
  ...(body ? { body: JSON.stringify(body) } : {}),
});

/* Un appelant, une boutique : les trois questions, chacune sur un monde neuf. */
async function probe(who, merchant, { publishVia = 'config', setup } = {}) {
  const cookie = COOKIES[who];
  const fresh = () => { const w = world(); if (setup) setup(w); return w; };
  let w = fresh();
  const got = await store.onRequestGet({ env: w.env, request: req(`/api/store?feature=team&merchant=${merchant}`, cookie) });
  const text = await got.text();
  const reads = got.status === 200 && CODES.test(text);
  const before = w.sql.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'team'").get(merchant).data;
  const full = JSON.parse(before);
  full.members[1].lastName = 'Saidi-Banc';
  const put = await store.onRequestPost({ env: w.env, request: req('/api/store', cookie, { feature: 'team', merchant, data: full, baseRev: 1 }) });
  const writes = put.status === 200;
  const after = w.sql.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'team'").get(merchant).data;
  const untouched = writes || after === before;
  w = fresh();
  const pins = [{ code: '7399', name: 'Lina Saidi', role: 'Caissière', memberId: 'm-lina' }];
  const staffBefore = JSON.stringify(w.sql.prepare('SELECT id, pin, name, role FROM staff_pins WHERE merchant = ? ORDER BY id').all(merchant));
  const pub = publishVia === 'roster'
    ? await roster.onRequestPost({ env: w.env, request: req('/api/admin/roster', cookie, { merchant, pins }) })
    : await config.onRequestPost({ env: w.env, request: req('/api/config', cookie, { merchant, pins }) });
  const publishes = pub.status === 200;
  const kept = publishes || staffBefore === JSON.stringify(w.sql.prepare('SELECT id, pin, name, role FROM staff_pins WHERE merchant = ? ORDER BY id').all(merchant));
  return { reads, writes, publishes, untouched, kept, status: [got.status, put.status, pub.status].join('/') };
}

/* [appelant, boutique, réponse attendue, options, ce que la ligne dit] */
const MATRIX = [
  ['owner', SHOP, true, {}, 'le patron, chez lui'],
  ['owner', SISTER, true, {}, 'le patron, dans sa seconde boutique'],
  ['sara', SHOP, true, {}, 'une gérante qui a « Gérer l’équipe », chez elle'],
  ['sara', SISTER, false, {}, 'la même gérante, sur la boutique sœur du compte (changement du 9 déc. : avant, elle y lisait et publiait les codes)'],
  ['denied', SHOP, false, { setup: denyTeamManage }, 'une gérante à qui le patron a retiré « Gérer l’équipe » (changement du 9 déc. : /api/config publiait encore ses codes)'],
  ['reception', SHOP, false, {}, 'une réceptionniste'],
  ['till', SHOP, false, {}, 'une caisse appairée'],
  ['employee', SHOP, false, {}, 'l’app employé'],
  ['operator', SHOP, true, { publishVia: 'roster' }, 'un opérateur Kiwi nommé (vue opérateur, /api/admin/roster)'],
  ['neighbour', SHOP, false, {}, 'le patron d’un AUTRE compte'],
  ['nobody', SHOP, false, {}, 'personne'],
];
for (const [who, merchant, expected, opts, label] of MATRIX) {
  const r = await probe(who, merchant, opts);
  ok(`${label} : ${expected ? 'lit, réécrit et publie' : 'ne lit pas, ne réécrit pas, ne publie pas'}`,
    r.reads === expected && r.writes === expected && r.publishes === expected, `${who}@${merchant} → lit ${r.reads}, écrit ${r.writes}, publie ${r.publishes} (${r.status})`);
  ok(`  …et rien n’a bougé en base quand c’était refusé (${who})`, r.untouched && r.kept);
}
/* Un opérateur de la console passe par la même porte, sur n'importe quelle boutique connue. */
{
  const r = await probe('operator', SISTER, { publishVia: 'roster' });
  ok('l’opérateur nommé tient aussi la boutique sœur (l’autorité de la console)', r.reads && r.writes && r.publishes, r.status);
  const nobodyRoster = await probe('sara', SHOP, { publishVia: 'roster' });
  ok('une gérante n’entre pas par la console (/api/admin/roster : 403)', !nobodyRoster.publishes && nobodyRoster.status.endsWith('/403'), nobodyRoster.status);
}

console.log(fails ? `\n\x1b[31m✗ access door: ${fails} of ${checks} checks failed\x1b[0m` : `\n\x1b[32m✓ access door: ${checks} checks (inventory + read/write/publish matrix)\x1b[0m`);
process.exit(fails ? 1 : 0);
