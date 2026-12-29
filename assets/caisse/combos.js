/* Kiwi Caisse · la fenêtre des combos (Pasta Corner, 29 déc. 2026).
 *
 * Script classique (kiwi-caisse.html, liste data-caisse-script), comme
 * caisse/packs.js : openCaisseFormula (caisse/catalogue.js) passe la main ici
 * quand l'article est un combo, ou une formule dont un choix a ses propres
 * étapes. Rien ne s'exécute au chargement.
 *
 * Ce que la fenêtre fait de plus qu'une formule :
 * · « Plat 1 / 2 » : l'étape demande son nombre exact, le même plat peut être
 *   pris deux fois, et « Ajouter » attend que tout y soit ;
 * · un plat choisi pose ses questions juste dessous (« Prépare ton Plat » :
 *   pâtes, sauce, extras), une fois par plat.
 * La règle, les prix et les lignes sont dans functions/api/_rules-combos.js. */

    /* GENERATED SHARED KiwiCombos BEGIN */
    /* Copy of functions/api/_rules-combos.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
    var KiwiCombos = (function () {
      /* Les combos (Pasta Corner, 29 déc. 2026). « Solo », « Duo », « Friends » : un
       * plat, une boisson, un dessert par personne, un seul prix. Deux choses
       * manquaient à la fenêtre des formules :
       *
       * · un plat choisi dans le combo peut avoir SES questions : « Prépare ton Plat »
       *   demande les pâtes, la sauce, les extras. Le combo les pose, une fois par
       *   plat choisi ;
       * · un combo pour deux demande deux plats, et deux fois le même est permis
       *   (deux Coca, deux « Prépare ton Plat » avec deux sauces). Le nombre d'une
       *   étape est son `min` = `max`, écrit au bureau ; rien ne part tant qu'il
       *   n'est pas atteint.
       *
       * Tout reste à plat, sous le même `formulaUid`, comme une formule ordinaire :
       *   · un plat du combo : `formulaSlotId` = l'étape, dans l'ordre des unités ;
       *   · un choix de ce plat : `formulaSlotId` = « étape.unité.étape du plat »
       *     (subKey), posé juste derrière son plat.
       * La cuisine, le reçu, le stock et l'addition lisent donc ces lignes sans rien
       * apprendre de nouveau.
       *
       * Prix : le prix du combo est le prix payé, rien de plus (29 déc. 2026). Une
       * sauce à +15 y est comprise. Seule exception, demandée par Pasta Corner : ses
       * extras (poulet, crevettes, parmesan) gardent leur prix et s'ajoutent. Un extra
       * est ce que le client peut laisser, ou ce que la carte appelle « Extras ».
       * Une formule ordinaire, sans promotion, garde ses suppléments.
       *
       * Une formule sans plat à étapes garde sa fenêtre d'avant (isComposed).
       *
       * Une règle, quatre lecteurs : la caisse, l'app serveur, OrderPro, et le serveur
       * qui vérifie la commande (order/_guest-pricing.js).
       *
       * `ctx` vient de l'écran : `find(id)` rend un article vendable (ou rien),
       * `slots(plat)` ses étapes au prix d'ici, `groups(plat)` ses options
       * `[{ id, name, kind: 'one'|'many', required, max, price, choices: [{ id, name, price, emoji }] }]`,
       * `store` le magasin. */
      const key = (v) => String(v == null ? '' : v);
      const list = (v) => (Array.isArray(v) ? v : []);
      const whole = (v) => Math.max(0, Math.round(Number(v) || 0));
      const cents = (v) => Math.round((Number(v) || 0) * 100);

      const COMBO_PEOPLE_MAX = 10;
      const slotMin = (slot) => whole(slot && slot.min);
      const slotMax = (slot) => Math.max(1, slotMin(slot), whole(slot && slot.max));
      const formulaSlots = (item) => list(item && item.formula && item.formula.slots).filter((s) => s && s.id && list(s.choices).length);

      /* L'étape d'un plat choisi dans un combo : 40 caractères au plus, la place que
       * lui garde chaque lecteur. */
      const subKey = (slotId, unit, subId) => (key(slotId) + '.' + unit + '.' + key(subId)).slice(0, 40);

      /* La fenêtre « combo » sert un combo, ou une formule dont un choix a lui-même
       * des étapes. Toute autre formule garde la sienne. */
      function isComposed(item, find) {
        const slots = formulaSlots(item);
        if (!slots.length) return false;
        if (item.combo === true) return true;
        return slots.some((s) => s.choices.some((c) => formulaSlots(find(key(c && c.itemId))).length > 0));
      }

      /* Les magasins dont les extras restent payants dans un combo. */
      const PAID_EXTRAS = ['pasta-corner'];
      const EXTRA_NAME = /^\s*(extra|suppl[eé]ment)s?(\s|$)/i;

      /* Cette question (étape ou option) est-elle comprise dans le prix du combo ? */
      const comboCovers = (item, store, label, optional) => !!(item && item.combo === true)
        && !(PAID_EXTRAS.indexOf(key(store).trim().toLowerCase()) >= 0 && (optional || EXTRA_NAME.test(key(label))));

      /* Les étapes et les options d'un plat, au prix qu'elles ont dans `item`. */
      const slotsOf = (ctx, dish, item) => (typeof ctx.slots === 'function' ? list(ctx.slots(dish)) : formulaSlots(dish)).filter((s) => s && s.id && list(s.choices).length)
        .map((s) => (comboCovers(item, ctx.store, s.label, slotMin(s) === 0) ? Object.assign({}, s, { choices: s.choices.map((c) => Object.assign({}, c, { extra: 0 })) }) : s));
      const groupsOf = (ctx, dish, item) => (typeof ctx.groups === 'function' ? list(ctx.groups(dish)) : []).filter((g) => g && g.id && list(g.choices).length)
        .map((g) => (comboCovers(item, ctx.store, g.name, !g.required) ? Object.assign({}, g, { price: 0, choices: g.choices.map((c) => Object.assign({}, c, { price: 0 })) }) : g));

      const subChoices = (ctx, sub) => list(sub.choices).flatMap((c) => {
        const it = c && ctx.find(key(c.itemId));
        return it ? [{ id: key(c.itemId), name: key(it.name), extra: Math.max(0, Number(c.extra) || 0), emoji: '', item: it }] : [];
      });

      /* Un plat qu'on ne peut pas finir (sa seule sauce est épuisée) ne se propose pas. */
      const finishable = (ctx, dish) => slotsOf(ctx, dish, null).every((s) => subChoices(ctx, s).length >= slotMin(s));
      const slotChoices = (ctx, slot) => subChoices(ctx, slot).filter((c) => finishable(ctx, c.item));

      /* Un combo ne se propose que s'il peut se finir : un choix à chaque étape
       * obligatoire. Un seul dessert suffit pour deux, il se prend deux fois. */
      const comboReady = (item, ctx) => formulaSlots(item).length > 0
        && slotsOf(ctx, item, item).every((s) => slotMin(s) === 0 || slotChoices(ctx, s).length > 0);

      /* Le brouillon. Vide, sauf une étape à un seul choix, déjà prise ; ou celui
       * d'une ligne rouverte (`saved` : { parts, opts, optsOf(part) }), moins ce que
       * la carte ne propose plus. */
      function comboStart(item, ctx, saved) {
        const state = { units: {}, own: {} };
        const parts = list(saved && saved.parts);
        const optsOf = (part) => list(saved && typeof saved.optsOf === 'function' ? saved.optsOf(part) : part && part.opts);
        const keepOpts = (dish, picks) => {
          const out = {};
          groupsOf(ctx, dish, item).forEach((g) => {
            const ids = list(picks).filter((p) => p && key(p.g) === key(g.id)).map((p) => key(p.c)).filter((id) => g.choices.some((c) => key(c.id) === id));
            if (ids.length) out[key(g.id)] = [...new Set(ids)];
          });
          return out;
        };
        slotsOf(ctx, item, item).forEach((slot) => {
          const sid = key(slot.id), offered = slotChoices(ctx, slot), max = slotMax(slot);
          if (!saved) {
            state.units[sid] = offered.length === 1 ? Array.from({ length: slotMin(slot) }, () => ({ id: offered[0].id, sub: {}, opts: {} })) : [];
            return;
          }
          state.units[sid] = parts.filter((p) => p && key(p.formulaSlotId) === sid).map((part, i) => {
            const hit = offered.find((c) => c.id === key(part.id));
            if (!hit) return null;
            const sub = {};
            slotsOf(ctx, hit.item, item).forEach((s) => {
              const allowed = subChoices(ctx, s);
              const ids = parts.filter((p) => p && key(p.formulaSlotId) === subKey(sid, i + 1, s.id)).map((p) => key(p.id)).filter((id) => allowed.some((c) => c.id === id));
              if (ids.length) sub[key(s.id)] = [...new Set(ids)].slice(0, slotMax(s));
            });
            return { id: hit.id, sub, opts: keepOpts(hit.item, optsOf(part)) };
          }).filter(Boolean).slice(0, max);
        });
        state.own = keepOpts(item, saved && saved.opts);
        return state;
      }

      const optionBlock = (g, picked, more) => {
        const many = g.kind === 'many';
        const ids = list(picked);
        return Object.assign({ kind: 'opt', label: key(g.name), min: g.required ? 1 : 0, max: many ? (whole(g.max) || g.choices.length) : 1, have: ids.length, repeat: false,
          price: Math.max(0, Number(g.price) || 0), group: key(g.id),
          choices: g.choices.map((c) => ({ id: key(c.id), name: key(c.name), extra: Math.max(0, Number(c.price) || 0), emoji: key(c.emoji), count: ids.indexOf(key(c.id)) >= 0 ? 1 : 0 })) }, more);
      };

      /* Les questions, dans l'ordre où l'écran les pose : une étape, puis les
       * questions de chaque plat pris à cette étape, puis l'étape suivante. */
      function comboBlocks(item, ctx, state) {
        const out = [];
        slotsOf(ctx, item, item).forEach((slot) => {
          const sid = key(slot.id), units = list(state.units[sid]), max = slotMax(slot), choices = slotChoices(ctx, slot);
          out.push({ key: sid, kind: 'slot', slot: sid, label: key(slot.label), min: slotMin(slot), max, have: units.length, repeat: max > 1, price: 0,
            choices: choices.map((c) => ({ id: c.id, name: c.name, extra: c.extra, emoji: '', item: c.item, count: units.filter((u) => u.id === c.id).length })) });
          units.forEach((unit, i) => {
            const hit = choices.find((c) => c.id === unit.id);
            if (!hit) return;
            const where = { slot: sid, n: i + 1, of: max, dish: hit.name, dishId: hit.id };
            const asked = slotsOf(ctx, hit.item, item).map((s) => {
              const ids = list(unit.sub[key(s.id)]);
              return Object.assign({ key: subKey(sid, i + 1, s.id), kind: 'sub', sub: key(s.id), label: key(s.label), min: slotMin(s), max: slotMax(s), have: ids.length, repeat: false, price: 0,
                choices: subChoices(ctx, s).map((c) => ({ id: c.id, name: c.name, extra: c.extra, emoji: '', item: c.item, count: ids.indexOf(c.id) >= 0 ? 1 : 0 })) }, where);
            }).concat(groupsOf(ctx, hit.item, item).map((g) => optionBlock(g, unit.opts[key(g.id)], Object.assign({ key: sid + '.' + (i + 1) + '.o:' + key(g.id) }, where))));
            asked.forEach((b, k) => { b.first = k === 0; out.push(b); });
          });
        });
        groupsOf(ctx, item, item).forEach((g) => out.push(optionBlock(g, state.own[key(g.id)], { key: 'own.o:' + key(g.id), own: true })));
        return out;
      }

      const pickedOf = (state, b) => {
        if (b.own) return { bag: state.own, id: b.group };
        const unit = list(state.units[b.slot])[b.n - 1];
        return unit ? (b.kind === 'sub' ? { bag: unit.sub, id: b.sub } : { bag: unit.opts, id: b.group }) : null;
      };

      /* Un toucher. Une étape à plusieurs AJOUTE une unité (comboLess la retire) ; un
       * choix unique remplace, et se retire en le retouchant. Rend vrai si quelque
       * chose a changé. */
      function comboTap(item, ctx, state, blockKey, choiceId) {
        const b = comboBlocks(item, ctx, state).find((x) => x.key === key(blockKey));
        const id = key(choiceId);
        if (!b || !b.choices.some((c) => c.id === id)) return false;
        if (b.kind === 'slot') {
          const units = list(state.units[b.slot]);
          if (b.repeat) {
            if (units.length >= b.max) return false;
            state.units[b.slot] = units.concat({ id, sub: {}, opts: {} });
          } else state.units[b.slot] = units.some((u) => u.id === id) ? [] : [{ id, sub: {}, opts: {} }];
          return true;
        }
        const at = pickedOf(state, b);
        if (!at) return false;
        const ids = list(at.bag[at.id]);
        if (ids.indexOf(id) >= 0) at.bag[at.id] = ids.filter((x) => x !== id);
        else if (b.max === 1) at.bag[at.id] = [id];
        else if (ids.length < b.max) at.bag[at.id] = ids.concat(id);
        else return false;
        return true;
      }

      /* Une unité de moins : la dernière prise de ce choix, ou l'unité `n`. */
      function comboLess(state, slotId, choiceId, n) {
        const units = list(state.units[key(slotId)]);
        let at = n ? n - 1 : -1;
        if (!n) units.forEach((u, i) => { if (u.id === key(choiceId)) at = i; });
        if (at < 0 || at >= units.length) return false;
        state.units[key(slotId)] = units.filter((_, i) => i !== at);
        return true;
      }

      /* Ce qui manque encore, dans l'ordre. Vide : le combo peut partir. */
      const comboMissing = (blocks) => list(blocks).filter((b) => b.have < b.min)
        .map((b) => ({ key: b.key, kind: b.kind, label: b.label, left: b.min - b.have, min: b.min, have: b.have, dish: b.dish || '', n: b.n || 0, of: b.of || 1 }));

      /* Les options du combo lui-même, sur sa ligne. */
      const comboOwnPicks = (item, ctx, state) => optionPicks(groupsOf(ctx, item, item), state.own);

      /* Les options prises : le prix du groupe compte une fois, sur le premier choix. */
      function optionPicks(groups, picked) {
        return list(groups).flatMap((g) => list(g.choices).filter((c) => list(picked && picked[key(g.id)]).indexOf(key(c.id)) >= 0)
          .map((c, i) => ({ g: key(g.id), gn: key(g.name), c: key(c.id), cn: key(c.name), e: key(c.emoji), p: (cents(c.price) + (i ? 0 : cents(g.price))) / 100 })));
      }
      const sumPicks = (picks) => picks.reduce((s, p) => s + cents(p.p), 0);

      /* Le combo choisi, en lignes : chaque plat, puis ses choix juste derrière lui.
       * `extra` est le supplément de cette ligne, déjà compté dans `comboExtra`. */
      function comboParts(item, ctx, state, uid) {
        const out = [];
        slotsOf(ctx, item, item).forEach((slot) => {
          const sid = key(slot.id), choices = slotChoices(ctx, slot), max = slotMax(slot);
          list(state.units[sid]).forEach((unit, i) => {
            const hit = choices.find((c) => c.id === unit.id);
            if (!hit) return;
            const n = i + 1, subs = slotsOf(ctx, hit.item, item), picks = optionPicks(groupsOf(ctx, hit.item, item), unit.opts);
            /* « Plat 1 », « Plat 2 » : la cuisine sait à quel plat va chaque sauce. */
            const label = key(slot.label) + (max > 1 && subs.length ? ' ' + n : '');
            out.push({ id: hit.id, name: hit.name, item: hit.item, slotLabel: label, formulaSlotId: sid, lineId: (key(uid) + '-' + sid + '-' + n).slice(0, 60),
              extra: (cents(hit.extra) + sumPicks(picks)) / 100, picks, n, nested: false });
            subs.forEach((s) => subChoices(ctx, s).filter((c) => list(unit.sub[key(s.id)]).indexOf(c.id) >= 0).forEach((c, k) => out.push({
              id: c.id, name: c.name, item: c.item, slotLabel: (max > 1 ? label + ' · ' : '') + key(s.label), formulaSlotId: subKey(sid, n, s.id),
              lineId: (key(uid) + '.' + subKey(sid, n, s.id) + '.' + (k + 1)).slice(0, 60), extra: c.extra, picks: [], n, nested: true })));
          });
        });
        return out;
      }

      /* Tout ce qui s'ajoute au prix du combo (rien, sauf les extras gardés payants), ou
       * au prix d'une formule : suppléments des étapes, des plats, options. */
      const comboExtra = (item, ctx, state) => (comboParts(item, ctx, state, '').reduce((s, p) => s + cents(p.extra), 0)
        + sumPicks(comboOwnPicks(item, ctx, state))) / 100;

      /* Pour combien de personnes : le nombre écrit au bureau, sinon (combo d'avant)
       * la plus grande étape. */
      const comboPeople = (item) => Math.min(COMBO_PEOPLE_MAX, Math.max(1, whole(item && item.comboPeople)
        || formulaSlots(item).reduce((n, s) => Math.max(n, slotMin(s)), 1)));
      return { COMBO_PEOPLE_MAX, slotMin, slotMax, formulaSlots, subKey, isComposed, comboCovers, comboReady, comboStart, comboBlocks, comboTap, comboLess, comboMissing, comboOwnPicks, optionPicks, comboParts, comboExtra, comboPeople };
    })();
    /* GENERATED SHARED KiwiCombos END */

    /* La carte telle que cette caisse la vend maintenant : épuisés retirés, prix
       de la plateforme si la commande est une livraison. */
    function tillComboCtx() {
      const all = carteState.formulaItems || menuItems;
      const find = (id) => all.find((m) => String(m.id) === String(id) && !m.archived && m.avail !== false) || null;
      return {
        find, store: typeof currentMerchantSlug === 'function' ? currentMerchantSlug() : '',
        slots: (dish) => { const slots = KiwiCombos.formulaSlots(dish); return typeof dlvSlots === 'function' ? dlvSlots(dish, slots) : slots; },
        groups: (dish) => itemOptGroups(dish).filter((g) => !g.pack && !g.packOf),
      };
    }

    function tillComboOpens(item) { return KiwiCombos.isComposed(item, tillComboCtx().find); }

    /* Une ligne rouverte garde ses identités : la cuisine et la table suivent les uid. */
    function tillComboLines(item, ctx, state, initial) {
      const before = (initial && initial.parent) || null;
      const old = initial && Array.isArray(initial.parts) ? initial.parts.slice() : [];
      const formulaUid = String((before && before.formulaUid) || newLineUid());
      const qty = Math.max(1, +(before && before.qty) || 1);
      const own = KiwiCombos.comboOwnPicks(item, ctx, state);
      const parts = KiwiCombos.comboParts(item, ctx, state, formulaUid).map((p) => {
        const at = old.findIndex((o) => o && String(o.formulaSlotId || '') === p.formulaSlotId && String(o.id || '') === p.id);
        const was = at >= 0 ? old.splice(at, 1)[0] : null;
        return Object.assign({}, was || {}, {
          uid: (was && was.uid) || newLineUid(), id: p.item.id, name: p.item.name, price: 0, qty,
          formulaExtra: p.extra, note: (was && was.note) || '', kind: 'formula-part',
          formulaUid, formulaName: item.name, slotLabel: p.slotLabel, formulaSlotId: p.formulaSlotId, lineId: p.lineId,
          opts: p.picks, optSig: p.picks.map((o) => o.c).join('|'),
        });
      });
      const parent = Object.assign({}, before || {}, {
        uid: (before && before.uid) || formulaUid, id: item.id, name: item.name,
        price: Math.round((item.price + KiwiCombos.comboExtra(item, ctx, state)) * 100) / 100, basePrice: item.price,
        qty, note: (before && before.note) || '', kind: 'formula', formulaUid, formulaName: item.name,
        opts: own, optSig: own.map((o) => o.c).join('|'),
      });
      return { parent, parts };
    }

    /* Une question. À une étape à plusieurs, la tuile prise porte son nombre et
       un « − » ; quand le compte y est, les autres tuiles attendent. */
    function tillComboBlockHTML(b, esc, money, tr) {
      const done = b.have >= b.min && b.have > 0;
      const full = b.repeat && b.have >= b.max;
      const need = b.min > 0 || b.repeat
        ? `<i class="req">${b.max > 1 ? `${b.have} / ${b.min === b.max ? b.max : `${b.min}–${b.max}`}` : esc(tr('obligatoire'))}</i>` : '';
      const tiles = b.choices.map((c) => {
        const tap = `data-cb="${esc(b.key)}" data-cc="${esc(c.id)}"`;
        const tile = `<button type="button" class="opt-c${c.count ? ' on' : ''}" ${tap} aria-pressed="${c.count > 0}"${full && !c.count ? ' disabled' : ''}>
          <span>${c.emoji ? `${esc(c.emoji)} ` : ''}${esc(c.name)}</span>${c.extra ? `<b class="mono">+${money(c.extra)}</b>` : ''}</button>`;
        return b.repeat && c.count ? `<div class="opt-many">${tile}<span class="opt-many-n mono">×${c.count}</span><button type="button" class="opt-less" ${tap.replace('data-cb', 'data-lb')} aria-label="${esc(tr('Retirer'))} ${esc(c.name)}">−</button></div>` : tile;
      }).join('');
      return `<div class="opt-g opt-q${done ? ' is-done' : ''}${b.kind === 'slot' || b.own ? '' : ' opt-step'}">
        <div class="opt-g-h">${esc(b.label || tr('Choix'))}${b.price ? `<b class="mono" data-opt-price>+${money(b.price)}</b>` : ''}${need}</div>
        <div class="opt-g-c">${tiles}</div></div>`;
    }

    function openTillCombo(item, onChosen, initial) {
      if (!optVeil) { optVeil = document.createElement('div'); optVeil.className = 'cloture-veil opt-veil'; document.body.appendChild(optVeil); }
      const tr = (s) => ((window.KiwiCaisseLang && window.KiwiCaisseLang.t) ? window.KiwiCaisseLang.t(s) : s);
      const ctx = tillComboCtx(), editing = !!(initial && initial.parent);
      const state = KiwiCombos.comboStart(item, ctx, editing ? { parts: initial.parts, opts: initial.parent.opts } : null);
      const people = KiwiCombos.comboPeople(item);
      const paint = () => {
        const blocks = KiwiCombos.comboBlocks(item, ctx, state), missing = KiwiCombos.comboMissing(blocks);
        const say = (m) => (m.kind === 'slot' ? `${m.min > 1 ? `${m.left} × ` : ''}${m.label || tr('Choix')}` : `${m.label}${m.dish ? ` (${m.dish}${m.of > 1 ? ` ${m.n}` : ''})` : ''}`);
        const body = blocks.map((b) => (b.first ? `<div class="opt-dish">${b.of > 1 ? `<b class="mono">${b.n}</b>` : ''}<span>${kdsEsc(b.dish)}</span></div>` : '') + tillComboBlockHTML(b, kdsEsc, fmtMAD, tr)).join('');
        optVeil.innerHTML = `<div class="cloture-card opt-card opt-combo">
          <div class="clo-eyebrow">${kdsEsc(item.name)}</div>
          <div class="clo-title">${kdsEsc(item.combo ? `${tr('Combo')} · ${people} ${tr(people > 1 ? 'personnes' : 'personne')}` : tr('Formule'))}</div>
          <div class="opt-groups">${body}</div>
          ${missing.length ? `<div class="opt-miss"><span>${kdsEsc(tr('À choisir'))} : ${missing.slice(0, 2).map((m) => kdsEsc(say(m))).join(', ')}${missing.length > 2 ? ` · +${missing.length - 2}` : ''}</span></div>` : ''}
          <div class="clo-actions"><button class="clo-btn primary" data-combo-ok ${missing.length ? 'disabled' : ''}><span>${kdsEsc(tr(editing ? 'Enregistrer' : 'Ajouter'))} · ${fmtMAD(item.price + KiwiCombos.comboExtra(item, ctx, state))}</span></button></div>
          <div class="clo-foot"><button data-opt-cancel>${kdsEsc(tr('Annuler'))}</button></div></div>`;
      };
      optVeil.onclick = (e) => {
        const less = e.target.closest('[data-lb]');
        if (less) { if (KiwiCombos.comboLess(state, less.dataset.lb, less.dataset.cc)) repaintOpt(paint); return; }
        const tile = e.target.closest('[data-cb]');
        if (tile) {
          const { cb, cc } = tile.dataset;
          if (KiwiCombos.comboTap(item, ctx, state, cb, cc)) repaintOpt(paint, `.opt-c[data-cb="${optQ(cb)}"][data-cc="${optQ(cc)}"]`);
          return;
        }
        if (e.target === optVeil || e.target.closest('[data-opt-cancel]')) { closeOptSheet(); return; }
        if (e.target.closest('[data-combo-ok]') && !KiwiCombos.comboMissing(KiwiCombos.comboBlocks(item, ctx, state)).length) {
          const group = tillComboLines(item, ctx, state, initial);
          closeOptSheet();
          onChosen(group.parent, group.parts);
        }
      };
      paint(); optVeil.classList.add('is-open');
    }
