/* « Ce qui vous attend », on the home page under the living sky (assets/sky/due.js): what is said, in what order, and
 * above all what is not said: nothing unknown, nothing that nobody can act on. */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const H = 36e5, now = +new Date('2026-12-30T19:40:00'), today = '2026-12-30';
function open(lang = 'fr', shop = {}) {
  const root = { lang, dataset: { sky: 'home' }, hasAttribute: () => true, classList: { contains: () => false } };
  const menu = shop.menu || ['reservations', 'equipe', 'cheques', 'stock', 'menu', 'expenses'];
  const document = { documentElement: root, body: { dataset: { venueType: 'restaurant' } }, hidden: false, addEventListener() {}, querySelector: (s) => (menu.some((m) => s.includes(`"${m}"`)) ? {} : null) };
  class Clock extends Date { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } }
  const window = { KiwiSkyHome: { first: (t) => t, num: (v, d) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }), unit: () => 'MAD' }, KiwiVenue: { getVenue: () => 'shop', isCustom: () => false }, KiwiEnv: { isReal: () => false },
    KiwiDayReport: { today: () => today }, KiwiReservations: { get: () => ({ bookings: shop.bookings || [] }) }, KiwiStore: { get: () => ({ list: shop.expenses || [] }) } };
  vm.runInNewContext(readFileSync(new URL('../assets/sky/due.js', import.meta.url), 'utf8'), { window, document, Date: Clock, Intl, Map, CustomEvent, Event, MutationObserver: class { observe() {} }, setInterval() {}, addEventListener() {}, dispatchEvent: (e) => { if (e.type === 'kiwi:late') e.detail.take(shop.owe || null); if (e.type === 'kiwi:sample' && shop.cheques) e.detail.take(shop.cheques); if (e.type === 'kiwi:kitchen' && shop.kitchen) e.detail.take(shop.kitchen); } }, { filename: 'due.js' });
  return window.KiwiSkyDue;
}
const D = open(), weigh = (F) => D.weigh({ now, today, ...F }).map((x) => x.k), at = (h) => now + h * H, table = (o) => ({ status: 'confirmed', startAt: at(1), endAt: at(3), size: 4, who: 'Leïla', ...o });

