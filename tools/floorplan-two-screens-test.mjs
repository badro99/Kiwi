#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · plan de salle : deux écrans du même restaurant ne se le renvoient plus.
 *
 *   node tools/floorplan-two-screens-test.mjs
 *
 * Relevé en direct chez Amira Cafe, 25 décembre 2026 : deux caisses éveillées,
 * l'une sur la salle, l'autre sur la terrasse, enregistraient le plan 1,5 fois
 * par seconde, sans fin et sans que personne y touche. Chaque écran garde sa
 * zone et son mode dans la fusion (c'est voulu) ; il voyait donc un écart avec
 * le serveur, renvoyait sa copie, et réveillait l'autre. Même panne pour ce que
 * le plan ne date pas : le prénom d'un serveur corrigé au bureau était remis à
 * l'ancien par la première caisse éveillée.
 *
 * Ici tournent le vrai cloud-doc.js, la vraie fusion, le vrai bloc de la caisse,
 * la vraie attache du bureau et le vrai /api/store. Comme en ligne, chaque
 * enregistrement réveille les autres écrans.
 * ═══════════════════════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import { makeSession, SESS_COOKIE } from '../functions/auth/_lib.js';
import { onRequestPost as postStore } from '../functions/api/store.js';
import { cleanStoredFloorplan } from '../functions/api/_floorplan-field-edits.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const SHOP = 'amira-cafe';
const clone = (v) => JSON.parse(JSON.stringify(v));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let passed = 0, failed = 0;
function ok(label, cond, detail) {
  if (cond) { passed++; console.log('  ✓ ' + label); return; }
  failed++; console.log('  ✗ ' + label + (detail === undefined ? '' : ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')'));
}

/* Le texte exact d'une fonction ou d'un bloc du code livré. */
function cut(src, start, from = 0) {
  const i = src.indexOf(start, from);
  if (i < 0) throw new Error('introuvable : ' + start);
  let depth = 0;
  for (let k = src.indexOf('{', i); k < src.length; k++) {
    if (src[k] === '{') depth++;
    else if (src[k] === '}' && --depth === 0) return src.slice(i, k + 1);
  }
  throw new Error('non refermé : ' + start);
}

const CLOUD = process.env.KIWI_CLOUD_DOC ? fs.readFileSync(process.env.KIWI_CLOUD_DOC, 'utf8') : read('assets/cloud-doc.js');
const CORE = read('assets/floorplan-core.js');
const FIELDS = read('assets/field-merge.js');
const TILL = read('assets/caisse-app.js');
const DRAWING = read('assets/pages/tables-drawing.js');
const DESK = read('assets/pages/tables-page/persistence.js');
const SCENE = read('assets/pages/tables-page/staff-scene.js');
const SERVICE = read('assets/pages/tables-operations/actions-service.js');
const tillAnchor = TILL.indexOf("const slugMirror = (slug) => 'kiwiPlanDeSalle:slug:' + slug;");
const TILL_BLOCK = cut(TILL, '(function () {', TILL.lastIndexOf('(function () {', tillAnchor)) + ')();';
const DESK_CODE = [
  "var PDS_LS_KEY = 'kiwiPlanDeSalle', PDS_TRANSIENT_IDS = ['scoped', 'own'], PDS_MAX_TABLE_SERVERS = 3, pdsLive = null, pdsDoc = null;",
  SCENE.match(/const PDS_STAFF_COLORS = [^;]+;/)[0], SCENE.match(/const PDS_DEFAULT_STAFF = \[[\s\S]*?\n\];/)[0],
  ...['pdsTenant', 'pdsKey', 'pdsStaffColor', 'pdsServerIds', 'pdsSetServerIds', 'pdsIsFloorRole', 'pdsTeamStaff', 'pdsIsRealStore',
    'pdsSyncStaff', 'pdsSerialize', 'pdsWriteLocal', 'pdsRawState', 'pdsMerge', 'pdsSave'].map((n) => cut(DRAWING, 'function ' + n + '(')),
  cut(DESK, 'function pdsCloud('),
  'const PDS_UNDO = { stack: [], redo: [] };', DRAWING.match(/const PDS_ROWS = [^;]+;\nconst pdsIds = [^;]+;/)[0],
  ...['pdsNoteTheirs', 'pdsRevive', 'pdsSnap', 'pdsApplySnap', 'pdsPush', 'pdsUndo', 'pdsRedo', 'pdsHasServer'].map((n) => cut(DRAWING, 'function ' + n + '(')),
  'function tableDrawing() { return { pdsNoteTheirs, pdsRevive }; }',
  /* Le vrai geste « Retirer du service », tel qu'il est livré. */
  'function deskRemove(state, sid) { const btn = { getAttribute: () => sid }, T = { rosterRemoveDone: () => "", rosterRemoveDoneDesc: () => "" }, toast = () => {}, refresh = () => pdsSave(state); switch ("del-server") { '
    + cut(SERVICE, "case 'del-server': {") + ' } }',
  'function deskDelete(state, id) { pdsPush(state); state.tables = state.tables.filter((t) => t.id !== id); pdsBury(state, id); pdsSave(state); }',
  'function deskMove(state, id, x) { pdsPush(state); state.tables.find((t) => t.id === id).x = x; pdsSave(state); }',
  'function deskAdd(state, id) { pdsPush(state); state.tables.push({ id, zone: "z1", type: "round2", x: 300, y: 300, num: "9", status: "free", servers: [] }); pdsSave(state); }',
  'function deskUndo(state) { pdsUndo(state); pdsSave(state); }', 'function deskRedo(state) { pdsRedo(state); pdsSave(state); }',
].join('\n');

const plan = (extra) => Object.assign({
  v: 2, epoch: 0, activeZone: 'z1', mode: 'layout', snap: true, showChairs: true, rotation: { enabled: false, period: 'shift', strategy: 'zones' },
  zones: [{ id: 'z1', name: 'Salle' }, { id: 'z2', name: 'Terrasse' }], elements: [], gone: {},
  tables: [
    { id: 't1', zone: 'z1', type: 'round4', x: 80, y: 80, num: '1', status: 'free', servers: ['tm-m1'], server: 'tm-m1', updatedAt: 1000 },
    { id: 't2', zone: 'z2', type: 'round2', x: 40, y: 40, num: '2', status: 'free', servers: ['tm-m2'], server: 'tm-m2', updatedAt: 1000 },
  ],
  staff: [
    { id: 'tm-m1', name: 'Salma', color: '#0B6E4F', role: 'Serveuse', from: 'team' },
    { id: 'tm-m2', name: 'Yassine', color: '#D99A2B', role: 'Serveur', from: 'team' },
  ],
}, extra || {});

/* ── Deux serveurs : celui de la veille (nettoyage, révision, réveil), et le vrai. ── */
const DOWN = { status: 503, json: { error: 'closed' } };
function yesterdayServer(doc) {
  const s = { rev: 1, data: clone(doc), saves: 0, screens: [] };
  s.answer = async (screen, body) => {
    if (s.off) return DOWN;
    if (!body) return { status: 200, json: { rev: s.rev, data: clone(s.data) } };
    if (+body.baseRev !== s.rev) return { status: 409, json: { error: 'stale', rev: s.rev, data: clone(s.data) } };
    s.rev++; s.saves++; s.data = cleanStoredFloorplan(clone(body.data));
    s.screens.forEach((other) => { if (other !== screen) setTimeout(() => other.doc.pull(), 0); });
    return { status: 200, json: { ok: true, rev: s.rev } };
  };
  s.stored = () => s.data;
  return s;
}
const SECRET = 'two-screens-test-secret-32-bytes!';
const cookie = `${SESS_COOKIE}=${await makeSession('acc-plan', SECRET)}`;
function realServer(doc) {
  const sql = new DatabaseSync(':memory:');
  sql.exec(read('schema.sql'));
  sql.prepare("INSERT INTO accounts (id,email,name,business,salt,hash,created_ts) VALUES ('acc-plan','plan@t.ma','P',?,'00','00',1)").run(SHOP);
  sql.prepare("INSERT INTO merchant_config (merchant,features,account_id,name,updated_ts) VALUES (?,'{}','acc-plan','Amira Cafe',1)").run(SHOP);
  sql.prepare("INSERT INTO store_docs (merchant,feature,data,rev,updated_ts) VALUES (?,'floorplan',?,1,1)").run(SHOP, JSON.stringify(doc));
  const s = { screens: [], pokes: 0, waker: null };
  const statement = (q) => {
    let args = [];
    const st = {
      bind(...a) { args = a.map((v) => (v === undefined ? null : v)); return st; },
      first() { const r = sql.prepare(q).get(...args); return r === undefined ? null : r; },
      all() { return { results: sql.prepare(q).all(...args) }; },
      run() { const r = sql.prepare(q).run(...args); return { success: true, meta: { changes: r.changes } }; },
    };
    return st;
  };
  const env = {
    AUTH_SECRET: SECRET,
    DB: { prepare: statement, async batch(list) { const out = []; for (const x of list) out.push(await x.run()); return out; } },
    LIVE: { idFromName: (n) => n, get: () => ({ fetch: async () => { s.pokes++; s.screens.forEach((o) => { if (o !== s.waker) setTimeout(() => o.doc.pull(), 0); }); return new Response('ok'); } }) },
  };
  const row = () => sql.prepare("SELECT data, rev FROM store_docs WHERE merchant=? AND feature='floorplan'").get(SHOP);
  s.answer = async (screen, body) => {
    if (s.off) return DOWN;
    if (!body) { const r = row(); return { status: 200, json: { rev: r.rev, data: JSON.parse(r.data) } }; }
    s.waker = screen;
    const res = await postStore({ env, request: new Request('https://kiwi.test/api/store', { method: 'POST', headers: { 'Content-Type': 'application/json', cookie }, body: JSON.stringify(body) }) });
    return { status: res.status, json: await res.json() };
  };
  s.stored = () => JSON.parse(row().data);
  Object.defineProperty(s, 'rev', { get: () => row().rev });
  Object.defineProperty(s, 'saves', { get: () => row().rev - 1 });
  return s;
}

/* ── Un écran : son navigateur, le code livré, la même attache qu'en boutique. ── */
function screen(server, kind, team, core = CORE) {
  const store = new Map();
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); }, key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; },
  };
  const me = { store, doc: null };
  const ctx = {
    console, setTimeout, clearTimeout, localStorage, AbortController, setupRealSalle() {},
    document: { visibilityState: 'visible', hidden: false, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    KiwiEnv: { isReal: () => true },
    fetch: async (_url, init) => {
      const a = await server.answer(me, init && init.body ? JSON.parse(init.body) : null);
      return { ok: a.status >= 200 && a.status < 300, status: a.status, json: async () => a.json };
    },
  };
  ctx.window = ctx;
  if (kind === 'till') ctx.KiwiCaissePairing = { pairedVenue: () => ({ merchant: SHOP }) };
  else {
    ctx.KiwiVenue = { TRANSIENT_IDS: ['scoped', 'own'], getVenue: () => 'v-' + SHOP, isCustom: () => true, slugOf: () => SHOP, tenantOf: () => SHOP,
      getCurrentVenueData: () => ({ id: 'v-' + SHOP, slug: SHOP, name: 'Amira Cafe', custom: true }) };
    ctx.KiwiTeam = { roster: () => team };
  }
  vm.createContext(ctx);
  vm.runInContext(FIELDS, ctx, { filename: 'field-merge.js' });
  vm.runInContext(core, ctx, { filename: 'floorplan-core.js' });
  vm.runInContext(CLOUD, ctx, { filename: 'cloud-doc.js' });
  const attach = ctx.KiwiCloudDoc.attach;
  ctx.KiwiCloudDoc.attach = (opts) => { me.opts = opts; me.doc = attach(opts); return me.doc; };
  vm.runInContext(kind === 'till' ? TILL_BLOCK : DESK_CODE + '\npdsCloud();', ctx, { filename: kind + '.js' });
  const key = kind === 'till' ? 'kiwiPlanDeSalle:slug:' + SHOP : 'kiwiPlanDeSalle:v-' + SHOP;
  me.plan = () => JSON.parse(localStorage.getItem(key) || 'null');
  /* Ouvrir une autre zone sur cet écran, sans rien enregistrer. */
  me.look = (view) => localStorage.setItem(key, JSON.stringify(Object.assign(me.plan(), view)));
  /* Une vraie modification du propriétaire : le vrai pdsSave, envoyé tout de suite. */
  me.edit = (change) => { const next = me.plan(); change(next); ctx.__next = next; vm.runInContext('pdsSave(__next)', ctx); me.doc.push(0); };
  /* Un geste du plan ouvert à l'écran : l'état vivant, que les copies reçues mettent à jour. */
  me.tap = (name, ...args) => { ctx.__args = args; vm.runInContext('if (!pdsLive) pdsLive = pdsRawState(); ' + name + '(pdsLive, ...__args)', ctx); me.doc.push(0); };
  server.screens.push(me);
  return me;
}
const FR = [{ id: 'm1', name: 'Salma', role: 'Serveuse' }, { id: 'm2', name: 'Yassine', role: 'Serveur' }];
const EN = [{ id: 'm1', name: 'Salma', role: 'Waitress' }, { id: 'm2', name: 'Yassine', role: 'Waiter' }];
/* Ce qui s'enregistre encore une fois que tout devrait être calme ; puis les écrans s'éteignent. */
async function settle(server, first = 80) { await wait(first); const n = server.saves; await wait(400); server.off = true; return server.saves - n; }

