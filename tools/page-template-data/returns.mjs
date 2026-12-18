import { fill, till } from '../page-template-tw-data.mjs';
/* Invented returns and store credits: a refund, an exchange, three vouchers (active, used, cancelled), one long name. */
const now = Date.now(), H = 3600000;
const ret = (id, h, kind, amount, items, o = {}) => ({ id, ts: now - h * H, kind, amount, saleRef: 'T-' + (2000 + Number(id.slice(-1))), items, client: 'Cliente Demo', reason: 'Taille trop petite', actor: 'Caisse', ...o });
const credit = (code, status, amountCents, balanceCents, o = {}) => ({ code, status, amountCents, balanceCents, customerName: 'Cliente Demo', originalRef: 'T-2001', originalSaleId: 's-demo-1', reason: 'Retour', issuedBy: 'Caisse',
  createdAt: now - 30 * H, expiresAt: now + 60 * 24 * H, events: [{ action: 'issue', actor: 'Caisse', lines: [{ name: 'Caftan Velours', qty: 1 }] }], ...o });
const rows = [
  ret('r-1', 0.1, 'avoir', 1850, [{ name: 'Caftan Velours', qty: 1, amount: 1850, size: 'M' }]),
  ret('r-2', 0.2, 'refund', 3500, [{ name: 'Caftan Signature Mansour Édition limitée brodée main', qty: 1, amount: 3500, size: 'L' }], { client: 'Fatima Zahra El Idrissi Ben Abdelkader' }),
  ret('r-3', 0.3, 'avoir', 640, [{ name: 'Foulard soie', qty: 2, amount: 640 }], { reason: '' }),
  ret('r-4', 0.4, 'echange', 0, [{ name: 'Babouche brodée femme', qty: 1, amount: 350, size: '38' }]),
];
export default {
  /* maison keeps the boutique register; the other trades keep their returns sheets by hand (fill writes them, a no-op in maison) */
  stores: ['maison', 'epicerie', 'pharmacie', 'librairie', 'fleuriste', 'autre'],
  prepare: (page) => fill(page),
  /* the credit book (epicerie only, reached by link): its page is rendered by the module itself */
  steps: [async (page) => { await till(page); await page.evaluate(() => window.KiwiTradeWorkspaces && window.KiwiTradeWorkspaces.render('credit')); }],
  /* the demo shop has no cloud slug: the page reads this local copy of the register */
  storage: { 'kiwi:bqReturns': JSON.stringify({ m: '', list: rows }) },
  routes: {
    'GET /api/sale/refund': { ok: true, next: null, list: [
      ret('r-1', 0.1, 'avoir', 1850, [{ name: 'Caftan Velours', qty: 1, amount: 1850, size: 'M' }]),
      ret('r-2', 0.2, 'refund', 3500, [{ name: 'Caftan Signature Mansour Édition limitée brodée main', qty: 1, amount: 3500, size: 'L' }], { client: 'Fatima Zahra El Idrissi Ben Abdelkader' }),
      ret('r-3', 0.3, 'avoir', 640, [{ name: 'Foulard soie', qty: 2, amount: 640 }], { reason: '' }),
    ] },
    'GET /api/store-credits': { ok: true, credits: [
      credit('AV-0001', 'active', 185000, 185000),
      credit('AV-0002', 'active', 99900, 40000, { customerName: 'Fatima Zahra El Idrissi Ben Abdelkader' }),
      credit('AV-0003', 'consumed', 64000, 0, { customerName: '' }),
      credit('AV-0004', 'cancelled', 120000, 0),
    ] },
  },
};
