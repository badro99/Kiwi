/* Owner: dashboard kpi picker. Exports: Kiwi.kpiPicker.open.
 * Reads window: Kiwi (drawer, toast), passed in by the caller.
 *
 * « Personnaliser les indicateurs » (30 nov. 2026). L'ancien sélecteur
 * numérotait les tuiles dans l'ordre des clics : retirer la n° 2 renumérotait
 * toutes les autres, changer d'ordre voulait dire tout décocher, la sixième
 * tuile choisie bloquait la septième par un toast, les six choisies étaient
 * éparpillées dans la grille et « Réinitialiser » enregistrait et fermait
 * d'un coup. Ici :
 *   - une rangée « Sur votre accueil » reste en haut : les cinq emplacements,
 *     dans l'ordre de la bande ;
 *   - retirer laisse l'emplacement LIBRE, les autres ne bougent pas, et
 *     l'indicateur suivant vient s'y mettre ;
 *   - rangée pleine, toucher un nouvel indicateur puis celui qu'il remplace
 *     (ou l'inverse) fait l'échange en deux gestes ;
 *   - l'ordre se change en glissant un emplacement sur un autre, ou en
 *     touchant deux emplacements, ou au clavier (flèches) ;
 *   - « Par défaut » remet la sélection d'origine dans la rangée sans rien
 *     enregistrer ; seul « Enregistrer » écrit.
 * kpi.js (openKpiCustomizer) calcule les chiffres et le HTML des tuiles ;
 * ce module ne fait que l'interaction. */
