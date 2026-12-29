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
const AFTER = new RegExp(`${B}(?:apres|after|past|a partir de|depuis|since|from|des|mn b3d|men be3d|be3d|b3d|من بعد|بعد|ابتدا من|انطلاقا من)${AR} ${H}${E}`, 'g');
const BEFORE = new RegExp(`${B}(?:avant|before|jusqu a|until|till|9bel|qbel|7tta l|قبل|حتي|حتي ل)${AR} ${H}${E}`, 'g');
const AT = new RegExp(`${B}(?:a|vers|at|around|about|m3a|f|ف|مع|علي|في)${AR} ${H}${E}`, 'g'), CLOCKED = new RegExp(`${B}(?:الساعه|ساعه) (\\d{1,2})()${E}`, 'g');

export function clock(text) {
  let s = text.replace(HI, (a) => a.replace(/[a-z\u0621-\u064a]/g, (x) => String.fromCharCode(x.charCodeAt(0) + 0xe000))), hours = null, each = false; const days = [], since = SINCE.test(s); SINCE.lastIndex = 0; if (since) { s = s.replace(SINCE, ' '); days.push('today'); }
  const cut = (r, fn) => { s = s.replace(r, (...g) => { const v = fn(...g); if (!v || hours && v !== hours) return g[0]; hours = v; return ' '; }); }, said = (x, u) => u || /الساعه|ساعه/.test(x);
  const pair = (a, ua, b, ub) => { let x = clean(a, ua || (/pm|p m/.test(ub || '') && Number(a) < 12 && Number(a) < Number(b) ? 'pm' : '')), y = clean(b, ub); if (x == null || y == null || x === y) return null; if (y < x && y < 8 && !ub) y += 12; return `${x}-${y}`; };
  const at = (g, a, u, put) => { const v = said(g, u) ? clean(a, u) : null; return v == null ? null : put(v); };
  cut(TWO, (_, a, b) => pair(a, 'h', b, 'h')); cut(BETWEEN, (g, a, ua, ma, b, ub) => (said(g, ua || ub) ? pair(a, ua, b, ub) : null));
  cut(AFTER, (g, a, u) => at(g, a, u, (v) => `${v}-`)); cut(BEFORE, (g, a, u) => at(g, a, u, (v) => `-${v}`)); cut(AT, (g, a, u) => at(g, a, u, (v) => `${v}-${(v + 1) % 24 || 24}`)); cut(CLOCKED, (_, a) => (Number(a) < 24 ? `${Number(a)}-${Number(a) + 1}` : null));
  for (const [v, d, r] of RULES) cut(r, (g, now, all) => { const k = d || (now ? 'today' : null); if (hours && v !== hours) return null; if (k && !days.includes(k)) days.push(k); each = each || !!all; return v; });
  return { hours, days, each, rest: hours || since ? s.replace(/[\ue000-\uf8ff]/g, (x) => String.fromCharCode(x.charCodeAt(0) - 0xe000)).replace(/\s+/g, ' ') : text };
}
