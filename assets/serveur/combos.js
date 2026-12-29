/* ── Les combos (Pasta Corner, 29 déc. 2026) ───────────────────────────────
 * « Solo », « Duo », « Friends » : la feuille des formules rangeait chaque
 * choix comme un plat fini. Un plat à étapes (« Prépare ton Plat ») partait
 * donc sans ses pâtes ni sa sauce, et un combo pour deux ne pouvait pas prendre
 * deux fois le même plat. Cette feuille pose les deux questions. La règle, les
 * prix et les lignes sont ceux du serveur qui vérifie la commande
 * (functions/api/_rules-combos.js), copiés ici.
 *
 * openFormulaSheet (menu.js) passe la main ici quand l'article est un combo, ou
 * une formule dont un choix a ses étapes. Livré dans assets/serveur/lang.js,
 * chargé avant les deux autres paquets : rien n'est appelé au chargement. */
function svCombos() {
  if (svCombos.rule) return svCombos.rule;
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
  return (svCombos.rule = KiwiCombos);
}

/* La carte de l'app, lue comme la règle l'attend : une option y est désignée
   par son libellé, c'est lui qui part à la cuisine. */
function svComboCtx() {
  const pool = typeof svFormulaItems !== 'undefined' && svFormulaItems.length ? svFormulaItems : menuItems;
  return {
    store: typeof svSlug === 'function' ? svSlug() : '',
    find: (id) => pool.find((m) => String(m.id) === String(id) && !m.archived && m.avail !== false) || null,
    groups: (dish) => ((dish && dish.opts) || []).map(String).filter((g) => optionGroups[g] && !optionGroups[g].pack && !optionGroups[g].packOf && (optionGroups[g].vals || []).length)
      .map((g) => ({ id: g, name: optionGroups[g].name, kind: optionGroups[g].kind === 'multi' ? 'many' : 'one', required: !!optionGroups[g].required, max: optionGroups[g].max, price: optionGroups[g].price,
        choices: optionGroups[g].vals.map((v) => ({ id: v.n, name: v.n, price: v.p, emoji: v.emoji })) })),
  };
}

function svComboOpens(item) { return svCombos().isComposed(item, svComboCtx().find); }

/* Un nom de la carte dans la langue de l'employé, le nom du patron sinon. */
function svComboSay(name) { return window.KiwiMenuI18n ? window.KiwiMenuI18n.t(name, employeeLanguage) : name; }

function svComboBlockHTML(b, showMissing) {
  const full = b.repeat && b.have >= b.max, short = b.have < b.min;
  const count = b.max > 1 ? `${b.have} / ${b.min === b.max ? b.max : `${b.min}–${b.max}`}`
    : (b.min ? employeePick('Obligatoire', 'Required', 'إجباري') : EMPLOYEE_TRANSLATIONS.word(employeeLanguage, 'custom_note_optional'));
  const chips = b.choices.map((c) => {
    const at = `data-cmb="${esc(b.key)}" data-cmb-id="${esc(c.id)}"`;
    const chip = `<button type="button" class="fml-chip${c.count ? ' on' : ''}${full && !c.count ? ' disabled' : ''}" ${at} aria-pressed="${c.count > 0}">${c.emoji ? `${esc(c.emoji)} ` : ''}${esc(svComboSay(c.name))}${c.count && b.repeat ? ` <b class="fml-many-n">×${c.count}</b>` : ''}${c.extra ? ` <span class="fml-extra">+${fmtMAD(c.extra)}</span>` : ''}</button>`;
    return b.repeat && c.count ? `<span class="fml-many">${chip}<button type="button" class="fml-less" ${at.replace('data-cmb=', 'data-cmb-less=')} aria-label="${esc(employeePick('Retirer', 'Remove', 'إزالة'))} ${esc(c.name)}">−</button></span>` : chip;
  }).join('');
  return `<div class="fml-slot${b.kind === 'slot' || b.own ? '' : ' fml-sub'}${showMissing && short ? ' missing' : ''}">
    <div class="fml-slot-head"><span class="fml-slot-title">${b.first ? `${b.of > 1 ? `${b.n} · ` : ''}${esc(svComboSay(b.dish))} · ` : ''}${esc(svComboSay(b.label))}${b.price ? ` <span class="fml-extra">+${fmtMAD(b.price)}</span>` : ''}</span>
    <span class="fml-slot-badge${b.min ? ' req' : ''}">${esc(count)}</span></div>
    <div class="fml-chips">${chips}</div></div>`;
}

