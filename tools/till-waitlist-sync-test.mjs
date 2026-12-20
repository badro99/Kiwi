/* Caisse restaurant › Attente › la file partagée (assets/caisse-waitlist-sync.js).
 *
 * Fable, 1er déc. 2026 : la file des groupes sans réservation était un tableau
 * en mémoire ; un rechargement la perdait, la deuxième caisse ne la voyait
 * pas. Ce test fait tourner, dans un même contexte, la VRAIE file
 * (caisse-floor/new-table-waitlist.js) et le module de partage, avec un faux
 * KiwiCloudDoc qui garde ce que le module lui confie :
 *   - ajouter, retirer, installer un groupe annoncent un changement, et le
 *     document suit (un identifiant stable par groupe, une trace pour un retrait);
 *   - un rechargement retrouve la file depuis la copie locale du magasin ;
 *   - le document d'une autre caisse arrive à l'écran, sans doublon de numéro ;
 *   - deux caisses qui fusionnent gardent les ajouts des deux et ne font pas
 *     revenir un groupe retiré ; la file d'hier tombe (journée de 5 h) ;
 *   - une caisse réappairée à un autre commerce montre sa file, pas l'autre ;
 *   - le magasin déclare la fonctionnalité `waitlist` (functions/api/store.js). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed += 1; console.log('  ✓ ' + msg); };

/* 1er déc. 2026, 20 h, heure de la caisse (le test compte en heure locale, comme la page). */
const NOW = new Date(2026, 11, 1, 20, 0).getTime();

