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
     n'a pas changé ; un champ vidé l'efface. */
  function fromForm(data, prev, now) {
    const out = {};
    KINDS.forEach(([kind, prefix]) => {
      const value = clean(data && data[kind]);
      const shownFor = data && data[prefix + 'LabelsFor'];
      const old = prev && prev.jobLabels && prev.jobLabels[kind];
      let row = null;
      if (shownFor != null && clean(shownFor) === value && value) {
        row = {};
        LANGS.forEach((lang) => { const v = clean(data[fieldName(prefix, lang)]); if (v) row[lang] = v; });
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
      let best = '', at = -1;
      Object.keys(venues).forEach((venue) => (Array.isArray(venues[venue]) ? venues[venue] : []).forEach((m) => {
        if (!m || clean(m[field]) !== key) return;
        const row = m.jobLabels && m.jobLabels[field];
        const text = row && clean(row[lang]);
        if (text && (+row.at || 0) >= at) { best = text; at = +row.at || 0; }
      }));
      if (best) return best;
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

  return Object.freeze({ fromForm, member, lookup, fields });
});
