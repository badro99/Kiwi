/* Pure draft rules. Dependencies are supplied by the page; no browser capabilities. */
KiwiOrderMenu.orderProParts.run('draft', function () {
  function create(scope) {
    with (scope) {
// extract:lineKey:start
    function lineKey(id, options, note) {
      const parts = [id];
      const keys = Object.keys(options || {}).sort();
      for (const k of keys) {
        const v = options[k];
        if (Array.isArray(v)) {
          if (v.length) parts.push(`${k}=${v.slice().sort().join('+')}`);
        } else if (v != null && v !== '') {
          parts.push(`${k}=${v}`);
        }
      }
      if (note) parts.push(`note=${note}`);
      return parts.join('|');
    }

// extract:lineKey:end
// extract:totals:start
    /* Guest preview in integer centimes, like the server's pricing: each line is
       rounded once, then summed, and only the result goes back to dirhams. */
    function totals() {
      const toCentimes = v => Math.round((Number(v) || 0) * 100);
      let count = 0, cents = 0;
      cart.forEach(line => {
        count += line.qty;
        cents += line.qty * toCentimes(line.unitPrice);
      });
      return { count, total: cents / 100 };
    }

// extract:totals:end
// extract:validation:start
    function initialCustomizerSelections(options) {
      const selections = {};
      for (const opt of options || []) {
        /* A published default is menu configuration, not customer consent.
           Every OrderPro option starts empty and only an explicit tap may
           select it, for ordinary modifiers and formula stages alike. */
        selections[opt.key] = opt.type === 'single' ? '' : [];
      }
      return selections;
    }

    function unansweredRequiredOption(item, selections) {
      return (item && item.options || []).find((opt) => {
        /* Une étape de pack n'est demandée que quand son pack est coché. */
        if (opt.packOf && !selections[opt.packOf]) return false;
        if (opt.combo) return KiwiOrderMenu.combo.missing(opt, selections.combo).length > 0;   // un combo : ses plats, et les étapes de chacun
        const selected = selections[opt.key];
        const count = Array.isArray(selected) ? selected.length : (selected ? 1 : 0);
        const minimum = opt.formulaSlotId ? Math.max(0, Number(opt.min) || 0) : (opt.required ? 1 : 0);
        return count < minimum;
      }) || null;
    }

    /* Un choix déjà pris que la carte ne propose plus : un supplément épuisé, une étape de formule finie. */
    function lostChoice(item, selections) {
      const offered = item && item.options || [], combo = offered.find((opt) => opt.combo);
      if (selections && selections.combo) { if (!combo || KiwiOrderMenu.combo.lost(combo, selections.combo)) return true; selections = { ...selections, combo: '' }; }
      return Object.keys(selections || {}).some((key) => [].concat(selections[key] || []).filter(Boolean)
        .some((id) => !offered.some((opt) => opt.key === key && opt.choices.some((c) => c.id === id))));
    }

// extract:validation:end
// extract:payload:start
      const makeLinesPayload = ref => linesCopy.flatMap((l, lineIndex) => {
        const item = itemOf(l.id);
        const formulaSlots = (item && item.options || []).filter(opt => opt.formulaSlotId);
        const formulaUid = formulaSlots.length ? `${ref}-${lineIndex}`.slice(0, 40) : '';
        const parent = {
          id: l.id, qty: l.qty,
          /* Un pack écrit son nom seul (packLabel, _rules-packs.js). */
          options: describeOptionChoices(l).map(p => p.pack ? p.label : `${groupLabel(p.group)}: ${p.label}`).join(' · '),
          optionChoices: describeOptionChoices(l),
          visuals: describeOptionVisuals(l, true),
          note: l.note || '',
        };
        if (!formulaUid) return [parent];
        Object.assign(parent, { kind: 'formula', formulaUid, formulaName: nameOf(l.id) });
        const children = [];
        formulaSlots.forEach(slot => {
          const selected = l.options?.[slot.key];
          /* Un combo : chaque plat, puis ses choix derrière lui (_rules-combos.js). */
          if (slot.combo) {
            KiwiOrderMenu.combo.parts(slot, selected, formulaUid).forEach(p => children.push({
              id: p.id, qty: l.qty, kind: 'formula-part', formulaUid, formulaName: nameOf(l.id),
              slotLabel: p.slotLabel, formulaSlotId: p.formulaSlotId, lineId: p.lineId,
              ...(p.picks.length ? { options: p.picks.map(o => `${o.gn}: ${o.cn}`).join(' · '), optionChoices: p.picks.map(o => ({ group: o.g, choiceId: o.c, label: o.cn })), visuals: p.picks.map(o => ({ emoji: o.e, name: o.cn })) } : {}),
            }));
            return;
          }
          /* Une étape facultative jamais touchée vaut '' (initialCustomizerSelections),
             pas `undefined` : `== null` la laissait passer et on envoyait un
             composant d'identifiant vide. Le serveur ne le trouvait dans aucun
             choix du créneau et refusait TOUTE la formule — « Options à
             rechoisir » sur un plat pourtant correctement composé. */
          const ids = (slot.type === 'multi' ? (Array.isArray(selected) ? selected : [])
            : (selected == null ? [] : [selected])).filter(Boolean);
          ids.forEach((id, choiceIndex) => children.push({
            id, qty: l.qty, kind: 'formula-part', formulaUid,
            formulaName: nameOf(l.id), slotLabel: slot.label || '',
            formulaSlotId: slot.formulaSlotId,
            lineId: `${formulaUid}-${slot.formulaSlotId}-${choiceIndex}`.slice(0, 60),
          }));
        });
        return [parent].concat(children);
      });

// extract:payload:end

// extract:price:start
    function customizerUnitPrice() {
      if (!customizerItem) return 0;
      const toCentimes = v => Math.round((Number(v) || 0) * 100);
      let p = toCentimes(customizerItem.price);
      for (const opt of customizerItem.options || []) {
        const sel = customizerSelections[opt.key];
        if (opt.combo) { p += toCentimes(KiwiOrderMenu.combo.extra(opt, sel)); continue; }
        // L'option elle-même, comptée une fois dès qu'un de ses choix est pris.
        if (Array.isArray(sel) ? sel.length : sel) p += toCentimes(opt.price);
        if (opt.type === 'single' && sel) {
          const c = opt.choices.find(c => c.id === sel);
          if (c) p += toCentimes(c.delta);
        } else if (opt.type === 'multi' && Array.isArray(sel)) {
          for (const id of sel) {
            const c = opt.choices.find(c => c.id === id);
            if (c) p += toCentimes(c.delta);
          }
        }
      }
      return p / 100;
    }

// extract:price:end
    function selectChoice(optKey, choiceId, type) {
// extract:selection:start
      if (type === 'single') {
        const definition = (customizerItem.options || []).find(opt => opt.key === optKey);
        if (definition && definition.combo) { customizerSelections[optKey] = KiwiOrderMenu.combo.tap(definition, customizerSelections[optKey], choiceId); return; }
        const mayClear = !definition || (!definition.required && !(definition.formulaSlotId && Math.max(0, Number(definition.min) || 0) > 0));
        customizerSelections[optKey] = mayClear && customizerSelections[optKey] === choiceId ? '' : choiceId;
        /* Un pack décoché emporte les choix de ses étapes. */
        if (definition && definition.pack && !customizerSelections[optKey]) {
          (customizerItem.options || []).forEach(opt => { if (opt.packOf === optKey) customizerSelections[opt.key] = ''; });
        }
      } else {
        const arr = customizerSelections[optKey] || [];
        const i = arr.indexOf(choiceId);
        const def = (customizerItem.options || []).find(opt => opt.key === optKey);
        if (i >= 0) arr.splice(i, 1);
        else if (!def || arr.length < (def.formulaSlotId ? Math.max(1, Number(def.max) || 1) : (Number(def.max) || Infinity))) arr.push(choiceId);
        customizerSelections[optKey] = arr;
      }
// extract:selection:end
    }
    function addDraftLine(line) {
// extract:addDraftLine:start
      const key = lineKey(line.id, line.options, line.note);
      const addQty = Math.max(1, Number(line && line.qty) || 1);
      if (cart.has(key)) {
        cart.get(key).qty += addQty;
      } else {
        cart.set(key, { ...line, qty: addQty });
      }
// extract:addDraftLine:end
    }
    function decDraftLine(key) {
// extract:decDraftLine:start
      if (!cart.has(key)) return;
      const line = cart.get(key);
      line.qty -= 1;
      if (line.qty <= 0) cart.delete(key);
// extract:decDraftLine:end
    }
    function incDraftLine(key) {
// extract:incDraftLine:start
      if (!cart.has(key)) return;
      cart.get(key).qty += 1;
// extract:incDraftLine:end
    }
      return Object.freeze({ lineKey, totals, initialCustomizerSelections, unansweredRequiredOption, lostChoice, makeLinesPayload, customizerUnitPrice, selectChoice, addDraftLine, decDraftLine, incDraftLine });
    }
  }
  return Object.freeze({ create });
});
