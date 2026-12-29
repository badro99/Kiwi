/* Kiwi AI · la taille dans une phrase : « abaya nour en M », « f 38 », « size XL », « بمقاس L ».
 *
 * « M » et « 38 » ne veulent rien dire seuls : on ne les lit comme une taille que si la boutique vend cette taille, et que
 * la phrase le dit (une majuscule isolée, « taille », « en 38 », un nombre collé au nom d'un article). La taille devient
 * un mot que rien d'autre ne peut lire, pour que 38 ne soit pas pris pour un prix. */
import { motif as M } from './norm.mjs';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), A = '[\\p{L}\\p{N}]';
const code = (i) => 'zzsize' + String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26)), CODE = / zzsize([a-z])([a-z])(?= )/g;
const SAID = 'tailles?|sizes?|pointures?|taya|ttaya|l?9iyas|l?qiyas|(?:ال|ب|بال|لل|ف|فال)?(?:مقاس|قياس|طاي|طايه)(?:ات)?';
const IN = 'en|in|f|fi|ف|في|بـ?|size|du|le|la|l|ل|ال';
/* Une lettre seule est une taille si elle est en majuscule dans une phrase qui ne l'est pas : « l'abaya », « m'a », « s'il » non. */
export function markSizes(raw, W) {
  const sizes = (W && W.sizes) || []; let t = String(raw || ''); if (!sizes.length) return t;
  const shout = !/\p{Ll}/u.test(t.replace(/(?<!\p{L})(?:X{0,3}[SL]|M)(?!\p{L})/gu, '')) && /\p{Lu}{4}/u.test(t);
  const ours = new Set(((W && W.items) || []).flatMap((n) => String(n).toLowerCase().split(/[^\p{L}]+/u)).filter((w) => w.length > 2)), priced = /prix|price|taman|thaman|ثمن|سعر|remise|%|dh\b|mad\b|درهم/iu.test(t);
  sizes.forEach((s, i) => {
    const z = esc(s), put = ` ${code(i)} `, letters = /^\p{L}+$/u.test(s), num = /^\d/.test(s), end = `(?!${A}|['’.,-]?\\p{L}|[.,]\\d)`;
    /* « taille M », « size: 38 », « مقاس L » : dit en toutes lettres, la casse ne compte pas. */
    t = t.replace(new RegExp(`(?<!${A})(${SAID})(?:\\s*:\\s*|\\s+)(?:(?:en|de|du|le|la|l|dyal|ديال)\\s+)?${z}${end}`, 'giu'), (_, w) => `${w}${put}`);
    if (letters && s.length > 1) t = t.replace(new RegExp(`(?<!${A})(?:l['’\\s]?)?${z}${end}`, 'giu'), put);
    else if (letters && !shout) t = t.replace(new RegExp(`(?<!${A}|['’])(?:(?:[lL]['’])(?=${z}))?${z}${end}(?!\\s+\\p{Lu}\\p{Ll})`, 'gu'), put);
    /* « la yasmine en m », « abaya nour l noir » : en minuscule, seulement après « en » ou devant une couleur. */
    if (letters && s.length === 1) t = t.replace(new RegExp(`(?<!${A})(en|in|f|size)\\s+${z}(?!\\s+(?:an|annee|absence|autre|etat|eau)(?!\\p{L}))${end}`, 'giu'), put).replace(new RegExp(`(?<=\\p{L}{3,}\\s)${z}(?=\\s+(?:noire?|blanc|blanche|rouge|bleue?|verte?|beige|rose|black|white|red|blue|green|k7[ae]?l|ka7la|bida|7mer|7amra|ze?r9a|zre9)(?!\\p{L}))`, 'giu'), put);
    if (num) t = t.replace(new RegExp(`(?<!${A})(${IN})\\s+${z}${end}(?!\\s*(?:dh|mad|درهم|%|h\\b|jours?|days?|mois|months?|minutes?|تيكي|tickets?|clients?))`, 'giu'), (m, w) => (/^(?:du|le|la|l|ل|ال|ب|بـ)$/i.test(w) ? m : put));
    /* « robe lina 36 in stock ? » : le nombre collé au nom d'un article, juste avant la fin ou le stock. */
    if (num && !priced) t = t.replace(new RegExp(`(?<=(${'\\p{L}'}{3,})\\s)${z}(?=\\s*(?:$|[?!.؟,]|(?:${sizes.filter((x) => /^\d/.test(x)).map(esc).join('|')})(?![\\d.,%])(?!\\s*(?:dh|mad|درهم))|(?:(?:in|en|f|ف) ?(?:le |ال)?)?(?:stock|rayon|ستوك)|(?:qui |il |il en )?reste|dispo|avail|left\\b|kayn|متوفر|كاين|باقي))`, 'giu'), (m, w) => (ours.has(w.toLowerCase()) ? put : m));
  });
  /* « taille m w s », « en 38 et 40 » : la suite d'une taille en est une aussi. */
  for (let k = 0, was = ''; k < 4 && was !== t; k++) { was = t; sizes.forEach((s, i) => { t = t.replace(new RegExp(`(zzsize[a-z]{2}\\s+(?:(?:,|/|&|et|and|w|o|ou|or|wla|و|او|ولا)\\s*)+(?:(?:en|f|in|ف|في)\\s+)?)${esc(s)}(?!${A}|['’.,-]?\\p{L}|[.,]\\d|\\s*(?:dh|mad|درهم|%))`, 'giu'), `$1 ${code(i)} `); if (/^\d/.test(s)) t = t.replace(new RegExp(`(zzsize[a-z]{2}\\s+)${esc(s)}(?!${A}|[.,]\\d|\\s*(?:dh|mad|درهم|%|pieces?|jours?|days?|fois))`, 'giu'), `$1${code(i)} `); }); }
  return t;
}
const STAYS = M('dispo\\w*|available|encore|still|kayna?|kaynin|kayen|il y a|ya|y a|in stock|on the shelf|en rayon|chez (?:moi|nous)|b9at|b9aw', 'متوفر\\S*|موجود\\S*|كاين\\S*|كاينه|عندي|عندنا|باقي\\S*'), GOES = M('part|partent|sort\\w*|marche\\w*|tourne\\w*|moving|moves?|move|popular|demand\\w*|prefer\\w*|kaymchi\\w*|kayt?khrej|kaytba3\\w*', 'كيمشي\\S*|كيتباع\\S*|كيخرج\\S*|مطلوب|مطلوبه|الطلب علي|تباع|يباع');
/* « quelles tailles partent pas ? » */
export const STUCK = M('(?:part\\w*|sort\\w*|vend\\w*|vont|marche\\w*|tourne\\w*) (?:pas|jamais|mal)|(?:doesn|don|isn|aren|not) ?t? (?:sell|selling|move|moving)|sells? (?:badly|slowly)|ma ?ka(?:y|t)?(?:tba3|mchi|khrej)\\w*', '(?:ما|لا) ?(?:كيتباع|كتباع|تباع|يباع|كيمشي|كتمشي|كيخرج)\\S*');
/* « il me reste des abayas en M ? » : le stock. « quelle taille se vend le mieux ? » : les ventes, taille par taille.
 * « quelles tailles manquent ? » reste au stock, qui montre déjà chaque taille. */
