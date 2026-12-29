/* Kiwi AI · les périodes, dites en un mot et rendues en journées commerciales.
 *
 * Le modèle écrit « last_month », « 2026-11 », « last_3_saturdays », « 2026-12-01..2026-12-15 » ;
 * ce fichier seul calcule les dates. Une date n'est jamais calculée par le modèle. Pur : pas
 * d'horloge, « today » est donné (la journée commerciale en cours de la boutique). */
const DAY = 86400000;
export const at = (d) => Date.parse(d + 'T00:00:00Z');
export const iso = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : '');   // le 31 novembre : Safari dit « Invalid Date », Chrome le 1er décembre
export const add = (d, n) => iso(at(d) + n * DAY);
export const span = (a, b) => Math.round((at(b) - at(a)) / DAY) + 1;
export const dow = (d) => new Date(at(d)).getUTCDay();                       // 0 = dimanche
export const monthEnd = (m) => iso(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0));
export const addMonth = (m, n) => iso(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1)).slice(0, 7);
export const list = (a, b) => { const out = []; for (let d = a; d <= b && out.length < 1500; d = add(d, 1)) out.push(d); return out; };
const WD = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
/* Ramadan au Maroc, premier et dernier jour : la table de functions/api/_forecast-calendar.js, tenue égale par tools/kiwi-ai/core-test.mjs. */
export const RAMADAN = { 2025: ['2025-03-02', '2025-03-30'], 2026: ['2026-02-19', '2026-03-20'], 2027: ['2027-02-09', '2027-03-09'], 2028: ['2028-01-29', '2028-02-26'] };
const monday = (d) => add(d, -((dow(d) + 6) % 7));
const /** @type {any} */ quarter = (y, q) => [`${y}-${String(q * 3 - 2).padStart(2, '0')}-01`, monthEnd(`${y}-${String(q * 3).padStart(2, '0')}`)];
export const quarterOf = (d) => [+d.slice(0, 4), Math.ceil(+d.slice(5, 7) / 3)];