console.log('Plan de salle · deux écrans, un seul plan');
for (const [name, make] of [['serveur de la veille', yesterdayServer], ['serveur livré', realServer]]) {
  console.log('■ ' + name);
  /* 1 · Deux caisses sur deux zones, une table déplacée au bureau. */
  {
    const srv = make(plan());
    const one = screen(srv, 'till'), two = screen(srv, 'till'), desk = screen(srv, 'desk', FR);
    await one.doc.pull(true); await two.doc.pull(true); await desk.doc.pull(true);
    one.look({ activeZone: 'z1', mode: 'layout' }); two.look({ activeZone: 'z2', mode: 'assign' });
    desk.edit((p) => { p.tables[0].x = 400; });
    const extra = await settle(srv);
    ok('une table déplacée : un seul enregistrement, puis plus rien', srv.saves === 1 && extra === 0, `${srv.saves} enregistrements, dont ${extra} dans les 0,4 s suivantes`);
    ok('les deux caisses ont la table à sa nouvelle place', one.plan().tables[0].x === 400 && two.plan().tables[0].x === 400);
    ok('chaque caisse garde sa zone et son mode', one.plan().activeZone === 'z1' && one.plan().mode === 'layout' && two.plan().activeZone === 'z2' && two.plan().mode === 'assign',
      [one.plan().activeZone, one.plan().mode, two.plan().activeZone, two.plan().mode]);
  }
  /* 2 · Le propriétaire ouvre seulement la terrasse dans l'éditeur. */
  {
    const srv = make(plan());
    const till = screen(srv, 'till'), desk = screen(srv, 'desk', FR);
    await till.doc.pull(true); await desk.doc.pull(true);
    desk.edit((p) => { p.activeZone = 'z2'; p.mode = 'assign'; });
    const extra = await settle(srv);
    ok('changer de zone à l’écran ne lance pas d’aller-retour', srv.saves <= 1 && extra === 0, `${srv.saves} enregistrements, dont ${extra} dans les 0,4 s suivantes`);
    ok('la caisse reste sur sa zone', till.plan().activeZone === 'z1' && till.plan().mode === 'layout');
  }
  /* 3 · Un prénom corrigé au bureau : la caisse le prend, elle ne remet pas l'ancien. */
  {
    const srv = make(plan());
    const one = screen(srv, 'till'), two = screen(srv, 'till'), renamed = clone(FR), desk = screen(srv, 'desk', renamed);
    await one.doc.pull(true); await two.doc.pull(true); await desk.doc.pull(true);
    renamed[0].name = 'Salma B.';
    desk.edit((p) => { p.staff[0].name = 'Salma B.'; });
    const extra = await settle(srv);
    ok('un serveur renommé garde son nouveau nom en ligne', srv.stored().staff[0].name === 'Salma B.', srv.stored().staff[0].name);
    ok('les deux caisses affichent le nouveau nom', one.plan().staff[0].name === 'Salma B.' && two.plan().staff[0].name === 'Salma B.', [one.plan().staff[0].name, two.plan().staff[0].name]);
    ok('en un seul enregistrement', srv.saves === 1 && extra === 0, `${srv.saves} enregistrements, dont ${extra} dans les 0,4 s suivantes`);
  }
  /* 4 · Le roulement des serveurs activé au bureau : même règle. */
  {
    const srv = make(plan());
    const till = screen(srv, 'till'), desk = screen(srv, 'desk', FR);
    await till.doc.pull(true); await desk.doc.pull(true);
    desk.edit((p) => { p.rotation = { enabled: true, period: 'day', strategy: 'zones' }; });
    const extra = await settle(srv);
    ok('le roulement activé au bureau le reste', srv.stored().rotation.enabled === true && till.plan().rotation.enabled === true && srv.saves === 1 && extra === 0,
      { online: srv.stored().rotation, saves: srv.saves, extra });
  }
  /* 4 bis · Un serveur ajouté à la main, retiré du service au bureau : aucune caisse éveillée ne le
     ramène, sa table reste libre, et « Annuler » le rend à tout le monde. */
  {
    const extra1 = { id: 'sv-extra', name: 'Extra du samedi', color: '#0B6E4F', from: 'local' };
    const srv = make(plan({ staff: plan().staff.concat([extra1]), tables: plan().tables.map((t, i) => (i ? t : Object.assign({}, t, { servers: ['sv-extra'], server: 'sv-extra' }))) }));
    const one = screen(srv, 'till'), two = screen(srv, 'till'), desk = screen(srv, 'desk', FR);
    await one.doc.pull(true); await two.doc.pull(true); await desk.doc.pull(true);
    two.look({ activeZone: 'z2', mode: 'assign' });
    const who = () => [srv.stored(), one.plan(), two.plan(), desk.plan()].map((p) => p.staff.map((x) => x.id).join('+'));
    const all = (v) => who().every((x) => x === v);
    desk.tap('deskRemove', 'sv-extra'); await wait(250);
    /* La caisse touche à une table : c'est là que son ancienne copie repartait. */
    one.look({ tables: one.plan().tables.map((t) => (t.id === 't2' ? Object.assign({}, t, { x: 77, updatedAt: Date.now() }) : t)) }); one.doc.push(0); await wait(250);
    ok('un serveur retiré du service ne revient sur aucun écran', all('tm-m1+tm-m2'), who());
    ok('sa table reste libre', srv.stored().tables[0].servers.length === 0 && one.plan().tables[0].servers.length === 0, srv.stored().tables[0].servers);
    desk.tap('deskUndo'); const extra = await settle(srv, 300);
    const again = [srv.stored(), one.plan(), two.plan(), desk.plan()].map((p) => (p.staff.find((x) => x.id === p.tables[0].servers[0]) || {}).name + ' / ' + p.staff.length);
    ok('« Annuler » le rend à tous les écrans, sur sa table', again.every((x) => x === 'Extra du samedi / 3'), again);
    ok('puis plus aucun enregistrement', extra === 0, extra);
  }
  /* 4 ter · La même chose avec un iPad resté sur l'ancienne version : il garde sa copie à lui, mais ni
     le serveur ni les autres écrans ne la reprennent, et le plan ne fait pas d'aller-retour. */
  {
    const OLD = CORE.replace("['tables', 'elements', 'staff'].forEach(key => { if", "['tables', 'elements'].forEach(key => { if");
    const srv = make(plan({ staff: plan().staff.concat([{ id: 'sv-extra', name: 'Extra', color: '#0B6E4F', from: 'local' }]) }));
    const old = screen(srv, 'till', null, OLD), desk = screen(srv, 'desk', FR);
    await old.doc.pull(true); await desk.doc.pull(true);
    desk.tap('deskRemove', 'sv-extra'); const extra = await settle(srv, 500);
    ok('ancienne caisse éveillée : le serveur retiré le reste en ligne et au bureau, sans aller-retour', OLD !== CORE && extra === 0
      && [srv.stored(), desk.plan()].every((p) => p.staff.length === 2), [extra, srv.stored().staff.length, desk.plan().staff.length]);
  }
  /* 4 quater · Une table supprimée par erreur, puis « Annuler » : la pierre tombale déjà reçue par
     les caisses l'effaçait de nouveau, pour de bon. */
  {
    const srv = make(plan());
    const one = screen(srv, 'till'), two = screen(srv, 'till'), desk = screen(srv, 'desk', FR);
    await one.doc.pull(true); await two.doc.pull(true); await desk.doc.pull(true);
    const nums = () => [srv.stored(), one.plan(), two.plan(), desk.plan()].map((p) => p.tables.map((t) => t.num + '@' + t.x).sort().join('+'));
    const all = (v) => nums().every((x) => x === v);
    desk.tap('deskMove', 't1', 120); await wait(200);
    desk.tap('deskDelete', 't1'); await wait(250);
    ok('une table supprimée part de tous les écrans', all('2@40'), nums());
    desk.tap('deskUndo'); await wait(300);
    ok('« Annuler » la rend à tous les écrans, à sa place, avec sa serveuse', all('1@120+2@40') && srv.stored().tables.find((t) => t.num === '1').servers[0] === 'tm-m1', nums());
    desk.tap('deskUndo'); await wait(300);
    ok('un deuxième « Annuler » défait le geste d’avant, sans la doubler', all('1@80+2@40'), nums());
    desk.tap('deskRedo'); await wait(250); desk.tap('deskRedo'); await wait(300);
    ok('« Rétablir » deux fois la déplace, puis la supprime', all('2@40'), nums());
    desk.tap('deskAdd', 'tblnew'); await wait(250); const added = all('2@40+9@300'); desk.tap('deskUndo'); await wait(300);
    ok('une table ajoutée puis annulée ne revient pas des caisses', added && all('2@40'), nums());
    /* Une caisse ajoute une table pendant que le patron travaille : son « Annuler » ne l'emporte pas. */
    desk.tap('deskMove', 't2', 90); await wait(200);
    one.look({ tables: one.plan().tables.concat([{ id: 'tbltill', zone: 'z1', type: 'round2', x: 10, y: 10, num: '7', status: 'free', servers: [], updatedAt: Date.now() }]) }); one.doc.push(0); await wait(300);
    desk.tap('deskUndo'); const extra = await settle(srv, 300);
    ok('« Annuler » ne touche pas la table ajoutée ailleurs', all('2@40+7@10'), nums());
    ok('puis plus aucun enregistrement', extra === 0, extra);
  }
  /* 5 · Deux bureaux, l'un en français, l'autre en anglais. */
  {
    const srv = make(plan());
    const fr = screen(srv, 'desk', FR), en = screen(srv, 'desk', EN);
    await fr.doc.pull(true); await en.doc.pull(true);
    fr.edit((p) => { p.tables[1].x = 300; });
    const extra = await settle(srv);
    ok('deux langues ne se corrigent pas sans fin', srv.saves <= 2 && extra === 0, `${srv.saves} enregistrements, dont ${extra} dans les 0,4 s suivantes`);
    ok('la table est au même endroit des deux côtés', fr.plan().tables[1].x === 300 && en.plan().tables[1].x === 300);
  }
  /* 6 · Une saisie en attente ici, un nom corrigé là-bas : les deux restent. */
  {
    const srv = make(plan());
    const a = screen(srv, 'desk', FR), renamed = clone(FR), b = screen(srv, 'desk', renamed);
    await a.doc.pull(true); await b.doc.pull(true);
    a.edit((p) => { p.tables[0].num = '12'; });
    b.edit((p) => { p.tables[1].y = 222; });
    const extra = await settle(srv, 700);   // le second des deux reçoit un conflit et repart 0,4 s plus tard
    const t = srv.stored().tables;
    ok('deux saisies au même instant arrivent toutes les deux', t[0].num === '12' && t[1].y === 222, [t[0].num, t[1].y]);
    ok('puis plus personne n’enregistre', extra === 0 && srv.saves <= 4, `${srv.saves} enregistrements, dont ${extra} dans les 0,4 s suivantes`);
  }
  /* 7 · Une table réservée à la main au bureau : la caisse garde l'état qu'elle donne à
     ses tables, le serveur garde la marque du bureau, et personne ne la défait. */
  {
    const srv = make(plan());
    const till = screen(srv, 'till'), desk = screen(srv, 'desk', FR);
    await till.doc.pull(true); await desk.doc.pull(true);
    desk.edit((p) => { p.tables[0].status = 'reserved'; });
    const extra = await settle(srv);
    ok('une table réservée au bureau le reste en ligne, en un enregistrement', srv.stored().tables[0].status === 'reserved' && srv.saves === 1 && extra === 0,
      { online: srv.stored().tables[0].status, saves: srv.saves, extra });
    ok('la caisse garde l’état de ses propres tables', till.plan().tables[0].status === 'free', till.plan().tables[0].status);
  }
  /* 8 · Deux caisses gardent chacune un élément que le serveur n'a jamais reçu : les deux
     arrivent en ligne, puis tout le monde se tait. L'une est sur la salle, l'autre sur la
     terrasse : la marque posée par leur propre renvoi ne doit pas passer pour une saisie. */
  {
    const srv = make(plan());
    const one = screen(srv, 'till'), two = screen(srv, 'till'), desk = screen(srv, 'desk', FR);
    await one.doc.pull(true); await two.doc.pull(true); await desk.doc.pull(true);
    one.look({ elements: [{ id: 'e1', zone: 'z1', type: 'plante', x: 10, y: 10, updatedAt: 900 }] });
    two.look({ activeZone: 'z2', mode: 'assign', elements: [{ id: 'e2', zone: 'z2', type: 'comptoir', x: 20, y: 20, updatedAt: 900 }] });
    desk.edit((p) => { p.tables[0].x = 640; });
    const extra = await settle(srv, 1500);
    const ids = (p) => p.elements.map((e) => e.id).sort().join();
    ok('deux restes jamais envoyés arrivent en ligne et sur les trois écrans', [srv.stored(), one.plan(), two.plan(), desk.plan()].every((p) => ids(p) === 'e1,e2'), [ids(srv.stored()), ids(one.plan()), ids(two.plan()), ids(desk.plan())]);
    ok('puis plus aucun enregistrement', extra === 0 && srv.saves <= 6, `${srv.saves} enregistrements, dont ${extra} après une seconde et demie`);
  }
}

