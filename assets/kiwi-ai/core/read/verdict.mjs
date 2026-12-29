/* Kiwi AI · une décision reconnue par l'IA, rendue sous la même forme que celles des règles (decide.mjs).
 *
 * Les règles répondent seules quand elles comprennent toute la phrase. Les autres tournures vont au petit modèle (functions/api/agent/_reader.js),
 * qui ne dit que le sujet et les détails écrits dans la phrase. La réponse et ses chiffres viennent toujours de core/say/decide.mjs.
 *
 *   verdict(d)         ce que l'IA a dit → { calls, focus, about, decided }, ou null : il faut réfléchir
 *   accept(R, U, W)    la lecture gardée : un montant absent de la phrase s'efface, un plat inconnu rend la question au grand modèle */
import { match } from '../match.mjs';

export const SUBJECTS = 'ads delivery_app raise hire fire hours day second_shop loan pay_myself decor equipment promotion remove_dish add_dish supplier prices_up prices_down too_high save clients quiet_hours health';
export const COSTED = 'rent staff goods energy utilities telecom repairs packaging insurance accounting software cleaning marketing financing';
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'], APP = /^(?:glovo|yassir|kooul|jumia)$/, MONTH = { period: 'last_month' };
const text = (v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 60) : undefined), within = (v, a, b) => (Number(v) >= a && Number(v) <= b ? Number(v) : undefined);
const tidy = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== false));

export function verdict(d) {
  if (!d || typeof d !== 'object') return null;
  const amount = /** @type {any} */ (within(d.amount, 1, 1e7)), pct = within(d.percent, 1, 99), item = text(d.item), who = text(d.who), act = String(d.do || '').toLowerCase(), hour = within(d.hour, 0, 24), stop = /^(?:stop|cut|leave|close)$/.test(act);
  const one = (name, args, /** @type {any} */ focus = null, /** @type {any} */ about = undefined) => ({ calls: [{ name, args: tidy(args) }], focus, decided: true, ...(about == null ? {} : { about: typeof about === 'object' ? tidy(about) : about }) });
  /* « raise » d'un plat : son prix, pas une paie */
  switch (d.about === 'raise' && item && !who && d.all !== true ? 'prices_up' : String(d.about || '')) {
    case 'ads': return one('profit', MONTH, 'marketing', { kind: stop ? 'cut' : /^(?:keep|check)$/.test(act) ? 'work' : 'raise', amount });
    case 'delivery_app': { const channel = APP.test(String(d.app || '').toLowerCase()) ? String(d.app).toLowerCase() : 'delivery'; return { calls: [{ name: 'sales', args: { ...MONTH, channel } }, { name: 'profit', args: { ...MONTH } }], focus: 'delivery_decide', focuses: ['delivery_decide', 'commission'], whole: true, decided: true, about: tidy({ kind: stop ? 'stop' : act === 'start' ? 'start' : 'worth', channel, pct }) }; }
    case 'raise': return one('profit', MONTH, 'raise_pay', { amount: within(amount, 20, 20000), pct, who: d.all === true ? undefined : who, all: d.all === true, bonus: act === 'bonus' });
    case 'hire': return one('salary', { hire: true, net: within(amount, 1000, 60000), job: amount >= 1000 ? undefined : text(d.job) || who });
    case 'fire': return one('team', MONTH, 'cut');
    case 'hours': return one('sales', { period: 'last_90_days', by: 'hour' }, 'close_hours', { kind: act === 'stay' || act === 'open' && hour != null && (hour < 5 || hour >= 20) ? 'stay' : act === 'open' ? 'open' : 'close', hour });
    case 'day': { const i = DAYS.indexOf(String(d.day || '').toLowerCase()); return one('sales', { period: 'last_90_days', by: 'weekday' }, 'open_day', i < 0 ? undefined : i); }
    case 'second_shop': return one('profit', MONTH, 'expand');
    case 'loan': return one('profit', MONTH, 'loan');
    case 'pay_myself': return one('profit', MONTH, 'draw');
    case 'decor': return one('profit', MONTH, 'decor', { amount: within(amount, 500, 1e7) });
    case 'equipment': return amount >= 500 ? one('profit', MONTH, 'afford', amount) : one('profit', MONTH, 'buy_gear');
    case 'promotion': return d.free === true ? one('profit', MONTH, 'promo_worth', { pct: 50, free: true }) : item && pct ? one('item', { item, percent: -pct }) : one('profit', MONTH, 'promo_worth', { pct: pct || 10 });
    case 'remove_dish': return item ? one('item', { item }, 'dish_off') : one('menu_review', { what: 'remove' });
    case 'add_dish': return one('profit', MONTH, 'dish_add');
    case 'supplier': return one('supplier_prices', { item, supplier: item ? undefined : text(d.supplier) }, 'change_supplier', { one: !!(item || text(d.supplier)) });
    case 'prices_up': return item ? one('item', { item, price: pct ? undefined : amount, percent: pct }, amount || pct ? null : 'price') : pct ? one('item', { item: 'all', percent: pct }) : one('menu_review', { what: 'reprice' });
    case 'prices_down': return item ? one('item', { item, price: pct ? undefined : amount, percent: pct ? -pct : undefined }, amount || pct ? null : 'price') : pct ? one('item', { item: 'all', percent: -pct }) : one('profit', MONTH, 'lower_prices', {});
    case 'too_high': { const L = COSTED.split(' '), cost = [d.cost, d.type, d.item, ...Object.keys(d)].map((x) => String(x || '').toLowerCase()).find((x) => L.includes(x)) || (d.cost || d.type ? '?' : ''); return L.includes(cost) ? one('profit', MONTH, 'cost_high', { cost }) : cost ? null : one('profit', MONTH, 'save'); }
    case 'save': return one('profit', MONTH, 'save');
    case 'clients': return one('customers', { what: 'lost' }, 'advice');
    case 'quiet_hours': return one('sales', { period: 'last_30_days', by: 'hour' }, 'fill_hours', { part: /^(?:morning|lunch|afternoon|evening)$/.test(String(d.part || '')) ? d.part : undefined });
    case 'health': return one('profit', {}, 'losing');
    default: return null;
  }
}

