/* Planning payroll-view. Exports: renderHoursPane, updateHourTotals, payTiles, payrollAccess, renderPayrollBody.
 * Reads injected helpers: AVATAR_COLORS, IC, Kiwi, buildPeriod, correctionsHtml, dateLocale, deferredMark, esc, fmtHours, fmtMad, fmtPay, fixLastDay, getFormer, getHours, getMembers, handlers, hourlyPayFor, initials, isRated, jobName, lastDayTag, live, memberFullName, pad, paidMembers, payCents, payrollFigures, periodNavigatorHtml, periodPillsHtml, rates, render, renderPlanningPane, saveCustomTeams, shiftHours, svgIcon, t, teamKey, toISO, trLang.
 * Reads window: KiwiConfig, KiwiVenue, __kiwiRole, __kiwiTeamV2. Mutable UI state is private to this factory. */
export function createPayrollView({ AVATAR_COLORS, IC, Kiwi, buildPeriod, correctionsHtml, dateLocale, deferredMark, esc, fmtHours, fmtMad, fmtPay, fixLastDay, getFormer, getHours, getMembers, handlers, hourlyPayFor, initials, isRated, jobName, lastDayTag, live, memberFullName, pad, paidMembers, payCents, payrollFigures, periodNavigatorHtml, periodPillsHtml, rates, render, renderPlanningPane, saveCustomTeams, shiftHours, svgIcon, t, teamKey, toISO, trLang }) {
  let payTab = 'planning';
  /* Onglet « Commissions » de la page Équipe (assets/planning/seller-commissions.js,
     rendu par renderCommissionsPane, appelé par team.js) : seulement avec
     l'option « Commissions vendeurs » du commerce (kiwi-admin) ET le kit 2027
     du tableau de bord, pour le propriétaire. Le module se charge à la première
     ouverture ; il vivait sous Paie & planning, il est passé dans Équipe. */
  const commissionsOn = () => window.KiwiConfig?.features?.sellerCommissions === true
    && document.documentElement.getAttribute('data-skin-2027') === 'dashboard' && payrollAccess() === 'full';
  const commissionsWait = { pane: () => '<section class="kpg-card kt-com-state" data-kt-commissions="loading"></section>', forget() {},
    tabLabel: () => ({ fr: 'Commissions', en: 'Commissions', ar: 'العمولات' })[trLang()] || 'Commissions' };
  let commissions = null;
  function commissionsView() {
    if (commissions) return commissions;
    commissions = commissionsWait;
    import('./seller-commissions.js?v=5').then((m) => {
      commissions = m.createSellerCommissions({ esc, fmtPay, trLang, rates, render, slug: () => Kiwi?.__teamProfileCore?.teamSlug?.() || '', members: () => getMembers(teamKey(window.KiwiVenue?.getCurrentVenueData?.() || { type: 'restaurant' })), saveMembers: saveCustomTeams, initials, avatarColors: AVATAR_COLORS, memberName: memberFullName, roleName: jobName, toast: (msg) => Kiwi?.toast?.(msg, { type: 'success' }), pickerMode: () => window.KiwiConfig?.features?.sellerPicker === true });
      render();
    }).catch(() => { commissions = null; });
    return commissions;
  }
  /* La paie est calculée au centime (hourlyPayFor) et affichée au centime par
     fmtPay (équipe, centimes entiers), comme la grille de planning : une
     semaine, un seul total. */

  /* Un jour après son dernier jour (team/leaving.js) : la case se lit, ne s'écrit plus, et n'est pas payée. */
  const afterLast = (m, d) => !!m.lastDay && d > m.lastDay;

  function renderHoursPane(T, venue, venueType, members, options = {}) {
    const root = window.__kiwiTeamV2;
    const periodKind = root.periodKind || 'week';
    const period = buildPeriod(periodKind);
    const hours = getHours(venueType);
    /* Ensure rows exist for every member */
    members.forEach(m => {
      if (!hours[m.id]) hours[m.id] = {};
      period.days.forEach(d => { if (hours[m.id][d] == null) hours[m.id][d] = 0; });
    });

    const locked = root.periodLocked;
    let grandHours = 0, grandCents = 0, anyRated = false;
    const excluded = [];

    const headDays = period.days.map(d => {
      const dt = new Date(d + 'T12:00:00Z');
      const dayLbl = dt.toLocaleDateString(dateLocale(), { weekday: 'short', timeZone: 'UTC' });
      return `<th class="kt-day-head"><span class="d">${pad(dt.getUTCDate())}</span><span class="m">${dayLbl}</span></th>`;
    }).join('');

    /* « Aujourd'hui » est le jour du magasin (son fuseau, son seuil de 5 h),
       comme l'ancre de la période : pas la date de l'appareil du gérant. */
    let today = '';
    try { today = window.KiwiPlanningCore?.storeToday?.() || ''; } catch (_) {}
    if (!today) today = toISO(new Date());
    const rows = members.map(m => {
      const row = hours[m.id] || {};
      let total = 0;
      const cells = period.days.map(d => {
        const v = +(row[d] || 0), off = afterLast(m, d);
        if (!off) total += v;
        const isToday = (d === today);
        const lbl = new Date(d + 'T12:00:00Z').toLocaleDateString(dateLocale(), { weekday: 'short', day: 'numeric', timeZone: 'UTC' });
        return `<td class="kt-day-cell${isToday ? ' today' : ''}${locked || off ? ' locked' : ''}" data-l="${esc(lbl)}">
          <input type="text" inputmode="decimal" aria-label="${esc(T.tabHours + ' · ' + memberFullName(m) + ' · ' + d)}" value="${esc(fmtHours(v))}" data-hours-value="${v}" data-kt-hour data-mid="${esc(m.id)}" data-day="${esc(d)}" ${locked || off ? 'disabled' : ''} />${deferredMark(venueType, m.id, d)}
        </td>`;
      }).join('');
      /* Sans taux horaire, Kiwi ne calcule rien : « 0 MAD » pour une semaine
         travaillée se lisait comme un salaire nul. */
      const rated = isRated(m, period.days);
      const pay = rated ? hourlyPayFor(m, total, period.days, row) : 0;
      grandHours += total;
      grandCents += payCents(pay);
      if (rated) anyRated = true; else excluded.push(memberFullName(m));
      const tone = m.avatarTone || 'a';
      return `
        <tr>
          <td class="kt-h-member">
            <span class="kt-av" style="background:${AVATAR_COLORS[tone] || AVATAR_COLORS.a}">${esc(initials(m.firstName, m.lastName))}</span>
            <div>
              <div class="n">${esc(memberFullName(m))}</div>
              <div class="r">${esc(jobName(m.function))}</div>
              ${m.lastDay ? lastDayTag(m) : ''}
            </div>${m.lastDay ? fixLastDay(m) : ''}
          </td>
          ${cells}
          <td class="kt-h-total mono k" data-l="${esc(T.hTotal)}"><b>${fmtHours(total)}</b></td>
          <td class="kt-h-pay mono" data-l="${esc(T.hPay)}">${rated ? `<b>${fmtPay(pay)}</b><span>MAD</span>` : `<b title="${esc(T.noRate)}">·</b>`}</td>
        </tr>
      `;
    }).join('');

    const partial = ({ fr: 'Total partiel, taux manquant : ', en: 'Partial total, missing rate: ', ar: 'مجموع جزئي، أجر الساعة غير محدد: ' })[trLang()] || 'Total partiel, taux manquant : ';
    const ic = (name) => `<i data-icon="${name}" aria-hidden="true"></i>`;
    /* Saisie rapide, import, export et validation : sur Paie & planning ils sont dans l'en-tête (payrollHead,
       la validation y est l'unique bouton plein) ; sur Équipe, dont l'en-tête a déjà son bouton plein et son export, les trois autres sont au-dessus de la grille. */
    const actions = options.head ? '' : `<div class="kpg-toolbar">
          <button class="kb sm" type="button" data-action="kt-quick-entry">${ic('add')}<span>${esc(T.hQuickEntry)}</span></button>
          <button data-activation=write class="kb sm" type="button" data-action="kt-import-csv">${ic('upload')}<span>${esc(T.hImport)}</span></button>
          <button data-activation=write class="kb sm" type="button" data-action="${locked ? 'kt-unlock-period' : 'kt-validate-period'}">
            ${locked ? ic('lock_open') : ic('check')}<span>${esc(locked ? T.hUnlock : T.hValidate)}</span>
          </button>
        </div>`;

    return `
      <div class="kpg-toolbar" data-zone="toolbar">${periodPillsHtml(T)}${periodNavigatorHtml(T, period)}</div>
      ${options.figures || ''}
      <div data-zone="content">
      ${correctionsHtml(venueType)}
      <section class="kpg-card">
        <div class="kpg-card-head">
          <h2>${esc(T.tabHours)}</h2>
          ${locked ? `<span class="kpg-badge good">${esc(T.hLocked)}</span>` : ''}
        </div>
        ${actions}
        <p class="kt-plan-hint">${esc(T.precisionHint)}</p>
        <div class="kt-table-wrap" tabindex="0" role="region" aria-label="${esc(T.tabHours)}">
          <table class="kt-table kt-h-table kpg-rows">
            <thead>
              <tr>
                <th class="kt-h-memberhead">${esc(T.hMember)}</th>
                ${headDays}
                <th class="kt-h-totalhead">${esc(T.hTotal)}</th>
                <th class="kt-h-totalhead">${esc(T.hPay)}</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
            <tfoot>
              <tr>
                <td class="kt-h-foot-label">${esc(T.hFooterLabel)}</td>
                <td colspan="${period.days.length}"></td>
                <td class="kt-h-foot-tot mono"><b>${fmtHours(grandHours)}</b></td>
                <td class="kt-h-foot-tot mono">${anyRated ? `<b>${fmtPay(grandCents / 100)}</b><span>MAD</span>${excluded.length ? `<span>${esc(partial + excluded.join(', '))}</span>` : ''}` : `<b title="${esc(T.noRate)}">·</b>`}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
      </div>
    `;
  }

  handlers['kt-paytab'] = (_el, kind) => {
    if (kind !== 'planning' && kind !== 'hours') return;
    payTab = kind;
    render();
  };
  /* Reporter le planifié sur le réel. Le planning ne paie personne tout seul :
   * la paie ne lit QUE la grille des heures, sinon une semaine prévue puis
   * annulée partirait quand même en salaire. Un jour laissé vide au planning
   * n'écrase pas l'heure déjà saisie — on ne remplace que ce qui a été décidé. */
  handlers['kt-plan-apply'] = () => {
    const root = window.__kiwiTeamV2;
    if (root.periodLocked) return;
    const T = t();
    const vt = teamKey(window.KiwiVenue?.getCurrentVenueData?.() || { type: 'restaurant' });
    const period = buildPeriod(root.periodKind || 'week');
    const shifts = root.shiftsByVenue[vt] || {};
    const hours = root.hoursByVenue[vt] || (root.hoursByVenue[vt] = {});
    let n = 0;
    getMembers(vt).forEach((m) => {
      const row = shifts[m.id] || {};
      period.days.forEach((d) => {
        if (!row[d] || afterLast(m, d)) return;
        if (!hours[m.id]) hours[m.id] = {};
        // Exact, à la minute : arrondir au centième d'heure payait 7,17 h pour
        // 7 h 10 (_worked-hours.js). La grille affiche en heures et minutes
        // (fmtHours) ; seul le calcul final de la paie arrondit, au centime.
        hours[m.id][d] = shiftHours(row[d]);
        n++;
      });
    });
    if (!n) { Kiwi.toast(T.plNothing, { type: 'pend' }); return; }
    saveCustomTeams();
    payTab = 'hours';                    // montrer le résultat, pas le formulaire
    render();
    Kiwi.toast(T.plApplied(n), { type: 'success' });
  };

  /* Live-edit of an hour cell — keeps focus, only refreshes totals. */
  document.addEventListener('input', (e) => {
    const t2 = e.target;
    if (!t2.matches || !t2.matches('[data-kt-hour]')) return;
    if (!live.pageActive) return;
    if (window.__kiwiTeamV2.periodLocked) return;
    const mid = t2.getAttribute('data-mid');
    const day = t2.getAttribute('data-day');
    const venue = window.KiwiVenue?.getCurrentVenueData?.();
    // teamKey(), NOT venue.type. A real store is keyed by its venue ID; keying the
    // WRITE by type parked every hour the owner typed in hoursByVenue['boutique']
    // while every READ (getHours → teamKey) looked under the venue id. So the cell
    // accepted the number, the totals never moved, and nothing survived a reload —
    // on this page and on Équipe → Heures travaillées alike.
    const vt = teamKey(venue || { type: 'restaurant' });
    const text = String(t2.value).trim().replace(',', '.');
    const valid = /^(?:\d+(?:\.\d+)?|\.\d+)$/.test(text) && Number(text) <= 24;
    t2.setCustomValidity(valid ? '' : ({ fr: 'Saisissez un nombre entre 0 et 24.', en: 'Enter a number between 0 and 24.', ar: 'أدخل عددا بين 0 و24.' })[trLang()] || 'Saisissez un nombre entre 0 et 24.');
    if (!valid) { t2.reportValidity(); return; }
    const hours = window.__kiwiTeamV2.hoursByVenue[vt] || (window.__kiwiTeamV2.hoursByVenue[vt] = {});
    if (!hours[mid]) hours[mid] = {};
    const val = Number(text);
    t2.dataset.hoursValue = String(val);
    hours[mid][day] = val;
    updateHourTotals();
    saveCustomTeams();          // an hour typed is payroll data — persist it
  });

  document.addEventListener('focusin', (e) => {
    const input = e.target;
    if (!input.matches || !input.matches('[data-kt-hour]')) return;
    // Lecture seule tant qu'on ne tape rien : l'heure exacte reste stockée.
    input.value = String(Math.round((Number(input.dataset.hoursValue) || 0) * 100) / 100);
    input.select();
  });

  document.addEventListener('focusout', (e) => {
    const input = e.target;
    if (!input.matches || !input.matches('[data-kt-hour]')) return;
    input.value = fmtHours(input.dataset.hoursValue);
  });

  function updateHourTotals() {
    // The grid lives in the Équipe section OR in the Paie & planning genpage —
    // same markup, two hosts. Looking only for [data-equipe-root] meant editing an
    // hour on Paie updated the store and refreshed nothing.
    const root = (live.pageMode === 'payroll'
      ? document.querySelector('.dash-genpage')
      : null) || document.querySelector('[data-equipe-root]');
    if (!root) return;
    const venue = window.KiwiVenue?.getCurrentVenueData?.() || { type: 'restaurant' };
    const vt = teamKey(venue);
    const hours = getHours(vt);
    /* Les jours de la PÉRIODE affichée, pas toutes les heures jamais saisies :
       taper 8 h un mardi faisait sauter le total de la ligne à la somme de
       toutes les semaines passées. */
    const period = buildPeriod(window.__kiwiTeamV2.periodKind || 'week');
    const members = paidMembers(vt, period.days);
    const lines = new Map([...root.querySelectorAll('table.kt-h-table tbody tr')].map((tr) => [tr.querySelector('[data-mid]')?.dataset.mid, tr]));
    let grandH = 0, grandPC = 0;
    members.forEach((m) => {
      const row = hours[m.id] || {};
      const tot = period.days.reduce((a, d) => a + (afterLast(m, d) ? 0 : +row[d] || 0), 0);
      const pay = hourlyPayFor(m, tot, period.days, row);
      grandH += tot; grandPC += payCents(pay);
      const tr = lines.get(m.id);
      if (tr) {
        const totalCell = tr.querySelector('.kt-h-total b');
        const payCell   = tr.querySelector('.kt-h-pay b');
        if (totalCell) totalCell.textContent = fmtHours(tot);
        if (payCell && isRated(m, period.days)) payCell.textContent = fmtPay(pay);
      }
    });
    const footTot = root.querySelectorAll('table.kt-h-table tfoot .kt-h-foot-tot b');
    if (footTot[0]) footTot[0].textContent = fmtHours(grandH);
    if (footTot[1] && members.some((m) => isRated(m, period.days))) footTot[1].textContent = fmtPay(grandPC / 100);

    // On Paie & planning the band above the grid is the headline the owner reads
    // ("à payer · période"). Keep it in step with the cell they just typed in,
    // rather than making them leave the page and come back to see the new total.
    if (live.pageMode === 'payroll') {
      const pt = payTiles(t(), payrollFigures(members, vt, period), period, members.length, members);
      const vals = root.querySelectorAll('.kx-kpi-strip .kx-kpi .v');
      const subs = root.querySelectorAll('.kx-kpi-strip .kx-kpi .d');
      pt.forEach((x, i) => { if (vals[i]) vals[i].innerHTML = unitHtml(x.v); if (subs[i]) subs[i].textContent = x.sub; });
    }
  }

  /* « À payer » et le relevé disent le même montant (scorecard, fenêtre de paie) : le relevé met
   * la commission de la période dans le brut (pay-statement.js, /api/commissions par salarié),
   * la tuile l'ajoute aussi, lue au même endroit, pour les mêmes salariés. Commerce sans
   * l'option : rien n'est lu. Tant que la lecture n'est pas faite, ou si elle échoue, la tuile
   * le dit au lieu d'afficher un total qui ne serait pas celui du relevé. */
  const comCache = new Map();   // 'from|to|taux de l'équipe' → { state: 'loading'|'ok'|'error', byId }
  const COM_COPY = { fr: { incl: (a) => 'dont ' + a + ' de commissions', wait: 'commissions en lecture', off: 'commissions non lues, le relevé les ajoutera' },
    en: { incl: (a) => 'including ' + a + ' of commissions', wait: 'reading commissions', off: 'commissions not read, the statement will add them' },
    ar: { incl: (a) => 'منها ' + a + ' عمولات', wait: 'قراءة العمولات', off: 'لم تُقرأ العمولات، سيضيفها الكشف' } };
  function periodCommission(period, members) {
    if (window.KiwiConfig?.features?.sellerCommissions !== true || !period?.days?.length) return null;
    const slug = Kiwi?.__teamProfileCore?.teamSlug?.() || '';
    if (!slug) return null;
    const key = [period.days[0], period.days[period.days.length - 1], ...(members || []).map((m) => (+m.commissionRate || 0) + JSON.stringify(m.rateHistory || ''))].join('|');
    let entry = comCache.get(key);
    if (!entry) {
      entry = { state: 'loading' }; comCache.set(key, entry);
      import('./pay-statement-archive.js?v=8').then((m) => m.createArchive(slug).commissions(period))
        .then((byId) => { comCache.set(key, { state: 'ok', byId: byId || {} }); }, () => { comCache.set(key, { state: 'error' }); })
        .then(() => { try { render(); } catch (_) {} });
    }
    if (entry.state !== 'ok') return { state: entry.state, cents: 0 };
    const ids = new Set((members || []).map((m) => String(m && m.id)));
    let cents = 0;
    for (const [id, c] of Object.entries(entry.byId)) if (ids.has(String(id)) && Number.isSafeInteger(c) && c > 0) cents += c;
    return { state: 'ok', cents };
  }

  /* « 10 836,39 MAD » : le nombre, puis l'unité en petit, comme sur toutes les pages. */
  const unitHtml = (v) => /\sMAD$/.test(v) ? esc(v.replace(/\sMAD$/, '')) + '<span class="u">MAD</span>' : esc(v);

  function payTiles(T, f, period, count, members) {
    const whole = f.share >= 0.999;
    const com = members ? periodCommission(period, members) : null, cc = COM_COPY[trLang()] || COM_COPY.fr;
    const due = (f.salaried || f.rated) ? fmtPay((payCents(f.baseDue) + payCents(f.variablePay) + (com ? com.cents : 0)) / 100) + ' MAD' : (com && com.cents > 0 ? fmtPay(com.cents / 100) + ' MAD' : '·');
    const dueSub = (f.salaried || f.rated)
      ? (whole || !f.salaried ? T.payStatDueSub(period.startFr, period.endFr) : T.payStatDueProrata(period.startFr, period.endFr, period.days.length))
      : (com && com.cents > 0 ? '' : T.payStatNone);
    const comSub = !com ? '' : com.state === 'loading' ? cc.wait : com.state === 'error' ? cc.off : com.cents > 0 ? cc.incl(fmtPay(com.cents / 100) + ' MAD') : '';
    return [
      { v: due, sub: [dueSub, comSub].filter(Boolean).join(' · ') },
      { v: fmtHours(f.totalHours), sub: T.payStatHoursSub },
      { v: f.rated ? fmtPay(f.variablePay) + ' MAD' : '·', sub: f.rated ? T.payStatVarSub : T.noRate },
      { v: f.salaried ? fmtPay(f.baseMass) + ' MAD' : '·',
        sub: f.salaried ? T.payStatBaseMonthly(f.salaried, count) : T.statPayrollNone },
    ];
  }

  function payrollAccess() {
    const role = window.__kiwiRole || 'owner';
    const payrollEnabled = window.KiwiConfig?.features?.payroll !== false;
    return role === 'staff' ? 'none' : role === 'manager' || !payrollEnabled ? 'planning' : 'full';
  }

  const docsLabels = () => ({ pdf: ({ fr:'Relevé de paie PDF', en:'Pay statement PDF', ar:'كشف الأجر PDF' })[trLang()], all: ({ fr:'Relevés de toute l’équipe', en:'Statements for all employees', ar:'كشوف جميع الموظفين' })[trLang()] });
  /* L'en-tête de Paie & planning : une action pleine, la dernière (Publier le planning, ou Valider la période
     sur l'onglet des heures) ; les relevés, la saisie rapide et l'import sous « Plus d'actions ». Sans personne, rien. */
  function payrollHead(T, access = payrollAccess(), count = 1, here = count) {
    if (!count) return '';
    const ic = (name) => `<i data-icon="${name}" aria-hidden="true"></i>`;
    const publish = `<button data-activation=write class="kb atlas" type="button" data-action="kt-plan-publish">${ic('send')}<span>${esc(({ fr:'Publier le planning', en:'Publish schedule', ar:'نشر الجدول' })[trLang()])}</span></button>`;
    if (access === 'planning') return publish;
    const d = docsLabels();
    const slip = `<button class="kb" type="button" data-action="payslip-pdf">${ic('picture_as_pdf')}<span>${esc(d.pdf)}</span></button>`;
    const docs = slip + `<button class="kb" type="button" data-action="generate-payslips">${ic('description')}<span>${esc(d.all)}</span></button>`;
    if (payTab === 'planning') return here ? Kiwi.pageMore(docs) + publish : slip;   // toute l'équipe est partie : rien à publier
    const locked = window.__kiwiTeamV2.periodLocked;
    const more = docs + `<button class="kb" type="button" data-action="kt-quick-entry">${ic('add')}<span>${esc(T.hQuickEntry)}</span></button><button data-activation=write class="kb" type="button" data-action="kt-import-csv">${ic('upload')}<span>${esc(T.hImport)}</span></button>`;
    return Kiwi.pageMore(more) + `<button data-activation=money class="kb" type="button" data-action="kt-export-csv">${ic('download')}<span>${esc(T.hExport)}</span></button>`
      + `<button data-activation=write class="kb atlas" type="button" data-action="${locked ? 'kt-unlock-period' : 'kt-validate-period'}">${locked ? ic('lock_open') : ic('check')}<span>${esc(locked ? T.hUnlock : T.hValidate)}</span></button>`;
  }

  function renderPayrollBody(T, venue, venueType, members, access = payrollAccess()) {
    return `<div class="dash-equipe">${payrollBody(T, venue, venueType, members, access)}</div>`;
  }

  function payrollBody(T, venue, venueType, members, access) {
    const period = buildPeriod(window.__kiwiTeamV2.periodKind || 'week');
    const ic = (name) => `<i data-icon="${name}" aria-hidden="true"></i>`;
    /* Ceux qui sont partis gardent leur ligne et leur paie sur les jours où ils y étaient ; le planning, lui, ne montre que l'équipe. */
    const paid = access === 'full' ? paidMembers(venueType, period.days) : members;
    const nobody = `
        <section class="kx-empty" data-zone="content">
          <span class="ico">${ic('group')}</span>
          <h3>${esc(T.payEmptyH)}</h3>
          <p>${esc(T.payEmptyP)}</p>
          <button data-activation=write class="kb atlas" type="button" data-action="nav-equipe">${ic('add')}<span>${esc(T.addMember)}</span></button>
        </section>`;
    if (!paid.length && !(access === 'full' && getFormer(venueType).length)) return nobody;
    if (access === 'planning') {
      return renderPlanningPane(T, venue, venueType, members, { showCosts: false });
    }
    const tab = (kind, label) => `<button data-kpg-item class="${payTab === kind ? 'on' : ''}" type="button" aria-pressed="${payTab === kind}" data-action="kt-paytab" data-arg="${kind}">${esc(label)}</button>`;
    const tabs = `<div class="kpg-tabs" data-kpg-lens data-zone="tabs">${tab('planning', T.tabPlanning)}${tab('hours', T.tabRealised)}</div>`;
    /* Toute l'équipe est partie : ses semaines, ses heures et ses relevés restent à un clic. */
    if (!(payTab === 'planning' ? members : paid).length) return `${tabs}<div class="kpg-toolbar" data-zone="toolbar">${periodPillsHtml(T)}${periodNavigatorHtml(T, period)}</div>${nobody}`;
    const f = payrollFigures(paid, venueType, period);
    const tile = (label, value, sub) => `<div class="kx-kpi"><div class="l">${esc(label)}</div><div class="v">${value}</div><div class="d">${esc(sub)}</div></div>`;
    const pt = payTiles(T, f, period, paid.length, paid);
    const figures = `<div class="kx-kpi-strip" data-zone="figures">${[T.payStatDue, T.payStatHours, T.payStatVar, T.payStatBase].map((l, i) => tile(l, unitHtml(pt[i].v), pt[i].sub)).join('')}</div>`;
    return `
      ${tabs}
      ${payTab === 'planning'
          ? renderPlanningPane(T, venue, venueType, members, { showCosts: true })
          : renderHoursPane(T, venue, venueType, paid, { head: true, figures })}`;
  }

  renderPayrollBody.head = payrollHead;   /* l'en-tête de la page, lu par team.js (l'interface du module ne bouge pas) */

  /* Équipe › Commissions : la période (même barre d'outils que Paie), puis le classement. */
  function renderCommissionsPane(T) {
    const period = buildPeriod(window.__kiwiTeamV2.periodKind || 'week');
    return `<div class="kpg-toolbar" data-zone="toolbar">${periodPillsHtml(T)}${periodNavigatorHtml(T, period)}</div>
      <div data-zone="content">${commissionsView().pane(period)}</div>`;
  }

  function commissionsLabel() { return commissionsView().tabLabel(); }
  function forgetCommissions() { commissionsView().forget(); comCache.clear(); }   // rouvrir l'onglet relit les ventes

  return Object.freeze({ renderHoursPane, updateHourTotals, payTiles, payrollAccess, renderPayrollBody, renderCommissionsPane, commissionsOn, commissionsLabel, forgetCommissions });
}