/* ── Le serveur seul : une caisse restée sur la version de la veille renvoie sa
   copie. Ce qui n'est que sa vue ne devient pas une nouvelle pour les autres. ── */
console.log('■ le serveur face à une ancienne caisse');
{
  const srv = realServer(plan());
  const save = async (doc, baseRev) => srv.answer(null, { feature: 'floorplan', merchant: SHOP, baseRev: baseRev || srv.rev, data: doc });
  const view = await save(plan({ activeZone: 'z2', mode: 'assign', snap: false }));
  ok('une autre zone, un autre mode : accepté, sans nouvelle révision ni réveil', view.status === 200 && view.json.ok === true && view.json.rev === 1 && srv.rev === 1 && srv.pokes === 0, [view.status, view.json.rev, srv.pokes]);
  const english = plan(); english.staff[0].role = 'Waitress'; english.staff[1].role = 'Waiter';
  const lang = await save(english);
  ok('le même métier dans une autre langue : pareil', lang.status === 200 && srv.rev === 1 && srv.pokes === 0, [lang.status, srv.rev, srv.pokes]);
  const moved = plan(); moved.tables[0].x = 500;
  const real = await save(moved);
  ok('une table déplacée : enregistrée, et les autres sont prévenus', real.status === 200 && real.json.rev === 2 && srv.pokes === 1 && srv.stored().tables[0].x === 500, [real.json.rev, srv.pokes]);
  const renamed = clone(moved); renamed.staff[1].name = 'Yassine K.';
  await save(renamed);
  ok('un serveur renommé : enregistré', srv.rev === 3 && srv.stored().staff[1].name === 'Yassine K.', srv.rev);
  const swapped = clone(renamed); swapped.zones.reverse();
  await save(swapped);
  ok('des zones remises dans un autre ordre : enregistré', srv.rev === 4 && srv.stored().zones[0].id === 'z2', srv.rev);
  const late = await save(plan({ activeZone: 'z2' }), 1);
  ok('une copie en retard reçoit toujours celle du serveur', late.status === 409 && late.json.rev === 4 && late.json.data.staff[1].name === 'Yassine K.', late.status);
}

console.log(`\nfloorplan-two-screens: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
