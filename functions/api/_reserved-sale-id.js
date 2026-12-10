/* Les préfixes d'id de vente qu'une caisse ne choisit jamais : chqbounce- et
 * chqback- (portefeuille de chèques), hist: (/api/past-sales) et shp: (les
 * commandes Shopify, shopify/_book-sale.js). L'id de `sales` est global :
 * une vente, un remboursement ou un encaissement de livraison qui prend un de
 * ces ids le retire à son vrai propriétaire (CodeRabbit GPT 239, 10 déc. 2026). */
export function reservedSaleId(id) {
  return /^(?:chq(?:bounce|back)-|hist:|shp:)/i.test(String(id || ''));
}
