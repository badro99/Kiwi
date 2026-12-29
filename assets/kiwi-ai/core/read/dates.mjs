/* Kiwi AI · les dates plus fines qu'un mois ou qu'une semaine entière : « le 12 », « la 2e semaine de novembre »,
 * « le week-end du 12 », « il y a 3 jours », « depuis lundi », « du 1er au 15 », « fin novembre », « من الاثنين حتى الجمعة ».
 *
 * `finer(x)` rend des groupes de règles que when.mjs pose à leur place, avant les siennes plus larges : une fois
 * « semaine » et « 7 décembre » lus chacun de leur côté, il ne reste plus de semaine du 7 décembre. */
import { numWord, toNum } from './norm.mjs';
import { add, addMonth, at, dow, iso, monthEnd } from '../period.mjs';

const two = (n) => String(n).padStart(2, '0'), real = (v) => (iso(at(v)) === v ? v : null);
const ORD = '[1-5] (?:er|ere|e|eme|em|ieme|st|nd|rd|th)|premiere?|deuxieme|seconde?|troisieme|quatrieme|cinquieme|derniere?|first|second|third|fourth|fifth|last', ORDA = '(?:ال|ل|لل)?(?:اولي?|لول[يه]?|ثانيه?|تانيه?|ثالثه?|تالته?|رابعه?|اخيره?)';
const nth = (w) => (/dern|last|اخير/.test(w) ? -1 : /^1|prem|first|اول|لول/.test(w) ? 1 : /^2|deux|second|ثاني|تاني/.test(w) ? 2 : /^3|trois|third|ثالث|تالت/.test(w) ? 3 : /^5|cinq|fifth/.test(w) ? 5 : 4);
const O = '(?: (?:er|ere|e|eme|em|ieme|st|nd|rd|th))?', D = `(\\d{1,2})${O}`, ONE = 'une?|an?|one|wa7ed|we7da|واحد|وحده';
export const UNITS = 'jours?|j|days?|semaines?|weeks?|mois|months?|ans?|annees?|years?|ايام|يوم|اسبوع|اسابيع|سيمانات|سيمانه|شهور|اشهر|شهر|سنوات|سنه|عام|chhour|chhor|chher|iyam|ayam|simanat|simana|nhar|3am';
/* « حسن من نهار الثلاثاء » : « mieux que mardi », pas « depuis mardi ». */
const THAN = '(?<!(?:ا?حسن|ا?كثر|ا?كتر|ا?قل|افضل|خير|اعلي|اكبر|اصغر|(?:a|7|h)sen|7sen|hsen|kter|ktar|kther|9el|9all|qel) )';
/* ce qui peut suivre « le 12 » sans en faire douze de quelque chose */
const AFTER = '(?= *(?:$|[?,.]|(?:et|ou|and|or|vs|versus|contre|combien|how|what|quel\\w*|qu|(?:au|a)(?! \\d)|j|on|c|il|ils|elle|elles|par|pour|avec|compare\\w*|sont|est|was|were|is|did|w|wla|ch7al|chhal|و|ولا|شحال|كم)(?![a-z0-9\\u0621-\\u064a])))';
const NOTDATE = '(?! ?(?:dh|%|h(?![a-z])|cl|ml|kg|gr?|l(?![a-z])|litres?|pieces?|personnes?|people|clients?|couverts?))';
const VERSUS = /differ|compar|ecart|(?:^| )diff |lfer9|lfar9|الفرق|قارن|مقارنه|mieux|better|meilleur/;

