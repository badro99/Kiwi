#!/usr/bin/env node
/* Le numéro d'addition d'un téléphone suit la visite (rework serveur, nuit simulée 15).
 *
 *   node tools/serveur-order-ref-test.mjs
 *
 * Nuit simulée 15 (7 déc.) : la table 3 est réglée à la caisse, et Salma y
 * prend la tablée suivante avant d'avoir vu passer « Libre ». Son téléphone
 * gardait tables['3'].orderNo = « ST-93 », le numéro de la tablée d'avant :
 * l'encaissement de la nouvelle tablée (182,50, bon montant, bonne visite)
 * partait au serveur et au reçu sous « ST-93 ». Le numéro vient maintenant de
 * la première commande ouverte de la visite en cours, et une visite qui finit
 * (svDropTableVisit) oublie le sien. On exécute les vraies fonctions
 * d'orders.js et de sync.js. */
import assert from 'node:assert/strict';
import vm from 'node:vm';
import serveurSource from './serveur-source.cjs';

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; console.log('  ✓ ' + msg); };
const src = serveurSource.functions(['serviceTableOrderRef', 'svDropTableVisit', 'svSetTable']);

function phone() {
  const c = vm.createContext({
    Object, Array, String, Number, Set, Map, Date, JSON, Math,
    tables: { '3': { status: 'ka-yaklo', covers: 2, orderNo: 'ST-93' } }, tableOrders: {}, dirtyOrders: new Set(), tableSplits: new Map(),
    serviceTableSessions: new Map([['3', 'visit-new']]), serviceTableSessionRevisions: new Map(), serviceVisitCredit: new Map(),
    serviceCanonicalOrders: new Map(), serviceOrderRef: (o) => 'ST-' + o.number,
  });
  vm.runInContext(src, c);
  return c;
}

console.log('La tablée suivante, installée sans passer par « Libre »');
{
  const c = phone();
  c.serviceCanonicalOrders.set('o105', { id: 'o105', number: 105, table: '3', session: 'visit-new', created_ts: 2, paid: false });
  ok(vm.runInContext("serviceTableOrderRef('3')", c) === 'ST-105', 'the bill carries the number of its own visit, not the previous party\'s « ST-93 »');
  ok(c.tables['3'].orderNo === 'ST-105', 'and the table now remembers that one');
}
{
  const c = phone();
  c.serviceCanonicalOrders.set('o93', { id: 'o93', number: 93, table: '3', session: 'visit-old', created_ts: 1, paid: false });
  c.serviceCanonicalOrders.set('o105', { id: 'o105', number: 105, table: '3', session: 'visit-new', created_ts: 2, paid: false });
  ok(vm.runInContext("serviceTableOrderRef('3')", c) === 'ST-105', 'an order of another visit still in memory is not this bill\'s number');
}
{
  const c = phone();
  ok(vm.runInContext("serviceTableOrderRef('3')", c) === 'ST-93', 'with no open order known yet, the number the table holds is kept');
}
console.log('Une visite qui finit');
{
  const c = phone();
  vm.runInContext("svDropTableVisit('3')", c);
  ok(!('orderNo' in c.tables['3']), 'forgets its bill number');
  ok(vm.runInContext("serviceTableOrderRef('3')", c) === 'Commande', 'so the next visit never shows it');
}

console.log(`\n${checks} checks passed`);
