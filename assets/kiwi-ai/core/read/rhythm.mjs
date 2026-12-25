/* Kiwi AI · « combien je vends par jour ? », « combien de clients par semaine ? », « mes ventes par mois » : un rythme, pas une date.
 *
 * « Combien… par jour » veut une moyenne : répondre par la journée en cours serait juste et inutile. Sans « combien »,
 * « ventes par jour » veut les jours un par un. « Combien je gagne par mois » veut ce qui reste, pas ce que la caisse a reçu. */
import { motif as M } from './norm.mjs';
import { channelsOf } from '../channel.mjs';

const LAST = { day: 'last_30_days', week: 'last_8_weeks', month: 'last_6_months' }, SERIES = { day: 'this_month', week: 'last_8_weeks', month: 'last_12_months' };
const MUST = M('faut|faudrait|dois|devrais|doit|devrait|besoin|necessaire|need|should|must|have to|kh[ae]ss\\w*|lazem|si|if|ila', 'خاص\\S*|يجب|يلزم\\S*|لازم|علي ان|لو|اذا|الا');
const IFF = M('si|if|ila', 'لو|اذا|الا'), ENOUGH = M('(?:c est|est ce|is it|is that|wach|that s) .{0,16}(?:bien|bon|assez|suffisant|correct|normal|good|enough|ok|okay|mezyan|mzyan|kafi)', '(?:واش|هل) .{0,16}(?:مزيان\\S*|كافي\\S*|جيد\\S*|عادي)');
const EARNING = M('gagne\\w*|gagnons|gagner|(?:do|can|will) (?:i|we) (?:really |actually )?(?:make|earn)|(?:i|we) (?:make|earn)|kanrbe?7\\w*|nrbe?7\\w*|kanrb7\\w*', 'نربح\\S*|كنربح\\S*|اربح\\S*|كنربحو');
const SELLING = M('vend\\w*|ventes?|vente|sell\\w*|sold|sales?|turnover|revenue|chiffres?|ca|k?a?nbi3\\w*|lbi3|mbi3at', 'بيع|البيع|مبيعات\\S*|\\S*نبيع\\S*|ابيع');
const BASKET = M('panier|ticket moyen|tickets? moyens?|average (?:ticket|basket|order)|basket', 'السله|سله|معدل التذكره|متوسط التذكره|الباني\\S*');
const GUESTS = M('couverts?|personnes?|gens|passages?|visites?|visiteurs?|people|covers?|guests?|visitors?|bnadem', 'الناس|ناس|شخص|اشخاص|زوار|زائر\\S*|بنادم');
const ELSE = ['why', 'best', 'worst', 'compare', 'discount', 'refund', 'tip', 'method', 'stock', 'left', 'missing', 'price', 'cost', 'margin', 'expense', 'purchase', 'paid', 'charge', 'salary', 'hour', 'work', 'goal', 'cancel', 'theft', 'debt', 'vat', 'cnss', 'tax', 'ae', 'supplier', 'opening', 'hire', 'fire', 'loan', 'buy', 'future', 'season', 'advice', 'breakeven', 'points', 'lost', 'new', 'accountant', 'file', 'kiwi', 'set', 'add', 'brief'];

/* Ce qui se consomme au compteur ne se vend pas : « combien de gaz par mois ». */
const METER = M('l?gaz|gas|butane|butagaz|bouta|eau|electricite|electricity|lkahraba|kahraba|tri?siti|trisinti|essence|gasoil|gazoil|diesel|carburant|fuel|internet|wifi|telephone', '(?:ال)?(?:غاز|بوطه|كهرباء|ضو|ماء|ما|بنزين|مازوط|انترنت|هاتف)');

export function rhythmOf(c, go, /** @type {any} */ { it, item, cat, other = () => null } = {}) {
  const { has, say, flags, P } = c, sat = /^last_\d+_[a-z]+days$/.test(P || '') && !/^last_\d+_days$/.test(P);
  const per = flags.perDay || sat ? 'day' : flags.perWeek ? 'week' : flags.perMonth ? 'month' : flags.perYear ? 'year' : null;
  if (!per || /^(?:today|yesterday|tomorrow|next_|rest_)/.test(P || '')) return null;
  /* « combien je dois vendre par jour ? », « 5 000 par jour, c'est bien ? » : le seuil où l'on commence à gagner, à côté de ce que l'on fait. */
  if (has('sale', 'did') && !it && !cat && !has('team', 'client', 'expense', 'cost', 'price', 'goal', 'hire', 'loan', 'buy', 'future') && (say(MUST) && !say(IFF) && has('howmuch') && c.money == null || c.money >= 100 && say(ENOUGH))) return go('profit', { free: 1, period: 'last_month' }, 'break_even', 0.88);
  if (has(...(say(EARNING) ? ELSE.filter((k) => k !== 'set') : ELSE)) || say(MUST) || say(BASKET) || c.dh.length || c.money != null) return null;
  const who = c.person(), many = has('howmuch', 'avg'), guests = has('client', 'ticket') || say(GUESTS), shelf = !it && !cat && !who && !guests && many && has('item') ? c.shelf() : null; if (shelf) cat = shelf.names[0]; const named = it || cat || who;
  /* Ce qui reste au patron : par jour, sinon le dernier mois entier dit déjà les deux. */
  if (!named && !guests && !sat && (has('profit') || say(EARNING) && !say(SELLING))) return go('profit', { period: P || (per === 'year' ? 'this_year' : 'last_month') }, per === 'day' ? 'per_day' : null, 0.9);
  const channel = channelsOf(c);
  /* « combien de sushis je vends par jour ? » : pas à la carte, on le dit. Jamais la moyenne de toute la maison à la place. */
  const lost = many && !named && !guests && !channel.length && !has('item', 'profit') ? other() : null; if (lost && say(METER)) return go('expenses', { free: 1, about: lost, period: P || 'last_6_months' }, 'per_month', 0.88); if (lost) return go('sales', { free: 1, item: lost, period: P || LAST[per] || 'this_year', ...(per === 'year' ? {} : { per }) }, null, 0.88);
  if (has('profit') || !(has('sale', 'did', 'units') || guests || it || cat || channel.length) || has('team') && !who) return null;
  const what = { ...(named && who && !it ? { seller: who.names[0] } : {}), ...(it ? { item } : cat ? { category: cat } : {}), ...(channel.length === 1 ? { channel: channel[0] } : {}) };
  if (per === 'year') return go('sales', { period: P || 'this_year', ...what }, null, 0.88);
  if (!many && !named && !guests && !channel.length || per === 'day' && /^(?:this|last)_week$/.test(P || '')) return sat ? null : go('sales', { period: P || SERIES[per], by: per, ...what }, null, 0.88);
  return go('sales', { period: P || LAST[per], per, ...what }, guests && !named ? 'per_ticket' : 'per', 0.9);
}
