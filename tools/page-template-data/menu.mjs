/* Menu & modificateurs: the demo store opens on an empty menu, so its example is
 * loaded, then the awkward cases are added by hand, all invented: an archived dish,
 * two dishes off sale, a very long name, a recipe that costs more than its price,
 * one preparation, translations to check and promotions in every state. */
export default {
  stores: ['cafe', 'fastfood', 'pizzeria', 'bakery'],
  prepare: async (page) => {
    await page.evaluate(() => {
      const S = window.KiwiMenuStore, R = window.KiwiRestaurantRecipes;
      if (!S.items().length) S.loadExample();
      const it = S.items().filter((i) => !i.formula), cats = S.categories();
      if (it.length < 6 || !cats.length) return;
      S.updateItem(it[0].id, { name: 'Petit-déjeuner beldi complet, amlou, miel de thym et pain de la maison', price: 1285.5 });
      S.updateItem(it[1].id, { avail: false });
      S.updateItem(it[2].id, { avail: false, archived: false });
      S.updateItem(it[3].id, { archived: true });
      S.setI18nEntry?.('en', it[4].name, 'Orange juice, freshly pressed', 'unreviewed');
      S.savePromo?.({ name: 'Happy hour', kind: 'percent', value: 20, all: false, cats: [cats[0].id], items: [], days: [1, 2, 3, 4, 5], start: '17:00', end: '19:30', from: '', to: '', paused: false });
      S.savePromo?.({ name: 'Code été, toute la carte', kind: 'amount', value: 12.5, all: true, cats: [], items: [], days: [], start: '', end: '', from: '', to: '', paused: true, code: 'ETE10' });
      S.saveDeal?.({ name: 'Deux pour un', buy: 1, get: 1, off: 100, all: false, cats: [], items: [it[4].id], days: [], start: '', end: '', from: '2031-06-01', to: '2031-08-31', paused: false });
      const inv = (R && R.inventory && R.inventory()) || [];
      if (!R || !inv.length) return;
      const line = (s, qty) => ({ stockId: s.id, name: s.name, qty, unit: s.unit });
      R.save(it[0].id, { ingredients: inv.slice(0, 4).map((s) => line(s, 2)), portions: 1 });
      R.save(it[4].id, { ingredients: inv.slice(0, 2).map((s) => line(s, 0.05)), portions: 1 });
      const prep = R.newPrepId && R.newPrepId();
      if (prep) R.save(prep, { kind: 'prep', itemName: 'Sirop de menthe maison', ingredients: inv.slice(1, 3).map((s) => line(s, 0.2)), portions: 2, yieldUnit: 'L' });
    });
  },
  /* Two tabs stay closed or hidden on a demo store. Opened here the way a real shop
   * sees them: its tags with OrderPro on, then the till settings of its trade. */
  steps: [
    async (page) => {
      await page.evaluate(() => {
        window.KiwiConfig = window.KiwiConfig || {};
        if (window.KiwiOrderPro.merchant()) window.KiwiConfig.features = { ...window.KiwiConfig.features, orderpro: true };
        window.Kiwi.handlers['rmw-tab']({ dataset: { tab: 'menu' } });
      });
      await page.click('[data-menu-root] [data-tab="nfc"]');
    },
    async (page) => {
      await page.evaluate(() => {
        window.KiwiFoodTradeSettings.enabled = () => !!window.KiwiFoodTradeSettings.tradeOf();
        window.Kiwi.handlers['rmw-tab']({ dataset: { tab: 'menu' } });
      });
      if (await page.$('[data-menu-root] [data-tab="caisse"]')) await page.click('[data-menu-root] [data-tab="caisse"]');
    },
  ],
};
