/* « Votre première vente sur Kiwi », quand elle vient de la caisse.
 *
 * La fête de la première vente ne partait que d'une vente saisie au tableau de
 * bord (interactive/handlers.js). Une boutique ouvre presque toujours par la
 * caisse : sa première vente arrivait par Live Link, et le tableau de bord ne
 * disait rien. Ici :
 *   · on n'arme qu'après le premier rattrapage complet (kiwi:live-backfill-complete),
 *     sur un journal vide : une vente rejouée de l'historique n'est pas une première ;
 *   · la première vente qui arrive ensuite fait la fête, une fois par commerçant
 *     (drapeau localStorage « kiwiFirstSale:<commerçant> ») ;
 *   · une vente du tableau de bord pose le drapeau sans rien montrer :
 *     handlers.js l'a déjà fêtée ;
 *   · jamais sur la démo (KiwiEnv.isReal()).
 * tools/first-sale-celebration-test.mjs */
(function () {
  'use strict';
  var KEY = 'kiwiFirstSale:';
  var armed = null;            // commerçant dont on attend la première vente
  var unsub = null;

  function real() { try { return !!(window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()); } catch (_) { return false; } }
  function venue() { try { return window.KiwiVenue && window.KiwiVenue.getVenue ? window.KiwiVenue.getVenue() : undefined; } catch (_) { return undefined; } }
  function done(m) { try { return localStorage.getItem(KEY + m) === '1'; } catch (_) { return true; } }
  function mark(m) { try { localStorage.setItem(KEY + m, '1'); } catch (_) { /* navigation privée : la fête peut revenir, rien de grave */ } }
  function count(id) { try { return Number(window.KiwiSales.totals(id).count) || 0; } catch (_) { return 0; } }
  function lang() { try { return (window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang()) || 'fr'; } catch (_) { return 'fr'; } }
  function money(n, L) {
    var v = Math.round((Number(n) || 0) * 100) / 100;
    try { return v.toLocaleString(L === 'ar' ? 'ar-MA' : L === 'en' ? 'en-GB' : 'fr-FR', { maximumFractionDigits: 2 }); } catch (_) { return String(v); }
  }

  function newest(id) {
    var rows = [];
    try { rows = window.KiwiSales.list(id) || []; } catch (_) {}
    var best = null;
    rows.forEach(function (r) { if (r && (!best || (+r.ts || 0) >= (+best.ts || 0))) best = r; });
    return best;
  }

  function celebrate(sale) {
    var K = window.Kiwi;
    if (!K || !K.toast) return;
    var L = lang(), amt = money(sale && sale.amount, L);
    var title = { fr: 'Votre première vente sur Kiwi', en: 'Your first sale on Kiwi', ar: 'أول عملية بيع لك على كيوي' };
    var desc = {
      fr: amt + ' MAD encaissés à la caisse · votre tableau de bord est vivant.',
      en: amt + ' MAD taken at the till · your dashboard is alive.',
      ar: amt + ' درهم في الصندوق · لوحتك الآن حيّة.',
    };
    try { if (K.confetti) K.confetti(); } catch (_) {}
    K.toast(title[L] || title.fr, { type: 'success', force: true, duration: 5200, desc: desc[L] || desc.fr });
  }

  function onSales(id) {
    var m = armed;
    if (!m) return;
    var vid = venue();
    if (id != null && vid != null && id !== vid) return;
    if (count(vid) === 0) return;            // un remboursement seul ne compte pas
    armed = null;
    if (unsub) { try { unsub(); } catch (_) {} unsub = null; }
    if (done(m)) return;
    mark(m);
    var sale = newest(vid);
    if (sale && sale.channel === 'dashboard') return;
    celebrate(sale);
  }

  function onBackfill(ev) {
    if (!real() || !window.KiwiSales) return;
    var m = String((ev && ev.detail && ev.detail.merchant) || '').trim();
    if (!m || done(m) || armed === m) return;
    if (count(venue()) > 0) { mark(m); return; }   // la boutique vend déjà
    armed = m;
    if (!unsub && window.KiwiSales.subscribe) unsub = window.KiwiSales.subscribe(onSales);
  }

  document.addEventListener('kiwi:live-backfill-complete', onBackfill);
})();
