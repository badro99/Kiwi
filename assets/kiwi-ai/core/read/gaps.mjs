/* Kiwi AI · ce que la phrase demandait en plus, et que la recherche trouvée laissait tomber sans le dire.
 *
 *   « échéances TVA et CNSS »                    deux déclarations, deux dates
 *   « il reste des robes lina noires ? »         la couleur part avec la recherche, qui dira si elle est notée
 *   « ticket moyen hier → et par vendeuse ? »    le ticket moyen de chacune, pas leurs ventes
 *   « prévision janvier », dit en décembre        le janvier qui vient, pas celui qui est passé
 *   « viande hachée w <mot inconnu> »            la moitié n'est pas comprise : l'IA, pas une demi-réponse
 *
 * Tourne en dernier, sur la lecture choisie. Dans le doute, la lecture n'est plus sûre et l'IA la reçoit comme piste. */
import { OVERDUE } from './owing.mjs';
import { motif as M } from './norm.mjs';
import { goodsWord, tokens } from './names.mjs';
import { FILLER } from './words.mjs';

const unsure = (best) => ({ ...best, conf: Math.min(best.conf, 0.5), strong: undefined });
/* Les couleurs qui ne sont ni un légume, ni un fruit, ni un café : « orange », « crème », « خضر » n'y sont pas. */
const HUE = M('noire?s?|blacks?|k7a?l|k7ela?|ke?7la|lk7e?l|blanche?s?|blancs?|whites?|byed|beda|bida|bayda|rouges?|reds?|7me?r|7a?mra|bleue?s?|blues?|zre?9|zer9a|vertes?|verts?|greens?|jaunes?|yellows?|sfe?r|safra|roses?|pinks?|werdi|beiges?|marrons?|browns?|9ehwi|grise?s?|gre?ys?|rmadi|violette?s?|purple|mauves?|dore[es]*|argente[es]*|bordeaux|olives?|kaki|turquoise|ecru|taupe|nude|bleu marine|navy', '(?:ال)?(?:اسود|سوداء?|كحل|كحله|الكحلين|كحلين|ابيض|بيضاء?|احمر|حمراء?|حمر|ازرق|زرقاء?|زرق|اخضر|خضراء?|اصفر|صفراء?|وردي|ورديه|زهري|بيج|بني|رمادي|بنفسجي|موف|زيتوني|دهبي|ذهبي|فضي)');
const DEADLINE = M('echeances?|deadlines?|dates? limites?|quand|when|imta|imtta|fo9a?ch|fou9ach|a[kj]ha?r (?:ajal|delai)|due', '(?:اخر )?(?:ال)?اجل|موعد\\S*|مواعيد|متي|امتي|فوقاش|وقتاش');
const YEARGOAL = M('(?:yearly|annual|annuel\\w*|l annee|this year|for 20\\d\\d|20\\d\\d|had l ?3am|l3am)', 'العام|السنه|السنوي\\S*|20\\d\\d');
const PENDING = M('(?:open|pending|outstanding|late|undelivered) (?:orders?|deliver\\w*)|(?:orders?|commandes?|livraisons?) (?:en attente|en cours|en retard|pending|not (?:yet )?(?:delivered|received)|prevues?|attendues?)|(?:commandes?|orders?) (?:pas (?:encore )?(?:recues?|livrees?|arrivees?))', '(?:ال)?(?:طلبيات|طلبيه|كوموندات|كوموند) (?:ال)?(?:معلق\\S*|متاخر\\S*|باقي\\S*|مازال\\S*|في الانتظار)');
const SOMEORDER = M('(?:any|some|combien de|how many|chi) (?:commandes?|orders?|lkomand\\w*|koman\\w*)|(?:commandes?|orders?) (?:prevues?|scheduled|booked|reserve\\w*)', '(?:شي|واش كاين\\S*|كم من|شحال من) (?:شي )?(?:كوموند\\S*|طلبيه|طلبيات|طلبات)');
const BOUGHT = M('achats?|purchases?|purchase history|history|historique|ach[ae]te\\w*|prend|commande|buys?|bought|orders?|k[ae]t?[yt]?chri|katchri|kaychri|chra|chrat|kha?da?t?|katakhod|kayakhod', '(?:مشتريات|شرا|شرات|اشتري|اشترت|تشتري|يشتري|كتشري|كيشري|خدا|خدات|كتاخد|كياخد)\\S*'), LASTFEW = M('derni\\w*|last|recent\\w*|akhir|\\d+', 'اخر|الاخير\\S*');
const FROM = / (?:mn|men|من) (?:chher |شهر )?(?:janv|fev|mars|avril|mai|juin|juil|aout|sept|octo|nov|dec|yan|fib|abri|ghoch|chout|okt|nou|doj|يناير|فبراير|مارس|ابريل|ماي|يونيو|يوليو|غشت|شتنبر|سبتمبر|اكتوبر|نونبر|نوفمبر|دجنبر|ديسمبر)/;
const SETTLED = M('(?:deja|encore|bien|already|yet) (?:paye|regle|paid|settled)\\w*|(?:paye|regle)e? ou (?:pas|non)|paid (?:or not|yet)|is \\w+ paid|(?:wach|wash) (?:t|kh)\\w*khell?e?s\\w*|tkhellsa?t', 'واش (?:ت?خلص\\S*)|هل (?:تم )?(?:اداء|دفع|تسديد)\\S*');
const VIP = M('vips?|plus de \\d+ (?:achats?|visites?)|(?:plus|more) (?:de |than )?\\d+ (?:dh|mad|visits?)|inactifs?|inactives?|fideles?|loyal', 'المميزين|الاوفياء');
const CUP = M('verres?|gobelets?|cups?|glasses|kisan|kissan|kassan', '(?:ال)?(?:كؤوس|كاسات|كيسان|اكواب|كوبات|كوبليات)'), CUPW = /^(?:verres?|gobelets?|cups?|glasses|kiss?an|kassan|(?:ال)?(?:كؤوس|كاسات|كيسان|اكواب|كوبات|كوبليات))$/;
const nextYear = (p) => p.replace(/\d{4}(?=-)/g, (y) => String(+y + 1));

