#!/usr/bin/env node
/* tools/drawer-always-pin-test.mjs · « Ouvrir le tiroir » : toujours le code du propriétaire.
 *
 * Browse et Saad, 21 déc. 2026 : le tiroir demandait le code tantôt oui,
 * tantôt non. Non quand un gérant ou un propriétaire avait ouvert la caisse
 * avec son code : sa preuve de poste (assets/staff-perms-till.js ›
 * shiftApprove, 27 nov.) remplaçait le pavé. Désormais le tiroir sans vente
 * ouvre TOUJOURS le pavé, et seul un code de propriétaire l'ouvre, sur les
 * trois caisses (restaurant, boutique, maison) : chacune passe au portier les
 * options de KiwiCaissePairing.ownerGate() ({ noShift, validate, hint }). Le
 * portier (assets/caisse/settings.js › openAuthorization) n'essaie alors pas
 * la preuve de poste, et le pavé refuse un code de gérant ou de caissier.
 * Les autres gestes protégés gardent la règle du 27 nov.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { shippedFunction } from './shipped-function.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let passed = 0;
const ok = (cond, label) => { assert.ok(cond, label); passed++; console.log('  ✓ ' + label); };

/* Le portier : avec noShift, la preuve de poste n'est jamais essayée et le
   pavé s'ouvre ; sans, elle l'est (les autres gestes ne changent pas). */
function gate(opts, P = {}) {
  const calls = { shift: 0, pad: 0, opts: null };
  const win = {
    KiwiCaissePairing: Object.assign({ permsForAct: () => null, shiftApprove: () => { calls.shift++; return true; } }, P),
    KiwiTillPin: { approve: (o) => { calls.pad++; calls.opts = o; } },
  };
  const fn = shippedFunction(read('assets/caisse/settings.js'), 'openAuthorization',
    { window: win, nextAuthAct: null, authorizations: [], Date, Object });
  fn('Ouvrir le tiroir sans vente', () => {}, 'manager', undefined, opts);
  return calls;
}
{
  const strict = gate({ noShift: true });
  ok(strict.shift === 0 && strict.pad === 1, 'noShift: the shift pass is not tried, the PIN pad opens');
  const v = () => 'non';
  const owner = gate({ ownerOnly: true }, { ownerGate: () => ({ noShift: true, strict: true, validate: v, hint: 'Code du propriétaire requis' }) });
  ok(owner.shift === 0 && owner.pad === 1 && owner.opts.validate === v && owner.opts.strict === true && owner.opts.hint === 'Code du propriétaire requis',
    'ownerOnly: the pad opens with the owner gate (its check and its hint)');
  const bare = gate({ ownerOnly: true });
  ok(bare.shift === 0 && bare.pad === 1, 'ownerOnly without the rights module: still never without the pad');
  const usual = gate(undefined);
  ok(usual.shift === 1 && usual.pad === 0, 'other protected acts still accept the manager on shift (27 Nov rule kept)');
}

/* Le module des droits de la caisse : ownerGate() et son juge. */
function loadPerms({ paired = true, lang = 'fr' } = {}) {
  const P = { isPaired: () => paired };
  const win = { KiwiCaissePairing: P, KiwiEnv: { isReal: () => paired }, KiwiCaisseLang: { lang: () => lang }, navigator: { onLine: true },
    localStorage: { getItem: () => null, setItem() {} }, addEventListener() {}, setInterval: () => 0 };
  const doc = { readyState: 'loading', addEventListener() {}, documentElement: { lang } };
  win.window = win; win.document = doc;
  vm.runInNewContext(read('assets/staff-perms-till.js'), Object.assign(win, { console, JSON, Date, Math, String, Object, Array }));
  return P;
}
{
  const gate = loadPerms().ownerGate();
  ok(gate.noShift === true && gate.strict === true, 'owner gate: the manager on shift does not skip the pad, and the gate is strict');
  ok(gate.validate({ name: 'Rachid O.', role: 'Propriétaire' }) === null && gate.validate({ name: 'B', role: 'owner' }) === null
    && gate.validate({ name: 'P', role: 'Patron' }) === null, 'owner gate: an owner code opens the drawer');
  ok(typeof gate.validate({ name: 'Karim B.', role: 'Manager' }) === 'string' && typeof gate.validate({ name: 'Samira', role: 'Caissier' }) === 'string'
    && typeof gate.validate(null) === 'string', 'owner gate: a manager or cashier code is refused on the pad');
  ok(/propriétaire/i.test(gate.hint), 'owner gate: the pad says it needs the owner code');
  ok(/owner/i.test(loadPerms({ lang: 'en' }).ownerGate().hint) && /مول/.test(loadPerms({ lang: 'ar' }).ownerGate().hint), 'owner gate: the hint is in English and Arabic too');
  ok(loadPerms({ paired: false }).ownerGate().validate({ role: 'Caissier' }) === null, 'owner gate: the local demo (no store) keeps any code');
  const catalog = read('assets/permissions-catalog.js').match(/OWNER_TITLE_LIST = (\[[^\]]*\])/)[1];
  const till = read('assets/staff-perms-till.js').match(/OWNER_TITLES = (\[[^\]]*\])/)[1];
  ok(catalog === till, 'owner gate: the till knows the same owner titles as the permissions catalogue');
}

