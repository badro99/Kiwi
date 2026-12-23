/* Le calendrier marocain que lit la prévision « À préparer demain ».
 *
 * Ce qu'un outil générique ignore et qui bouge les ventes d'un commerce
 * marocain : Ramadan (la journée s'effondre, le soir prend tout), les deux
 * Aïds, le Mawlid et le 1er Moharram (dates lunaires), les fêtes nationales,
 * le vendredi, les vacances scolaires du ministère et la fin de mois (paie).
 *
 * Pur, sans réseau ni ICU : les dates lunaires sont tabulées (Umm al-Qura + 1
 * jour, l'observation marocaine habituelle : Ramadan 1446 le 2 mars 2025,
 * Aïd al-Fitr le 31 mars 2025, Ramadan 1447 le 19 février 2026). L'annonce
 * officielle peut décaler d'un jour ; la prévision le dit au lieu de le cacher.
 * Les vacances scolaires viennent de la décision ministérielle 047.26 du
 * 3 juillet 2026 (année 2026-2027) et du calendrier 2025-2026.
 *
 * tools/sales-forecast-test.mjs tient ces dates. */

// Fêtes nationales à date fixe (mêmes jours que KiwiMoroccoCalendar, assets/hours-ui.js).
const FIXED = ['01-01', '01-11', '01-14', '05-01', '07-30', '08-14', '08-20', '08-21', '10-31', '11-06', '11-18'];

// Dates lunaires marocaines (Umm al-Qura + 1). ramadan = 1er Ramadan,
// fitr = 1er Chawwal, adha = 10 Dhou al-Hijja, hijri = 1er Moharram, mawlid = 12 Rabia I.
const LUNAR = {
  2025: { ramadan: '2025-03-02', fitr: '2025-03-31', adha: '2025-06-07', hijri: '2025-06-27', mawlid: '2025-09-05' },
  2026: { ramadan: '2026-02-19', fitr: '2026-03-21', adha: '2026-05-28', hijri: '2026-06-17', mawlid: '2026-08-26' },
  2027: { ramadan: '2027-02-09', fitr: '2027-03-10', adha: '2027-05-17', hijri: '2027-06-07', mawlid: '2027-08-15' },
  2028: { ramadan: '2028-01-29', fitr: '2028-02-27', adha: '2028-05-06', hijri: '2028-05-26', mawlid: '2028-08-04' },
};

// Vacances scolaires (enseignement public), bornes incluses.
const SCHOOL = [
  ['2025-06-28', '2025-09-07'], ['2025-10-19', '2025-10-26'], ['2025-12-07', '2025-12-14'],
  ['2026-01-25', '2026-02-01'], ['2026-03-15', '2026-03-22'], ['2026-04-26', '2026-05-03'],
  ['2026-06-28', '2026-08-31'], ['2026-10-18', '2026-10-25'], ['2026-12-06', '2026-12-13'],
  ['2027-01-24', '2027-01-31'], ['2027-03-21', '2027-03-28'], ['2027-05-09', '2027-05-16'],
  ['2027-06-27', '2027-08-31'],
];

const DAY = 86400000;
const at = (day) => Date.parse(day + 'T12:00:00Z');
export const addDays = (day, n) => new Date(at(day) + n * DAY).toISOString().slice(0, 10);
export const dayDiff = (a, b) => Math.round((at(b) - at(a)) / DAY);

/* Les jours fériés (fixes et lunaires) et la période de Ramadan d'une année. */
const yearCache = new Map();
function yearTable(y) {
  if (yearCache.has(y)) return yearCache.get(y);
  const holidays = new Map();
  for (const md of FIXED) holidays.set(`${y}-${md}`, 'national');
  const ramadans = [];
  for (const yy of [y - 1, y, y + 1]) {
    const L = LUNAR[yy];
    if (!L) continue;
    const put = (day, n, kind) => { for (let i = 0; i < n; i += 1) { const d = addDays(day, i); if (d.startsWith(String(y))) holidays.set(d, kind); } };
    put(L.fitr, 2, 'fitr'); put(L.adha, 2, 'adha'); put(L.hijri, 1, 'hijri'); put(L.mawlid, 2, 'mawlid');
    ramadans.push({ start: L.ramadan, end: addDays(L.fitr, -1), fitr: L.fitr });
  }
  const t = { holidays, ramadans };
  yearCache.set(y, t);
  return t;
}

export function holidayOf(day) { return yearTable(+day.slice(0, 4)).holidays.get(day) || null; }

/* { day: 1..30, of: 29|30, toFitr } pendant Ramadan, sinon null. */
export function ramadanOf(day) {
  for (const r of yearTable(+day.slice(0, 4)).ramadans) {
    if (day >= r.start && day <= r.end) return { day: dayDiff(r.start, day) + 1, of: dayDiff(r.start, r.end) + 1, toFitr: dayDiff(day, r.fitr) };
  }
  return null;
}

/* Le prochain Ramadan connu à partir de `day` (en cours compris). */
export function nextRamadan(day) {
  for (const y of [+day.slice(0, 4), +day.slice(0, 4) + 1]) {
    for (const r of yearTable(y).ramadans) if (r.end >= day) return { start: r.start, end: r.end, fitr: r.fitr, inDays: Math.max(0, dayDiff(day, r.start)) };
  }
  return null;
}

export const schoolHoliday = (day) => SCHOOL.some(([a, b]) => day >= a && day <= b);

/* Le jour vu par la prévision : tout ce qui est connu d'avance. Le banc d'essai relit
 * les mêmes jours des milliers de fois : une journée se calcule une fois (figée). */
const seenDays = new Map();
export function calendarFeatures(day) {
  let c = seenDays.get(day);
  if (!c) {
    if (seenDays.size > 1500) seenDays.clear();
    seenDays.set(day, c = Object.freeze(readDay(day)));
  }
  return c;
}
function readDay(day) {
  const dt = new Date(at(day));
  const dow = dt.getUTCDay();
  const dom = dt.getUTCDate();
  const last = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
  const hol = holidayOf(day);
  const ram = ramadanOf(day);
  return {
    dow,
    friday: dow === 5 ? 1 : 0,
    weekend: dow === 0 || dow === 6 ? 1 : 0,
    dom,
    // La paie tombe en fin de mois : les derniers jours et les deux premiers.
    payday: dom >= last - 2 || dom <= 2 ? 1 : 0,
    holiday: hol ? 1 : 0,
    holidayKind: hol,
    eve: !hol && holidayOf(addDays(day, 1)) ? 1 : 0,
    afterHoliday: !hol && holidayOf(addDays(day, -1)) ? 1 : 0,
    ramadan: ram ? 1 : 0,
    ramadanDay: ram ? ram.day : 0,
    lastTenNights: ram && ram.of - ram.day < 10 ? 1 : 0,
    eid: hol === 'fitr' || hol === 'adha' ? 1 : 0,
    school: schoolHoliday(day) ? 1 : 0,
  };
}

export const CALENDAR_SPAN = { from: '2025-01-01', to: '2028-12-31' };
