/* Three invented promotions: one running, one planned, one ended (one with a long name). */
export default {
  stores: ['boutique', 'maison'],
  prepare: async (page) => {
    await page.evaluate(() => {
      const key = window.KiwiBoutiqueVenueKey ? window.KiwiBoutiqueVenueKey() : 'maisonMansour';
      window.KiwiBoutiqueCatalog.use(key); window.KiwiPromos.use(key);
      const day = 86400000, now = Date.now();
      window.KiwiPromos.save({ id: 'p-run', name: 'Soldes de fin d’année sur tous les caftans et les accessoires de la collection hiver', badge: '−20 %', kind: 'percent', value: 20, scope: { type: 'tout' }, from: now - 3 * day, to: now + 10 * day });
      window.KiwiPromos.save({ id: 'p-next', name: 'Offre de printemps', badge: '−50 MAD', kind: 'amount', value: 50, scope: { type: 'tout' }, from: now + 20 * day, to: now + 30 * day });
      window.KiwiPromos.save({ id: 'p-old', name: 'Vente privée', badge: '−15 %', kind: 'percent', value: 15, scope: { type: 'tout' }, from: now - 30 * day, to: now - 20 * day });
    });
  },
};
