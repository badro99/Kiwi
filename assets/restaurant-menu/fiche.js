/* Kiwi · Carte : la méthode pas à pas et la fiche technique imprimable.
   Installation inerte (aucun accès au DOM au chargement). recipes.js lit
   parts.fiche au moment d'ouvrir une recette ; sans ce fichier, l'ancienne
   zone « une étape par ligne » reste en place.
   Une étape = un texte + trois repères facultatifs : la durée (min), le feu
   (doux, moyen, vif, four…) et la température (°C). La fiche technique ne
   montre jamais un coût : elle est faite pour être affichée en cuisine. */
(function () {
  'use strict';
  const parts = window.KiwiMenuWorkspaceParts ||= {};
  const HEATS = ['low', 'mid', 'high', 'oven', 'fry', 'grill', 'steam', 'cold'];
  const STR = {
    fr: {
      stepsTitle: 'Étapes', stepsSub: 'Une action par étape. Ajoutez le temps et le feu : la fiche technique les reprend.',
      stepPh: 'Ex. Saisir le poulet sur toutes les faces', stepFirstPh: 'Décrivez la première étape', addStep: 'Ajouter une étape',
      stepsHint: 'Entrée passe à l’étape suivante. Collez une recette entière : chaque ligne devient une étape.',
      minutes: 'min', duration: 'Durée', heat: 'Cuisson', temp: 'Température', up: 'Monter l’étape', down: 'Descendre l’étape', del: 'Retirer l’étape',
      stepsTotal: 'Durée des étapes · {t}', stepN: 'Étape {n}',
      h_: 'Cuisson', h_low: 'Feu doux', h_mid: 'Feu moyen', h_high: 'Feu vif', h_oven: 'Four', h_fry: 'Friteuse', h_grill: 'Grill · plancha', h_steam: 'Vapeur', h_cold: 'Froid',
      sheetBtn: 'Fiche technique', sheetTitle: 'Fiche technique', sheetPrep: 'Préparation de base', print: 'Imprimer ou PDF', close: 'Fermer',
      forN: 'Pour', portions: 'portions', portion: 'portion', scaleHint: 'Les quantités suivent le nombre choisi.',
      ingredients: 'Ingrédients', method: 'Méthode', keyPoints: 'Points clés', allergens: 'Allergènes', allergensCheck: 'Allergènes repérés, liste à vérifier', allergensNone: 'Aucun allergène déclaré',
      fPortions: 'Portions', fYield: 'Rendement', fPrep: 'Préparation', fCook: 'Cuisson', fTotal: 'Temps des étapes', fSteps: 'Étapes',
      noSteps: 'Aucune étape écrite pour l’instant.', noIng: 'Aucun ingrédient.', prepTag: 'préparation',
      updated: 'Mise à jour le {d}', made: 'Fiche technique Kiwi',
      h1: '{n} h', h1m: '{h} h {m}',
    },
    en: {
      stepsTitle: 'Steps', stepsSub: 'One action per step. Add the time and heat: the recipe card picks them up.',
      stepPh: 'E.g. Sear the chicken on every side', stepFirstPh: 'Describe the first step', addStep: 'Add a step',
      stepsHint: 'Enter moves to the next step. Paste a whole recipe: each line becomes a step.',
      minutes: 'min', duration: 'Duration', heat: 'Heat', temp: 'Temperature', up: 'Move step up', down: 'Move step down', del: 'Remove step',
      stepsTotal: 'Steps time · {t}', stepN: 'Step {n}',
      h_: 'Heat', h_low: 'Low heat', h_mid: 'Medium heat', h_high: 'High heat', h_oven: 'Oven', h_fry: 'Fryer', h_grill: 'Grill · griddle', h_steam: 'Steam', h_cold: 'Chilled',
      sheetBtn: 'Recipe card', sheetTitle: 'Recipe card', sheetPrep: 'Base preparation', print: 'Print or PDF', close: 'Close',
      forN: 'For', portions: 'portions', portion: 'portion', scaleHint: 'Quantities follow the number chosen.',
      ingredients: 'Ingredients', method: 'Method', keyPoints: 'Key points', allergens: 'Allergens', allergensCheck: 'Allergens found, list to check', allergensNone: 'No allergen declared',
      fPortions: 'Portions', fYield: 'Yield', fPrep: 'Prep', fCook: 'Cooking', fTotal: 'Steps time', fSteps: 'Steps',
      noSteps: 'No step written yet.', noIng: 'No ingredient.', prepTag: 'prep',
      updated: 'Updated {d}', made: 'Kiwi recipe card',
      h1: '{n} h', h1m: '{h} h {m}',
    },
    ar: {
      stepsTitle: 'الخطوات', stepsSub: 'عملية واحدة في كل خطوة. أضف الوقت والحرارة لتظهر في البطاقة التقنية.',
      stepPh: 'مثال: تحمير الدجاج من جميع الجهات', stepFirstPh: 'صف الخطوة الأولى', addStep: 'إضافة خطوة',
      stepsHint: 'زر الإدخال ينقلك إلى الخطوة التالية. الصق وصفة كاملة: كل سطر يصبح خطوة.',
      minutes: 'د', duration: 'المدة', heat: 'الطهي', temp: 'الحرارة', up: 'رفع الخطوة', down: 'إنزال الخطوة', del: 'حذف الخطوة',
      stepsTotal: 'مدة الخطوات · {t}', stepN: 'الخطوة {n}',
      h_: 'الطهي', h_low: 'نار هادئة', h_mid: 'نار متوسطة', h_high: 'نار قوية', h_oven: 'الفرن', h_fry: 'المقلاة', h_grill: 'الشواية', h_steam: 'البخار', h_cold: 'بارد',
      sheetBtn: 'البطاقة التقنية', sheetTitle: 'البطاقة التقنية', sheetPrep: 'تحضير أساسي', print: 'طباعة أو PDF', close: 'إغلاق',
      forN: 'لـ', portions: 'حصص', portion: 'حصة', scaleHint: 'الكميات تتبع العدد المختار.',
      ingredients: 'المكونات', method: 'طريقة التحضير', keyPoints: 'نقاط مهمة', allergens: 'مسببات الحساسية', allergensCheck: 'مسببات حساسية مرصودة، القائمة للتحقق', allergensNone: 'لا توجد مسببات حساسية مصرح بها',
      fPortions: 'الحصص', fYield: 'المردود', fPrep: 'التحضير', fCook: 'الطهي', fTotal: 'مدة الخطوات', fSteps: 'الخطوات',
      noSteps: 'لا توجد خطوات بعد.', noIng: 'لا توجد مكونات.', prepTag: 'تحضير',
      updated: 'آخر تحديث {d}', made: 'بطاقة Kiwi التقنية',
      h1: '{n} س', h1m: '{h} س {m}',
    },
  };
  const lang = () => {
    let l = '';
    try { l = localStorage.getItem('kiwiLang') || ''; } catch (_) { l = ''; }
    l = (l || document.documentElement.lang || 'fr').slice(0, 2);
    return STR[l] ? l : 'fr';
  };
  function tr(key, vars) {
    const s = STR[lang()][key] ?? STR.fr[key] ?? key;
    return vars ? s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? '')) : s;
  }
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (name, size) => window.KiwiIcon?.svg?.(name, size || 18) || '';
  const num = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
  function duration(min) {
    const m = Math.round(+min || 0);
    if (m < 60) return m + ' ' + tr('minutes');
    const h = Math.floor(m / 60), r = m % 60;
    return r ? tr('h1m', { h, m: String(r).padStart(2, '0') }) : tr('h1', { n: h });
  }
  const heatLabel = (h) => tr('h_' + (h || ''));
  /* Une ligne collée « 1. Préchauffer », « - Mélanger », « • Cuire » : le
     numéro ou la puce ne fait pas partie du texte. */
  const stripLead = (s) => String(s).replace(/^\s*(?:\d{1,2}\s*[.)\-:]|[-•*·])\s*/, '').trim();

  /* ── L'ÉDITEUR ─────────────────────────────────────────────── */
  function stepRow(text, info) {
    const i = info || {}, heat = HEATS.includes(i.heat) ? i.heat : '';
    const opts = ['', ...HEATS].map((h) => `<option value="${h}"${h === heat ? ' selected' : ''}>${esc(heatLabel(h))}</option>`).join('');
    return `<li class="rfx-step" data-rfx-step>` +
      `<span class="rfx-num" aria-hidden="true"></span>` +
      `<div class="rfx-body">` +
      `<textarea class="rmw-rx-in rfx-text" data-rfx-text rows="1" placeholder="${esc(tr('stepPh'))}">${esc(text || '')}</textarea>` +
      `<div class="rfx-tags">` +
      `<label class="rfx-tag${i.min > 0 ? ' on' : ''}" title="${esc(tr('duration'))}">${icon('timer', 16)}<input type="number" inputmode="numeric" min="0" max="1440" step="1" data-rfx-min value="${i.min > 0 ? esc(i.min) : ''}" placeholder="0" aria-label="${esc(tr('duration'))}"/><span>${esc(tr('minutes'))}</span></label>` +
      `<label class="rfx-tag rfx-heat${heat ? ' on' : ''}" title="${esc(tr('heat'))}">${icon('local_fire_department', 16)}<select data-rfx-heat data-kiwi-native-select aria-label="${esc(tr('heat'))}">${opts}</select></label>` +
      `<label class="rfx-tag${i.temp != null && i.temp !== '' ? ' on' : ''}" title="${esc(tr('temp'))}"><input type="number" inputmode="numeric" min="-40" max="400" step="1" data-rfx-temp value="${i.temp != null ? esc(i.temp) : ''}" placeholder="" aria-label="${esc(tr('temp'))}"/><span>°C</span></label>` +
      `</div>` +
      `</div>` +
      `<div class="rfx-acts">` +
      `<button type="button" class="rfx-act" data-rfx-up aria-label="${esc(tr('up'))}">${icon('keyboard_arrow_up', 18)}</button>` +
      `<button type="button" class="rfx-act" data-rfx-down aria-label="${esc(tr('down'))}">${icon('keyboard_arrow_down', 18)}</button>` +
      `<button type="button" class="rfx-act rfx-del" data-rfx-del aria-label="${esc(tr('del'))}">${icon('close', 18)}</button>` +
      `</div>` +
      `</li>`;
  }
  function editor(recipe) {
    const steps = (recipe && recipe.steps) || [], info = (recipe && recipe.stepInfo) || [];
    const rows = steps.length ? steps.map((s, i) => stepRow(s, info[i])).join('') : stepRow('', null);
    return `<div class="rfx" data-rfx>` +
      `<div class="rfx-head"><span>${esc(tr('stepsTitle'))}</span><b data-rfx-total></b></div>` +
      `<ol class="rfx-list" data-rfx-list>${rows}</ol>` +
      `<button type="button" class="rmw-rx-add" data-rfx-add>${icon('add', 18)}<span>${esc(tr('addStep'))}</span></button>` +
      `<p class="rmw-rx-hint">${esc(tr('stepsHint'))}</p>` +
      `</div>`;
  }
  function read(root) {
    const steps = [], stepInfo = [];
    (root.querySelectorAll('[data-rfx-step]') || []).forEach((li) => {
      const text = li.querySelector('[data-rfx-text]').value.trim();
      if (!text) return;
      const o = {}, m = num(li.querySelector('[data-rfx-min]').value), h = li.querySelector('[data-rfx-heat]').value, tv = li.querySelector('[data-rfx-temp]').value.trim(), t = num(tv);
      if (m > 0) o.min = Math.min(1440, m);
      if (HEATS.includes(h)) o.heat = h;
      if (tv !== '' && Number.isFinite(t) && t >= -40 && t <= 400) o.temp = Math.round(t);
      steps.push(text);
      stepInfo.push(o);
    });
    return { steps, stepInfo };
  }
  const EDITOR_CSS = `
.rfx-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:8px;font-size:11.5px;font-weight:600;color:var(--n-600)}
.rfx-head b{font:600 12px var(--sans);color:var(--atlas);font-variant-numeric:tabular-nums}
.rfx-list{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.rfx-step{display:grid;grid-template-columns:30px minmax(0,1fr) auto;gap:10px;align-items:start;padding:10px 10px 10px 8px;border:1px solid var(--n-200);border-radius:12px;background:var(--rx-field);transition:border-color 140ms,box-shadow 140ms}
.rfx-step:focus-within{border-color:color-mix(in srgb,var(--atlas) 55%,var(--n-200));box-shadow:0 0 0 3px color-mix(in srgb,var(--atlas) 10%,transparent)}
.rfx-num{width:26px;height:26px;margin-top:6px;display:grid;place-items:center;border-radius:50%;background:var(--atlas);color:var(--paper);font:600 12.5px var(--sans);font-variant-numeric:tabular-nums}
.rfx-body{display:grid;gap:8px;min-width:0}
.kiwi-backdrop.rmw-recipe-modal textarea.rfx-text{min-height:40px;height:40px;padding:8px 2px;border:0;background:transparent;box-shadow:none;resize:none;overflow:hidden;font:500 14px/1.45 var(--sans)}
.kiwi-backdrop.rmw-recipe-modal textarea.rfx-text:focus{box-shadow:none}
.rfx-tags{display:flex;flex-wrap:wrap;gap:6px}
.rfx-tag{display:inline-flex;align-items:center;gap:5px;height:32px;padding:0 10px 0 9px;border:1px solid var(--n-200);border-radius:999px;background:var(--rx-card);color:var(--n-500);font:500 12.5px var(--sans);cursor:text;transition:background 140ms,border-color 140ms,color 140ms}
.rfx-tag svg{width:16px;height:16px}
.rfx-tag:focus-within{border-color:var(--atlas)}
.rfx-tag.on{border-color:color-mix(in srgb,var(--atlas) 35%,var(--n-200));background:color-mix(in srgb,var(--atlas) 9%,var(--rx-card));color:var(--atlas)}
.kiwi-backdrop.rmw-recipe-modal .rfx-tag input{width:38px;height:28px;padding:0;border:0;background:transparent;box-shadow:none;color:var(--ink);font:600 13px var(--sans);font-variant-numeric:tabular-nums;text-align:end;-moz-appearance:textfield}
.rfx-tag input::-webkit-inner-spin-button,.rfx-tag input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
.rfx-tag input:focus{outline:0}
.kiwi-backdrop.rmw-recipe-modal .rfx-tag select{height:28px;padding:0 2px;border:0;background:transparent;box-shadow:none;color:var(--ink);font:600 12.5px var(--sans);appearance:none;-webkit-appearance:none;cursor:pointer}
.kiwi-backdrop.rmw-recipe-modal .rfx-tag:not(.on) select{color:var(--n-500);font-weight:500}
.rfx-tag select:focus{outline:0}
.rfx-acts{display:flex;gap:2px;margin-top:4px}
.rfx-act{width:30px;height:30px;display:grid;place-items:center;padding:0;border:0;border-radius:8px;background:transparent;color:var(--n-500);cursor:pointer}
.rfx-act svg{width:18px;height:18px}
.rfx-act:hover:not(:disabled),.rfx-act:focus-visible{outline:0;background:color-mix(in srgb,var(--atlas) 9%,transparent);color:var(--atlas)}
.rfx-act.rfx-del:hover,.rfx-act.rfx-del:focus-visible{background:color-mix(in srgb,var(--danger,#b94b38) 10%,transparent);color:var(--danger,#b94b38)}
.rfx-act:disabled{opacity:.3;cursor:default}
.rmw-rx-method{display:grid;gap:16px}
.rmw-rx-method>label{display:grid;gap:5px;font-size:11.5px;font-weight:600;color:var(--n-600)}
html body:not(#kno) .rmw-rx-sheet{display:inline-flex;align-items:center;gap:7px;margin-inline-end:auto}.rmw-rx-sheet svg{width:18px;height:18px}
html body:not(#kno) .rmw-prep-del:has(+ .rmw-rx-sheet){margin-inline-end:0}
@media(max-width:620px){.rfx-step{grid-template-columns:26px minmax(0,1fr);gap:8px 10px;padding:10px}.rfx-body{display:contents}.rfx-tags{grid-column:1/-1}.rfx-acts{grid-column:1/-1;justify-content:flex-end;margin-top:-4px}html body:not(#kno) .rmw-rx-sheet span{display:none}}
`;
  function style() {
    if (document.getElementById('rfx-css')) return;
    const s = document.createElement('style');
    s.id = 'rfx-css';
    s.textContent = EDITOR_CSS;
    document.head.appendChild(s);
  }
  function mount(root) {
    style();
    const box = root.querySelector('[data-rfx]');
    if (!box) return;
    const list = box.querySelector('[data-rfx-list]');
    const grow = (ta) => { ta.style.height = 'auto'; ta.style.height = Math.max(40, ta.scrollHeight + 2) + 'px'; };
    const sync = () => {
      const lis = [...list.children];
      lis.forEach((li, i) => {
        li.querySelector('.rfx-num').textContent = String(i + 1);
        li.querySelector('[data-rfx-text]').placeholder = tr(i ? 'stepPh' : 'stepFirstPh');
        li.querySelector('[data-rfx-up]').disabled = i === 0;
        li.querySelector('[data-rfx-down]').disabled = i === lis.length - 1;
        li.querySelectorAll('.rfx-tag').forEach((tag) => {
          const f = tag.querySelector('input,select');
          tag.classList.toggle('on', !!String(f.value).trim() && !(f.matches('[data-rfx-min]') && !(num(f.value) > 0)));
        });
      });
      const total = read(root).stepInfo.reduce((n, o) => n + (o.min || 0), 0);
      box.querySelector('[data-rfx-total]').textContent = total > 0 ? tr('stepsTotal', { t: duration(total) }) : '';
    };
    const add = (after, text, focus) => {
      const tpl = document.createElement('template');
      tpl.innerHTML = stepRow(text || '', null);
      const li = tpl.content.firstElementChild;
      if (after) after.after(li); else list.appendChild(li);
      grow(li.querySelector('[data-rfx-text]'));
      if (focus) { const ta = li.querySelector('[data-rfx-text]'); ta.focus(); ta.setSelectionRange(0, 0); }
      return li;
    };
    /* La hauteur d'une étape dépend de la largeur : mesurée une fois la fiche
       affichée, puis à chaque changement de largeur (téléphone, rotation). */
    const growAll = () => list.querySelectorAll('[data-rfx-text]').forEach(grow);
    growAll();
    requestAnimationFrame(growAll);
    let width = 0;
    if (window.ResizeObserver) new ResizeObserver(() => { const w = list.clientWidth; if (w && w !== width) { width = w; growAll(); } }).observe(list);
    sync();
    box.addEventListener('input', (e) => {
      if (e.target.matches('[data-rfx-text]')) grow(e.target);
      sync();
    });
    box.addEventListener('change', sync);
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !box.contains(b)) return;
      if (b.matches('[data-rfx-add]')) { add(null, '', true); sync(); return; }
      const li = b.closest('[data-rfx-step]');
      if (!li) return;
      if (b.matches('[data-rfx-up]') && li.previousElementSibling) li.previousElementSibling.before(li);
      else if (b.matches('[data-rfx-down]') && li.nextElementSibling) li.nextElementSibling.after(li);
      else if (b.matches('[data-rfx-del]')) {
        const next = li.nextElementSibling || li.previousElementSibling;
        li.remove();
        if (!list.children.length) add(null, '', false);
        (next || list.firstElementChild)?.querySelector('[data-rfx-text]')?.focus();
      }
      sync();
    });
    box.addEventListener('keydown', (e) => {
      const ta = e.target;
      if (!ta.matches || !ta.matches('[data-rfx-text]') || e.isComposing) return;
      const li = ta.closest('[data-rfx-step]');
      /* Entrée : l'étape suivante (le texte après le curseur la suit). Maj+Entrée garde un retour à la ligne. */
      if (e.key === 'Enter' && !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        const at = ta.selectionStart, rest = ta.value.slice(ta.selectionEnd).trim();
        ta.value = ta.value.slice(0, at).trim();
        grow(ta);
        add(li, rest, true);
        sync();
      } else if (e.key === 'Backspace' && !ta.value && list.children.length > 1) {
        e.preventDefault();
        const prev = li.previousElementSibling || li.nextElementSibling;
        li.remove();
        const pt = prev.querySelector('[data-rfx-text]');
        pt.focus();
        pt.setSelectionRange(pt.value.length, pt.value.length);
        sync();
      }
    });
    box.addEventListener('paste', (e) => {
      const ta = e.target;
      if (!ta.matches || !ta.matches('[data-rfx-text]')) return;
      const raw = (e.clipboardData && e.clipboardData.getData('text')) || '';
      const lines = raw.split(/\r?\n/).map(stripLead).filter(Boolean);
      if (lines.length < 2) return;
      e.preventDefault();
      const before = ta.value.slice(0, ta.selectionStart), after = ta.value.slice(ta.selectionEnd);
      ta.value = (before + lines[0]).trim();
      grow(ta);
      let li = ta.closest('[data-rfx-step]');
      lines.slice(1).forEach((line, i, arr) => { li = add(li, i === arr.length - 1 ? (line + ' ' + after).trim() : line, false); });
      li.querySelector('[data-rfx-text]').focus();
      sync();
    });
  }

  /* ── LA FICHE TECHNIQUE ────────────────────────────────────── */
  function qtyText(q, unit) {
    let v = +q || 0, u = unit || '';
    if (u === 'g' && v >= 1000) { v /= 1000; u = 'kg'; } else if (u === 'ml' && v >= 1000) { v /= 1000; u = 'L'; } else if (u === 'kg' && v > 0 && v < 1) { v *= 1000; u = 'g'; } else if (u === 'L' && v > 0 && v < 1) { v *= 1000; u = 'ml'; }
    if (!(v > 0)) return '';
    const r = v >= 100 ? Math.round(v) : v >= 10 ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100;
    return String(r).replace('.', lang() === 'en' ? '.' : ',') + (u ? ' ' + u : '');
  }
  function sheetHtml(d) {
    const prep = d.kind === 'prep', steps = d.steps || [], info = d.stepInfo || [];
    const stepMin = info.reduce((n, o) => n + (+(o && o.min) || 0), 0);
    const cookMin = info.reduce((n, o) => n + (o && o.heat && o.heat !== 'cold' ? +o.min || 0 : 0), 0);
    const facts = [
      prep ? [tr('fYield'), `<span data-rfx-yield>${esc(qtyText(d.portions, d.yieldUnit) || '·')}</span>`] : [tr('fPortions'), `<span data-rfx-portions>${esc(d.portions || 1)}</span>`],
      +d.prepMinutes > 0 ? [tr('fPrep'), esc(duration(d.prepMinutes))] : null,
      cookMin > 0 ? [tr('fCook'), esc(duration(cookMin))] : null,
      stepMin > 0 ? [tr('fTotal'), esc(duration(stepMin))] : null,
      [tr('fSteps'), String(steps.length)],
    ].filter(Boolean);
    const ings = (d.ingredients || []).length
      ? `<ul class="ing">${d.ingredients.map((l, i) => `<li><span class="box" aria-hidden="true"></span><span class="nm">${esc(l.name)}${l.prep ? ` <em>${esc(tr('prepTag'))}</em>` : ''}</span><b data-rfx-q="${i}">${esc(qtyText(l.qty, l.unit))}</b></li>`).join('')}</ul>`
      : `<p class="muted">${esc(tr('noIng'))}</p>`;
    const tag = (o) => {
      const out = [];
      if (o && o.min > 0) out.push(`<span class="pill">${icon('timer', 15)}${esc(duration(o.min))}</span>`);
      if (o && (o.heat || o.temp != null)) out.push(`<span class="pill heat${o.heat === 'cold' ? ' cold' : ''}">${icon(o.heat === 'cold' ? 'ac_unit' : 'local_fire_department', 15)}${esc([o.heat ? heatLabel(o.heat) : '', o.temp != null ? o.temp + ' °C' : ''].filter(Boolean).join(' · '))}</span>`);
      return out.length ? `<div class="pills">${out.join('')}</div>` : '';
    };
    const method = steps.length
      ? `<ol class="steps">${steps.map((s, i) => `<li><span class="n">${i + 1}</span><div><p>${esc(s).replace(/\n/g, '<br>')}</p>${tag(info[i])}</div></li>`).join('')}</ol>`
      : `<p class="muted">${esc(tr('noSteps'))}</p>`;
    const al = d.allergens;
    const allergens = al && (al.list.length || al.complete)
      ? `<section class="card warn"><h3>${icon('warning', 16)}${esc(al.complete ? tr('allergens') : tr('allergensCheck'))}</h3><p>${esc(al.list.length ? al.list.join(' · ') : tr('allergensNone'))}</p></section>` : '';
    const notes = d.note ? `<section class="card note"><h3>${icon('info', 16)}${esc(tr('keyPoints'))}</h3><p>${esc(d.note).replace(/\n/g, '<br>')}</p></section>` : '';
    const date = new Date().toLocaleDateString(lang() === 'ar' ? 'ar-MA' : lang() === 'en' ? 'en-GB' : 'fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
    const scale = `<label class="scale"><span>${esc(tr('forN'))}</span><button type="button" data-rfx-minus aria-label="-">${icon('remove', 18)}</button><input type="number" inputmode="decimal" min="0.1" step="${prep ? '0.1' : '1'}" value="${esc(d.portions || 1)}" data-rfx-scale/><button type="button" data-rfx-plus aria-label="+">${icon('add', 18)}</button><span>${esc(prep ? (d.yieldUnit || '') : tr('portions'))}</span></label>`;
    return `<style>${SHEET_CSS}</style><div class="page" lang="${lang()}" dir="${lang() === 'ar' ? 'rtl' : 'ltr'}" role="dialog" aria-modal="true" aria-label="${esc(tr('sheetTitle') + ' · ' + d.name)}">` +
      `<div class="bar"><div class="bar-in"><b>${esc(tr('sheetTitle'))}</b>${scale}<span class="sp"></span><button type="button" class="ghost" data-rfx-close>${esc(tr('close'))}</button><button type="button" class="cta" data-rfx-print>${icon('print', 18)}${esc(tr('print'))}</button></div><p class="bar-hint">${esc(tr('scaleHint'))}</p></div>` +
      `<main class="sheet">` +
      `<header class="top"><div class="eyebrow">${esc([d.venue, prep ? tr('sheetPrep') : tr('sheetTitle')].filter(Boolean).join(' · '))}</div><img class="logo" src="${esc(d.logo)}" alt="Kiwi"><h1>${esc(d.name)}</h1>${d.category ? `<p class="cat">${esc(d.category)}</p>` : ''}` +
      `<dl class="facts">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl></header>` +
      `<div class="grid"><aside><section class="card ing-card"><h2>${esc(tr('ingredients'))}</h2>${ings}</section>${allergens}</aside>` +
      `<section class="method"><h2>${esc(tr('method'))}</h2>${method}${notes}</section></div>` +
      `<footer class="foot"><span>${esc(tr('made'))}</span><span>${esc(tr('updated', { d: date }))}</span></footer>` +
      `</main></div>`;
  }
  /* Dans une racine fantôme : ni la peau Vexel ni le thème sombre du tableau
     de bord n'y entrent, la fiche reste la même à l'écran et sur papier. */
  const SHEET_CSS = `
:host{all:initial;position:fixed;inset:0;z-index:2147483000;display:block;overflow:auto;background:#E9E6DE;-webkit-overflow-scrolling:touch}
.page{--atlas:#0B6E4F;--riad:#053B2C;--mint:#7DF2B0;--paper:#F7F5F0;--ink:#0A0F0D;--n6:#4A524E;--n5:#6B726E;--n2:#E3E0D8;--card:#FBFAF6;--warn:#A8730F;color:var(--ink);font:400 14px/1.5 "Inter Tight",Inter,-apple-system,system-ui,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page *{box-sizing:border-box}
.page[dir=rtl]{font-family:"IBM Plex Sans Arabic","Inter Tight",system-ui,sans-serif}
em,i{font-style:normal}
.bar{position:sticky;top:0;z-index:2;background:var(--riad);color:var(--paper);padding:10px 16px 8px}
.bar-in{max-width:210mm;margin:0 auto;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.bar-in>b{font-weight:600;font-size:15px;margin-inline-end:8px}.sp{flex:1}
.bar-hint{max-width:210mm;margin:4px auto 0;font-size:11.5px;color:color-mix(in srgb,var(--paper) 70%,transparent)}
.scale{display:inline-flex;align-items:center;gap:6px;font-size:13px}
.scale input{width:64px;height:34px;border:0;border-radius:9px;background:color-mix(in srgb,var(--paper) 14%,transparent);color:var(--paper);font:600 15px "Inter Tight",sans-serif;text-align:center;-moz-appearance:textfield}
.scale input::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}
.scale input:focus-visible,.bar button:focus-visible{outline:2px solid var(--mint);outline-offset:2px}
.scale button,.bar button{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:34px;min-width:34px;padding:0 10px;border:0;border-radius:9px;background:color-mix(in srgb,var(--paper) 14%,transparent);color:var(--paper);font:600 13.5px "Inter Tight",sans-serif;cursor:pointer}
.bar .cta{background:var(--mint);color:var(--riad);padding:0 14px}.bar .ghost{background:transparent;border:1px solid color-mix(in srgb,var(--paper) 30%,transparent)}
svg{flex:0 0 auto}
.sheet{width:210mm;min-height:297mm;margin:18px auto 40px;padding:14mm 14mm 10mm;background:var(--paper);box-shadow:0 20px 60px -30px rgba(0,0,0,.45);display:flex;flex-direction:column}
.top{position:relative;padding-bottom:16px;border-bottom:2px solid var(--ink)}
.eyebrow{font-size:11px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--atlas);padding-inline-end:70px}
.logo{position:absolute;top:0;inset-inline-end:0;height:22px;width:auto}
h1{margin:6px 0 0;font-size:34px;line-height:1.08;font-weight:600;letter-spacing:-.025em}
.cat{margin:4px 0 0;font-size:14px;color:var(--n6)}
.facts{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0 0}
.facts div{padding:7px 12px;border:1px solid var(--n2);border-radius:10px;background:var(--card)}
.facts dt{font-size:10.5px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--n5)}
.facts dd{margin:1px 0 0;font-size:16px;font-weight:600;font-variant-numeric:tabular-nums}
.grid{display:grid;grid-template-columns:62mm 1fr;gap:9mm;margin-top:18px;flex:1;align-items:start}
h2{margin:0 0 10px;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--atlas)}
.card{padding:13px 14px;border:1px solid var(--n2);border-radius:12px;background:var(--card);break-inside:avoid}
aside{display:grid;gap:12px}
.ing{list-style:none;margin:0;padding:0}
.ing li{display:grid;grid-template-columns:14px 1fr auto;gap:9px;align-items:baseline;padding:7px 0;border-top:1px solid var(--n2);font-size:13.5px;line-height:1.3}
.ing li:first-child{border-top:0;padding-top:2px}
.ing .box{width:12px;height:12px;border:1.5px solid var(--n5);border-radius:3px;transform:translateY(1px)}
.ing .nm em{font-size:10.5px;font-weight:600;color:var(--atlas);text-transform:uppercase;letter-spacing:.05em}
.ing b{font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.warn{border-color:color-mix(in srgb,var(--warn) 45%,var(--n2));background:color-mix(in srgb,#D49A25 9%,var(--card))}
.card h3{display:flex;align-items:center;gap:6px;margin:0 0 4px;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase}
.warn h3{color:var(--warn)}.note h3{color:var(--atlas)}
.card p{margin:0;font-size:13.5px}
.steps{list-style:none;margin:0;padding:0;display:grid;gap:0}
.steps li{display:grid;grid-template-columns:34px 1fr;gap:12px;padding:12px 0;border-top:1px solid var(--n2);break-inside:avoid}
.steps li:first-child{border-top:0;padding-top:0}
.n{width:30px;height:30px;display:grid;place-items:center;border-radius:50%;background:var(--atlas);color:var(--paper);font-weight:600;font-size:15px;font-variant-numeric:tabular-nums}
.steps p{margin:3px 0 0;font-size:15px;line-height:1.45}
.pills{display:flex;flex-wrap:wrap;gap:6px;margin-top:7px}
.pill{display:inline-flex;align-items:center;gap:5px;padding:3px 10px 3px 8px;border-radius:999px;background:color-mix(in srgb,var(--atlas) 10%,var(--card));color:var(--riad);font-size:13px;font-weight:600;font-variant-numeric:tabular-nums}
.pill.heat{background:color-mix(in srgb,#CB5238 12%,var(--card));color:#8E3423}.pill.cold{background:color-mix(in srgb,#2E6F9E 12%,var(--card));color:#1F4E70}
.method .note{margin-top:14px}
.muted{color:var(--n5);font-size:13.5px}
.foot{display:flex;justify-content:space-between;gap:12px;margin-top:16px;padding-top:8px;border-top:1px solid var(--n2);font-size:10.5px;color:var(--n5)}
@media(max-width:820px){.sheet{width:auto;min-height:0;margin:12px;padding:20px 16px}.grid{grid-template-columns:1fr}.logo{height:18px}h1{font-size:28px}.bar-hint{display:none}}
@media print{:host{position:static;overflow:visible;background:none}.bar{display:none}.sheet{width:auto;min-height:0;margin:0;padding:0;box-shadow:none;background:none}.grid{grid-template-columns:62mm 1fr}}
`;
  /* Pendant l'impression, seule la fiche reste dans la page. */
  const PRINT_CSS = '@page{size:A4;margin:12mm}@media print{html,body{height:auto!important;min-height:0!important;overflow:visible!important;background:none!important}body.rfx-printing>*:not(#rfx-sheet){display:none!important}}';
  /* L'aperçu s'ouvre dans la page même (pas de fenêtre à part : bloquée sur
     iPad et dans l'app installée) ; « Imprimer » imprime la page, où seule la
     fiche est visible. On peut changer le nombre de portions avant. */
  function open(d) {
    const data = { ...d, venue: d.venue || window.KiwiVenue?.getCurrentVenueData?.()?.name || '', logo: new URL('assets/kiwi-newlogo.svg', document.baseURI).href };
    document.getElementById('rfx-sheet')?.remove();
    if (!document.getElementById('rfx-print-css')) {
      const ps = document.createElement('style');
      ps.id = 'rfx-print-css';
      ps.textContent = PRINT_CSS;
      document.head.appendChild(ps);
    }
    const host = document.createElement('div');
    host.id = 'rfx-sheet';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = sheetHtml(data);
    document.body.appendChild(host);
    const back = document.activeElement, $ = (s) => root.querySelector(s);
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    const base = +d.portions || 1, input = $('[data-rfx-scale]');
    const apply = () => {
      const target = num(input.value), k = target > 0 ? target / base : 1;
      (d.ingredients || []).forEach((l, i) => { const el = root.querySelector(`[data-rfx-q="${i}"]`); if (el) el.textContent = qtyText(l.qty * k, l.unit); });
      const p = $('[data-rfx-portions]'); if (p) p.textContent = String(target > 0 ? target : base);
      const y = $('[data-rfx-yield]'); if (y) y.textContent = qtyText(target > 0 ? target : base, d.yieldUnit) || '·';
    };
    const step = d.kind === 'prep' ? (base < 2 ? 0.5 : 1) : 1;
    const close = () => {
      host.remove();
      document.documentElement.style.overflow = overflow;
      document.body.classList.remove('rfx-printing');
      document.removeEventListener('keydown', onKey, true);
      back?.focus?.();
    };
    /* Échap ferme l'aperçu, pas la recette en dessous. */
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); } };
    document.addEventListener('keydown', onKey, true);
    input.addEventListener('input', apply);
    $('[data-rfx-minus]').addEventListener('click', () => { input.value = String(Math.max(step, Math.round((num(input.value) - step) * 10) / 10)); apply(); });
    $('[data-rfx-plus]').addEventListener('click', () => { input.value = String(Math.round(((num(input.value) || 0) + step) * 10) / 10); apply(); });
    $('[data-rfx-close]').addEventListener('click', close);
    $('[data-rfx-print]').addEventListener('click', () => {
      document.body.classList.add('rfx-printing');
      window.addEventListener('afterprint', () => document.body.classList.remove('rfx-printing'), { once: true });
      window.print();
    });
    $('[data-rfx-print]').focus();
    return true;
  }

  parts.fiche = { editor, mount, read, open, label: () => tr('sheetBtn'), stepsSub: () => tr('stepsSub') };
})();