/* → { from, to, days?, key } ; days : une liste de journées non contiguës (les trois derniers samedis). */
export function period(text, today, o) { const p = read(text, today, o); return p && (p.from < '2015-01-01' || span(p.from, p.to) > 4800) ? null : p; }   // Kiwi n'existait pas avant
/* `whole` : la période jusqu'à son terme, pour ce qui regarde devant (une prévision, une échéance) : « cette semaine » va alors jusqu'à dimanche. */
function read(text, today, { ramadan = RAMADAN, whole = false, begin = null } = {}) {
  const s = String(text || '').trim().toLowerCase().replace(/[\s-]*(?:to|→|\.\.\.?)[\s-]*(?=\d{4})/, '..').replace(/ /g, '_'), m = today.slice(0, 7), y = +today.slice(0, 4);
  const P = (from, to, key = s, days) => ({ from, to, key, ...(days ? { days } : {}), live: to >= today && from <= today, future: from > today });
  const till = (end) => (whole ? end : today), clip = ([a, b]) => (!whole && a <= today && b > today ? [a, today] : [a, b]); let x;   // une période en cours s'arrête aujourd'hui, une période future reste entière
  if (s === 'today') return P(today, today);
  if (s === 'yesterday') return P(add(today, -1), add(today, -1));
  if (s === 'tomorrow') return P(add(today, 1), add(today, 1));
  if (s === 'this_week') return P(monday(today), till(add(monday(today), 6)));
  if (s === 'last_week') return P(add(monday(today), -7), add(monday(today), -1));
  if (s === 'next_week') return P(add(monday(today), 7), add(monday(today), 13));
  if (s === 'this_weekend' || s === 'next_weekend') { const sat = add(monday(today), 5); return P(sat, add(sat, 1)); }
  if (s === 'last_weekend') { const sat = add(monday(today), -2); return P(sat, add(sat, 1)); }
  if (s === 'this_month') return P(m + '-01', till(monthEnd(m)));
  if (s === 'last_month') { const k = addMonth(m, -1); return P(k + '-01', monthEnd(k)); }
  if (s === 'next_month') { const k = addMonth(m, 1); return P(k + '-01', monthEnd(k)); }
  if (s === 'rest_of_month') return P(today, monthEnd(m));
  if (s === 'this_quarter') { const [a, b] = quarter(...quarterOf(today)); return P(a, till(b)); }
  if (s === 'last_quarter') { const [yy, q] = quarterOf(today); return P(...quarter(q === 1 ? yy - 1 : yy, q === 1 ? 4 : q - 1)); }
  if (s === 'this_year') return P(y + '-01-01', till(y + '-12-31'));
  if (s === 'last_year') return P(y - 1 + '-01-01', y - 1 + '-12-31');
  if (s === 'all' || s === 'all_time') return P(begin || '2020-01-01', today, 'all');
  if ((x = /^(before_)?ramadan(?:_(\d{4}))?$/.exec(s))) {
    const yy = x[2] ? +x[2] : (ramadan[y] && ramadan[y][0] <= today ? y : y - 1), r = ramadan[yy]; if (!r) return null;
    return x[1] ? P(add(r[0], -span(...r)), add(r[0], -1)) : P(r[0], r[1]);
  }
  if ((x = /^last_(\d{1,3})_days?$/.exec(s))) return P(add(today, 1 - Math.min(400, +x[1])), today);
  if ((x = /^last_(\d{1,2})_weeks?$/.exec(s))) return P(add(monday(today), -7 * +x[1]), add(monday(today), -1));
  if ((x = /^last_(\d{1,2})_months?$/.exec(s))) return P(addMonth(m, -x[1]) + '-01', monthEnd(addMonth(m, -1)));
  if ((x = /^(?:last|next)_(?:(\d{1,2})_)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)s?$/.exec(s))) {
    const w = WD.indexOf(x[2]), n = Math.min(12, +(x[1] || 1)), out = [];
    if (s.startsWith('next')) { let d = add(today, 1); while (dow(d) !== w) d = add(d, 1); for (let i = 0; i < n; i++) out.push(add(d, 7 * i)); }
    else { let d = add(today, -1); while (dow(d) !== w) d = add(d, -1); for (let i = n - 1; i >= 0; i--) out.push(add(d, -7 * i)); }
    return P(out[0], out[out.length - 1], s, out.length > 1 ? out : undefined);
  }
  /* « les week-ends » : les samedis et les dimanches des dernières semaines */
  if ((x = /^last_(\d{1,2})_weekends$/.exec(s))) { const n = Math.max(1, Math.min(12, +x[1])), sat = add(monday(today), -2), out = []; for (let i = n - 1; i >= 0; i--) out.push(add(sat, -7 * i), add(sat, 1 - 7 * i)); return P(out[0], out[out.length - 1], s, out); }
  /* « 2026-11:saturdays » : les samedis de novembre ; « this_year:weekends » */
  if ((x = /^([^:]+):(sunday|monday|tuesday|wednesday|thursday|friday|saturday|weekend)s$/.exec(s))) {
    const p = read(x[1], today, { ramadan, begin }), w = WD.indexOf(x[2]), far = add(today, -1400), out = p && !p.days ? list(p.from < far ? far : p.from, p.to).filter((d) => (w < 0 ? dow(d) % 6 === 0 : dow(d) === w)) : []; return out.length ? { ...P(out[0], out[out.length - 1], s, out.length > 1 ? out : undefined), within: p } : null;
  }
  const ok = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(at(d)) && iso(at(d)) === d;
  if ((x = /^(\d{4})-?q([1-4])$/.exec(s))) return P(...clip(quarter(+x[1], +x[2])));
  if (/^\d{4}$/.test(s)) return P(...clip([s + '-01-01', s + '-12-31']));
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) return P(...clip([s + '-01', monthEnd(s)]));
  if (ok(s)) return P(s, s);
  if ((x = /^(\d{4}-\d{2}(?:-\d{2})?)\.\.(\d{4}-\d{2}(?:-\d{2})?)$/.exec(s))) {
    const a = x[1].length === 7 ? x[1] + '-01' : x[1], b = x[2].length === 7 ? monthEnd(x[2]) : x[2];
    if (ok(a) && ok(b)) return P(...clip(a <= b ? [a, b] : [b, a]));
  }
  if ((x = /^([^.,]+)\.\.([^.,]+)$/.exec(s))) { const a = read(x[1], today, { ramadan, whole }), b = read(x[2], today, { ramadan, whole }); if (a && b) return a.from <= b.from ? P(a.from, a.to > b.to ? a.to : b.to) : P(b.from, a.to > b.to ? a.to : b.to); }
  if (s.includes(',')) { const d = s.split(',').map((v) => v.replace(/_/g, '')).filter(ok).sort(); if (d.length) return P(d[0], d[d.length - 1], s, d); }
  return null;
}

