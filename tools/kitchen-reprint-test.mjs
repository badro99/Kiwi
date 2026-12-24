#!/usr/bin/env node
import caisseTestSource from './caisse-test-source.cjs';
/* #0063 · « la réimpression manuelle d'un bon de cuisine ne marche pas ».
 *
 * Deux ruptures dans la même chaîne :
 *  1. `printKitchenTickets` construisait `force` et le JETAIT · il ne passait
 *     à la file que `{ remote }`, donc la demande n'atteignait jamais la file ;
 *  2. `enqueue` refuse tout identifiant déjà présent au registre `done`. Cette
 *     garde est ce qui empêche la cuisine de recevoir deux fois le même plat,
 *     et elle a raison · sauf quand un humain demande expressément un
 *     deuxième papier, y compris quand le premier n'est jamais sorti
 *     (bourrage, imprimante éteinte, ticket perdu).
 *
 * Résultat : le caissier appuyait, la caisse affichait « Impression du bon
 * envoyée », et il ne se passait rien du tout.
 *
 * On exécute la vraie file.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(ROOT, 'assets/kitchen-print-queue.js'), 'utf8');
const caisse = caisseTestSource(fs.readFileSync(path.join(ROOT, 'kiwi-caisse.html'), 'utf8'));

let passed = 0;
const ok = (label, cond) => { assert.ok(cond, label); passed++; console.log(`  ✓ ${label}`); };
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));

const memory = new Map();
const printed = [];
let printerMode = 'ok';

function boot() {
  const listeners = Object.create(null);
  const context = {
    console: { log() {}, warn() {}, error() {} },
    Promise, Date, JSON, Math, Object, Array, String, Number, Boolean,
    localStorage: {
      getItem: (k) => (memory.has(k) ? memory.get(k) : null),
      setItem: (k, v) => memory.set(k, String(v)),
      removeItem: (k) => memory.delete(k),
    },
    document: { readyState: 'complete', getElementById: () => null, addEventListener() {} },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    setInterval: () => 1, clearInterval() {}, setTimeout, clearTimeout,
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    dispatchEvent(event) { (listeners[event.type] || []).forEach((fn) => fn(event)); },
    KiwiKitchenRelay: { merchant: () => 'mixmax' },
    KiwiPrinter: {
      isConnected: () => true,
      printKitchen(payload) {
        printed.push(payload);
        return Promise.resolve(printerMode === 'ok' ? { ok: true } : { ok: false, reason: 'paper-out' });
      },
    },
  };
  context.window = context;
  vm.runInNewContext(source, context, { filename: 'assets/kitchen-print-queue.js' });
  return context;
}

const app = boot();
const job = (extra) => [{
  id: 'ord-table-13:cuisson', createdAt: Date.now(),
  station: 'cuisson', payload: { title: 'CUISSON', order: '#155', items: [{ q: 1, n: 'Pizza' }] },
  ...extra,
}];

/* 1 · Le bon part une fois, et le sondage ne le rejoue pas · la garde qu'on
 *     ne veut surtout pas casser. */
app.KiwiKitchenPrint.enqueue(job(), { remote: false });
await wait();
ok('le bon sort une première fois', printed.length === 1);

app.KiwiKitchenPrint.enqueue(job(), { remote: false });
await wait();
ok('le sondage automatique ne le fait pas ressortir', printed.length === 1);

/* 2 · Le caissier demande expressément un autre papier. */
const reprint = app.KiwiKitchenPrint.enqueue(job(), { remote: false, force: true });
await wait();
ok('une réimpression demandée à la main est acceptée', reprint.accepted === 1);
ok('et le papier sort vraiment', printed.length === 2);
ok('c’est bien le même bon qui ressort',
  printed[1].order === '#155' && printed[1].title === 'CUISSON');

/* 3 · Deux réimpressions de suite · un caissier qui appuie deux fois parce
 *     que la première feuille est partie sous le passe veut deux feuilles. */
app.KiwiKitchenPrint.enqueue(job(), { remote: false, force: true });
await wait();
ok('deux demandes donnent deux papiers', printed.length === 3);

/* 4 · Et le chemin automatique n'a rien perdu de sa garde après tout ça. */
app.KiwiKitchenPrint.enqueue(job(), { remote: false });
await wait();
ok('le registre de déduplication reste intact pour le chemin automatique',
  printed.length === 3);

