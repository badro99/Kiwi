/* Programme de fidélité › « Résultats du programme » : ce que le programme
 * rapporte vraiment, pour un vrai commerce (GET /api/loyalty-stats).
 *   · membres (et nouveaux sur 30 jours, avec les 8 dernières semaines) ;
 *   · membres venus sur 30 jours et leur part du chiffre ;
 *   · récompenses remises sur 30 jours ;
 *   · taux de retour : parmi les membres venus il y a 31 à 60 jours, combien
 *     sont revenus depuis.
 * Chargé avec la section Wallet (assets/pages/dashboard-loader.js › wallet),
 * posé sous l'aperçu quand la fenêtre s'ouvre. La démo garde son texte : ici,
 * rien ne s'affiche hors d'une vraie session. */
(function () {
  'use strict';
  var T = {
    fr: {
      title: 'Résultats du programme', sub: 'Sur les 30 derniers jours, depuis vos ventes enregistrées.',
      members: 'Membres', fresh: '+{n} ce mois', active: 'Venus ce mois', visits: '{n} passages',
      share: 'Part du chiffre', shareSub: '{mad} dépensés par les membres', rewards: 'Récompenses remises',
      rewardsSub: '{p} points · {s} tampons', back: 'Taux de retour', backSub: 'sur {n} membres venus le mois d’avant',
      none: 'Pas encore de membre : le premier achat d’un client identifié avec le programme actif l’inscrit.',
      weeks: 'Nouveaux membres par semaine', na: '–', fail: 'Résultats indisponibles pour le moment.',
    },
    en: {
      title: 'Programme results', sub: 'Over the last 30 days, from your recorded sales.',
      members: 'Members', fresh: '+{n} this month', active: 'Came this month', visits: '{n} visits',
      share: 'Share of takings', shareSub: '{mad} spent by members', rewards: 'Rewards given',
      rewardsSub: '{p} points · {s} stamps', back: 'Return rate', backSub: 'of {n} members seen the month before',
      none: 'No member yet: an identified customer’s first purchase with the programme on enrols them.',
      weeks: 'New members per week', na: '–', fail: 'Results unavailable right now.',
    },
    ar: {
      title: 'نتائج البرنامج', sub: 'خلال آخر 30 يومًا، من مبيعاتك المسجلة.',
      members: 'الأعضاء', fresh: '+{n} هذا الشهر', active: 'زاروا هذا الشهر', visits: '{n} زيارة',
      share: 'حصة من رقم المعاملات', shareSub: '{mad} أنفقها الأعضاء', rewards: 'المكافآت الممنوحة',
      rewardsSub: '{p} نقطة · {s} طابع', back: 'نسبة العودة', backSub: 'من {n} عضوًا زاروا الشهر السابق',
      none: 'لا يوجد أعضاء بعد: أول شراء لزبون معروف والبرنامج مفعل يسجله.',
      weeks: 'أعضاء جدد كل أسبوع', na: '–', fail: 'النتائج غير متاحة حاليًا.',
    },
  };
  function lang() { try { return (window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang()) || 'fr'; } catch (_) { return 'fr'; } }
  function t(k, v) {
    var s = (T[lang()] || T.fr)[k] || T.fr[k] || k;
    return v ? s.replace(/\{(\w+)\}/g, function (_, n) { return v[n] != null ? v[n] : ''; }) : s;
  }
  function real() { try { return !!(window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()); } catch (_) { return false; } }
  function merchant() { try { return (window.KiwiClients && window.KiwiClients.bookId && window.KiwiClients.bookId()) || ''; } catch (_) { return ''; } }
  function int(n) { try { return Math.round(n).toLocaleString(lang() === 'ar' ? 'ar-MA' : lang() === 'en' ? 'en-GB' : 'fr-FR'); } catch (_) { return String(Math.round(n)); } }
  function pct(x) { return x == null ? t('na') : Math.round(x * 100) + ' %'; }
  function mad(cents) {
    var sym = 'MAD';
    try { sym = (window.KiwiCurrency && window.KiwiCurrency.symbol()) || 'MAD'; } catch (_) {}
    return int(cents / 100) + ' ' + (lang() === 'ar' && sym === 'MAD' ? 'درهم' : sym);
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  function css() {
    if (document.getElementById('kw-lp-css')) return;
    var s = document.createElement('style'); s.id = 'kw-lp-css';
    s.textContent = '.kw-lp{margin-top:16px;display:grid;gap:10px}'
      + '.kw-lp-h{display:grid;gap:2px}.kw-lp-h b{font-size:14px;font-weight:600}.kw-lp-h span{font-size:12px;color:var(--n-500)}'
      + '.kw-lp-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px}'
      + '.kw-lp-tile{border:1px solid var(--n-200,rgba(10,15,13,.12));border-radius:12px;padding:12px;display:grid;gap:2px;min-width:0}'
      + '.kw-lp-tile .l{font-size:11.5px;color:var(--n-500)}.kw-lp-tile .v{font-size:20px;font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:-.01em}'
      + '.kw-lp-tile .s{font-size:11.5px;color:var(--n-500);overflow-wrap:anywhere}'
      + '.kw-lp-weeks{display:grid;gap:6px}.kw-lp-weeks .l{font-size:11.5px;color:var(--n-500)}'
      + '.kw-lp-bars{display:flex;align-items:flex-end;gap:4px;height:40px}.kw-lp-bars i{flex:1;background:var(--atlas);border-radius:3px 3px 0 0;min-height:2px;opacity:.85}'
      + '.kw-lp-note{font-size:12.5px;color:var(--n-500)}';
    document.head.appendChild(s);
  }
  function tile(label, value, sub) {
    var d = el('div', 'kw-lp-tile'); d.appendChild(el('div', 'l', label)); d.appendChild(el('div', 'v', value)); if (sub) d.appendChild(el('div', 's', sub)); return d;
  }
  function paint(box, s) {
    box.textContent = '';
    var h = el('div', 'kw-lp-h'); h.appendChild(el('b', '', t('title'))); h.appendChild(el('span', '', t('sub'))); box.appendChild(h);
    if (!s.members) { box.appendChild(el('div', 'kw-lp-note', t('none'))); return; }
    var tiles = el('div', 'kw-lp-tiles');
    tiles.appendChild(tile(t('members'), int(s.members), t('fresh', { n: int(s.newMembers30) })));
    tiles.appendChild(tile(t('active'), int(s.activeMembers30), t('visits', { n: int(s.memberVisits30) })));
    tiles.appendChild(tile(t('share'), pct(s.memberShare30), t('shareSub', { mad: mad(s.memberSpendCents30) })));
    tiles.appendChild(tile(t('rewards'), int(s.rewards30), t('rewardsSub', { p: int(s.rewardPoints30), s: int(s.rewardStamps30) })));
    tiles.appendChild(tile(t('back'), pct(s.returnRate), s.returnBase ? t('backSub', { n: int(s.returnBase) }) : ''));
    box.appendChild(tiles);
    var w = Array.isArray(s.newMembersByWeek) ? s.newMembersByWeek : [];
    if (w.some(function (n) { return n > 0; })) {
      var max = Math.max.apply(null, w), wk = el('div', 'kw-lp-weeks'), bars = el('div', 'kw-lp-bars');
      wk.appendChild(el('div', 'l', t('weeks')));
      w.forEach(function (n) { var b = el('i'); b.style.height = Math.max(4, Math.round((n / max) * 100)) + '%'; b.title = String(n); bars.appendChild(b); });
      bars.setAttribute('role', 'img'); bars.setAttribute('aria-label', t('weeks') + ' : ' + w.join(', '));
      wk.appendChild(bars); box.appendChild(wk);
    }
  }
  function mount(preview) {
    if (!real() || preview.parentNode.querySelector('.kw-lp')) return;
    var slug = merchant(); if (!slug) return;
    css();
    var box = el('div', 'kw-lp'); box.setAttribute('aria-live', 'polite');
    preview.parentNode.insertBefore(box, preview.nextSibling);
    fetch('/api/loyalty-stats?merchant=' + encodeURIComponent(slug), { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (s) { if (s && s.ok) paint(box, s); else box.remove(); }, function () { box.remove(); });
  }
  function look() { var p = document.querySelector('.kiwi-modal .loy-preview'); if (p) mount(p); }
  window.addEventListener('click', function () { setTimeout(look, 0); }, true);
  look();
  window.KiwiLoyaltyPerformance = { paint: paint };
})();