function openSvCombo(item) {
  const C = svCombos(), ctx = svComboCtx(), state = C.comboStart(item, ctx), tableId = menuContextId, people = C.comboPeople(item);
  const body = $('#formula-modal-body');
  const paint = () => {
    const blocks = C.comboBlocks(item, ctx, state), missing = C.comboMissing(blocks);
    const say = (m) => (m.kind === 'slot' ? `${m.min > 1 ? `${m.left} × ` : ''}${svComboSay(m.label)}` : `${svComboSay(m.label)}${m.dish ? ` (${svComboSay(m.dish)}${m.of > 1 ? ` ${m.n}` : ''})` : ''}`);
    body.innerHTML = `
      <h3 class="modal-title">${esc(svComboSay(item.name))}</h3>
      <p class="modal-subtle">${fmtMAD(item.price)}${item.combo ? ` · ${people} ${esc(people > 1 ? employeePick('personnes', 'people', 'أشخاص') : employeePick('personne', 'person', 'شخص'))}` : ''}</p>
      ${blocks.map((b) => svComboBlockHTML(b, false)).join('')}
      ${missing.length ? `<p class="fml-miss">${esc(employeePick('À choisir', 'To choose', 'للاختيار'))} : ${missing.slice(0, 2).map((m) => esc(say(m))).join(', ')}${missing.length > 2 ? ` · +${missing.length - 2}` : ''}</p>` : ''}
      <div class="fml-foot">
        <button type="button" class="td-btn ghost" id="fml-cancel">${esc(employeePick('Annuler', 'Cancel', 'إلغاء'))}</button>
        <button type="button" class="td-btn primary" id="cmb-confirm"${missing.length ? ' disabled' : ''}>${EMPLOYEE_TRANSLATIONS.word(employeeLanguage, 'btn_add')} · ${fmtMAD(item.price + C.comboExtra(item, ctx, state))}</button>
      </div>`;
  };
  body.onclick = (e) => {
    const less = e.target.closest('[data-cmb-less]'), chip = e.target.closest('[data-cmb]');
    if (less) { if (C.comboLess(state, less.dataset.cmbLess, less.dataset.cmbId)) paint(); return; }
    if (chip) { if (C.comboTap(item, ctx, state, chip.dataset.cmb, chip.dataset.cmbId)) paint(); return; }
    if (!e.target.closest('#cmb-confirm') || !tableId || C.comboMissing(C.comboBlocks(item, ctx, state)).length) return;
    svComboLines(item, ctx, state).forEach((line) => svAddLine(tableId, line));
    markDirty(tableId);
    renderMenu();
    renderCartBar();
    toast(employeePick(`${item.name} ajouté`, `${item.name} added`, `تمت إضافة ${item.name}`));
    closeFormulaSheet();
  };
  paint();
  $('#formula-modal').classList.add('is-open');
}

/* Le combo en lignes de la table : le menu, puis chaque plat suivi de ses choix. */
function svComboLines(item, ctx, state) {
  const C = svCombos();
  const formulaUid = 'fml-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  const optsOf = (picks) => picks.map((p) => ({ group: p.g, label: p.cn, price: p.p }));
  const line = (more) => Object.assign({ uid: newLineUid(), qty: 1, sentQty: 0, note: '', formulaUid, formulaName: item.name, sourceLocal: true }, more, { optsSig: optsSig(more.opts) });
  const price = Math.round((item.price + C.comboExtra(item, ctx, state)) * 100) / 100;
  return [line({ id: item.id, name: item.name, kind: 'formula', price, basePrice: item.price, unitPrice: price, opts: optsOf(C.comboOwnPicks(item, ctx, state)) })]
    .concat(C.comboParts(item, ctx, state, formulaUid).map((p) => line({
      id: p.item.id, name: p.item.name, kind: 'formula-part', price: 0, basePrice: 0, unitPrice: 0, station: p.item.station || '',
      slotLabel: p.slotLabel, formulaSlotId: p.formulaSlotId, lineId: p.lineId, opts: optsOf(p.picks),
    })));
}
