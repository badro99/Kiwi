// La règle de la paie, côté serveur : ce que l'équipe coûte sur des journées.
// C'est la règle d'Équipe (assets/team.js › periodMonthShare, hourlyPayFor,
// payrollFigures), recopiée telle quelle parce que les Rapports la lisent ici,
// dans le document `team` du magasin. tools/overheads-test.mjs exécute les deux
// sur les mêmes équipes : une différence d'un centime fait tomber le test.
// Salaires : jamais rendus, seulement leur total (voir _overheads.js).

function periodMonthShare(days) {
  return days.reduce((acc, d) => {
    const m = /^(\d{4})-(\d{2})/.exec(d || '');
    if (!m) return acc;
    return acc + 1 / new Date(+m[1], +m[2], 0).getDate();
  }, 0);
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
  members.forEach((m) => {
    const row = hours[m.id] || {};
    let h = 0;
    period.days.forEach((d) => { h += (+row[d] || 0); });
    if (h > 0) onDuty++;
    totalHours += h;
    /* Un contrat qui commence ou finit DANS la période (Équipe › Date de début / de fin) : son salaire et
       ses heures de contrat ne courent que sur ses jours (scorecard 664). Sans dates, rien ne change. */
    const own = period.days.filter((d) => (!m.startDate || d >= m.startDate) && (!m.endDate || d <= m.endDate)), whole = own.length === period.days.length;
    if ((+m.hourlyRate || 0) > 0) { rated++; variableC += payCents(hourlyPayFor(m, h, whole ? period.days : own)); }
    if ((+m.baseSalary || 0) > 0) { salaried++; baseC += payCents(m.baseSalary); if (whole) fullC += payCents(m.baseSalary); else partC += Math.round(payCents(m.baseSalary) * Math.min(1, periodMonthShare(own))); }
  });
  const share = Math.min(1, periodMonthShare(period.days));
  /* Les contrats entiers gardent leur arrondi unique d'avant ; chaque contrat partiel est arrondi à part. */
  return { totalHours, variablePay: variableC / 100, baseMass: baseC / 100, onDuty, salaried, rated, share, baseDue: (Math.round(fullC * share) + partC) / 100 };
}