/* « mon meilleur samedi depuis l'ouverture » : les samedis d'avant la première vente ne comptent pas. */
export const opened = (p, first) => { if (!p.within || !p.days || !first || p.from >= first) return p; const days = p.days.filter((d) => d >= first); return days.length > 1 ? { ...p, days, from: days[0] } : p; };
/* Combien de mois dans une période : des mois entiers se comptent un par un, le reste au jour près. */
export const monthsIn = (from, to) => (from.endsWith('-01') && monthEnd(to.slice(0, 7)) === to ? new Set(list(from, to).map((d) => d.slice(0, 7))).size : list(from, to).length / 30.4);
/* La période juste avant, de même longueur et du même genre : le mois d'avant pour un mois,
 * les mêmes jours de la semaine d'avant pour une journée ou une semaine. `year` : un an plus tôt. */
export function against(p, today, kind = 'previous') {
  /* Un jour se juge contre le même jour de la semaine d'avant, et quelques jours contre les mêmes jours : le 1er décembre contre le mardi d'avant, un week-end contre le week-end d'avant. « Ce mois », le 3, reste un mois. */
  const n = span(p.from, p.to), few = n <= 7 && !/month/.test(p.key || ''), whole = !few && p.from.slice(8) === '01' && p.from.slice(0, 7) === p.to.slice(0, 7);
  const P = (from, to, days) => ({ from, to, key: kind, ...(days ? { days } : {}), live: false, future: false });
  /* Une année (ou presque) se compare à la même un an plus tôt, un trimestre au trimestre d'avant, à durée égale. */
  if (kind === 'previous' && n > 200 && !p.days) kind = 'last_year';
  if (kind === 'previous' && !p.days && n > 40 && p.from.slice(8) === '01' && (+p.from.slice(5, 7) - 1) % 3 === 0 && quarterOf(p.from).join() === quarterOf(p.to).join()) {
    const m0 = addMonth(p.from.slice(0, 7), -3), end = monthEnd(addMonth(m0, 2)); return P(m0 + '-01', p.to === monthEnd(p.to.slice(0, 7)) && +p.to.slice(5, 7) % 3 === 0 ? end : [add(m0 + '-01', n - 1), end].sort()[0]);
  }
  if (kind === 'last_year') {
    const back = (d) => { const v = +d.slice(0, 4) - 1 + d.slice(4); return v.endsWith('02-29') ? v.slice(0, 8) + '28' : v; };
    return P(back(p.from), whole && p.to === monthEnd(p.to.slice(0, 7)) ? monthEnd(back(p.from).slice(0, 7)) : back(p.to));
  }
  /* les week-ends d'un mois : autant de semaines en arrière */
  if (p.days && p.within && /:weekends$/.test(p.key || '')) { const w = new Set(p.days.map((d) => monday(d))).size, D = p.days.map((d) => add(d, -7 * w)); return { ...P(D[0], D[D.length - 1], D), weeks: w }; }
  if (p.days) { const back7 = -7 * (/_weekends$/.test(p.key || '') ? p.days.length / 2 : p.days.length), D = p.days.map((d) => add(d, back7)); return P(D[0], D[D.length - 1], D); }
  if (whole) { const k = addMonth(p.from.slice(0, 7), -1), end = monthEnd(k); return P(k + '-01', p.to === monthEnd(p.to.slice(0, 7)) || +p.to.slice(8) > +end.slice(8) ? end : k + p.to.slice(7)); }
  if (few) return P(add(p.from, -7), add(p.to, -7));
  return P(add(p.from, -n), add(p.from, -1));
}

