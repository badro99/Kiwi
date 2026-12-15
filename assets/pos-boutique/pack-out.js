/* L'EMBALLAGE PART AVEC LA VENTE (sorti de pos-boutique.js : couplage, tools/coupling-ratchet-test.mjs).
 * Réglé au tableau de bord (Dépenses › Emballages au stock, packaging-setup.js) :
 * le sac du magasin, le sachet et la carte d'une livraison, la boîte d'une
 * paire de chaussures. Les emballages sont des produits du catalogue, leur
 * prix d'achat fait le coût ; on les sort ici sous le motif « emballage »,
 * avec la référence du ticket. Ils sont consommés : un retour ne les rend pas.
 * o.demo   caisse de démonstration (rien ne sort)
 * o.real() vrai commerce appairé
 * o.pid(p) l'identifiant produit canonique
 * o.actor() le nom du caissier */
export function packOut(sale, delivery, o) {
  try {
    const PK = window.KiwiCost && window.KiwiCost.packaging, r = PK && PK.rules && PK.rules();
    const bc = window.KiwiBoutiqueCatalog;
    if (!r || !r.on || !r.all || !bc || !bc.adjustStock || o.demo || !o.real()) return;
    const f = PK.forSale(r, { channel: delivery ? 'delivery' : 'counter', lines: (sale.lines || []).map((ln) => ({ itemId: o.pid(ln.pid), qty: ln.qty })) });
    const out = new Map();
    f.order.concat(f.items).forEach((x) => out.set(x.a, (out.get(x.a) || 0) + x.q));
    if (!out.size) return;
    window.KiwiMaisonStock?.enable('boutique');
    const actor = o.actor();
    const go = () => out.forEach((q, vid) => { const n = Math.ceil(q - 1e-9); if (n > 0) bc.adjustStock(vid, -n, 'emballage', { ref: sale.id, actor }); });
    if (bc.batch) bc.batch(go); else go();
  } catch (_) {}
}
