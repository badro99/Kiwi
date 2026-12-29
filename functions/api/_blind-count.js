// Kiwi · le comptage à l'aveugle (God mode › blindCount), côté serveur.
//
// La caisse cache l'attendu et l'écart à toute personne qui n'est pas le
// propriétaire (assets/caisse/blind-count.js). Le résultat, lui, doit arriver
// au patron à CHAQUE clôture, zéro compris : c'est ici que le serveur sait si ce
// commerce compte à l'aveugle. Même règle que la caisse, tenues égales par
// tools/blind-count-server-test.mjs. Un fichier préfixé `_` n'est pas routé.
export const BLIND_COUNT_SHOPS = ['jon-s-burgers-blue-tacos'];

export function blindCountRule(features, merchant) {
  const f = features && typeof features === 'object' ? features : {};
  if (f.mallRestaurant !== true) return false;
  return typeof f.blindCount === 'boolean' ? f.blindCount : BLIND_COUNT_SHOPS.includes(String(merchant || ''));
}

/** @param {any} db @param {string} merchant @returns {Promise<boolean>} */
export async function blindCountOn(db, merchant) {
  try {
    const row = await db.prepare('SELECT features FROM merchant_config WHERE merchant = ?').bind(merchant).first();
    return blindCountRule(JSON.parse((row && row.features) || '{}'), merchant);
  } catch (_) { return false; }
}
