    /* Build the chosen-options array (and €) from a draft selection. */
    function optsFromSel(itemId, sel) {
      const opts = [];
      const formulaOptionIds = typeof svDishGroups === 'function' ? svDishGroups(itemId, sel) : (typeof itemOptions !== 'undefined' ? (itemOptions[itemId] || []) : []);   // packs compris (assets/serveur/packs.js)
      formulaOptionIds.forEach(g => {
        const def = optionGroups[g], s = sel[g], first = opts.length;
        if (def.kind === 'radio' && s) {
          const v = def.vals.find(v => v.n === s);
          opts.push({ group: g, label: s, price: v && v.p ? v.p : 0 });
        } else if (def.kind === 'toggle' && s === true) {
          opts.push({ group: g, label: def.name, price: 0 });
        } else if (def.kind === 'multi' && s && s.size) {
          def.vals.forEach(v => { if (s.has(v.n)) opts.push({ group: g, label: v.n, price: v.p || 0 }); });
        }
        // Le prix de l'option compte une fois par plat : son premier choix pris le porte, comme à la caisse.
        if (opts[first]) opts[first].price += +def.price || 0;
      });
      return opts;
    }

    /* Human summary shown under the order line — multis grouped under their name. */
    function optsSummary(opts) {
      if (!opts || !opts.length) return '';
      const parts = [], multiBy = {};
      opts.forEach(o => {
        const def = optionGroups[o.group];
        if (def && def.kind === 'multi') (multiBy[o.group] = multiBy[o.group] || []).push(o.label);
        else parts.push(o.label);  // radio value or toggle group-name
      });
      Object.keys(multiBy).forEach(g => parts.push(`${optionGroups[g].name}: ${multiBy[g].join(', ')}`));
      return parts.join(' · ');
    }

    /* Le prix est figé quand l'article entre dans la commande ; le serveur
       refait le calcul à l'envoi (priceOrder) et c'est lui qui fait foi. */
    function svPromoPrice(item, unit) {
      const P = window.KiwiMenuPromos;
      const hit = (P && svPromos.length) ? P.resolve(svPromos, { itemId: item.id, catId: item.cat }, unit, Date.now()) : null;
      return hit ? { price: hit.price, promo: hit.promo } : { price: unit, promo: null };
    }

    function svPromoKey(stamp) { return (stamp && window.KiwiMenuPromos) ? window.KiwiMenuPromos.stackKey(stamp) : ''; }

    function svPromoLine(l) {
      const p = l && l.promo;
      if (!p) return '';
      return `<span class="td-item-promoline">${esc(p.badge || '')} · ${esc(p.name || '')}<s>${fmtMAD(p.before * l.qty)}</s></span>`;
    }

    /* Apply a menu document directly to the screen. The network response must
       remain the source of truth even when Web Storage is unavailable (private
       browsing, an installed iOS app after eviction, or a restrictive browser
       policy). Previously svFetchCarte() wrote to localStorage and then asked
       svRebuildCarte() to read it back; a failed write silently discarded a
       perfectly valid live menu and left the Menu tab empty. */
    function svApplyCarte(d) {
      if (!d || !Array.isArray(d.items)) return false;
      const cats = Array.isArray(d.cats) ? d.cats.filter(c => c && c.id) : [];
      svCats = cats;
      const labels = { all: 'Tout' }, order = ['all'], sheetsBefore = svSheetSig();   // ce que lisent les feuilles ouvertes, avant l'échange
      /* Le routage vit sur la categorie (voir assets/menu-catalog.js). Le
         serveur lisait it.station, qui n'existe plus : sans ce report, chaque
         commande annoncait le premier poste de la liste. */
      const catStation = {};
      cats.forEach((c) => { labels[c.id] = c.name || 'Sans nom'; catStation[c.id] = { station: String(c.station || ''), also: Array.isArray(c.also) ? c.also : [] }; order.push(c.id); });
      let loose = false;
      const allRawItems = (d.items || []).concat(Array.isArray(d.formulaItems) ? d.formulaItems : []);
      const allItems = allRawItems.filter(it => it && it.id && it.name && !it.archived).map((it) => ({
        id: it.id,
        cat: (it.catId && labels[it.catId]) ? it.catId : (loose = true, '_autres'),
        subId: it.subId || null,
        subLabel: (() => { const c=cats.find(c=>c.id===it.catId), s=c&&it.subId?(c.sub||[]).find(s=>s.id===it.subId):null; return s?s.name:''; })(),
        name: it.name,
        // Traductions du patron (assets/menu-i18n.js), lues à l'affichage seulement.
        i18n: it.i18n || null,
        price: +it.price || 0,
        // Le poste de préparation, hérité de sa catégorie, pour annoncer au
        // serveur OÙ part sa commande (voir svStationNames).
        station: '', ...catStation[(it.catId && labels[it.catId]) ? it.catId : ''],
        opts: Array.isArray(it.opts) ? it.opts.slice() : [],
        packs: Array.isArray(it.packs) && !(it.formula && Array.isArray(it.formula.slots) && it.formula.slots.length) ? it.packs.map(String) : [],   // ses packs (« Brunch it »), jamais sur une formule (assets/serveur/packs.js)
        formula: it.formula || null, combo: it.combo === true, comboPeople: +it.comboPeople || 0,
        avail: it.avail !== false,
        formulaOnly: it.formulaOnly === true,
        archived: it.archived === true,
      }));
      const items = allItems.filter((it) => it.avail !== false && !it.formulaOnly && !it.archived);
      svFormulaItems = allItems;
      if (loose) { labels._autres = 'Autres'; order.push('_autres'); }
      svStations = (Array.isArray(d.stations) ? d.stations : [])
        .filter(s => s && s.id && s.name)
        .map(s => ({ id: String(s.id), name: String(s.name) }));
      /* Les options du patron remplacent celles de la démo — même forme, donc
         la feuille d'options ci-dessus fonctionne sans changer d'une ligne.
         Un groupe sans choix est écarté : le serveur ouvrirait une feuille où
         il n'y a rien à répondre et rien à valider. */
      const lib = {}, onSale = new Set(allItems.filter((it) => it.avail !== false).map((it) => String(it.id)));
      (Array.isArray(d.opts) ? d.opts : []).forEach((g) => {
        if (!g || !g.id || !g.name || !Array.isArray(g.choices) || !g.choices.length) return;
        const choices = g.choices.filter(c => c && c.name && (!c.itemId || onSale.has(String(c.itemId))));   // un choix lié à un article épuisé n'est plus proposé
        if (!choices.length) return;
        lib[String(g.id)] = {
          name: String(g.name),
          kind: g.kind === 'many' ? 'multi' : 'radio',
          required: !!g.required, price: Math.max(0, +g.price || 0), max: g.kind === 'many' ? Math.max(0, +g.max || 0) : 0,
          pack: g.pack === true, steps: Array.isArray(g.steps) ? g.steps.map(String) : [], packOf: g.packOf && g.pack !== true ? String(g.packOf) : '',   // un pack et ses étapes (assets/serveur/packs.js)
          vals: choices.map(c => ({
            n: String(c.name), p: Math.max(0, +c.price || 0), emoji: String(c.emoji || ''),
          })),
        };
      });
      optionGroups = lib;
      const attach = {};
      items.forEach((m) => {
        const ids = m.packs.length ? svPackQuestions(m, lib, null) : (m.opts || []).filter(id => !!lib[id] && !lib[id].pack && !lib[id].packOf);   // puis ses packs prêts ; une étape n'est jamais posée seule
        if (ids.length) attach[m.id] = ids;
      });
      itemOptions = attach;
      catLabels = labels; catOrder = order; menuItems = items;
      try { svPromos = window.KiwiMenuPromos ? window.KiwiMenuPromos.sanitize(d.promos, d) : []; if (window.KiwiMenuPromos && window.KiwiMenuPromos.deals) window.KiwiMenuPromos.deals.use(d); } catch (_) { svPromos = []; }   /* offres et combos : caisse/deals.js */
      /* L'index libellé → traductions : KiwiMenuI18n.t() retrouve une catégorie,
         une sous-catégorie ou une option par son libellé canonique. */
      try { if (window.KiwiMenuI18n) window.KiwiMenuI18n.index({ cats, items: allItems, opts: Array.isArray(d.opts) ? d.opts : [] }); } catch (_) {}
      if (!catLabels[activeCat]) activeCat = 'all';
      svSheetsAfterCarte(sheetsBefore);   // une feuille dont le plat a changé se ferme, les autres restent
      svWhenIdle('carte', () => { try { renderCatPills(); renderMenu(); } catch (_) {} });   // jamais sous le doigt : le plat touché serait perdu
      return true;
    }

    function svRebuildCarte() {
      if (SV_DEMO) return false;
      const slug = svSlug();
      if (!slug) return false;
      let d = null;
      try { const raw = localStorage.getItem(SV_CARTE_MIRROR + slug); d = raw ? JSON.parse(raw) : null; } catch (_) {}
      return svApplyCarte(d);
    }

    /* Où part cette commande, dit avec les mots du patron.
     *
     * Avant : « cuisine » / « bar », déduits d'une catégorie nommée `boissons`.
     * C'est une catégorie de la DÉMO. Chez un vrai café, dont les rubriques
     * s'appellent cat_1 et cat_2, le test ne tombait jamais juste et le serveur
     * lisait « · cuisine » pour une tournée de thés. Un message qui se trompe
     * sur la destination vaut moins que pas de message du tout.
     *
     * Maintenant : les postes réellement concernés, dans l'ordre du patron. Sans
     * postes déclarés (ou en démo), on ne nomme rien plutôt que d'inventer. */
    function svStationNames(order) {
      if (SV_DEMO || !svStations.length) return '';
      const seen = [];
      (order || []).forEach((l) => {
        const m = ((typeof svFormulaItems !== 'undefined' && svFormulaItems.length) ? svFormulaItems : menuItems).find(mm => mm.id === l.id) || menuItems.find(mm => mm.id === l.id);
        const want = m && m.station;
        const also = ((m && m.also) || []).map(id => svStations.find(s => s.id === id));   // une section peut partir à plusieurs postes
        [svStations.find(s => s.id === want) || svStations[0], ...also].forEach((st) => { if (st && seen.indexOf(st.name) === -1) seen.push(st.name); });
      });
      // L'ordre du patron, pas celui de la saisie.
      seen.sort((a, b) => svStations.findIndex(s => s.name === a) - svStations.findIndex(s => s.name === b));
      return seen.join(' + ').toLowerCase();
    }

    /* ── Une seule lecture de la carte à la fois, et pas deux de suite ──────
     * La carte était demandée par le sondage du service (toutes les 6 s) ET
     * par l'intervalle de 15 s ci-dessous, sans qu'aucun ne voie l'autre :
     * deux téléchargements complets qui se chevauchaient. Une lecture en vol
     * est désormais partagée, et une carte lue il y a moins de
     * SV_CARTE_FRESH_MS n'est pas relue, sauf `force` (retour sur l'app,
     * appairage). La lecture a un délai réel, et elle dit ce que la carte EST
     * pour renderMenu : pas encore lue, lue et vide, ou injoignable. */
    function svFetchCarte() {
      if (SV_DEMO) return;
      const slug = svSlug();
      if (!slug) return;
      if (svCarteFlight && svCarteFlight.slug === slug) return svCarteFlight.promise;
      /* Écran éteint : personne ne lit la carte. Le retour à l'écran relit
         tout de suite (svFetchCarteNow), inutile de réveiller la radio avant. */
      if (svCarteAt && typeof document !== 'undefined' && document.hidden) return Promise.resolve(svCarteState === 'ok');
      if (svCarteSlug === slug && Date.now() - svCarteAt < SV_CARTE_FRESH_MS) {
        return Promise.resolve(svCarteState === 'ok');
      }
      if (svCarteSlug !== slug) svCarteState = 'loading';
      const ctl = (typeof AbortController === 'function' && typeof setTimeout === 'function') ? new AbortController() : null;
      const timer = ctl ? setTimeout(() => ctl.abort(), SV_CARTE_TIMEOUT_MS) : null;
      const promise = fetch('/api/menu?merchant=' + encodeURIComponent(slug), {
        credentials: 'omit', cache: 'no-store', signal: ctl ? ctl.signal : undefined,
      })
        .then(r => (r.ok ? r.json() : null))
        .then((j) => {
          if (!j) { svCarteState = 'error'; return false; }
          const m = j.menu;
          if (!m || !Array.isArray(m.items) || !m.items.length) {
            /* `unreachable` : le serveur répond mais n'a pas pu lire sa base.
               Ce n'est pas une carte vide. */
            svCarteState = j.unreachable ? 'error' : 'empty';
            return false;
          }
          const text = JSON.stringify(m); if (text === svCarteText && svCarteState === 'ok' && menuItems.length) return true;   // la même carte qu'au dernier tour : rien à refaire ni à repeindre
          try { localStorage.setItem(SV_CARTE_MIRROR + slug, text); } catch (_) {}
          /* Paint from the response itself. The mirror is a best-effort offline
             copy, never a prerequisite for showing today's catalogue. */
          const shown = svApplyCarte(m);
          svCarteState = shown ? 'ok' : 'empty'; svCarteText = shown ? text : '';
          return shown;
        })
        .catch(() => { svCarteState = 'error'; return false; })
        .then((shown) => {
          if (timer) clearTimeout(timer);
          svCarteAt = Date.now();
          svCarteSlug = slug;
          if (svCarteFlight && svCarteFlight.promise === promise) svCarteFlight = null;
          /* Rien à montrer : l'écran doit passer de « chargement » à l'état
             réel (vide ou injoignable), pas rester sur une promesse. */
          if (!shown && !menuItems.length) { try { renderMenu(); } catch (_) {} }
          return shown;
        });
      svCarteFlight = { slug, promise };
      return promise;
    }

    /* Retour à l'écran, appairage : on veut la carte du moment, pas celle
       d'il y a dix secondes. Une lecture déjà en vol est partagée. */
    function svFetchCarteNow() { svCarteAt = 0; return svFetchCarte(); }

