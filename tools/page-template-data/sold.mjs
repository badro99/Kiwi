/* Invented tickets for the « Vendus » page: cash, card and a courier ticket, a long item name, a large amount. */
export default {
  stores: ['boutique'],
  prepare: async (page) => {
    await page.evaluate(() => {
      const now = Date.now(), H = 3600000;
      const line = (name, qty, total) => ({ name, qty, total });
      const sale = (id, h, amount, method, lines) => ({ id, ref: 'T-' + id.slice(-3), ts: now - h * H, amount, method, lines, status: 'paid' });
      const sales = [
        sale('s-101', 0.2, 3500, 'cash', [line('Caftan Signature Mansour', 1, 3500)]),
        sale('s-102', 0.5, 1240, 'card', [line('Foulard soie', 2, 480), line('Babouche brodée femme', 2, 760)]),
        sale('s-103', 1, 8450, 'cash', [line('Takchita Mariage brodée main édition limitée de la collection été', 1, 4500), line('Caftan Velours', 1, 1850), line('Châle laine', 2, 640), line('Broche perles', 3, 540), line('Cabas berbère', 2, 920)]),
        sale('s-104', 2, 640, 'cash', [line('Châle laine', 2, 640)]),
        sale('s-105', 3, 1850, 'card', [line('Caftan Velours', 1, 1850)]),
      ];
      window.KiwiSales.list = () => sales;
    });
  },
};
