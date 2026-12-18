/* Invented stock movements: entries, sales, a loss, a transfer; a long product name, a zero balance. */
export default {
  stores: ['boutique'],
  prepare: async (page) => {
    await page.evaluate(() => {
      const now = Date.now(), H = 3600000;
      const row = (n, h, typeLabel, dir, qty, before, product, o = {}) => ({ id: 'm-' + n, product, variant: '', at: now - h * H, typeLabel, dir, qty, before, after: before + (dir > 0 ? qty : -qty), actor: 'Caisse', source: 'caisse', ref: 'T-' + (400 + n), note: '', ...o });
      const rows = [
        row(1, 0.3, 'Vente', -1, 1, 6, 'Caftan Signature Mansour'),
        row(2, 1, 'Réception', 1, 24, 0, 'Takchita Mariage brodée main édition limitée de la collection été', { source: 'dashboard', actor: 'Rachid', ref: 'BR-12' }),
        row(3, 3, 'Perte', -1, 2, 8, 'Foulard soie', { note: 'Abîmé au transport' }),
        row(4, 5, 'Vente', -1, 3, 3, 'Babouche brodée femme'),
        row(5, 8, 'Ajustement', 1, 1, 0, 'Châle laine', { source: 'dashboard' }),
      ];
      window.KiwiMaisonStock.list = () => rows;
    });
  },
};
