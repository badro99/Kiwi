/* Kiwi AI · la suite d'une décision : « et mardi ? » après « dois-je fermer le lundi ? », « et le loyer ? », « et de 5 % ? », « at 4,000 ».
 *
 * La même question repart avec le nouveau détail. Le sujet seul était retenu : « et dimanche ? » donnait « votre jour le plus calme est le
 * dimanche », lu sur les seuls dimanches. Rien n'est repris dès qu'un mot reste inexpliqué ou que la phrase a son propre sujet : elle se lit
 * alors comme avant, ou l'IA la prend. */
import { COSTS, PART, hourSaid, unexplained } from './decide.mjs';

/* « et dimanche dernier ? » demande ce jour-là, pas s'il faut fermer le dimanche. */
const PASTONE = /(?<![a-z])(?:last|this|derni(?:er|ere)s?|passee?s?|prochaine?s?|next|li ?fat|lli fat|jay)(?![a-z])|الماضي|اللي فات|الجاي|القادم|المقبل/;
const OWN = ['who', 'sale', 'did', 'client', 'stock', 'vat', 'tax', 'cnss', 'why', 'which', 'best', 'worst', 'compare', 'ticket', 'bill', 'debt', 'file'];

export function decideNext(c, days0) {
  const day = days0[0] ?? null, p = c.prev, S = c.s0, w = S.split(/[^a-z0-9\u0621-\u064a%]+/).filter(Boolean), last = p && p.calls && p.calls[p.calls.length - 1]; if (!last || w.length > 6) return null;
  const f = p.focus, was = p.about != null && typeof p.about === 'object' ? p.about : {}, sum = c.dh[0] ?? c.any.find((v) => v >= 100), pct = c.pc.length && c.pc[0].v > 0 && c.pc[0].v < 100 ? c.pc[0].v : null;
  const again = (calls, focus, about, more = {}) => ({ calls, focus, conf: 0.93, strong: true, decided: true, ...(about == null ? {} : { about }), ...more }), days = [{ name: 'sales', args: { period: 'last_90_days', by: 'weekday' } }], hours = [{ name: 'sales', args: { period: 'last_90_days', by: 'hour' } }], month = [{ name: 'profit', args: { period: 'last_month' } }];
  if (c.item() || c.client() || c.person() || c.has(...OWN)) return null;
  /* « octobre » est déjà lu comme une date : il n'est plus dans ce qui reste de la phrase */
  const rest = new Set(String(c.rest).split(/[^a-z0-9\u0621-\u064a]+/)); if (unexplained(c).some((x) => rest.has(x) || !c.P)) return null;

  if (f === 'open_day' || f === 'close_hours') {
    const hour = hourSaid(S, was.kind !== 'open'); if (PASTONE.test(S)) return null;
    if (f === 'open_day' && day != null && hour == null) return again(days, f, days0.length > 1 ? days0 : day);
    if (f === 'close_hours' && was.kind && hour != null && day == null) return again(hours, f, { ...was, hour });
    /* un jour après une heure, ou l'inverse : « fermer à 21 h le dimanche » ou « fermer le dimanche » ? L'IA lit la conversation. */
    return day != null || hour != null ? { calls: hours, focus: 'close_hours', conf: 0.6 } : null;
  }
  if (f === 'fill_hours') { const part = (PART.find(([, re]) => re.test(S)) || [])[0]; return part ? again([{ name: 'sales', args: { period: 'last_30_days', by: 'hour' } }], f, { part }) : null; }
  if (f === 'cost_high') { const k = (COSTS.find(([, re]) => re.test(S)) || [])[0]; return k && !c.P ? again([last], f, { ...was, cost: k }) : c.P && was.cost && !/^(?:today|yesterday|tomorrow|next_)|day/.test(c.P) && c.P <= '9' ? again([{ name: last.name, args: { ...last.args, period: c.P } }], f, was) : null; }
  if (pct != null && (f === 'lower_prices' || f === 'promo_worth')) return again(p.calls, f, { ...was, pct, free: undefined });
  if (pct != null && f === 'delivery_decide' && p.calls.length === 2) return again(p.calls, f, { ...was, pct }, { focuses: [f, 'commission'], whole: true });
  if (f === 'raise_pay' && (sum >= 100 && sum <= 20000 || pct != null) && was) return again(p.calls, f, { ...was, amount: pct != null ? undefined : sum, pct: pct ?? undefined });
  if ((f === 'buy_gear' || f === 'afford') && sum >= 1000) return again(month, 'afford', sum);
  if (last.name === 'salary' && last.args && last.args.hire && sum >= 1000 && pct == null) return again([{ name: 'salary', args: { ...last.args, net: sum, gross: undefined } }], f || undefined);
  return null;
}