/* `open` : la même lecture des mots, sur un morceau. */
export function gaps(best, c, prev) {
  if (!best || best.reply || best.compose || best.decided || !(best.calls || []).length) return best;
  const { has, say } = c, on = (r) => r.test(` ${c.s0} `), one = best.calls.length === 1, k = best.calls[0], a = k.args || {}; if (!one) return best; const put = (x, more) => ({ ...best, calls: [{ name: k.name, args: { ...a, ...x } }], ...more });
  if (k.name === 'taxes' && /^(?:vat|cnss)$/.test(a.what || '') && has('vat') && has('cnss') && !has('compare') && !c.dh.length) {
    const p = a.period && soon(a.period, c.W.today), args = p ? { period: p } : {}, f = best.focus === 'when' || say(DEADLINE) ? 'when' : best.focus || null; return { ...best, calls: ['vat', 'cnss'].map((what) => ({ name: 'taxes', args: { what, ...args } })), focus: null, focuses: [f, f], both: true, heard: [], conf: Math.max(best.conf, 0.88) };
  }
  if ((k.name === 'forecast' || k.name === 'taxes' && best.focus === 'when') && a.period) { const p = soon(a.period, c.W.today); if (p) return put({ period: p }); }
  if (k.name === 'sales' && a.by === 'seller' && !a.item && !a.category && (has('avg') || prev && prev.focus === 'average' && !has('sale', 'units', 'best', 'worst', 'ticket'))) return put({}, { focus: 'average' });
  /* « solde houda tazi » → « ses 2 derniers achats » : les siens, pas ceux de la boutique */
  const L = prev && (prev.calls || []).slice(-1)[0]; if (k.name === 'expenses' && !a.supplier && !a.about && L && L.name === 'customers' && L.args && L.args.name && say(BOUGHT)) { const r = { ...best, calls: [{ name: 'customers', args: { name: L.args.name, what: 'buys' } }], focus: null, conf: 0.88 }; return say(LASTFEW) ? unsure(r) : r; }
  /* « facture distrib boissons déjà payée ? » : ce qu'on doit à cette maison ; « Boissons » est dans son nom, pas un rayon de dépenses */
  const S = k.name === 'expenses' && !c.dh.length && c.supplier(); if (S && S.full && has('bill') && (say(OVERDUE) || say(SETTLED))) return { ...best, calls: [{ name: 'owed', args: { supplier: S.names[0] } }], focus: null, conf: 0.88 };
  /* « le crédit de Mehdi ? » → « et Houda Tazi ? » : son crédit aussi */
  if (k.name === 'customers' && a.name && !a.what && !best.focus && L && L.name === 'customers' && L.args && L.args.what === 'debts' && L.args.name && !has('points', 'visit', 'phone', 'sale', 'when')) return put({ what: 'debts' });
  /* « le couscous vendredi ? » → « et par carte ? » : la carte d'un seul article ne se sépare pas, on ne répond pas pour toute la boutique */
  if (k.name === 'sales' && a.by === 'method' && !a.item && !a.category && L && L.name === 'sales' && L.args && (L.args.item || L.args.category) && !has('sale', 'did')) return unsure(best);
  if (k.name === 'cancellations' && has('why')) return put({ why: true });
  /* « qu'est-ce que Houda achète ? », « khadija purchase history » : ce qu'elle achète d'habitude. « ses 2 derniers achats » : pas la même liste, l'IA. */
  if (k.name === 'customers' && a.name && !a.what && !best.focus && say(BOUGHT) && !has('howmuch', 'best', 'points', 'debt', 'visit', 'when', 'phone')) return say(LASTFEW) ? unsure(put({ what: 'buys' })) : put({ what: 'buys' }, { conf: Math.max(best.conf, 0.88) });
  /* « li tba3o 9ell mn octobre », « الأكثر مبيعا من أكتوبر » : depuis octobre, pas octobre seul */
  if (k.name === 'sales' && a.by === 'item' && /^\d{4}-\d\d$/.test(a.period || '') && a.period < c.W.today.slice(0, 7) && FROM.test(` ${c.s0} `)) return put({ period: `${a.period}..${c.W.today}` });
  if (k.name === 'goal' && !a.amount && on(YEARGOAL) && !has('month')) return unsure(best);
  if (k.name === 'file' && (has('refund', 'cancel') || a.kind === 'clients' && say(VIP))) return unsure(best);
  if (k.name !== 'change' && k.name !== 'message' && c.supplier() && say(PENDING) && !has('bill', 'debt', 'paid')) return unsure(best);
  /* « كيسان » sonne comme « Cuisine » : des verres, pas ce fournisseur. */
  if (k.name === 'owed' && a.supplier && c.supplier() && c.supplier().said.every((w) => CUPW.test(w))) return { ...best, calls: [{ name: 'stock', args: { item: c.typed(c.supplier().said) } }], focus: null };
  if (k.name === 'stock' && !c.dh.length) {
    if (on(SOMEORDER) && !has('stock', 'missing') && c.P && c.P !== 'today') return unsure(best);
    const cup = say(CUP) && tokens(c.rest).find((w) => CUPW.test(w)), own = cup && [c.ingredient(), c.item()].find((x) => x && x.full && x.said.some((w) => CUPW.test(w))); if (cup && !own && !(best.each) && a.item && !tokens(String(a.item).toLowerCase()).some((w) => CUPW.test(w) || goodsWord(w) && /^(?:verre|gobelet)/.test(w))) return put({ item: c.typed([cup]) }, { focus: best.focus === 'order' ? 'order' : null });
  }
  if ((k.name === 'stock' || k.name === 'sales') && (a.item || a.category || a.size) && (c.W.sizes || []).length && !a.by) { const h = hue(c, a); if (h) return k.name === 'stock' ? put({ color: h }) : unsure(best); }
  return best;
}
/* La couleur dite, sauf quand elle est dans le nom de l'article (« Blazer Ivoire »). */
function hue(c, a) {
  if (!c.say(HUE) || / black friday /.test(` ${c.s0} `)) return null; const named = tokens(String(a.item || '').toLowerCase());
  const w = tokens(c.rest).find((x) => HUE.test(` ${x} `)); return w && !named.includes(w) ? c.typed([w]) : null;
}
/* Une échéance ou une prévision ne se demande pas pour un mois passé depuis presque un an : c'est celui qui vient. */
export function soon(p, today) {
  const m = /^(\d{4}-\d{2})(?:-\d{2})?(?:\.\.\d{4}-\d{2}(?:-\d{2})?)?$/.exec(p || ''); if (!m) return null; const months = (+today.slice(0, 4) - +m[1].slice(0, 4)) * 12 + +today.slice(5, 7) - +m[1].slice(5); return months >= 9 && months <= 12 ? nextYear(p) : null;
}
/* « viande hachée w fromaj » : un nom trouvé d'un côté, un mot que rien n'explique de l'autre. */
export function halfHeard(best, segs, d, found) {
  if (found.length !== 1 || segs.length !== 2) return false; const lone = (s) => { const x = d(s), w = tokens(x.rest).filter((t) => !FILLER.has(t) && !/\d/.test(t) && !x.known(t)); return w.length === 1 && w[0].length > 3 && !x.P; };
  return segs.some((s) => !found[0].said.some((w) => tokens(s).includes(w)) && lone(s));
}
