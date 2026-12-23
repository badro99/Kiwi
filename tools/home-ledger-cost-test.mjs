/* L'accueil ne relit pas toute l'histoire du commerce à chaque image.
 *
 * Les anneaux par canal (channel-sales.js) et la ligne des livraisons
 * (delivery.js) repassent à chaque mutation de la page : 86 fois pendant une
 * ouverture. Sur 10 000 ventes, une demi-seconde de téléphone pour le premier,
 * un quart pour le second. Le registre est rendu figé tant qu'il n'a pas bougé :
 * il se lit une fois. Ce test compte les ventes relues, et vérifie que les
 * montants affichés restent ceux d'un calcul naïf, réglages changés compris.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (file) => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const NOW = 1798040000000, DAY = 86400000;
let reads = 0;

/* Des ventes dont chaque lecture du canal se compte. */
const CHANNELS = ['salle', 'salle', 'salle', 'Glovo', 'glovo', 'livraison', 'emporter', '', 'yassir', 'pfjumia', 'pfvieux'];
function ledger(n, seed = 7) {
  let s = seed; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  return Object.freeze(Array.from({ length: n }, (_, i) => {
    const channel = CHANNELS[Math.floor(rnd() * CHANNELS.length)];
    const row = { ts: NOW - Math.floor(rnd() * 40 * DAY), amount: Math.round(rnd() * 20000) / 100 * (rnd() < 0.02 ? -1 : 1), method: rnd() < 0.6 && /^(glovo|pf)/i.test(channel) ? 'platform' : 'cash', voided: rnd() < 0.03, label: 'T-' + i };
    Object.defineProperty(row, 'channel', { enumerable: true, get() { reads++; return channel; } });
    return Object.freeze(row);
  }));
}

/* Une page réduite à ce que les deux fichiers touchent. */
let sales = ledger(10000), drawn = null, mutate = null;
const card = { insertAdjacentElement(_, el) { drawn = el; }, querySelectorAll: () => [] };
const node = () => ({ attrs: {}, className: '', innerHTML: '', style: {}, setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k]; }, remove() { drawn = null; }, appendChild() {} });
const document = {
  readyState: 'complete', body: node(), head: node(), documentElement: node(), addEventListener() {}, dispatchEvent() {}, getElementById: () => null,
  createElement: node, querySelectorAll: () => [],
  querySelector: (sel) => /vexel-rings$/.test(sel) ? card : /kdl-split$/.test(sel) ? drawn : null,
};
const range = [NOW - 7 * DAY, Infinity];
const window = {
  Kiwi: { modal() {} }, KiwiVenue: { getVenue: () => 'v' }, KiwiSales: { list: () => sales }, KiwiDateRange: { bounds: () => range },
  dispatchEvent() {}, addEventListener() {},
};
let clock = NOW;
class Clock extends Date { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } }
class Observer { constructor(fn) { mutate = fn; } observe() {} }
const ctx = vm.createContext({ window, document, localStorage: { getItem: () => null, setItem() {} }, MutationObserver: Observer, requestAnimationFrame: (fn) => fn(), setTimeout: () => 0, CustomEvent: class {}, Event: class {}, Date: Clock, Intl, console });
window.window = window;
window.KiwiStore = { define(_, spec) { let d = spec.blank(); const subs = []; return { get: () => d, set(next) { d = next; subs.forEach((fn) => fn()); }, subscribe: (fn) => subs.push(fn) }; } };
vm.runInContext(read('assets/channel-sales.js'), ctx);
vm.runInContext(read('assets/delivery.js'), ctx);
const D = window.KiwiDelivery, C = window.KiwiChannelSales;

/* Les réglages : Glovo versé le 5 et le 20, une plateforme retirée qui doit encore de l'argent. */
const settings = D.doc();
settings.platforms = { glovo: { on: true, at: 1, payH: [{ at: 1, days: [5, 20] }] }, pfjumia: { on: true, name: 'Jumia', at: 1 }, pfvieux: { on: false, deleted: true, name: 'Vieux', at: 1, payH: [{ at: 1, days: [28] }] } };
settings.house = { on: true, fee: 10, at: 1 };
D.store.set(settings);
const pay = window.KiwiDeliveryPay;

const plain = (html) => html.replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0\u202f]+/g, ' ');
const mad = (cents) => plain(Math.round(cents / 100).toLocaleString('fr-FR') + ' MAD');
function naive() {                                   // l'ancien calcul, ligne à ligne sur tout le registre
  const by = {};
  sales.forEach((x) => { const t = pay.revenueTs(x); if (!x.voided && +x.amount > 0 && t >= range[0] && t < clock + 1 && D.isChannel(x.channel)) { const k = String(x.channel).toLowerCase(); by[k] = (by[k] || 0) + Math.round(+x.amount * 100); } });
  return { by, due: pay.pending(sales, clock) };
}
function check(what) {
  mutate();
  const text = plain(drawn ? drawn.innerHTML : ''), want = naive();
  Object.keys(want.by).forEach((k) => assert.ok(text.includes(mad(want.by[k])), `${what} : ${k} ${mad(want.by[k])} attendu dans « ${text} »`));
  want.due.forEach((d) => assert.ok(text.includes(mad(d.cents)), `${what} : versement à venir ${d.id} ${mad(d.cents)}`));
  return want;
}

const first = check('au premier affichage');
assert.deepEqual(Object.keys(first.by).sort(), ['glovo', 'livraison', 'pfjumia', 'yassir'], 'le jeu de ventes contient chaque sorte de livraison');
assert.equal(Array.from(first.due, (d) => d.id).sort().join(), 'glovo,pfvieux', 'et des versements à venir, une plateforme retirée comprise');
reads = 0; for (let i = 0; i < 86; i++) mutate();
assert.equal(reads, 0, 'rien n’a bougé : aucune vente relue');
console.log(`  ✓ 86 images de plus : aucune des ${sales.length} ventes relue`);

sales = ledger(9000, 11); check('après une vente');                      // le registre a changé : nouveau tableau
range[0] = NOW - 30 * DAY; check('après un changement de période');
const paid = first.by.glovo; settings.platforms.glovo.payH = []; D.store.set({ ...settings });
assert.notEqual(check('après un changement de réglages').by.glovo, paid);
clock += 31 * DAY; assert.equal(check('un mois plus tard').due.length, 0, 'les versements sont tombés');
clock = NOW;
console.log('  ✓ montants égaux au calcul naïf : registre changé, période changée, versements d’une plateforme retirée compris');

/* Les anneaux : mêmes plateformes trouvées, registre figé lu une seule fois. */
const trades = { base: () => 'restaurant' }, ids = ['dining', 'takeaway', 'delivery'];
const seenBy = (rows) => C.rings(ids, rows, 'MA', trades, 'restaurant').join();
const expected = seenBy(sales.map((x) => ({ ...x, channel: x.channel })));   // une copie non figée est relue en entier
reads = 0; assert.equal(seenBy(sales), expected); const once = reads;
reads = 0; for (let i = 0; i < 50; i++) assert.equal(seenBy(sales), expected);
assert.equal(reads, 0, 'un registre figé ne se relit pas');
assert.ok(once >= sales.length * 0.9);
const live = [{ amount: 10, channel: 'salle' }]; const before = seenBy(live); live.push({ amount: 12, channel: 'kooul' });
assert.notEqual(seenBy(live), before, 'un tableau encore modifiable est relu à chaque fois');
console.log('  ✓ anneaux par canal : une lecture par registre, les mêmes plateformes');
console.log('✓ home-ledger-cost-test : l’accueil lit le registre une fois');
