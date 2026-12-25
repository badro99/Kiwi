// La règle de la paie, côté serveur : ce que l'équipe coûte sur des journées.
// C'est la règle d'Équipe (assets/team.js › periodMonthShare, hourlyPayFor,
// payrollFigures), recopiée telle quelle parce que les Rapports la lisent ici,
// dans le document `team` du magasin. tools/overheads-test.mjs exécute les deux
// sur les mêmes équipes : une différence d'un centime fait tomber le test.
// Un mois entier vaut un salaire, un trimestre trois : le plafond est par mois,
// jamais par période (tools/payroll-months-test.mjs).
// Salaires : jamais rendus, seulement leur total (voir _overheads.js).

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
function contractWeekHours(m) {
  const LEGAL_WEEK = 44;
  const w = +(m && m.contractHours) || 0;
  return w > 0 ? w : LEGAL_WEEK;
}
function hourlyPayFor(m, h, days) {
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
const payCents = (n) => { const x = +n || 0, c = Math.round(Number(Math.abs(x).toExponential().replace(/e(.+)$/, (_, e) => 'e' + (+e + 2)))); return x < 0 ? -c : c; };
export function payrollFigures(members, hours, period) {
  let totalHours = 0, variableC = 0, baseC = 0, fullC = 0, partC = 0, onDuty = 0, salaried = 0, rated = 0;
  /* Au-delà d'un mois, chaque mois est sa propre paie : un mois calme ne reprend pas les heures en plus
     déjà payées le mois d'avant. Une semaine, une quinzaine, un mois : une seule paie, comme la fiche. */
  const pays = period.days.length > 31 ? [...new Set(period.days.map((d) => d.slice(0, 7)))].map((mo) => period.days.filter((d) => d.startsWith(mo))) : [period.days];
  members.forEach((m) => {
    const row = hours[m.id] || {};
    let h = 0;
    period.days.forEach((d) => { h += (+row[d] || 0); });
    if (h > 0) onDuty++;
    totalHours += h;
    /* Un contrat qui commence ou finit DANS la période (Équipe › Date de début / de fin) : son salaire et
       ses heures de contrat ne courent que sur ses jours (scorecard 664). Sans dates, rien ne change. */
    const under = (days) => days.filter((d) => (!m.startDate || d >= m.startDate) && (!m.endDate || d <= m.endDate));
    const own = under(period.days), whole = own.length === period.days.length;
    if ((+m.hourlyRate || 0) > 0) { rated++; pays.forEach((days) => { variableC += payCents(hourlyPayFor(m, days.reduce((s, d) => s + (+row[d] || 0), 0), under(days))); }); }
    if ((+m.baseSalary || 0) > 0) { salaried++; baseC += payCents(m.baseSalary); if (whole) fullC += payCents(m.baseSalary); else partC += Math.round(payCents(m.baseSalary) * periodMonthShare(own)); }
  });
  const share = periodMonthShare(period.days);
  /* Les contrats entiers gardent leur arrondi unique d'avant ; chaque contrat partiel est arrondi à part. */
  return { totalHours, variablePay: variableC / 100, baseMass: baseC / 100, onDuty, salaried, rated, share, baseDue: (Math.round(fullC * share) + partC) / 100 };
}
