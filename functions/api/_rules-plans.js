/* What each Kiwi plan offers, where the product has to enforce it.
 *
 * Loyalty+ (scorecard, 2 Dec 2026): the pricing lists it under Plus and the
 * product gated nothing. It is now one sentence, the same on the site, the
 * plan picker and here: the Wallet loyalty card (Apple and Google Wallet) and
 * the WhatsApp relances. The loyalty programme itself, the client records and
 * the credit book stay where the plans already put them.
 *
 * Only a shop whose plan is on file is held to it. A shop with no plan, or an
 * unknown one, keeps everything: the venue limit in functions/api/config.js
 * follows the same rule, and on 2 Dec 2026 six live shops had no plan set.
 * Pure: the server imports it, tools/build-shared-rules.mjs copies it into the
 * dashboard's Wallet section and the till's WhatsApp tab. */
export const PLAN_ORDER = ['basic', 'plus', 'pro', 'ultra', 'ultimate'];
export const OFFER_TIER = { loyaltyPlus: 'plus' };

export function planOffers(plan, explicit, offer) {
  const need = OFFER_TIER[offer];
  if (!need) return true;
  const rank = PLAN_ORDER.indexOf(String(plan || '').trim().toLowerCase());
  if (explicit !== true || rank < 0) return true;
  return rank >= PLAN_ORDER.indexOf(need);
}