test('nothing known, or nothing waiting, is not a line', () => { assert.equal(weigh({}).length, 0); assert.equal(weigh({ bookings: [table()], team: [], cheques: null, orders: [], off: [] }).length, 0); });
test('a table is late after a quarter of an hour, where arrivals are marked, and no longer once its time is over', () => {
  const L = [table({ startAt: at(-.3), endAt: at(1.5) })];
  assert.equal(weigh({ bookings: L, arrive: true }).join(), 'late'); assert.equal(weigh({ bookings: L, arrive: false }).join(), '');
  assert.equal(weigh({ bookings: [table({ startAt: at(-.2), endAt: at(1.5) })], arrive: true }).join(), ''); assert.equal(weigh({ bookings: [table({ startAt: at(-3), endAt: at(-1) })], arrive: true }).join(), '');
});
test('nobody is late in a team that does not use the clock', () => {
  const m = (o) => ({ name: 'Nawal', at: '18:00', start: at(-1.6), end: at(5), here: false, worked: 0, ...o });
  assert.equal(weigh({ team: [m(), m()] }).join(), ''); assert.equal(weigh({ team: [m(), m({ here: true })] }).join(), 'crew');
});
test('money to keep in the bank comes first, then people, then what can wait', () => {
  const c = (o) => ({ kind: 'cheque', amountCents: 340000, partyName: 'Volailles Atlas', ...o });
  assert.equal(weigh({ cheques: [c({ direction: 'issued', status: 'issued', dueDate: '2026-12-31' }), c({ direction: 'received', status: 'received', dueDate: '2026-12-29' }), c({ direction: 'issued', status: 'debited', dueDate: '2026-12-31' })],
    bookings: [table({ status: 'requested', startAt: at(4), endAt: at(6) }), table({ startAt: at(-.5), endAt: at(1) })], arrive: true, off: ['Tajine'], bare: { n: 3, cents: 9000 } }).join(), 'keep,late,asks,bank,off,bare');
});
test('receipts are asked for at the end of the month only, and never for a purchase that was deleted', () => {
  assert.equal(D.weigh({ now, today: '2026-12-12', bare: { n: 3, cents: 9000 } }).length, 0);
  const x = (o) => ({ date: '2026-12-10', amountCents: 5000, ...o }), said = open('fr', { expenses: [x(), x({ receiptKey: 'k' }), x({ deleted: true }), x({ date: '2026-11-30' })] }).read();
  assert.equal(said.L.length, 1); assert.equal(said.L[0].t, 'Une dépense sans ticket ce mois-ci'); assert.equal(said.L[0].s, '50\u00a0MAD à justifier avant la clôture du mois'); assert.equal(said.L[0].k, 'bare');
});
test('a name is joined as one says it, and a date or an hour is never cut in two', () => {
  const c = (partyName) => [{ kind: 'cheque', direction: 'received', status: 'received', amountCents: 184000, dueDate: '2026-12-29', partyName }], line = (who) => open('fr', { cheques: c(who) }).read().L[0].s;
  assert.equal(line('Agence Zellige'), 'Chèque d’Agence Zellige, depuis le 29\u00a0décembre'); assert.equal(line('Studio Medina'), 'Chèque de Studio Medina, depuis le 29\u00a0décembre'); assert.equal(line('Youssef'), 'Chèque de Youssef, depuis le 29\u00a0décembre');
  const b = [{ status: 'requested', startAt: +new Date('2027-01-01T20:30:00'), endAt: +new Date('2027-01-01T22:30:00'), partySize: 2, customer: { name: 'Claire' } }];
  assert.equal(open('fr', { bookings: b }).read().L[0].s, 'Claire, 2\u00a0personnes, vendredi 1\u00a0janvier à\u00a020:30'); assert.equal(open('en', { bookings: b }).read().L[0].s, 'Claire, 2\u00a0people, Friday 1\u00a0January at\u00a020:30');
});
test('a customer who is waiting right now comes before money, and only what the kitchen said is repeated', () => {
  const c = [{ kind: 'cheque', direction: 'issued', status: 'issued', dueDate: '2026-12-31', amountCents: 340000, partyName: 'Volailles Atlas' }];
  assert.equal(weigh({ cheques: c, kitchen: [{ k: 'cook', age: 26, where: 'Table 7' }, { k: 'ask', age: 5, where: 'À emporter' }] }).join(), 'wait,keep,fire'); assert.equal(weigh({ kitchen: [] }).length, 0); assert.equal(weigh({ kitchen: null }).length, 0);
  const said = (lang, kitchen) => { const x = open(lang, { kitchen, menu: ['transactions'] }).read().L[0]; return [x.t, x.s, x.a, x.to].join(' | ').replace(/\u00a0/g, ' '); };
  assert.equal(said('fr', [{ k: 'cook', age: 26, where: 'Table 7' }]), 'Une commande tarde en cuisine | Table 7, depuis 26 min | Voir la commande | transactions'); assert.equal(said('en', [{ k: 'ask', age: 5, where: 'Takeaway' }, { k: 'ask', age: 4, where: 'Table 2' }]), '2 orders are waiting to be accepted | Takeaway, for 5 min | See the orders | transactions');
});
test('a line whose page is not in this shop’s menu is not said', () => { const x = [{ date: '2026-12-10', amountCents: 5000 }]; assert.equal(open('fr', { expenses: x, menu: ['stock'] }).read(), null); });
test('several payments to come: the last day is said as each language says it', () => {
  const pay = (lang, last) => open(lang, { cheques: ['2026-12-30', last].map((dueDate) => ({ kind: 'cheque', direction: 'issued', status: 'issued', amountCents: 100000, dueDate, partyName: 'Volailles Atlas' })) }).read().L[0].s.replace(/[\u00a0\u2066-\u2069]/g, (c) => (c === '\u00a0' ? ' ' : ''));
  assert.deepEqual(['2026-12-30', '2026-12-31', '2027-01-02'].map((d) => pay('en', d)), ['2 payments will be presented today', '2 payments will be presented by tomorrow', '2 payments will be presented by 2 January']);
  assert.deepEqual(['2026-12-30', '2026-12-31', '2027-01-02'].map((d) => pay('fr', d)), ['2 paiements seront présentés aujourd’hui', '2 paiements seront présentés d’ici demain', '2 paiements seront présentés d’ici le 2 janvier']);
  assert.match(pay('ar', '2026-12-30'), /ستُقدَّم اليوم: 2$/); assert.match(pay('ar', '2026-12-31'), /حتى الغد: 2$/); assert.match(pay('ar', '2027-01-02'), /حتى يوم 2 يناير: 2$/);
});
test('an invoice the customer should have paid: after the bank and the people, before what can wait, and it opens itself', () => {
  const owe = { n: 1, cents: 835200, name: 'Atelier Nomade', due: '2026-12-13' }, c = { kind: 'cheque', amountCents: 340000, partyName: 'Volailles Atlas', direction: 'issued', status: 'issued', dueDate: '2026-12-31' };
  assert.equal(weigh({ owe, cheques: [c], off: ['Tajine'] }).join(), 'keep,owe,off'); assert.equal(weigh({ owe: null }).length, 0);
  const said = (lang, o) => { const x = open(lang, { owe: { ...owe, ...o } }).read().L[0]; return [x.t, x.s, x.a, x.to, x.ask].join(' | ').replace(/[\u00a0\u202f]/g, ' '); };
  assert.equal(said('fr'), '8 352 MAD impayés | Facture d’Atelier Nomade, échue depuis le 13 décembre | Voir la facture | invoicing | late');
  assert.equal(said('fr', { n: 3, name: 'Riad' }), '8 352 MAD impayés | 3 factures échues, la plus ancienne depuis le 13 décembre | Voir les factures | invoicing | owe');
  assert.equal(said('en'), '8 352 MAD unpaid | Invoice to Atelier Nomade, due since 13 December | See the invoice | invoicing | late'); assert.match(said('fr', { name: '' }), /Une facture échue depuis le 13 décembre/); assert.match(said('ar'), /فاتورة Atelier Nomade، حل أجلها منذ/);
});