/* « 12k », « 3 mille », « 2.000 » : le montant peut s'écrire autrement que dans la phrase, mais il doit y être. */
const SPELT = /(?<![a-z])(?:cents?|mille|hundred|thousand|grand|million|alf|alaf|miya|mya|dix|vingt|trente|quarante|cinquante|moitie|half|ten|twenty|thirty|fifty|(?:un|one|two|deux|five|cinq|jouj|khamsa|3achra) ?(?:h|dh|pm|am|heures?|%|percent|pour cent))(?![a-z])|ميه|ميتين|الف|الاف|مليون|عشره|عشرين|خمسين|نص/;
const written = (v, said) => { const s = said.replace(/(\d)[ .,](?=\d{3}(?!\d))/g, '$1'); return new RegExp(`(?<![\\d.])${v}(?![\\d.]*\\d)`).test(s) || v % 1000 === 0 && new RegExp(`(?<![\\d.])${v / 1000} ?(?:k|mil|mille|thousand|alf|alaf|الف|الاف)`).test(s) || !/\d/.test(s) && SPELT.test(s); };
export function accept(R, U, W) {
  const said = String((U.saw || {}).said || ''), calls = R.calls.map((c) => ({ name: c.name, args: { ...c.args } })), a = calls[0].args; let { focus, about } = R; if (about && typeof about === 'object') about = { ...about };
  for (const k of ['price', 'percent', 'net']) if (a[k] != null && !written(Math.abs(a[k]), said)) delete a[k];
  if (about && typeof about === 'object') { for (const k of ['amount', 'pct', 'hour']) if (about[k] != null && !about.free && !(focus === 'promo_worth' && k === 'pct') && !(k === 'hour') && !written(about[k], said)) delete about[k]; } else if (focus === 'afford' && !written(about, said)) { focus = 'buy_gear'; about = undefined; }
  if (a.item && a.item !== 'all') { const L = calls[0].name === 'supplier_prices' ? W.ingredients : W.items, hit = match(a.item, L || [], { strict: true }); if (!hit.length) { if (calls[0].name !== 'supplier_prices') return null; delete a.item; if (about) about.one = false; } }
  if (a.supplier && !match(a.supplier, W.suppliers || [], { strict: true }).length) { delete a.supplier; if (about) about.one = false; }
  if (about && about.who && !match(about.who, W.team || [], { strict: true }).length) delete about.who;
  if (focus === 'losing' && !a.period) a.period = +String(W.today).slice(8) > 7 ? 'this_month' : 'last_month';
  if (calls[0].name === 'item' && !focus && a.price == null && a.percent == null) focus = 'price';
  return { ...R, calls, focus, ...(about == null ? {} : { about }) };
}