(function () {
  'use strict';
  const K = window.Kiwi;
  if (!K || K.kpiPicker) return;

  const T = {
    fr: {
      strip: 'Sur votre accueil', list: 'Tous les indicateurs', free: 'Libre',
      fill: (n) => `Touchez un indicateur ci-dessous pour remplir l’emplacement ${n}.`,
      full: 'Pour changer, touchez un indicateur ci-dessous puis celui qu’il remplace. Glissez un emplacement pour changer l’ordre.',
      pending: (x) => `« ${x} » prend la place de quel indicateur ? Touchez-le.`,
      slot: (x) => `Touchez un indicateur pour remplacer « ${x} », ou un autre emplacement pour les échanger.`,
      slotFree: (n) => `Touchez un indicateur pour l’emplacement ${n}.`,
      cancel: 'Annuler', defaults: 'Par défaut', save: 'Enregistrer',
      more: (n) => (n === 1 ? 'Encore 1 à choisir' : `Encore ${n} à choisir`),
      remove: (x) => `Retirer ${x}`,
      slotAria: (i, x) => (x ? `Emplacement ${i} : ${x}. Flèches pour déplacer.` : `Emplacement ${i} libre`),
      empty: 'Rien sur la période',
    },
    en: {
      strip: 'On your home', list: 'All indicators', free: 'Free',
      fill: (n) => `Tap an indicator below to fill spot ${n}.`,
      full: 'To change, tap an indicator below, then the one it replaces. Drag a spot to change the order.',
      pending: (x) => `Which indicator should “${x}” replace? Tap it.`,
      slot: (x) => `Tap an indicator to replace “${x}”, or another spot to swap them.`,
      slotFree: (n) => `Tap an indicator for spot ${n}.`,
      cancel: 'Cancel', defaults: 'Default', save: 'Save',
      more: (n) => (n === 1 ? '1 more to choose' : `${n} more to choose`),
      remove: (x) => `Remove ${x}`,
      slotAria: (i, x) => (x ? `Spot ${i}: ${x}. Arrow keys to move.` : `Spot ${i} free`),
      empty: 'Nothing in this period',
    },
    ar: {
      strip: 'على صفحتك الرئيسية', list: 'كل المؤشرات', free: 'فارغة',
      fill: (n) => `اختر مؤشرًا من القائمة لملء الخانة ${n}.`,
      full: 'للتغيير، اختر مؤشرًا من القائمة ثم المؤشر الذي سيأخذ مكانه. اسحب خانة لتغيير الترتيب.',
      pending: (x) => `«${x}» سيأخذ مكان أيّ مؤشر؟ اختره.`,
      slot: (x) => `اختر مؤشرًا ليأخذ مكان «${x}»، أو خانة أخرى لتبديل مكانهما.`,
      slotFree: (n) => `اختر مؤشرًا للخانة ${n}.`,
      cancel: 'إلغاء', defaults: 'الافتراضي', save: 'حفظ',
      more: (n) => (n === 1 ? 'بقي مؤشر واحد' : n === 2 ? 'بقي مؤشران' : `بقيت ${n} مؤشرات`),
      remove: (x) => `إزالة ${x}`,
      slotAria: (i, x) => (x ? `الخانة ${i}: ${x}. الأسهم للنقل.` : `الخانة ${i} فارغة`),
      empty: 'لا شيء في هذه الفترة',
    },
  };

  const CLOSE = '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="m256-200-56-56 224-224-224-224 56-56 224 224 224-224 56 56-224 224 224 224-56 56-224-224-224 224Z"/></svg>';
  const GRIP = '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M360-160q-33 0-56.5-23.5T280-240q0-33 23.5-56.5T360-320q33 0 56.5 23.5T440-240q0 33-23.5 56.5T360-160Zm240 0q-33 0-56.5-23.5T520-240q0-33 23.5-56.5T600-320q33 0 56.5 23.5T680-240q0 33-23.5 56.5T600-160ZM360-400q-33 0-56.5-23.5T280-480q0-33 23.5-56.5T360-560q33 0 56.5 23.5T440-480q0 33-23.5 56.5T360-400Zm240 0q-33 0-56.5-23.5T520-480q0-33 23.5-56.5T600-560q33 0 56.5 23.5T680-480q0 33-23.5 56.5T600-400ZM360-640q-33 0-56.5-23.5T280-720q0-33 23.5-56.5T360-800q33 0 56.5 23.5T440-720q0 33-23.5 56.5T360-640Zm240 0q-33 0-56.5-23.5T520-720q0-33 23.5-56.5T600-800q33 0 56.5 23.5T680-720q0 33-23.5 56.5T600-640Z"/></svg>';

  const CSS = `
  .kq-head { position: sticky; top: 0; z-index: 3; margin: -4px -2px 16px; padding: 4px 2px 14px;
    background: var(--kq-bg, var(--surface)); box-shadow: 0 10px 14px -14px rgba(10,15,13,0.35); }
  .kq-title { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin: 0 0 10px;
    font-size: 11px; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; color: var(--n-600); }
  .kq-title b { font-variant-numeric: tabular-nums; color: var(--n-500); font-weight: 600; letter-spacing: 0; }
  .kq-title b.full { color: var(--atlas); }
  .kq-slots { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; }
  .kq-slot { grid-column: span 2; }
  .kq-slot:nth-last-child(-n+2) { grid-column: span 3; } /* cinq : trois, puis deux plus larges */
  .kq-slot { position: relative; display: flex; align-items: center; gap: 6px; min-height: 48px; padding: 8px 6px 8px 8px;
    border-radius: 10px; border: 1px solid var(--riad); background: linear-gradient(155deg, var(--atlas), var(--riad));
    color: #fff; font: inherit; text-align: start; cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none;
    transition: transform 180ms cubic-bezier(0.34,1.45,0.5,1), box-shadow 180ms ease, opacity 150ms ease; }
  .kq-slot .b { flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; align-self: stretch; padding: 0;
    border: 0; background: transparent; color: inherit; font: inherit; text-align: start; cursor: inherit; }
  .kq-slot .b:focus-visible { outline: 2px solid #7DF2B0; outline-offset: 4px; border-radius: 6px; }
  .kq-slot.free .b:focus-visible { outline-color: var(--atlas); }
  .kq-slot .n { flex: none; width: 18px; height: 18px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
    background: rgba(255,255,255,0.16); color: #7DF2B0; font-size: 10.5px; font-weight: 700; font-variant-numeric: tabular-nums; }
  .kq-slot .t { flex: 1; min-width: 0; font-size: 11.5px; font-weight: 600; line-height: 1.2;
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .kq-slot .g { flex: none; width: 14px; height: 14px; opacity: 0.45; }
  .kq-slot .x { flex: none; width: 26px; height: 26px; margin: -4px -2px -4px 0; border: 0; border-radius: 7px; padding: 5px;
    background: transparent; color: rgba(255,255,255,0.7); cursor: pointer; display: flex; }
  .kq-slot .x:hover, .kq-slot .x:focus-visible { background: rgba(255,255,255,0.16); color: #fff; }
  .kq-slot .x svg, .kq-slot .g svg { width: 100%; height: 100%; display: block; }
  .kq-slot.free { background: transparent; border: 1.5px dashed var(--n-300); color: var(--n-500); cursor: pointer; }
  .kq-slot.free .n { background: var(--n-100); color: var(--n-500); }
  .kq-slot.free .t { font-weight: 500; }
  .kq-slot.on { box-shadow: 0 0 0 2px var(--surface, #fff), 0 0 0 4px #7DF2B0; transform: translateY(-2px); }
  .kq-slot.free.on { border-color: var(--atlas); color: var(--atlas); box-shadow: none; }
  .kq-slots.ask .kq-slot:not(.on) { animation: kq-ask 1.4s ease-in-out infinite; }
  @keyframes kq-ask { 50% { box-shadow: 0 0 0 3px rgba(125,242,176,0.55); } }
  .kq-slot.drag { z-index: 5; cursor: grabbing; pointer-events: none; opacity: 0.92;
    box-shadow: 0 16px 30px -12px rgba(5,59,44,0.55); transition: none; }
  .kq-slot.drop { box-shadow: 0 0 0 2px #7DF2B0; }
  .kq-slot.just { animation: kq-just 700ms ease-out; }
  @keyframes kq-just { 0% { box-shadow: 0 0 0 0 rgba(125,242,176,0.9); } 100% { box-shadow: 0 0 0 10px rgba(125,242,176,0); } }
  .kq-hint { display: flex; align-items: center; gap: 10px; margin: 10px 0 0; min-height: 2.6em;
    font-size: 12.5px; line-height: 1.4; color: var(--n-600); }
  .kq-hint span { flex: 1; }
  .kq-hint button { flex: none; border: 1px solid var(--n-300); background: transparent; color: var(--ink); font: inherit;
    font-size: 12px; font-weight: 600; border-radius: 999px; padding: 5px 12px; cursor: pointer; }
  .kq-list { font-size: 11px; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; color: var(--n-500); margin: 0 0 10px; }
  .kpi-pick.pend { outline: 2px dashed var(--atlas); outline-offset: 3px; transform: translateY(-2px); }
  .kpi-pick .d.empty { color: var(--n-500); font-weight: 400; }
  .kpi-pick.sel .d.empty { color: rgba(255,255,255,0.6); }
  @media (max-width: 560px) {
    .kq-slots { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .kq-slot, .kq-slot:nth-last-child(-n+2) { grid-column: auto; }
    .kq-slot:last-child:nth-child(odd) { grid-column: 1 / -1; }
    .kq-slot .g { display: none; }
    .kq .kpi-pick { padding: 14px; }
    .kq .kpi-pick .v { font-size: 21px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .kq-slot { transition: none; }
    .kq-slots.ask .kq-slot:not(.on), .kq-slot.just { animation: none; }
  }`;

  function injectCss() {
    if (document.getElementById('kiwi-kpi-picker-css')) return;
    const s = document.createElement('style');
    s.id = 'kiwi-kpi-picker-css';
    s.textContent = CSS;
    document.head.appendChild(s);
  }
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

  /* opts: { Kiwi, lang, max, title, subtitle, items: [{ key, label, html }],
   *         selected: [key], defaults: [key], saveLabel, onSave(keys), onDefaults() } */
  function open(opts) {
    const Kiwi = opts.Kiwi || K;
    if (!Kiwi || !Kiwi.drawer) return null;
    /* L'accueil qui montre la rangée à sa façon dit ici ce qu'il sait montrer (assets/sky/figures.js) ; sans réponse, rien ne change. */
    const said = { opts }; document.dispatchEvent(new CustomEvent('kiwi:kpi-picker', { detail: said })); opts = said.opts;
    injectCss();
    const L = T[opts.lang] || T.fr;
    const max = opts.max || 5;
    const items = opts.items || [];
    const has = new Set(items.map((it) => it.key));
    const label = (k) => (items.find((it) => it.key === k) || {}).label || k;
    const fit = (keys) => {
      const out = Array(max).fill(null);
      (keys || []).filter((k) => has.has(k)).slice(0, max).forEach((k, i) => { out[i] = k; });
      return out;
    };
    let slots = fit(opts.selected);
    const defaults = fit(opts.defaults);
    /* active : { slot: i } (un emplacement attend un indicateur ou un autre
       emplacement) ou { card: key } (un indicateur attend sa place). */
    let active = null;
    let just = -1;

    const res = Kiwi.drawer({
      title: opts.title || '',
      subtitle: opts.subtitle || '',
      width: 540,
      body: `<div class="kc kq">
        <div class="kq-head"><div class="kq-title"><span>${esc(L.strip)}</span><b data-kp-count></b></div>
          <div class="kq-slots" role="list" aria-label="${esc(L.strip)}"></div>
          <div class="kq-hint" aria-live="polite"></div></div>
        <div class="kq-list">${esc(L.list)}</div>
        <div class="kc-grid">${items.map((it) => it.html).join('')}</div></div>`,
      foot: `<button class="kb ghost" data-kc-reset type="button">${esc(L.defaults)}</button>
             <button data-activation=write class="kb atlas" data-kc-save type="button" style="flex:1; justify-content:center;"></button>`,
    });
    const root = res.el;
    const drawerEl = root.querySelector('.kiwi-drawer');
    try { const bg = getComputedStyle(drawerEl).backgroundColor; if (bg && !/rgba\(0, 0, 0, 0\)|transparent/.test(bg)) root.querySelector('.kq-head').style.setProperty('--kq-bg', bg); } catch (_) {}
    const slotsEl = root.querySelector('.kq-slots');
    root.querySelectorAll('[data-kp-empty]').forEach((d) => { d.textContent = L.empty; d.classList.add('empty'); });
    const hintEl = root.querySelector('.kq-hint');
    const rtl = () => (document.documentElement.dir || getComputedStyle(drawerEl).direction) === 'rtl';

    function render(focusSlot) {
      const filled = slots.filter(Boolean).length;
      slotsEl.classList.toggle('ask', !!(active && active.card));
      slotsEl.innerHTML = slots.map((k, i) => {
        const on = active && active.slot === i ? ' on' : '';
        const cls = 'kq-slot' + (k ? '' : ' free') + on + (i === just ? ' just' : '');
        return `<div class="${cls}" role="listitem" data-slot="${i}"><button class="b" type="button" aria-label="${esc(L.slotAria(i + 1, k ? label(k) : ''))}">
          <span class="n">${i + 1}</span><span class="t">${esc(k ? label(k) : L.free)}</span>${k ? `<span class="g">${GRIP}</span>` : ''}</button>
          ${k ? `<button class="x" type="button" data-kp-x="${i}" aria-label="${esc(L.remove(label(k)))}">${CLOSE}</button>` : ''}</div>`;
      }).join('');
      just = -1;
      root.querySelectorAll('.kpi-pick').forEach((card) => {
        const k = card.getAttribute('data-kc');
        const idx = slots.indexOf(k);
        card.setAttribute('aria-pressed', idx >= 0 ? 'true' : 'false');
        card.classList.toggle('sel', idx >= 0);
        card.classList.toggle('pend', !!(active && active.card === k));
        const badge = card.querySelector('.kc-badge');
        if (badge) badge.textContent = idx >= 0 ? String(idx + 1) : '';
      });
      const count = root.querySelector('[data-kp-count]');
      count.textContent = `${filled} / ${max}`;
      count.classList.toggle('full', filled === max);
      let msg; let cancel = false;
      if (active && active.card) { msg = L.pending(label(active.card)); cancel = true; }
      else if (active && active.slot != null) { const k = slots[active.slot]; msg = k ? L.slot(label(k)) : L.slotFree(active.slot + 1); cancel = true; }
      else if (filled < max) msg = L.fill(slots.indexOf(null) + 1);
      else msg = L.full;
      hintEl.innerHTML = `<span>${esc(msg)}</span>${cancel ? `<button type="button" data-kp-cancel>${esc(L.cancel)}</button>` : ''}`;
      const save = root.querySelector('[data-kc-save]');
      save.textContent = filled === max ? (opts.saveLabel || L.save) : L.more(max - filled);
      save.toggleAttribute('disabled', filled !== max);
      const reset = root.querySelector('[data-kc-reset]');
      reset.toggleAttribute('disabled', same(slots, defaults));
      if (focusSlot != null) slotsEl.querySelector(`[data-slot="${focusSlot}"] .b`)?.focus();
    }

    function place(i, k) {
      const j = slots.indexOf(k);
      if (j >= 0 && j !== i) slots[j] = slots[i];
      slots[i] = k;
      just = i; active = null;
    }
    function swap(i, j) { const t = slots[i]; slots[i] = slots[j]; slots[j] = t; just = j; active = null; }

    function onCard(k) {
      const j = slots.indexOf(k);
      if (active && active.slot != null) { place(active.slot, k); return; }
      if (active && active.card) {
        if (active.card === k) { active = null; return; }
        if (j >= 0) { place(j, active.card); return; }
        active = { card: k }; return;
      }
      if (j >= 0) { slots[j] = null; return; }
      const free = slots.indexOf(null);
      if (free >= 0) { place(free, k); return; }
      active = { card: k };
    }
    function onSlot(i) {
      if (active && active.card) { place(i, active.card); return; }
      if (active && active.slot != null) {
        if (active.slot === i) { active = null; return; }
        swap(active.slot, i); return;
      }
      active = { slot: i };
    }

    /* Glisser un emplacement sur un autre : souris et doigt (pointer events),
       un clic sans déplacement reste un clic. */
    let drag = null; let swallowClick = false;
    slotsEl.addEventListener('pointerdown', (e) => {
      const el = e.target.closest('.kq-slot');
      if (!el || el.classList.contains('free') || e.target.closest('.x') || e.button > 0) return;
      drag = { el, i: +el.dataset.slot, x: e.clientX, y: e.clientY, moved: false, over: null, id: e.pointerId };
    });
    slotsEl.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      if (!drag.moved) { drag.moved = true; drag.el.classList.add('drag'); try { slotsEl.setPointerCapture(e.pointerId); } catch (_) {} }
      drag.el.style.transform = `translate(${dx}px, ${dy}px) scale(1.04)`;
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('.kq-slot');
      const target = over && over !== drag.el && slotsEl.contains(over) ? over : null;
      if (drag.over !== target) { drag.over?.classList.remove('drop'); target?.classList.add('drop'); drag.over = target; }
    });
    const endDrag = (e) => {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      const d = drag; drag = null;
      if (!d.moved) return;
      swallowClick = true; setTimeout(() => { swallowClick = false; }, 0);
      if (d.over) swap(d.i, +d.over.dataset.slot);
      render();
    };
    slotsEl.addEventListener('pointerup', endDrag);
    slotsEl.addEventListener('pointercancel', (e) => { if (drag && drag.moved) { drag = null; render(); } else drag = null; });

    slotsEl.addEventListener('keydown', (e) => {
      const el = e.target.closest('.kq-slot');
      if (!el) return;
      const i = +el.dataset.slot;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSlot(i); render(i); return; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && slots[i]) { e.preventDefault(); slots[i] = null; active = null; render(i); return; }
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[e.key];
      if (!step || !slots[i]) return;
      const j = i + (e.key.startsWith('Arrow') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && rtl() ? -step : step);
      if (j < 0 || j >= max) return;
      e.preventDefault(); swap(i, j); render(j);
    });

    /* Échap annule un échange en cours avant de fermer le panneau. */
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && active) { e.stopPropagation(); e.preventDefault(); active = null; render(); }
    }, true);

    root.addEventListener('click', (e) => {
      if (swallowClick) return;
      const x = e.target.closest('[data-kp-x]');
      if (x) { slots[+x.dataset.kpX] = null; active = null; render(); return; }
      if (e.target.closest('[data-kp-cancel]')) { active = null; render(); return; }
      const slot = e.target.closest('.kq-slot');
      if (slot) { onSlot(+slot.dataset.slot); render(); return; }
      const card = e.target.closest('.kpi-pick');
      if (card) { onCard(card.getAttribute('data-kc')); render(); return; }
      if (e.target.closest('[data-kc-reset]')) { slots = defaults.slice(); active = null; render(); return; }
      if (e.target.closest('[data-kc-save]')) {
        if (slots.some((k) => !k)) return;
        const keys = slots.slice();
        res.close();
        if (same(keys, defaults) && opts.onDefaults) opts.onDefaults(keys);
        else if (opts.onSave) opts.onSave(keys);
      }
    });
    render();
    return res;
  }

  K.kpiPicker = Object.freeze({ open });
})();
