/* Kiwi AI · la suite de deux ou trois mots, qui ne change qu'une chose à la question d'avant.
 *
 *   « Hicham a fait combien hier ? » → « en espèces seulement »      Hicham, hier, en espèces
 *   « best desserts this month » → « not cheesecake »                les mêmes, sans lui
 *   « meilleure heure du midi » → « et le vendredi »                 la même question, le vendredi
 *   « combien doit Kenza ? » → « rappelle-la gentiment »             le message, pas un rappel d'agenda
 *
 * onward(c, last, prev, put, sure) rend une lecture, ou null. put() garde les réglages d'avant et change ce qu'on lui donne. */
import { motif as M } from './norm.mjs';
import { tokens } from './names.mjs';
import { FILLER } from './words.mjs';

const CASH = M('especes?|cash|liquide|flous', 'نقدا|نقد|كاش|الكاش'), CARD = M('cartes?|cards?|tpe|cb|la carte', '(?:ال|ب|بال)?(?:بطاقه|كارط)');
export const ITSTHEM = /^ +(?:et |w |and |و )?(?:hier |samedi |lbar7 )?(?:il|elle|he|she|howa|hiya|houwa|هو|هي|did he|did she|how much did he|how much did she|combien (?:il|elle)|combien a t (?:il|elle)) /;
const NOTIT = / (?:not|no|except|without|but not|pas|sauf|sans|hors|a part|mn ghir|men ghir|bla|machi|من غير|بلا|بدون|الا|ماشي|ليس|دون) (?:(?:the|le|la|les|l|du|de la) )?/;
const BYBASKET = M('(?:ticket|panier|addition) moyen\\w*|average (?:ticket|basket|bill|order)|basket', '(?:متوسط|معدل) (?:ال)?(?:فاتوره|تذكره|سله|تيكي)');
const GENTLE = M('rappel\\w*|relanc\\w*|remind\\w*|fekk?e?r\\w*|message|sift\\w*|ecri\\w*|write|send', '(?:ال)?تذكير\\S*|فكر\\S*|ذكر\\S*|ميساج|رساله|صيفط\\S*');
const HABITDAY = /^last_8_\w+s$/, OFF = / (?:moins|less|minus|n9es|na9es|ناقص) (\d{1,2})(?: %)? /, GIVE = M('(?:3ti\\w*|na?3ti|n9es\\w*|give|gave|donne|fais|fait|remise|off|discount|reduction)', 'عطيت\\S*|نعطي\\S*|نقصت|تخفيض|خصم');
const words = (c) => tokens(c.rest).filter((w) => !FILLER.has(w) && w.length > 1).length;

export function onward(c, last, prev, put, sure) {
  const { has, say, P } = c, n = last.name, a = last.args || {}, short = words(c) < 6, s = ` ${c.s0} `; if (!short || c.iff && n !== 'item') return null;
  const it = c.item(), who = c.person(), cl0 = c.client(), cat = c.cat(), cl = cl0 && cl0.full ? cl0 : null;
  if (n === 'sales') {
    /* « mon meilleur serveur ? » → « il a fait combien samedi ? » : la personne qu'on vient de montrer */
    if (prev.held && prev.held.as === 'team' && a.by === 'seller' && !it && !who && !cl0 && !cat && ITSTHEM.test(s) && !has('expense', 'profit', 'stock', 'salary', 'late', 'hour', 'refund')) return { ...put({ seller: prev.held.who, by: undefined, order: undefined, limit: undefined, ...(P ? { period: P } : {}) }, null), strong: true };
    /* un vendeur, puis un moyen de paiement : les deux */
    if (a.seller && !it && !who && !cl && !cat && !has('tip', 'refund', 'discount') && (say(CASH) || say(CARD)) && !c.dh.length) return { ...put({ by: 'method', order: undefined, ...(P ? { period: P } : {}) }, say(CASH) ? 'cash' : 'card'), strong: true };
    /* un classement, moins un article */
    if (a.by === 'item' && a.period && it && it.full && !who && NOTIT.test(s) && !P && !c.dh.length && !c.pc.length) return { ...put({ except: it.names[0] }), strong: true };
    /* un classement de l'équipe, au panier moyen */
    if (a.by === 'seller' && say(BYBASKET) && !who && !it) return { ...put({ order: undefined, ...(P ? { period: P } : {}) }, 'avg_ticket'), strong: true };
    /* la même répartition, d'autres jours */
    if (HABITDAY.test(P || '') && /^(?:hour|item|category|seller)$/.test(a.by || '') && !it && !who && !cat && !has('why', 'profit', 'stock', 'expense')) return { ...put({ period: P }), strong: true };
  }
  /* « et net sans TVA » après le bénéfice : il l'est déjà */
  if (n === 'profit' && !P && !it && !has('sale', 'declare', 'howmuch') && /(?:^| )(?:net|sans|hors|without|excl\w*|بدون|بلا|صافي) (?:\S+ ){0,2}(?:tva|vat|taxe?s?|ضريبه|الضريبه)|net sans| ht /.test(s)) return sure([last], prev.focus || undefined);
  /* « et si je donne 20 % ? » après un article */
  if (n === 'item' && a.item && a.item !== 'all' && !it && !cat && c.pc.length === 1 && say(GIVE)) return { ...put(a.price > 0 && a.percent == null ? { price: Math.round(a.price * (100 - Math.abs(c.pc[0].v))) / 100 } : { percent: -Math.abs(c.pc[0].v), price: undefined, add: undefined }, null), strong: true, ...(a.price > 0 && a.percent == null ? { decided: true } : {}) };
  if (n === 'customers' && !it && !who && !P && say(GENTLE) && !has('expense') && (a.what === 'debts' || prev.focus === 'debt' || a.name && prev.held && prev.held.debt)) return sure([{ name: 'message', args: { kind: 'debt', ...(cl ? { to: cl.names[0] } : a.name ? { to: a.name } : {}) } }]);
  return null;
}
/* « moins 15 sur les abayas » : quinze pour cent, pas quinze dirhams. */
export const offOf = (c) => { const m = OFF.exec(` ${c.s0} `); return m && !c.dh.length && !c.pc.length && +m[1] >= 5 && +m[1] <= 70 && / (?:sur|on|f|fi|3la|men|على|علي|ف|من) /.test(` ${c.s0} `) ? -m[1] : null; };
