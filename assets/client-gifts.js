/* Ce qu'un client a reçu sans payer, à sa vraie valeur (page Clients).
 *
 * TALIBI's MARKET, 1er janv. 2027 : le patron passe les courses de la maison
 * sur le client « Dar », à 100 % de remise. La page disait 0 MAD partout. Le
 * serveur garde la valeur de chaque ticket offert (functions/api/_client-gifts.js) ;
 * ici on la met à côté du « Dépensé », jamais dedans, et on la chiffre aussi
 * au prix d'achat quand le catalogue le connaît. Chargé par clients-directory.js. */
const WORDS = {
  fr: { gift: 'Offert', month: 'Offert ce mois-ci', all: 'Offert depuis le début', cost: 'Coût d’achat de ce mois-ci', part: (a, b) => `prix d’achat connu pour ${a} produit${a > 1 ? 's' : ''} sur ${b}`, inside: (m) => `et ${m} offerts` },
  en: { gift: 'Given free', month: 'Given free this month', all: 'Given free in total', cost: 'What it cost you this month', part: (a, b) => `cost known for ${a} of ${b} products`, inside: (m) => `and ${m} given free` },
  ar: { gift: 'مجانًا', month: 'مجانًا هذا الشهر', all: 'مجانًا منذ البداية', cost: 'تكلفة الشراء هذا الشهر', part: (a, b) => `ثمن الشراء معروف لـ ${a} من ${b}`, inside: (m) => `و${m} مجانًا` },
};
/* Le catalogue de la boutique, pour ses prix d'achat (un restaurant n'en a pas). */
const shelf = () => { const C = globalThis.window && window.KiwiBoutiqueCatalog; return C ? C.listProducts() : []; };
const words = (lang) => WORDS[lang] || WORDS.fr;

export async function loadGifts(merchant) {
  const answer = await fetch('/api/clients?gifts=1&merchant=' + encodeURIComponent(merchant), { headers: { Accept: 'application/json' } });
  const data = answer.ok ? await answer.json() : null;
  return data && data.gifts && typeof data.gifts === 'object' ? new Map(Object.entries(data.gifts)) : new Map();
}

/* Ce que le mois a coûté : les quantités offertes au prix d'achat du catalogue.
   Un produit sans prix d'achat est compté à part, jamais à zéro. */
export function giftCost(gift, products) {
  const price = new Map((products || []).map((p) => [String(p.id), Number(p.cost) || 0])), ids = Object.keys((gift && gift.items) || {});
  let cents = 0, known = 0;
  for (const id of ids) { const c = price.get(id) || 0; if (c > 0) { known++; cents += Math.round(c * gift.items[id] * 100); } }
  return { cents, known, count: ids.length };
}

/* La ligne sous « Dépensé », dans la liste. */
export function giftLine(gift, lang, money) { return gift && gift.total > 0 ? words(lang).gift + ' ' + money(gift.total / 100) : ''; }

/* Les lignes de la fiche : [libellé, valeur]. */
export function giftRows(gift, lang, money, products = shelf()) {
  if (!gift || !(gift.total > 0)) return [];
  const w = words(lang), out = [], cost = giftCost(gift, products);
  if (gift.month > 0) {
    out.push([w.month, money(gift.month / 100)]);
    if (cost.known) out.push([w.cost, money(cost.cents / 100) + (cost.known < cost.count ? ' (' + w.part(cost.known, cost.count) + ')' : '')]);
  }
  if (gift.total !== gift.month) out.push([w.all, money(gift.total / 100)]);
  return out;
}

/* Un ticket de l'historique : { method, amount } quand il porte un cadeau. */
export function giftTicket(gift, entry, lang, money, method) {
  const t = gift && (gift.tickets || []).find((x) => x.ts === Number(entry.ts) && String(x.ref) === String(entry.ref));
  if (!t) return null;
  const w = words(lang);
  return t.full ? { method: w.gift, amount: t.cents / 100 } : { method: method + (lang === 'ar' ? '، ' : ', ') + w.inside(money(t.cents / 100)), amount: entry.amount };
}
