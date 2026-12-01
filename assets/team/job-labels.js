/* Intitulés de poste propres au commerce, traduits par le propriétaire
 * (Fable, 30 nov. 2026).
 *
 * Les postes de la liste Kiwi ont leur anglais et leur arabe dans
 * profile-ui.js (JOB_FN / JOB_DEPT). Un poste importé ou créé sous un autre
 * métier (« Responsable vitrine », « Chef de rang terrasse ») n'y est pas :
 * il s'affichait en français dans l'écran arabe, dans le planning et dans
 * les exports. Le propriétaire donne ici son nom dans les deux langues, sur
 * la fiche d'un membre qui porte ce poste ; la traduction vaut pour tous les
 * membres qui ont le même intitulé.
 *
 * Stockage : `member.jobLabels = { function: {en, ar, at}, department: {...} }`.
 * Le membre est enregistré entier (member-state.js › diskMembers), donc la
 * traduction suit le document d'équipe vers le serveur et les autres
 * appareils sans clé nouvelle à la racine. La valeur enregistrée reste la
 * clé française : seule la lecture change. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KiwiTeamJobLabels = api;
})(typeof window !== 'undefined' ? window : null, function () {
  const LANGS = ['en', 'ar'];
  const KINDS = [['function', 'fn'], ['department', 'dept']];
  const clean = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 60);
  const fieldName = (prefix, lang) => prefix + lang.toUpperCase();

  const COPY = {
    fr: { function: (v) => `« ${v} » n'est pas un poste de la liste Kiwi. Donnez-lui un nom en anglais et en arabe : il s'affichera ainsi pour tous les membres qui ont ce poste.`, department: (v) => `« ${v} » n'est pas un service de la liste Kiwi. Son nom en anglais et en arabe vaut pour tout le service.`, same: 'Comme en français' },
    en: { function: (v) => `“${v}” is not on the Kiwi list. Give it an English and an Arabic name and everyone with this title will show it that way.`, department: (v) => `“${v}” is not a Kiwi department. Its English and Arabic names apply to the whole department.`, same: 'Same as French' },
    ar: { function: (v) => `«\u2068${v}\u2069» ليست من وظائف Kiwi. اكتب اسمها بالإنجليزية وبالعربية ليظهر بهما لكل من يشغلها.`, department: (v) => `«\u2068${v}\u2069» ليس من أقسام Kiwi. اسمه بالإنجليزية وبالعربية يسري على القسم كله.`, same: 'كما بالفرنسية' },
  };
  const ENDONYM = { en: 'English', ar: 'العربية' };

  /* Lit les champs du formulaire. Un champ absent (poste de la liste Kiwi,
     donc pas de champ) garde la traduction déjà posée tant que l'intitulé
     n'a pas changé. Un champ vidé alors qu'il montrait un nom (le sien ou
     celui d'un autre membre) s'enregistre vide et daté : sans cela, la copie
     d'un autre membre revenait aussitôt (Fable, 1 déc. 2026). */
  function fromForm(data, prev, now, byVenue) {
    const out = {};
    KINDS.forEach(([kind, prefix]) => {
      const value = clean(data && data[kind]);
      const shownFor = data && data[prefix + 'LabelsFor'];
      const old = prev && prev.jobLabels && prev.jobLabels[kind];
      let row = null;
      if (shownFor != null && clean(shownFor) === value && value) {
        row = {};
        LANGS.forEach((lang) => {
          const v = clean(data[fieldName(prefix, lang)]);
          if (v) row[lang] = v;
          else if ((old && clean(old[lang])) || lookup(value, kind === 'department' ? 'dept' : '', lang, byVenue)) row[lang] = '';
        });
        const changed = !old || LANGS.some((lang) => (old[lang] || '') !== (row[lang] || ''));
        if (Object.keys(row).length) row.at = changed ? (now || Date.now()) : (old.at || 0);
        else row = null;
      } else if (old && value && prev && clean(prev[kind]) === value) {
        row = old;
      }
      if (row) out[kind] = row;
    });
    return Object.keys(out).length ? out : null;
  }

  /* Le champ à poser sur le membre construit (`{}` quand il n'y a rien, pour
     qu'un membre sans poste maison garde exactement sa forme d'avant). */
  function member(data, prev) {
    const labels = fromForm(data, prev);
    return labels ? { jobLabels: labels } : {};
  }

  /* Cherche, dans toute l'équipe, la traduction la plus récente de cet
     intitulé. `kind` vaut 'dept' pour un service, sinon une fonction ; on
     essaie ensuite l'autre famille, comme jobName le fait avec la liste Kiwi. */
  function lookup(value, kind, lang, byVenue) {
    const key = clean(value);
    if (!key || !lang || lang === 'fr' || LANGS.indexOf(lang) < 0) return '';
    const venues = byVenue || (typeof window !== 'undefined' && window.__kiwiTeamV2 && window.__kiwiTeamV2.byVenue) || {};
    const order = kind === 'dept' ? ['department', 'function'] : ['function', 'department'];
    for (const field of order) {
      /* Le nom le plus récent dans cette langue, un nom vidé compris. */
      let best = '', at = -1;
      Object.keys(venues).forEach((venue) => (Array.isArray(venues[venue]) ? venues[venue] : []).forEach((m) => {
        if (!m || clean(m[field]) !== key) return;
        const row = m.jobLabels && m.jobLabels[field];
        if (row && Object.prototype.hasOwnProperty.call(row, lang) && (+row.at || 0) >= at) { best = clean(row[lang]); at = +row.at || 0; }
      }));
      if (at >= 0) return best;
    }
    return '';
  }

  /* Les champs « nom en anglais / en arabe » sous Fonction et Service, pour
     un intitulé que la liste Kiwi ne traduit pas. Rien du tout sinon. */
  function fields(opts) {
    const { m, lang, labels, esc, known } = opts;
    const copy = COPY[lang] || COPY.fr;
    const blocks = KINDS.map(([kind, prefix]) => {
      const value = clean(m && m[kind]);
      if (!value || known(value, kind)) return '';
      const saved = (m.jobLabels && m.jobLabels[kind]) || {};
      const pick = (l) => saved[l] || lookup(value, kind === 'department' ? 'dept' : '', l) || '';
      const inputs = LANGS.map((l) => `<label class="kt-ed-f" data-f="${prefix}${l.toUpperCase()}">
          <span class="kt-ed-l">${esc(labels[kind])} · ${esc(ENDONYM[l])}</span>
          <input class="kt-ed-in" name="${fieldName(prefix, l)}" lang="${l}" dir="${l === 'ar' ? 'rtl' : 'ltr'}" maxlength="60" autocomplete="off" value="${esc(pick(l))}" placeholder="${esc(copy.same)}">
        </label>`).join('');
      return `<div class="kt-ed-joblabels" data-kt-joblabels="${kind}">
        <input type="hidden" name="${prefix}LabelsFor" value="${esc(value)}">
        <p class="kt-ed-hint kt-ed-wide">${esc(copy[kind](value))}</p>
        <div class="kt-ed-grid">${inputs}</div>
      </div>`;
    }).join('');
    return blocks;
  }

  /* « Autre… » au bout de la liste Fonction (Fable, 1 déc. 2026) : la liste
     était fermée, un poste hors liste ne pouvait venir que d'un import. Le
     propriétaire l'écrit ici, avec ses noms anglais et arabe ; à
     l'enregistrement, l'intitulé écrit devient la clé, comme un poste importé,
     et rejoint la liste des fiches suivantes (shopTitles). */
  const OTHER = '__kt_other';
  const OTHER_COPY = {
    fr: { option: 'Autre…', title: 'Nouveau poste', ph: 'ex. Chef de rang terrasse', hint: 'Écrivez le poste tel qu\'il doit s\'afficher en français, puis son nom en anglais et en arabe. Il vaudra pour tous les membres qui l\'ont et rejoindra la liste.' },
    en: { option: 'Other…', title: 'New title', ph: 'e.g. Terrace head waiter', hint: 'Type the title as it should read in French, then its English and Arabic names. It applies to everyone who holds it and joins the list.' },
    ar: { option: 'أخرى…', title: 'وظيفة جديدة', ph: 'مثال: Chef de rang terrasse', hint: 'اكتب اسم الوظيفة كما يظهر بالفرنسية، ثم اسمها بالإنجليزية وبالعربية. سيظهر بهذا الاسم لكل من يشغلها، ويُضاف إلى القائمة.' },
  };
  const otherCopy = (lang) => OTHER_COPY[lang] || OTHER_COPY.fr;
  const otherOption = (lang) => `<option value="${OTHER}">${otherCopy(lang).option}</option>`;
  function otherFields(opts) {
    const { lang, esc } = opts;
    const c = otherCopy(lang);
    const input = (name, l, label, ph) => `<label class="kt-ed-f${l ? '' : ' kt-ed-wide'}" data-f="${name}">
          <span class="kt-ed-l">${esc(label)}</span>
          <input class="kt-ed-in" name="${name}"${l ? ` lang="${l}"` : ''} dir="${l === 'ar' ? 'rtl' : l === 'en' ? 'ltr' : 'auto'}" maxlength="60" autocomplete="off"${ph ? ` placeholder="${esc(ph)}"` : ''}>
          ${l ? '' : `<span class="kt-ed-err" data-err-for="${name}" id="kt-ed-err-${name}" hidden></span>`}
        </label>`;
    return `<div class="kt-ed-joblabels" data-kt-joblabels-other hidden>
        <p class="kt-ed-hint kt-ed-wide">${esc(c.hint)}</p>
        <div class="kt-ed-grid">${input('fnOther', '', c.title, c.ph)}${input('fnOtherEN', 'en', c.title + ' · ' + ENDONYM.en, '')}${input('fnOtherAR', 'ar', c.title + ' · ' + ENDONYM.ar, '')}</div>
      </div>`;
  }
  /* Le formulaire lu à l'enregistrement : « Autre… » devient l'intitulé écrit. */
  function resolve(data) {
    if (!data || data.function !== OTHER) return data;
    const title = clean(data.fnOther);
    data.function = title;
    data.fnLabelsFor = title;
    data.fnEN = clean(data.fnOtherEN);
    data.fnAR = clean(data.fnOtherAR);
    return data;
  }
  /* La liste Kiwi, puis les postes que ce commerce a créés, une fois chacun. */
  function shopTitles(listed, members) {
    const out = (listed || []).slice();
    (members || []).forEach((m) => { const v = m && clean(m.function); if (v && out.indexOf(v) < 0) out.push(v); });
    return out;
  }
  /* Choisir « Autre… » ouvre les trois champs et met le curseur sur l'intitulé ;
     un intitulé déjà nommé ailleurs reprend ses noms tant qu'on ne les a pas touchés. */
  if (typeof document !== 'undefined') {
    document.addEventListener('change', (e) => {
      const sel = e.target;
      if (!sel || !sel.matches || !sel.matches('[data-kt-function]')) return;
      const box = sel.form && sel.form.querySelector('[data-kt-joblabels-other]');
      if (!box) return;
      const on = sel.value === OTHER;
      box.hidden = !on;
      if (on) setTimeout(() => { const t = box.querySelector('[name="fnOther"]'); if (t) t.focus(); }, 0);
    });
    /* « Autre… » sans intitulé : la fiche signale « Fonction » ; le champ
       vide est l'intitulé, c'est lui qui prend le message et le curseur. Ce
       clic passe après celui de la fiche (interactive.js écoute plus tôt). */
    document.addEventListener('click', (e) => {
      if (!e.target.closest || !e.target.closest('[data-action="kt-submit-member"]')) return;
      setTimeout(() => {
        const form = document.querySelector('.kt-ed-modal [data-kt-form]');
        const sel = form && form.querySelector('[data-kt-function]');
        const title = form && form.querySelector('[name="fnOther"]');
        const err = form && form.querySelector('[data-err-for="fnOther"]');
        const was = form && form.querySelector('[data-err-for="function"]');
        if (!sel || !title || !err || sel.value !== OTHER || clean(title.value) || sel.getAttribute('aria-invalid') !== 'true') return;
        err.replaceChildren(...(was ? [...was.childNodes] : []));
        err.hidden = false;
        title.setAttribute('aria-invalid', 'true');
        title.setAttribute('aria-describedby', err.id);
        [sel, sel.closest('.kiwi-select') && sel.closest('.kiwi-select').querySelector('.kiwi-select-trigger')].forEach((x) => { if (x) { x.removeAttribute('aria-invalid'); x.removeAttribute('aria-describedby'); } });
        if (sel.closest('.kiwi-select')) sel.closest('.kiwi-select').classList.remove('is-invalid');
        if (was) was.hidden = true;
        try { title.scrollIntoView({ block: 'center' }); title.focus({ preventScroll: true }); } catch (_) {}
      }, 0);
    });
    document.addEventListener('input', (e) => {
      const el = e.target;
      if (!el || !el.name || !/^fnOther(EN|AR)?$/.test(el.name)) return;
      if (el.name !== 'fnOther') { el.dataset.touched = '1'; return; }
      if (el.getAttribute('aria-invalid')) { const er = el.parentNode.querySelector('[data-err-for="fnOther"]'); el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); if (er) { er.textContent = ''; er.hidden = true; } }
      const box = el.closest('[data-kt-joblabels-other]');
      LANGS.forEach((l) => {
        const f = box && box.querySelector(`[name="fnOther${l.toUpperCase()}"]`);
        if (f && !f.dataset.touched) f.value = lookup(el.value, '', l);
      });
    });
  }

  return Object.freeze({ fromForm, member, lookup, fields, otherOption, otherFields, resolve, shopTitles, OTHER });
});
