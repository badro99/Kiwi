#!/usr/bin/env node
/* tools/drawer-always-pin-test.mjs · « Ouvrir le tiroir » : le code de la personne, à chaque fois.
 *
 * Règle du patron (21 déc. 2026, après Pasta Corner) :
 *  - le PROPRIÉTAIRE qui a ouvert la caisse avec son code ouvre le tiroir sans
 *    pavé (sa preuve de poste, jugée par le serveur) ;
 *  - toute autre personne tape SON code à chaque clic, même un gérant en poste ;
 *    un employé qui a le droit « tiroir » l'ouvre avec son code (pas seulement
 *    le propriétaire : c'est ce que 798bb83cf avait cassé) ;
 *  - une vente en espèces ouvre le tiroir seule, sans aucun code.
 * Les trois caisses (restaurant, boutique, maison) passent { ownerOnly } au
 * portier, qui lit KiwiCaissePairing.ownerGate().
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
  const cashier = gate({ ownerOnly: true }, { ownerGate: () => ({ noShift: true }) });
  ok(cashier.shift === 0 && cashier.pad === 1 && !cashier.opts.strict && typeof cashier.opts.validate !== 'function',
    'ownerOnly, someone else on shift: the pad opens and judges the code by its rights, not owner-only');
  const boss = gate({ ownerOnly: true }, { ownerGate: () => ({ noShift: false }) });
  ok(boss.shift === 1 && boss.pad === 0, 'ownerOnly, the owner on shift: no pad, the shift proof opens the drawer');
  const bare = gate({ ownerOnly: true });
  ok(bare.shift === 0 && bare.pad === 1, 'ownerOnly without the rights module: never without the pad');
  const usual = gate(undefined);
  ok(usual.shift === 1 && usual.pad === 0, 'other protected acts still accept the manager on shift (27 Nov rule kept)');
}

/* Le module des droits de la caisse : ownerGate() dit si le pavé s'ouvre. */
function loadPerms(staff) {
  const P = { isPaired: () => true };
  const win = { KiwiCaissePairing: P, KiwiEnv: { isReal: () => true }, KiwiCaisseLang: { lang: () => 'fr' }, navigator: { onLine: true },
    localStorage: { getItem: () => null, setItem() {} }, addEventListener() {}, setInterval: () => 0, KiwiStaff: staff || null };
  const doc = { readyState: 'loading', addEventListener() {}, documentElement: { lang: 'fr' } };
  win.window = win; win.document = doc;
  vm.runInNewContext(read('assets/staff-perms-till.js'), Object.assign(win, { console, JSON, Date, Math, String, Object, Array }));
  return P;
}
{
  const proof = 'ks1.abc';
  ok(loadPerms({ name: 'Rachid', role: 'Propriétaire', shiftProof: proof }).ownerGate().noShift === false
    && loadPerms({ name: 'B', role: 'owner', shiftProof: proof }).ownerGate().noShift === false, 'owner on shift: the drawer opens without the pad');
  ok(loadPerms({ name: 'Karim', role: 'Manager', shiftProof: proof }).ownerGate().noShift === true, 'manager on shift: types the code every time');
  ok(loadPerms({ name: 'Samira', role: 'Caissier', shiftProof: proof }).ownerGate().noShift === true, 'cashier on shift: types the code every time');
  ok(loadPerms({ name: 'Rachid', role: 'Propriétaire' }).ownerGate().noShift === true, 'owner without a shift proof (offline): the pad');
  ok(loadPerms(null).ownerGate().noShift === true, 'nobody on shift: the pad');
  const g = loadPerms({ name: 'Samira', role: 'Caissier', shiftProof: proof }).ownerGate();
  ok(!g.strict && typeof g.validate !== 'function', 'the drawer pad no longer refuses every code but the owner\'s (employees with the drawer right pass)');
  const catalog = read('assets/permissions-catalog.js').match(/OWNER_TITLE_LIST = (\[[^\]]*\])/)[1];
  const till = read('assets/staff-perms-till.js').match(/OWNER_TITLES = (\[[^\]]*\])/)[1];
  ok(catalog === till, 'the till knows the same owner titles as the permissions catalogue');
}

/* Le pavé 2027 (assets/kit/pin-flow.js) : sans porte stricte, un employé qui a
   le droit « tiroir » passe avec son code ; un code sans le droit est refusé. */
{
  const ctx = { console, JSON, Object, Array, String, Number, Math, Date, Promise };
  ctx.window = ctx;
  vm.runInNewContext(read('assets/kit/pin-flow.js'), ctx, { filename: 'assets/kit/pin-flow.js' });
  const F = ctx.KiwiPinFlow;
  const reply = (staff, permission) => ({ kind: 'answer', status: 200, json: true, body: { ok: true, staff, ...(permission ? { permission } : {}) } });
  const drawer = { act: { kind: 'open_drawer' }, owner: null };
  ok(!!F.classify('manager', reply({ id: 's', name: 'Samira', role: 'Caissier' }, { id: 'sales.drawer', granted: true, configured: true }), drawer).success,
    '2027 pad: an employee holding the drawer right opens it with her code');
  ok(!F.classify('manager', reply({ id: 's', name: 'Samira', role: 'Caissier' }, { id: 'sales.drawer', granted: false, configured: true }), drawer).success,
    '2027 pad: a code without the drawer right is refused');
  ok(!!F.classify('manager', reply({ id: 'o', name: 'Rachid', role: 'Proprietaire' }), drawer).success, '2027 pad: the owner code opens the drawer');
}

/* Une vente en espèces ouvre le tiroir seule : aucun pavé, aucun code. */
{
  const src = read('assets/caisse-accounting.js');
  const body = src.slice(src.indexOf('function openCashDrawer()'), src.indexOf('function openCashDrawer()') + 400);
  ok(/H\.openDrawer\(\)/.test(body) && !/requireManager|openAuthorization/.test(body), 'cash sale: the drawer kick never asks for a code');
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
  ok(seen.length === 1 && seen[0].opts && seen[0].opts.ownerOnly === true, 'restaurant (' + file + '): the drawer goes through the drawer gate');
}
{
  const seen = asked(read('assets/pos-boutique/drawer.js'), 'openDrawerNoSale', { pvReal: () => true }, (fn) => fn(() => {}));
  ok(seen.length === 1 && seen[0].opts && seen[0].opts.ownerOnly === true, 'boutique: the drawer goes through the drawer gate');
}
{
  const seen = asked(read('assets/pos-maison/drawer.js'), 'mzOpenDrawerNoSale', { switchedOff: () => false, tr: (s) => s, mzKick: () => Promise.resolve({ ok: true }) },
    (fn) => fn({ real: () => true, record() {}, toast() {} }));
  ok(seen.length === 1 && seen[0].opts && seen[0].opts.ownerOnly === true, 'maison: the drawer goes through the drawer gate');
}

console.log(`\n✓ ${passed} checks: the drawer asks each person their own code, the owner on shift opens it directly, sales never ask.`);
