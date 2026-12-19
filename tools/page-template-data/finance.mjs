/* Analyse du menu / Marges: what a real shop sees, all invented. Thirty days of
 * tickets on its menu (one free amount, one dish no longer on the menu, refunds, a
 * discount), and the stock variance of two shops with the margin under its floor. */
const D = 864e5, now = Date.now();
const gap = (itemId, name, unit, opening, supply, closing, theoretical, waste, cost) => {
  const used = opening + supply - closing, g = Math.round((used - theoretical) * 1000) / 1000;
  return { itemId, name, unit, status: cost ? 'ok' : 'no-cost', opening, supply, closing, actualUse: used, theoretical, waste, gap: g, gapPct: theoretical ? Math.round(g / theoretical * 1000) / 10 : null, gapCents: cost ? Math.round(g * cost * 100) : null, openTs: now - 7 * D, closeTs: now - D };
};
const rows = [
  gap('v1', 'Viande hachée pur bœuf, morceaux choisis, barquette de 5 kg', 'kg', 24, 140.5, 9, 151.2, 1.5, 118.5),
  gap('v2', 'Huile d’olive vierge extra', 'L', 12, 10, 6.5, 16.4, 0, 62), gap('v3', 'Citron', 'kg', 5, 6, 3.8, 7.2, 0, 9),
  gap('v4', 'Menthe fraîche', 'botte', 20, 60, 14, 67, 0, 0),
  { itemId: 'v5', name: 'Safran', unit: 'g', status: 'one-count', theoreticalInRange: 6, theoreticalInRangeCents: 4200 },
];
const variance = {
  merchant: 'demo', scope: 'site', storeCount: 2, canEdit: true, range: { from: now - 7 * D, to: now, fromDay: new Date(now - 7 * D).toISOString().slice(0, 10), toDay: new Date(now).toISOString().slice(0, 10), days: 7 },
  sites: [{
    merchant: 'demo', name: 'Maison Témoin',
    ratios: { grossSalesCents: 124800050, discountCents: 142000, refundCents: 38050, netSalesCents: 124620000, netSalesHtCents: 113290909, soldCostCents: 51892200, returnsCostCents: 24000, refundUndetailedCents: 12000, cogsCents: 51868200, marginCents: 61422709, costPct: 45.8,
      declaredWasteCents: 61500, giftCostCents: 18000, countShrinkCents: 172000, countOverCents: 21000, wasteCents: 230500, wastePct: 0.2, consumptionCents: 52098700, consumptionPct: 46, marginOnConsumptionCents: 61192209,
      receivedCents: 1925000, returnedCents: 36000, purchasesCents: 1889000, transferInCents: 0, transferOutCents: 45000, transfersCents: -45000, supplyCents: 1844000, marginOnSupplyCents: 111446909, stockValueCents: 1312000,
      inTransitCents: 64000, inTransitPieces: 12, inTransitCount: 1, pendingPoCents: 486000, pendingPoCount: 2 },
    target: { minMarginPct: 65, thresholdCents: 73639090, maxConsumptionCents: 39651818, realMarginPct: 54, theoreticalBreached: true, breached: true, shortfallCents: 12446881 },
    coverage: { costedPct: 91.4, lineRevenueCents: 6400000, costedRevenueCents: 5849600, undetailedCents: 80000, uncosted: [{ name: 'Jus du jour', qty: 64, cents: 320000 }, { name: 'Pastilla aux fruits de mer et aux amandes', qty: 9, cents: 230450 }], ledgerNoCostRows: 1, stockNoCost: 1, creditSalesCostCents: 0, uncostedReturnCents: 0 },
    losses: [{ reason: 'vol', source: 'count', cents: 86000 }, { reason: 'perime', source: 'declared', cents: 38050, by: [{ name: 'Mohammed-Amine Benabdeljalil', cents: 30000 }, { name: 'Salma', cents: 8050 }] }, { reason: 'offert', source: 'ticket', cents: 18000 }],
    variance: { rows, countsFound: true, windows: [{ open: now - 7 * D, close: now - D }], leakCents: 61000, surplusCents: -1200, netGapCents: 59800, measured: 3, missingCount: 1, noCost: 1 },
  }],
};
const tab = (id) => `[data-fin-tab="${id}"]`;

export default {
  stores: ['cafe', 'fastfood'],
  routes: {
    'GET /api/cost-variance': (request) => (new URL(request.url()).searchParams.get('item')
      ? { status: 200, body: { item: { id: 'v1', movements: [], counts: [] } } } : { status: 200, body: variance }),
  },
  prepare: async (page) => {
    await page.evaluate(() => {
      const DAY = 864e5, S = window.KiwiMenuStore, R = window.KiwiRestaurantRecipes, v = window.KiwiVenue.getVenue();
      window.KiwiVenue.isCustom = () => true;
      if (!window.KiwiCloudDoc.currentSlug()) window.KiwiCloudDoc.currentSlug = () => 'tpl-demo';
      if (!S.items().length) S.loadExample();
      const it = S.items().filter((i) => !i.formula && +i.price > 0).slice(0, 9);
      S.updateItem(it[0].id, { name: 'Petit-déjeuner beldi complet, amlou, miel de thym et pain de la maison', price: 128.5 });
      const inv = (R.inventory && R.inventory()) || [];
      it.slice(0, 7).forEach((x, i) => inv.length && R.save(x.id, { portions: 1, ingredients: [{ stockId: inv[i % inv.length].id, name: inv[i % inv.length].name, qty: 0.02 * (i + 1), unit: inv[i % inv.length].unit }] }));
      const all = S.items(), sales = [];
      const of = (k) => all.find((x) => x.id === it[k % it.length].id);
      const l = (x, qty) => ({ itemId: x.id, name: x.name, qty, unitPrice: +x.price, total: +x.price * qty });
      for (let d = 29; d >= 0; d--) for (let n = 0; n < 4; n++) {
        const t = new Date(Date.now() - d * DAY); t.setHours([9, 13, 13, 20][n], 10 + n, 0, 0);
        if (+t > Date.now()) t.setTime(Date.now() - 6e4 * (n + 1));
        const lines = [l(of(d + n), 1 + ((d + n) % 3)), l(of(d * 2 + 1), 1)];
        if (n === 2) lines.push(l(of(4), 2));
        if (d % 9 === 0 && !n) lines.push({ itemId: 'plat-retire', name: 'Pastilla retirée de la carte', qty: 1, unitPrice: 120, total: 120 });
        if (d % 11 === 0 && !n) lines.push({ name: 'Montant libre', qty: 1, unitPrice: 35.5, total: 35.5 });
        const sum = lines.reduce((a, x) => a + x.total, 0);
        sales.push({ saleId: 'tpl-' + d + '-' + n, ts: +t, amount: d % 7 === 0 && n === 1 ? Math.round(sum * 90) / 100 : sum, method: n % 2 ? 'card' : 'cash', lines });
      }
      window.KiwiSales.addMany(v, sales);
      window.KiwiRefunds.add(v, { saleId: 'tpl-r1', ts: Date.now() - 3 * DAY, amount: 85.5 });
    });
  },
  steps: [
    tab('sales'), tab('performance'), tab('hours'),
  ],
};
