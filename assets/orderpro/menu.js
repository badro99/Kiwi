/* OrderPro menu. Exports: feedMedia, dishMedia, dishTag, renderMenu, renderMenuSubtabs, activeMenuFilter, choiceLabel, groupLabel, choiceEmoji, describeOptions, describeOptionChoices, describeOptionVisuals, standaloneMenuItem, handleAddClick, initialCustomizerSelections, unansweredRequiredOption, syncCustomizerGate, openCustomizer, closeCustomizer, selectCustomizerChoice, customizerUnitPrice, refreshCustomizerPrice, confirmCustomizer, availabilityOf, bootRestaurant.
 * Reads/writes only the declared live scope below; browser capabilities are checked by orderpro-boundary-test.
 * Classic lexical adapter intentionally preserves original function bodies, including assignments. */
KiwiOrderMenu.orderProParts.define('menu', ["$","$$","I18N","ICON_CLASS","MENU","MENU_ALL","MENU_I18N","MENU_SUBTABS","OPT","addLineToCart","availabilitySignature","cart","currentLang","customizerEditingKey","customizerEditingQty","customizerItem","customizerNote","customizerSelections","escapeHtml","itemI18n","itemOf","menuTr","money","showToast","t","toCents"], function (scope) {
  const draft = KiwiOrderMenu.orderProParts.extension('draft', 'create')(scope);
  with (scope) {
    const feedMedia = (() => {
      let io = null;
      const calm = () => {
        try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
        catch (_) { return false; }
      };

      function load(v) {
        if (!v.getAttribute('src') && v.dataset.src) v.setAttribute('src', v.dataset.src);
      }
      function play(v) {
        load(v);
        if (calm()) return;                       // affiche fixe, pas de boucle
        const p = v.play();
        if (p && p.catch) p.catch(() => {});      // refus d'autoplay → on n'insiste pas
      }

      function bind() {
        if (io) { io.disconnect(); io = null; }
        const list = $('#menu-list');
        if (!list) return;
        const vids = list.querySelectorAll('video[data-src]');
        if (!vids.length) return;

        if (!('IntersectionObserver' in window)) {
          // Vieux navigateur : on charge tout et on laisse le navigateur faire.
          vids.forEach(play);
          return;
        }
        io = new IntersectionObserver((entries) => {
          entries.forEach((e) => {
            const v = e.target;
            if (!e.isIntersecting) { try { v.pause(); } catch (_) {} return; }
            if (e.intersectionRatio >= 0.3) play(v);
            else load(v);                          // en approche : on précharge seulement
          });
        }, { root: list, rootMargin: '300px 0px', threshold: [0, 0.3] });
        vids.forEach(v => io.observe(v));
      }

      /* L'app passe d'un écran à l'autre : quand la carte n'est plus affichée,
         rien ne doit continuer à tourner derrière. Idem quand le téléphone se
         verrouille ou que le client change d'onglet. */
      function pauseAll() {
        const list = $('#menu-list');
        if (!list) return;
        list.querySelectorAll('video').forEach(v => { try { v.pause(); } catch (_) {} });
      }
      function resume() {
        const list = $('#menu-list');
        if (!list || !list.closest('.screen.is-active')) return;
        bind();
      }
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) pauseAll(); else resume();
      });

      return { bind, pauseAll, resume };
    })();

    function dishMedia(m) {
      if (m.video) {
        /* Une vidéo sans affiche est un rectangle VIDE tant qu'elle ne joue
           pas — et elle ne joue pas toujours : mode économie d'énergie, données
           réduites, « limiter les animations ». Le plat disparaissait alors du
           fil sans que rien ne le dise.
           Donc : avec une photo, elle sert d'affiche et on ne précharge rien ;
           sans photo, on demande les métadonnées, ce qui suffit au navigateur
           pour peindre la première image. Le coût réseau ne tombe que sur les
           plats que le patron n'a pas photographiés. */
        const poster = m.photo ? ` poster="${escapeHtml(m.photo)}"` : '';
        const pre = m.photo ? 'none' : 'metadata';
        return `<div class="dish-media">${dishTag(m)}` +
          `<video data-src="${escapeHtml(m.video)}"${poster} loop muted playsinline ` +
          `preload="${pre}" disablepictureinpicture aria-hidden="true"></video></div>`;
      }
      if (m.photo) {
        return `<div class="dish-media">${dishTag(m)}` +
          `<img src="${escapeHtml(m.photo)}" alt="" loading="lazy" decoding="async" /></div>`;
      }
      return `<div class="dish-media is-plain ${ICON_CLASS[m.icon] || 'coffee'}">${dishTag(m)}` +
        (window.KiwiIcon ? window.KiwiIcon.svg(window.KiwiIcon.resolve(m.icon || 'utensils')) : '') + '</div>';
    }

    function dishTag(m) {
      return m.tag === 'new' ? `<span class="dish-tag">${escapeHtml(t('tag_new'))}</span>` : '';
    }

    function renderMenu(filter = 'all') {
      const list = $('#menu-list');
      list.classList.add('is-feed');
      const bits = String(filter).split('::'), catFilter = bits[0], subFilter = bits[1] || '';
      const items = MENU.filter(m => catFilter === 'all' || (m.cat === catFilter && (!subFilter || m.subId === subFilter)))
        .filter(m => !globalThis.KiwiGuest || globalThis.KiwiGuest.dietAllows(m));
      list.innerHTML = items.map(m => {
        const i = itemI18n(m.id);
        const out = m.avail === false;
        return `
        <article class="dish-card${out ? ' is-out' : ''}"${out ? '' : ` data-card="${escapeHtml(m.id)}"`}>
          ${dishMedia(m)}${out ? `<div class="dish-out">${escapeHtml(t('dish_out'))}</div>` : ''}
          <div class="dish-meta">
            ${m.formula ? `<div class="dish-tag">${escapeHtml(t('tag_formula'))}</div>` : ''}
            <div class="dish-name">${escapeHtml(i.name)}</div>
            <div class="dish-foot">
              <span class="dish-price">${money(m.price)}</span>
              ${globalThis.KiwiOrderMenu ? KiwiOrderMenu.infoButton(m, i.name, t) : ''}
              ${out ? '' : `<button type="button" class="dish-add" data-add="${escapeHtml(m.id)}" aria-label="${escapeHtml(t('btn_add'))} ${escapeHtml(i.name)}">+</button>`}
            </div>
          </div>
        </article>
      `;}).join('');
      feedMedia.bind();
      if (globalThis.KiwiGuest) globalThis.KiwiGuest.afterMenu();
    }

    function renderMenuSubtabs(categoryId) {
      const row = $('.menu-subtabs');
      if (!row) return;
      const subtabs = MENU_SUBTABS.get(String(categoryId)) || [];
      row.innerHTML = subtabs.map(s => `<button class="menu-tab menu-subtab" role="tab" aria-selected="false" data-tab="${escapeHtml(String(categoryId) + '::' + String(s.id))}">${escapeHtml(String(s.name || ''))}</button>`).join('');
      row.classList.toggle('is-visible', subtabs.length > 0);
    }

    function activeMenuFilter() {
      return document.querySelector('.menu-subtab.is-active')?.dataset.tab
        || document.querySelector('.menu-tabs .menu-tab.is-active')?.dataset.tab
        || 'all';
    }

    function choiceLabel(optKey, choiceId, optChoice, optGroup) {
      const key = `opt_${optKey}_${choiceId}`;
      const staticVal = I18N[currentLang]?.[key] || I18N.fr?.[key];
      if (staticVal) return staticVal;

      const choiceStr = String(choiceId || '');
      const catalogItem = (typeof MENU_ALL !== 'undefined' && MENU_ALL ? MENU_ALL.get(choiceStr) : null)
        || (typeof allItems !== 'undefined' && Array.isArray(allItems) ? allItems.find(x => String(x.id) === choiceStr) : null);
      if (catalogItem) {
        const tr = (MENU_I18N[currentLang] && MENU_I18N[currentLang][choiceStr])
          || (typeof menuTr === 'function' ? menuTr(catalogItem, currentLang) : null);
        if (tr && tr.name) return String(tr.name);
        if (catalogItem.name) return String(catalogItem.name);
      }

      const opt = optGroup || OPT[optKey];
      let choice = optChoice || (opt && opt.choices ? opt.choices.find(c => String(c.id) === choiceStr) : null);
      if (!choice && optKey && String(optKey).startsWith('formula_')) {
        for (const [k, g] of Object.entries(OPT)) {
          if (k.startsWith('formula_') && Array.isArray(g?.choices)) {
            const found = g.choices.find(c => String(c.id) === choiceStr);
            if (found) { choice = found; break; }
          }
        }
      }

      if (choice) {
        if (choice.targetItem) {
          const tr = (MENU_I18N[currentLang] && MENU_I18N[currentLang][choiceStr])
            || (typeof menuTr === 'function' ? menuTr(choice.targetItem, currentLang) : null);
          if (tr && tr.name) return String(tr.name);
          if (choice.targetItem.name) return String(choice.targetItem.name);
        }
        if (choice._src && typeof menuTr === 'function') {
          const tr = menuTr(choice._src, currentLang);
          if (tr && tr.name) return String(tr.name);
        }
        if (choice.label) return String(choice.label);
      }

      if (/^(it|sl|opt)_[A-Za-z0-9_-]+$/i.test(choiceStr)) {
        return t('opt_unavailable');
      }

      return choiceStr;
    }

    function groupLabel(optKey) {
      const key = `opt_label_${optKey}`;
      if (I18N[currentLang]?.[key]) return I18N[currentLang][key];
      if (I18N.fr?.[key]) return I18N.fr[key];
      const opt = OPT[optKey];
      if (opt) {
        if (opt._src && typeof menuTr === 'function') {
          const tr = menuTr(opt._src, currentLang);
          if (tr && tr.name) return String(tr.name);
          if (tr && tr.label) return String(tr.label);
        }
        if (opt.label) return String(opt.label);
      }
      if (/^(it|sl|opt)_[A-Za-z0-9_-]+$/i.test(String(optKey || ''))) {
        return t('opt_unavailable');
      }
      return String(optKey || '');
    }

    function choiceEmoji(optKey, choiceId) {
      return OPT[optKey]?.choices.find(c => c.id === choiceId)?.emoji || '';
    }

    function describeOptions(line) {
      const item = itemOf(line.id);
      if (!item || !item.options) return '';
      const parts = [];
      for (const opt of item.options) {
        const sel = line.options?.[opt.key];
        if (sel == null) continue;
        if (opt.combo) { parts.push(...comboWords(opt, sel)); continue; }
        if (opt.type === 'single') {
          /* Tout choix fait est écrit, y compris celui que la carte appelait
             « par défaut » : une ligne « Espresso » qui cache « Sucré » laisse
             le client recevoir un sucre qu'il n'a jamais lu. Un groupe laissé
             vide n'est pas un choix : rien à écrire. */
          if (!sel) continue;
          /* Un pack écrit son nom seul (« Brunch it »), comme packLabel. */
          parts.push(opt.pack ? groupLabel(opt.key) : choiceLabel(opt.key, sel));
        } else if (opt.type === 'multi' && Array.isArray(sel) && sel.length) {
          const labels = sel.map(id => choiceLabel(opt.key, id)).filter(Boolean);
          if (labels.length) {
            const prefix = opt.key === 'retirer' ? t('opt_retirer_prefix') : '';
            parts.push(prefix + labels.join(', ').toLowerCase());
          }
        }
      }
      return parts.join(' · ');
    }

    /* Un combo en clair : « Prépare ton Plat (Penne, Arrabiata) · Coca · Tiramisù ». */
    function comboWords(opt, value) {
      const out = [];
      KiwiOrderMenu.combo.parts(opt, value).forEach(p => {
        if (!p.nested) { out.push([choiceLabel('combo', p.id), p.picks.map(o => choiceLabel(o.g, o.c))]); return; }
        out[out.length - 1][1].push(choiceLabel('combo', p.id));
      });
      return out.map(([dish, picks]) => dish + (picks.length ? ` (${picks.join(', ')})` : ''));
    }

    function describeOptionChoices(line) {
      const item = itemOf(line.id);
      if (!item || !item.options) return [];
      const out = [];
      for (const opt of item.options) {
        if (opt.formulaSlotId) continue;
        const sel = line.options?.[opt.key];
        const ids = opt.type === 'multi' ? (Array.isArray(sel) ? sel : []) : (!sel ? [] : [sel]);
        ids.forEach(id => {
          if (!id) return;
          const entry = { group: opt.key, choiceId: id, label: choiceLabel(opt.key, id) };
          /* Un pack se dit par son nom. « pack » non énumérable : le texte
             d'options le lit, le JSON envoyé ne le porte pas. */
          if (opt.pack) { entry.label = groupLabel(opt.key); Object.defineProperty(entry, 'pack', { value: true }); }
          out.push(entry);
        });
      }
      return out;
    }

    function describeOptionVisuals(line, regularOnly = false) {
      const item = itemOf(line.id);
      if (!item || !item.options) return [];
      const out = [];
      for (const opt of item.options) {
        if (regularOnly && opt.formulaSlotId) continue;
        const sel = line.options?.[opt.key];
        if (opt.combo) { comboWords(opt, sel).forEach(name => out.push({ emoji: '', name })); continue; }
        const ids = opt.type === 'multi' ? (Array.isArray(sel) ? sel : []) : (!sel ? [] : [sel]);
        ids.forEach(id => {
          if (!id) return;
          const emoji = choiceEmoji(opt.key, id);
          const name = opt.pack ? groupLabel(opt.key) : choiceLabel(opt.key, id);
          if (name) out.push({ emoji: emoji || '', name });
        });
      }
      return out;
    }

    function standaloneMenuItem(itemId) {
      const source = MENU_ALL.get(String(itemId));
      if (source && (source.archived || source.formulaOnly || source.avail === false)) { showToast(t('dish_out')); return null; }
      return itemOf(itemId);
    }

    function handleAddClick(itemId) {
      const item = standaloneMenuItem(itemId);
      if (!item) return;
      if (item.options && item.options.length > 0) {
        openCustomizer(item);
      } else {
        addLineToCart({
          id: itemId,
          options: {},
          note: '',
          unitPrice: item.price,
        });
      }
    }

    function initialCustomizerSelections(options) { return draft.initialCustomizerSelections(options); }

    function unansweredRequiredOption(item, selections) { return draft.unansweredRequiredOption(item, selections); }

    function syncCustomizerGate() {
      const btn = document.getElementById('custom-add-btn');
      if (!btn) return;
      const blocked = !!(customizerItem && unansweredRequiredOption(customizerItem, customizerSelections));
      /* Gris, mais il répond : un bouton « disabled » avalait l'appui, et le choix
         manquant plus haut dans la fiche n'était jamais montré. confirmCustomizer
         n'ajoute rien, mène au groupe vide et le nomme. */
      btn.setAttribute('aria-disabled', blocked ? 'true' : 'false');
    }

    function openCustomizer(item, qty, editingKey, kept) {
      customizerItem = item;
      customizerEditingKey = editingKey || null;
      customizerEditingQty = Math.max(1, Number(qty) || 1);
      customizerSelections = initialCustomizerSelections(item.options);
      customizerNote = '';

      // Populate header
      const i = itemI18n(item.id);
      $('#custom-name').textContent = i.name;
      $('#custom-desc').textContent = i.desc;
      $('#custom-base').textContent = `${t('custom_from')} ${money(item.price)}`;
      const nutritionEl = $('#custom-nutrition');
      const nutritionHtml = globalThis.KiwiOrderMenu ? KiwiOrderMenu.nutritionDetail(item, t) : '';
      nutritionEl.innerHTML = nutritionHtml;
      nutritionEl.hidden = !nutritionHtml;
      const imgEl = $('#custom-img');
      imgEl.className = 'custom-img ' + (ICON_CLASS[item.icon] || 'coffee');
      imgEl.innerHTML = window.KiwiIcon ? window.KiwiIcon.svg(window.KiwiIcon.resolve(item.icon || 'utensils')) : '';

      // Render option groups
      const opts = $('#custom-options');
      const manyWords = opt => t('opt_choose_many') + (!opt.formulaSlotId && opt.max ? ` · max. ${opt.max}` : '');
      opts.innerHTML = (item.options || []).map(opt => {
        if (opt.combo) return `<div data-combo>${comboHTML(opt)}</div>`;
        /* Le pack : une case à cocher, son nom et son prix. Ses étapes suivent,
           cachées tant qu'il n'est pas pris (syncPackSteps). */
        if (opt.pack) {
          const take = opt.choices[0];
          return `
        <div class="option-group is-pack" data-opt="${escapeHtml(opt.key)}">
          <button class="option-chip pack-toggle" type="button" role="switch" aria-checked="false"
                  data-opt="${escapeHtml(opt.key)}" data-choice="${escapeHtml(take.id)}" data-type="single">
            <span class="pack-copy"><span class="pack-kicker">${escapeHtml(t('pack_kicker'))}</span>
              <span class="pack-name">${escapeHtml(groupLabel(opt.key))}</span></span>
            ${opt.price ? `<span class="delta">+${money(opt.price)}</span>` : ''}
            <span class="pack-switch" aria-hidden="true"></span>
          </button>
        </div>`;
        }
        const showChoiceImages = !!opt.formulaSlotId && opt.choices.some(choice => choice.photo);
        return `
        <div class="option-group${showChoiceImages ? ' has-choice-images' : ''}${opt.packOf ? ' is-pack-step' : ''}" data-opt="${escapeHtml(opt.key)}"${opt.packOf ? ` data-pack-of="${escapeHtml(opt.packOf)}" hidden` : ''} role="group" aria-label="${escapeHtml(groupLabel(opt.key))}" tabindex="-1">
          <div class="option-group-label">
            <span>${escapeHtml(groupLabel(opt.key))}${opt.price ? ` <span class="delta">+${money(opt.price)}</span>` : ''}</span>
            <span class="opt-type">${(opt.required || (opt.formulaSlotId && Math.max(0, Number(opt.min) || 0) > 0))
              ? `${t('opt_required')} · ${opt.type === 'multi' ? manyWords(opt) : t('opt_choose_one')}`
              : (opt.type === 'multi' ? manyWords(opt) : t('opt_choose_one'))}</span>
          </div>
          <div class="option-chips">
            ${opt.choices.map(c => `
              <button class="option-chip" type="button" aria-pressed="false"
                      data-opt="${escapeHtml(opt.key)}" data-choice="${escapeHtml(c.id)}" data-type="${escapeHtml(opt.type)}">
                ${showChoiceImages ? `<span class="option-choice-media">${c.photo
                  ? `<img src="${escapeHtml(c.photo)}" alt="" loading="lazy" decoding="async" />`
                  : `<span class="option-choice-fallback" aria-hidden="true">${escapeHtml(choiceLabel(opt.key, c.id, c, opt).slice(0, 1).toUpperCase())}</span>`}</span>` : ''}
                <span class="${showChoiceImages ? 'option-choice-copy' : ''}"><span class="${showChoiceImages ? 'option-choice-name' : ''}">${c.emoji ? `${escapeHtml(c.emoji)} ` : ''}${escapeHtml(choiceLabel(opt.key, c.id, c, opt))}</span>
                ${c.delta ? `<span class="delta">+${money(c.delta)}</span>` : ''}</span>
                ${showChoiceImages ? '<span class="option-choice-check" aria-hidden="true">' + (window.KiwiIcon ? window.KiwiIcon.svg('check') : '') + '</span>' : ''}
              </button>
            `).join('')}
          </div>
        </div>
      `; }).join('');

      // Mark defaults as active
      $$('.option-chip', opts).forEach(chip => {
        const k = chip.dataset.opt, c = chip.dataset.choice, t = chip.dataset.type;
        if (t === 'single' && customizerSelections[k] === c) markChip(chip, true);
      });
      syncPackSteps();

      /* Une ligne du panier qu'on rouvre, ou la fiche relue pendant qu'on la lit, garde ce qui
         était choisi, moins ce que la carte ne propose plus. Sinon tout part vide. */
      const from = kept || (editingKey ? cart.get(editingKey) : null);
      if (from) (item.options || []).forEach(opt => [].concat(from.options?.[opt.key] || []).forEach(id => {
        if (opt.combo) { customizerSelections.combo = KiwiOrderMenu.combo.keep(opt, id); paintCombo(opt); return; }
        if (opt.choices.some(c => c.id === id)) selectCustomizerChoice(opt.key, id, opt.type);
      }));
      $('#custom-note-input').value = from?.note || '';

      refreshCustomizerPrice();
      syncCustomizerGate();
      const customScroll = $('.custom-scroll', $('#custom-sheet'));
      if (customScroll) customScroll.scrollTop = 0;
      $('#custom-sheet').classList.add('is-open');
      $('#custom-sheet').setAttribute('aria-hidden', 'false');
    }

    function closeCustomizer() {
      $('#custom-sheet').classList.remove('is-open');
      $('#custom-sheet').setAttribute('aria-hidden', 'true');
      customizerItem = null;
      customizerEditingKey = null;
      customizerEditingQty = 1;
    }

    /* Le choix pris se voit (is-active) et s'entend (aria-pressed). */
    function markChip(chip, on) { chip.classList.toggle('is-active', on); chip.setAttribute('aria-pressed', on ? 'true' : 'false'); }

    function selectCustomizerChoice(optKey, choiceId, type) {
      draft.selectChoice(optKey, choiceId, type);
      const combo = optKey === 'combo' && (customizerItem.options || []).find(opt => opt.combo);
      if (combo) { paintCombo(combo, choiceId); refreshCustomizerPrice(); syncCustomizerGate(); return; }
      // Update chip visuals
      const group = document.querySelector(`.option-group[data-opt="${CSS.escape(String(optKey))}"]`);
      if (!group) return;
      group.classList.remove('is-invalid');
      group.removeAttribute('aria-invalid');
      if (type === 'single') {
        $$('.option-chip', group).forEach(c => {
          markChip(c, customizerSelections[optKey] === c.dataset.choice);
        });
      } else {
        $$('.option-chip', group).forEach(c => {
          markChip(c, customizerSelections[optKey].includes(c.dataset.choice));
        });
      }
      syncPackSteps();
      refreshCustomizerPrice();
      syncCustomizerGate();
    }

    /* Un combo se redessine en entier : un plat pris amène ses questions. */
    function comboHTML(opt) {
      return KiwiOrderMenu.combo.html(opt, customizerSelections.combo, {
        t, esc: escapeHtml, money, group: groupLabel, icon: name => (window.KiwiIcon ? window.KiwiIcon.svg(name) : ''),
        choice: (id, name, group) => choiceLabel(group || 'combo', id) || name,
      });
    }

    function paintCombo(opt, tapped) {
      const box = document.querySelector('#custom-options [data-combo]');
      if (!box) return;
      box.innerHTML = comboHTML(opt);
      const chip = tapped && Array.from(box.querySelectorAll('.option-chip')).find(c => c.dataset.choice === tapped);
      if (chip) chip.focus({ preventScroll: true });
    }

    /* Un pack coché montre ses étapes ; décoché, il les cache, et leurs choix
       sont déjà effacés (draft.selectChoice). */
    function syncPackSteps() {
      const sheet = $('#custom-options');
      if (!sheet || !customizerItem) return;
      (customizerItem.options || []).forEach(opt => {
        if (!opt.pack && !opt.packOf) return;
        const el = Array.from(sheet.querySelectorAll('.option-group')).find(g => g.dataset.opt === opt.key);
        if (!el) return;
        const on = !!customizerSelections[opt.pack ? opt.key : opt.packOf];
        if (opt.pack) {
          el.classList.toggle('is-on', on);
          const toggle = el.querySelector('.pack-toggle');
          if (toggle) toggle.setAttribute('aria-checked', on ? 'true' : 'false');
          return;
        }
        el.hidden = !on;
        if (!on) { el.classList.remove('is-invalid'); el.removeAttribute('aria-invalid'); }
        $$('.option-chip', el).forEach(c => markChip(c, customizerSelections[opt.key] === c.dataset.choice));
      });
    }

    function customizerUnitPrice() { return draft.customizerUnitPrice(); }

    function refreshCustomizerPrice() {
      $('#custom-price-value').textContent = `${money(customizerUnitPrice())}`;
    }

    function confirmCustomizer() {
      if (!customizerItem) return;
      const invalidRequiredOption = (customizerItem.options || []).find((opt) => {
        if (opt.packOf && !customizerSelections[opt.packOf]) return false;
        if (opt.combo) return KiwiOrderMenu.combo.missing(opt, customizerSelections.combo).length > 0;
        const selected = customizerSelections[opt.key];
        const count = Array.isArray(selected) ? selected.length : (selected ? 1 : 0);
        const minimum = opt.formulaSlotId ? Math.max(0, Number(opt.min) || 0) : (opt.required ? 1 : 0);
        const maximum = opt.formulaSlotId ? Math.max(1, Number(opt.max) || 1) : Infinity;
        return count < minimum || count > maximum;
      });
      if (invalidRequiredOption) {
        const short = invalidRequiredOption.combo ? KiwiOrderMenu.combo.missing(invalidRequiredOption, customizerSelections.combo)[0] : null;
        const group = Array.from(document.querySelectorAll('.option-group'))
          .find(el => el.dataset.opt === (short ? 'combo:' + short.key : invalidRequiredOption.key));
        if (group) {
          group.classList.add('is-invalid');
          group.setAttribute('aria-invalid', 'true');
          group.scrollIntoView({ behavior: 'smooth', block: 'center' });
          /* Le groupe, pas son premier choix : l'anneau du focus le faisait passer pour déjà pris. */
          window.setTimeout(() => group.focus({ preventScroll: true }), 260);
        }
        const optGroupName = short ? short.label : (groupLabel(invalidRequiredOption.key) || '');
        showToast(t('opt_required_missing').replace('{name}', optGroupName));
        return;
      }
      if (customizerEditingKey && cart.has(customizerEditingKey)) {
        cart.delete(customizerEditingKey);
      }
      const restoreQty = customizerEditingQty || 1;
      customizerEditingKey = null;
      customizerEditingQty = 1;
      customizerNote = $('#custom-note-input').value.trim();
      addLineToCart({
        id: customizerItem.id,
        options: { ...customizerSelections },
        note: customizerNote,
        unitPrice: customizerUnitPrice(),
        qty: restoreQty,
      });
      closeCustomizer();
    }

    /* L'empreinte de ce que le client voit : plats, prix, options, offres, horaires. */
    function availabilityOf(data) {
      return JSON.stringify(data || null);
    }

    function bootRestaurant(data) {
      const cats = Array.isArray(data.cats) ? data.cats : [];
      const allItems = (Array.isArray(data.items) ? data.items : []).concat(Array.isArray(data.formulaItems) ? data.formulaItems : []);
      availabilitySignature = availabilityOf(data);
      const items = allItems.filter(i => i && i.avail !== false && !i.formulaOnly && !i.archived);
      MENU_ALL.clear();
      MENU.length = 0;
      if (!items.length) return false;
      allItems.forEach((it) => { if (it && it.id) MENU_ALL.set(String(it.id), it); });

      const groups = new Map(), onSale = new Set(allItems.filter(i => i && i.avail !== false && !i.archived).map(i => String(i.id)));
      (Array.isArray(data.opts) ? data.opts : []).forEach(g => {
        if (!g || !g.id || !Array.isArray(g.choices) || !g.choices.length) return;
        const key = String(g.id);
        const mapped = {
          key,
          label: String(g.name || ''),
          type: g.kind === 'many' ? 'multi' : 'single',
          default: '',
          /* Un pack (_rules-packs.js) : une case facultative ; ses étapes, un choix obligatoire. */
          pack: g.pack === true,
          packOf: g.pack !== true && g.packOf ? String(g.packOf) : '',
          required: g.pack === true ? false : (!!g.required || !!g.packOf),
          price: Math.max(0, Number(g.price) || 0),
          max: g.kind === 'many' ? Math.max(0, Number(g.max) || 0) : 0,
          _src: g,
          choices: g.choices.filter(c => c && c.id && c.name && (!c.itemId || onSale.has(String(c.itemId)))).map(c => ({
            id: String(c.id), label: String(c.name), emoji: String(c.emoji || ''), delta: Math.max(0, Number(c.price) || 0),
            _src: c,
          })),
        };
        if (!mapped.choices.length) return;
        OPT[key] = mapped;
        groups.set(key, mapped);
      });

      /* Every language this store publishes, not only the three. */
      const langs = globalThis.KiwiOrderMenu ? KiwiOrderMenu.langs() : ['fr', 'en', 'ar'];
      const names = {}, byLang = {};
      langs.forEach(l => { byLang[l] = {}; });
      const allToTranslate = (Array.isArray(allItems) && allItems.length) ? allItems : items;
      for (const it of allToTranslate) {
        if (!it || !it.id) continue;
        names[String(it.id)] = { name: String(it.name || ''), desc: String(it.desc || '') };
        langs.forEach((l) => {
          const x = menuTr(it, l);
          /* Le nom d'un plat est un nom propre (« Le healthy » ne devient pas « Le santé » sur un téléphone en français) : seule une traduction écrite à la main par le patron le remplace ; la description, elle, se traduit. */
          if (x) byLang[l][String(it.id)] = { name: (it.i18n && it.i18n[l] && it.i18n[l].m) ? String(x.name) : String(it.name || ''), desc: x.desc != null ? String(x.desc) : String(it.desc || '') };
        });
      }

      /* Les questions d'un plat, dans l'ordre de _rules-packs.js › dishGroups :
         ses options, ses packs prêts, chacun suivi de ses étapes (cachées tant
         que le pack n'est pas coché). Un choix lié à un article épuisé n'est
         pas proposé (même filtre que les groupes ci-dessus) ; une étape sans
         choix retire son pack. */
      const offered = c => !!(c && c.id && c.name && (!c.itemId || onSale.has(String(c.itemId))));
      const packRule = globalThis.KiwiOrderMenu && KiwiOrderMenu.packs;
      const dishOptions = (it) => {
        const isFormula = !!(it.formula && Array.isArray(it.formula.slots));
        const ids = packRule
          ? packRule.dishGroups(isFormula ? { opts: it.opts } : it, data.opts, () => true, offered).map(g => String(g.id))
          : (Array.isArray(it.opts) ? it.opts : []).map(String);
        const asked = ids.map(id => groups.get(id)).filter(g => g && (packRule || (!g.pack && !g.packOf)));
        return asked.filter(g => !g.packOf || asked.some(p => p.pack && p.key === g.packOf));
      };
      for (const it of items) {
        const combo = globalThis.KiwiOrderMenu && KiwiOrderMenu.combo ? KiwiOrderMenu.combo.option(it, allItems, data.opts) : null;
        if (combo === false) continue;   // une étape sans plat à servir : le combo ne se vend pas
        const formulaOptions = combo ? [combo] : it.formula && Array.isArray(it.formula.slots) ? it.formula.slots.map(s => {
          const g = { key: 'formula_' + String(it.id) + '_' + String(s.id), formulaSlotId: String(s.id), label: String(s.label || ''), type: (+s.max || 1) > 1 ? 'multi' : 'single', default: '', required: (+s.min || 0) > 0, min: Math.max(0, +s.min || 0), max: Math.max(1, +s.max || 1), _src: s,
            choices: (Array.isArray(s.choices) ? s.choices : []).map(c => { const target=allItems.find(x=>String(x.id)===String(c.itemId) && !x.archived && x.avail !== false); return target ? {id:String(c.itemId),label:String(target.name),emoji:'',delta:Math.max(0,Number(c.extra)||0),photo:target.showPhotoInFormulas === true ? String(target.photo || '') : '', targetItem: target, _src: target} : null; }).filter(Boolean) };
          OPT[g.key] = g;
          if (!OPT['formula_' + String(s.id)]) OPT['formula_' + String(s.id)] = g;
          return g;
        }).filter(g=>g.choices.length) : [];
        const formulaBroken = !combo && it.formula && Array.isArray(it.formula.slots)
          && it.formula.slots.some((slot) => {
            const mapped = formulaOptions.find((opt) => opt.formulaSlotId === String(slot.id));
            return !mapped || mapped.choices.length < Math.max(0, Number(slot.min) || 0);
          });
        if (formulaBroken) continue;
        MENU.push({
          id: String(it.id),
          cat: String(it.catId || ''),
          subId: String(it.subId || ''),
          name: String(it.name || ''),
          desc: String(it.desc || ''),
          price: Math.max(0, toCents(it.price) / 100),
          icon: it.icon || 'utensils',
          photo: it.photo || '',
          video: it.video || '',
          tag: it.tag || '',
          avail: it.avail !== false,
          /* Publiés seulement quand la fiche est complète (functions/api/menu.js) :
             null = « on ne sait pas », jamais « sans allergène ». */
          allergens: Array.isArray(it.allergens) ? it.allergens.slice() : null,
          options: (combo ? KiwiOrderMenu.combo.own(combo, dishOptions(it)) : dishOptions(it)).concat(formulaOptions),
          formula: formulaOptions.length > 0,
          nutrition: it.nutritionComplete === true && it.nutrition ? { ...it.nutrition } : null,
          allergens: it.nutritionComplete === true && Array.isArray(it.allergens) ? it.allergens.slice() : [],
        });
      }
      /* L'ordre du tableau de bord (Réordonner) : sections dans l'ordre de
         cats, puis dans chaque section ses sous-sections dans l'ordre de
         c.sub, les plats sans sous-section après, comme la carte du tableau
         de bord ; à égalité, l'ordre des plats publié. Sans ce tri le fil
         « Tout » suivait l'ordre de création et ignorait la section placée
         en tête. */
      const catRank = new Map(), subRank = new Map();
      cats.forEach((c, ci) => {
        if (!c) return;
        catRank.set(String(c.id), ci);
        (Array.isArray(c.sub) ? c.sub : []).forEach((s, si) => { if (s) subRank.set(String(c.id) + '::' + String(s.id), si); });
      });
      const rankOf = (m, i) => [
        catRank.has(m.cat) ? catRank.get(m.cat) : 1e6,
        subRank.has(m.cat + '::' + m.subId) ? subRank.get(m.cat + '::' + m.subId) : 1e6,
        i];
      const ranked = MENU.map((m, i) => ({ m, k: rankOf(m, i) }))
        .sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.k[2] - b.k[2]);
      MENU.length = 0;
      ranked.forEach(r => MENU.push(r.m));

      // Le patron écrit sa carte une fois ; ses traductions (tableau de bord →
      // Traductions) voyagent avec elle. Une langue non traduite retombe sur
      // son texte (itemI18n → MENU_I18N.fr).
      Object.keys(MENU_I18N).forEach(l => { delete MENU_I18N[l]; });
      langs.forEach(l => { MENU_I18N[l] = byLang[l]; });
      MENU_I18N.fr = Object.assign({}, names, byLang.fr || {});

      /* Les onglets sont ceux du patron, et rien d'autre. L'onglet « Top »
         a été retiré : il ne montrait que les plats filmés, ce qui coupait la
         carte en deux et laissait croire que le reste n'était pas commandable.
         Depuis que chaque plat occupe la même tuile, tout le fil EST le fil
         vidéo — un onglet pour le redire n'aurait plus rien à filtrer. */
      const used = new Set(MENU.map(m => m.cat));
      const tabs = $('.menu-tabs');
      const parts = [];
      MENU_SUBTABS.clear();
      parts.push(`<button class="menu-tab is-active" role="tab" aria-selected="true" data-tab="all" data-i18n="tab_all">${escapeHtml(t('tab_all'))}</button>`);
      for (const c of cats) {
        if (!used.has(String(c.id))) continue;        // empty category → no tab
        parts.push(`<button class="menu-tab" role="tab" aria-selected="false" data-tab="${escapeHtml(String(c.id))}">${escapeHtml(String((menuTr(c, currentLang) || c).name || ''))}</button>`);
        const subtabs = (Array.isArray(c.sub) ? c.sub : []).filter(s =>
          MENU.some(m => m.cat === String(c.id) && m.subId === String(s.id)));
        if (subtabs.length) MENU_SUBTABS.set(String(c.id), subtabs);
      }
      tabs.innerHTML = parts.join('');
      renderMenuSubtabs('all');
      renderMenu('all');
      return true;
    }


    return Object.freeze({ feedMedia, dishMedia, dishTag, renderMenu, renderMenuSubtabs, activeMenuFilter, choiceLabel, groupLabel, choiceEmoji, describeOptions, describeOptionChoices, describeOptionVisuals, standaloneMenuItem, handleAddClick, initialCustomizerSelections, unansweredRequiredOption, syncCustomizerGate, openCustomizer, closeCustomizer, selectCustomizerChoice, customizerUnitPrice, refreshCustomizerPrice, confirmCustomizer, availabilityOf, bootRestaurant });
  }
});
