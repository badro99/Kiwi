/* Le ticket de caisse de la boutique, en données, et la question « une vraie
 * imprimante attend-elle ? ». Sortis de checkout.js (plafond de taille,
 * tools/file-size-ratchet-test.mjs) ; purs : rien n'est lu hors des arguments.
 * checkout.js › printReceiptNow les appelle, puis KiwiReceipt.build/print. */

/* L'impression AUTOMATIQUE ne part que vers une imprimante connectée (ou
   configurée), ou vers l'impression système si la propriétaire l'a choisie
   (browserFallback). Sinon false : pas de boîte d'impression macOS surprise. */
function receiptPrinterReady(KP) {
  try {
    if (!KP) return false;
    if (KP.isConnected ? KP.isConnected() : (KP.isConfigured && KP.isConfigured())) return true;
    const cfg = (KP.getConfig && KP.getConfig()) || {};
    return !!cfg.browserFallback;
  } catch (_) { return false; }
}

/* Ce que KiwiReceipt.build reçoit pour une vente boutique. `cashier` est le nom
   de la caissière (STAFF.caissiere), lu par l'appelant. */
function receiptDocInput(opts, parts, cashier, owed) {   /* owed : { merchant, clById } pour le « Total dû » (retail-balances.js › receiptCustomer) */
  return {
    ref: opts.ref || '', kind: opts.kind, of: opts.of, reason: opts.reason,   /* un remboursement dit son nom, son ticket et son motif */
    /* Le tarif quand ce n'est pas le principal (« Tarif · Gros ») : la cliente lit pourquoi ses prix diffèrent du rayon. */
    label: (opts.priceList && opts.priceList.label) || '',
    ts: (opts.sale && opts.sale.at) || Date.now(),
    cashier,
    /* `full`, le prix du rayon : la ligne disait déjà le prix remisé, et la remise se lisait une
       seconde fois sous un sous-total que les lignes n'atteignaient pas (25 déc. 2026). */
    lines: (opts.lines || []).map((l) => ({ qty: l.qty, name: l.name, total: l.full != null ? l.full : l.amount, ref: l.ref, barcode: l.barcode })),
    subtotal: opts.subtotal,
    promo: opts.promo || null,
    discount: opts.discount,
    /* TOTAL : celui de la vente, comme à la maison. Une robe à 450 avec 100 d'acompte disait « TOTAL 100 »,
       un achat sur le compte client « TOTAL 0 ». Ce qui est payé et ce qui reste suivent. */
    total: opts.acompte && !opts.balanceExisting ? opts.acompte.total : opts.amount,
    acompte: opts.acompte ? Object.assign({}, opts.acompte, { brief: opts.balanceExisting ? 0 : (parts || []).some((x) => x.m === 'compte') ? 2 : 1 }) : null,
    customer: withLoyalty((owed && globalThis.window?.KiwiRetailBalances?.receiptCustomer?.(opts, owed)) || opts.customer || null, opts.rcLoyalty),
    pay: (parts || []).map((x) => (x.m === 'avoir' ? { m: 'avoir', code: x.code || '', amount: x.amount, left: x.left } : { label: x.m, amount: x.amount })),
    /* Le « reçu » du ticket, c'est ce que la main du client a posé sur le
       comptoir — donc la PART espèces plus le rendu, pas le total de la
       vente. Avec un paiement partagé (moitié carte, moitié espèces), le
       total imprimait un billet que personne n'avait donné. */
    received: (function () {
      const c = (parts || []).find((x) => x.m === 'espèces' && x.rendu > 0);
      return c ? (+c.amount || 0) + (+c.rendu || 0) : null;
    })(),
    change: (parts || []).reduce((r, x) => r || x.rendu || 0, 0) || null,
  };
}

/* La carte de la cliente APRÈS la vente, telle que le carnet la connaît : ses points et
   ceux de CE ticket (onPaid › loyalty), ou ses cases remplies, et la récompense prête
   (pos-sale.js › cardState). Un magasin sans programme n'imprime que le nom. Fiche
   introuvable (démo) : le solde que la caisse a sous la main, rien n'est deviné. */
function withLoyalty(customer, l) {
  if (!customer) return customer;
  const W = globalThis.window || {}, K = W.KiwiClients, earned = l && Number.isFinite(+l.points) ? Math.max(0, +l.earned || 0) : 0;
  let rec = null, card = null;
  try { rec = K && customer.id && W.KiwiPosSale.cardState ? K.get(customer.id) : null; card = rec && W.KiwiPosSale.cardState(rec, null, earned); } catch (_) { rec = null; }
  if (rec) return Object.assign({}, customer, { points: null }, card);
  if (!l || !Number.isFinite(+l.points)) return customer;
  const out = Object.assign({}, customer, { points: +l.points, earned });
  try {
    const cfg = K && K.config ? K.config() : null, on = K && K.loyaltyOn ? K.loyaltyOn() : !!cfg;
    if (on && cfg && cfg.model === 'amount') out.toGo = Math.max(0, ((cfg.amount && +cfg.amount.threshold) || 100) - out.points);
  } catch (_) {}
  return out;
}

/* Un avoir et une carte cadeau se paient pareil : un code, un solde, le même
   registre. La caissière et la cliente, elles, ne les appellent pas pareil. */
const isGiftCode = (code) => /^CC/i.test(String(code || ''));
const creditWord = (code, tr) => (isGiftCode(code) ? tr('checkout.carte.cadeau', 'Carte cadeau') : tr('checkout.avoir', 'Avoir'));
/* Ce qui reste dessus après la vente (checkout.js › commit le pose sur la part). */
const creditLeft = (part, fmt, tr) => (part && part.left != null ? tr('checkout.credit.left', 'reste {n}', { n: fmt(part.left) }) : '');

/* La maison : le même ticket, avec les mots de règlement choisis par Vogue Home (4 déc. 2026). */
function maisonDocInput(opts, parts, cashier, owed) {
  return Object.assign(receiptDocInput(opts, parts, cashier, owed), {
      pay: (parts || []).map((x, _i, all) => ({ label: x.m === 'avoir' ? ((all.length === 1 ? 'Règlement par avoir ' : 'Réglé par avoir ') + (x.code || '')).trim() : x.m === 'compte' ? 'Règlement par acompte' : x.m, amount: x.amount })),   /* « Règlement par acompte » quand c'est en compte, « Règlement par avoir » quand l'avoir paie tout, sinon chaque part */
  });
}

export { receiptPrinterReady, receiptDocInput, maisonDocInput, withLoyalty, isGiftCode, creditWord, creditLeft };