export function finer({ take, re, month, day, idx, MON, DAYW, moAll, wdAll, LASTF, LASTZ, LASTA, today, future, text }) {
  const cur = today.slice(0, 7), n0 = dow(today), end = (mo) => +monthEnd(mo).slice(8), part = (mo, a, b) => (a > end(mo) ? null : `${mo}-${two(a)}..${mo}-${two(Math.min(b, end(mo)))}`), monday = (v) => add(v, -((dow(v) + 6) % 7));
  /* « le 12 » : le dernier 12 passé ; le prochain, quand on parle de l'avenir. */
  const near = (d, ahead = future) => { for (let i = 0; i < 4 && +d >= 1 && +d <= 31; i++) { const v = real(`${addMonth(cur, ahead ? i : -i)}-${two(d)}`); if (v && (ahead ? v >= today : v <= today)) return v; } return null; };
  const PREV = `(?:${LASTF}|${LASTZ}|${LASTA})`, MONTHW = '(?:mois|month|(?:l )?chh?[ae]r|(?:ال)?شهر)';
  /* « de novembre », « du mois dernier », « of the month » → AAAA-MM ; quatre groupes : le nom, l'année, « dernier », « last ». */
  const IN = `(?:(?:du mois de |du mois d |du mois |de |d |of |in |dyal |d chher |ديال |من |ف ?|في |دشهر |ل)?(?:شهر |chher )?(${moAll})(?: (\\d{4}))?|(?:du |de ce |de |of the |of this |of |dyal |d |ديال |من |ف ?|في )?(?:had |هاد |هذا )?${MONTHW}(?: ci)?(?: (${PREV}))?|(?:of |in )?(last|previous) month)`;
  const ref = (mo, yy, prev, last) => { if (mo) { const k = idx(MON, mo); return k < 0 ? null : month(k, yy); } return prev || last ? addMonth(cur, -1) : cur; };
  const N = `(\\d{1,3}|${numWord})`, NN = `(\\d{1,3}|${numWord}|${ONE})`, count = (w) => (new RegExp(`^(?:${ONE})$`).test(w) ? 1 : toNum(w)), one = (...g) => g.find((x) => x != null);
  const kind = (u) => (/^(?:j|jours?|days?|يوم|ايام|nhar|iyam|ayam)$/.test(u) ? 'day' : /sem|week|سيمان|اسبوع|اسابيع|siman/.test(u) ? 'week' : /mois|month|شه|chh/.test(u) ? 'month' : 'year');
  /* il y a trois jours : ce jour-là ; deux semaines : cette semaine-là ; deux mois : ce mois-là. */
  const ago = (n, u) => { const k = kind(u); if (!n) return null; if (k === 'day') return n > 366 ? null : add(today, -n); if (k === 'week') { const a = add(monday(today), -7 * n); return n === 1 ? 'last_week' : { key: `${a}..${add(a, 6)}`, earlier: true }; } if (k === 'month') return n === 1 ? 'last_month' : n > 60 ? null : addMonth(cur, -n); return n > 12 ? null : n === 1 ? { key: 'last_year', year: true } : { key: String(+today.slice(0, 4) - n), year: true }; };
  /* depuis trois jours : jusqu'à aujourd'hui compris. */
  const since = (n, u) => { const k = kind(u); if (!n) return null; if (k === 'day') return n > 400 ? null : `last_${n}_days`; if (k === 'week') return n > 57 ? null : `last_${7 * n}_days`; const mo = addMonth(cur, -(k === 'month' ? n : 12 * n)); return n > 60 ? null : `${mo}-${two(Math.min(+today.slice(8), end(mo)))}..${today}`; };
  const before = (k, v, same) => add(v, -((dow(v) - k + 7) % 7 || (same ? 0 : 7))), next = (k, v) => add(v, (k - dow(v) + 7) % 7);

  return {
    /* avant « le 12 mars » : ce qui contient une date sans être ce jour-là */
    around() {
      take(re(`${THAN}(?:depuis|since|from|mn|men|من|منذ) (${moAll}) ${D}${NOTDATE}(?! (?:to|and|au|a|l|7tta|حتي|الي)(?![a-z0-9\\u0621-\\u064a]))`), (_, mo, d) => { const v = day(d, idx(MON, mo)); return v && v <= today ? `${v}..${today}` : null; });
      take(re(`(?:la |the |pendant la |during the )?(?:semaine|week|(?:l |l|s)?s?imana|(?:ال)?سيمانه|(?:ال)?اسبوع) (?:du|of the|of|d|dyal|ديال)(?: (?:lundi|monday))? ${D}(?: (?:au|to) \\d{1,2})?(?: ${IN})?${NOTDATE}`), (_, d, ...m) => { const v = m.some(Boolean) ? real(`${ref(...m)}-${two(d)}`) : near(d); return v ? `${monday(v)}..${add(monday(v), 6)}` : null; });
      take(re(`(?:the )?week of (${moAll}) ${D}`), (_, mo, d) => { const v = day(d, idx(MON, mo)); return v ? `${monday(v)}..${add(monday(v), 6)}` : null; });
      take(re(`(?:le |the )?(?:week ?end|(?:ال)?ويكاند) (?:du|of the|of|d|dyal|ديال)(?: (?:samedi|saturday))? ${D}(?: (?:et|au|and|to)(?: (?:le|the))? \\d{1,2})?(?: ${IN})?${NOTDATE}`), (_, d, ...m) => { const v = m.some(Boolean) ? real(`${ref(...m)}-${two(d)}`) : near(d); if (!v) return null; const a = dow(v) === 0 ? add(v, -1) : next(6, v); return `${a}..${add(a, 1)}`; });
      take(re(`(?:la |the |pendant la |during the |f )?(${ORD}) (?:semaine|week|simana) ${IN}|(?:ال)?(?:اسبوع|سيمانه) (${ORDA}) ${IN}|(${ORDA}) (?:اسبوع|سيمانه) ${IN}`), (_, a, m1, y1, p1, l1, b, m2, y2, p2, l2, d, m3, y3, p3, l3) => { const k = nth(a || b || d), mo = ref(m1 || m2 || m3, y1 || y2 || y3, p1 || p2 || p3, l1 || l2 || l3); return !mo ? null : k < 0 ? part(mo, end(mo) - 6, 31) : part(mo, 7 * k - 6, k === 5 ? 31 : 7 * k); });
      take(re(`(?:la |the )?(${ORD}) (?:quinzaine|moitie|half) ${IN}|(?:ال|ل)?نصف (${ORDA}) ${IN}`), (_, a, m1, y1, p1, l1, b, m2, y2, p2, l2) => { const mo = ref(m1 || m2, y1 || y2, p1 || p2, l1 || l2); return !mo ? null : nth(a || b) === 1 ? part(mo, 1, 15) : part(mo, 16, 31); });
      take(re(`(?:les |the |des |pendant les )?(?:${N} premiers|premiers ${N}|first ${N}) (?:jours|days) ${IN}`), (_, a, b, c, ...m) => { const n = toNum(one(a, b, c)), mo = ref(...m); return n && mo ? part(mo, 1, n) : null; });
      take(re(`(?:les |the |des |pendant les )?(?:${N} derniers|derniers ${N}|last ${N}) (?:jours|days) ${IN}`), (_, a, b, c, ...m) => { const n = toNum(one(a, b, c)), mo = ref(...m); return n && mo ? part(mo, Math.max(1, end(mo) - n + 1), 31) : null; });
      take(re(`(?:le |ce |on |nhar |نهار |يوم )?(?:${wdAll})(?: ,)? (?:le |the )?${D}(?: (?:of|de|d|dyal|ديال|من))? (${moAll})(?: (\\d{4}))?`), (_, d, mo, yy) => day(d, idx(MON, mo), yy));
      take(re(`(?:on )?(?:${wdAll})(?: ,)? (${moAll}) ${D}(?:(?: ,)? (\\d{4}))?`), (_, mo, d, yy) => day(d, idx(MON, mo), yy));
      take(re(`(?:le |ce |on |nhar |نهار |يوم )?(${wdAll}) (?:le |the )?${D}${NOTDATE}`), (_, w, d) => { const k = idx(DAYW, w); for (let i = 0; i < 4 && k >= 0; i++) { const v = real(`${addMonth(cur, future ? i : -i)}-${two(d)}`); if (v && dow(v) === k) return v; } return null; });
      take(re(`(?:le |the )?(?:premier|first)(?: of| de| d)? (${moAll})(?: (\\d{4}))?|(${moAll}) (?:the )?first|(?:ال)?فاتح (?:شهر )?(${moAll})(?: (\\d{4}))?`), (_, a, y1, b, c, y2) => day(1, idx(MON, a || b || c), y1 || y2));
    },
    /* avant les mois entiers : le début, le milieu, la fin d'un mois, et de tel mois à tel autre */
    inside() {
      take(re(`${THAN}(?:depuis|since|mn|men|من|منذ) (?:la |le |the )?(fin|end|akher|akhir|اخر|نهايه|mi|mid|middle|milieu|منتصف|وسط) (?:de |d |of |dyal |ديال |شهر )?(${moAll})(?: (\\d{4}))?`), (_, w, mo, yy) => { const m0 = month(idx(MON, mo), yy); return `${m0}-${/^mi|منتصف|وسط/.test(w) ? 15 : end(m0)}..${today}`; });
      take(re(`(?:du mois de |du mois d |de |d |from |mn |men |من )(?:شهر |chher )?(${moAll})(?: (\\d{4}))? (?:a|au|au mois de|au mois d|to|till|until|through|jusqu a|jusqu en|l|7tta l|حتي|حتي ل|الي|ل) ?(?:شهر |chher |fin |end of )?(${moAll})(?: (\\d{4}))?|(entre|between|bin|ma bin|بين|ما بين) (${moAll}) (?:et|and|w|o|و) ?(${moAll})(?: (\\d{4}))?`), (_, a, y1, b, y2, vs, a2, b2, y3) => { if (vs && VERSUS.test(text)) return null; const kb = idx(MON, b || b2), ka = idx(MON, a || a2); if (ka < 0 || kb < 0 || ka === kb && !y1) return null; const z = month(kb, y2 || y3); let x = y1 ? month(ka, y1) : `${z.slice(0, 4)}-${two(ka + 1)}`; if (x > z) x = `${+x.slice(0, 4) - 1}${x.slice(4)}`; return `${x}..${z}`; });
      if (!future) take(re(`(?:au |le |en |a la |la |the |vers |f |ف|في )?(debut|mi|milieu|fin|start|beginning|early|mid|middle|end|late|bdayt|nss|noss|akhir|akher|اوايل|بدايه|اول|وسط|منتصف|نص|اواخر|نهايه|اخر) (?:(?:de |d |du mois de |du mois d |of |dyal |ديال |(?:ال)?شهر )?(${moAll})(?: (\\d{4}))?|(?:du |de )?mois (?:${LASTF})|(?:of )?(?:last|previous) month|(?:l )?chh?[ae]r ${LASTZ}|(?:ال)?شهر ${LASTA})`), (_, w, mo, yy) => { const m0 = mo ? month(idx(MON, mo), yy) : addMonth(cur, -1); return /^(?:deb|start|beg|early|bda|اواي|بدا|اول)/.test(w) ? part(m0, 1, 10) : /^(?:mi|nss|nos|وسط|منتصف|نص)/.test(w) ? part(m0, 11, 20) : part(m0, 21, 31); });
    },
    /* après les mois : ce qui n'a pas de nom de mois */
    alone() {
      take(re(`(?:il )?y a (?:environ |a peu pres |deja )?${NN} (${UNITS})(?! d)|ya ${NN} (${UNITS})(?! d)|${NN} (${UNITS}) ago|(?:hadi|هادي) ${NN} (${UNITS})|قبل ${N} (${UNITS})`), (_, a, u1, b, u2, c, u3, d, u4, e, u5) => ago(count(one(a, b, c, d, e)), one(u1, u2, u3, u4, u5)));
      take(re('(?:hadi|هادي) (simana|chher|3am|سيمانه|شهر|عام)'), (_, u) => ago(1, u));
      take(re(`${THAN}(?:depuis|since|for the (?:last|past)|mn|men|منذ|من) (?:les |the |deja )?${NN} (${UNITS})(?! ago)`), (_, n, u) => since(count(n), u));
      take(re(`(?:ces|these) ${N} (${UNITS})`), (_, n, u) => since(toNum(n), u));
      take(re(`(?<=(?:ventes?|ca|sales|revenue|recettes?|chiffre|bi3|مبيعات|المبيعات|البيع) )${N} (jours?|j|days?|ايام|iyam)(?= *(?:$|\\?))`), (_, n, u) => since(toNum(n), u));
      take(re(`(?:(?:depuis|since|from) )?(?:le |the )?(?:debut|start|beginning) (?:du|de ce|of the|of this) (?:mois|month)(?: ci)?(?! (?:prochain|suivant|next))|(?:mn |men )?(?:l )?bdayt (?:had )?(?:l )?chh?[ae]r|(?:من |منذ )(?:بدايه|اول) (?:هاد |هذا )?(?:ال)?شهر|mtd|month to date`), () => 'this_month');
      take(re('(?:(?:depuis|since|from) )?(?:le |the )?(?:debut|start|beginning) (?:de la|de cette|of the|of this) (?:semaine|week)|(?:mn |men )?bdayt (?:had )?s?simana|(?:من |منذ )بدايه (?:هاد |هذا )?(?:ال)?(?:سيمانه|اسبوع)|wtd|week to date'), () => 'this_week');
      take(re('ytd|year to date'), () => 'this_year');
      take(re(`${THAN}(?:depuis|since|mn nhar|men nhar|من نهار|من يوم|منذ)(?: le| the| يوم| نهار)? (${wdAll})(?: (?:${LASTF}))?(?! (?:au|to|a|l|7tta|حتي|الي|ل))`), (_, w) => { const k = idx(DAYW, w); return k < 0 ? null : `${before(k, today)}..${today}`; });
      take(re(`(?:(entre|between|bin|بين|ما بين)|du|de|from|mn|men|من)(?: le| nhar| نهار| يوم)? (${wdAll}) (?:au|a|et|to|and|till|until|through|jusqu a|jusqu au|w|o|و|l|7tta l|7tta|حتي|حتي ل|الي|ل)(?: le| nhar| نهار| يوم)? ?(${wdAll})`), (g, vs, a, b) => { const ka = idx(DAYW, a), kb = idx(DAYW, b); if (ka < 0 || kb < 0 || ka === kb || vs && VERSUS.test(text) || !vs && / (?:et|and|w|o|و) /.test(g)) return null; if (future) { const x = next(ka, today); return `${x}..${next(kb, x)}`; } const z = before(kb, today, true); return `${before(ka, z)}..${z}`; });
      take(re(`${THAN}(?:depuis|since|mn nhar|men nhar|من نهار|من يوم|منذ) (?:le |the |يوم |نهار )?${D}${NOTDATE}(?! (?:${UNITS}|au|to|l|7tta|حتي|الي)(?![a-z0-9\\u0621-\\u064a]))`), (_, d) => { const v = near(d, false); return v && `${v}..${today}`; });
      take(re(`(?:d ici|mn daba|men daba|mn hna|men hna|from now|between now and|من دابا|من هنا|من الان)(?: (?:a|au|l|7tta l|7tta|to|till?|until|و|حتي|حتي ل|ل|الي))? ?(?:le |the |l |nhar |نهار |يوم )?${D}${NOTDATE}(?! (?:${UNITS}))`), (_, d) => near(d, true));
      const TAIL = `(?: (?:du|de ce|of the|of this) (?:mois|month)(?: ci)?(?: (${LASTF}))?| of (last) month)?`;
      take(re(`(?:du|entre le|from the|between the|mn nhar|men nhar|من يوم|من نهار) ${D} (?:au|et le|to the|and the|until the|jusqu au|l|7tta l|حتي|حتي ل|الي|ل) ?(?:nhar |يوم |نهار )?${D}${NOTDATE}${TAIL}`), (_, a, b, p, l) => { const back = p || l; let mo = back ? addMonth(cur, -1) : future || `${cur}-${two(a)}` <= today ? cur : addMonth(cur, -1); if (+a > 31 || +b > 31 || !+a || !+b) return null; const z = (m) => { const e = +a > +b ? addMonth(m, 1) : m; return `${e}-${two(Math.min(+b, end(e)))}`; }; if (!future && +a > +b && z(mo) > today) mo = addMonth(mo, -1); return `${mo}-${two(Math.min(+a, end(mo)))}..${z(mo)}`; });
      take(re(`(?:le |the |du |nhar |نهار |يوم )?${D} (?:(?:du|de ce|of the|of this|f had|ف هاد|فهاد|dyal had|ديال هاد|من هاد|من هذا) (?:l )?${MONTHW}(?: ci)?(?: (${PREV}))?|of (last) month)`), (_, d, p, l) => real(`${addMonth(cur, p || l ? -1 : 0)}-${two(d)}`));
      take(re(`(?:le|the|du|on the|of the|au) ${D}${NOTDATE}${AFTER}|(?:nhar|نهار|يوم) ${D}${NOTDATE}(?! (?:${UNITS}))`), (_, a, b) => near(one(a, b)));
    },
  };
}