/* « cette semaine » un jeudi, contre « la semaine dernière » : les mêmes premiers jours. Une semaine commencée perd toujours contre une semaine entière. */
export const evenly = (p, q, today) => { const n = span(p.from, p.to); return /^(?:this_|\d{4}(?:-\d\d|-?q\d)?$)/.test(p.key || '') && p.to === today && !p.days && !q.days && q.to < p.from && span(q.from, q.to) > n ? { ...q, to: add(q.from, n - 1), key: 'previous' } : q; };

/* Le nom d'une période, comme on le dit. */
const MONTHS = {
  fr: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'ماي', 'يونيو', 'يوليوز', 'غشت', 'شتنبر', 'أكتوبر', 'نونبر', 'دجنبر'],
};
export const DAYS = {
  fr: ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'], en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  ar: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
};
export const monthName = (m, lang = 'fr') => MONTHS[lang][+m.slice(5, 7) - 1] + (m.length > 4 ? ' ' + m.slice(0, 4) : '');
export function dayName(d, lang = 'fr', { week = true, year = false } = {}) {
  const n = +d.slice(8), mo = MONTHS[lang][+d.slice(5, 7) - 1], w = week ? DAYS[lang][dow(d)] + ' ' : '';
  return w + (lang === 'en' ? `${n} ${mo}` : `${n === 1 && lang === 'fr' ? '1er' : n} ${mo}`) + (year ? ' ' + d.slice(0, 4) : '');
}
export const quarterName = (y, k, lang = 'fr') => (lang === 'en' ? `Q${k} ${y}` : lang === 'ar' ? `الفصل ${['الأول', 'الثاني', 'الثالث', 'الرابع'][k - 1]} ${y}` : `${k}${k === 1 ? 'er' : 'e'} trimestre ${y}`);
/* « les 8 derniers samedis », « les 8 samedis d'avant », « les 3 prochains lundis ». */
function weekly(days, today, lang) {
  const pairs = days.length > 3 && days.length % 2 === 0 && days.every((d, i) => dow(d) === (i % 2 ? 0 : 6) && (i < 2 || d === add(days[i - 2], 7)));
  if (pairs) { const k = days.length / 2, old = days[days.length - 1] < add(today, -8); return { fr: old ? `les ${k} week-ends d’avant` : `les ${k} derniers week-ends`, en: old ? `the ${k} weekends before` : `the last ${k} weekends`, ar: old ? `نهايات الأسبوع الـ${k} التي قبلها` : `آخر ${k} نهايات أسبوع` }[lang]; }
  const n = days.length, w = dow(days[0]); if (n < 2 || !days.every((d, i) => !i || d === add(days[i - 1], 7))) return null;
  const next = days[0] >= today, old = days[n - 1] < add(today, -7), x = DAYS[lang][w], bare = lang === 'ar' ? x.replace(/^ال/, '') : x;
  if (lang === 'fr') return next ? `les ${n} prochains ${x}s` : old ? `les ${n} ${x}s d’avant` : `les ${n} derniers ${x}s`;
  if (lang === 'en') return next ? `the next ${n} ${x}s` : old ? `the ${n} ${x}s before` : `the last ${n} ${x}s`;
  const many = n === 2 ? `يومي ${bare}` : n > 10 ? `${n} يوم ${bare}` : `${n} أيام ${bare}`;
  return next ? `${many} القادمة` : old ? `أيام ${x} الـ${n} التي قبلها` : `آخر ${many}`;
}
/* « les 4 samedis de novembre 2026 », « les 51 dimanches de 2026 ». */
function those(p, today, lang) {
  const pairs = /:weekends$/.test(p.key || ''), n = pairs ? new Set(p.days.map((d) => monday(d))).size : p.days.length, x = DAYS[lang][dow(p.days[0])], In = p.within.key === 'all' ? null : periodName(p.within, today, lang);
  if (lang === 'fr') return `les ${n} ${pairs ? 'week-end' : x}s ${!In ? 'depuis l’ouverture' : /^du /.test(In) ? In : /trimestre/.test(In) ? 'du ' + In : (/^[aeého]/i.test(In) ? 'd’' : 'de ') + In}`;
  if (lang === 'en') return `the ${n} ${pairs ? 'weekend' : x}s ${!In ? 'since you opened' : / to /.test(In) ? 'from ' + In : 'of ' + In}`;
  return `${pairs ? 'نهايات الأسبوع' : 'أيام ' + x} الـ${n} ${In ? 'من ' + In : 'منذ الافتتاح'}`;
}
export function periodName(p, today, lang = 'fr') {
  const Y = p.from.slice(0, 4) !== today.slice(0, 4), one = p.from === p.to;
  const W = { fr: ['aujourd’hui', 'hier', 'demain', 'du', 'au', 'jusqu’à aujourd’hui', 'trimestre'], en: ['today', 'yesterday', 'tomorrow', 'from', 'to', 'so far', 'quarter'], ar: ['اليوم', 'أمس', 'غداً', 'من', 'إلى', 'إلى اليوم', 'الفصل'] }[lang];
  if (p.key === 'all') return { fr: 'depuis le ', en: 'since ', ar: 'منذ ' }[lang] + dayName(p.from, lang, { week: false, year: true });
  if (p.days && p.within) return those(p, today, lang);
  if (p.days && p.weeks) return { fr: `les ${p.weeks} week-ends d’avant`, en: `the ${p.weeks} weekends before`, ar: `نهايات الأسبوع الـ${p.weeks} التي قبلها` }[lang];
  if (p.days) return weekly(p.days, today, lang) || p.days.map((d) => dayName(d, lang, { week: false })).join(', ');
  if (one) return p.from === today ? W[0] : p.from === add(today, -1) ? W[1] : p.from === add(today, 1) ? W[2] : dayName(p.from, lang, { year: Y });
  const m = p.from.slice(0, 7);
  if (p.from.slice(8) === '01' && p.to.slice(0, 7) === m && (p.to === monthEnd(m) || p.to === today)) return monthName(Y ? m : m, lang);
  if (p.from.slice(5) === '01-01' && p.from.slice(0, 4) === p.to.slice(0, 4) && (p.to.slice(5) === '12-31' || p.to === today)) return p.from.slice(0, 4);
  /* « depuis janvier » se compare à l'an dernier, arrêté au même jour. */
  if (p.from === `${today.slice(0, 4) - 1}-01-01` && p.to.slice(0, 4) === p.from.slice(0, 4) && p.to.slice(5) === today.slice(5)) return { fr: 'l’an dernier à la même date', en: 'last year by the same date', ar: 'السنة الماضية في نفس التاريخ' }[lang];
  const sameM = m === p.to.slice(0, 7);
  return lang === 'fr' ? `${W[3]} ${sameM ? +p.from.slice(8) : dayName(p.from, lang, { week: false, year: Y })} ${W[4]} ${dayName(p.to, lang, { week: false, year: Y })}`
    : `${dayName(p.from, lang, { week: false, year: Y })} ${W[4]} ${dayName(p.to, lang, { week: false, year: Y })}`;
}
