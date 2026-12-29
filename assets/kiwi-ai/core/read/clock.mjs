/* Kiwi AI · l'heure dans une phrase : « hier soir », « ce midi », « entre 12h et 15h », « after 6pm », « من 12 ل 15 ».
 *
 *   clock(' combien j ai fait hier soir ? ') → { hours: '18-', days: [], each: false, rest: ' combien j ai fait hier ? ' }
 *
 * Seulement le moment de la journée ; la date (« hier ») reste dans `rest` pour when.mjs. `days` : ce que le mot dit
 * aussi du jour (« ce soir » : aujourd'hui, « last night » : hier). `each` : « chaque soir », une habitude. */
import { motif } from './norm.mjs';

const G = (la, ar) => new RegExp(motif(la, ar).source, 'g');
/* « bonjour » en arabe et en anglais contient le matin : ce n'est pas une heure. */
const HI = G('good (?:morning|evening|afternoon|night)|sba7 (?:l)?(?:khir|kheir|nour|nor)|sbah (?:l)?(?:khir|kheir|nour)|msa (?:l)?(?:khir|kheir)|bonne (?:journee|soiree|nuit)|petits? dejeuners?|p tit dej', 'صباح (?:الخير|النور)|مسا (?:الخير|النور)');
/* « depuis ce matin », « since this morning », « men sbah » : toute la journée jusqu'à maintenant, pas la matinée seule. */
const SINCE = G('(?:depuis|since|des|from) (?:ce matin|this morning|le matin)|(?:men|mn) (?:had )?(?:s)?(?:sba7|sbah|sbe7)(?! (?:l|tal|7tal|7tta|7ta)(?! (?:daba|db|now|lyoum)))', '(?:من|منذ) (?:هاد |هذا |بدايه )?(?:ال)?(?:صباح|صبح)(?! (?:ل|الي|حتي|تال|حتال)(?! (?:دابا|الان|الحين|هاد الساعه)))');
/* « avant midi », « before noon », « قبل الظهر » : la matinée, pas l'heure du déjeuner. « depuis midi », « after lunch » : la suite. */
const NOONW = '(?:le |l |the |we?9t )?(?:midi|noon|midday|dejeuner|lunch|l?eghda|lghda)(?! (?:et|and|a|to) \\d)', NOONZ = '(?:ال|وقت )?(?:ظهر|ظهيره|زوال|غدا|منتصف النهار|نص النهار)';
const BEFORENOON = G(`(?:juste |just |right )?(?:avant|before|until|till|jusqu a|9bel|9bl|qbel|7tta l?) ${NOONW}`, `(?:قبل|حتي|الي) (?:من )?${NOONZ}`), AFTERNOON = G(`(?:depuis|since|a partir de|from|past) ${NOONW}|(?:after|apres|mor|mora|be3d|b3d|men be3d) (?:le |l |the |we?9t )?(?:dejeuner|lunch|l?eghda|lghda|noon)`, '(?:منذ|من بعد|بعد|مورا|من) (?:وقت )?(?:ال)?(?:غدا|منتصف النهار)');
/* fenêtre, mots latins, mots arabes, et le jour que ces mots disent déjà */
const PARTS = [
  ['12-18', 'apres midis?|afternoons?', 'بعد (?:ال)?(?:زوال|ظهر)|عصر'],
  ['14-20', '(?:l)?3chiy?y?a', 'عشيه'],
  ['18-', 'last night|yesterday night', 'ليله (?:البارح|امس)', 'yesterday'], ['18-', 'tonight', 'الليله', 'today'],
  ['12-15', 'midis?|(?:l )?heure du dejeuner|dejeuners?|lunch(?:times?| times?| rush| hours?| service| break)?|noon|midday|(?:we?9t )?leghda', '(?:وقت )?الغدا|وقت غدا|ظهيره|منتصف النهار'],
  ['-12', 'matins?|matinees?|mornings?|(?:s)?sba7(?: bekri)?|(?:s)?sbah|(?:s)?sbe7', 'صباح|صبح|صباحا'],
  ['18-', 'soirs?|soirees?|evenings?|(?:the |at )?night|nuits?|(?:l)?lila?|bellil|dinner(?: time| service)?|diners?|(?:we?9t )?l3cha|service du soir', 'مسا|ليل|ليلا|(?:وقت )?العشا'],
];
const TODAY = 'ce|cet|cette|this|had|had l|hadi|pour ce|pour cette', EACH = 'chaque|tous les|toutes les|every|each|kol|koll|kola', OTHER = 'le|la|l|les|du|au|aux|en|dans la|dans l|de|des|d|the|in the|at|for|during|over|a|un|une|pour le|pendant|pendant le|f|fi|b|f l|dyal|dial|the whole|service du|service de';
const RULES = PARTS.flatMap(([v, la, ar, day]) => [
  [v, day || null, new RegExp(`(?<![a-z0-9])(?:(${TODAY})|(${EACH})|(?:${OTHER}))? ?(?<![a-z0-9])(?:${la})(?![a-z0-9])`, 'g')],
  [v, day || null, new RegExp(`(?<![\\u0621-\\u064a])(?:(هاد|هذا|هذه|هادي|هد) (?:ال)?|(كل) |(?:في |ف |من |ديال )?(?:و(?:ال)?|و?(?:فال|بال|لل|ال|ف|ب|ل))?)(?:${ar})(?![\\u0621-\\u064a])`, 'g')],
]);
const H = '(\\d{1,2})(?: ?(h|heures?|hrs?|hours?|o ?clock|am|pm|a m|p m|sa3a|ساعه))?(?: ?(\\d{2})(?!\\d))?';
const E = '(?![a-z0-9\\u0621-\\u064a%.]| ?(?:dh|%|jours?|days?|mois|months?|semaines?|weeks?|ans?|years?|kg|kilos?|pieces?))', B = '(?<![a-z0-9\\u0621-\\u064a.])', AR = '(?: (?:les|la|الساعه|ساعه))?';
const clean = (n, m) => { const v = Number(n), p = String(m || '').replace(/ /g, ''); if (v > 24) return null; return p === 'pm' && v < 12 ? v + 12 : p === 'am' && v === 12 ? 0 : v; };
const BETWEEN = new RegExp(`${B}(?:entre|between|from|de|d|mn|men|ma ?bin|bin|من|ما بين|مابين|بين)${AR} ${H} (?:et|a|and|to|till|until|w|o|7tta l?|7tal|tal|l|و|ل|الي|حتي|حتي ل|حتال) ?(?:الساعه )?${H}${E}`, 'g');
const TWO = new RegExp(`${B}(\\d{1,2}) h (?:a |- ?)?(\\d{1,2}) h${E}`, 'g');
const AFTER = new RegExp(`${B}(?:apres|after|past|a partir de|depuis|since|from|des|mn b3d|men be3d|be3d|b3d|mora|mor|moura|من مورا|مورا|من ورا|ورا|من بعد|بعد|ابتدا من|انطلاقا من)${AR} ${H}${E}`, 'g');
/* « mn 9h l daba », « depuis 14h jusqu'à maintenant » : à partir de cette heure, aujourd'hui */
const SINCEW = /(?:^|[^a-z\u0621-\u064a])(?:depuis|since|mn|men|منذ)(?![a-z])/, DATED = motif('hier|yesterday|lbare7|lbar7|albare7|semaines?|weeks?|s?simana|mois|months?|chh?e?r|ann?ees?|years?|3am|\\w+day|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|week ?ends?|jours?|days?|matins?|soirs?|midis?|janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre|january|february|march|april|may|june|july|august|september|october|november|december|chaque|every|kol|toujours|always', 'البارح|امس|(?:ال)?(?:اسبوع|سيمانه|شهر|عام|سنه|يوم|ايام|نهار|صباح|مسا|ليل)\\S*|كل|دجنبر|نونبر|اكتوبر');
const TILLNOW = new RegExp(`${B}(?:depuis|since|from|des|de|mn|men|من|منذ)${AR} ${H} (?:l|a|to|till|until|jusqu a|7tta l?|7tta|7ta|7tal|tal|ل|حتي|حتي ل|حتال|تال|لحد|الي) ?(?:daba|db|maintenant|now|دابا|الان|دبا)${E}`, 'g');
const BEFORE = new RegExp(`${B}(?:avant|before|b4|jusqu a|until|till|9bel|9bl|9bal|qbel|qbl|7tta l|قبل|حتي|حتي ل)${AR} ${H}${E}`, 'g');
const AT = new RegExp(`${B}(?:a|vers|at|around|about|m3a|f|ف|مع|علي|في)${AR} ${H}${E}`, 'g'), CLOCKED = new RegExp(`${B}(?:الساعه|ساعه) (\\d{1,2})()${E}`, 'g');

