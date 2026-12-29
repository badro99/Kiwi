function renderMenuContext() {
      const block = $('#menu-context-block');
      if (menuContextId) {
        const t = tables[menuContextId];
        block.innerHTML = `
          <div class="menu-context">
            <div class="menu-context-icon">${menuContextId}</div>
            <div class="menu-context-text">
              <div class="menu-context-line1">Commande pour ${menuContextId}</div>
              <div class="menu-context-line2">${t.covers} couvert${t.covers > 1 ? 's' : ''} · ajoutez des articles ci-dessous</div>
            </div>
            <button class="menu-context-close" id="menu-context-close" aria-label="Fermer">
              <i data-lucide="x"></i>
            </button>
          </div>
        `;
      } else {
        block.innerHTML = `
          <div class="menu-banner">
            <i data-lucide="info"></i>
            <div class="menu-banner-text">Sélectionnez une table d'abord pour ajouter des articles. Vous pouvez parcourir le menu pour information.</div>
          </div>
        `;
      }
      lucide.createIcons();
    }

function svMenuEmptyHTML() {
      const state = SV_DEMO ? 'empty' : svCarteState;
      if (state === 'empty' || state === 'ok') {
        return '<div class="menu-banner"><div class="menu-banner-text">Carte pas encore composée. ' +
          'Ajoutez vos catégories et vos plats depuis le tableau de bord · <b>Menu</b>.</div></div>';
      }
      if (state === 'error' || svKnownOffline()) {
        return '<div class="menu-banner is-down" role="status">' + SV_ICON_OFFLINE
          + '<div class="menu-banner-text">' + esc(employeeTranslation("Impossible de charger la carte. Elle s'affichera au retour du réseau.")) + '</div></div>';
      }
      return '<div class="menu-banner" role="status">' + SV_ICON_SYNC
        + '<div class="menu-banner-text">' + esc(employeeTranslation('Chargement de la carte…')) + '</div></div>';
    }

function renderCatPills() {
      const counts = { all: menuItems.length };
      menuItems.forEach(m => { counts[m.cat] = (counts[m.cat] || 0) + 1; });
      const cats = catOrder;
      $('#cat-pills').innerHTML = cats.map(c => `
        <button class="cat-pill ${c === activeCat ? 'is-active' : ''}" data-cat="${esc(c)}">
          ${esc(window.KiwiMenuI18n ? window.KiwiMenuI18n.t(catLabels[c] || c, employeeLanguage) : (catLabels[c] || c))}<span class="count">${counts[c] || 0}</span>
        </button>
      `).join('');
      let row=$('#subcat-pills');
      if(!row){row=document.createElement('div');row.id='subcat-pills';row.className='cat-pills';row.addEventListener('click',e=>{const b=e.target.closest('[data-subcat]');if(!b)return;activeSub=b.dataset.subcat||null;renderCatPills();renderMenu();});$('#cat-pills').insertAdjacentElement('afterend',row);}
      const parent=svCats.find(c=>c.id===activeCat), subs=parent?(parent.sub||[]):[];
      row.hidden=activeCat==='all'||!subs.length;
      row.innerHTML=row.hidden?'':`<button class="cat-pill ${!activeSub?'is-active':''}" data-subcat="">Tout</button>`+subs.map(s=>`<button class="cat-pill ${activeSub===s.id?'is-active':''}" data-subcat="${esc(s.id)}">${esc(window.KiwiMenuI18n ? window.KiwiMenuI18n.t(s.name, employeeLanguage) : s.name)}<span class="count">${menuItems.filter(m=>m.cat===activeCat&&m.subId===s.id).length}</span></button>`).join('');
    }

