/* Kiwi · Carte : les packs (Browse, 21 déc. 2026).
   « Brunch it » à +50 MAD sur La Béné, Dolce Vita, El Croissant : coché, le
   client choisit une boisson chaude, une boisson froide et un yaourt, chacun
   un vrai article de la carte. La règle est functions/api/_rules-packs.js.

   Un pack se crée une fois, dans sa carte sous « Options et modificateurs »,
   puis s'active plat par plat, comme une option. Il vit dans la bibliothèque
   des options (`menu.opts`) :
     · le pack `{ pack: true, price, steps: [ids], choices: [un seul choix] }` ;
     · une étape `{ packOf: <id du pack>, choices: [articles de la carte] }` ;
     · un plat porte ses packs dans `item.packs`, jamais dans `item.opts`.
   Toute écriture passe par KiwiMenuStore (assets/menu-catalog/state.js), donc
   par store.update, et la carte se publie comme pour une option.

   Installation inerte : le noyau (assets/restaurant-menu-workspace.js) lit
   parts.packs au premier rendu ; sans ce fichier, la carte n'a pas de packs
   et le reste de la page ne change pas. */
(function () {
  'use strict';
  const parts = window.KiwiMenuWorkspaceParts ||= {};
  const STEPS_MAX = 6;
  const STR = {
    fr: {
      packsTitle: 'Packs', packNew: 'Nouveau pack', packsEmptyTitle: 'Aucun pack',
      packsEmptyDesc: 'Un pack ajoute un menu à un plat : un prix en plus, puis un choix à chaque étape.',
      packSteps: '{n} étapes', packSteps1: '{n} étape', packSteps0: 'Aucune étape',
      packUsedBy: 'Sur {n} plats', packUsedBy1: 'Sur {n} plat', packUsedBy0: 'Sur aucun plat pour l’instant',
      packIncomplete: 'À compléter', packEdit: 'Modifier',
      packDeleteConfirm: 'Supprimer le pack « {name} » ?',
      packDeleteDesc: 'Ses étapes partent avec lui, et il quitte les plats qui le proposent.',
      packNewTitle: 'Nouveau pack', packEditTitle: 'Modifier le pack',
      packName: 'Nom du pack', packNamePh: 'Ex. Brunch', packPrice: 'Prix du pack',
      packRule: 'Coché sur un plat, le pack ajoute {p} au prix du plat, puis demande un choix à chaque étape.',
      packRuleFree: 'Coché sur un plat, le pack demande un choix à chaque étape, sans prix en plus.',
      packStepsTitle: 'Étapes',
      packStepsHelp: 'Chaque étape demande un seul choix, obligatoire, parmi des articles de la carte. L’article choisi part à son poste et sort de son stock, sans ses propres options.',
      packStep: 'Étape {n}', packStepName: 'Nom de l’étape', packStepPh: 'Ex. Boisson chaude',
      packStepRule: 'Un choix, obligatoire', packStepAdd: 'Ajouter une étape', packStepMax: '{n} étapes au plus',
      packStepDelete: 'Supprimer l’étape',
      packChoices: '{n} choix', packChoices1: '{n} choix', packChoices0: 'Aucun choix',
      packChoiceRemove: 'Retirer', packStepEmpty: 'Aucun article choisi pour l’instant.', packPick: 'Ajouter un article de la carte',
      packNameRequired: 'Donnez un nom au pack.', packStepsRequired: 'Ajoutez au moins une étape.',
      packStepNameRequired: 'Donnez un nom à cette étape.', packStepChoiceRequired: 'Choisissez au moins un article de la carte.',
      packItemHelp: 'Activez un pack pour le proposer avec ce plat. Un pack se crée une fois, dans la carte Packs, sous les options.',
      packItemNone: 'Aucun pack pour l’instant. Créez-en un dans la carte Packs, sous les options.',
      packOnDish: 'Pack {names}', packOnDishMany: 'Packs {names}', packWord: 'Pack', packCurrency: 'MAD',
    },
    en: {
      packsTitle: 'Packs', packNew: 'New pack', packsEmptyTitle: 'No pack yet',
      packsEmptyDesc: 'A pack adds a set menu to a dish: an extra price, then one choice at each step.',
      packSteps: '{n} steps', packSteps1: '{n} step', packSteps0: 'No step',
      packUsedBy: 'On {n} dishes', packUsedBy1: 'On {n} dish', packUsedBy0: 'On no dish yet',
      packIncomplete: 'To complete', packEdit: 'Edit',
      packDeleteConfirm: 'Delete the pack « {name} »?',
      packDeleteDesc: 'Its steps go with it, and it leaves the dishes that offer it.',
      packNewTitle: 'New pack', packEditTitle: 'Edit pack',
      packName: 'Pack name', packNamePh: 'E.g. Brunch', packPrice: 'Pack price',
      packRule: 'Ticked on a dish, the pack adds {p} to the dish price, then asks for one choice at each step.',
      packRuleFree: 'Ticked on a dish, the pack asks for one choice at each step, at no extra price.',
      packStepsTitle: 'Steps',
      packStepsHelp: 'Each step asks for exactly one choice, required, among menu items. The chosen item goes to its own station and leaves its own stock, without its own options.',
      packStep: 'Step {n}', packStepName: 'Step name', packStepPh: 'E.g. Hot drink',
      packStepRule: 'One choice, required', packStepAdd: 'Add a step', packStepMax: '{n} steps at most',
      packStepDelete: 'Delete the step',
      packChoices: '{n} choices', packChoices1: '{n} choice', packChoices0: 'No choice',
      packChoiceRemove: 'Remove', packStepEmpty: 'No item picked yet.', packPick: 'Add a menu item',
      packNameRequired: 'Give the pack a name.', packStepsRequired: 'Add at least one step.',
      packStepNameRequired: 'Give this step a name.', packStepChoiceRequired: 'Pick at least one menu item.',
      packItemHelp: 'Turn a pack on to offer it with this dish. A pack is created once, in the Packs card, under the options.',
      packItemNone: 'No pack yet. Create one in the Packs card, under the options.',
      packOnDish: 'Pack {names}', packOnDishMany: 'Packs {names}', packWord: 'Pack', packCurrency: 'MAD',
    },
    ar: {
      packsTitle: 'الباكات', packNew: 'باك جديد', packsEmptyTitle: 'لا يوجد أي باك',
      packsEmptyDesc: 'يضيف الباك قائمة إلى الطبق: ثمن إضافي، ثم اختيار واحد في كل مرحلة.',
      packSteps: '{n} مراحل', packSteps1: 'مرحلة واحدة', packSteps0: 'بدون مراحل',
      packUsedBy: 'على {n} أطباق', packUsedBy1: 'على طبق واحد', packUsedBy0: 'غير مفعّل على أي طبق بعد',
      packIncomplete: 'غير مكتمل', packEdit: 'تعديل',
      packDeleteConfirm: 'حذف الباك « {name} » ؟',
      packDeleteDesc: 'تُحذف مراحله معه، ويُزال من الأطباق التي تقترحه.',
      packNewTitle: 'باك جديد', packEditTitle: 'تعديل الباك',
      packName: 'اسم الباك', packNamePh: 'مثال: برانش', packPrice: 'ثمن الباك',
      packRule: 'عند تفعيله على طبق، يضيف الباك {p} إلى ثمن الطبق، ثم يطلب اختياراً واحداً في كل مرحلة.',
      packRuleFree: 'عند تفعيله على طبق، يطلب الباك اختياراً واحداً في كل مرحلة، بدون ثمن إضافي.',
      packStepsTitle: 'المراحل',
      packStepsHelp: 'كل مرحلة تطلب اختياراً واحداً إلزامياً من بين أصناف القائمة. يُرسل الصنف المختار إلى محطته ويُخصم من مخزونه، بدون خياراته الخاصة.',
      packStep: 'المرحلة {n}', packStepName: 'اسم المرحلة', packStepPh: 'مثال: مشروب ساخن',
      packStepRule: 'اختيار واحد، إلزامي', packStepAdd: 'إضافة مرحلة', packStepMax: '{n} مراحل على الأكثر',
      packStepDelete: 'حذف المرحلة',
      packChoices: '{n} اختيارات', packChoices1: 'اختيار واحد', packChoices0: 'لا يوجد اختيار',
      packChoiceRemove: 'إزالة', packStepEmpty: 'لم يتم اختيار أي صنف بعد.', packPick: 'إضافة صنف من القائمة',
      packNameRequired: 'أعطِ الباك اسماً.', packStepsRequired: 'أضف مرحلة واحدة على الأقل.',
      packStepNameRequired: 'أعطِ هذه المرحلة اسماً.', packStepChoiceRequired: 'اختر صنفاً واحداً على الأقل من القائمة.',
      packItemHelp: 'فعّل باكاً لاقتراحه مع هذا الطبق. يُنشأ الباك مرة واحدة، في بطاقة الباكات تحت الخيارات.',
      packItemNone: 'لا يوجد أي باك بعد. أنشئ واحداً في بطاقة الباكات تحت الخيارات.',
      packOnDish: 'باك {names}', packOnDishMany: 'باكات {names}', packWord: 'باك', packCurrency: 'MAD',
    },
  };

  parts.packs = function (ctx) {
    const { esc, t, cash, K, S, D, modal, confirm, render, sb, ib, itSvg, recipeStyle, itemStyle, groupStyle } = ctx;
    const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
    /* Les libellés des packs ici ; ceux que la carte a déjà (Enregistrer, Monter…) viennent du noyau. */
    const ui = (key, p) => {
      const l = ctx.lang(), dict = STR[l] || STR.fr;
      let k = key;
      if (p && typeof p.n === 'number') { if (p.n === 0 && (dict[key + '0'] || STR.fr[key + '0'])) k = key + '0'; else if (p.n === 1 && (dict[key + '1'] || STR.fr[key + '1'])) k = key + '1'; }
      const s = dict[k] || STR.fr[k];
      if (s == null) return ctx.ui(key, p);
      return Object.entries(p || {}).reduce((out, [a, b]) => out.split('{' + a + '}').join(String(b)), s);
    };
    const lib = () => (D() && Array.isArray(D().opts) ? D().opts : []);
    const packs = () => lib().filter((g) => g && g.pack === true);
    const byId = (id) => lib().find((g) => g && String(g.id) === String(id)) || null;
    /* Les étapes d'un pack, dans son ordre (même lecture que packStepsOf de la règle). */
    const stepsOf = (p) => (Array.isArray(p && p.steps) ? p.steps : []).map(byId).filter((s) => s && s.pack !== true && String(s.packOf) === String(p.id)).slice(0, STEPS_MAX);
    const dishes = (p) => (D().items || []).filter((x) => x && !x.archived && Array.isArray(x.packs) && x.packs.includes(p.id));
    const complete = (p) => { const s = stepsOf(p); return s.length > 0 && s.length === new Set((p.steps || []).slice(0, STEPS_MAX)).size && s.every((g) => (g.choices || []).some((c) => c && c.id)); };
    const stepLine = (p) => { const s = stepsOf(p); return s.length ? `${ui('packSteps', { n: s.length })} · ${s.map((g) => t(g.name)).join(', ')}` : ui('packSteps', { n: 0 }); };
    const items = () => (D().items || []).filter((x) => x && x.id && x.name && !x.archived && !x.formula);
    const optionItems = () => window.KiwiMenuWorkspaceParts?.optionItems;

    /* ── La carte « Packs », sous les options ── */
    function line(p) {
      const name = t(p.name), n = dishes(p).length;
      return `<div class="st-line" data-rmw-pack="${esc(p.id)}"><div><div class="rmw-line-t"><b>${esc(name)}</b>${p.price > 0 ? K().badge('neutral', '+' + cash(p.price)) : ''}${complete(p) ? '' : K().badge('warn', ui('packIncomplete'))}</div><small>${esc(stepLine(p))}</small><small>${esc(ui('packUsedBy', { n }))}</small></div><div class="st-acts">${sb('rmw-pack-edit', 'edit', ui('packEdit'), p.id)}${ib('rmw-pack-delete', 'delete', `${ui('delete')}: ${name}`, p.id)}</div></div>`;
    }
    function card() {
      packStyle();
      const list = packs();
      if (!list.length) return '';   // aucun pack : pas de carte ; « Nouveau pack » vit dans la carte des options (addButton)
      return K().card(ui('packsTitle'), `<div class="st-acts">${sb('rmw-pack-add', 'add', ui('packNew'))}</div>`, list.map(line).join('') || K().empty('layers', ui('packsEmptyTitle'), ui('packsEmptyDesc')), 'data-rmw-packs');
    }

    /* ── L'éditeur de pack : même feuille que l'éditeur de groupe d'options ── */
    const choiceRow = (c) => {
      if (!c) return '';
      const item = (D().items || []).find((x) => x && x.id === c.itemId), name = c.name || (item && item.name) || '';
      return `<div class="rmw-st-choice rmw-pk-choice" data-choice data-id="${esc(c.id || '')}" data-item="${esc(c.itemId || '')}" data-name="${esc(name)}"><span class="rmw-st-name"><b>${esc(t(name))}</b>${c.itemId ? optionItems()?.hint(c.itemId) || '' : ''}</span><button type="button" class="rmw-rx-del" data-choice-del aria-label="${esc(ui('packChoiceRemove'))}: ${esc(t(name))}" title="${esc(ui('packChoiceRemove'))}">${itSvg('close')}</button></div>`;
    };
    const stepCard = (s) => `<div class="rmw-st is-open rmw-pk-step" data-step data-id="${esc(s ? s.id : '')}">
      <div class="rmw-st-head"><span class="rmw-st-kicker" data-step-kicker></span>
        <div class="rmw-st-acts"><span class="rmw-st-sum" data-step-sum></span><button type="button" class="rmw-st-btn" data-step-up aria-label="${esc(ui('moveUp'))}">${itSvg('up')}</button><button type="button" class="rmw-st-btn" data-step-down aria-label="${esc(ui('moveDown'))}">${itSvg('down')}</button><button type="button" class="rmw-st-btn danger" data-step-del aria-label="${esc(ui('packStepDelete'))}" title="${esc(ui('packStepDelete'))}">${itSvg('del')}</button></div>
        <input class="rmw-st-title" data-step-name value="${esc(s ? s.name : '')}" placeholder="${esc(ui('packStepPh'))}" aria-label="${esc(ui('packStepName'))}" autocomplete="off"/>
        <p class="rmw-st-rule rmw-pk-rule">${esc(ui('packStepRule'))}</p>
        <p class="rmw-it-err rmw-st-err" data-step-err aria-live="polite" hidden></p></div>
      <div class="rmw-st-body"><div class="rmw-st-list" data-choices data-empty="${esc(ui('packStepEmpty'))}">${s ? (s.choices || []).map(choiceRow).join('') : ''}</div><div class="rmw-pk-add"><button data-activation=write class="rmw-rx-add" type="button" data-choice-add>${itSvg('add')}<span>${esc(ui('packPick'))}</span></button></div></div>
    </div>`;

    function open(p) {
      recipeStyle(); itemStyle(); groupStyle(); packStyle();
      const m = modal({ title: p ? ui('packEditTitle') : ui('packNewTitle'), width: 680, body: `<div class="rmw-og rmw-pk">
        <section class="rmw-rx-sec">
          <div class="rmw-og-grid">
            <label class="rmw-it-f"><span>${esc(ui('packName'))}</span><input class="rmw-rx-in" data-name value="${esc(p ? p.name : '')}" placeholder="${esc(ui('packNamePh'))}" autocomplete="off"/><em class="rmw-it-err" data-pk-err="name" hidden></em></label>
            <label class="rmw-it-f"><span>${esc(ui('packPrice'))}</span><span class="rmw-rx-suffix"><input class="rmw-rx-in" type="number" min="0" step="0.01" inputmode="decimal" data-pk-price value="${p && p.price > 0 ? p.price : ''}" placeholder="0"/><i>${esc(ui('packCurrency'))}</i></span></label>
          </div>
          <p class="rmw-og-rule" data-pk-rule aria-live="polite"></p>
        </section>
        <section class="rmw-rx-sec">
          <div class="rmw-rx-sec-head"><div><h4>${esc(ui('packStepsTitle'))}</h4><p>${esc(ui('packStepsHelp'))}</p></div></div>
          <div class="rmw-pk-steps" data-steps>${(p ? stepsOf(p) : [null]).map(stepCard).join('')}</div>
          <em class="rmw-it-err rmw-og-choices-err" data-pk-err="steps" hidden></em>
          <button data-activation=write class="rmw-rx-add rmw-pk-stepadd" type="button" data-step-add>${itSvg('add')}<span>${esc(ui('packStepAdd'))}</span></button>
        </section>
      </div>`, foot: `<button class="kb ghost" data-cancel>${esc(ui('cancelBtn'))}</button><button data-activation=write class="eq-cta-gradient" data-save>${esc(ui('saveBtn'))}</button>` });
      if (!m || !m.el) return;
      m.el.classList.add('rmw-recipe-modal', 'rmw-og-modal', 'rmw-pk-modal');
      const nameEl = $('[data-name]', m.el), priceEl = $('[data-pk-price]', m.el), stepsEl = $('[data-steps]', m.el), addStep = $('[data-step-add]', m.el);
      const priceV = () => Math.max(0, +priceEl.value || 0);
      const rule = () => { const v = priceV(); $('[data-pk-rule]', m.el).textContent = v ? ui('packRule', { p: cash(v) }) : ui('packRuleFree'); };
      const setErr = (el, msg) => { if (!el) return; el.textContent = msg || ''; el.hidden = !msg; };
      const cards = () => $$('[data-step]', stepsEl);
      /* Le numéro, le compte de choix et les flèches suivent chaque changement de la liste. */
      const refresh = () => {
        const all = cards();
        all.forEach((c, i) => {
          $('[data-step-kicker]', c).textContent = ui('packStep', { n: i + 1 });
          const n = $$('[data-choice]', c).length;
          $('[data-step-sum]', c).textContent = ui('packChoices', { n });
          $('[data-step-up]', c).disabled = i === 0; $('[data-step-down]', c).disabled = i === all.length - 1;
          if (n) setErr($('[data-step-err]', c), $('[data-step-name]', c).value.trim() ? '' : $('[data-step-err]', c).textContent);
        });
        addStep.disabled = all.length >= STEPS_MAX; addStep.title = all.length >= STEPS_MAX ? ui('packStepMax', { n: STEPS_MAX }) : '';
        if (all.length) setErr($('[data-pk-err="steps"]', m.el), '');
      };
      /* « Choisir dans la carte » (assets/menu-option-stock.js) : un pack ne prend que des articles, pas de texte libre. */
      const mountStep = (c) => {
        const wrap = $('[data-choices]', c), addBtn = $('[data-choice-add]', c), oi = optionItems();
        if (oi && oi.mount) {
          oi.mount({ addBtn, wrap, row: choiceRow, onAdd: () => { setErr($('[data-step-err]', c), ''); refresh(); } });
          addBtn.remove();   // un pack ne prend que des articles : pas de « Écrire un choix »
        } else {
          /* Sans le module des articles : une simple liste de la carte. */
          const sel = document.createElement('select');
          sel.className = 'rmw-rx-unit'; sel.setAttribute('aria-label', ui('packPick'));
          sel.innerHTML = `<option value="">${esc(ui('packPick'))}</option>` + items().map((x) => `<option value="${esc(x.id)}">${esc(t(x.name))}</option>`).join('');
          sel.onchange = () => { const x = items().find((i) => i.id === sel.value); sel.value = ''; if (!x || $$('[data-choice]', wrap).some((r) => r.dataset.item === x.id)) return; wrap.insertAdjacentHTML('beforeend', choiceRow({ id: '', name: String(x.name).slice(0, 60), itemId: x.id })); refresh(); };
          addBtn.replaceWith(sel);
        }
        if (typeof MutationObserver === 'function') new MutationObserver(refresh).observe(wrap, { childList: true });
      };
      cards().forEach(mountStep);
      rule(); refresh();
      addStep.onclick = () => {
        if (cards().length >= STEPS_MAX) return;
        stepsEl.insertAdjacentHTML('beforeend', stepCard(null));
        const c = cards().at(-1); mountStep(c); refresh(); $('[data-step-name]', c).focus();
      };
      m.el.addEventListener('input', (e) => {
        if (e.target === priceEl) rule();
        if (e.target === nameEl && nameEl.value.trim()) { setErr($('[data-pk-err="name"]', m.el), ''); nameEl.removeAttribute('aria-invalid'); }
        if (e.target.matches('[data-step-name]') && e.target.value.trim()) { e.target.removeAttribute('aria-invalid'); const c = e.target.closest('[data-step]'); if ($$('[data-choice]', c).length) setErr($('[data-step-err]', c), ''); }
      });
      stepsEl.addEventListener('click', (e) => {
        const c = e.target.closest('[data-step]'); if (!c) return;
        const del = e.target.closest('[data-choice-del]');
        if (del) { const row = del.closest('[data-choice]'), next = row.nextElementSibling || row.previousElementSibling; row.remove(); refresh(); ($('[data-choice-del]', next || c) || $('[data-choice-pick]', c) || $('[data-step-name]', c)).focus(); return; }
        if (e.target.closest('[data-step-up]')) { const prev = c.previousElementSibling; if (prev) stepsEl.insertBefore(c, prev); refresh(); $('[data-step-up]', c).disabled ? $('[data-step-down]', c).focus() : $('[data-step-up]', c).focus(); return; }
        if (e.target.closest('[data-step-down]')) { const next = c.nextElementSibling; if (next) stepsEl.insertBefore(next, c); refresh(); $('[data-step-down]', c).disabled ? $('[data-step-up]', c).focus() : $('[data-step-down]', c).focus(); return; }
        if (e.target.closest('[data-step-del]')) { const next = c.nextElementSibling || c.previousElementSibling; c.remove(); refresh(); (next ? $('[data-step-name]', next) : addStep).focus(); }
      });
      $('[data-cancel]', m.el).onclick = m.close;
      $('[data-save]', m.el).onclick = () => {
        const name = nameEl.value.trim();
        const steps = cards().map((c) => ({ el: c, id: c.dataset.id, name: $('[data-step-name]', c).value.trim(), choices: $$('[data-choice]', c).map((r) => ({ id: r.dataset.id, itemId: r.dataset.item, name: r.dataset.name })).filter((x) => x.itemId) }));
        let first = null;
        setErr($('[data-pk-err="name"]', m.el), name ? '' : ui('packNameRequired'));
        if (!name) { nameEl.setAttribute('aria-invalid', 'true'); first = nameEl; }
        setErr($('[data-pk-err="steps"]', m.el), steps.length ? '' : ui('packStepsRequired'));
        if (!steps.length) first = first || addStep;
        steps.forEach((s) => {
          const input = $('[data-step-name]', s.el), msg = !s.name ? ui('packStepNameRequired') : !s.choices.length ? ui('packStepChoiceRequired') : '';
          setErr($('[data-step-err]', s.el), msg);
          if (!s.name) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
          if (msg) first = first || (!s.name ? input : ($('[data-choice-pick]', s.el) || input));
        });
        if (first) { first.scrollIntoView?.({ block: 'center' }); first.focus(); return; }
        save(p, name, priceV(), steps);
        m.close(); render();
      };
      setTimeout(() => { if (!p) nameEl.focus(); }, 60);
    }

    /* L'écriture, par les fonctions du store (ids par nid, une publication comme pour une option). */
    function save(p, name, price, steps) {
      const store = S(), last = () => lib().at(-1)?.id;
      let pid = p && byId(p.id) ? p.id : null;
      if (!pid) { store.addOptGroup(name); pid = last(); store.updateOptGroup(pid, { pack: true, price, steps: [] }); }
      else store.updateOptGroup(pid, { name, price });
      /* Le pack n'a qu'un choix, la case « je prends le pack » : il porte son nom. */
      const own = (byId(pid)?.choices || []).filter((c) => c && c.id);
      if (own.length) { store.updateOptChoice(pid, own[0].id, { name }); own.slice(1).forEach((c) => store.deleteOptChoice(pid, c.id)); }
      else store.addOptChoice(pid, name, 0);
      const keep = [];
      steps.forEach((s) => {
        let sid = s.id && byId(s.id) && String(byId(s.id).packOf) === String(pid) ? s.id : null;
        if (!sid) { store.addOptGroup(s.name); sid = last(); store.updateOptGroup(sid, { packOf: pid }); }
        else store.updateOptGroup(sid, { name: s.name });
        const had = byId(sid)?.choices || [];
        had.filter((c) => c && !s.choices.some((x) => x.id && x.id === c.id)).forEach((c) => store.deleteOptChoice(sid, c.id));
        s.choices.filter((x) => !x.id || !had.some((c) => c && c.id === x.id)).forEach((x) => store.addOptChoice(sid, x.name, 0, '', x.itemId));
        /* L'ordre de l'éditeur : les choix déjà là par leur id, les nouveaux par leur article. */
        const now = byId(sid)?.choices || [];
        const key = (x) => x.id || now.find((c) => c && c.itemId === x.itemId && !s.choices.some((y) => y.id === c.id))?.id || '';
        store.orderOptChoices?.(sid, s.choices.map(key).filter(Boolean));
        keep.push(sid);
      });
      /* Une étape retirée de l'éditeur est supprimée (et quitte la liste du pack). */
      lib().filter((g) => g && String(g.packOf) === String(pid) && !keep.includes(g.id)).map((g) => g.id).forEach((id) => store.deleteOptGroup(id));
      store.updateOptGroup(pid, { steps: keep });
      return pid;
    }

    function remove(p) {
      const n = dishes(p).length;
      confirm(ui('packDeleteConfirm', { name: p.name }), () => S().deleteOptGroup(p.id), ui('packDeleteDesc') + (n ? ' ' + ui('packUsedBy', { n }) + '.' : ''));
    }

    /* ── La fiche du plat : un interrupteur par pack, comme les options ── */
    function itemSection(x) {
      packStyle();
      const list = packs();
      const on = Array.isArray(x && x.packs) ? x.packs.map(String) : [];
      const sw = (p) => `<label class="rmw-it-tg"><span class="rmw-it-tg-txt"><b>${esc(t(p.name))}${p.price > 0 ? ` <bdi>+${esc(cash(p.price))}</bdi>` : ''}</b><small>${esc(stepLine(p))}${complete(p) ? '' : ' · ' + esc(ui('packIncomplete'))}</small></span><input type="checkbox" role="switch" data-pack="${esc(p.id)}"${on.includes(String(p.id)) ? ' checked' : ''}/><span class="rmw-it-sw" aria-hidden="true"></span></label>`;
      return `<section class="rmw-rx-sec rmw-pk-sec" data-pack-sec><div class="rmw-rx-sec-head"><div><h4>${esc(ui('packsTitle'))}</h4><p>${esc(ui('packItemHelp'))}</p></div></div>${list.length ? `<div class="rmw-it-tgs rmw-pk-tgs">${list.map(sw).join('')}</div>` : `<p class="rmw-rx-hint">${esc(ui('packItemNone'))}</p>`}</section>`;
    }
    /* Ce que l'enregistrement du plat écrit. Un plat à formule ne propose jamais de pack. */
    function itemPatch(root) {
      const sec = root && root.querySelector('[data-pack-sec]');
      if (!sec) return {};
      const formula = !!root.querySelector('[data-is-formula]')?.checked;
      return { packs: formula ? [] : $$('[data-pack]:checked', sec).map((e) => e.dataset.pack) };
    }
    /* La ligne du plat dans la carte : « Pack Brunch it ». */
    function addButton() { return sb('rmw-pack-add', 'add', ui('packNew')); }
    function cardMeta(x) {
      const names = (Array.isArray(x && x.packs) ? x.packs : []).map(byId).filter((p) => p && p.pack === true).map((p) => t(p.name));
      return names.length ? esc(ui(names.length > 1 ? 'packOnDishMany' : 'packOnDish', { names: names.join(', ') })) : '';
    }
    /* L'onglet Traductions : le pack, puis ses étapes. Les choix d'une étape sont des
       articles de la carte, déjà traduits avec les articles ; la case du pack porte son nom. */
    function i18nRows(d, { rows, row, section }) {
      const list = (d.opts || []).filter((g) => g && g.pack === true);
      if (!list.length) return;
      section(ui('packsTitle'));
      list.forEach((p) => { rows.push(row('opt', p.id, '', p, ui('packWord'))); stepsOf(p).forEach((s) => rows.push(row('opt', s.id, '', s, '↳'))); });
    }
    function handlers(H) {
      if (!H) return;
      H['rmw-pack-add'] = () => open(null);
      H['rmw-pack-edit'] = (_e, id) => { const p = byId(id); if (p && p.pack === true) open(p); };
      H['rmw-pack-delete'] = (_e, id) => { const p = byId(id); if (p && p.pack === true) remove(p); };
    }
    function packStyle() {
      if (document.getElementById('rmw-pk-css')) return;
      const s = document.createElement('style');
      s.id = 'rmw-pk-css';
      s.textContent = `
.rmw-pk-steps{display:grid;gap:10px}
.rmw-pk-step .rmw-st-head{grid-template-columns:minmax(0,1fr) auto}
.rmw-pk-step input.rmw-st-title{grid-column:1;width:100%;height:30px;padding:0!important;border:0!important;border-radius:0!important;background:transparent!important;box-shadow:none!important;color:var(--ink);font:650 16px var(--sans)}
.rmw-pk-step input.rmw-st-title:focus{outline:0;box-shadow:0 1px 0 var(--atlas)!important}
.rmw-pk-step .rmw-st-btn:disabled{opacity:.28;pointer-events:none}
.rmw-pk-rule{margin:0}
.rmw-st-choice.rmw-pk-choice{grid-template-columns:minmax(0,1fr) 32px}
.rmw-st-choice.rmw-pk-choice .rmw-rx-del{grid-column:auto;grid-row:auto}
.rmw-pk-choice .rmw-st-name{gap:3px}
.rmw-pk-choice .rmw-rx-del svg{width:16px;height:16px;fill:currentColor}
.rmw-pk-choice .rmw-rx-del:hover{color:#cb5238;background:color-mix(in srgb,#cb5238 9%,transparent)}
.rmw-pk-step [data-choices]:empty::before{content:attr(data-empty);display:block;padding:12px 14px;font-size:12px;color:var(--n-500)}
.rmw-pk-add{padding:12px 14px}
.rmw-pk-add .rmw-og-adds{margin-top:0}
.rmw-pk-add select{width:100%}
.rmw-pk-stepadd{margin-top:12px}
.rmw-pk-stepadd:disabled{opacity:.45;cursor:default}
.rmw-pk .rmw-st-err[hidden]{display:none}
.rmw-pk-tgs{border-top:0}
.rmw-pk-tgs .rmw-it-tg:first-child{padding-top:0}
.rmw-pk-tgs bdi{font-weight:500;color:var(--atlas)}
.rmw-it:has([data-is-formula]:checked) [data-pack-sec]{display:none}
`;
      document.head.appendChild(s);
    }
    return { card, addButton, open, save, remove, itemSection, itemPatch, cardMeta, i18nRows, handlers };
  };
})();
