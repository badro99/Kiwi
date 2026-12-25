/* Kiwi AI · les dates dans une phrase : « samedi dernier », « et octobre ? », « السيمانة اللي فاتت »,
 * « ces 3 derniers mois ». Chaque date trouvée devient un mot de period.mjs ; aucun calcul d'argent ici.
 *
 *   when(' et novembre de l annee derniere ? ', '2026-12-24') → { found: [{ key: '2025-11', … }], rest, flags } */
import { motif, numWord, toNum } from './norm.mjs';
import { add, addMonth, dow, iso, at, monthEnd } from '../period.mjs';

const WD = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DAYW = [['dimanches?|sundays?|l7ed|7ed|lhed|had nhar l7ed|nhar l7ed', 'الاحد|الحد|لحد'], ['lundis?|mondays?|letnin|ltnin|tnin|ltnine|letnine', 'الاثنين|الاتنين|اثنين|اتنين|التنين|لتنين'], ['mardis?|tuesdays?|ttlat|tlat|ttlata', 'الثلاثا|التلاتا|التلات|تلات|الثلاث'], ['mercredis?|wednesdays?|larb3|larb3a|larbe3|larba3|l2arb3a|lerb3', 'الاربعا|الاربع|لاربع|لربع|الاربعاء'], ['jeudis?|thursdays?|lkhmis|khmis|elkhmis', 'الخميس|لخميس'], ['vendredis?|fridays?|jem3a|ljem3a|jm3a|ljm3a|jomo3a', 'الجمعه|جمعه|لجمعه'], ['samedis?|saturdays?|sebt|ssebt|essebt|lsebt|sbt', 'السبت|سبت|لسبت|السبوته']];
const MON = [['janvier|janv|january|jan|yanayer|janvyi', 'يناير|جانفي|كانون الثاني'], ['fevrier|fevr|fev|february|feb|fibrayer', 'فبراير|فيفري|شباط'], ['mars|march|mar', 'مارس|اذار'], ['avril|avr|april|apr|abril', 'ابريل|افريل|نيسان'], ['mai|mayo', 'ماي|مايو|ايار'], ['juin|june|jun|younyou|yunyu', 'يونيو|جوان|حزيران'], ['juillet|juil|july|jul|youlyouz|yulyuz', 'يوليوز|يوليو|جويليه|تموز'], ['aout|august|aug|ghocht|ghusht', 'غشت|اغسطس|اوت|اب'], ['septembre|sept|september|sep|chtenber|chouttanbir|chtanbir|shtnbir', 'شتنبر|سبتمبر|ايلول'], ['octobre|oct|october|oktober|oktobr|ouktoubr', 'اكتوبر|تشرين الاول'], ['novembre|nov|november|nouvembre|nouvanbir|nouwanbir|nunbir|nounbir', 'نونبر|نوفمبر|تشرين الثاني'], ['decembre|dec|december|doujanbir|dojanbir|dujanbir|desembre', 'دجنبر|ديسمبر|كانون الاول']];
const LASTF = 'derniers?|dernieres?|passee?s?|precedente?s?|d avant|ecoulee?s?', NEXTF = 'prochaine?s?|qui vient|qui arrive|suivante?s?|a venir', LASTZ = '(?:li |lli |elli )?(?:fatt?|fatet|fatat|fato|dazt?|dazet|dazat|lfaye?t|lfayta|lfaita|madi|lmadi)', NEXTZ = '(?:li |lli )?(?:jj?aya?|jj?ay|ljaya?|lmajya?|m9bla?)';
const LASTA = '(?:اللي |لي |الي )?(?:فاتت?|فاتو|دازت?|الفايته?|فايت|الماضيه?|ماضي|المنصرمه?|السابقه?|الاخيره?|القبل)', NEXTA = '(?:اللي |لي |الي )?(?:جاي|جايه|الجاي|الجايه|القادمه?|المقبله?|التاليه?|الاتيه?|ماجي|غايجي)';
const B = '(?<![a-z0-9\\u0621-\\u064a])', E = '(?![a-z0-9\\u0621-\\u064a])', AP = '(?:و?(?:فال|بال|لل|ال|ف|ب|ل|د|من |في )?)';
const re = (src) => new RegExp(B + '(?:' + src + ')' + E, 'g'), N = `(\\d{1,2}|${numWord})`;
const wdAll = DAYW.map(([l, a]) => `${l}|${AP}(?:${a})`).join('|'), moAll = MON.map(([l, a]) => `${l}|${AP}(?:${a})`).join('|');
const idx = (table, w) => table.findIndex(([l, a]) => new RegExp(`^(?:${l}|${AP}(?:${a}))$`).test(w.trim()));