function renderMenu() {
      if (!menuItems.length) {
        $('#menu-grid').innerHTML = svMenuEmptyHTML();
        return;
      }
      const rawItems = activeCat === 'all' ? menuItems : menuItems.filter(m => m.cat === activeCat && (!activeSub || m.subId === activeSub));
      const items = rawItems.map(it => Object.assign({}, it, {
        name: window.KiwiMenuI18n && window.KiwiMenuI18n.dish ? window.KiwiMenuI18n.dish(it, employeeLanguage) : it.name,
        subLabel: it.subLabel && window.KiwiMenuI18n ? window.KiwiMenuI18n.t(it.subLabel, employeeLanguage) : it.subLabel,
      }));
      const localizedCats = {};
      Object.keys(catLabels).forEach(k => {
        localizedCats[k] = window.KiwiMenuI18n ? window.KiwiMenuI18n.t(catLabels[k], employeeLanguage) : catLabels[k];
      });
      const activeOrder = menuContextId ? (tableOrders[menuContextId] || []) : [];
      $('#menu-grid').innerHTML = items.map(m => {
        const catLabels = localizedCats;
        // qty badge = total across every line of this dish (noted + plain)
        const qty = activeOrder.filter(c => c.id === m.id).reduce((s, c) => s + c.qty, 0);
        const control = qty > 0
          ? `<span class="menu-item-stepper">
               <button class="step-btn step-minus" type="button" data-step="dec" aria-label="${esc(m.name)} −1">−</button>
               <span class="step-num">${qty}</span>
               <button class="step-btn step-plus" type="button" data-step="inc" aria-label="${esc(m.name)} +1">+</button>
             </span>`
          : `<span class="menu-item-add">+</span>`;
        const tag = itemHasFormula(m.id)
          ? `<span class="menu-item-optflag">Formule</span>`
          : (itemHasOptions(m.id) ? `<span class="menu-item-optflag">${SLIDERS_SVG}Options</span>` : '');
        return `
          <div class="menu-item ${qty > 0 ? 'is-in-cart' : ''}" data-menu-id="${esc(m.id)}" role="button" tabindex="0">
            ${tag}
            <span class="menu-item-cat">${esc(catLabels[m.cat] || '')}</span>
            ${m.subLabel ? `<span class="menu-item-cat">${esc(m.subLabel)}</span>` : ''}
            <span class="menu-item-name">${esc(m.name)}</span>
            <span class="menu-item-foot">
              <span class="menu-item-price">${(window.KiwiMenuPromos && window.KiwiMenuPromos.deals && window.KiwiMenuPromos.deals.tileHTML(m.id)) || fmtMAD(m.price)}</span>
              ${control}
            </span>
          </div>
        `;
      }).join('');
    }

function renderCartBar() {
      svTouchDrafts();
      const bar = $('#menu-cart-bar');
      if (!menuContextId || currentTab !== 'menu') {
        bar.classList.remove('is-visible');
        svRenderPair(null);
        return;
      }
      const order = tableOrders[menuContextId] || [];
      const count = order.reduce((s, l) => s + l.qty, 0);
      const total = order.reduce((s, l) => s + l.price * l.qty, 0);
      if (count === 0) {
        bar.classList.remove('is-visible');
        try { window.KiwiPairs && KiwiPairs.reset('table:' + menuContextId); } catch (_) {}
        svRenderPair(null);
        return;
      }
      $('#mcb-count').textContent = count;
      $('#mcb-total').textContent = fmtMAD(total);
      bar.classList.add('is-visible');
      svRenderPair(order);
    }

function svPairSellable(id) {
      const src = svFormulaItems.find(m => String(m.id) === String(id)) || menuItems.find(m => String(m.id) === String(id));
      if (!src || src.archived || src.formulaOnly || src.avail === false) return false;
      return !!menuItems.find(m => String(m.id) === String(id));
    }

function svRenderPair(order) {
      const chip = $('#menu-pair-chip');
      if (!chip) return;
      let s = null;
      if (order && order.length && !SV_DEMO && window.KiwiPairs && KiwiPairs.suggest) {
        const ids = order.filter(l => l && l.kind !== 'formula-part' && l.id != null).map(l => String(l.id));
        try { s = KiwiPairs.suggest(ids, svPairSellable, 'table:' + menuContextId); } catch (_) { s = null; }
      }
      const m = s && menuItems.find(x => String(x.id) === s.id);
      const lead = s && menuItems.find(x => String(x.id) === s.lead);
      if (!m || !lead) { chip.hidden = true; chip.innerHTML = ''; return; }
      const pct = Math.round((Number(s.share) || 0) * 100);
      const name = (x) => esc(svLineName(x));
      /* Dans la langue de l'employé ; les noms de plats passent par
         KiwiMenuI18n comme les lignes de la commande (svLineName). */
      const t = KiwiPairs.say ? KiwiPairs.say(employeeLanguage) : null;
      if (!t) { chip.hidden = true; chip.innerHTML = ''; return; }
      chip.innerHTML = `
        <span class="menu-pair-txt">${t.lead(name(lead), name(m))}</span>
        <span class="menu-pair-why">${t.why(pct, name(lead))}</span>
        <button type="button" class="menu-pair-add" data-pair-add="${esc(m.id)}" aria-label="${t.add(name(m))}">+ ${fmtMAD(m.price)}</button>
        <button type="button" class="menu-pair-x" data-pair-dismiss="${esc(m.id)}" aria-label="${t.dismiss(name(m), 'table')}">×</button>`;
      chip.hidden = false;
    }

