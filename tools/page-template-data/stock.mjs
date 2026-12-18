/* Stock & approvisionnement: what the server adds to the demo, all invented.
 * The staff's counts (one to review with gaps, one applied without a gap, one
 * refused), the refused movements and the ranking of suppliers. The supplier
 * ledger, statement and cashbook are already full in the demo. */
const H = 3600e3, now = Date.now();
const line = (name, unit, unitCost, systemQty, countedQty, more = {}) => ({
  key: name, itemId: name, productName: name, color: '', size: '', sku: '', unit, unitCost, systemQty, countedQty,
  diff: countedQty - systemQty, varianceCost: Math.round((countedQty - systemQty) * unitCost * 100) / 100, explanation: '', note: '', ...more,
});
const count = (id, status, hours, employeeName, lines, more = {}) => ({
  id, engine: 'restaurant', status, storeId: 'cafe', storeName: 'Café Atlas', employeeId: 'e-' + id, employeeName, employeeRole: 'Barista',
  submittedAt: now - hours * H, reviewedAt: 0, reviewerName: '', totalLines: lines.length,
  totalDiff: lines.reduce((n, l) => n + l.diff, 0), totalVarianceCostMAD: lines.reduce((n, l) => n + l.varianceCost, 0),
  absVarianceCostMAD: lines.reduce((n, l) => n + Math.abs(l.varianceCost), 0), lines, ...more,
});
const counts = [
  count('c-1', 'submitted', 3, 'Mohammed-Amine Benabdeljalil', [
    line('Café en grains, torréfaction de spécialité, sac de 1 kg', 'kg', 148.5, 24, 18.5, { explanation: 'Un sac déchiré, deux jetés', note: 'Voir le bac du fond' }),
    line('Lait entier', 'L', 9.5, 60, 64), line('Sucre roux', 'kg', 22, 12, 12),
  ]),
  count('c-2', 'applied', 30, 'Salma', [line('Thé vert', 'kg', 130, 5, 5)], { reviewedAt: now - 29 * H, reviewerName: 'Yasmine' }),
  count('c-3', 'rejected', 24 * 9, 'Omar', [line('Chocolat noir 70 %', 'kg', 1845.75, 40, 2)], { reviewedAt: now - 24 * 8 * H, reviewerName: 'Yasmine' }),
];
const tab = (id) => `[data-action="stock-tab"][data-tab="${id}"]`;
const sub = (id) => `[data-action="stock-subview"][data-subview="${id}"]`;

export default {
  stores: ['cafe'],
  routes: {
    'GET /api/inventory/counts': (request) => {
      const id = new URL(request.url()).searchParams.get('id');
      return { status: 200, body: id ? { ok: true, count: counts.find((c) => c.id === id) || null } : { ok: true, counts } };
    },
    'GET /api/inventory/movements': { ok: true, movements: [], refused: [
      { itemId: 'lait', qty: -4, reason: 'sale', label: 'Lait entier', why: 'unknown_item', ts: now - 2 * H },
    ] },
  },
  steps: [tab('items'), sub('waste'), sub('counts'), '[data-action="stock-count-tab"][data-tab="rollup"]', tab('suppliers'), '[data-action="sup-open"]', tab('orders')],
};