/* 5 · Le câblage, par le vrai printKitchenTickets : la caisse transmet `force` à
 *     la file (elle le construisait puis le jetait), et le second papier dit qu'il
 *     en est un. Identique au premier, la cuisine refaisait le plat (24 déc. 2026). */
const till = vm.createContext({
  window: app, KiwiKitchenPrint: app.KiwiKitchenPrint, Date, Map, Array, String, Object, Number, Promise,
  pad2HO: (n) => String(n).padStart(2, '0'), toast() {}, kdsStationFor: () => 'cuisson', kdsStations: () => [{ id: 'cuisson', name: 'Cuisson' }],
  kitchenPaperItems: (items) => items.map((i) => ({ qty: i.q, name: i.n })), counterTicketFields: () => ({ service: 'À EMPORTER' }),
});
vm.runInContext(caisseTestSource.declarations('printKitchenTickets'), till);
const pro = { opId: 'opd-5', opNum: 5, num: 88, type: 'takeaway', sentAt: new Date() }, dishes = [{ n: 'Harira', q: 1 }];
printed.length = 0;
till.printKitchenTickets(pro, dishes, { remote: false });
till.printKitchenTickets(pro, dishes, { remote: false });
await wait();
ok('le bon de la commande sort une fois, sans marque', printed.length === 1 && !('reprint' in printed[0]));
till.printKitchenTickets(pro, dishes, { remote: false, force: true });
await wait();
ok('ressorti à la main, il part vraiment et porte « RÉIMPRIMÉ » avec l’heure, sous le même numéro',
  printed.length === 2 && /^RÉIMPRIMÉ \d\d:\d\d$/.test(printed[1].reprint) && printed[1].order === '#5' && printed[1].time === printed[0].time);
/* La file jette un bon de plus d'une demi-heure : juste pour ce qui y attend tout
 * seul, faux pour un papier qu'on vient de demander (24 déc. 2026). */
const old = { opId: 'opd-4', opNum: 4, num: 87, type: 'takeaway', sentAt: new Date(Date.now() - 85 * 60000) };
printed.length = 0;
till.printKitchenTickets(old, dishes, { remote: false });
await wait();
ok('le bon automatique d’une commande vieille de 85 minutes ne part pas en cuisine', printed.length === 0);
till.printKitchenTickets(old, dishes, { remote: false, force: true });
await wait();
ok('redemandé à la main, il sort, avec l’heure de la commande et celle de la réimpression',
  printed.length === 1 && printed[0].order === '#4' && /^RÉIMPRIMÉ/.test(printed[0].reprint) && printed[0].time !== printed[0].reprint.slice(-5));
printed.unshift({ ...printed[0], reprint: undefined });
const paper = vm.createContext({ Uint8Array, TextEncoder });
paper.window = paper;
vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets/escpos.js'), 'utf8'), paper);
const words = (o) => Buffer.from(paper.KiwiEscPos.kitchenTicket(o)).toString('latin1');
ok('le papier le dit en grand sur 80 mm comme sur 58 mm, une seule fois ; le premier bon ne dit rien',
  ['80', '58'].every((size) => (words({ ...printed[1], paper: size }).match(/IMPRIM.? \d\d:\d\d/g) || []).length === 1)
  && !/IMPRIM/.test(words(printed[0])));
/* Le bouton « Imprimer le bon » : une réimpression forcée, et une phrase vraie. Sans
 * imprimante connectée il disait « envoyée » alors que le bon attendait dans la file. */
const press = (printerReady) => {
  const said = [], asked = [];
  const till = vm.createContext({ opTickets: new Map([['o1', { items: [{ q: 1, n: 'Pizza' }] }]]), printKitchenTickets: (order, items, options) => asked.push(options), toast: (m) => said.push(m), tr: (m) => m,
    KiwiKitchenPrint: { status: () => ({ printerReady }) } });
  till.window = till;
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets/kitchen-table-void.js'), 'utf8'), till);
  vm.runInContext("kitchenPaper.printOrder('o1')", till);
  return { asked: asked[0], said: said[0] };
};
ok('le bouton « imprimer le bon » demande bien une réimpression forcée', press(true).asked.force === true && press(true).asked.remote === false);
ok('il ne dit « envoyée » que si l’imprimante est là', press(true).said === 'Impression du bon envoyée' && /^Imprimante non connectée/.test(press(false).said));

console.log(`\nkitchen-reprint-test: ${passed} controls passed\n`);
