/* GENERATED SHARED KiwiLoyaltyRules BEGIN */
/* Copy of functions/api/_rules-loyalty.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
var KiwiLoyaltyRules = (function () {
  // Loyalty earning, word matching, historical reversals and explicit reward policies.
  const loyaltyOn = (cfg) => !!(cfg && cfg.model && !cfg.auto);
  const pointsFor = (amount, cfg) => Math.max(0,
    Math.floor(amount * Math.max(0, Number(cfg && cfg.amount && cfg.amount.perMad) || 1) + 1e-6));
  const foldName = (v) => String(v || '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const plainName = (v) => String(v || '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const wordMatcher = (raw) => { const want = foldName(raw), exact = plainName(raw), strict = want.length < 4 && exact !== want; return { want, exact, strict, matches: (name) => !!want && (' ' + (strict ? plainName(name) : foldName(name)) + ' ').includes(' ' + (strict ? exact : want) + ' '), same: (other) => { const o = wordMatcher(other); return o.want === want && o.strict === strict && (!strict || o.exact === exact); } }; }; // the one word rule (earning + assets/loyalty-product-links.js): a short word typed with an accent ("Thé") is accent-sensitive, folded it would stamp every "The Burger"; .same = two spellings matching the same names
  const qualifyingQty = (cfg, items) => { // linked products by id (renames keep earning), new ones by word
    const raw = cfg && cfg.product && cfg.product.item, word = wordMatcher(raw), want = word.want, ids = (Array.isArray(cfg && cfg.product && cfg.product.ids) ? cfg.product.ids : []).map(String); if (!want && !ids.length) return 0;
    return (Array.isArray(items) ? items : []).reduce((n, item) => {
      const key = String(item && (item.id || item.itemId || item.pid) || ''), qty = Math.max(0, Number(item && item.qty) || 0), unit = String(item && item.unit || ''), weighed = /^(weigh|kg|kilos?|kilograms?|g|gr|grams?|l|litres?|liters?|cl|ml)$/i.test(unit) || (qty % 1 !== 0 && !/^(unit|units|piece|pieces|pièce|pièces|pc|pcs|pce|u)$/i.test(unit)); // a fractional quantity is a weighed line unless the unit says pieces
      return (key && ids.indexOf(key) >= 0) || word.matches(item && item.name) ? n + (weighed ? Number(qty > 0) : Math.floor(qty)) : n;
    }, 0);
  }
  const stampsFor = (cfg, items) => {
    if (!loyaltyOn(cfg)) return 0;
    if (cfg.model === 'visit') return 1;
    if (cfg.model !== 'product') return 0;
    return qualifyingQty(cfg, items);
  }
  const refundFor = (sale, amount, cfg, items, client) => {
    const paid = Number(sale && sale.paid || 0), earned = Number(sale && sale.earned || 0);
    const refunded = Number(sale && sale.refunded || 0), clawed = Number(sale && sale.clawed || 0);
    const take = Math.max(0, Math.min(amount, Math.round((paid - refunded) * 100) / 100));
    const claw = paid > 0 && earned > 0
      ? Math.max(0, Math.min(Math.round(earned * (refunded + take) / paid) - clawed, earned - clawed)) : 0;
    const stampsLeft = Math.max(0, Number(sale && sale.stamped || 0) - Number(sale && sale.unstamped || 0));
    const lines = Array.isArray(items) ? items : [];
    const whole = paid > 0 && take >= Math.round((paid - refunded) * 100) / 100 - 0.004;
    const unstamp = cfg.model === 'product' && lines.length
      ? Math.min(stampsLeft, qualifyingQty(cfg, lines)) : (whole ? stampsLeft : 0);
    return { take, claw, unstamp,
      pointsTake: Math.min(claw, Math.max(0, Number(client.points) || 0)),
      stampsTake: Math.min(unstamp, Math.max(0, Number(client.stamps) || 0)) };
  }
  const rewardDiscount = (reward, clientId, base, units) => {
    if (!reward || reward.clientId !== clientId) return 0;
    const amount = Math.max(0, +base || 0), value = Math.max(0, +reward.value || 0), due = reward.kind === 'free' ? units.filter((u) => u > 0) : []; // an article already given is not the gift
    if (reward.kind !== 'percent') return reward.kind === 'amount' ? Math.min(amount, Math.round(value * 100) / 100) : due.length ? Math.min.apply(null, due) : 0; // « 50 MAD »; a gift without a figure takes nothing off
    return Math.min(amount, Math.round(amount * Math.min(100, value) + 1e-9) / 100); // wave Q: nearest centime, every trade
  }
  return { loyaltyOn, pointsFor, foldName, plainName, wordMatcher, qualifyingQty, stampsFor, refundFor, rewardDiscount };
})();
/* GENERATED SHARED KiwiLoyaltyRules END */
export const rewardDiscount = (...args) => KiwiLoyaltyRules.rewardDiscount(...args); export const wordMatcher = (raw) => KiwiLoyaltyRules.wordMatcher(raw);
