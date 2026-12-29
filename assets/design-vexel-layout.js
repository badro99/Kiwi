/* Kiwi Vexel skin · reversible home-layout adapter.
 *
 * The source dashboard is intentionally left alone.  While the skin is on,
 * this adapter gathers its existing live widgets into the same four-block
 * composition as the marketing surface.  Comment placeholders preserve every
 * original insertion point so disabling the skin restores the DOM exactly.
 */
(function () {
  'use strict';

  var CLASS = 'design-vexel';
  var state = {
    active: false, root: null, moves: [], concealed: [], observer: null,
    rangeUnsubscribe: null, venueUnsubscribe: null, langHandler: null, raf: 0,
    goalSignature: ''
  };

  function el(tag, className, html) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (html != null) node.innerHTML = html;
    return node;
  }

  function setText(node, value) {
    value = value == null ? '' : String(value);
    if (node && node.textContent !== value) node.textContent = value;
  }

  function setNumericPhrase(node, value, words, prefix) {
    if (!node) return;
    var signature = [value, words, prefix].join('|');
    if (node.dataset.numericPhrase === signature) return;
    node.dataset.numericPhrase = signature;
    node.textContent = '';
    var run = document.createElement('bdi');
    run.dir = 'ltr';
    run.textContent = value;
    if (prefix) node.appendChild(document.createTextNode(words + ' '));
    node.appendChild(run);
    if (!prefix) node.appendChild(document.createTextNode(' ' + words));
  }

  function rememberMove(node, parent) {
    if (!node || !parent) return;
    var marker = document.createComment('vexel-layout-origin');
    node.parentNode.insertBefore(marker, node);
    state.moves.push({ node: node, marker: marker });
    parent.appendChild(node);
  }

  function restoreMoves() {
    for (var i = state.moves.length - 1; i >= 0; i -= 1) {
      var move = state.moves[i];
      if (move.marker.parentNode) {
        move.marker.parentNode.insertBefore(move.node, move.marker);
        move.marker.remove();
      }
    }
    state.moves = [];
  }

  function restoreConcealed() {
    state.concealed.forEach(function (item) {
      if (item.display) item.node.style.setProperty('display', item.display, item.priority);
      else item.node.style.removeProperty('display');
      if (item.ariaHidden == null) item.node.removeAttribute('aria-hidden');
      else item.node.setAttribute('aria-hidden', item.ariaHidden);
    });
    state.concealed = [];
  }

  function reportButton() {
    var labels = { fr: 'Générer le rapport', en: 'Generate report', ar: 'إنشاء التقرير' };
    var button = el('button', 'vexel-report-btn');
    button.type = 'button';
    /* This is the operational day report, not the generic transaction CSV.
     * A dedicated action prevents interactive.js from routing the large home
     * CTA through its legacy demo exporter. */
    button.dataset.action = 'day-report-export';
    /* The span is hidden on narrow screens; the name must survive it. */
    button.setAttribute('aria-label', labels[lang()]);
    button.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>' +
      '</svg><span>' + labels[lang()] + '</span>';
    return button;
  }

  function topbarMerchant() {
    var source = document.querySelector('.sidebar .merchant');
    if (!source) return null;
    var profile = source.cloneNode(true);
    profile.classList.add('vexel-topbar-merchant');
    profile.dataset.action = 'profile-menu';
    /* Explicit references keep the name available when responsive CSS hides
     * the identity, and include every visible word at wider sizes. */
    profile.removeAttribute('aria-label');
    var info = profile.querySelector('.m-info');
    if (info) info.id = 'vexel-profile-identity';
    /* At tablet width only the initials show: they open the name, so what a
     * voice-control user reads on screen is what the button answers to. */
    var avatar = profile.querySelector('.avatar');
    if (avatar) avatar.id = 'vexel-profile-avatar';
    var label = el('span', 'sr-only');
    label.id = 'vexel-profile-label';
    label.hidden = true;
    label.dataset.i18n = 'dash.profile.open';
    var translations = window.KiwiI18n && window.KiwiI18n.T;
    label.textContent = translations && translations[lang()] && translations[lang()]['dash.profile.open'] || 'Mon profil';
    profile.appendChild(label);
    profile.setAttribute('aria-labelledby', (avatar ? avatar.id + ' ' : '') + (info ? info.id + ' ' : '') + label.id);
    return profile;
  }

  function revenueLegend() {
    return el('div', 'vexel-revenue-legend',
      '<span><i></i>Période</span>' +
      '<span><i></i>Comparaison</span>');
  }

  function goalRail() {
    var rail = el('aside', 'vexel-revenue-rail');
    rail.innerHTML =
      '<section class="vexel-rail-card vexel-day-goal">' +
        '<div class="vexel-rail-label" data-vexel-goal-label></div>' +
        '<div class="vexel-goal-values" dir="ltr"><strong data-vexel-goal-current>·</strong><span data-vexel-goal-target></span></div>' +
        '<div class="vexel-goal-track"><i data-vexel-goal-fill></i></div>' +
        '<div class="vexel-goal-foot"><span data-vexel-goal-pct>·</span><span data-vexel-goal-rest></span></div>' +
        /* Les deux comparaisons (vs période précédente, vs mois) vivaient dans
         * le panneau que la peau masque. Elles n'ont aucun autre point de
         * sortie : sans ce miroir, deux chiffres réels disparaissent de
         * l'écran. Rempli dans refresh() depuis les mêmes nœuds source. */
        '<div class="vexel-goal-compare" data-vexel-goal-compare></div>' +
      '</section>' +
      /* Un anneau, comme les autres parts du tableau de bord.
       *
       * La capsule qui precedait ressemblait a une pile, et elle repetait la
       * barre de progression de la carte Objectif juste au-dessus. Or le
       * tableau de bord sait deja dire « une part sur un tout » : les anneaux
       * de Ventes par canal et du Mix de paiement. Meme rayon, meme graisse de
       * trait, meme courbe de remplissage -- la carte parle enfin la langue du
       * reste de la page au lieu d'inventer la sienne. */
      '<section class="vexel-rail-card vexel-clients">' +
        '<div class="vexel-client-label" data-vexel-client-label></div>' +
        '<div class="vexel-client-body">' +
          '<svg class="vexel-client-ring" width="110" height="110" viewBox="0 0 110 110" role="img">' +
            '<title data-vexel-client-chart-title></title>' +
            '<circle class="track" cx="55" cy="55" r="' + CLIENT_RING_R + '"/>' +
            '<circle class="value" data-vexel-client-arc cx="55" cy="55" r="' + CLIENT_RING_R + '" stroke-dasharray="0 ' + CLIENT_RING_C.toFixed(2) + '" transform="rotate(-90 55 55)"/>' +
            '<text x="55" y="57" data-vexel-client-pct>·</text>' +
          '</svg>' +
          '<div class="vexel-client-foot">' +
            '<div>' +
              '<strong data-vexel-client-value>·</strong>' +
              '<span data-vexel-client-caption></span>' +
              '<small data-vexel-client-period></small>' +
            '</div>' +
            '<b data-vexel-client-delta></b>' +
          '</div>' +
        '</div>' +
      '</section>';
    return rail;
  }

  /* La carte montre une PART, pas un objectif : aucun objectif par canal
   * n'existe côté produit, et en inventer un ferait lire « 74 % de l'objectif
   * salle atteint » à un commerçant qui n'en a jamais fixé. Une part de
   * chiffre d'affaires, elle, se déduit honnêtement du total de la période. */
  var SERVICE_STR = {
    fr: { title: 'Ventes par canal', share: 'Part du chiffre d’affaires', noSales: 'Aucune vente', unavailable: 'Ventilation par canal indisponible', unclassified: 'non classé', goalUnavailable: 'Objectif indisponible', goalUnset: 'Aucun objectif défini', noData: 'Donnée indisponible' },
    en: { title: 'Sales by channel', share: 'Share of revenue', noSales: 'No sales', unavailable: 'Channel breakdown unavailable', unclassified: 'unclassified', goalUnavailable: 'Goal unavailable', goalUnset: 'No goal set', noData: 'Data unavailable' },
    ar: { title: 'المبيعات حسب القناة', share: 'حصة رقم المعاملات', noSales: 'لا مبيعات', unavailable: 'التوزيع حسب القناة غير متاح', unclassified: 'غير مصنف', goalUnavailable: 'الهدف غير متاح', goalUnset: 'لم يُحدَّد أي هدف', noData: 'البيانات غير متاحة' }
  };
  /* « atteint » et « Reste » étaient écrits en français quelle que soit la
   * langue : l'interface anglaise affichait « 53 % atteint · Reste 14 837 MAD ». */
  var GOAL_STR = {
    fr: { reached: 'atteint', rest: 'Reste', suggested: 'Objectif suggéré d’après vos ventes des 4 dernières semaines', short: 'suggéré' },
    en: { reached: 'reached', rest: 'Left', suggested: 'Goal suggested from your last 4 weeks of sales', short: 'suggested' },
    ar: { reached: 'تم تحقيقه', rest: 'المتبقي', suggested: 'هدف مقترح حسب مبيعاتك في الأسابيع الأربعة الأخيرة', short: 'مقترح' }
  };
  var RANGE_STR = {
    fr: { aujourdhui: "Aujourd'hui", hier: 'Hier', septJours: '7 derniers jours', trenteJours: '30 derniers jours', moisDernier: 'Mois dernier', trimestre: 'Ce trimestre', annee: 'Cette année', personnalise: 'Période personnalisée' },
    en: { aujourdhui: 'Today', hier: 'Yesterday', septJours: 'Last 7 days', trenteJours: 'Last 30 days', moisDernier: 'Last month', trimestre: 'This quarter', annee: 'This year', personnalise: 'Custom period' },
    ar: { aujourdhui: 'اليوم', hier: 'أمس', septJours: 'آخر 7 أيام', trenteJours: 'آخر 30 يوما', moisDernier: 'الشهر الماضي', trimestre: 'هذا الربع', annee: 'هذه السنة', personnalise: 'فترة مخصصة' }
  };
  /* La carte lit la tuile « Clients réguliers » du bandeau, dont la valeur est
   * un RAPPORT — réguliers sur clients vus (dateRange.js · realRegularsTile).
   * Elle l'intitulait « Croissance clients · Clients ce mois ». Trois mots,
   * trois erreurs : ce n'est pas une croissance, ce ne sont pas les clients du
   * mois, et la période affichée est celle que le commerçant a choisie dans les
   * pastilles, pas le mois. Un patron qui lit « 286 clients ce mois » sur un
   * rapport réguliers/total prend une décision sur un chiffre qui n'existe pas.
   * Le libellé dit maintenant ce que la tuile mesure, et la légende reprend la
   * plage réellement sélectionnée. */
  /* Rayon et circonférence de l'anneau clients — les mêmes que ceux de
   * ringMarkup (Ventes par canal), pour que les deux pèsent pareil à l'écran.
   * Déclarés une fois : le gabarit et le rendu les lisaient chacun de leur
   * côté, et un rayon changé d'un seul côté fausse l'arc sans rien casser. */
  var CLIENT_RING_R = 48;
  var CLIENT_RING_C = 2 * Math.PI * CLIENT_RING_R;

  var CLIENT_STR = {
    fr: { label: 'Clients réguliers', of: 'sur {n} clients vus', none: 'Aucun client vu sur la période' },
    en: { label: 'Returning customers', of: 'of {n} customers seen', none: 'No customers seen in this period' },
    ar: { label: 'العملاء المنتظمون', of: 'من {n} عميل مسجل', none: 'لا عملاء في هذه الفترة' }
  };

  function lang() {
    var l = window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang();
    return l === 'en' || l === 'ar' ? l : 'fr';
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function activeTrade() {
    var raw = '';
    /* The selected venue wins over the onboarding default. Otherwise a venue
     * switch can leave the service card showing the previous trade's channels. */
    try {
      var data = window.KiwiVenue && window.KiwiVenue.getCurrentVenueData && window.KiwiVenue.getCurrentVenueData();
      raw = data && (data.subtype || data.type) || '';
    } catch (_) {}
    /* In an operator-scoped or freshly switched session, the safe venue object
     * can briefly be the previous establishment while getVenueType() already
     * carries the server-authoritative family. Keep a legitimate subtype only
     * when it belongs to that family; otherwise the active family wins. This
     * prevents Amira Boutique from rendering Restaurant's Salle/À emporter
     * channels after a switch. */
    try {
      var authoritative = window.KiwiVenue && window.KiwiVenue.getVenueType && window.KiwiVenue.getVenueType() || '';
      var rawBase = raw && window.KiwiTrades && window.KiwiTrades.base ? window.KiwiTrades.base(raw) : raw;
      if (authoritative && (!raw || rawBase !== authoritative)) raw = authoritative;
    } catch (_) {}
    if (!raw) try { raw = localStorage.getItem('kiwiBizType') || ''; } catch (_) {}
    if (!raw) {
      try { raw = window.KiwiVenue && window.KiwiVenue.getVenueType && window.KiwiVenue.getVenueType() || ''; } catch (_) {}
    }
    return raw || 'autre';
  }

  function currentChannels() {
    var registry = window.KiwiTrades;
    var list = registry && registry.channels ? registry.channels(activeTrade()) : [];
    var truth = window.KiwiChannelSales;
    if (!truth || !truth.rings || !realSession()) return list;
    var rows = [], country = '';
    try { rows = (window.KiwiSales && window.KiwiSales.list && window.KiwiSales.list(window.KiwiVenue && window.KiwiVenue.getVenue && window.KiwiVenue.getVenue())) || []; } catch (_) { rows = []; }
    try { country = document.documentElement.getAttribute('data-kiwi-country') || ''; } catch (_) {}
    var labels = (registry && registry.CHANNELS) || {}, l = lang();
    return truth.rings(list.map(function (c) { return c.id; }), rows, country, registry, activeTrade()).map(function (id) {
      var known = list.filter(function (c) { return c.id === id; })[0];
      return known || { id: id, label: (labels[id] && (labels[id][l] || labels[id].fr)) || truth.appName(id) };
    });
  }

  /* Keep each establishment on its own operational surface. Universal cards
   * remain shared; restaurant-only fixtures declare data-venue-types in the
   * source markup. Integration cards can be rebuilt by dateRange.js, so tag
   * the restaurant delivery partners again before applying the gate. */
  function applyVenueRelevance() {
    var type = 'restaurant';
    try { type = window.KiwiVenue && window.KiwiVenue.getVenueType && window.KiwiVenue.getVenueType() || type; } catch (_) {}
    document.body.dataset.venueType = type;

    document.querySelectorAll('.integ-card').forEach(function (card) {
      var name = ((card.querySelector('.n') || {}).textContent || '').trim();
      if (name === 'Glovo' || name === 'Yassir Express') card.dataset.venueTypes = 'restaurant';
    });

    document.querySelectorAll('[data-venue-types]').forEach(function (node) {
      var allowed = String(node.dataset.venueTypes || '').split(/\s+/).filter(Boolean);
      var relevant = allowed.indexOf(type) >= 0;
      node.hidden = !relevant;
      if (relevant) {
        node.removeAttribute('aria-hidden');
        node.style.removeProperty('display');
      } else {
        node.setAttribute('aria-hidden', 'true');
        /* `hidden` on its own is a suggestion: .integ-card carries its own
         * `display: flex`, which outranks the browser's [hidden] rule — so the
         * gate was setting the attribute while a spa carried on being offered
         * Glovo and Yassir Express. Say it in a voice the cascade can hear. */
        node.style.setProperty('display', 'none', 'important');
      }
    });

    scheduleBackfill(true);
  }

  /* The gate is the adapter's, so its verdict leaves with the adapter — without
   * this, turning the skin off left a boutique's restaurant cards hidden. */
  function ungate() {
    document.querySelectorAll('[data-venue-types]').forEach(function (node) {
      node.hidden = false;
      node.removeAttribute('aria-hidden');
      node.style.removeProperty('display');
    });
    delete document.body.dataset.venueType;
  }

  /* ── Backfill the cells venue gating empties ────────────────────────────────
   *
   * .dash-cols is a THREE-column grid whose .dash-col children are
   * display:contents — the cards themselves are the grid items, the columns are
   * only DOM grouping. So hiding a card does not shrink a column, it leaves a
   * cell. A boutique loses both of the side column's cards (evening service,
   * stock reorder) and the row renders two cards across three tracks: a third
   * of the row is blank paper.
   *
   * Meanwhile five genuinely venue-agnostic analyses sit collapsed behind
   * "Plus d'analyses". Promote them into the empty cells.
   *
   * Selection is by FIT, not by topic: take whichever card's height sits
   * closest to the cards already in the row, so the promoted card completes the
   * row instead of introducing a new silhouette. Cards MOVE rather than copy —
   * each lives in exactly one place and the toggle's count follows. */
  var backfilled = [];
  var pinned = [];
  var backfillTimer = 0;
  var backfillTries = 0;

  /* The venue gate fires before the row is laid out, so a pass triggered
   * straight off it reads every height as 0 and would pick blind. Give the
   * layout a moment, and retry a bounded number of times until the geometry the
   * fit depends on actually exists. */
  function scheduleBackfill(fresh) {
    if (fresh) backfillTries = 0;
    clearTimeout(backfillTimer);
    backfillTimer = setTimeout(backfillVacatedCells, 120);
  }

  function restoreBackfill() {
    for (var i = backfilled.length - 1; i >= 0; i -= 1) {
      var move = backfilled[i];
      if (move.marker.parentNode) {
        move.marker.parentNode.insertBefore(move.node, move.marker);
        move.marker.remove();
      }
    }
    backfilled = [];
  }

  /* Move a card, leaving a marker where it stood so disable() can put it back
   * exactly — the adapter never destroys markup it did not create. */
  function relocate(node, host) {
    var marker = document.createComment('vexel-backfill-origin');
    node.parentNode.insertBefore(marker, node);
    backfilled.push({ node: node, marker: marker });
    host.appendChild(node);
  }

  /* Inline overrides this pass writes, each remembering what it displaced. */
  function pin(node, prop, value) {
    pinned.push({ node: node, prop: prop, prev: node.style[prop] });
    node.style[prop] = value;
  }

  function restorePins() {
    for (var i = pinned.length - 1; i >= 0; i -= 1) pinned[i].node.style[pinned[i].prop] = pinned[i].prev;
    pinned = [];
  }

  /* The toggle's count chip is filled once at page load from the pool size.
   * Promoting a card out of the pool makes that number a lie. */
  function syncMoreCount() {
    var pool = document.querySelector('[data-dash-more]');
    var chip = document.querySelector('[data-dmt-count]');
    if (!pool || !chip) return;
    /* The integrations panel lives in the same disclosure container, but it is
     * a utility, not an analysis. Counting it made the chip promise one more
     * analysis than the merchant could actually open. */
    var left = [].filter.call(pool.querySelectorAll('.block:not([data-integ-card])'), function (b) { return !b.hidden; }).length;
    chip.textContent = String(left);
    chip.hidden = left === 0;
  }

  function itemHeight(node) {
    return (!node || node.hidden) ? 0 : node.getBoundingClientRect().height;
  }

  /* Count TRACK CELLS, not cards. A card carrying `grid-column: 1 / span 2`
   * fills two of them, which is how a row holding five cells across three
   * tracks first read as "three cards, nothing missing". */
  function cellSpan(node) {
    var match = /span\s+(\d+)/.exec(getComputedStyle(node).gridColumn);
    return match ? Math.min(parseInt(match[1], 10), 12) : 1;
  }

  /* A seat this session emptied: gated away by venue, or given up by a card
   * that had nothing to show. A row that was always short keeps its shape. */
  function vacated(node) {
    return node.hidden
      && (node.hasAttribute('data-venue-types') || node.hasAttribute('data-vexel-vacated'));
  }

  /* Grid items of a .dash-cols row: the cards themselves, reached through the
   * display:contents columns. */
  function rowItems(row) {
    var items = [];
    var kids = row.children;
    for (var i = 0; i < kids.length; i += 1) {
      if (kids[i].classList.contains('dash-col')) {
        var inner = kids[i].children;
        for (var j = 0; j < inner.length; j += 1) items.push(inner[j]);
      } else {
        items.push(kids[i]);
      }
    }
    return items;
  }

  function backfillVacatedCells() {
    restoreBackfill();
    restorePins();

    var pool = document.querySelector('[data-dash-more]');

    var rows = document.querySelectorAll('.dash-cols, .vexel-bottom-row, .integ-grid');
    for (var r = 0; r < rows.length; r += 1) {
      var row = rows[r];
      var tracks = getComputedStyle(row).gridTemplateColumns.split(' ').filter(Boolean).length;
      if (tracks < 2) continue;

      /* Count by the `hidden` attribute, not by measured height. The gate that
       * creates the hole runs before the row has been laid out, so heights are
       * still 0 at this point; only the FIT below needs real geometry. */
      var items = rowItems(row);
      var visible = items.filter(function (n) { return !n.hidden; });
      if (!visible.length) continue;

      /* Only close what this session emptied. A trailing gap the row always
       * had — four cards across three tracks on a restaurant — is the grid's
       * own remainder, not dead space, and rewriting it would change the
       * default dashboard for the one venue type that has no problem. */
      var gated = items.filter(vacated).length;
      if (!gated) continue;

      var cells = visible.reduce(function (sum, n) { return sum + cellSpan(n); }, 0);
      var trailing = (tracks - (cells % tracks)) % tracks;
      var vacant = Math.min(trailing, gated);
      if (!vacant) continue;

      /* Promotion only makes sense for the main grid, where the cards in the
       * pool are the same species as the cards around the hole — and never for
       * a row inside the pool itself, which would rob it to fill it. Those rows
       * still get re-gridded below; the integrations live in one. */
      var filled = 0;
      if (pool && row.classList.contains('dash-cols') && !row.closest('[data-dash-more]')) {
        /* Fit needs real geometry. If the row has not been laid out yet, come
         * back rather than pick on zeroes. */
        var measured = visible.some(function (n) { return itemHeight(n) > 0; });
        if (!measured) {
          if (backfillTries < 12) { backfillTries += 1; scheduleBackfill(false); }
          return;
        }

        /* Height to match: the mean of what is already in the row. */
        var target = visible.reduce(function (sum, n) { return sum + itemHeight(n); }, 0) / visible.length;

        /* The empty column is the natural landing spot — appending there keeps
         * DOM order aligned with visual order. Fall back to the row itself. */
        var host = row.querySelector('.dash-col:last-of-type') || row;

        for (var v = 0; v < vacant; v += 1) {
          var candidates = [].slice.call(pool.querySelectorAll('.block')).filter(function (b) {
            return !b.hidden;
          });
          if (!candidates.length) break;

          var best = candidates[0];
          var bestGap = Math.abs(itemHeight(best) - target);
          for (var c = 1; c < candidates.length; c += 1) {
            var gap = Math.abs(itemHeight(candidates[c]) - target);
            if (gap < bestGap) { best = candidates[c]; bestGap = gap; }
          }

          relocate(best, host);
          filled += 1;
        }
      }

      /* Whatever nothing was promoted into stays blank paper. When every
       * surviving card fits on one line, drop the empty tracks instead and let
       * the row re-grid to the cards it actually has: a spa's two integrations
       * become two half-width tiles rather than two tiles and a void. Grids
       * that run to a second row keep their tracks — re-gridding those would
       * break the cards spanning two of them. */
      if (filled < vacant && cells + filled < tracks) {
        pin(row, 'gridTemplateColumns', 'repeat(' + (cells + filled) + ', minmax(0, 1fr))');
      }
    }

    balancePool();
    syncMoreCount();
  }

  /* "Plus d'analyses" is visually a two-column grid, but its DOM still groups
   * cards in two historical column wrappers and CSS gives each card a fixed
   * coordinate. Once venue filtering or promotion removes cards, those old
   * coordinates preserve the holes. Repack every survivor in semantic reading
   * order; an odd final card spans the row instead of leaving half of it empty. */
  function balancePool() {
    var grid = document.querySelector('[data-dash-more] .dash-cols');
    if (!grid) return;
    if (getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length !== 2) return;

    function cardFor(selector) {
      var child = grid.querySelector(selector);
      return child ? child.closest('.block') : null;
    }

    /* Preserve the dashboard's intended cross-column reading order instead of
     * inheriting the two source wrappers' DOM order. Unknown future cards join
     * after the known four and still participate in the compact layout. */
    var ordered = [
      cardFor('[data-products-list]'),
      cardFor('[data-staff-list]')
    ].filter(function (node, index, list) {
      return node && !node.hidden && list.indexOf(node) === index;
    });

    [].forEach.call(grid.querySelectorAll('.block'), function (node) {
      if (!node.hidden && ordered.indexOf(node) === -1) ordered.push(node);
    });
    if (!ordered.length) return;

    var rowCount = Math.ceil(ordered.length / 2);
    pin(grid, 'gridTemplateRows', 'repeat(' + rowCount + ', auto)');

    ordered.forEach(function (node, index) {
      var isOddLast = ordered.length % 2 === 1 && index === ordered.length - 1;
      pin(node, 'gridColumn', isOddLast ? '1 / -1' : String((index % 2) + 1));
      pin(node, 'gridRow', String(Math.floor(index / 2) + 1));
    });
  }

  function realSession() {
    try {
      return !!(window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal())
        || !!(window.KiwiVenue && window.KiwiVenue.isCustom && window.KiwiVenue.isCustom());
    } catch (_) { return false; }
  }

  /* Return the amounts AND the complete sales total. An unclassified receipt
   * remains in the denominator; otherwise one known 10 MAD dining sale beside
   * 90 MAD of unknown sales would be displayed as "Salle 100 %". */
  function channelAmounts(channels) {
    var empty = { amounts: Object.create(null), total: 0, classified: 0, unknown: 0 };
    if (!realSession() || !window.KiwiSales || !window.KiwiSales.list || !window.KiwiChannelSales) return empty;
    var venue = window.KiwiVenue && window.KiwiVenue.getVenue && window.KiwiVenue.getVenue();
    var rows = [];
    try { rows = window.KiwiSales.list(venue) || []; } catch (_) { return empty; }
    var bounds = window.KiwiDateRange && window.KiwiDateRange.bounds && window.KiwiDateRange.bounds();
    var from = bounds ? bounds[0] : -Infinity;
    var to = bounds && bounds[1] !== Infinity ? bounds[1] : Date.now() + 1;
    var ids = channels.map(function (c) { return c.id; });
    var refunds = [];
    try { refunds = (window.KiwiRefunds && window.KiwiRefunds.list && window.KiwiRefunds.list(venue)) || []; } catch (_) { refunds = []; }
    /* Le grand chiffre compte pendant 0,7 s et chaque image repasse ici : mêmes livres
     * (figés tant qu'ils n'ont pas bougé), même période, même seconde = même partage.
     * 41 partages pour un « 30 jours », 0,17 s d'un téléphone. */
    var last = channelAmounts.last, key = JSON.stringify([ids, from, bounds && bounds[1] !== Infinity ? to : 0, Math.floor(Date.now() / 1000), activeTrade()]);
    if (last && last.rows === rows && last.refunds === refunds && last.key === key) return last.out;
    var out = window.KiwiSalesHistory?.channels
      ? window.KiwiSalesHistory.channels(rows, refunds, ids, from, to, window.KiwiTrades, activeTrade())
      : window.KiwiChannelSales.breakdown(rows, ids, from, to, window.KiwiTrades, activeTrade(), refunds);
    channelAmounts.last = !out.partial && Object.isFrozen(rows) && Object.isFrozen(refunds) ? { rows: rows, refunds: refunds, key: key, out: out } : null;
    return out;
  }

  /* Le ciel de l'accueil (assets/sky/home.js) lit les canaux ICI : mêmes livres, même
   * répartition que les anneaux. `slice` découpe la part d'un canal sur une fenêtre. */
  window.KiwiHomeChannels = {
    read: function () {
      var channels = currentChannels(), split = channelAmounts(channels), amounts = split.amounts, demo = false;
      /* La démo partage le montant PUBLIÉ : lu à l'écran, il est faux tant que le grand chiffre compte. */
      if (!split.partial && !Object.keys(amounts).length && !split.total) { var home = window.KiwiDateRange && window.KiwiDateRange.home(); amounts = demoChannelAmounts(channels, home && home.chart ? home.chart.value : null); demo = true; }
      var total = channels.reduce(function (n, c) { return n + (amounts[c.id] || 0); }, 0);
      return { demo: demo, partial: !!split.partial, known: !split.partial && Object.keys(amounts).length > 0, total: total,
        list: channels.map(function (c) { return { id: c.id, label: c.label, amount: amounts[c.id] || 0 }; }) };
    },
    slice: function (id, edges) {
      var channels = currentChannels(), ids = channels.map(function (c) { return c.id; });
      var venue = window.KiwiVenue && window.KiwiVenue.getVenue && window.KiwiVenue.getVenue(), rows = [], refunds = [];
      try { rows = window.KiwiSales.list(venue) || []; } catch (_) { rows = []; }
      try { refunds = (window.KiwiRefunds && window.KiwiRefunds.list && window.KiwiRefunds.list(venue)) || []; } catch (_) { refunds = []; }
      var from = edges[0], to = edges[edges.length - 1], inside = function (r) { var ts = +(r && r.ts) || 0; return ts >= from && ts < to; };
      rows = rows.filter(inside);
      return edges.slice(1).map(function (end, i) {
        var out = window.KiwiChannelSales.breakdown(rows, ids, edges[i], end, window.KiwiTrades, activeTrade(), refunds);
        return (out && out.amounts && out.amounts[id]) || 0;
      });
    }
  };

  /* Poids de démonstration, un par canal du registre métier. Ils ne sont pas
   * une donnée : ils habillent le jeu de démo au même titre que « Visa 48 % »
   * dans le mix de paiement, et ne sortent jamais de ce chemin — `realSession()`
   * renvoie les vraies ventes, et une venue créée par un client n'a aucun
   * chiffre de démo à emprunter. Normalisés sur les canaux réellement présents,
   * donc un café (salle · terrasse · comptoir · à emporter) et une boutique
   * (comptoir · retrait · livraison) se répartissent chacun 100 %. */
  var DEMO_CHANNEL_WEIGHT = {
    dining: 100, terrace: 52, counter: 74, takeaway: 38, delivery: 27,
    catering: 30, pickup: 22, cheque: 18, store: 88, cabin: 96, home: 27,
    products: 19, club: 92, remote: 24, direct: 40, online: 26, onsite: 88,
    orderpro: 34
  };

  /* Le total de la période, lu là où le tableau de bord l'affiche déjà. */
  function periodRevenue() {
    var node = document.querySelector('[data-hero-amount]');
    return node ? numberFrom(node.textContent) : 0;
  }

  function demoChannelAmounts(channels, known) {
    if (realSession()) return {};
    var total = known == null ? periodRevenue() : known;
    if (!(total > 0) || !channels.length) return {};
    var weights = channels.map(function (c) { return DEMO_CHANNEL_WEIGHT[c.id] || 20; });
    var sum = weights.reduce(function (a, b) { return a + b; }, 0);
    if (!sum) return {};
    var out = Object.create(null);
    channels.forEach(function (channel, index) {
      out[channel.id] = total * (weights[index] / sum);
    });
    return out;
  }

  function serviceAmount(value) {
    if (!(value >= 0)) return '·';
    return window.KiwiNumber?.number(value) || Math.round(value).toLocaleString('fr-FR');
  }

  function servicePeriodLabel(range, l) {
    var fallback = (RANGE_STR[l] || RANGE_STR.fr)[range] || RANGE_STR.fr.aujourdhui;
    if (range !== 'personnalise') return fallback;
    try {
      var raw = localStorage.getItem('kiwiCustomRange') || '';
      var dates = raw.split('|');
      if (/^\d{4}-\d{2}-\d{2}$/.test(dates[0]) && /^\d{4}-\d{2}-\d{2}$/.test(dates[1])) return dates[0] + ' · ' + dates[1];
    } catch (_) {}
    return fallback;
  }

  function ringMarkup(amount, share, label, tone, caption) {
    var radius = 48;
    var circumference = 2 * Math.PI * radius;
    var empty = amount == null;
    /* L'arc porte la part du canal dans le total de la période. Sans part
     * connue il reste vide — un anneau plein par défaut mentirait. */
    var dash = empty ? 0 : Math.max(0, Math.min(1, share)) * circumference;
    /* A channel ring is always a percentage scale. Even before a breakdown is
     * available, showing 0 % is more legible than changing the unit into a
     * dash. The subtitle still states that the breakdown is unavailable, so
     * zero never masquerades as measured channel data. */
    var pct = Math.round((empty ? 0 : share) * 100) + ' %';
    return '<div class="vexel-ring-item' + (empty ? ' is-empty' : '') + '">' +
      '<svg width="110" height="110" viewBox="0 0 110 110" aria-hidden="true"><circle class="track" cx="55" cy="55" r="' + radius + '"/>' +
      '<circle class="value ' + tone + '" cx="55" cy="55" r="' + radius + '" data-dash="' + dash.toFixed(1) + '" stroke-dasharray="0 ' + circumference.toFixed(1) + '" transform="rotate(-90 55 55)"/>' +
      '<text x="55" y="57">' + esc(pct) + '</text></svg>' +
      /* Montant et unité sur une ligne, groupés par une espace insécable visible
       * (« 301 850 MAD ») : l'espace fine de fr-FR disparaissait à cette taille. */
      (empty ? '' : '<strong>' + esc(serviceAmount(amount).replace(/\u202f/g, '\u00a0') + (caption ? '\u00a0' + caption : '')) + '</strong>') + '<span>' + esc(label) + '</span>' +
    '</div>';
  }

  function serviceGoals() {
    return el('section', 'vexel-goals-card', '<h2></h2><p data-vexel-service-sub></p><div class="vexel-rings"></div>');
  }

  function renderServiceGoals(range) {
    var card = document.querySelector('.vexel-goals-card');
    if (!card) return;
    var l = lang();
    var copy = SERVICE_STR[l] || SERVICE_STR.fr;
    var clientCopy = CLIENT_STR[l] || CLIENT_STR.fr;
    var channels = currentChannels();
    var split = channelAmounts(channels);
    if (split.partial) {
      setText(card.querySelector('[data-vexel-service-sub]'), { fr: 'Chargement / indisponible hors ligne', en: 'Loading / unavailable offline', ar: 'جار التحميل / غير متاح دون اتصال' }[l] || '…');
      setText(card.querySelector('.vexel-rings'), '…');
      state.goalSignature = ''; return;
    }
    var amounts = split.amounts;
    if (!Object.keys(amounts).length && !split.total) amounts = demoChannelAmounts(channels);
    var hasAmounts = Object.keys(amounts).length > 0;
    var period = servicePeriodLabel(range, l);
    var classifiedTotal = channels.reduce(function (sum, channel) {
      return sum + (amounts[channel.id] > 0 ? amounts[channel.id] : 0);
    }, 0);
    var total = split.total > 0 ? split.total : classifiedTotal;
    /* Un remboursement non imputé laisse les parts classées au-dessus du net :
     * les anneaux se lisent alors sur leur somme, jamais au-delà de 100 %. */
    var shareBase = Math.max(total, classifiedTotal);

    /* Le rendu est relancé à chaque mutation du tableau de bord ; réécrire les
     * anneaux à l'identique casserait leur animation d'arc en boucle. */
    var distribution = channels.map(function (c) { return c.id + ':' + Math.round((amounts[c.id] || 0) * 100); }).join(',');
    var signature = [l, range, total.toFixed(0), Math.round((split.unknown || 0) * 100), distribution].join('|');
    if (state.goalSignature === signature) return;
    state.goalSignature = signature;
    var reportLabel = { fr: 'Générer le rapport', en: 'Generate report', ar: 'إنشاء التقرير' };
    setText(document.querySelector('.vexel-report-btn span'), reportLabel[l]);
    var reportBtn = document.querySelector('.vexel-report-btn');
    if (reportBtn) reportBtn.setAttribute('aria-label', reportLabel[l]);
    setText(document.querySelector('[data-vexel-client-label]'), clientCopy.label);
    setText(document.querySelector('[data-vexel-client-period]'), period);
    setText(card.querySelector('h2'), copy.title);
    /* « Indisponible » ne vaut que s'il y a des ventes sans canal. Avant la
     * première vente de la journée, il n'y a rien à ventiler : on le dit. */
    var splitLabel = hasAmounts ? copy.share : (total > 0 ? copy.unavailable : copy.noSales);
    if (hasAmounts && split.total > 0 && split.unknown > 0) {
      splitLabel += ' · ' + Math.round(split.unknown / split.total * 100) + ' % ' + copy.unclassified;
    }
    setText(card.querySelector('[data-vexel-service-sub]'), splitLabel + ' · ' + period);
    /* Dégradé monochrome, du canal le plus fort au plus faible. L'ambre est la
     * couleur d'alerte du tableau de bord : l'employer ici ferait lire « à
     * emporter » comme un problème alors que c'est une part comme une autre. */
    var tones = ['t1', 't2', 't3', 't4'];
    /* Le ton suit le RANG, pas l'ordre du registre métier : sur une boutique
     * la livraison passe devant le retrait, et une rampe posée dans l'ordre de
     * déclaration donnerait le vert le plus pâle à la part la plus grosse. */
    var rank = channels.map(function (channel, index) { return index; }).sort(function (a, b) {
      return (amounts[channels[b].id] || 0) - (amounts[channels[a].id] || 0);
    });
    var toneFor = [];
    rank.forEach(function (channelIndex, position) { toneFor[channelIndex] = tones[Math.min(position, tones.length - 1)]; });
    var rings = channels.map(function (channel, index) {
      var amount = hasAmounts && amounts[channel.id] != null ? amounts[channel.id] : null;
      return ringMarkup(amount, shareBase > 0 && amount != null ? amount / shareBase : 0, channel.label, toneFor[index], 'MAD');
    });
    var ringHost = card.querySelector('.vexel-rings');
    ringHost.innerHTML = rings.join('');
    /* Un timer, pas un requestAnimationFrame : un onglet en arrière-plan n'en
     * exécute aucun, et la signature interne empêche un second rendu — les
     * anneaux resteraient vides jusqu'au prochain changement de plage. */
    ringHost.querySelectorAll('.value[data-dash]').forEach(function (arc, index) {
      setTimeout(function () {
        arc.setAttribute('stroke-dasharray', arc.dataset.dash + ' ' + (2 * Math.PI * 48).toFixed(1));
      }, 60 + index * 110);
    });

    /* An empty channel split is still useful context: the subtitle says that
     * the breakdown is unavailable and the rings name the channels that will
     * populate. Keep the card in the compact analytics pair instead of making
     * the payment card jump between half and full width as sales arrive. */
    card.hidden = false;
    card.removeAttribute('aria-hidden');
    card.removeAttribute('data-vexel-vacated');
    scheduleBackfill(true);
  }

  function updateGoalRangeLabel(range) {
    var target = document.querySelector('[data-vexel-goal-label]');
    if (!target) return;
    var locale = lang();

    if (range === 'aujourdhui') {
      setText(target, locale === 'ar' ? 'هدف اليوم' : locale === 'en' ? "Today's goal" : 'Objectif du jour');
      return;
    }
    if (range === 'hier') {
      setText(target, locale === 'ar' ? 'هدف أمس' : locale === 'en' ? "Yesterday's goal" : "Objectif d'hier");
      return;
    }
    if (range === 'personnalise') {
      setText(target, locale === 'ar' ? 'هدف الفترة' : locale === 'en' ? 'Period goal' : 'Objectif · période');
      return;
    }

    /* The selector is dateRange.js's rendered source of truth.  Prefer the
     * range's own pill copy ("7 jours", "30 jours"), then its headline for
     * ranges that do not have a compact pill. */
    var ownLabel = document.querySelector('.dr-pill[data-range="' + range + '"]');
    var text = ownLabel ? ownLabel.textContent : '';
    if (!text) {
      var headline = document.querySelector('[data-dr-label]');
      text = headline ? headline.textContent : '';
    }
    text = String(text || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('fr-FR');
    setText(target, text ? (locale === 'ar' ? 'الهدف · ' : locale === 'en' ? 'Goal · ' : 'Objectif · ') + text : '');
  }

  function bindRangeLabel() {
    var api = window.KiwiDateRange;
    if (!api || typeof api.subscribe !== 'function' || typeof api.getDateRange !== 'function') {
      setText(document.querySelector('[data-vexel-goal-label]'), '');
      return;
    }
    var update = function (range) {
      updateGoalRangeLabel(range);
      renderServiceGoals(range);
      applyVenueRelevance();
    };
    update(api.getDateRange());
    state.rangeUnsubscribe = api.subscribe(update);
    if (window.KiwiVenue && typeof window.KiwiVenue.subscribe === 'function') {
      state.venueUnsubscribe = window.KiwiVenue.subscribe(function () {
        update(api.getDateRange());
      });
    }
    state.langHandler = function () { update(api.getDateRange()); };
    window.addEventListener('kiwi:langchange', state.langHandler);
  }

  function createLayout() {
    var standard = document.querySelector('#kw-main > .container .dash-standard');
    var header = document.querySelector('#kw-main > .container > .dash-date-range');
    var pageHead = document.querySelector('#kw-main > .container > .page-head');
    var kpis = standard && standard.querySelector('[data-kpi-band]');
    var kpiHead = standard && standard.querySelector('.kpi-band-head');
    var hero = standard && standard.querySelector('.hero-today');
    var mix = standard && standard.querySelector('[data-mix-block]');
    var dateControl = header && header.querySelector('.dr-control');
    var topbarInner = document.querySelector('.topbar > .topbar-inner');
    if (!standard || !header || !kpis || !hero || !mix) return false;

    var root = el('div', 'vexel-compose');
    var kpiSection = el('section', 'vexel-kpi-section');
    var revenue = el('div', 'vexel-revenue-row');
    var bottom = el('div', 'vexel-bottom-row');
    var utilities = el('div', 'vexel-utilities');

    standard.insertBefore(root, standard.firstChild);
    state.root = root;

    rememberMove(header, root);
    rememberMove(dateControl, header);
    header.appendChild(reportButton());

    root.appendChild(kpiSection);
    rememberMove(kpiHead, kpiSection);
    rememberMove(kpis, kpiSection);

    root.appendChild(revenue);
    var insights = hero.querySelector('.hero-right');
    rememberMove(hero, revenue);
    hero.appendChild(revenueLegend());
    revenue.appendChild(goalRail());

    root.appendChild(bottom);
    bottom.appendChild(serviceGoals());
    rememberMove(mix, bottom);

    /* Kiwi Insights (recommandation du jour, questions suggérées, champ de
     * saisie) vivait dans .hero-right, que la peau masquait : une surface
     * entière — et la seule entrée vers l'assistant depuis l'accueil —
     * disparaissait de l'écran. Elle reprend sa place dans sa propre rangée
     * sous le bas de page, hors de portée du sélecteur qui la masque
     * (.vexel-revenue-row .hero-right). */
    if (insights) {
      var insightsRow = el('div', 'vexel-insights-row');
      root.appendChild(insightsRow);
      rememberMove(insights, insightsRow);
    }

    root.appendChild(utilities);
    rememberMove(pageHead, utilities);

    var profile = topbarMerchant();
    if (profile && topbarInner) topbarInner.appendChild(profile);

    state.active = true;
    bindRangeLabel();
    return true;
  }

  /* Une tuile, deux lignes, toujours les mêmes (30 nov. 2026) : la valeur, puis
   * « −80 % vs 7 jours préc. ». Le chiffre se rangeait À CÔTÉ de la valeur quand
   * il tenait (« 6   −80 % »), DESSOUS sinon : six tuiles, deux mises en page.
   * dateRange.js pose le chiffre et la légende en données (data-delta,
   * data-cmp) ; sans elles, l'ancien découpage du texte reste le repli. */
  function splitDelta(card) {
    var source = card.querySelector(':scope > .d') || card.querySelector('.vexel-kpi-delta');
    if (!source) return;
    var selectedComparison = window.KiwiDateRange?.kpiComparisonLabel?.() || '';
    var row = card.querySelector(':scope > .vexel-kpi-comparison');
    if (card.querySelector('.vexel-kpi-baseline') && row) {
      setText(row.querySelector('.vexel-kpi-cmp'), source.textContent.trim() && source.dataset.delta !== '' ? selectedComparison : '');
      return;
    }
    var text = (source.textContent || '').replace(/\s+/g, ' ').trim();
    var match = text.match(/^([^\s]+(?:\s*%)?|—)(?:\s+(.*))?$/);
    var hasData = source.dataset && 'delta' in source.dataset;
    var delta = hasData ? source.dataset.delta : (match ? match[1] : text);
    var comparison = hasData ? source.dataset.cmp : (match && match[2] ? match[2] : '');

    var baseline = el('div', 'vexel-kpi-baseline');
    var value = card.querySelector(':scope > .v');
    source._vexelOriginalHTML = source.innerHTML;
    source._vexelOriginalClass = source.className;
    source.classList.add('vexel-kpi-delta');
    /* Sans comparaison, la ligne garde la note de la tuile (« Estimation… »). */
    setText(source, delta || (hasData ? text : ''));
    if (value) baseline.appendChild(value);
    card.insertBefore(baseline, card.querySelector(':scope > .sp'));

    row = el('div', 'vexel-kpi-comparison');
    var caption = el('span', 'vexel-kpi-cmp');
    /* Delta vide = aucune période de comparaison : pas de légende qui
     * annoncerait une comparaison qui n'a pas eu lieu. */
    setText(caption, delta ? (selectedComparison || comparison || 'par rapport à la période précédente') : '');
    row.appendChild(source);
    row.appendChild(caption);
    card.insertBefore(row, card.querySelector(':scope > .sp'));
  }

  function cleanDecorations() {
    document.querySelectorAll('[data-kpi-band] .vexel-kpi-baseline').forEach(function (baseline) {
      var card = baseline.closest('.kpi-m');
      var value = baseline.querySelector(':scope > .v');
      var source = card && card.querySelector('.vexel-kpi-delta');
      if (card && value) card.insertBefore(value, baseline);
      if (card && source) {
        card.insertBefore(source, baseline);
        if (source._vexelOriginalHTML != null) source.innerHTML = source._vexelOriginalHTML;
        if (source._vexelOriginalClass != null) source.className = source._vexelOriginalClass;
      }
      baseline.remove();
    });
    document.querySelectorAll('[data-kpi-band] .vexel-kpi-comparison').forEach(function (node) { node.remove(); });
    document.querySelectorAll('.vexel-report-btn, .vexel-revenue-legend, .vexel-topbar-merchant').forEach(function (node) { node.remove(); });
  }

  function numberFrom(text) {
    var cleaned = String(text || '').replace(/[^0-9,.-]/g, '');
    cleaned = lang() === 'en' ? cleaned.replace(/,/g, '') : cleaned.replace(',', '.');
    var value = parseFloat(cleaned);
    return Number.isFinite(value) ? value : 0;
  }

  /* Customer growth has two measured values: the selected period and the
   * previous equal period encoded by its delta. The old sparkline drew nine
   * decorative bends that were not backed by nine observations. Plot exactly
   * the two values Kiwi knows, with a monotonic curve and a zero-based scale,
   * so the direction and amplitude agree with the number printed below it. */
  /* Une capsule pleine a X %, et non une courbe.
   *
   * Ce graphique n'a jamais eu qu'UN point reel. Il reconstituait le
   * « precedent » en divisant la valeur affichee par (1 + delta / 100), puis
   * tracait une spline lissee entre les deux. La courbe montante qu'on voyait
   * n'etait donc pas un historique : c'etait le meme chiffre, dessine deux fois
   * et relie a lui-meme. Aucune serie jour par jour n'existe pour cet
   * indicateur, ni en demo ni en reel -- `sales` n'a pas de client rattache
   * (schema.sql), donc personne ne peut dire combien de clients sont passes
   * mardi dernier.
   *
   * Ce que la donnee dit vraiment, c'est une PART : tant de clients deja venus
   * sur tant de clients vus. C'est donc une part qu'on dessine. Le contour
   * (.line) porte le total, le remplissage (.fill) la portion fidele. Quand le
   * livre client est vide, le contour reste seul : la forme est connue, le
   * chiffre ne l'est pas. */
  /* La tuile du bandeau porte un RAPPORT, « 286 / 653 ». On lit les deux nombres
   * tels qu'elle les a formates -- pas question de les reformater ici, le
   * bandeau a deja applique la locale, et un second passage casserait les
   * milliers en arabe. */
  function parseClients(text) {
    var parts = String(text || '').split('/');
    var current = /\d/.test(parts[0] || '') ? Math.max(0, numberFrom(parts[0])) : NaN;
    var total = parts.length > 1 && /\d/.test(parts[1]) ? Math.max(0, numberFrom(parts[1])) : NaN;
    return {
      known: Number.isFinite(current) && Number.isFinite(total) && total > 0,
      current: current,
      total: total,
      currentText: window.KiwiNumber ? window.KiwiNumber.number(current) : (parts[0] || '').trim(),
      totalText: window.KiwiNumber ? window.KiwiNumber.number(total) : (parts[1] || '').trim()
    };
  }

  function renderClientRing(read, noneSeen) {
    var arc = document.querySelector('[data-vexel-client-arc]');
    var pctNode = document.querySelector('[data-vexel-client-pct]');
    var title = document.querySelector('[data-vexel-client-chart-title]');
    if (!arc) return;

    var circumference = CLIENT_RING_C;
    var share = read.known ? Math.min(1, read.current / read.total) : 0;
    var dash = (read.known ? (share * circumference).toFixed(2) : '0') + ' ' + circumference.toFixed(2);
    if (arc.getAttribute('stroke-dasharray') !== dash) arc.setAttribute('stroke-dasharray', dash);
    var svg = title && title.ownerSVGElement;
    if (!read.known) {
      // Un anneau plein par defaut mentirait : sans carnet, rien n'est mesure.
      setText(pctNode, noneSeen ? '' : '·');
      setText(title, '');
      /* An image with no name is worse than none: hide the empty ring. */
      if (svg && svg.getAttribute('aria-hidden') !== 'true') svg.setAttribute('aria-hidden', 'true');
      return;
    }
    if (svg) svg.removeAttribute('aria-hidden');
    var percent = (share * 100).toFixed(1);
    if (arc.dataset.share !== percent) arc.dataset.share = percent;

    var l = lang();
    var pct = Math.round(share * 100) + ' %';
    setText(pctNode, pct);
    setText(title, l === 'en' ? read.currentText + ' of ' + read.totalText + ' customers seen had come before · ' + pct
      : l === 'ar' ? read.currentText + ' من ' + read.totalText + ' من العملاء سبق أن زاروا · ' + pct
      : read.currentText + ' clients déjà venus sur ' + read.totalText + ' clients vus · ' + pct);
  }

  function refresh() {
    state.raf = 0;
    if (!state.active || !document.body.classList.contains(CLASS)) return;

    document.querySelectorAll('.vexel-compose [data-kpi-band] .kpi-m').forEach(splitDelta);

    /* Les anneaux se déduisent du total de la période, qui n'est écrit qu'après
     * le changement de plage — d'où une seconde passe ici. La signature interne
     * absorbe les appels qui ne changent rien. */
    try {
      var api = window.KiwiDateRange;
      if (api && typeof api.getDateRange === 'function') renderServiceGoals(api.getDateRange());
    } catch (_) {}

    var amountSource = document.querySelector('[data-hero-amount]');
    var goalLabel = document.querySelector('[data-goal-label]');
    var goalPct = document.querySelector('[data-goal-pct]');
    var goalFill = document.querySelector('[data-goal-fill]');
    var currentTarget = document.querySelector('[data-vexel-goal-current]');
    var targetTarget = document.querySelector('[data-vexel-goal-target]');
    var pctTarget = document.querySelector('[data-vexel-goal-pct]');
    var fillTarget = document.querySelector('[data-vexel-goal-fill]');
    var restTarget = document.querySelector('[data-vexel-goal-rest]');
    /* « 1 350,00 » au-dessus d'une bande qui écrit « 1 350 » : les centimes ronds tombent (30 nov. 2026). */
    var amountText = amountSource ? amountSource.textContent.replace(/MAD|درهم/i, '').trim().replace(/[,.]00$/, '') : '·';
    var targetText = goalLabel ? (goalLabel.dataset.goalAmount || goalLabel.textContent.split('·').pop().trim()) : '';
    /* « 31500 » brut à côté de « 13 148 » groupé (audit 17) : l'objectif saisi prend les milliers de la langue. */
    var targetRaw = /^(\d{4,})(\s*(?:MAD|درهم))?$/i.exec(targetText);   // « 31500 MAD » : l'unité suit le nombre (audit 18)
    if (targetRaw && window.KiwiNumber?.number) targetText = window.KiwiNumber.number(Number(targetRaw[1])) + (targetRaw[2] || '');
    var pctText = goalPct ? goalPct.textContent.trim() : '·';
    /* Aucun objectif saisi : la source pose le drapeau et écrit « à définir »
     * au lieu d'un montant. Sans ce test la carte recopiait « à définir » dans
     * la cible, « — atteint » dans le pourcentage et un « Reste NaN MAD ». */
    var goalUnset = !!(goalLabel && goalLabel.dataset && goalLabel.dataset.goalUnset);
    /* Sans objectif, le chiffre du jour sous « OBJECTIF DU JOUR » se lisait
     * comme l'objectif lui-même (« 85,00 · Aucun objectif défini »). */
    setText(currentTarget, goalUnset ? '' : amountText);
    /* Objectif proposé par le tableau de bord (hero.js › suggestedGoal) : on le dit. */
    var goalSuggested = !goalUnset && !!(goalLabel && goalLabel.dataset && goalLabel.dataset.goalSuggested);
    if (targetTarget) {
      var copy = GOAL_STR[lang()] || GOAL_STR.fr;
      setText(targetTarget, goalSuggested ? '/ ' + targetText + ' · ' + copy.short : (!goalUnset && targetText ? '/ ' + targetText : ''));
      if (goalSuggested) {
        if (targetTarget.title !== copy.suggested) targetTarget.title = copy.suggested;
      } else targetTarget.removeAttribute('title');
    }
    if (goalUnset) {
      if (pctTarget) delete pctTarget.dataset.numericPhrase;
      setText(pctTarget, (SERVICE_STR[lang()] || SERVICE_STR.fr).goalUnset);
    } else setNumericPhrase(pctTarget, pctText, (GOAL_STR[lang()] || GOAL_STR.fr).reached, false);
    if (fillTarget) {
      var width = goalUnset ? '0%' : (goalFill ? goalFill.style.width : pctText);
      if (fillTarget.style.width !== width) fillTarget.style.width = width;
    }
    if (restTarget) {
      var remaining = goalUnset ? 0 : Math.max(0, numberFrom(targetText) - numberFrom(amountText));
      if (remaining) setNumericPhrase(restTarget, (window.KiwiNumber?.number(remaining) || String(Math.round(remaining))) + (lang() === 'ar' ? ' درهم' : ' MAD'), (GOAL_STR[lang()] || GOAL_STR.fr).rest, true);
      else { delete restTarget.dataset.numericPhrase; setText(restTarget, ''); }
    }

    /* Miroir des comparaisons du panneau masqué. On recopie le libellé et la
     * valeur tels qu'ils sont écrits par la source — aucun calcul ici, aucune
     * donnée inventée. La signature évite de reconstruire à chaque frame. */
    var compareTarget = document.querySelector('[data-vexel-goal-compare]');
    if (compareTarget) {
      var pairs = [];
      document.querySelectorAll('.hero-left-today .hero-breakdown [data-hero-delta]').forEach(function (block) {
        var labelNode = block.querySelector('.l');
        var valueNode = block.querySelector('[data-hero-delta-val]');
        if (!labelNode || !valueNode) return;
        var pair = { l: labelNode.textContent.trim(), v: valueNode.textContent.trim() };
        if (!pair.l || !pair.v || pair.l === 'undefined') return;
        pairs.push(pair);
      });
      var sig = pairs.map(function (p) { return p.l + '|' + p.v; }).join('~');
      if (compareTarget.getAttribute('data-vexel-sig') !== sig) {
        compareTarget.setAttribute('data-vexel-sig', sig);
        compareTarget.textContent = '';
        pairs.forEach(function (p) {
          var row = el('div', 'vexel-goal-cmp');
          var label = document.createElement('span');
          label.textContent = p.l;
          var value = document.createElement('b');
          value.textContent = p.v;
          if (/^\+/.test(p.v)) value.className = 'up';
          else if (/^[-−]/.test(p.v)) value.className = 'down';
          row.appendChild(label);
          row.appendChild(value);
          compareTarget.appendChild(row);
        });
      }
    }

    var clientBand = (document.querySelector('[data-kpi-band]') || {}).dataset || {};
    var clientValue = document.querySelector('[data-vexel-client-value]');
    var clientDelta = document.querySelector('[data-vexel-client-delta]');
    var clientText = clientBand.clients || '·';
    var clientDeltaText = clientBand.clientsDelta || '';
    /* Le grand chiffre ne porte plus que les fideles ; le total part dans la
     * legende, ou il se lit comme une phrase (« sur 653 clients vus ») plutot
     * que comme la moitie d'une fraction. */
    var read = parseClients(clientText);
    /* Un vrai établissement lit son carnet directement : la carte ne dépend plus
       d'une tuile de la bande, absente chez une boutique ou retirée par le
       commerçant, et qui la laissait sur « · » malgré des clients venus. */
    /* Le carnet a répondu « personne » (boutique neuve, journée calme) : c'est
       un zéro mesuré, pas une donnée manquante. La carte disait « · » et un
       anneau vide sans un mot, et se lisait comme une panne. */
    var noneSeen = false;
    try {
      var mix = window.KiwiDateRange && window.KiwiDateRange.clientMix && window.KiwiDateRange.clientMix();
      if (mix && mix.visitors > 0) read = parseClients(mix.regulars + ' / ' + mix.visitors);
      else if (mix && mix.visitors === 0 && !read.known) noneSeen = true;
    } catch (_) {}
    var clientCopy = CLIENT_STR[lang()] || CLIENT_STR.fr;
    setText(clientValue, read.known ? read.currentText : (noneSeen ? '0' : '·'));
    setText(document.querySelector('[data-vexel-client-caption]'),
      read.known ? clientCopy.of.replace('{n}', read.totalText) : (noneSeen ? clientCopy.none : ''));
    if (clientDelta && clientDelta.dir !== 'ltr') clientDelta.dir = 'ltr';
    if (clientValue && clientValue.dir !== 'ltr') clientValue.dir = 'ltr';
    setText(clientDelta, clientDeltaText);
    renderClientRing(read, noneSeen);
  }

  function scheduleRefresh() {
    if (!state.raf) state.raf = requestAnimationFrame(refresh);
  }

  function enable() {
    if (state.active || !createLayout()) return;
    state.observer = new MutationObserver(scheduleRefresh);
    state.observer.observe(document.querySelector('.dash-standard'), {
      childList: true, subtree: true, characterData: true, attributes: true,
      attributeFilter: ['style', 'class']
    });
    scheduleRefresh();
  }

  function disable() {
    if (!state.active) return;
    if (state.observer) state.observer.disconnect();
    state.observer = null;
    if (state.rangeUnsubscribe) state.rangeUnsubscribe();
    state.rangeUnsubscribe = null;
    if (state.venueUnsubscribe) state.venueUnsubscribe();
    state.venueUnsubscribe = null;
    if (state.langHandler) window.removeEventListener('kiwi:langchange', state.langHandler);
    state.langHandler = null;
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
    state.goalSignature = '';

    cleanDecorations();
    restoreConcealed();
    /* Before restoreMoves(), so promoted cards go home to "Plus d'analyses"
     * rather than travelling with whatever container the adapter unwinds. */
    restoreBackfill();
    restorePins();
    ungate();
    syncMoreCount();
    restoreMoves();
    if (state.root) state.root.remove();
    state.root = null;
    state.active = false;
  }

  function sync() {
    if (document.body.classList.contains(CLASS)) enable();
    else disable();
  }

  function init() {
    sync();
    new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    /* A card the dashboard hides after load (health and benchmark, on a real
     * store) left the chip saying "4" over two cards, and a hole in the pool
     * grid. The full pass only runs when the channel split changes. */
    var pool = document.querySelector('[data-dash-more]');
    if (pool) new MutationObserver(function () {
      if (state.active) scheduleBackfill(true);
      else syncMoreCount();
    }).observe(pool, { attributes: true, attributeFilter: ['hidden'], subtree: true });
  }

  document.addEventListener('kiwi:history-ready', function () { if (state.active) { scheduleBackfill(true); scheduleRefresh(); } });
  function start() {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
    else init();
  }

  /* Vexel is the default dashboard, so its DOM composition is first-paint
   * work, not background work. Waiting for the PIN/greeting gate exposed the
   * legacy source layout, then replaced it on the next idle callback. Compose
   * while the lock still covers the app; the observer keeps the moved live
   * widgets current as their deferred data modules finish booting. */
  start();
})();
