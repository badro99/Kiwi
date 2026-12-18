/* Invented books of a dry cleaner, for the page template checker: orders at every stage (received, in progress, ready and
 * notified, ready and not yet notified, late, handed over, cancelled), garments with notes, one long name, one zero balance.
 * Every name and number is made up. The slug matches the seeded store `pressing` of tools/page-template-lib.mjs. */
const SLUG = 'tpl-pressing';
const H = 3600000, D = 24 * H;
const t0 = Date.now();
const at = (ms) => new Date(t0 + ms).toISOString();
const piece = (n, label, itemId, status, services, extra = {}) => ({ id: 'p' + n, label, itemId, variantId: '', status, services, photos: 0, notes: false, ...extra });
const order = (id, name, phone, drop, ready, pieces, o = {}) => ({
  id, customer: { name, phone, b2b: !!o.b2b }, droppedAt: at(drop), readyAt: at(ready), collectedAt: o.collected ? at(o.collected) : '',
  status: o.status || 'recu', pieces, rack: o.rack || '', refundDue: 0, refundEntry: null, cancelledAt: o.cancelledAt ? at(o.cancelledAt) : '',
  cancelledBy: o.cancelledBy || null, notified: !!o.notified, notification: o.notification || null,
  total: o.total, paid: o.paid, due: o.due, channel: 'counter', updatedAt: t0 - (o.age || 0),
});
const actor = { id: 'u1', name: 'Salma Idrissi' };
export const orders = [
  order('PR-0412', 'Nadia El Fassi', '0661 00 12 34', -2 * H, 2 * D, [piece(1, 'Chemise', 'chemise', 'recu', ['repassage']), piece(2, 'Pantalon', 'pantalon', 'recu', ['sec'])], { total: 53, paid: 20, due: 33 }),
  order('PR-0411', 'Yassine Berrada', '0662 45 67 89', -20 * H, 1 * D, [piece(3, 'Costume 2 pièces', 'costume', 'trait', ['sec'], { notes: true }), piece(4, 'Chemise', 'chemise', 'trait', ['lavage'])], { total: 95, paid: 0, due: 95 }),
  order('PR-0409', 'Société Atlas Hôtellerie et Restauration du Nord', '0539 00 11 22', -2 * D, -3 * H, [piece(5, 'Drap', 'drap', 'pret', ['lavage']), piece(6, 'Housse de couette', 'housse', 'pret', ['lavage']), piece(7, 'Nappe', 'nappe', 'pret', ['lavage']), piece(8, 'Nappe', 'nappe', 'pret', ['lavage'])], { b2b: true, total: 2350.5, paid: 1000, due: 1350.5, rack: 'A12', status: 'pret' }),
  order('PR-0408', 'Imane Lahrichi', '0670 33 44 55', -2 * D, -1 * D, [piece(9, 'Caftan · takchita', 'caftan', 'pret', ['sec'], { notes: true })], { total: 120, paid: 120, due: 0, rack: 'B03', notified: true, status: 'pret', notification: { at: at(-5 * H), by: actor, channel: 'whatsapp' } }),
  order('PR-0405', 'Omar Tazi', '0661 98 76 54', -4 * D, -2 * D, [piece(10, 'Veste cuir', 'veste_cuir', 'trait', ['sec']), piece(11, 'Baskets', 'baskets', 'trait', ['lavage'])], { total: 250, paid: 100, due: 150, rack: 'C07' }),
  order('PR-0401', 'Khadija Ouazzani', '0655 22 33 44', -6 * D, -4 * D, [piece(12, 'Robe', 'robe', 'livre', ['sec']), piece(13, 'Jupe', 'jupe', 'livre', ['sec'])], { total: 66, paid: 66, due: 0, collected: -3 * D, status: 'livre' }),
  order('PR-0399', 'Rachid Amrani', '0666 11 22 33', -7 * D, -5 * D, [piece(14, 'Pull', 'pull', 'livre', ['lavage'])], { total: 22, paid: 22, due: 0, collected: -4 * D, status: 'livre' }),
  order('PR-0403', 'Sara Chraibi', '0677 55 66 77', -5 * D, -3 * D, [piece(15, 'Manteau', 'manteau', 'recu', ['sec'])], { total: 60, paid: 30, due: 0, cancelledAt: -4 * D, cancelledBy: { id: 'u1', name: 'Salma Idrissi', role: 'owner' }, status: 'annule' }),
];
orders[orders.length - 1].refundDue = 30;
/* Collection and delivery rounds: one late, one done, one with two stops, a long address. */
const day = (n) => { const d = new Date(t0 + n * D); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const stop = (id, kind, name, phone, address, n, slot, extra = {}) => ({ id, kind, name, phone, address, day: day(n), slot, orderId: '', note: '', done: 0, deleted: 0, createdAt: t0 - 1000 - Object.keys(extra).length, updatedAt: t0 - 500, ...extra });
const rounds = JSON.stringify({
  stops: [
    stop('st-1', 'collecte', 'Nadia El Fassi', '0661 00 12 34', '12 rue de Fès, appartement 4, résidence Les Orangers, Tanger', 0, 'matin', { note: 'Sonner deux fois' }),
    stop('st-2', 'livraison', 'Société Atlas Hôtellerie et Restauration du Nord', '0539 00 11 22', 'Zone industrielle Gzenaya, lot 18, Tanger', 0, 'matin', { orderId: 'PR-0409' }),
    stop('st-3', 'collecte', 'Imane Lahrichi', '0670 33 44 55', '4 avenue Hassan II', 0, 'aprem', { done: t0 - 3600000 }),
    stop('st-4', 'livraison', 'Omar Tazi', '0661 98 76 54', '27 boulevard Mohammed V', -1, 'soir'),
    stop('st-5', 'collecte', 'Rachid Amrani', '0666 11 22 33', '9 rue Ibn Battouta', 1, 'matin'),
  ],
  settings: { driverPhone: '0612 34 56 78' },
});
export const storage = {
  ['kiwi:pressing-ops:v1:' + SLUG]: JSON.stringify(orders),
  ['kiwiPressingRounds:' + SLUG]: rounds,
  ['kiwiPressingRounds:v-' + SLUG]: rounds,
};
export const routes = {};
export default { stores: ['pressing'], routes, storage };
