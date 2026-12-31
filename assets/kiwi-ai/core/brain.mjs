/* Kiwi AI · d'une question à une réponse, sans IA quand on a compris.
 *
 *   const r = await think(texte, { W, prev, screen, look })
 *   → { lang, parts: [{ name, r, text, focus }], text, reply, memory, sure }
 *
 * look(calls, lang) : lance les recherches (le serveur dans l'application, sqlite dans les tests). La
 * phrase s'écrit ici : le chiffre demandé d'abord, puis le reste. `memory` est ce qu'on garde pour
 * comprendre la question suivante. */
import { understand } from './intent.mjs';
import { say } from './say.mjs';
import { lead, talk } from './lead.mjs';
import { duelWords, gapWords, shareWords, sumWords } from './say/duel.mjs';
import { clock } from './say/hours.mjs';

/* Le texte d'une recherche : la phrase qui répond à ce qui était demandé, puis la phrase de la fiche. */
export const compose = (name, r, lang, focus, about) => clock(composed(name, r, lang, focus, about));
function composed(name, r, lang, focus, about) {
  if (r.ask) return say(name, r, lang);
  const L = focus ? lead(name, r, focus, lang, about) : null; if (L && L.only) return L.text;
  const base = say(name, r, lang); return L && L.text ? (L.keep === false ? L.text : `${L.text} ${base}`.trim()) : base;
}
/* La personne que la réponse vient de montrer : « et elle, elle achète quoi ? », « envoie-lui un message ». Un seul nom, ou le premier d'un classement ; jamais une liste. */
function shownBy(p) {
  const c = p && p.r && p.r.card, one = c && Array.isArray(c.rows) && c.rows[0]; if (!one || !one.name) return null;
  if (p.name === 'sales' && p.args.by === 'seller' && p.args.order !== 'worst' && p.focus !== 'last_seller') return { who: one.name, as: 'team' };
  if (p.name !== 'customers') return null;
  return (c.type === 'clients' && /^(?:best|one)$/.test(c.kind || '') && c.hero == null) || (c.type === 'debts' && c.rows.length === 1) ? { who: one.name, as: 'client' } : null;
}
/* Le prix dit et le prix proposé : « oui, fais-le » et « et à 85 ? » les reprennent. Deux nombres, jamais la fiche. L'écran garde la même chose (ui/ask.mjs). */
export function heldFrom(parts) {
  const one = parts.length === 1 && parts[0];
  if (one && one.name === 'sales' && one.args.by === 'day' && /^(?:best|worst)$/.test(one.focus)) {
    const day = one.r.facts?.[one.focus === 'best' ? 'best' : 'weakest']?.name;
    if (/^\d{4}-\d\d-\d\d$/.test(day)) return { day };
  }
  /* « mon pire article ? » → « mets-le en promo » : le premier du classement */
  if (one && one.name === 'sales' && one.args.by === 'item' && /^(?:best|worst|margin|low_margin|quantity)$/.test(one.args.order || '')) { const x = (one.r.facts && one.r.facts.rows || [])[0]; if (x && x.name) return { item: x.name }; }
  if (one && one.name === 'customers' && one.focus === 'largest_debt') {
    const [a, b] = one.r.card?.rows || [];
    if (a && (!b || a.owes > b.owes)) return { who: a.name, as: 'client', debt: true };
  }
  const who = shownBy(parts[parts.length - 1]); if (who) return who;
  const p = parts[parts.length - 1], f = p && p.name === 'item' && p.r && p.r.facts; if (!f || !(f.price > 0)) return null;
  const to = f.advice ? f.advice.price_idea : f.what_if ? f.what_if.rounded : null; return to > 0 ? { price: f.price, to } : { price: f.price };
}
export async function answer(U, look) {
  const lang = U.lang, /** @type {any} */ out = { lang, parts: [], text: '', reply: U.reply || null, memory: null };
  if (U.reply) out.text = talk(U.reply, lang);
  if (U.calls.length) {
    /* « la part des desserts » : le même moment, tout compris, pour dire combien ça pèse. */
    const shares = U.calls.map((c, i) => c.name === 'sales' && (U.focuses ? U.focuses[i] : i === 0 && U.calls.length === 1 ? U.focus : null) === 'share' && !c.args.by && Object.keys(c.args).some((x) => !/^(?:period|days|compare)$/.test(x))), all = U.calls.filter((_, i) => shares[i]).map((c) => ({ name: 'sales', args: Object.fromEntries(['period', 'days'].filter((x) => c.args[x] != null).map((x) => [x, c.args[x]])) })), R = await look(all.length ? [...U.calls, ...all] : U.calls, lang);
    const weighs = (i) => (shares[i] ? shareWords(R[i], R[U.calls.length + shares.slice(0, i).filter(Boolean).length], lang) : ''), part = U.calls.length === 1 && shares[0];
    U.calls.forEach((c, i) => { const focus = U.focuses ? U.focuses[i] : U.calls.length === 1 || i === 0 ? U.focus : null, r0 = R[i] || { ask: 'failed' }, r = r0.cards && r0.cards[focus] ? { ...r0, card: r0.cards[focus] } : r0; out.parts.push({ name: c.name, args: c.args, r, focus, text: [U.calls.length > 1 ? weighs(i) : '', compose(c.name, r, lang, focus, (U.abouts ? U.abouts[i] : U.about) ?? U.amount)].filter(Boolean).join(' ') }); });
    /* « ventes et remboursements » : mêmes chiffres, deux réponses.
     * « les sacs et les emballages » : la même case, le même chiffre ; il ne se dit et ne se montre qu'une fois. */
    if (out.parts.length > 1) { const seen = new Set(); out.parts = out.parts.filter((/** @type {any} */ p) => { const f = p.r && p.r.facts, id = p.name + (p.name === 'sales' && p.args.by !== 'method' ? p.focus || '' : '') + JSON.stringify(f ? { ...f, asked: 0, for: f.box || f.for } : p.text); if (seen.has(id)) return false; seen.add(id); return true; }); }
    const said = out.parts.map((/** @type {any} */ p) => p.text).filter(Boolean); out.text = [out.text, U.duel ? duelWords(U.duel, out.parts, lang) : (part ? weighs(0) : gapWords(out.parts, lang) || sumWords(out.parts, lang)), ...said].filter(Boolean).join('\n\n');
    out.memory = { calls: out.parts.map((/** @type {any} */ p) => ({ name: p.name, args: p.args })), focus: U.focus || null, about: U.about ?? null, lang, held: heldFrom(out.parts) };
  }
  return out;
}
/* Ce que les règles ont compris à moitié : cherché d'avance, le modèle répond du premier coup. Rien quand la question demande de réfléchir : une mauvaise piste coûte plus qu'un tour. */
export const hint = (U) => (!U.deep && !U.reply && !U.compose && U.conf >= 0.55 && (U.calls || []).length && !U.calls.some((c) => c.name === 'how_to' || c.name === 'shop_info') ? { calls: U.calls.map((c) => ({ name: c.name, args: c.args })) } : null);
export async function think(text, { W, prev = null, screen = 'fr', look }) {
  const U = understand(text, W, prev, { screen }); if (!U.sure) return { ...U, unsure: true };
  return { ...(await answer(U, look)), sure: true, conf: U.conf };
}
