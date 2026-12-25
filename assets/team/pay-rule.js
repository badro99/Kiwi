/* La règle de la paie : ce qu'une équipe coûte sur des journées (25 déc. 2026).
 *
 * Une seule règle pour le tableau de bord (assets/team.js › payrollFigures) et
 * pour le serveur (functions/api/_payroll-rule.js : Rapports, Dépenses). Elle
 * existait en deux copies tenues au centime près par un test.
 *
 * UN SALAIRE A UN PASSÉ. La fiche porte la paie d'aujourd'hui (`baseSalary`,
 * `hourlyRate`, `contractHours`) et `payHistory` ce qui valait avant :
 *   payHistory: [{ before: '2026-11', baseSalary, hourlyRate, contractHours }]
 * Pour un mois donné, la première étape dont `before` est après ce mois ;
 * sinon la fiche. Une augmentation de novembre ne touche donc pas octobre.
 * `lastDay` (dernier jour travaillé) arrête le salaire et les heures ce jour-là,
 * quel que soit le contrat. Sans l'un ni l'autre, les chiffres sont ceux
 * d'avant, au centime. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KiwiPayRule = api;
})((/** @type {any} */ (globalThis)).window || null, function () {
  /* Un salaire de base est MENSUEL. « À payer · période » l'ajoutait entier
   * aux heures d'une semaine : 7 jours de travail affichaient un mois de paie
   * plus la semaine. On le ramène aux jours de la période (chaque jour pèse
   * 1/longueur de son mois, donc une semaine à cheval reste juste ; un mois
   * entier vaut exactement 1, trois mois 3). Le plafond est PAR MOIS : posé sur
   * la période, il ne retirait qu'un seul mois de salaires d'un trimestre ou
   * d'une année (24 déc. 2026). Et ce que personne n'a saisi n'est pas « 0 ». */
  function periodMonthShare(days) {
    const per = {};
    const sum = days.reduce((acc, d) => {
      const m = /^(\d{4})-(\d{2})/.exec(d || '');
      if (!m) return acc;
      const n = new Date(+m[1], +m[2], 0).getDate();
      per[m[0]] = (per[m[0]] || 0) + 1;
      return per[m[0]] > n ? acc : acc + 1 / n;
    }, 0);
    return Math.min(Object.keys(per).length, sum);
  }
  /* Un membre qui a un salaire ET un taux horaire : le salaire paie les heures
   * de son contrat, le taux ne paie que ce qui dépasse (décision du
   * propriétaire, 20 octobre). « À payer » additionnait les deux, donc
   * chaque heure contractuelle était payée deux fois. Sans heures de contrat
   * saisies, la semaine légale marocaine de 44 h (Code du travail, art. 184).
   * Sans salaire, toutes les heures restent au taux, comme avant. */
  function contractWeekHours(m) {
    const LEGAL_WEEK = 44;
    const w = +(m && m.contractHours) || 0;
    return w > 0 ? w : LEGAL_WEEK;
  }
  function rateFor(m, h, days) {
    const rate = +(m && m.hourlyRate) || 0;
    if (!(rate > 0) || !(h > 0)) return 0;
    // Centièmes de minute et centimes : arrondi unique, demi-centime supérieure.
    const worked = BigInt(Math.round(h * 6000)) * 7n;
    const covered = (+m.baseSalary || 0) > 0
      ? BigInt(Math.round(contractWeekHours(m) * 6000)) * BigInt(days ? days.length : 7) : 0n;
    const excess = worked > covered ? worked - covered : 0n;
    // Conserver aussi les taux importés plus précis qu'un centime par heure.
    const [mantissa, exponent = '0'] = String(rate).toLowerCase().split('e');
    const decimals = (mantissa.split('.')[1] || '').length - Number(exponent);
    const scale = 10n ** BigInt(Math.max(0, decimals));
    const rateCents = BigInt(mantissa.replace('.', '')) * 100n * (10n ** BigInt(Math.max(0, -decimals)));
    const denominator = 42000n * scale;
    return Number((excess * rateCents * 2n + denominator) / (denominator * 2n)) / 100;
  }
  // Paie en centimes entiers, un seul total par semaine partout.
  const payCents = (n) => { const x = +n || 0, c = Math.round(Number(Math.abs(x).toExponential().replace(/e(.+)$/, (_, e) => 'e' + (+e + 2)))); return x < 0 ? -c : c; };

  /* ── Le passé d'un salaire ── */
  const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/, PAY = ['baseSalary', 'hourlyRate', 'contractHours'];
  const amount = (p, k) => { const n = +(p && p[k]) || 0; return n > 0 ? n : 0; };
  const payOf = (p) => ({ baseSalary: amount(p, 'baseSalary'), hourlyRate: amount(p, 'hourlyRate'), contractHours: amount(p, 'contractHours') });
  const samePay = (a, b) => PAY.every((k) => amount(a, k) === amount(b, k));
  const isPaid = (p) => amount(p, 'baseSalary') > 0 || amount(p, 'hourlyRate') > 0;
  function history(m) {
    const list = m && Array.isArray(m.payHistory) ? m.payHistory : [];
    return list.filter((s) => s && MONTH.test(s.before)).sort((a, b) => (a.before < b.before ? -1 : a.before > b.before ? 1 : 0));
  }
  /* La paie d'un mois « 2026-10 ». */
  const payAt = (m, month) => history(m).find((s) => month < s.before) || m;
  /* Le mois depuis lequel vaut la paie d'aujourd'hui ; '' : depuis toujours. */
  const since = (m) => { const h = history(m); return h.length ? h[h.length - 1].before : ''; };
  /* La nouvelle paie `next` à partir du mois `from` ('' : depuis le début). Ce qui valait avant reste, tout ce qui
     suit est remplacé. La même paie avec un mois plus tardif déplace le dernier changement. La toute première paie
     saisie vaut pour tous les mois : il n'y a rien à garder. */
  function setPay(m, next, from) {
    const now = payOf(m), pay = payOf(next), steps = history(m).map((s) => ({ before: s.before, ...payOf(s) }));
    let kept = [];
    if (MONTH.test(from) && (isPaid(now) || steps.some(isPaid))) {
      const last = steps[steps.length - 1];
      if (last && samePay(now, pay) && from > last.before) last.before = from;
      const until = steps.find((s) => s.before >= from) || now;
      kept = [...steps.filter((s) => s.before < from), { before: from, ...payOf(until) }];
    }
    /* Une étape qui vaut la même chose que la suivante ne dit rien. */
    const payHistory = [];
    let after = pay;
    kept.reverse().forEach((s) => { if (!samePay(s, after)) { payHistory.unshift(s); after = s; } });
    return { ...pay, payHistory };
  }
  /* Les jours regroupés par paie ; un seul groupe tant que la paie n'a pas changé. */
  function stretches(m, days) {
    if (!days.length) return [];
    const steps = history(m), out = [];
    if (!steps.length) return [{ pay: m, days }];
    days.forEach((d) => {
      const pay = steps.find((s) => d.slice(0, 7) < s.before) || m, at = out.find((x) => x.pay === pay);
      if (at) at.days.push(d); else out.push({ pay, days: [d] });
    });
    return out;
  }
  const worked = (m, days) => (m.lastDay ? days.filter((d) => d <= m.lastDay) : days);
  const under = (m, days) => (!m.startDate && !m.endDate ? days : days.filter((d) => (!m.startDate || d >= m.startDate) && (!m.endDate || d <= m.endDate)));
  /* Payé à l'heure un de ces jours, même si sa paie d'aujourd'hui n'a plus de taux. */
  const isRated = (m, days) => stretches(m, worked(m, days)).some((p) => amount(p.pay, 'hourlyRate') > 0);
  const hoursOn = (row, days) => days.reduce((s, d) => s + (+row[d] || 0), 0);
  /* Ce que valent les heures d'une paie (une semaine, une quinzaine, un mois). Une paie qui change au milieu d'une
     semaine ne crée pas d'heures supplémentaires : les jours au salaire partagent un seul forfait de contrat, et les
     heures en plus sont payées à chaque taux selon les heures faites sous ce taux. */
  function hoursPay(m, row, days) {
    const parts = stretches(m, days);
    if (parts.length < 2) return parts.length ? rateFor(parts[0].pay, hoursOn(row, days), under(m, days)) : 0;
    const salaried = parts.filter((p) => amount(p.pay, 'baseSalary') > 0), all = salaried.flatMap((p) => p.days);
    const owed = under(m, all), h = hoursOn(row, all);
    const week = salaried.reduce((s, p) => s + contractWeekHours(p.pay) * under(m, p.days).length, 0) / (owed.length || 1);
    return parts.reduce((sum, p) => {
      if (!salaried.includes(p)) return sum + rateFor(p.pay, hoursOn(row, p.days), p.days);
      return h > 0 ? sum + rateFor({ baseSalary: 1, hourlyRate: p.pay.hourlyRate, contractHours: week }, h, owed) * hoursOn(row, p.days) / h : sum;
    }, 0);
  }
  /* Une ligne de Paie, du planning ou de l'export : `h` heures sur `days`, exactement sa part du total (contrat qui
     commence ou finit dans la période, paie changée, départ). `row` : les heures jour par jour ; sans elles, la paie d'aujourd'hui. */
  function hourlyPayFor(m, h, days, row) {
    if (!row) return rateFor(m, h, under(m, days));
    return payCents(hoursPay(m, row, worked(m, days))) / 100;
  }
  function payrollFigures(members, hours, period) {
    let totalHours = 0, variableC = 0, baseC = 0, fullC = 0, partC = 0, onDuty = 0, salaried = 0, rated = 0;
    /* Au-delà d'un mois, chaque mois est sa propre paie : un mois calme ne reprend pas les heures en plus
       déjà payées le mois d'avant. Une semaine, une quinzaine, un mois : une seule paie, comme la fiche. */
    const pays = period.days.length > 31 ? [...new Set(period.days.map((d) => d.slice(0, 7)))].map((mo) => period.days.filter((d) => d.startsWith(mo))) : [period.days];
    members.forEach((m) => {
      const row = hours[m.id] || {}, days = worked(m, period.days), h = hoursOn(row, days);
      if (h > 0) onDuty++;
      totalHours += h;
      const parts = stretches(m, days), latest = parts.length ? parts[parts.length - 1].pay : null;
      if (parts.some((p) => amount(p.pay, 'hourlyRate') > 0)) { rated++; pays.forEach((list) => { variableC += payCents(hoursPay(m, row, worked(m, list))); }); }
      if (!parts.some((p) => amount(p.pay, 'baseSalary') > 0)) return;
      salaried++;
      baseC += payCents(latest.baseSalary);
      /* Un contrat qui commence ou finit DANS la période (Équipe › Date de début / de fin) : son salaire et
         ses heures de contrat ne courent que sur ses jours (scorecard 664). Sans dates, rien ne change. */
      const whole = parts.length === 1 && under(m, days).length === period.days.length;
      if (whole) fullC += payCents(latest.baseSalary);
      else partC += Math.round(parts.reduce((sum, p) => sum + payCents(p.pay.baseSalary) * periodMonthShare(under(m, p.days)), 0));
    });
    const share = periodMonthShare(period.days);
    /* Les contrats entiers gardent leur arrondi unique d'avant ; chaque contrat partiel est arrondi à part. */
    return { totalHours, variablePay: variableC / 100, baseMass: baseC / 100, onDuty, salaried, rated, share, baseDue: (Math.round(fullC * share) + partC) / 100 };
  }
  /* Qui est à payer sur ces jours : l'équipe, et ceux qui l'ont quittée (`former`) s'ils y étaient encore, payés au mois
     ou à l'heure (leurs heures restent peut-être à saisir), ou s'ils y ont des heures. */
  function paidPeople(members, former, hours, days) {
    const here = new Set(members.map((m) => String(m.id)));
    const back = (Array.isArray(former) ? former : []).filter((m) => {
      if (!m || !m.id || !m.lastDay || here.has(String(m.id))) return false;
      const there = worked(m, days);
      return stretches(m, under(m, there)).some((p) => isPaid(p.pay)) || hoursOn((hours || {})[m.id] || {}, there) > 0;
    });
    return back.length ? [...members, ...back] : members;
  }
  return Object.freeze({ periodMonthShare, contractWeekHours, hourlyPayFor, payCents, payrollFigures, history, payAt, since, setPay, samePay, isPaid, isRated, paidPeople });
});