export function sizeAsk(c, go, { it, item, cat, period, other }) {
  const { has, say, size } = c; if (!(c.W.sizes || []).length || !size && !has('size')) return null;
  const goes = say(GOES) || has('best', 'worst') && !has('order'), sold = has('sale', 'units', 'did', 'ticket') || goes || !!c.P && !/^(?:today|now|all|next_|rest_|tomorrow)/.test(c.P) && has('howmuch'), left = has('stock', 'left', 'missing', 'order', 'dead', 'value') || say(STAYS) && !has('sale'), odd = it ? null : other(), name = it ? item : odd || undefined, where = !name && cat ? cat.names[0] : undefined;
  if (c.more.length) return null;
  if (size) {
    if (left && !goes || !sold) return where ? null : go('stock', { free: 1, item: name, size }, null, name || left ? 0.9 : 0.78);
    /* « ça se vend mieux en XL » : on montre toutes les tailles, le XL à sa place. */
    if (has('best', 'worst', 'compare')) return go('sales', { by: 'size', item: name, category: where, period, order: has('worst') && !has('best') ? 'worst' : undefined }, null, 0.9);
    return go('sales', { free: 1, item: name, category: where, size, period }, null, 0.9);
  }
  if (has('compare') && !left || sold && !left || goes && !has('missing', 'left')) return go('sales', { free: odd ? 1 : 0, by: 'size', item: name, category: where, period, order: has('worst') && !has('best') || say(STUCK) ? 'worst' : undefined }, null, 0.9);
  return null;
}
/* s : la phrase normalisée. Rend la taille et la phrase sans elle ; `more` : les autres tailles dites. */
export function sizeOf(s, W) {
  const sizes = (W && W.sizes) || [], found = []; if (!sizes.length) return { size: null, more: [], rest: s };
  const rest = s.replace(CODE, (_, a, b) => { const x = sizes[(a.charCodeAt(0) - 97) * 26 + b.charCodeAt(0) - 97]; if (x && !found.includes(x)) found.push(x); return ' '; }).replace(/\s+/g, ' ');
  return { size: found[0] || null, more: found.slice(1), rest };
}