/* Le pavé 2027 (assets/kit/pin-flow.js) : la porte du propriétaire passe AVANT
   le droit accordé par le patron. Un gérant qui a le droit « tiroir » reste refusé. */
{
  const ctx = { console, JSON, Object, Array, String, Number, Math, Date, Promise };
  ctx.window = ctx;
  vm.runInNewContext(read('assets/kit/pin-flow.js'), ctx, { filename: 'assets/kit/pin-flow.js' });
  const F = ctx.KiwiPinFlow;
  const reply = (staff, permission) => ({ kind: 'answer', status: 200, json: true, body: { ok: true, staff, ...(permission ? { permission } : {}) } });
  const owner = (who) => (/^propri/i.test(String(who && who.role)) ? null : false);
  const drawer = { act: { kind: 'open_drawer' }, owner };
  const granted = { id: 'sales.drawer', granted: true, configured: true };
  ok(F.classify('manager', reply({ id: 'm', name: 'Karim', role: 'Manager' }, granted), drawer).key === 'pin.manager.owner_only',
    '2027 pad: a manager holding the drawer right is still refused, with the owner-only message');
  ok(F.classify('manager', reply({ id: 'm', name: 'Karim', role: 'Manager' }), drawer).key === 'pin.manager.owner_only', '2027 pad: a manager without configured rights is refused too');
  ok(!!F.classify('manager', reply({ id: 'o', name: 'Rachid', role: 'Proprietaire' }, granted), drawer).success, '2027 pad: the owner code opens the drawer');
  ok(!!F.classify('manager', reply({ id: 'm', name: 'Karim', role: 'Manager' }, granted), { act: { kind: 'cash_out' } }).success, '2027 pad: other acts keep their rule');
  const till = read('assets/kit/till-pin.js');
  ok(/owner: o\.strict && typeof o\.validate === 'function'/.test(till), '2027 pad: the till pad hands a strict gate to the flow as its owner check');
  for (const l of ['fr', 'en', 'ar']) ok(/"pin\.manager\.owner_only":/.test(read(`assets/kit/strings/kit.${l}.js`)), `2027 pad: the owner-only refusal is written in ${l}`);
}

/* Les trois boutons « Ouvrir le tiroir » passent la porte du propriétaire. */
function asked(src, name, extra, call) {
  const seen = [];
  const window = { KiwiAuthAct() {}, requireManager: (label, go, ctx, opts) => { seen.push({ label, ctx, opts }); } };
  const fn = shippedFunction(src, name, Object.assign({ window, globalThis: { window }, toast() {}, isFeatureOff: () => false,
    requireManager: window.requireManager, Promise, Date }, extra));
  call(fn);
  return seen;
}
for (const file of ['assets/caisse-accounting.js', 'assets/caisse-accounting/drawer.js']) {
  const seen = asked(read(file), 'openDrawerNoSale', {}, (fn) => fn());
  ok(seen.length === 1 && seen[0].opts && seen[0].opts.ownerOnly === true, 'restaurant (' + file + '): the drawer asks for the owner code');
}
{
  const seen = asked(read('assets/pos-boutique/drawer.js'), 'openDrawerNoSale', { pvReal: () => true }, (fn) => fn(() => {}));
  ok(seen.length === 1 && seen[0].opts && seen[0].opts.ownerOnly === true, 'boutique: the drawer asks for the owner code');
}
{
  const seen = asked(read('assets/pos-maison/drawer.js'), 'mzOpenDrawerNoSale', { switchedOff: () => false, tr: (s) => s, mzKick: () => Promise.resolve({ ok: true }) },
    (fn) => fn({ real: () => true, record() {}, toast() {} }));
  ok(seen.length === 1 && seen[0].opts && seen[0].opts.ownerOnly === true, 'maison: the drawer asks for the owner code');
}

console.log(`\n✓ ${passed} checks: opening the drawer without a sale always asks for the owner code.`);
