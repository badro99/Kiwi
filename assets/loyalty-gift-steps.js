/* Kiwi · LOYALTY GIFT STEPS on the till.
 *
 * A visit card can name several gifts, each at its own visit (owner, 29 Nov
 * 2026: « un tiramisu à la 3e visite, un plat à la 10e »). The rule is
 * functions/api/_rules-loyalty-gifts.js, copied below by
 * tools/build-shared-rules.mjs; the server applies the same copy. This file
 * plugs it into the client book (KiwiClients.attachGiftSteps), which then
 * reads a waiting gift as a ready card, names the gift in the redemption ref
 * (« gift-3-… ») and burns no stamp. Without it, a stepped card reads as the
 * classic card of its last step, which the server also accepts.
 *
 * Loaded lazily by the till (a data-caisse-script link, see
 * assets/caisse/workflows-loader.js). The dashboard carries the same copy in
 * assets/loyalty-gifts.js.
 */
(function () {
  'use strict';
  /* GENERATED SHARED KiwiLoyaltyGiftRules BEGIN */
  /* Copy of functions/api/_rules-loyalty-gifts.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
  var KiwiLoyaltyGiftRules = (function () {
    // Gift steps (owner, 29 Nov 2026): a visit card can name several gifts, each at its own visit
    // (« tiramisu à la 3e, un plat à la 10e »). Nothing is burnt: a gift taken is a reward event whose
    // ref starts « gift-<visit>- », a gift not taken waits, and the card starts again after the last
    // step. One step is the classic card (target + reward, burnt on redeem). A ref without a step,
    // from a till on the previous version, pays the last step.
    const giftSteps = (cfg) => {
      const raw = cfg && cfg.model === 'visit' && cfg.visit && Array.isArray(cfg.visit.steps) ? cfg.visit.steps : [];
      const seen = {}, out = [];
      raw.forEach((s) => {
        const at = Math.round(Number(s && s.at));
        if (!(at >= 1 && at <= 999) || seen[at]) return;
        seen[at] = 1;
        out.push({ at, kind: ['item', 'category', 'discount'].indexOf(s.kind) >= 0 ? s.kind : 'item',
          label: String(s.label || '').slice(0, 80), value: Math.max(0, Number(s.value) || 0),
          names: (Array.isArray(s.names) ? s.names : []).map(String).slice(0, 200),
          ids: (Array.isArray(s.ids) ? s.ids : []).map(String).slice(0, 200) });
      });
      out.sort((a, b) => a.at - b.at);
      return out.length >= 2 ? out.slice(0, 8) : [];
    }
    const giftAt = (ref) => { const m = /^gift-([1-9]\d{0,2})-/.exec(String(ref || '')); return m ? Number(m[1]) : 0; }
    const giftEarned = (stamps, at, cycle) => { const n = Math.floor(Number(stamps) || 0); return n >= at ? Math.floor((n - at) / cycle) + 1 : 0; }
    const giftState = (cfg, stamps, refs) => {
      const steps = giftSteps(cfg);
      if (!steps.length) return null;
      const cycle = steps[steps.length - 1].at, n = Math.max(0, Math.floor(Number(stamps) || 0)), taken = {};
      (Array.isArray(refs) ? refs : []).forEach((ref) => { const at = giftAt(ref) || cycle; taken[at] = (taken[at] || 0) + 1; });
      const rows = steps.map((s) => { const earned = giftEarned(n, s.at, cycle), t = taken[s.at] || 0; return Object.assign({}, s, { earned, taken: t, pending: Math.max(0, earned - t) }); });
      const pos = n % cycle, nx = rows.filter((s) => s.at > pos)[0];
      return { cycle, pos, steps: rows, pending: rows.filter((s) => s.pending > 0),
        next: nx ? { at: nx.at, label: nx.label, left: nx.at - pos } : null };
    }
    // A client's card on a device: the gifts the server listed (client.giftRefs) plus this
    // device's queued redemptions for that client. null on a classic card.
    const giftsOf = (cfg, client, queue) => {
      if (!client || !giftSteps(cfg).length) return null;
      const refs = (Array.isArray(client.giftRefs) ? client.giftRefs : []).slice();
      (Array.isArray(queue) ? queue : []).forEach((e) => { if (e && e.clientId === client.id && refs.indexOf(e.ref) === -1) refs.push(e.ref); });
      return giftState(cfg, client.stamps, refs);
    }
    // The ref a redemption carries: the oldest gift waiting names its visit.
    const giftRef = (state, ref) => { const first = state && state.pending[0]; return (first ? 'gift-' + first.at + '-' + ref : ref).slice(0, 96); }
    return { giftSteps, giftAt, giftEarned, giftState, giftsOf, giftRef };
  })();
  /* GENERATED SHARED KiwiLoyaltyGiftRules END */
  function attach() {
    var KC = window.KiwiClients;
    if (!KC || typeof KC.attachGiftSteps !== 'function') return false;
    KC.attachGiftSteps(KiwiLoyaltyGiftRules);
    return true;
  }
  if (!attach()) document.addEventListener('DOMContentLoaded', attach);
})();
