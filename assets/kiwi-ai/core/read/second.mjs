/* Kiwi AI · la seconde lecture.
 *
 * Les règles de intent.mjs lisent une phrase mot à mot et peuvent se tromper avec aplomb : un seul mot de trop les attire sur
 * une autre fiche. Cette seconde lecture ne connaît aucune règle. Elle a vu quelques milliers de questions déjà bien rangées
 * (tools/kiwi-ai/heard.txt) et dit, pour chaque sorte de réponse, à quel point la phrase lui ressemble.
 *
 * Elle ne répond jamais seule. Quand elle trouve la lecture des règles très peu probable, la question part à l'IA au lieu de
 * recevoir une mauvaise réponse ; quand les règles hésitent à cause d'un mot inconnu et qu'elle est du même avis, on répond.
 *
 * Les poids viennent de tools/kiwi-ai/train-second.mjs : on ne les corrige pas à la main. Rien ne sort du téléphone. */
import { WORDS } from './words.mjs';
import { SECOND } from './second-data.mjs';

const FAMS = Object.keys(WORDS);
/* Ce que la phrase contient, en quelques traits : les familles de mots, ce qu'elle nomme, la date dont elle parle, et tout cela deux à deux. */
export function traits(c) {
  const W = c.W, fams = FAMS.filter((w) => c.has(w)), own = [], P = c.P || '', put = (n, v) => { if (v) own.push(n); };
  put('ITEM', c.item()); put('CAT', c.cat()); put('WHO', c.person()); put('SUP', c.supplier()); put('CLI', c.client()); put('ING', c.ingredient());
  put('DH', c.dh.length); put('PC', c.pc.length); put('NUM', c.any.length && !c.dh.length); put('IF', c.iff); put('HRS', c.hours); put('SIZE', c.size);
  if (P) own.push('P:' + (/^(?:tomorrow|next_|rest_|in_)/.test(P) || /^\d{4}/.test(P) && P > W.today.slice(0, P.length) ? 'futur' : /^(?:today|yesterday)$/.test(P) ? 'jour' : 'passe'));
  put('P2', c.periods.length > 1);
  const all = [...fams, ...own], out = new Set(all); out.add('n' + Math.min(fams.length, 4)); if (!P) out.add('P0'); out.add(W.shelves ? 'BOUT' : 'CAFE');
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) out.add(all[i] + '&' + all[j]);
  for (const w of String(c.rest).split(/[^\p{L}\p{N}]+/u)) if (w.length > 2) out.add('w:' + w);
  return [...out];
}

let own = null;
/* Un signe par poids : une ligne par trait, une colonne par sorte de réponse. */
export const load = (D) => ({ kinds: D.kinds, n: D.kinds.length, step: D.step, base: D.base, grid: D.grid, at: new Map(D.seen.split('|').map((f, i) => [f, i])) });
/* second(c) → { of(sorte), best, sure, top } : les sortes sont les noms des recherches, « «hello» » pour une réponse toute faite. */
export function second(c, N = (own ||= load(SECOND))) {
  const z = N.base.slice(); for (const f of traits(c)) { const i = N.at.get(f); if (i != null) for (let k = 0; k < N.n; k++) z[k] += (N.grid.charCodeAt(i * N.n + k) - 80) * N.step; }
  const m = Math.max(...z); let t = 0; for (let k = 0; k < N.n; k++) t += (z[k] = Math.exp(z[k] - m)); const p = z.map((v) => v / t), top = N.kinds.map((k, i) => [k, p[i]]).sort((a, b) => b[1] - a[1]).slice(0, 4);
  return { of: (k) => { const i = N.kinds.indexOf(k); return i < 0 ? null : p[i]; }, best: top[0][0], sure: top[0][1], top };
}
