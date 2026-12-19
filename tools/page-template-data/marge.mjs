/* Marge réelle: the demo shows no figure on purpose, so this is the only view of the
 * real page. All invented: seven days of tickets on six channels, one dish without a
 * cost, a refund, rates, packaging and fixed costs, and a stock count with losses. */
const cents = (mad) => Math.round(mad * 100);
const ratios = {
  declaredWasteCents: cents(115.5), giftCostCents: cents(36), lostDeliveryCents: cents(0),
  countShrinkCents: cents(98), countOverCents: cents(21), wasteCents: cents(228.5),
};

export default {
  stores: ['cafe', 'fastfood', 'pizzeria', 'bakery'],
  routes: { 'GET /api/cost-variance': { sites: [{ merchant: 'tpl-demo', ratios, variance: { countsFound: true } }] } },
  prepare: async (page) => {
    await page.evaluate(() => {
      const env = window.KiwiEnv, was = env.isReal.bind(env), v = window.KiwiVenue.getVenue(), DAY = 864e5;
      /* A real session for this page alone: the rest of the dashboard stays the demo shop. */
      env.isReal = () => /marge-reelle/.test(new Error().stack || '') || was();
      const shop = Object.assign({}, window.KiwiVenue.getCurrentVenueData(), { slug: 'tpl-demo' });
      window.KiwiVenue.getCurrentVenueData = () => shop;
      const dishes = [['Tajine de poulet aux citrons confits et olives violettes', 95, 31.4], ['Café noir', 12, 1.8], ['Msemen miel', 14, 3.2], ['Couscous royal du vendredi', 140, 58.5], ['Jus du jour', 25, null]];
      const ways = [['dining', 'Salma'], ['terrace', 'Mohammed-Amine Benabdeljalil'], ['takeaway', 'Karim'], ['glovo', ''], ['livraison', 'Karim'], ['phone', 'Salma']];
      const sales = [];
      for (let d = 6; d >= 0; d--) for (let n = 0; n < 24; n++) {
        const t = new Date(Date.now() - d * DAY); t.setHours([9, 12, 13, 20][n % 4], 5 + n, 0, 0);
        if (+t > Date.now()) t.setTime(Date.now() - 6e4 * (n + 1));
        const [channel, server] = ways[(n + d) % ways.length], lines = [0, 1].map((i) => {
          const [name, price, cost] = dishes[(n * 2 + d + i) % dishes.length], qty = 1 + ((n + i) % 3);
          return Object.assign({ itemId: 'tpl-dish-' + name.length, name, qty, unitPrice: price, total: price * qty }, cost == null ? {} : { unitCost: cost });
        });
        sales.push({ saleId: `tpl-mr-${d}-${n}`, ts: +t, channel, server, method: n % 2 ? 'card' : 'cash', amount: lines.reduce((a, l) => a + l.total, 0), lines });
      }
      window.KiwiSales.addMany(v, sales);
      window.KiwiRefunds.add(v, { saleId: 'tpl-mr-r1', ts: Date.now() - 2 * DAY, amount: 120.5 });
      const C = window.KiwiCharges, result = C.result;
      C.result = (o) => { const n = o.days.length, base = 980 * n, variable = 64.5 * n, social = 220 * n;
        return Object.assign(result(o), { staff: { base, variable, social, total: base + variable + social, socialSet: true }, fixed: { total: 575.03 * n, lines: [] }, extras: { state: 'ok', total: 1840.5, list: [{ cat: 'repairs', amount: 1200 }, { cat: 'transport', amount: 640.5 }] } }); };
      C.breakEven = () => ({ salesNeeded: 84500, soldSoFar: 61240.5, month: '2026-12' });
      const doc = window.KiwiCharges.doc, from = '2026-01';
      window.KiwiCharges.doc = () => Object.assign(doc(), {
        lines: [['rent', 'Loyer', 14000], ['utilities', 'Électricité et eau', 3250.75]].map(([cat, label, amount]) => ({ id: 'tpl-' + cat, label, cat, freq: 'month', versions: [{ from, amount }], until: null, updatedAt: 1 })),
        commissions: { methods: { card: 1.5 }, channels: { glovo: 28 }, fees: {} },
        packaging: { channels: { takeaway: 2.5, glovo: 3.5, livraison: 3.5 }, items: {} },
      });
    });
  },
  steps: ['[data-mr-row="goods"]', '[data-mr-row="losses"]', '[data-mr-period="septJours"]'],
};