function till(slug = 'chez-amira', storage = new Map()) {
  const listeners = {};
  const toasts = [];
  const body = { classList: { add() {}, remove() {} } };
  const doc = {
    readyState: 'complete', visibilityState: 'visible', body,
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    dispatchEvent(ev) { (listeners[ev.type] || []).forEach((fn) => fn(ev)); return true; },
    getElementById: () => null,
  };
  class CustomEvent { constructor(type, init) { this.type = type; this.detail = init && init.detail; } }
  const nodes = { '#wl-name': { value: '', focus() {} }, '#waitlist-modal': { classList: { add() {}, remove() {} } } };
  const pushes = [];
  const cloud = { slug, opts: null };
  const ctx = {
    document: doc, CustomEvent, Math, Date: class extends Date { constructor(...a) { super(...(a.length ? a : [NOW])); } static now() { return NOW; } },
    JSON, Object, Array, String, Number, setTimeout: (fn) => fn(), setInterval: () => 0, console,
    localStorage: { getItem: (k) => (storage.has(k) ? storage.get(k) : null), setItem: (k, v) => storage.set(k, String(v)) },
    $: (sel) => nodes[sel] || null, $$: () => [], TBL_SEL: '.cplan-tbl', toast: (m) => toasts.push(m),
    kdsEsc: (s) => String(s), lucide: { createIcons() {} },
    tables: { 4: { status: 'khawya' } }, orders: {}, servers: {}, tableSplits: new Map(), tableClosedAt: {}, tableKey: (x) => x, persistShift() {},
    tableSettlement: () => ({ project(t, patch) { Object.assign(t, patch); } }),
    resetTableTimer() {}, refreshTableNode() {}, currentOrder: () => ({ replaceTable() {} }), setMode() {},
    currentMerchantSlug: () => '', fetch: () => Promise.resolve({}),
    KiwiCloudDoc: {
      currentSlug: () => cloud.slug,
      attach(opts) { cloud.opts = opts; return { bind() {}, pull() { return Promise.resolve(true); }, push() { pushes.push(JSON.parse(JSON.stringify(opts.read()))); }, status: () => ({}) }; },
    },
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext("var waitlist = []; var wlSeq = 0; var wlSeating = null; var wlDraft = { name: '', size: 2, pref: 'peu-importe' }; var mode = 'waitlist';"
    + " var WL_PREFS = { terrasse: { label: 'Terrasse', icon: 'sun' }, 'peu-importe': { label: 'Peu importe', icon: 'check' } };", ctx);
  vm.runInContext(read('assets/caisse-floor/new-table-waitlist.js'), ctx, { filename: 'new-table-waitlist.js' });
  let renders = 0;
  const real = ctx.renderWaitlist;
  ctx.renderWaitlist = function () { renders += 1; return real.apply(this, arguments); };
  nodes['#waitlist-list'] = { set innerHTML(v) {}, querySelector: () => null };
  vm.runInContext(read('assets/caisse-waitlist-sync.js'), ctx, { filename: 'caisse-waitlist-sync.js' });
  const add = (name, size = 2) => { nodes['#wl-name'].value = name; vm.runInContext(`wlDraft.size = ${size}; confirmWaitlistAdd()`, ctx); };
  return { ctx, cloud, pushes, toasts, storage, add, renders: () => renders, list: () => vm.runInContext('waitlist', ctx) };
}

/* 1 · the real queue announces its changes and the document follows */
let T = till();
ok(T.cloud.opts && T.cloud.opts.feature === 'waitlist', 'the module attaches the store document « waitlist »');
T.add('Famille Alaoui', 4);
T.add('Yassine', 2);
let last = T.pushes.at(-1);
ok(T.pushes.length === 2 && last.parties.length === 2, 'each add pushes the document: ' + JSON.stringify(last.parties.map((p) => p.name)));
ok(last.parties.every((p) => /^w[a-z0-9]+$/.test(p.uid)) && last.parties[0].uid !== last.parties[1].uid, 'each party gets its own stable id');
ok(last.parties[0].name === 'Famille Alaoui' && last.parties[0].size === 4, 'name and size travel');
const alaoui = last.parties[0].uid;
vm.runInContext('removeWaitlist(waitlist[0].id)', T.ctx);
last = T.pushes.at(-1);
ok(last.parties.length === 1 && last.gone[alaoui] === NOW, 'a removal leaves a dated trace, so a merge cannot bring the party back');
/* Installer un groupe de la file : la vraie fonction annonce la table. */
let seated = null;
T.ctx.document.addEventListener('kiwi-party-seated', (e) => { seated = e.detail; });
vm.runInContext('startSeating(waitlist[0].id); seatPartyAt(4)', T.ctx);
ok(seated && seated.table === 4 && seated.party.name === 'Yassine' && seated.party.size === 2, 'seating announces the party and its table (kiwi-party-seated)');
ok(T.ctx.tables[4].status === 'a-commander' && T.ctx.tables[4].covers === 2, 'the table opens with the party\'s covers');
ok(T.pushes.at(-1).parties.length === 0, 'a seated party leaves the shared queue');

/* 2 · a reload finds the queue again (copie locale du magasin) */
T = till('chez-amira');
T.add('Karim', 3);
const reload = till('chez-amira', T.storage);
ok(reload.list().length === 1 && reload.list()[0].name === 'Karim' && reload.list()[0].size === 3, 'a reload shows the same queue');
ok(reload.list()[0].id >= 1 && reload.ctx.wlSeq >= reload.list()[0].id, 'the restored party gets a local number the next add will not reuse');

/* 3 · the other till's document reaches the screen */
const before = T.renders();
T.cloud.opts.write({ v: 1, parties: [...T.pushes.at(-1).parties, { uid: 'wremote1', name: 'Nadia', size: 5, pref: 'terrasse', addedAt: NOW - 60e3 }], gone: {} });
ok(T.list().length === 2 && T.list().some((e) => e.name === 'Nadia' && e.size === 5 && e.pref === 'terrasse'), 'a party added on the other till appears here');
ok(new Set(T.list().map((e) => e.id)).size === 2 && T.renders() > before, 'with its own local number, and the list is redrawn');
T.add('Omar', 2);
ok(new Set(T.list().map((e) => e.id)).size === 3, 'the next local add does not reuse a number');

/* 4 · merge rules */
const { _merge: merge, _normalize: normalize } = T.ctx.KiwiTillWaitlist;
const P = (uid, at = NOW - 5 * 60e3) => ({ uid, name: uid, size: 2, pref: 'peu-importe', addedAt: at });
const m = merge({ parties: [P('a'), P('b')], gone: {} }, { parties: [P('a'), P('c')], gone: { b: NOW - 1000 } });
ok(m.parties.map((p) => p.uid).join() === 'a,c', 'two tills merge: both adds kept, a removal on either side wins');
const yesterday = new Date(2026, 11, 1, 3, 0).getTime();
ok(normalize({ parties: [P('old', yesterday), P('new')] }).parties.map((p) => p.uid).join() === 'new', 'the queue of an earlier business day (before 5 h) falls away');
ok(Object.keys(normalize({ parties: [], gone: { x: NOW - 40 * 3600e3, y: NOW - 3600e3 } }).gone).join() === 'y', 'old removal traces are pruned after a day and a half');
ok(normalize({ parties: [{ uid: 'z', name: 'x'.repeat(200), size: 'abc', pref: '<b>', addedAt: NOW }] }).parties[0].name.length === 60
  && normalize({ parties: [{ uid: 'z', size: 'abc', pref: '<b>', addedAt: NOW }] }).parties[0].pref === 'peu-importe', 'fields are bounded and a stray preference is refused');

/* 4b · the phone left for « Prévenir » travels with the party */
const withPhone = normalize({ parties: [{ uid: 'p1', name: 'Nadia', size: 2, pref: 'terrasse', addedAt: NOW, phone: ' +212 661-23 45 67 <x> ' + '9'.repeat(40) }] }).parties[0];
ok(/^[+\d ]+$/.test(withPhone.phone) && withPhone.phone.length <= 24 && withPhone.phone.startsWith('+212 661'), 'the phone is kept, digits, spaces and + only, bounded: ' + withPhone.phone);
ok(!('phone' in normalize({ parties: [P('nophone')] }).parties[0]), 'no phone, no field');
T.cloud.opts.write({ v: 1, parties: [...T.pushes.at(-1).parties, { uid: 'wremote2', name: 'Sara', size: 2, pref: 'peu-importe', addedAt: NOW - 30e3, phone: '0612345678' }], gone: {} });
ok(T.list().some((e) => e.name === 'Sara' && e.phone === '0612345678'), 'a phone added on the other till reaches this one');

/* 5 · re-pairing to another store: its queue, never the previous one */
T.cloud.slug = 'chez-karim';
T.ctx.document.dispatchEvent(new T.ctx.CustomEvent('kiwi-paired'));
ok(T.list().length === 0, 'a till re-paired to another store does not show the previous store\'s queue');

/* 6 · the server knows the feature */
ok(/waitlist:\s*\{\s*keys:\s*\['parties',\s*'gone'\]/.test(read('functions/api/store.js')), 'functions/api/store.js declares the « waitlist » feature');
ok(/caisse-waitlist-sync\.js\?v=\d+" data-caisse-script/.test(read('kiwi-caisse.html')), 'the till loads the module');

console.log(`\n${passed} assertions passed`);
