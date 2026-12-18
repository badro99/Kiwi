/* Invented économat: stock with a low and an empty line, a long item name, two orders, one receipt, and service requests at every stage. */
const now = Date.UTC(2026, 11, 16, 9, 30);
const items = [
  { id: 'linge-drap-180', name: 'Drap plat 180 × 290 coton percale, blanc', unit: 'pièce', reorderLevel: 40 },
  { id: 'linge-serv', name: 'Serviette de bain', unit: 'pièce', reorderLevel: 60 },
  { id: 'amen-savon', name: 'Savon amande 30 g', unit: 'pièce', reorderLevel: 200 },
  { id: 'amen-shamp', name: 'Shampoing 30 ml', unit: 'pièce', reorderLevel: 200 },
  { id: 'cuis-huile', name: 'Huile d’olive vierge extra', unit: 'L', reorderLevel: 10 },
  { id: 'cuis-the', name: 'Thé vert à la menthe', unit: 'kg', reorderLevel: 3 },
  { id: 'bar-eau', name: 'Eau minérale 50 cl', unit: 'bouteille', reorderLevel: 120 },
  { id: 'ent-lessive', name: 'Lessive professionnelle', unit: 'L', reorderLevel: 20 },
];
const qty = { 'linge-drap-180': 112, 'linge-serv': 38, 'amen-savon': 640, 'amen-shamp': 0, 'cuis-huile': 24, 'cuis-the': 6.5, 'bar-eau': 420, 'ent-lessive': 18 };
const units = [
  { id: 'u-eco', name: 'Économat', kind: 'economat', active: true },
  { id: 'u-cuisine', name: 'Cuisine', kind: 'kitchen', active: true },
  { id: 'u-menage', name: 'Gouvernante · étages', kind: 'housekeeping', active: true },
  { id: 'u-bar', name: 'Bar de la piscine', kind: 'bar', active: true },
];
const cat = (id, unit) => ({ itemId: id, name: items.find((i) => i.id === id).name, active: true, baseUnit: unit, issueUnit: unit, purchaseUnit: unit, consumptionUnit: unit, issueToBase: 1, purchaseToBase: 1, consumptionToBase: 1 });
const line = (itemId, unit, req, o = {}) => ({ itemId, unit, qtyRequested: req, qtyApproved: 0, qtyPrepared: 0, qtyReceived: 0, resolution: 'pending', ...o });
const rq = (id, unitId, state, label, lines, o = {}) => ({ label, lines, events: [], request: { id, unitId, state, updatedTs: now - (o.age || 3600000), revision: 2, reviewRevision: o.rev || 0, acceptedRevision: o.rev || 0, cancelled: false, fulfilmentMethod: 'pickup', requesterName: o.by || 'Salma B.' } });
const requests = [
  rq('req-20261216-a1f3c', 'u-menage', 'open', 'submitted', [line('linge-drap-180', 'pièce', 60), line('linge-serv', 'pièce', 80), line('amen-shamp', 'pièce', 300), line('amen-savon', 'pièce', 300)], { age: 1200000 }),
  rq('req-20261215-77b20', 'u-cuisine', 'open', 'preparing', [line('cuis-huile', 'L', 12, { qtyApproved: 12, resolution: 'approved', qtyPrepared: 6 }), line('cuis-the', 'kg', 2, { qtyApproved: 2, resolution: 'approved' })], { rev: 1, age: 86400000, by: 'Chef Hamid' }),
  rq('req-20261214-0c9d1', 'u-bar', 'open', 'out-for-delivery', [line('bar-eau', 'bouteille', 240, { qtyApproved: 240, resolution: 'approved', qtyPrepared: 240 })], { rev: 1, age: 172800000, by: 'Youssef' }),
  rq('req-20261212-e5a08', 'u-menage', 'closed', 'received', [line('ent-lessive', 'L', 10, { qtyApproved: 10, resolution: 'approved', qtyPrepared: 10, qtyReceived: 10 })], { rev: 1, age: 345600000 }),
];
export default {
  stores: ['hotel', 'newhotel'],
  routes: {
    'GET /api/inventory/internal-requests': { ok: true, requests, confirmationSide: 'recipient', actor: { id: 'a-1', name: 'Salma B.' } },
    'GET /api/store': (r) => ({ body: new URL(r.url()).searchParams.get('feature') === 'hotel-units' ? { ok: true, data: { units } } : { ok: true, data: { items: items.map((i) => cat(i.id, i.unit)) } } }),
    'GET /api/inventory/department-catalogue': { ok: true, data: { items: items.slice(0, 6).map((i) => ({ itemId: i.id, active: true, visibility: 'visible', countingUnit: i.unit })) } },
  },
  prepare: async (page) => {
    await page.evaluate((units, catalogue) => {
      /* The demo shell refuses /api/store before it leaves the page: answer those two reads here. */
      const real = window.fetch.bind(window);
      window.fetch = (url, opts) => {
        const u = new URL(String(url && url.url || url), location.origin);
        if (u.pathname !== '/api/store') return real(url, opts);
        const data = u.searchParams.get('feature') === 'hotel-units' ? { units } : { items: catalogue };
        return Promise.resolve(new Response(JSON.stringify({ ok: true, data }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      };
    }, units, items.map((i) => cat(i.id, i.unit)));
    await page.evaluate((items, qty, now) => {
      const inv = window.KiwiInventory || (window.KiwiInventory = {});
      inv.merchant = () => 'riad-yasmina';
      inv.snapshot = () => Object.keys(qty).map((id) => ({ itemId: id, qty: qty[id], locationId: 'principal' }));
      inv.subscribe = () => () => {};
      inv.sync = async () => true;
      window.KiwiStockOperatingDay = Object.assign(window.KiwiStockOperatingDay || {}, { catalogue: () => items.map((i) => ({ id: i.id, name: i.name, unit: i.unit, reorderLevel: i.reorderLevel })) });
      window.KiwiProcurement = Object.assign(window.KiwiProcurement || {}, { doc: () => ({
        orders: [{ id: 'po-1', number: 'BC-0412', status: 'sent', expectedDate: '2026-12-19', createdAt: now - 172800000 }, { id: 'po-2', number: 'BC-0409', status: 'received', createdAt: now - 604800000, updatedAt: now - 432000000 }],
        receipts: [{ id: 'rc-1', number: 'BR-0188', externalRef: 'Facture Maroc Linge 5521', receivedAt: now - 432000000 }],
      }) });
    }, items, qty, now);
  },
  steps: ['[data-action="eco-req-open"]', '[data-action="eco-req-new"]'],
};
