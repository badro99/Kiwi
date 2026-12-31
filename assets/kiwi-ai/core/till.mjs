/* Kiwi AI · la caisse d'un jour fini : fermée quand, par qui, et s'il manquait quelque chose.
 * La règle est celle de la ligne de l'accueil (assets/sky/last-till.js) : un tiroir que personne n'a compté n'est jamais « juste »,
 * et deux tiroirs dont les écarts se compensent ne le sont pas non plus ; un écart à la passation compte autant que celui du soir. */
import { dow, add, DAYS } from './period.mjs';
import { mad } from './sales.mjs';

/* La carte porte la date du comptage : une caisse du 30 fermée à 1 h du matin a été comptée le 31. */
export const counting = (day, at, cutoff = 5) => (+String(at).slice(0, 2) < cutoff ? add(day, 1) : day);
const KEPT = 7;   // la caisse garde ses gestes huit jours sous la main (functions/api/agent/_shop-data.js › drawer)
/** @param {any} shop @param {any[]} D les gestes de la caisse @param {string|null} asked un jour ; rien : le dernier jour fermé @param {string} lang @param {(x: any) => any} card */
export async function closing(shop, D, asked, lang, card) {
  const opened = D.filter((e) => e.event_type === 'open').map((e) => ({ id: e.terminal_id + '\u0001' + e.session_id, day: shop.businessDay(e.occurred_ts), at: e.occurred_ts, by: e })), of = (s) => D.filter((e) => e.terminal_id + '\u0001' + e.session_id === s.id), shut = (s) => of(s).find((e) => e.event_type === 'close');
  const day = asked || opened.filter(shut).map((s) => s.day).sort().pop() || add(shop.today, -1), S = opened.filter((s) => s.day === day), base = { till_day: day, weekday: DAYS[lang][dow(day)], when: day === shop.today ? 'today' : day === add(shop.today, -1) ? 'yesterday' : 'before' };
  if (!S.length) return { facts: { ...base, none: day < add(shop.today, -KEPT) ? 'too old, its report has it' : 'no till opened that day' }, card: null };
  const Z = S.map(shut).filter(Boolean), left = S.length - Z.length, G = [], T = await shop.team().catch(() => null), who = (e) => (e && (e.actor_name || ((T && T.members.find((m) => String(m.id) === String(e.actor_id))) || {}).name)) || undefined;
  for (const s of S) for (const e of of(s)) if ((e.event_type === 'close' && e.counted_cents != null || e.event_type === 'handover') && e.gap_cents) G.push(Number(e.gap_cents));
  const last = Z.sort((a, b) => a.occurred_ts - b.occurred_ts)[Z.length - 1], blind = Z.filter((e) => e.counted_cents == null).length, counted = Z.length && !blind && !left ? Z.reduce((t, e) => t + Number(e.counted_cents), 0) : null, sum = (f) => G.filter(f).reduce((t, v) => t + v, 0), less = -sum((v) => v < 0), more = sum((v) => v > 0), first = S.reduce((a, b) => (b.at < a.at ? b : a));
  const facts = { ...base, drawers: S.length, opened_at: shop.hm(first.at), opened_by: who(first.by), ...(left ? { still_open: left } : {}), ...(last ? { closed_at: shop.hm(last.occurred_ts), closed_by: who(last) } : {}), ...(blind ? { not_counted: blind } : {}), ...(counted != null ? { counted: mad(counted) } : {}), ...(less ? { missing: mad(less) } : {}), ...(more ? { over: mad(more) } : {}) };
  return { facts, card: counted != null ? card({ hero: facts.counted, closed: counting(day, facts.closed_at, shop.cutoff), at: facts.closed_at, rows: less && more ? [] : [{ key: 'difference', value: mad(more - less) }] }) : null };
}
