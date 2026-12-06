/* Une addition transférée sur une table déjà réglée doit pouvoir s'encaisser.
 * Browse, 6 déc. 2026 : #309 (192 MAD) passe de la table 1 à la table 5, réglée
 * à 12:53. La table 5 gardait « fermée » avec un solde ouvert, et chaque
 * encaissement levait « Addition encore ouverte » : « Cette vente n'a pas été
 * enregistrée » sur la caisse, pendant des heures. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync('assets/caisse/table-settlement.js', 'utf8') + '\nthis.create = createTableSettlement;', ctx);
const owner = lines => ({ replaceTable(t, l) { lines[t] = l; }, removeTable(t) { lines[t] = []; } });
const pay = (s, t, id, cents) => { s.bill(t, { totalCents: cents, lines: [], payments: [] }); s.addPayment(t, { id, amountCents: cents }); };

{ // Le cas de Browse, transfert puis encaissement.
  const tables = { '1': { status: 'khawya' }, '5': { status: 'khawya' } }, lines = {};
  const bills = { '1': { totalCents: 0, lines: [], payments: [] } };
  const s = ctx.create(tables, lines, id => bills[id], owner(lines));
  pay(s, '1', 'sale-298', 22800); s.settle('1');
  pay(s, '5', 'sale-305', 11900); s.settle('5');
  bills['1'] = { totalCents: 19200, lines: [], payments: [] };
  s.transfer('1', '5', { id: 'trf-1-5' });
  assert.equal(s.snapshot('5').settlement.closed, false, 'la table cible porte une addition ouverte');
  assert.equal(s.balance('5'), 19200);
  pay(s, '5', 'sale-309', 19200);
  assert.equal(s.balance('5'), 0, 'les 192 MAD sont encaissés');
  s.settle('5');
  assert.equal(s.snapshot('5').settlement.history[0].entries[0].id, 'sale-305', 'la visite de 12:53 reste dans l’historique');
}

{ // Une caisse déjà coincée (sauvegarde rechargée) se débloque au prochain encaissement.
  const stuck = { totalCents: 19200, lines: [], entries: [], allocations: [], operations: ['trf-1-5'], history: [], closed: true };
  const tables = { '5': { status: 'ka-yaklo', settlement: stuck } }, lines = {};
  const s = ctx.create(tables, lines, null, owner(lines));
  pay(s, '5', 'sale-309', 19200);
  assert.equal(s.balance('5'), 0);
}

{ // Inchangé : une note fermée et soldée ouvre une addition neuve ; on ne paie jamais plus que le solde.
  const tables = { '2': { status: 'khawya' } }, lines = {};
  const s = ctx.create(tables, lines, null, owner(lines));
  pay(s, '2', 'sale-a', 5000); s.settle('2');
  pay(s, '2', 'sale-b', 7000);
  assert.equal(s.snapshot('2').settlement.history.length, 1, 'la visite réglée part dans l’historique');
  s.bill('2', { totalCents: 7000 });
  assert.throws(() => s.addPayment('2', { id: 'sale-c', amountCents: 100 }), /supérieur au solde/);
}
console.log('PASS transfert sur une table réglée : encaissable, caisse coincée débloquée, garde du solde intacte');