const SOFAR = motif('so far|jusqu ici|jusqu a (?:maintenant|present)|pour l instant|until now|up to now|(?:7tta|7ta|tal|7tal) (?:l )?daba|l ?7ed daba', '(?:لحد|حتي|الي حد|حتال|تال|الي) (?:ال)?(?:الان|دابا|الساعه|اللحظه|الحين)'), LONGER = motif('mois|months?|semaines?|weeks?|ch?h?har|chh?er|simana|annee|an|years?|l?3am|hier|yesterday|lbar[ae7]h?', 'شهر|سيمانه|اسبوع|عام|سنه|البارح|امس');
/* « مورا العشرة ديال الليل », « b3d 10 d lil », « 7 du soir » : l'heure dite avec son moment. */
const HW = { 'l?we7da|(?:ال)?وحده': 1, 'jouj|جوج': 2, 'tlata|(?:ال)?(?:تلاته|ثلاثه)': 3, 'l?re?b3a|(?:ال)?(?:ربعه|اربعه)': 4, 'l?khe?msa|(?:ال)?خمسه': 5, 's?se?tta|(?:ال)?سته': 6, 's?se?b3a|(?:ال)?سبعه': 7, 't?te?mn[iy]+a|(?:ال)?(?:تمنيه|ثمانيه|تمانيه)': 8, 't?te?s3o?u?d|(?:ال)?(?:تسعود|تسعه)': 9, 'l?3e?chra|(?:ال)?عشره': 10, 'l?7dach|(?:ال)?(?:حداش|حداعش)': 11, 't?tnach|(?:ال)?(?:طناش|اثنا عشر)': 12 };
const NIGHTLY = new RegExp(`(?<![a-z0-9\\u0621-\\u064a])(\\d{1,2}|${Object.keys(HW).join('|')})(?: h)? (?:(?:d|dyal|dial|du|de la|in the|at|f|ديال|د|في|ف|من) ?)?(l ?lil|lil|ال?ليل|ليلا|(?:ال)?مسا|(?:ال)?عشيه|l?3chiy?y?a|soir|nuit|evening|night|(?:ال)?صباح|صباحا|sba7|sbah|matin|morning)(?![a-z0-9\\u0621-\\u064a])`, 'g');
/* « entre midi et 14h », « entre 11h et midi » : midi est une heure comme une autre. */
const NOONA = /(?<![a-z\d])(entre|between|from|de|mn|men|ma ?bin|bin) (?:midi|noon) (et|a|and|to|till|until|w|o|l) (?=\d)/g, NOONB = /(?<![a-z\d])((?:entre|between|from|de|mn|men|ma ?bin|bin) \d{1,2}(?: ?(?:h|am))?) (et|a|and|to|till|until|w|o|l) (?:midi|noon)(?![a-z])/g, NOONAR = /(ما ?بين|بين|من) (?:منتصف النهار|الظهر|الظهيره|نص نهار|نصنهار) (و|ل|الي|حتي) ?(?=\d)/g;
const spoken = (t) => t.replace(NOONA, '$1 12 h $2 ').replace(NOONB, '$1 $2 12 h').replace(NOONAR, '$1 12 h $2 ').replace(NIGHTLY, (g, w, part) => { const n = /^\d/.test(w) ? +w : HW[Object.keys(HW).find((k) => new RegExp(`^(?:${k})$`).test(w))]; if (!n || n > 12) return g; const am = /صباح|sba7|sbah|matin|morning/.test(part), late = /ليل|lil|nuit|night/.test(part); return `${am ? n % 12 : n === 12 ? (late ? 24 : 12) : late && n < 5 ? n : n + 12} h`; });
/* « between 5 and 8 » sans unité : des heures, sauf quand on parle de prix. En dessous de 8, c'est l'après-midi. */
const PRICES = motif('prix|price\\w*|tmen|taman\\w*|dh|mad|dirhams?|marge|margin|taille|size', 'ثمن\\S*|(?:ال)?اثمنه|سعر\\S*|اسعار\\S*|مقاس\\S*|قياس\\S*');
export function clock(text0) {
  const text = spoken(text0); let s = text.replace(HI, (a) => a.replace(/[a-z\u0621-\u064a]/g, (x) => String.fromCharCode(x.charCodeAt(0) + 0xe000))), hours = null, each = false; const days = [], since = SINCE.test(s); SINCE.lastIndex = 0; if (since) { s = s.replace(SINCE, ' '); days.push('today'); }
  const cut = (r, fn) => { s = s.replace(r, (...g) => { const v = fn(...g); if (!v || hours && v !== hours) return g[0]; hours = v; return ' '; }); }, said = (x, u) => u || /الساعه|ساعه/.test(x);
  const pair = (a, ua, b, ub) => { let x = clean(a, ua || (/pm|p m/.test(ub || '') && Number(a) < 12 && Number(a) < Number(b) ? 'pm' : '')), y = clean(b, ub); if (x == null || y == null || x === y) return null; if (y < x && y < 8 && !ub) y += 12; return `${x}-${y}`; };
  const at = (g, a, u, put) => { const v = said(g, u) ? clean(a, u) : null; return v == null ? null : put(v); };
  cut(TWO, (_, a, b) => pair(a, 'h', b, 'h')); cut(BETWEEN, (g, a, ua, ma, b, ub) => (said(g, ua || ub) ? pair(a, ua, b, ub) : /^(?:entre|between|ma ?bin|bin|ما ?بين|بين)/.test(g) && (+a < +b || +a > 8 && +b < 8) && +a < 13 && +b < 13 && !PRICES.test(text) ? pair(+a < 8 ? +a + 12 : a, 'h', +a < 8 || +a > +b ? +b + 12 : b, 'h') : null));
  cut(TILLNOW, (_, a, u) => { const v = clean(a, u || 'h'); if (v == null) return null; if (!days.includes('today')) days.push('today'); return `${v}-`; });
  cut(AFTER, (g, a, u) => at(g, a, u, (v) => { if (SINCEW.test(g) && !days.length && !DATED.test(text)) days.push('today'); return `${v}-`; })); cut(BEFORE, (g, a, u) => at(g, a, u, (v) => `-${v}`)); cut(AT, (g, a, u) => at(g, a, u, (v) => `${v}-${(v + 1) % 24 || 24}`)); cut(CLOCKED, (_, a) => (Number(a) < 24 ? `${Number(a)}-${Number(a) + 1}` : null));
  cut(BEFORENOON, () => '-12'); cut(AFTERNOON, (g) => (/lunch|dejeuner|ghda|غدا/.test(g) ? '15-' : '12-'));
  for (const [v, d, r] of RULES) cut(r, (g, now, all) => { const k = d || (now ? 'today' : null); if (hours && v !== hours && !(now && v === '-12' && /^-\d+$/.test(hours) && +hours.slice(1) <= 12)) return null; if (k && !days.includes(k)) days.push(k); each = each || !!all; return hours || v; });
  /* « les espèces ce matin jusqu'ici », « مبيعات الصباح لحد الان » : aujourd'hui, pas les matins du mois. */
  if (hours && !days.length && !each && SOFAR.test(text) && !LONGER.test(text)) days.push('today');
  return { hours, days, each, rest: hours || since ? s.replace(/[\ue000-\uf8ff]/g, (x) => String.fromCharCode(x.charCodeAt(0) - 0xe000)).replace(/\s+/g, ' ') : text };
}
