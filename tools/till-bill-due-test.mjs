#!/usr/bin/env node
/* « Encaisser 126,45 MAD » : le montant écrit sous l'addition est celui que le paiement prend, sur les deux écrans d'une table.
 *
 *   node tools/till-bill-due-test.mjs
 *
 * Joué à la main le 25 décembre 2026 : table 5, 140,50 MAD, remise de 10 % accordée. Devant le plan de salle la caisse demandait
 * 126,45 ; après « Ajouter des articles », le même bouton disait 140,50, sans la remise. Pareil avec une part de 70,25 prise au
 * téléphone d'un serveur. L'encaissement prenait le bon montant : l'écran seul mentait, devant le client.
 * Les vraies fonctions de la caisse, toutes les combinaisons de remise, de part prise ailleurs et de partage. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import caisseTestSource from './caisse-test-source.cjs';
import { declaration } from './js-declarations.cjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const live = caisseTestSource.FILES.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
const lift = (name) => declaration(live, name);
let checks = 0, failures = 0;
const ok = (label, good, detail) => { checks++; if (good) return console.log(`  ✓ ${label}`); failures++; console.log(`  ✗ ${label}${detail === undefined ? '' : '\n      ' + JSON.stringify(detail)}`); };
console.log('■ Le montant sous l’addition est celui que le paiement prend (tools/till-bill-due-test.mjs)');

const world = vm.createContext({ console, Math, Number, String, Array, Set, Map, Object, JSON, Boolean, Date });
vm.runInContext(`
  var window = { KiwiCaisseLang: null }, globalThis = this, IS_DEMO = false;
  var node = { hidden: false, textContent: '' }, $ = () => node;
  var phoneSeats = new Map(), tables = {}, orders = {}, tableOrders = {}, kdsOrders = [], journal = [], cart = [];
  var mode = 'salle', selectedId = '5', cashAmountOverride = null, vrapEditingNum = null, vrapView = '', vrapDiscount = null, saleClient = null;
  var splitState = { flow: null }, saved = null;
  var tableKey = (id) => 'T' + id, kkt = (k) => '[' + k + ']';
  var minor = (n) => Math.round((Number(n) || 0) * 100 + 1e-9), money = (n) => minor(n) / 100;
  /* L'habillage de l'addition n'est pas ce qui se mesure ici. */
  var lineLabel = (l) => l.name, lineHeld = () => false, promoTag = () => '', courseDecorate, counterCommentView = () => null;
  var tillKitBillLoyalty = () => ({}), tillKitLine = (l) => ({ name: l.name }), tillKitHold = () => ({}), tillKitSentAt = () => '';
  var tillKitPair = () => null, tillKitOverflowRows = () => [], tillKitShippedSend = () => '', tillKitShippedLabel = () => '';
  /* Un partage commencé sur cette caisse : l'original le relit de la note. */
  var tillKitSavedSplit = () => saved, tillKitFlowHere = () => false, tableHasOpenSplit = () => !!saved;
  function vrapDiscountAmount() { return 0; }
  ${['generateOrder', 'discountAmountFor', 'visitCollectedHere', 'visitPaidElsewhere', 'tillKitPaidElsewhere', 'tillKitDiscount', 'tillKitSplitRest', 'tillKitBill', 'currentTotal'].map(lift).join('\n')}
`, world);
const run = (src) => vm.runInContext(src, world);
run(`tables['5'] = { status: 'occupied', covers: 2 };
  tableOrders['5'] = [{ uid: 'u1', name: 'Kefta grillée', price: 68, qty: 1, sent: true }, { uid: 'u2', name: 'Tajine poulet', price: 72.5, qty: 1, sent: true }];`);

const read = (screen) => run(`mode = ${JSON.stringify(screen)}; (() => { const b = tillKitBill(); return { total: b.total, taken: currentTotal(), discount: b.discount ? b.discount.amount : 0, paid: b.split ? b.split.amount : 0 }; })()`);
const c = (n) => Math.round(n * 100);
const discounts = [null, { kind: 'pct', value: 10 }, { kind: 'amt', value: 20 }, { kind: 'pct', value: 100 }];
const elsewhere = [0, 7025, 14050];
for (const discount of discounts) for (const credit of elsewhere) {
  run(`tables['5'].discount = ${JSON.stringify(discount)}; phoneSeats.set('T5', { session: 'tsx-1', creditCents: ${credit} });`);
  const floor = read('salle'), order = read('order');
  const said = `${discount ? discount.value + (discount.kind === 'pct' ? ' % de remise' : ' MAD de remise') : 'sans remise'}, ${credit ? credit / 100 + ' MAD pris ailleurs' : 'rien pris ailleurs'}`;
  ok(`${said} : devant le plan et devant la carte, le bouton dit ${order.total}`,
    c(floor.total) === c(floor.taken) && c(order.total) === c(order.taken) && c(order.total) === c(floor.total), { floor, order });
  ok(`${said} : les deux écrans en donnent les mêmes raisons`, floor.discount === order.discount && floor.paid === order.paid
    && (!discount || order.discount < 0) && (!credit || c(floor.total) === 0 && c(floor.discount) === -14050 || order.paid < 0), { floor, order });
}

run(`tables['5'].discount = { kind: 'pct', value: 10 }; phoneSeats.set('T5', { session: 'tsx-1', creditCents: 0 });`);
ok('10 % sur 140,50 : 126,45, remise de 14,05', c(read('order').total) === 12645 && c(read('order').discount) === -1405, read('order'));
run(`saved = { parts: [{ base: 63.23, paid: true }, { base: 63.22, paid: false }] };`);
const split = [read('salle'), read('order')];
ok('un partage commencé ici : les deux écrans disent ce qui reste, la part payée en ressort', split.every((s) => c(s.total) === 6322 && c(s.paid) === -6323), split);
run('saved = null; tableOrders["5"] = []; tables["5"].discount = null;');
ok('une table vide ne doit rien', read('order').total === 0, read('order'));

if (failures) { console.log(`✗ till-bill-due · ${failures} sur ${checks}`); process.exit(1); }
console.log(`✓ till-bill-due · ${checks} contrôles`);
