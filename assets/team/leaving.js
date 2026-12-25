/* Deux dates qu'une équipe porte, à l'écran (25 déc. 2026).
 *
 *   · « À partir de », sous les montants de la fiche : depuis quel mois vaut une
 *     paie qui change. Les mois d'avant gardent l'ancienne (pay-rule.js › setPay,
 *     enregistré par access-rules.js › keepPast). Rien n'est demandé tant qu'il
 *     n'y a rien à garder : première paie saisie, ou paie inchangée.
 *   · « Dernier jour », quand quelqu'un quitte l'équipe, quel que soit son
 *     contrat. Aujourd'hui ou avant : son code s'arrête tout de suite. Plus tard :
 *     il travaille jusqu'à la fin de ce jour-là. Sa paie reste dans les mois
 *     travaillés (member-state.js › leave). « Ajouté par erreur » efface tout.
 *
 *
 * Le taux de commission a le même « À partir de », dans la fiche et dans Équipe ›
 * Commissions (`rates.ask`).
 *
 * Exports create() through KiwiTeamParts.leaving ; les actions `kt-*` sont posées
 * dans Kiwi.handlers. */
(function () {
  'use strict';
  window.KiwiTeamParts ||= {};
  const WORDS = {
    fr: {
      from: 'À partir de', always: 'Depuis le début', since: (mo) => `Avant ${mo}`,
      keeps: (mo, pay) => `Avant ${mo}, la paie reste à ${pay}.`, none: (mo) => `Avant ${mo}, aucune paie.`,
      fix: 'Pour corriger une erreur de saisie : tous les mois passés sont recalculés avec cette paie.',
      rate: {
        from: 'Commission à partir de', since: (mo) => `Commission avant ${mo}`, as: (mo) => `dès ${mo}`, title: (n, r) => `Commission de ${n} : ${r}`,
        keeps: (mo, r) => `Avant ${mo}, la commission reste à ${r}.`, none: (mo) => `Avant ${mo}, aucune commission.`,
        fix: 'Pour corriger une erreur de saisie : la commission de tous les mois passés est recalculée avec ce taux.',
      },
      title: (n) => `Retirer ${n} de l’équipe ?`, titleGone: 'Changer le dernier jour', last: 'Dernier jour', tag: (d) => `Dernier jour : ${d}`,
      now: (d) => `Son code s’arrête tout de suite. Sa paie compte jusqu’au ${d} compris.`,
      later: (d) => `Son code marche jusqu’à la fin du ${d}, puis s’arrête. Sa paie compte jusqu’à ce jour compris.`,
      gone: (d) => `Sa paie compte jusqu’au ${d} compris.`,
      owner: 'Son code de propriétaire continue de marcher. Si cette personne n’est plus propriétaire, retirez aussi ce code dans Équipe › Droits.',
      kept: 'Sa paie reste dans les mois travaillés, et son dernier relevé s’imprime toujours depuis Planning.',
      lost: (h) => `${h} saisies après ce jour ne seront pas payées.`,
      noDay: 'Choisissez son dernier jour.', early: (d) => `Son premier jour est le ${d}. Choisissez ce jour, ou un jour après.`, future: 'Ce jour n’est pas encore passé.',
      leave: 'Retirer de l’équipe', save: 'Enregistrer', stay: 'Annuler le départ', change: (n) => `Changer le dernier jour : ${n}`,
      erase: 'Ajouté par erreur : tout effacer', eraseT: 'Tout effacer ?', eraseB: 'Tout effacer', back: 'Retour',
      eraseP: 'Sa fiche, sa paie et ses heures disparaissent de tous les mois. C’est définitif.',
      tLeft: (n) => `${n} ne fait plus partie de l’équipe`, tPlanned: (n, d) => `${n} : dernier jour le ${d}`, tStays: (n) => `${n} reste dans l’équipe`, tErased: (n) => `Tout est effacé pour ${n}`,
    },
    en: {
      from: 'From', always: 'From the beginning', since: (mo) => `Before ${mo}`,
      keeps: (mo, pay) => `Before ${mo}, the pay stays at ${pay}.`, none: (mo) => `Before ${mo}, no pay.`,
      fix: 'To correct a typing mistake: every past month is recalculated with this pay.',
      rate: {
        from: 'Commission from', since: (mo) => `Commission before ${mo}`, as: (mo) => `from ${mo}`, title: (n, r) => `${n}’s commission: ${r}`,
        keeps: (mo, r) => `Before ${mo}, the commission stays at ${r}.`, none: (mo) => `Before ${mo}, no commission.`,
        fix: 'To correct a typing mistake: the commission of every past month is recalculated with this rate.',
      },
      title: (n) => `Remove ${n} from the team?`, titleGone: 'Change the last day', last: 'Last day', tag: (d) => `Last day: ${d}`,
      now: (d) => `Their code stops right away. They are paid up to and including ${d}.`,
      later: (d) => `Their code works until the end of ${d}, then stops. They are paid up to and including that day.`,
      gone: (d) => `They are paid up to and including ${d}.`,
      owner: 'Their owner code keeps working. If this person is no longer an owner, remove that code too, in Team › Permissions.',
      kept: 'Their pay stays in the months they worked, and their last statement can still be printed from Planning.',
      lost: (h) => `${h} entered after this day will not be paid.`,
      noDay: 'Choose their last day.', early: (d) => `Their first day is ${d}. Choose that day, or a later one.`, future: 'That day has not passed yet.',
      leave: 'Remove from the team', save: 'Save', stay: 'Cancel the departure', change: (n) => `Change the last day: ${n}`,
      erase: 'Added by mistake: erase everything', eraseT: 'Erase everything?', eraseB: 'Erase everything', back: 'Back',
      eraseP: 'Their profile, pay and hours disappear from every month. This cannot be undone.',
      tLeft: (n) => `${n} is no longer on the team`, tPlanned: (n, d) => `${n}: last day ${d}`, tStays: (n) => `${n} stays on the team`, tErased: (n) => `Everything is erased for ${n}`,
    },
    ar: {
      from: 'ابتداءً من', always: 'منذ البداية', since: (mo) => `قبل ${mo}`,
      keeps: (mo, pay) => `قبل ${mo}، يبقى الأجر ${pay}.`, none: (mo) => `قبل ${mo}، لا يوجد أجر.`,
      fix: 'لتصحيح خطأ في الإدخال: يُعاد حساب جميع الأشهر الماضية بهذا الأجر.',
      rate: {
        from: 'العمولة ابتداءً من', since: (mo) => `العمولة قبل ${mo}`, as: (mo) => `منذ ${mo}`, title: (n, r) => `عمولة ${n}\u200f: ${r}`,
        keeps: (mo, r) => `قبل ${mo}، تبقى العمولة ${r}.`, none: (mo) => `قبل ${mo}، لا توجد عمولة.`,
        fix: 'لتصحيح خطأ في الإدخال: يُعاد حساب عمولة جميع الأشهر الماضية بهذه النسبة.',
      },
      title: (n) => `إزالة ${n} من الفريق؟`, titleGone: 'تغيير آخر يوم عمل', last: 'آخر يوم عمل', tag: (d) => `آخر يوم: ${d}`,
      now: (d) => `يتوقف الرمز فورًا. يُحتسب الأجر إلى غاية ${d}.`,
      later: (d) => `يعمل الرمز حتى نهاية يوم ${d} ثم يتوقف. يُحتسب الأجر إلى غاية ذلك اليوم.`,
      gone: (d) => `يُحتسب الأجر إلى غاية ${d}.`,
      owner: 'رمز المالك يبقى صالحًا. إذا لم يعد هذا الشخص مالكًا، فاحذف هذا الرمز أيضًا من الفريق › الحقوق.',
      kept: 'يبقى الأجر محسوبًا في الأشهر التي تم العمل فيها، ويمكن دائمًا طباعة آخر كشف أجر من صفحة التخطيط.',
      lost: (h) => `${h} مسجلة بعد هذا اليوم لن تُدفع.`,
      noDay: 'اختر آخر يوم عمل.', early: (d) => `أول يوم عمل هو ${d}. اختر هذا اليوم أو يومًا بعده.`, future: 'هذا اليوم لم يأتِ بعد.',
      leave: 'إزالة من الفريق', save: 'حفظ', stay: 'إلغاء المغادرة', change: (n) => `تغيير آخر يوم عمل: ${n}`,
      erase: 'أُضيف بالخطأ: مسح كل شيء', eraseT: 'مسح كل شيء؟', eraseB: 'مسح كل شيء', back: 'رجوع',
      eraseP: 'تُمسح البطاقة والأجر والساعات من جميع الأشهر. لا يمكن التراجع عن ذلك.',
      tLeft: (n) => `لم يعد ${n} ضمن الفريق`, tPlanned: (n, d) => `${n}: آخر يوم عمل ${d}`, tStays: (n) => `${n} باقٍ في الفريق`, tErased: (n) => `مُسح كل شيء: ${n}`,
    },
  };
  const CSS = `
    .kt-lv { display: grid; gap: 16px; color: var(--ink); }
    .kt-lv p { margin: 0; max-width: 56ch; font-size: 13.5px; line-height: 1.5; color: var(--n-600); }
    .kt-lv p[hidden] { display: none; }
    .kt-lv p.is-strong { font-weight: 600; color: var(--ink); }
    .kt-lv-who { display: flex; gap: 12px; align-items: center; min-width: 0; }
    .kt-lv-av { flex: none; display: grid; place-items: center; width: 44px; height: 44px; border-radius: 13px; color: var(--paper); font: 600 15px var(--mono); }
    .kt-lv-who b { display: block; font: 600 15px var(--sans); overflow-wrap: anywhere; }
    .kt-lv-who small { display: block; font-size: 12.5px; color: var(--n-500); }
    .kt-lv label { display: grid; gap: 6px; font: 600 12.5px var(--sans); color: var(--n-600); }
    .kt-lv input { box-sizing: border-box; width: 100%; height: 44px; padding: 0 12px; border: 1px solid var(--n-300); border-radius: 10px; background: var(--surface); color: var(--ink); font: 500 16px var(--sans); }
    .kt-lv .kt-ed-hint { font: 500 13px/1.5 var(--sans); color: var(--n-600); }
    .kt-lv input:focus { outline: 0; border-color: var(--atlas); box-shadow: 0 0 0 3px color-mix(in srgb, var(--atlas) 16%, transparent); }
    .kt-lv input[aria-invalid="true"] { border-color: var(--danger); }
    .kt-lv-err { font-size: 12.5px; font-weight: 600; color: var(--danger); }
    .kt-lv-err[hidden] { display: none; }
    .kt-lv-erase { justify-self: start; min-height: 44px; margin: -8px 0; padding: 0; border: 0; background: none; font: 500 13px var(--sans); color: var(--danger); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
    .kt-lv-erase:focus-visible { outline: 2px solid var(--atlas); outline-offset: 2px; border-radius: 6px; }
  `;

  function create({ Kiwi, handlers, modal, esc, trLang, dateLocale, fromISO, fmtPay, fmtHours, svgIcon, IC, AVATAR_COLORS, initials, memberFullName, teamKey, getHours, memberState, t, rolePreview, live, done }) {
    const PayRule = window.KiwiPayRule, Former = window.KiwiTeamFormer;
    const w = () => WORDS[trLang()] || WORDS.fr;
    const today = () => window.KiwiPlanningCore.storeToday();
    const LONG = { month: 'long', year: 'numeric' }, SHORT = { month: 'short' };
    const say = (iso, form) => { const text = fromISO(iso).toLocaleDateString(dateLocale(), { day: 'numeric', ...form }); return trLang() === 'fr' ? text.replace(/^1 /, '1er ') : text; };
    const monthName = (mo) => fromISO(mo + '-15').toLocaleDateString(dateLocale(), { month: 'long', year: 'numeric' });
    const payText = (p) => [[p.baseSalary, t().edPerMonth], [p.hourlyRate, t().edPerHour]].filter(([n]) => +n > 0).map(([n, per]) => `${fmtPay(+n)} ${per}`).join(' + ');
    const rateText = (p) => (+p.commissionRate || 0).toLocaleString(dateLocale(), { maximumFractionDigits: 2 }) + ({ en: '%', ar: '٪' }[trLang()] || ' %');

    /* ── « À partir de » ── Le même champ sous les montants de la paie et sous le taux de commission : chacun son mois. */
    const KINDS = {
      pay: { name: 'payFrom', rule: PayRule.pay, fields: ['baseSalary', 'hourlyRate', 'contractHours'], text: payText, words: () => w() },
      rate: { name: 'rateFrom', rule: PayRule.rate, fields: ['commissionRate'], text: rateText, words: () => w().rate },
    };
    /* Les mêmes mois que le loyer (charges.js › monthOptions) : trois à venir, quarante en tout, le plus récent d'abord. */
    function months(selected) {
      const [y, mo] = today().split('-').map(Number), list = new Set(selected ? [selected] : []);
      for (let i = 3; i > -37; i--) { const d = new Date(Date.UTC(y, mo - 1 + i, 1)); list.add(d.toISOString().slice(0, 7)); }
      return [...list].sort().reverse();
    }
    function fromField({ name, rule, words }, m) {
      const at = rule.since(m), label = words().from, mark = 'data-kt-' + name.toLowerCase();
      if (!at && !rule.worth(m)) return '';
      return `<label class="kt-ed-f kt-ed-wide" data-f="${name}" ${mark}${at ? '' : ' hidden'}>
        <span class="kt-ed-l">${esc(label)}</span>
        <select class="kt-ed-in" name="${name}" aria-label="${esc(label)}"><option value=""${at ? '' : ' selected'}>${esc(w().always)}</option>${months(at).map((mo) => `<option value="${mo}"${mo === at ? ' selected' : ''}>${esc(monthName(mo))}</option>`).join('')}</select>
        <span class="kt-ed-hint" ${mark}-said aria-live="polite"></span>
      </label>`;
    }
    /* Le mois proposé suit les montants : le mois en cours dès qu'ils changent, celui d'avant s'ils reviennent. Un mois
       choisi à la main ne bouge plus. `typed` : les montants, quand la fenêtre ne les demande pas elle-même. */
    function watchFrom({ name, rule, fields, text, words }, root, m, typed) {
      const mark = 'data-kt-' + name.toLowerCase(), box = root.querySelector(`[${mark}]`), pick = box && box.querySelector('select');
      if (!pick) return;
      const at = rule.since(m), said = box.querySelector(`[${mark}-said]`);
      let chosen = false;
      const paint = (e) => {
        if (e && e.target === pick && e.detail !== 'kiwi') chosen = true;
        const field = (n) => { const el = root.querySelector(`[name="${n}"]`); return el ? el.value : 0; };
        const next = typed || Object.fromEntries(fields.map((n) => [n, field(n)]));
        const changed = !rule.same(m, next), want = changed ? today().slice(0, 7) : at;
        if (!chosen && pick.value !== want) { pick.value = want; pick.dispatchEvent(new CustomEvent('change', { bubbles: true, detail: 'kiwi' })); return; }
        box.hidden = !(changed || at);
        const from = pick.value, c = words();
        if (!from) { said.textContent = changed || at ? c.fix : ''; return; }
        const kept = rule.set(m, next, from), before = rule.at(kept, new Date(Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 2, 1)).toISOString().slice(0, 7));
        said.textContent = rule.worth(before) ? c.keeps(monthName(from), text(before)) : c.none(monthName(from));
      };
      root.addEventListener('input', paint);
      root.addEventListener('change', paint);
      paint();
    }
    /* La fiche en lecture : depuis quand vaut le montant, et ce qu'il valait avant. */
    function pastRows({ rule, text, words }, m, row) {
      const steps = rule.history(m).reverse(), c = words();
      if (!steps.length) return '';
      return row(c.from, esc(monthName(steps[0].before)))
        + steps.map((s) => row(c.since(monthName(s.before)), `<span class="kt-pv-num">${esc(text(s) || t().pvNotSet)}</span>`)).join('');
    }
    const payField = (m) => fromField(KINDS.pay, m), rateField = (m) => fromField(KINDS.rate, m);
    const watchPay = (root, m) => { watchFrom(KINDS.pay, root, m); watchFrom(KINDS.rate, root, m); };
    const payPast = (m, row) => pastRows(KINDS.pay, m, row), ratePast = (m, row) => pastRows(KINDS.rate, m, row);
    /* Équipe › Commissions : le taux se tape dans la ligne. Il y avait un taux : depuis quel mois vaut le nouveau ? `save`
       reçoit le mois ('' : depuis le début). Le tout premier vaut pour tous les mois, sans question. */
    function askRate(m, commissionRate, save) {
      const next = { commissionRate }, field = rateField(m), c = w();
      if (!field) { save(''); return; }
      const box = show({
        title: c.rate.title(memberFullName(m), rateText(next)), width: 460, body: `<style>${CSS}</style><div class="kt-lv">${who(m)}${field}</div>`,
        foot: `<button class="kb ghost" data-dismiss>${esc(t().cancel)}</button><button data-activation=write class="kb atlas" data-kt-rate-save>${svgIcon(IC.check, 13)}${esc(c.save)}</button>`,
      });
      watchFrom(KINDS.rate, box.el, m, next);
      box.el.querySelector('[data-kt-rate-save]').addEventListener('click', () => { const from = box.el.querySelector('select').value; box.close(); save(from); });
    }
    /* Le taux affiché n'est pas celui de tous les mois de la période, qui commence en `month` : « dès déc. 2026 ». */
    const rateSince = (m, month) => { const at = PayRule.rate.since(m); return at > month ? w().rate.as(fromISO(at + '-15').toLocaleDateString(dateLocale(), { month: 'short', year: 'numeric' })) : ''; };

    /* ── « Dernier jour » ── */
    const tag = (m) => (m.lastDay ? `<span class="kpg-badge warn" style="margin-top:4px" data-kt-lastday>${esc(w().tag(say(m.lastDay, SHORT)))}</span>` : '');
    const lastDay = (m, row) => (m.lastDay ? row(w().last, esc(say(m.lastDay, LONG))) : '');
    const venueKey = () => teamKey(window.KiwiVenue?.getCurrentVenueData?.() || { type: 'restaurant' });
    const find = (id) => {
      const vt = venueKey(), here = memberState.getMembers(vt).find((x) => x.id === id);
      return { vt, here: !!here, m: here || memberState.getFormer(vt).find((x) => x.id === id) };
    };
    /* Son premier jour, s'il est passé : quelqu'un qui n'a pas commencé peut être retiré aujourd'hui, il n'a aucune paie. */
    const firstDay = (m) => (Former.isDay(m.startDate) && m.startDate <= today() ? m.startDate : '');
    /* Un code de propriétaire ne s'arrête pas avec la fiche (functions/auth/_staff-codes.js › staffRowsOf) : il s'enlève dans Droits.
       Mêmes intitulés que assets/permissions-catalog.js › OWNER_TITLE_LIST, que cette page ne charge pas (tools/team-removal-shift-test.mjs). */
    const OWNER_TITLES = ['proprietaire', 'owner', 'patron', 'direction'];
    const isOwner = (m) => OWNER_TITLES.includes(String(m.function || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
    let shown = null;
    const show = (o) => { if (shown) shown.close(); shown = modal(o); return shown; };
    const who = (m) => `<div class="kt-lv-who"><span class="kt-lv-av" style="background:${AVATAR_COLORS[m.avatarTone] || AVATAR_COLORS.a}">${esc(initials(m.firstName, m.lastName))}</span><span><b>${esc(memberFullName(m))}</b><small>${esc(rolePreview(t(), m.function, m.department))}</small></span></div>`;

    function ask(id) {
      const { vt, here, m } = find(id);
      if (!m) return;
      const c = w(), T = t(), name = memberFullName(m), planned = here && !!m.lastDay, owner = here && isOwner(m), first = firstDay(m);
      /* Retirer quelqu'un en plein service clôt son pointage (functions/api/store.js › closeRemovedShifts) : le gérant doit
         le savoir avant de confirmer. */
      const onNow = (live().members || []).find((x) => x && x.id === id), at = here && onNow && onNow.status !== 'off-duty' && Number(onNow.since) ? new Date(Number(onNow.since)) : null;
      const since = at ? `<p class="is-strong" data-kt-del-onduty>${esc(T.delOnDuty(String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0')))}</p>` : '';
      const box = show({
        title: here ? c.title(name) : c.titleGone, width: 460,
        body: `<style>${CSS}</style><div class="kt-lv">${who(m)}
          <label>${esc(c.last)}<input type="date" data-kt-last value="${esc(m.lastDay || today())}"${here ? '' : ` max="${today()}"`}${first ? ` min="${esc(first)}"` : ''}><span class="kt-lv-err" data-kt-last-err role="alert" hidden></span></label>
          <p data-kt-last-said aria-live="polite"></p>${owner ? `<p class="is-strong" data-kt-last-owner>${esc(c.owner)}</p>` : ''}<p class="is-strong" data-kt-last-lost hidden></p>${since}<p>${esc(c.kept)}</p>
          <button type="button" class="kt-lv-erase" data-action="kt-erase-member" data-arg="${esc(id)}">${esc(c.erase)}</button></div>`,
        foot: `${planned ? `<button data-activation=write class="kb ghost" data-action="kt-stay-member" data-arg="${esc(id)}">${esc(c.stay)}</button>` : `<button class="kb ghost" data-dismiss>${esc(T.cancel)}</button>`}
          <button data-activation=write class="kb" data-action="kt-confirm-delete" data-arg="${esc(id)}"></button>`,
      });
      const q = (s) => box.el.querySelector(s), input = q('[data-kt-last]'), go = q('[data-action="kt-confirm-delete"]');
      const paint = () => {
        const day = input.value, later = here && day > today(), hours = getHours(vt)[id] || {};
        const lost = day ? Object.keys(hours).reduce((sum, d) => (d > day ? sum + (+hours[d] || 0) : sum), 0) : 0;
        q('[data-kt-last-said]').textContent = !Former.isDay(day) ? '' : (!here || owner ? c.gone : later ? c.later : c.now)(say(day, LONG));
        q('[data-kt-last-lost]').hidden = !(lost > 0); q('[data-kt-last-lost]').textContent = lost > 0 ? c.lost(fmtHours(lost)) : '';
        if (q('[data-kt-del-onduty]')) q('[data-kt-del-onduty]').hidden = later;
        go.innerHTML = here && !later ? svgIcon(IC.trash, 13) + esc(c.leave) : svgIcon(IC.check, 13) + esc(c.save);
        go.style.cssText = here && !later ? 'background:var(--danger); color:#fff;' : 'background:var(--atlas); color:var(--paper);';
        wrong('');
      };
      const wrong = (msg) => { const err = q('[data-kt-last-err]'); err.textContent = msg; err.hidden = !msg; if (msg) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); };
      box.wrong = wrong;
      input.addEventListener('input', paint); input.addEventListener('change', paint);
      paint();
    }

    /* Une réponse donnée : la fenêtre et la fiche se ferment, la page se redessine. */
    function settle(m, message) {
      if (!m) return;
      if (shown) { shown.close(); shown = null; }
      try { window.__kiwiTeamProfileDrawer?.close(); } catch (_) {}
      Kiwi.toast(message, { type: 'success' });
      done();
    }
    handlers['kt-delete-member'] = (_el, id) => ask(id);
    handlers['kt-confirm-delete'] = (_el, id) => {
      const { vt, here, m } = find(id), c = w();
      if (!m || !shown) return;
      const day = shown.el.querySelector('[data-kt-last]').value, name = memberFullName(m);
      if (!Former.isDay(day)) return shown.wrong(c.noDay);
      if (firstDay(m) > day) return shown.wrong(c.early(say(firstDay(m), LONG)));
      if (!here && day > today()) return shown.wrong(c.future);
      settle(memberState.leave(vt, id, day), day > today() || !here ? c.tPlanned(name, say(day, LONG)) : c.tLeft(name));
    };
    handlers['kt-stay-member'] = (_el, id) => { const { vt, m } = find(id); if (m) settle(memberState.leave(vt, id, ''), w().tStays(memberFullName(m))); };
    handlers['kt-erase-member'] = (_el, id) => {
      const { m } = find(id), c = w();
      if (!m) return;
      show({
        title: c.eraseT, width: 460, body: `<style>${CSS}</style><div class="kt-lv">${who(m)}<p>${esc(c.eraseP)}</p></div>`,
        foot: `<button class="kb ghost" data-action="kt-delete-member" data-arg="${esc(id)}">${esc(c.back)}</button>
          <button data-activation=write class="kb" data-action="kt-confirm-erase" data-arg="${esc(id)}" style="background:var(--danger); color:#fff;">${svgIcon(IC.trash, 13)}${esc(c.eraseB)}</button>`,
      });
    };
    handlers['kt-confirm-erase'] = (_el, id) => { const { vt, m } = find(id); if (m) settle(memberState.leave(vt, id, '', true), w().tErased(memberFullName(m))); };

    /* Dans Paie, au bout de la ligne de quelqu'un qui est parti : de quoi corriger son dernier jour. */
    const fixDay = (m) => (m.at == null ? '' : `<button type="button" class="kb-icon sm" data-action="kt-delete-member" data-arg="${esc(m.id)}" aria-label="${esc(w().change(memberFullName(m)))}" title="${esc(w().change(memberFullName(m)))}"><i data-icon="edit" aria-hidden="true"></i></button>`);

    return Object.freeze({ payField, rateField, watchPay, payPast, ratePast, tag, fixDay, lastDay, rates: Object.freeze({ ask: askRate, since: rateSince }) });
  }
  window.KiwiTeamParts.leaving = Object.freeze({ create });
})();