function addToTableOrder(tableId, itemId) {
      const source = svFormulaItems.find(m => String(m.id) === String(itemId)) || menuItems.find(m => String(m.id) === String(itemId));
      if (source && (source.archived || source.formulaOnly || source.avail === false)) { toast('Article non vendable individuellement'); return; }
      const item = menuItems.find(m => m.id === itemId);
      if (!item) return;
      // Stack onto the un-noted line; a noted line splits off so it keeps its note.
      /* Never increase a line hydrated from caisse/the order ledger. A later
         queue reconciliation replaces those rows, so the added quantity would
         disappear or be re-counted. New taps live in an explicit local draft
         until their own canonical ticket returns from /api/order/queue. */
      const priced = svPromoPrice(item, item.price);
      const line = (tableOrders[tableId] || []).find(l => l.sourceLocal === true && l.id === itemId && !(l.note || '').trim() && !l.kind
        && svPromoKey(l.promo) === svPromoKey(priced.promo) && !(+l.sentQty > 0 && window.KiwiMenuPromos && window.KiwiMenuPromos.deals && window.KiwiMenuPromos.deals.covers(itemId)));
      if (line) line.qty++;
      else svAddLine(tableId, Object.assign({ uid: newLineUid(), id: itemId, name: item.name, price: priced.price, basePrice: item.price, qty: 1, sentQty: 0, note: '', sourceLocal: true },
        priced.promo ? { promo: priced.promo } : null));
      markDirty(tableId);
      const card = document.querySelector(`.menu-item[data-menu-id="${itemId}"]`);
      if (card) { card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop'); }
      renderMenu();
      renderCartBar();
    }

function openOptionsSheet(itemId) {
      const item = menuItems.find(m => m.id === itemId);
      if (!item || !itemHasOptions(itemId)) return;
      optDraft = { itemId, sel: {} };
      svDishGroups(itemId, null, true).forEach(g => {   // étapes des packs comprises, vides tant que la case n'est pas cochée
        const kind = optionGroups[g].kind;
        optDraft.sel[g] = kind === 'multi' ? new Set() : (kind === 'toggle' ? false : null);
      });
      $('#opt-modal').classList.add('is-open');   // ouverte d'abord : le sous-titre se mesure à l'écran (svOptReserve)
      renderOptionsSheet(false);
    }

function closeOptionsSheet() {
      $('#opt-modal').classList.remove('is-open');
      optDraft = null;
    }

function renderOptionsSheet(showMissing) {
      if (!optDraft) return;
      const item = menuItems.find(m => m.id === optDraft.itemId);
      const groupsHTML = svDishGroups(optDraft.itemId, optDraft.sel, true).map(g => {   // étapes des packs comprises, cachées tant que la case n'est pas cochée (assets/serveur/packs.js)
        const def = optionGroups[g], sel = optDraft.sel[g], required = isReq(def); if (def.pack) return svPackCardHTML(g, def, sel);
        const stepHidden = !!def.packOf && !svPackTaken(def.packOf, optDraft.sel), unmet = showMissing && required && sel == null && !stepHidden;
        const pills = def.vals.map(v => {
          const on = def.kind === 'multi' ? sel.has(v.n)
                   : def.kind === 'toggle' ? sel === true
                   : sel === v.n;
          const valLabel = window.KiwiMenuI18n ? window.KiwiMenuI18n.t(v.n, employeeLanguage) : v.n;
          return `<button class="opt-pill ${on ? 'on' : ''}" data-opt-group="${esc(g)}" data-opt-val="${esc(v.n)}">${v.emoji ? `${esc(v.emoji)} ` : ''}${esc(valLabel)}${v.p ? `<span class="opt-pr">+${v.p}</span>` : ''}</button>`;
        }).join('');
        const grpLabel = window.KiwiMenuI18n ? window.KiwiMenuI18n.t(def.name, employeeLanguage) : def.name;
        return `
          <div class="opt-group ${def.packOf ? 'opt-pack-step' : ''} ${unmet ? 'missing' : ''}"${def.packOf ? ` data-pack-step-of="${esc(def.packOf)}"${stepHidden ? ' hidden' : ''}` : ''}>
            <div class="opt-group-head">
              <span class="opt-group-name">${esc(grpLabel)}${def.price ? ` · <span class="opt-pr">+${fmtMAD(def.price)}</span>` : ''}${def.max ? ` · max. ${def.max}` : ''}</span>
              <span class="opt-group-tag ${required ? 'req' : 'opt'}">${EMPLOYEE_TRANSLATIONS.word(employeeLanguage, required ? 'opt_required' : 'custom_note_optional')}</span>
            </div>
            <div class="opt-vals">${pills}</div>
          </div>`;
      }).join('');
      const extra = optsExtra(optsFromSel(optDraft.itemId, optDraft.sel));
      const total = item.price + extra;
      const itemLabel = window.KiwiMenuI18n && window.KiwiMenuI18n.dish ? window.KiwiMenuI18n.dish(item, employeeLanguage) : item.name;
      $('#opt-modal-body').innerHTML = `
        <h3 class="modal-title">${esc(itemLabel)}</h3>
        <p class="modal-subtle">${esc(svOptSubtitle(item.price, extra))}</p>
        ${groupsHTML}
        <div class="opt-foot">
          <button class="td-btn ghost" id="opt-cancel">${employeeLanguage === 'ar' ? 'إلغاء' : (employeeLanguage === 'en' ? 'Cancel' : 'Annuler')}</button>
          <button class="td-btn primary" id="opt-confirm"${svPackStepsMissing(optDraft.itemId, optDraft.sel) ? ' disabled' : ''}>${EMPLOYEE_TRANSLATIONS.word(employeeLanguage, 'btn_add')} · ${fmtMAD(total)}</button>
        </div>`; svOptReserve();
    }

function confirmOptions() {
      if (!optDraft || !menuContextId) return;
      const missing = svDishGroups(optDraft.itemId, optDraft.sel).some(g => isReq(optionGroups[g]) && optDraft.sel[g] == null);
      if (missing) { renderOptionsSheet(true); toast('Choisissez les options obligatoires'); return; }
      const item = menuItems.find(m => m.id === optDraft.itemId);
      const opts = optsFromSel(optDraft.itemId, optDraft.sel);
      addConfiguredLine(menuContextId, item, opts);
      closeOptionsSheet();
    }

function addConfiguredLine(tableId, item, opts) {
      const priced = svPromoPrice(item, item.price + optsExtra(opts));
      const price = priced.price;
      const sig = optsSig(opts);
      const line = (tableOrders[tableId] || []).find(l => l.sourceLocal === true && l.id === item.id && !(l.note || '').trim() && !l.kind && (l.optsSig || '') === sig
        && svPromoKey(l.promo) === svPromoKey(priced.promo));
      if (line) line.qty++;
      else svAddLine(tableId, Object.assign({ uid: newLineUid(), id: item.id, name: item.name, price, basePrice: item.price, qty: 1, sentQty: 0, note: '', opts, optsSig: sig, sourceLocal: true },
        priced.promo ? { promo: priced.promo } : null));
      markDirty(tableId);
      const card = Array.from(document.querySelectorAll('.menu-item'))
        .find((node) => node.dataset.menuId === String(item.id));
      if (card) { card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop'); }
      renderMenu();
      renderCartBar();
      toast(`${item.name} ajouté${opts.length ? ' · ' + optsSummary(opts) : ''}`);
    }

function itemHasFormula(itemId) {
      const it = menuItems.find(m => m.id === itemId);
      return !!(it && it.formula && Array.isArray(it.formula.slots) && it.formula.slots.length);
    }

function isFmlSlotSatisfied(slot, selSet) {
      const count = selSet ? selSet.size : 0;
      const min = slot.min != null ? slot.min : 1;
      return count >= min;
    }

function isFmlUnitSatisfied(slots, uSlots, uIdx) {
      return slots.every(s => isFmlSlotSatisfied(s, uSlots[s.id]))
        && (uIdx == null || !fmlChildMissing(slots, uSlots, uIdx));
    }

function fmlChildGroups(chosenId) {
      const pool = typeof svFormulaItems !== 'undefined' ? svFormulaItems : menuItems;
      const it = pool.find(x => x.id === chosenId);
      const groups = typeof optionGroups !== 'undefined' ? optionGroups : {};
      const ids = it && Array.isArray(it.opts) && it.opts.length ? it.opts
        : ((typeof itemOptions !== 'undefined' && itemOptions[chosenId]) || []);
      return ids.filter(g => groups[g] && groups[g].kind === 'radio' && isReq(groups[g]));
    }

function fmlChildSel(uIdx, slotId, itemId) {
      const unit = (fmlDraft.childSel[uIdx] = fmlDraft.childSel[uIdx] || {});
      const key = slotId + '|' + itemId;
      return (unit[key] = unit[key] || {});
    }

function fmlChildMissing(slots, uSlots, uIdx) {
      return slots.some(s => Array.from(uSlots[s.id] || []).some(itemId => {
        const chosen = fmlChildSel(uIdx, s.id, itemId);
        return fmlChildGroups(itemId).some(g => !chosen[g]);
      }));
    }

function fmlChildOptsHTML(slot, sel, uIdx, showMissing) {
      const pool = typeof svFormulaItems !== 'undefined' ? svFormulaItems : menuItems;
      return Array.from(sel || []).map(itemId => {
        const groups = fmlChildGroups(itemId);
        if (!groups.length) return '';
        const chItem = pool.find(x => x.id === itemId);
        const chosen = fmlChildSel(uIdx, slot.id, itemId);
        return groups.map(g => {
          const def = optionGroups[g];
          const pills = def.vals.map(v => `<button type="button" class="opt-pill ${chosen[g] === v.n ? 'on' : ''}" data-fml-child="${esc(slot.id + '|' + itemId)}" data-fml-child-group="${esc(g)}" data-fml-child-val="${esc(v.n)}">${v.emoji ? `${esc(v.emoji)} ` : ''}${esc(v.n)}</button>`).join('');
          return `<div class="opt-group fml-child-opts ${showMissing && !chosen[g] ? 'missing' : ''}"><div class="opt-group-head"><span class="opt-group-name">${esc(chItem ? chItem.name : '')} · ${esc(def.name)}</span><span class="opt-group-tag req">Obligatoire</span></div><div class="opt-vals">${pills}</div></div>`;
        }).join('');
      }).join('');
    }

function isFmlDraftSatisfied() {
      if (!fmlDraft) return false;
      const item = menuItems.find(m => m.id === fmlDraft.itemId);
      if (!item || !item.formula || !item.formula.slots) return false;
      const slots = item.formula.slots;
      return fmlDraft.units.every((uSlots, uIdx) => isFmlUnitSatisfied(slots, uSlots, uIdx));
    }

function computeFmlUnitExtra(slots, uSlots) {
      let extra = 0;
      slots.forEach(s => {
        const sel = uSlots[s.id];
        if (sel) {
          (s.choices || []).forEach(ch => {
            if (sel.has(ch.itemId)) extra += (Number(ch.extra) || 0);
          });
        }
      });
      return extra;
    }

function openFormulaSheet(itemId, qty = 1) {
      const item = menuItems.find(m => m.id === itemId);
      if (!item || !itemHasFormula(itemId)) return;
      if (typeof svComboOpens === 'function' && svComboOpens(item)) { openSvCombo(item); return; }   /* un combo, ou un plat à étapes : combos.js */
      const slots = item.formula.slots;
      const count = Math.max(1, qty || 1);
      const units = [];

      for (let u = 0; u < count; u++) {
        const uSlots = {};
        slots.forEach(s => {
          const sel = new Set();
          if (s.choices && s.choices.length === 1) {
            const ch = s.choices[0];
            const chItem = (typeof svFormulaItems !== 'undefined' ? svFormulaItems : menuItems).find(x => x.id === ch.itemId);
            if (chItem && chItem.avail !== false) {
              sel.add(ch.itemId);
            }
          }
          uSlots[s.id] = sel;
        });
        units.push(uSlots);
      }

      const firstIncomplete = slots.find(s => (units[0][s.id] ? units[0][s.id].size : 0) < (s.min != null ? s.min : 1));

      fmlDraft = {
        itemId,
        tableId: menuContextId,
        totalUnits: count,
        activeUnit: 0,
        activeSlotId: firstIncomplete ? firstIncomplete.id : (slots[0] && slots[0].id),
        collapsedSlots: {},
        units,
        childSel: units.map(() => ({})),
        optSel: {},
      };

      const formulaOptionIds = typeof itemOptions !== 'undefined' ? (itemOptions[itemId] || []) : [];
      formulaOptionIds.forEach(g => {
        const kind = optionGroups[g].kind;
        fmlDraft.optSel[g] = kind === 'multi' ? new Set() : (kind === 'toggle' ? false : null);
      });

      slots.forEach(s => {
        if (s.choices && s.choices.length === 1) {
          if (!fmlChildGroups(s.choices[0].itemId).length) fmlDraft.collapsedSlots[s.id] = true;
        }
      });

      renderFormulaSheet(false);
      $('#formula-modal').classList.add('is-open');
    }

function closeFormulaSheet() {
      $('#formula-modal').classList.remove('is-open');
      fmlDraft = null;
    }

function renderFormulaSheet(showMissing) {
      if (!fmlDraft) return;
      const item = menuItems.find(m => m.id === fmlDraft.itemId);
      if (!item || !item.formula) return;
      const slots = item.formula.slots;
      const curUnitSlots = fmlDraft.units[fmlDraft.activeUnit] || {};

      let unitsBarHTML = '';
      if (fmlDraft.totalUnits > 1) {
        const tabsHTML = Array.from({ length: fmlDraft.totalUnits }, (_, i) => {
          const satisfied = isFmlUnitSatisfied(slots, fmlDraft.units[i], i);
          return `<button type="button" class="fml-unit-tab ${i === fmlDraft.activeUnit ? 'active' : ''}" data-fml-unit="${i}">Portion ${i + 1}${satisfied ? ' ✓' : ''}</button>`;
        }).join('');
        unitsBarHTML = `
          <div class="fml-units-bar">
            <div class="fml-units-tabs">${tabsHTML}</div>
            ${fmlDraft.activeUnit === 0 ? `<button type="button" class="fml-same-btn" data-fml-same="1">Même chose pour tous</button>` : ''}
          </div>`;
      }

      const slotsHTML = slots.map((s, idx) => {
        const sel = curUnitSlots[s.id] || new Set();
        const min = s.min != null ? s.min : 1;
        const max = s.max != null ? s.max : 1;
        const satisfied = sel.size >= min;
        const unmet = showMissing && !satisfied;
        const isSingle = s.choices && s.choices.length === 1;
        const isCollapsed = fmlDraft.collapsedSlots[s.id] && isSingle && sel.size === 1;

        if (isCollapsed) {
          const ch = s.choices[0];
          const chItem = (typeof svFormulaItems !== 'undefined' ? svFormulaItems : menuItems).find(x => x.id === ch.itemId);
          const chName = chItem ? chItem.name : 'Option indisponible';
          const extraTxt = ch.extra ? `+${fmtMAD(ch.extra)}` : 'inclus';
          return `
            <div class="fml-slot">
              <div class="fml-slot-head">
                <span class="fml-slot-title">${esc(s.label || `Étape ${idx + 1}`)}</span>
                <span class="fml-slot-badge req">Sélectionné</span>
              </div>
              <div class="fml-slot-collapsed" data-fml-expand="${s.id}">
                <span>${esc(chName)} · ${esc(extraTxt)}</span>
                <span style="font-size:11px;text-decoration:underline;">Modifier</span>
              </div>
            </div>`;
        }

        const chips = (s.choices || []).map(ch => {
          const chItem = (typeof svFormulaItems !== 'undefined' ? svFormulaItems : menuItems).find(x => x.id === ch.itemId);
          const chName = chItem ? chItem.name : 'Option indisponible';
          const avail = chItem ? (chItem.avail !== false) : false;
          const on = sel.has(ch.itemId);
          const extraTxt = ch.extra ? `+${fmtMAD(ch.extra)}` : 'inclus';
          return `
            <button type="button" class="fml-chip ${on ? 'on' : ''} ${!avail ? 'disabled' : ''}"
              data-fml-slot="${esc(s.id)}" data-fml-item="${esc(ch.itemId)}" ${!avail ? 'disabled' : ''}>
              <span>${esc(chName)}</span>
              <span class="fml-extra">${esc(extraTxt)}</span>
            </button>`;
        }).join('');

        const badgeText = min === max ? (min === 1 ? '1 choix' : `${min} choix`) : `${min} à ${max} choix`;

        return `
          <div class="fml-slot ${s.id === fmlDraft.activeSlotId ? 'active' : ''} ${unmet ? 'missing' : ''}" data-fml-slot-box="${s.id}">
            <div class="fml-slot-head">
              <span class="fml-slot-title">${esc(s.label || `Étape ${idx + 1}`)}</span>
              <span class="fml-slot-badge ${satisfied ? 'req' : ''}">${esc(badgeText)}${satisfied ? ' · ✓' : ''}</span>
            </div>
            <div class="fml-chips">${chips}</div>
            ${fmlChildOptsHTML(s, sel, fmlDraft.activeUnit, showMissing)}
          </div>`;
      }).join('');

      let grandTotal = 0;
      fmlDraft.units.forEach(uSlots => {
        grandTotal += item.price + computeFmlUnitExtra(slots, uSlots);
      });

      const allSatisfied = isFmlDraftSatisfied();
      const optionIds = typeof itemOptions !== 'undefined' ? (itemOptions[fmlDraft.itemId] || []) : [];
      const optionsSatisfied = optionIds.every(g => {
        if (!isReq(optionGroups[g])) return true;
        const sel = fmlDraft.optSel[g];
        return sel instanceof Set ? sel.size > 0 : sel != null && sel !== false;
      });
      const optionsHTML = optionIds.map(g => {
        const def=optionGroups[g], sel=fmlDraft.optSel[g], required=isReq(def);
        const pills=def.vals.map(v=>{const on=def.kind==='multi'?sel.has(v.n):def.kind==='toggle'?sel===true:sel===v.n;return `<button class="opt-pill ${on?'on':''}" data-fml-opt-group="${esc(g)}" data-fml-opt-val="${esc(v.n)}">${v.emoji?`${esc(v.emoji)} `:''}${esc(v.n)}${v.p?`<span class="opt-pr">+${v.p}</span>`:''}</button>`;}).join('');
        return `<div class="opt-group ${showMissing&&required&&!optionsSatisfied?'missing':''}"><div class="opt-group-head"><span class="opt-group-name">${esc(def.name)}${def.price ? ` · <span class="opt-pr">+${fmtMAD(def.price)}</span>` : ''}${def.max ? ` · max. ${def.max}` : ''}</span><span class="opt-group-tag ${required?'req':'opt'}">${required?'Obligatoire':'Optionnel'}</span></div><div class="opt-vals">${pills}</div></div>`;
      }).join('');
      const selectedOpts = optsFromSel(fmlDraft.itemId, fmlDraft.optSel);
      grandTotal += optsExtra(selectedOpts) * fmlDraft.totalUnits;

      $('#formula-modal-body').innerHTML = `
        <h3 class="modal-title">${esc(item.name)}</h3>
        <p class="modal-subtle">${item.price} MAD · Choisissez la formule et ses options</p>
        ${unitsBarHTML}
        ${slotsHTML}
        ${optionsHTML}
        <div class="fml-foot">
          <button type="button" class="td-btn ghost" id="fml-cancel">Annuler</button>
          <button type="button" class="td-btn primary" id="fml-confirm" ${allSatisfied && optionsSatisfied ? '' : 'disabled'}>
            Ajouter · ${fmtMAD(grandTotal)}
          </button>
        </div>`;
    }

function confirmFormula() {
      if (!fmlDraft || !menuContextId) return;
      if (!isFmlDraftSatisfied()) {
        renderFormulaSheet(true);
        toast('Complétez tous les choix obligatoires');
        return;
      }
      const item = menuItems.find(m => m.id === fmlDraft.itemId);
      if (!item || !item.formula) return;
      const slots = item.formula.slots;
      const tableId = menuContextId;
      const opts = typeof optsFromSel === 'function' ? optsFromSel(fmlDraft.itemId, fmlDraft.optSel) : [];
      const formulaOptionIds = typeof itemOptions !== 'undefined' ? (itemOptions[fmlDraft.itemId] || []) : [];
      if (formulaOptionIds.some(g => isReq(optionGroups[g]) && (fmlDraft.optSel[g] instanceof Set ? !fmlDraft.optSel[g].size : fmlDraft.optSel[g] == null || fmlDraft.optSel[g] === false))) {
        renderFormulaSheet(true); toast('Choisissez les options obligatoires'); return;
      }

      fmlDraft.units.forEach((uSlots, uIdx) => {
        const unitExtra = computeFmlUnitExtra(slots, uSlots);
        const rawUid = 'fml-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
        const formulaUid = fmlDraft.totalUnits > 1 ? `${rawUid}-${uIdx + 1}` : rawUid;

        // 1. Parent formula line
        const parentLine = {
          uid: newLineUid(),
          id: item.id,
          name: item.name,
          kind: 'formula',
          price: item.price + unitExtra + (typeof optsExtra === 'function' ? optsExtra(opts) : 0),
          basePrice: item.price,
          unitPrice: item.price + unitExtra + (typeof optsExtra === 'function' ? optsExtra(opts) : 0),
          qty: 1,
          sentQty: 0,
          formulaUid,
          formulaName: item.name,
          note: '',
          opts: opts.map(o => ({ ...o })),
          optsSig: typeof optsSig === 'function' ? optsSig(opts) : '',
          sourceLocal: true,
        };
        svAddLine(tableId, parentLine);

        // 2. Children lines (one per chosen item)
        slots.forEach(s => {
          const sel = uSlots[s.id];
          if (!sel) return;
          sel.forEach(chosenId => {
            const chItem = (typeof svFormulaItems !== 'undefined' ? svFormulaItems : menuItems).find(x => x.id === chosenId);
            const chName = chItem ? chItem.name : chosenId;
            const chStation = (chItem && chItem.station) || '';
            const chosen = fmlChildSel(uIdx, s.id, chosenId);
            const childOpts = fmlChildGroups(chosenId).filter(g => chosen[g])
              .map(g => ({ group: g, label: chosen[g], price: 0 }));
            const childLine = {
              uid: newLineUid(),
              id: chosenId,
              name: chName,
              kind: 'formula-part',
              price: 0,
              basePrice: 0,
              unitPrice: 0,
              qty: 1,
              sentQty: 0,
              station: chStation,
              formulaUid,
              formulaName: item.name,
              slotLabel: s.label || '',
              formulaSlotId: s.id,
              lineId: `${formulaUid}-${s.id}`,
              note: '',
              opts: childOpts,
              optsSig: typeof optsSig === 'function' ? optsSig(childOpts) : '',
              sourceLocal: true,
            };
            svAddLine(tableId, childLine);
          });
        });
      });

      markDirty(tableId);
      renderMenu();
      renderCartBar();
      toast(`${item.name} ajouté`);
      closeFormulaSheet();
    }

function changeMenuQty(tableId, itemId, delta) {
      if (delta > 0) {
        if (itemHasFormula(itemId)) { openFormulaSheet(itemId); return; }
        if (itemHasOptions(itemId)) { openOptionsSheet(itemId); return; }
        addToTableOrder(tableId, itemId); return;
      }
      /* A formula's included items (0 MAD) are never picked on their own, and leave with it. */
      const lines = (tableOrders[tableId] || []).filter(l => l.id === itemId && l.kind !== 'formula-part');
      const line = lines.find(l => !(l.note || '').trim()) || lines[lines.length - 1];
      if (!line) return;
      svSetTableLines(tableId, applyGroupedLineQtyDelta(tableOrders[tableId], line, -1));
      markDirty(tableId);
      renderMenu();
      renderCartBar();
    }