/* today : la journée commerciale ; future : la question parle de l'avenir (prévision, objectif). */
export function when(text, today, { future = false } = {}) {
  let s = ` ${text} `; const found = [], flags = {}, y = +today.slice(0, 4), m = +today.slice(5, 7);
  const take = (r, fn) => { s = s.replace(r, (...g) => { const all = g[0], pos = g.find((x, i) => i && typeof x === 'number'), key = fn(...g.slice(0, g.indexOf(pos))); if (!key) return all; found.push({ at: pos, len: all.length, ...(typeof key === 'string' ? { key } : key) }); return ' '.repeat(all.length).replace(/ /g, '\u0001'); }); };
  const month = (k, year) => { let yy = year ? Number(year) : null; if (!yy) { yy = y; if (future ? k + 1 < m : k + 1 > m) yy += future ? 1 : -1; } return `${yy}-${String(k + 1).padStart(2, '0')}`; };
  const day = (d, k, year) => { const n = Number(d); let mo = month(k, year), v = `${mo}-${String(n).padStart(2, '0')}`; if (!year && !future && v > today) v = `${+mo.slice(0, 4) - 1}${v.slice(4)}`; return n >= 1 && iso(at(v)) === v ? v : null; };
  /* « par mois », « chaque jour » : un rythme, pas une date. */
  const beat = (r, k) => { s = s.replace(r, (a) => { flags[k] = true; return '\u0001'.repeat(a.length); }); };
  beat(re(`mois par mois|month by month|شهر بشهر|par mois|chaque mois|tous les mois|mensuel(?:le)?s?|mensuellement|per month|a month|each month|every month|monthly|kol chher|koll chher|kola chher|fch?h?er(?= *\\?)|f chh?[ae]r(?! *(?:li|lli|ja|lj|dyal|d ))|شهريا|شهري|الشهريه?|كل شهر|ف ?الشهر(?! *(?:اللي|لي|الجاي|الماضي|ديال|الف|هادا|هذا))|في الشهر(?! *(?:ال|اللي))`), 'perMonth');
  beat(re(`jour par jour|day by day|nhar b ?nhar|يوم بيوم|نهار بنهار|par jour|chaque jour|tous les jours|quotidien(?:ne)?(?:ment)?|per day|a day|each day|every day|daily|kol nhar|koll nhar|f nhar|يوميا|كل يوم|فاليوم|فالنهار|ف النهار(?! *(?:اللي|لي))|في اليوم(?! *ال)`), 'perDay');
  beat(re(`par an|chaque annee|annuel(?:le)?(?:ment)?|a l annee|per year|a year|yearly|annual(?:ly)?|f l ?3am|f 3am|فالعام(?! *(?:اللي|لي|ال))|سنويا|في السنه(?! *ال)`), 'perYear');
  beat(re(`semaine par semaine|week by week|par semaine|chaque semaine|toutes les semaines|hebdomadaire|per week|a week|weekly|f simana|kol simana|اسبوعيا|كل اسبوع|فالسيمانه(?! *(?:اللي|لي|الجا))`), 'perWeek');

  /* Une date écrite en chiffres. */
  take(re('(\\d{4})-(\\d{2})-(\\d{2})'), (_, a, b, c) => (iso(at(`${a}-${b}-${c}`)) === `${a}-${b}-${c}` ? `${a}-${b}-${c}` : null));
  take(re('(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?'), (_, d, k, yy) => (+k >= 1 && +k <= 12 ? day(d, +k - 1, yy ? (yy.length === 2 ? '20' + yy : yy) : null) : null));
  /* « du 1er au 15 décembre » */
  take(re(`(?:du|entre le|from|between|de|men|mn|من|ما بين) (\\d{1,2})(?: er| st| nd| rd| th)?(?: (${moAll}))? (?:au|et le|to|and|a|l|7tta l|حتي|الي|ل|لل|و) ?(\\d{1,2})(?: er| st| nd| rd| th)? (${moAll})(?: (\\d{4}))?`), (_, a, m1, b, m2, yy) => { const k2 = idx(MON, m2), k1 = m1 ? idx(MON, m1) : k2, x = day(a, k1, yy), z = day(b, k2, yy); return x && z ? `${x}..${z}` : null; });
  take(re(`(?:from|between) (${moAll}) (\\d{1,2})(?: st| nd| rd| th)? (?:to|and|-) (?:(${moAll}) )?(\\d{1,2})(?: st| nd| rd| th)?`), (_, m1, a, m2, b) => { const k1 = idx(MON, m1), x = day(a, k1), z = day(b, m2 ? idx(MON, m2) : k1); return x && z ? `${x}..${z}` : null; });
  take(re(`(?:depuis|since|mn|men|من|منذ|ابتدا من) (?:le |the |nhar |نهار |يوم )?(\\d{1,2})(?: er| st| nd| rd| th)?(?: of| d| dyal| ديال| من)? (${moAll})(?: (\\d{4}))?(?! (?:au|to|l|7tta|حتي|الي))`), (_, d, mo, yy) => { const v = day(d, idx(MON, mo), yy); return v && v <= today ? `${v}..${today}` : null; });
  /* « le 12 mars », « March 12 » */
  take(re(`(?:le |the |nhar |نهار |يوم )?(\\d{1,2})(?: er| st| nd| rd| th)?(?: of| d| dyal| ديال| من)? (${moAll})(?: (\\d{4}))?`), (_, d, mo, yy) => day(d, idx(MON, mo), yy));
  take(re(`(?!mar |mai |may )(${moAll}) (\\d{1,2})(?: st| nd| rd| th)?(?! *(?:dh|%))(?:,? (\\d{4}))?`), (_, mo, d, yy) => (Number(d) <= 31 ? day(d, idx(MON, mo), yy) : null));
  /* « depuis le 1er janvier », « depuis septembre » */
  take(re(`(?:depuis|since|mn|men|mnd|من|منذ|ابتدا من) (?:le |debut |the |bdayt |بدايه |start of )?(${moAll})(?: (\\d{4}))?`), (g, mo, yy) => (/^(mn|men|من) /.test(g) && !/\d{4}$/.test(g) ? null : `${month(idx(MON, mo), yy)}..${today}`));
  take(re('(?:depuis le|depuis|since) \u0001+'), () => null);
  take(re('(?:depuis|since) (?:le )?(?:debut d(?:e l |u |e cette )?annee|start of the year|beginning of the year)|mn bdayt l ?3am|من بدايه (?:العام|السنه)|depuis cette annee'), () => 'this_year');
  /* Les mois : « novembre 2025 », « novembre de l’année dernière », « ce mois de janvier ». */
  const YL = `(?:de |d |of |in |dyal |ديال )?(?:l annee|l an|the year|year|l ?3am|عام|العام|السنه|سنه)? ?(?:${LASTF}|${LASTZ}|${LASTA})|last year|the year before|l annee (?:derniere|passee|d avant)|l an (?:dernier|passe)|3am li fat`, YT = '(?:de |of |f |ف)?(?:cette annee|this year|had l ?3am|هاد العام|هذا العام|هذه السنه)';
  take(re(`(?:last|previous) (${MON.map(([l]) => l).join('|')})(?! \\d)`), (_, mo) => { const k = idx(MON, mo), v = month(k); return +v.slice(0, 4) === y && k + 1 < m ? { key: v, last: true } : v; });
  take(re(`(?:next|this coming) (${MON.map(([l]) => l).join('|')})`), (_, mo) => { const k = idx(MON, mo); return `${k + 1 > m ? y : y + 1}-${String(k + 1).padStart(2, '0')}`; });
  take(re(`(?:this )?(${moAll}) (?:${YT})`), (_, mo) => `${y}-${String(idx(MON, mo) + 1).padStart(2, '0')}`);
  take(re(`(${moAll}) (?:${NEXTF}|${NEXTZ}|${NEXTA})`), (_, mo) => { const k = idx(MON, mo); return k < 0 ? null : `${k + 1 > m ? y : y + 1}-${String(k + 1).padStart(2, '0')}`; });
  take(re(`(${moAll}) (?:${YL})`), (g, mo) => { const k = idx(MON, mo); return k < 0 ? null : { key: `${/^(\S+) (?:dernier|passe|li fat|اللي فات|لي فات|الماضي)$/.test(g.trim()) && k + 1 < m && !future ? y : y - 1}-${String(k + 1).padStart(2, '0')}`, last: true }; });
  take(re(`(?:(?:en|in|of|du mois d ?e?|mois d ?e?|pour|for|au mois d ?e?|debut|fin|de|d|chher|شهر|f|dyal|ديال) )?(${moAll})(?: (\\d{4}))?`), (g, mo, yy) => { const k = idx(MON, mo); return k < 0 || (/^(mar|jun|jul|sep|dec|jan|اب)$/.test(mo) && g.trim() === mo) ? null : { key: month(k, yy), bare: !yy }; });
  take(re('(?:in|of|for|last|since|this|during) (may)(?: (\\d{4}))?|(may) (\\d{4})'), (_, a, yy, b, y2) => ({ key: month(4, yy || y2), bare: !(yy || y2) }));

  /* Trimestres. */
  const Q = (g) => { const t = /[1-4]/.exec(g); if (t) return +t[0]; return /1er|premier|first|الاول|lowel/.test(g) ? 1 : /deuxieme|second|الثاني|التاني|tani/.test(g) ? 2 : /troisieme|third|الثالث|التالت|talt/.test(g) ? 3 : 4; };
  take(re('(?:t|q)([1-4])(?: (\\d{4}))?|(?:le |the )?(?:([1-4]) (?:er|e|eme|st|nd|rd|th)|premier|deuxieme|troisieme|quatrieme|first|second|third|fourth) (?:trimestre|quarter)(?: (?:of |de )?(\\d{4}))?|(?:الفصل|الربع|الثلث|trimestre) (?:الاول|الثاني|التاني|الثالث|التالت|الرابع|lowel|tani|talt|rabe3)(?: (\\d{4}))?'), (g, a, y1, b, y2, y3) => { const q = Q(g), yy = Number(y1 || y2 || y3) || (q > Math.ceil(m / 3) ? y - 1 : y); return `${yy}-q${q}`; });
  take(re(`trimestre (?:${LASTF}|${LASTZ})|(?:last|previous) quarter|(?:الفصل|الربع) (?:الماضي|السابق|الاخير|${LASTA})|dernier trimestre`), () => 'last_quarter');
  take(re('(?:ce|had|this|current|le|du|au) (?:trimestre|quarter)|trimestre (?:en cours|actuel)|هاد (?:الفصل|التريميستر)|هذا (?:الفصل|الربع)|trimestre'), () => 'this_quarter');

  /* « les trois derniers samedis », « last 6 months », « فستة شهور ». */
  const many = (n, w) => (n == null ? null : `last_${Math.min(12, n)}_${WD[w]}s`);
  take(re(`(?:les |mes |ces |nos |the |my |our )?${N} (?:${LASTF}) (${wdAll})`), (_, n, w) => many(toNum(n), idx(DAYW, w)));
  take(re(`(?:the |my |our )?(?:last|past|previous) ${N} (${wdAll})`), (_, n, w) => many(toNum(n), idx(DAYW, w)));
  take(re(`(?:اخر|akher|akhir) ${N} (?:ديال |dyal |d |ايام )?(${wdAll})`), (_, n, w) => many(toNum(n), idx(DAYW, w)));
  const unit = (n, u) => { if (n == null) return null; if (/jour|day|ايام|يوم|nhar|iyam|ayam/.test(u)) return `last_${n}_days`; if (/sem|week|اسبوع|اسابيع|سيمان|simana/.test(u)) return `last_${n}_weeks`; if (/an|year|عام|سن|3am/.test(u)) return `last_${n * 12}_months`; return `last_${n}_months`; };
  const U = 'jours?|days?|semaines?|weeks?|mois|months?|ans?|annees?|years?|ايام|يوم|اسبوع|اسابيع|سيمانات|سيمانه|شهور|اشهر|شهر|سنوات|chhour|chhor|chher|iyam|ayam|simanat|simana|nhar';
  take(re(`(?:sur |over |pendant |during |dans |in |for |خلال |ف)?(?:les |ces |the |mes )?${N} (?:${LASTF}) (${U})`), (_, n, u) => unit(toNum(n), u));
  take(re(`(?:sur |over |pendant |during |dans |in |for )?(?:les |ces |the |mes )?(?:last|past|previous) ${N} (${U})`), (_, n, u) => unit(toNum(n), u));
  take(re(`(?:خلال |في |ف)?(?:ال)?(?:اخر|akher|akhir) ${N} (${U})`), (_, n, u) => unit(toNum(n), u));
  take(re(`(?:خلال |في |ف)?(?:الاشهر|الايام|الاسابيع) (?:ال)?(${numWord}) (?:الماضيه|الاخيره|الفايته)`), (g, n) => unit(toNum(n), /اشهر/.test(g) ? 'mois' : /ايام/.test(g) ? 'jour' : 'sem'));
  take(re(`(?:sur|over|on|3la|f|ف|علي|خلال|في) ?(?:les )?${N} (${U})`), (_, n, u) => unit(toNum(n), u));
  take(re('(?:sur|over) (?:un an|a year|one year|12 mois)|(?:خلال|علي مدي) (?:سنه|عام)|فعام'), () => 'last_12_months');

  /* Semaine et week-end. */
  take(re('(?:the )?week before(?: last| that)?|la semaine d avant|il y a deux semaines|two weeks ago|السيمانه اللي قبل|simana li 9bel'), () => ({ key: `${add(today, -((dow(today) + 6) % 7) - 14)}..${add(today, -((dow(today) + 6) % 7) - 8)}`, earlier: true }));
  take(re(`(?:la |cette )?semaine (?:${LASTF})|(?:last|previous|past) week|(?:had )?(?:l|s)?s?(?:imana|emana) ${LASTZ}|(?:السيمانه|الاسبوع|سيمانه) ${LASTA}|derniere semaine`), () => 'last_week');
  take(re(`(?:(?:la )?fin de )?(?:la )?semaine (?:${NEXTF})|(?:(?:the )?end of )?(?:next|coming|the coming) week|(?:l|s)?s?(?:imana|emana) ${NEXTZ}|(?:السيمانه|الاسبوع|سيمانه) ${NEXTA}`), () => 'next_week');
  /* « la fin de la semaine », pas « fin de semaine » ni « نهاية الأسبوع », qui disent le week-end. */
  take(re('(?:la )?fin de (?:la|cette) semaine|(?:the )?end of (?:the |this )?week|(?:l)?(?:akher|lkher d) (?:had )?s?simana|(?:ل)?(?:اخر|لاخر) (?:هاد )?(?:ال)?سيمانه'), () => ({ key: 'this_week', end: true }));
  take(re('(?:cette |la |ma )?semaine(?: la| en cours| ci)?|this week|the week|had (?:l|s)?s?(?:imana|emana)|هاد السيمانه|(?:هذا|هاد|هدا) الاسبوعي?|السيمانه هادي'), (g) => (/^(?:la |ma )?semaine$|^the week$/.test(g.trim()) && !future ? { key: 'this_week', soft: true } : 'this_week'));
  take(re(`(?:le |ce )?week ?end (?:${LASTF})|(?:last|previous|past) week ?end|weekend ${LASTZ}|(?:نهايه الاسبوع|الويكاند|ويكاند) ${LASTA}`), () => 'last_weekend');
  take(re(`(?:le |ce )?week ?end (?:${NEXTF})|next week ?end|(?:نهايه الاسبوع|الويكاند) ${NEXTA}`), () => 'next_weekend');
  take(re('(?:le |ce |this |the |f |au |had )?week ?end|نهايه الاسبوع|هاد الويكاند|الويكاند'), () => (future || dow(today) === 6 || dow(today) === 0 ? 'this_weekend' : { key: 'last_weekend', soft: true }));

  /* Un jour de la semaine : dernier, prochain, ou l'habitude (« le samedi », « on Saturdays »). */
  take(re(`(?:le |nhar |نهار |يوم )?(${wdAll}) (?:${LASTF}|${LASTZ}|${LASTA})`), (_, w) => { const k = idx(DAYW, w); return k < 0 ? null : { key: `last_${WD[k]}`, wd: k }; });
  take(re(`(?:last|previous|past) (${DAYW.map(([l]) => l).join('|')})`), (_, w) => ({ key: `last_${WD[idx(DAYW, w)]}`, wd: idx(DAYW, w) }));
  take(re(`(?:le |ce |nhar |نهار |يوم )?(${wdAll}) (?:${NEXTF}|${NEXTZ}|${NEXTA})|(?:next|this coming) (${DAYW.map(([l]) => l).join('|')})`), (_, a, b) => { const k = idx(DAYW, a || b); return k < 0 ? null : { key: `next_${WD[k]}`, wd: k, next: true }; });
  take(re(`(?:le|les|chaque|tous les|mes|on|every|each|f|nhar|kol|كل|نهار|ايام|يوم) (${wdAll})|(sundays|mondays|tuesdays|wednesdays|thursdays|fridays|saturdays|dimanches|lundis|mardis|mercredis|jeudis|vendredis|samedis)`), (_, a, b) => { const k = idx(DAYW, a || b); return k < 0 ? null : { key: future ? `next_${WD[k]}` : `last_8_${WD[k]}s`, wd: k, habit: true }; });
  take(re(`(?:ce |this )?(${wdAll})`), (g, w) => { const k = idx(DAYW, w); return k < 0 || /^(tlat|sbt|7ed|تلات)$/.test(w) ? null : { key: future ? `next_${WD[k]}` : dow(today) === k ? 'today' : `last_${WD[k]}`, wd: k, soft: true }; });

  /* Hier, aujourd'hui, demain, le mois, l'année. */
  take(re('(?:le |pendant (?:le )?|during |f |au |l |في |ف|خلال )?(?:mois (?:de |du )?)?(?:ramadan|ramadane|ramdan|رمضان)(?: (20\\d\\d)| (?:de |of )?(?:cette annee|this year)| dernier| (?:ديال |ف|في )?(?:هاد العام|هذا العام|هذه السنه))?'), (_, yy) => ({ key: yy ? `ramadan_${yy}` : 'ramadan', ramadan: true }));
  take(re('avant hier|the day before yesterday|day before yesterday|wel lbare7|wlbare7|اول امس|ول البارح|لبارح لاول'), () => add(today, -2));
  take(re('apres demain|the day after tomorrow|day after tomorrow|b3d ghda|بعد غد|بعد غدا|من بعد غدا'), () => add(today, 2));
  take(re('hiers?|ier|yesterday(?: s)?|lbare7|lbar7|lbareh|lbar[ae]h|elbare7|l?bareh|bare7|n?har li (?:fat|daz)|امس|البارح|لبارح|البارحه|بارح|يوم امس|(?:ف|في )?النهار (?:اللي|لي) (?:فات|داز)|اليوم الماضي'), () => 'yesterday');
  take(re(`demain(?: matin| soir)?|dmain|tomorrow(?: s)?|ghdd?a|lghedd?a|ghedda|${AP}(?:غدا|غد|الغد|غدوه)`), () => 'tomorrow');
  take(re(`aujourd ?hui|aujourdhui|auj|ajd|today(?: s)?|tonight|ce soir|ce matin|cet apres midi|du jour|de la journee|la journee|this (?:morning|evening|afternoon)|lyoum|lyom|lyouma|liouma|had nhar|nhar lyoum|${AP}(?:اليوم|ليوم|الليله|هاد النهار|النهار ديال اليوم)|هذا اليوم`), () => 'today');
  take(re(`(?:le |du |au )?mois (?:${LASTF})|(?:last|previous|past) month(?: s)?|(?:l)?ch?h?her ${LASTZ}|(?:الشهر|شهر) ${LASTA}|dernier mois`), () => 'last_month');
  take(re(`(?:le |du |au )?mois (?:${NEXTF})|next month(?: s)?|the coming month|(?:l)?chh?er ${NEXTZ}|(?:الشهر|شهر) ${NEXTA}`), () => 'next_month');
  take(re('(?:a |d ici |avant )?(?:la |le |au |the |by |until )?(?:fin (?:du|de ce|de|d) mois|fin mois|(?:month )?end of (?:the |this )?month|month ?end(?: s)?|rest of the month|reste du mois)|(?:l)?(?:akher|fin|akhir|lkher d) (?:had )?chh?er|(?:ب|ل|ف|حتي ل|في |ل)?(?:اخر|نهايه|لاخر|باقي) (?:هاد |هذا )?(?:ال)?شهر'), () => ({ key: 'rest_of_month', end: true }));
  take(re('(?:ce|le|du|pour ce|this|current|had|for the|of the|the) (?:mois|moi|month|chh?er|chhar)(?: ci| la| en cours| ici)?|mois (?:en cours|actuel|ci)|(?:هاد|هذا|هد) (?:ال)?شهر|(?:ال)?شهر (?:الحالي|هذا|هادا)|du moi'), (g) => (/^(?:le|the|du) (?:mois|moi|month)$/.test(g.trim()) ? { key: 'this_month', soft: true } : 'this_month'));
  take(re(`(?:l |the )?(?:annee|an) (?:${LASTF})|(?:last|previous|past) year(?: s)?|(?:l ?)?3am ${LASTZ}|(?:العام|السنه|عام|سنه) ${LASTA}|عام اول|3am lowel|un an plus tot|a year ago|il y a un an`), () => ({ key: 'last_year', year: true }));
  take(re(`(?:l |the )?(?:annee|an) (?:${NEXTF})|next year|(?:l ?)?3am ${NEXTZ}|(?:العام|السنه) ${NEXTA}`), () => ({ key: `${y + 1}`, year: true, next: true }));
  take(re('(?:cette|l|cet) an(?:nee)?(?: ci| la| en cours)?|this year|had l ?3am|(?:هاد|هذا|هذه) (?:العام|السنه)|end of the year|fin d ?e? ?(?:l )?annee|(?:اخر|نهايه) (?:العام|السنه)'), (g) => ({ key: 'this_year', year: true, ...(/end of|^fin |اخر|نهايه/.test(g) ? { end: true } : {}) }));
  take(re('(?:en |in |pour |for |annee |عام |سنه |ف|في |l ?3am )?(20[12]\\d)'), (_, yy) => ({ key: yy, year: true }));
  take(re('(?:depuis )?(?:toujours|le debut|l ouverture)|all time|since (?:the )?(?:beginning|start|opening)|en tout(?! *cas)|au total|in total|b ?total|بالمجموع|من البدايه|منذ البدايه|المجموع'), () => ({ key: 'all', soft: true }));
  take(re('en ce moment|ces (?:derniers )?(?:temps|jours)(?: ci)?|recemment|lately|recently|these days|had liyam|هاد الايام|مؤخرا|dernierement'), () => ({ key: 'last_30_days', soft: true }));
  found.sort((a, b) => a.at - b.at);
  /* « janvier cette année et janvier dernier » : le même mois deux fois, le second est celui de l'an passé. */
  for (const f of found) if (f.last && /^\d{4}-\d{2}$/.test(f.key) && found.some((g) => g !== f && !g.last && g.key === f.key)) f.key = `${+f.key.slice(0, 4) - 1}${f.key.slice(4)}`;
  return { found, rest: s.replace(/\u0001+/g, ' \u0002 ').replace(/\s+/g, ' '), flags };
}
export { addMonth, monthEnd, motif };
