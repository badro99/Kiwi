/* Kiwi AI · le fil : une suite courte garde le sujet et la mesure de la réponse d'avant.
 *
 *   retards de Nadia → « et par rapport à Imane ? »      ses retards aussi, pas ses heures
 *   ventes du tajine → « et niveau marge ? »             la marge du tajine, pas celle de la maison
 *   les plats qui rapportent le plus → « et le pire ? »  le même classement, par l'autre bout
 *   dépenses de la semaine → « quelle catégorie ? »      les dépenses, pas les ventes
 *
 * Quand aucune recherche ne sait répondre à la suite (« quel jour ? » après les annulations), Kiwi ne répond pas à côté : l'IA
 * reçoit la bonne piste. */
import { motif as M } from './norm.mjs';
import { goodsWord, tokens } from './names.mjs';

const WEAKEST = M('pires?|moins (?:bon\\w*|vendu\\w*|rentable\\w*|fort\\w*)|plus (?:faible|bas)\\w*|worst|weakest|lowest|least|a?9ell?|khayb\\w*|d3if\\w*', '(?:ال)?(?:اضعف|اسوا|اقل|خايب|ضعيف)\\S*');
const BEFORE = M('(?:celui|celle|le|la|jour|mois|semaine) d avant|precedent\\w*|prior|(?:the )?(?:one |day |week |month )?before|previous|last (?:week|month)|(?:mois|semaine) dernier\\w*|(?:li|lli) (?:9b[e]?l\\w*|fat\\w*|daz\\w*)|9bel (?:mnou|menha|mnha)', '(?:ال)?(?:لي|اللي|الذي|التي) (?:قبل\\S*|فات\\S*|دازت?|سبق\\S*)|قبل(?:ها|و|ه|منها|منو)|السابق\\S*');
const ONLY = M('only|just|seulement|uniquement|juste|que|ghir|ghi|8ir', 'غير|فقط|بس|سوي'), EXTRA = M('heures? sup\\w*|overtime|over time|extra hours?|sway3 (?:zayd\\w*|sup\\w*)', '(?:ال)?(?:ساعات|سوايع) (?:ال)?(?:اضافيه|زايد\\S*|سوب\\S*)|اوفرتايم');
const VERSUS = M('par rapport|compar\\w*|vs|versus|mieux|plus que|moins que|better|worse|more than|less than|against|kter|ktar|7sen|a7san|9ell mn', 'مقارنه|قارن\\S*|احسن|حسن|افضل|كثر|كتر|اكثر|قل من|اقل من');
const HEAVY = M('(?:quel|quelle|which|what|chmen|chno|ina|anhi) (?:est (?:la |le )?)?(?:categorie|category|poste|type|catigori\\w*|supplier|fournisseur)|(?:qui )?pique', '(?:شمن|اشمن|اي|ما|اما) (?:ال)?(?:كاتيكوري\\S*|صنف|فيه|نوع|بند)');
/* La même durée, juste avant. */
export function earlier(P) {
  const easy = { today: 'yesterday', this_week: 'last_week', this_month: 'last_month', this_year: 'last_year' }[P]; if (easy) return easy; const m = /^(\d{4})-(\d{2})$/.exec(P || ''); if (m) return +m[2] === 1 ? `${+m[1] - 1}-12` : `${m[1]}-${String(+m[2] - 1).padStart(2, '0')}`; return /^\d{4}$/.test(P || '') ? String(+P - 1) : null;
}
export function thread(c, prev, sure) {
  const { P, has, say, dh, pc, iff } = c, all = prev.calls, last = all[all.length - 1], a = last.args || {}, n = last.name, it = c.item(), who = c.person(), cl = c.client(), cat = c.cat(), maybe = (calls, focus) => ({ calls, focus, conf: 0.5, strong: true });
  if (iff || dh.length || pc.length || has('remind', 'write', 'phone', 'add', 'set', 'remove', 'advice')) return null; const alone = !it && !who && !cl && !cat, versus = has('compare') || say(VERSUS), with_ = (x) => { const y = { ...a, ...x }; for (const k of Object.keys(y)) if (y[k] == null) delete y[k]; return y; };
  /* « tomates et semoule » → « assez pour demain ? » : les deux, pas la dernière. */
  if (n === 'stock' && all.length > 1 && all.every((k) => k.name === n && k.args.item) && alone && !has('sale', 'price', 'margin', 'expense', 'dead', 'value') && (has('enough') || P && !/^(?:last_|this_|yesterday)/.test(P))) return sure(all.map((k) => ({ name: n, args: { ...k.args, ...(P && P !== 'today' ? { until: P } : {}) } })));
  /* « le foulard et la ceinture ? » → « et ces 15 derniers jours ? » : les deux */
  if (n === 'sales' && all.length > 1 && all.every((k) => k.name === n && k.args.item) && alone && P && !it && !has('best', 'worst', 'why', 'margin', 'compare', 'method', 'avg', 'team', 'stock', 'refund')) return sure(all.map((k) => ({ name: n, args: { ...k.args, period: P } })));
  /* « le crédit de Mehdi ? » → « et ses points ? » */
  if (n === 'customers' && a.name && alone && has('points') && !cl && !P) return sure([{ name: n, args: { name: a.name } }], 'points');
  if (n === 'team' && a.what && who && who.names.length === 1 && who.names[0] !== a.person && !has('sale', 'salary', 'cost', 'hour', 'work', 'cnss')) { const x = { name: n, args: with_({ person: who.names[0], ...(P ? { period: P } : {}) }) }; return sure(versus && a.person ? [last, x] : [x]); }
  if (n === 'sales' && has('margin') && alone && !P && !has('client', 'team', 'day', 'month', 'expense') && !say(WEAKEST)) {
    const L = all.filter((k) => k.name === 'sales' && k.args.item); if (L.length) return sure(L.map((k) => ({ name: 'item', args: { item: k.args.item } })), 'margin'); if (a.category && !a.by) return sure([last], 'margin');
  }
  /* « le pire le soir ? » → « seulement les desserts » : le même classement, dans ce rayon. */
  if (n === 'sales' && a.by === 'item' && cat && cat.full && !(it && it.full) && !who && !cl && say(ONLY) && !has('stock', 'price', 'margin')) return sure([{ name: n, args: with_({ category: cat.names[0], item: undefined, ...(P ? { period: P } : {}) }) }], prev.focus || undefined);
  /* « Salma hier ? » → « et ses heures sup ? » : les siennes. */
  if (/^(?:team|salary)$/.test(n) && a.person && alone && say(EXTRA) && !has('sale', 'cost')) return sure([{ name: 'team', args: { what: 'overtime', person: a.person, period: P || (/month|week|^\d{4}-\d\d$/.test(a.period || '') ? a.period : 'this_month') } }]);
  if (n === 'cancellations' && alone && (has('day', 'hour', 'item') || has('when', 'which') && !has('who')) && !P) return maybe([last]);
  if (n === 'sales' && alone && !P && !has('day', 'hour', 'month', 'team', 'client', 'ticket') && (a.by === 'item' || a.category && !a.by) && a.order !== 'low_margin') {
    const low = has('worst') || say(WEAKEST), high = !low && has('best') && /worst/.test(a.order || ''); if (low && a.order !== 'worst') { const thin = a.order === 'margin' || has('margin'); return sure([{ name: n, args: with_({ by: 'item', order: thin ? 'low_margin' : 'worst' }) }], thin ? undefined : 'worst'); } if (high) return sure([{ name: n, args: with_({ order: 'best' }) }]);
  }
  if (n === 'sales' && prev.focus === 'refunds' && alone && !P && has('item', 'who', 'when', 'why')) return maybe([last], 'refunds');
  if (n === 'sales' && alone && versus && say(BEFORE) && (a.item || a.category || a.seller || a.hours || a.channel) && !a.by) return sure([{ name: n, args: with_({ compare: 'previous' }) }], 'compare');
  if (n === 'profit' && alone && has('month') && has('best', 'worst')) return maybe([{ name: 'sales', args: with_({ by: 'month', cost: undefined }) }]);
  if ((n === 'profit' || n === 'expenses') && alone && versus && !has('sale', 'why') && a.period) { const p = P && P !== a.period ? P : say(BEFORE) ? earlier(a.period) : null; if (p) return n === 'expenses' && p === earlier(a.period) ? sure([{ name: n, args: with_({ compare: 'previous' }) }]) : sure([last, { name: n, args: with_({ period: p }) }], prev.focus && prev.focus !== 'sure' ? prev.focus : undefined); }
  if (n === 'expenses' && alone && versus && has('sale')) return maybe([last, { name: 'sales', args: { period: P || a.period } }]);
  if (n === 'expenses' && alone && !has('sale') && (has('category') || say(HEAVY))) return sure([{ name: n, args: with_({ about: undefined, supplier: undefined, over: undefined, under: undefined, ...(P ? { period: P } : {}) }) }], 'biggest');
  if (n === 'expenses' && alone && P && has('why') && (a.about || a.supplier || a.category)) return sure([{ name: n, args: with_({ period: P, compare: undefined }) }]);
  /* « et les gobelets ? » après un stock : la réponse dira s'il est suivi ou non. */
  if (n === 'stock' && !P && !who && !cl && !(cat && cat.full) && !(it && it.full) && !has('sale', 'price', 'margin', 'expense', 'order', 'size', 'supplier')) {
    const g = tokens(c.rest).filter(goodsWord), odd = g.filter((w) => !(it && it.said.includes(w))), ing = c.ingredient(); if (odd.length && !ing) return sure([{ name: n, args: { item: c.typed(odd.slice(0, 2)) } }]);
  }
  return null;
}
