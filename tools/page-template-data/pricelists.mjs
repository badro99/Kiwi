/* Invented price lists: the shelf price, a wholesale list with a long name, an empty online list. */
const list = (id, name, o = {}) => ({ id, name, isMain: false, channels: [], sites: [], updatedAt: 1, archived: false, priceCount: 0, clientCount: 0, ...o });
const lists = [
  list('main', 'Tarif principal', { isMain: true, defaultName: true }),
  list('pl-gros', 'Gros · revendeurs et boutiques partenaires', { channels: ['invoices'], priceCount: 14, clientCount: 2 }),
  list('pl-web', 'Boutique en ligne', { channels: ['online'] }),
];
const routes = {
  'GET /api/price-lists': { ok: true, lists },
  'GET /api/price-lists/prices': { ok: true, prices: [] },
  'GET /api/price-lists/clients': { ok: true, clients: [{ clientId: 'c-demo-1', listId: 'pl-gros' }, { clientId: 'c-demo-2', listId: 'pl-gros' }] },
  'GET /api/price-lists/sales': { ok: true, days: 30, since: 0,
    lists: [{ listId: 'pl-gros', name: lists[1].name, sales: 12, grossCents: 4825000, refundCents: 120000, refunds: 1, amountCents: 4705000, flagged: 1 }, { listId: 'pl-web', name: 'Boutique en ligne', sales: 0, grossCents: 0, refundCents: 0, refunds: 0, amountCents: 0, flagged: 0 }],
    unattributed: { count: 1, cents: 35000 },
    flags: [{ saleId: 's-demo-1', ref: 'T-1042', amountCents: 350000, method: 'cash', reason: 'no-approval', note: '', saleTs: Date.UTC(2026, 11, 16, 14), listId: 'pl-gros' }] },
};
/* The sample shop answers by itself (assets/price-lists-demo.js): here the invented lists answer first, by the same door. */
const answer = (R) => window.addEventListener('kiwi:sample-prices', (e) => { const d = e.detail, r = R['GET /api/price-lists' + String(d.path || '').split('?')[0]]; if (r && !d.body) { e.stopImmediatePropagation(); d.take(r); } }, true);
export default {
  stores: ['boutique'],
  /* One customer known to the book, the other deleted since (the server only sends ids). */
  prepare: async (page) => { await page.evaluate(answer, routes); await page.evaluate(() => { window.KiwiClients.list = () => [{ id: 'c-demo-1', name: 'Maison Idrissi', phone: '0661 23 45 67' }]; }); },
  routes,
  steps: ['[data-action="pl-open"][data-arg="pl-gros"]'],
};
