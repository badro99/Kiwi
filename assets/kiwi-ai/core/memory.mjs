/* Kiwi AI · ce que Kiwi retient de la boutique : tout ce qu'on lui a dit, rien de caché, et de quoi l'effacer (ui/memory.mjs).
 *
 * Le modèle voit les notes, les rappels et les objectifs. Un numéro CNSS reste sur la fiche : il n'entre jamais dans les faits. */
import { dayName, monthName, period } from './period.mjs';
import { norm } from './read/norm.mjs';

const said = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object' && x.id && x.text) : []), obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
/* Les mots qui ne disent pas de quoi parle une note. */
const EMPTY = new Set(('que qui quoi les des une mon mes ton tes son ses est sont pour sur avec dans par pas plus tout tous toute cette ces moi nous vous jamais note notes rappel rappels rappeler oublie efface supprime retiens dit dis '
  + 'the that this for with and not about note notes reminder reminders reminding forget delete remove remember erase told you '
  + 'التي الذي هذا هذه علي من في الي عن ان ما كل ملاحظه ملاحظات تذكير تذكيرات انس احذف قلت لك ديال اللي باش هاد ديالي عليا dyal dyali lli bach had 3la 3lia gelt lik').split(' '));
const words = (t) => norm(t).split(/[^a-z0-9\u0621-\u064a]+/).filter((w) => w.length > 2 && !EMPTY.has(w)).map((w) => w.replace(/^(?:ال|لل|بال)(?=[\u0621-\u064a]{3,})/, ''));
const alike = (a, b) => a === b || (a.length > 4 && b.length > 4 && a.slice(0, 5) === b.slice(0, 5));
/* « oublie que je ferme le vendredi » : les notes qui partagent ses mots, les plus proches seulement. */
export function near(about, L) {
  const want = words(about); if (!want.length) return []; const S = L.map((x) => { const has = words(x.text); return [x, want.filter((w) => has.some((k) => alike(w, k))).length / want.length]; }), top = Math.max(0, ...S.map((s) => s[1]));
  return top >= 0.5 ? S.filter((s) => s[1] === top).map((s) => s[0]) : [];
}
export async function memory(shop, a, lang) {
  const M = await shop.memo(), notes = said(M.notes).sort((x, y) => (y.at || 0) - (x.at || 0)), all = said(M.reminders), day = (d) => dayName(d, lang);
  const todo = all.filter((r) => !r.done).sort((x, y) => (x.day < y.day ? -1 : 1)), past = all.filter((r) => r.done).sort((x, y) => (x.day < y.day ? 1 : -1)).slice(0, 5);
  const goals = Object.entries(obj(M.goals)).filter(([, g]) => g && g.amount > 0).sort().reverse().slice(0, 12).map(([month, g]) => ({ month, amount: g.amount }));
  const tax = obj(M.tax), told = Object.keys(tax).filter((k) => k !== 'at' && k !== 'unsure').length, P = Object.entries(obj(M.people)), team = P.length ? (await shop.team()).members : [];
  const people = P.map(([id, p]) => ({ id, name: (team.find((m) => String(m.id) === id) || {}).name || '', cnss: String(p.cnss || ''), family: p.family || 0 }));
  const N = notes.map((x) => ({ id: x.id, text: String(x.text).slice(0, 200), at: x.at || 0 })), R = [...todo, ...past].map((x) => ({ id: x.id, text: String(x.text).slice(0, 200), day: x.day, name: day(x.day), ...(x.done ? { done: true } : {}) }));
  const kind = a.kind || '', about = String(a.about || '').trim().slice(0, 120), on = a.day ? period(a.day, shop.today) : null, asked = !!(about || on);
  /* « annule mon rappel de demain » : le jour désigne la ligne, à défaut des mots. */
  const L = [...(about ? near(about, [...N, ...R]) : []), ...(on ? R.filter((x) => !x.done && x.day >= on.from && x.day <= on.to) : [])], /** @type {any} */ hit = asked ? new Set(L.map((x) => x.id)) : null, some = hit && hit.size > 0;
  const facts = { notes: notes.map((x) => x.text), reminders: todo.map((x) => ({ text: x.text, date: x.day, day: day(x.day) })), goals: goals.map((g) => ({ month: monthName(g.month, lang), amount: g.amount })), ...(told ? { tax_answers: told } : {}), ...(people.length ? { payslip_details_for: people.map((p) => p.name).filter(Boolean) } : {}), ...(asked ? { asked_to_forget: about || a.day, matching: hit.size } : {}), ...(kind ? { only: kind } : {}), note: 'the owner erases a line with the bin on the card; nothing is erased by talking' };
  const show = (k, all) => (some ? (k === 'goal' ? [] : all.filter((x) => hit.has(x.id))) : kind && kind !== k ? [] : all);
  /* Rien de ce genre : la phrase le dit, une fiche vide n'ajoute rien. */
  const none = !some && kind && ![['note', N], ['reminder', R], ['goal', goals]].some(([k, all]) => k === kind && all.length);
  return { facts, card: none ? null : { type: 'memory', ...(some || kind ? { only: some ? 'found' : kind } : {}), notes: show('note', N), reminders: show('reminder', R), goals: show('goal', goals), tax: !some && !kind && told ? { regime: tax.regime || '', company: tax.company === true } : null, people: some || kind ? [] : people } };
}
