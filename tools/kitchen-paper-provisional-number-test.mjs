#!/usr/bin/env node
/* Le bon de cuisine d'une commande partie sans numéro du serveur porte la
 * marque « L », comme la caisse et l'écran cuisine (ticketNo).
 *
 * Nuit de service (tools/service-night.mjs, 5 déc.) : la seconde caisse perd
 * le réseau 25 s pendant des ventes à emporter. Le bon sort sur son compteur
 * local, « #128 », alors que le serveur a déjà donné le 128 à la table 1 :
 * la cuisine tient deux bons #128, et la commande (devenue #138) n'a aucun
 * bon à son numéro. L'en-tête du papier lisait `order.num` brut au lieu de la
 * marque provisoire que portent déjà la caisse et l'écran cuisine.
 *
 * On exécute le vrai printKitchenTickets (le bundle et sa part) avec une file
 * d'impression factice et on lit l'en-tête du bon. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) { passes++; console.log('  ✓ ' + m); } else { fails++; console.log('  ✗ ' + m); } };

function slice(src, start) {
  const i = src.indexOf(start);
  if (i < 0) throw new Error('missing ' + start);
  let depth = 0, j = src.indexOf('{', i);
  for (; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}' && --depth === 0) break;
  }
  return src.slice(i, j + 1);
}

function printer(file) {
  const fn = slice(readFileSync(join(ROOT, file), 'utf8'), 'function printKitchenTickets(order, items, options)');
  const plans = [];
  const KiwiKitchenPrint = { enqueue: (plan) => { plans.push(plan); return { accepted: plan.length }; } };
  const window = { KiwiKitchenPrint };
  const make = new Function('window', 'KiwiKitchenPrint', 'pad2HO', 'kdsStationFor', 'kdsStations', 'kitchenPaperItems', 'toast',
    fn + '\nreturn printKitchenTickets;');
  const print = make(window, KiwiKitchenPrint, (n) => String(n).padStart(2, '0'), () => 'cuisine', () => [{ id: 'cuisine', name: 'Cuisine' }],
    (items) => items.map((i) => ({ qty: i.q, name: i.n })), () => {});
  return (order) => { plans.length = 0; print(order, [{ n: 'Pastilla', q: 1, stations: ['cuisine'] }]); return plans[0][0].payload; };
}

for (const file of ['assets/caisse-kitchen.js', 'assets/caisse-kitchen/kitchen-paper.js']) {
  console.log(file);
  const head = printer(file);
  const at = new Date(2026, 11, 6, 5, 7);
  ok(head({ num: 128, type: 'takeaway', sentAt: at, provisionalNumber: true }).order === '#L128',
    'hors ligne, le bon porte « #L128 » : jamais un numéro que le serveur donne à une autre commande');
  ok(head({ num: 128, opNum: 138, type: 'takeaway', sentAt: at, provisionalNumber: false }).order === '#138',
    'avec le numéro du serveur, le bon porte ce numéro');
  ok(head({ num: 128, opNum: 138, type: 'takeaway', sentAt: at, provisionalNumber: true }).order === '#138',
    'le numéro du serveur gagne sur la marque');
  ok(head({ num: 64, type: 'dineIn', table: '4', sentAt: at, provisionalNumber: true }).order === '#L64',
    'une tournée de table partie hors ligne porte la marque elle aussi');
  ok(head({ num: 64, type: 'dineIn', table: '4', sentAt: at }).order === '#64',
    'un bon qui n\'a pas tenté le relais garde son compteur (on ne marque que ce qu\'on sait provisoire)');
}

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
