#!/usr/bin/env node
/* Le plan se relit, la table vivante reste (rework serveur, étape 8).
 *
 *   node tools/serveur-floor-refresh-test.mjs
 *
 * Toutes les six secondes, le téléphone relit sa fiche employé (le plan de la
 * salle, les serveurs, les zones) et, en parallèle, les événements de service.
 * applyEmployeeLive (assets/serveur/session.js) refaisait chaque table à neuf :
 *   · les couverts repartaient au nombre de places (2 personnes à une table de
 *     4 lisaient « 4 couverts » jusqu'à l'instantané suivant, et la réponse
 *     arrivée la dernière décidait de ce que voyait le serveur) ;
 *   · le numéro de commande et l'heure d'ouverture tombaient ;
 *   · une table que le téléphone venait d'installer, sans instantané encore,
 *     redevenait « libre » ;
 *   · surtout, chaque table devenait un NOUVEL objet : un geste qui tenait la
 *     table pendant une attente réseau (encaissement, déplacement) lisait et
 *     écrivait ensuite une table morte.
 * On exécute la vraie fonction, lue dans son fichier, sur un faux noyau. */
import assert from 'node:assert/strict';
import vm from 'node:vm';
import serveurSource from './serveur-source.cjs';

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; console.log('  ✓ ' + msg); };

const src = serveurSource.functions(['applyEmployeeLive', 'tableSeats']);
function phone() {
  const c = vm.createContext({
    Object, Array, String, Number, Set, Map, Date, JSON, Math,
    liveEmployeeState: null, employeeStoreZone: '', currentUser: '', svStoreName: '',
    shiftStart: null, servers: {}, teamMessageSeen: new Set(), SCHEDULE_DATA: {},
    tables: {}, serviceStateVersion: new Map(), serviceTableSessions: new Map(),
    isEmployeePaused: () => false, tickClock() {}, loadServiceHistory() {}, serviceNotify() {},
    employeeSchedule: () => ({}),
    document: { querySelectorAll: () => [], getElementById: () => null },
  });
  vm.runInContext(src, c);
  return c;
}
const plan = (tables) => ({
  employee: { id: 'w1', name: 'Nora' }, merchant: 'resto',
  colleagues: [{ id: 'w1', name: 'Nora' }],
  floor: { zones: [{ id: 'salle', name: 'Salle' }, { id: 'terrasse', name: 'Terrasse' }], staff: [], tables },
});
const T = (num, seats, extra = {}) => ({ id: 't' + num, num: String(num), seats, zone: 'salle', ...extra });

/* 1. Une table installée sur ce téléphone : visite connue du serveur, pas encore d'instantané. */
{
  const c = phone();
  c.applyEmployeeLive(plan([T(5, 4), T(6, 2)]));
  const held = c.tables['5'];
  Object.assign(held, { status: 'ka-yaklo', covers: 2, elapsed: 7, orderNo: 'NOR-12', openedTs: 1000 });
  c.serviceTableSessions.set('5', 'visit-5');
  c.applyEmployeeLive(plan([T(5, 4, { zone: 'terrasse' }), T(6, 2)]));
  const t = c.tables['5'];
  ok(t === held, 'la table relue reste le même objet : un geste qui la tient pendant une attente lit la table vivante');
  ok(t.status === 'ka-yaklo', 'une table installée ici ne redevient pas « libre » avant son premier instantané');
  ok(t.covers === 2 && t.seats === 4, 'les couverts de la tablée restent (2), les places viennent du plan (4)');
  ok(t.orderNo === 'NOR-12' && t.openedTs === 1000 && t.elapsed === 7, 'numéro de commande, heure d\'ouverture et minutes restent');
  ok(t.zone === 'terrasse' && t.zoneLabel === 'Terrasse', 'la géométrie du plan, elle, suit la relecture');
}

/* 2. Une table connue par un instantané de service garde ses couverts. */
{
  const c = phone();
  c.applyEmployeeLive(plan([T(3, 6)]));
  Object.assign(c.tables['3'], { status: 'bgha-ykhlass', covers: 3, paidAt: undefined });
  c.serviceStateVersion.set('3', { status: 'bgha-ykhlass', ts: 1 });
  c.applyEmployeeLive(plan([T(3, 6)]));
  ok(c.tables['3'].covers === 3 && c.tables['3'].status === 'bgha-ykhlass', 'une addition demandée garde ses 3 couverts à une table de 6');
}

/* 3. Rien de vivant : le plan décide (les tables d'exemple ne fuient pas dans un vrai service). */
{
  const c = phone();
  c.applyEmployeeLive(plan([T(1, 4)]));
  Object.assign(c.tables['1'], { status: 'ka-yaklo', covers: 2, orderNo: 'DEMO-1' });
  c.applyEmployeeLive(plan([T(1, 4)]));
  const t = c.tables['1'];
  ok(t.status === 'khawya' && t.covers === 4 && !('orderNo' in t), 'sans visite ni instantané, la table repart libre, aux places du plan');
}

/* 4. Une table libérée (couverts 0) reprend les places du plan ; une table retirée du plan disparaît. */
{
  const c = phone();
  c.applyEmployeeLive(plan([T(8, 4), T(9, 2)]));
  c.serviceStateVersion.set('8', { status: 'khawya', ts: 1 });
  Object.assign(c.tables['8'], { status: 'khawya', covers: 0 });
  c.applyEmployeeLive(plan([T(8, 4)]));
  ok(c.tables['8'].covers === 4, 'une table libérée affiche de nouveau ses places');
  ok(!('9' in c.tables), 'une table retirée du plan disparaît');
}

console.log(`✓ serveur-floor-refresh-test : ${checks} contrôles`);
