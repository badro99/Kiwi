/* Kiwi AI · le nom en entier, tel qu'il est écrit.
 *
 * « Frigo Express » partage un mot avec « Print Express », « Karim Alaoui » avec « Karim Lahlou », « pizza Atlas » avec « Burger
 * Atlas » : un mot en commun ne suffit pas quand la phrase en dit un deuxième. On relit donc ce qui entoure le mot reconnu. Si c'est
 * un nom plus long que la boutique ne connaît pas, c'est ce nom-là qui part à la recherche, et Kiwi répond qu'il ne le trouve pas.
 *
 * Il faut une preuve que le mot voisin fait partie du nom : une majuscule au milieu de la phrase, un nom de famille connu ici ou qui
 * en a la forme, un mot de marchandise à côté d'un plat, ou un mot inconnu entre « chez » et le nom. Sans preuve, rien ne change :
 * « Salma bosse combien d'heures ? » parle toujours de Salma. */
import { ARABIC, norm } from './norm.mjs';
import { goodsWord, ordinary, sense, skeleton, sounds, tokens } from './names.mjs';

const pieces = (raw) => [...String(raw).matchAll(/[^\s,;:!?().«»"“”/|]+/g)].map((m) => { const el = /^(?:[dlnmtscj]|qu)['’](?=.)/i.exec(m[0]), cut = el ? el[0].length : 0, t = m[0].slice(cut).replace(/['’]s$/, ''); return { t, at: m.index + cut, end: m.index + cut + t.length, el: !!el, ks: tokens(norm(t)) }; });
const LEAD = /^(?:a|au|aux|chez|de|du|des|d|pour|avec|vers|from|at|to|for|with|of|l|li|lil|dyal|dial|mn|men|m3a|3nd|3end|3la|عند|من|ديال|مع|الي|ل|لدي)$/;
/* Alaoui, Bennani, El Idrissi, Benjelloun, « العلوي », « بنجلون ». */
const FAMILY = /^(?:ben|bel|ait|bou)[a-z]{4,}$|^[a-z]{2,}(?:aoui|ani|ouni|issi|assi|azi|ouri|iri|oui)$|^(?:ال)[\u0621-\u064a]{2,}ي$|^بن[\u0621-\u064a]{3,}$/;

const heads = new WeakMap();
const partsOf = (names) => { let x = heads.get(names); if (!x) { x = { first: new Set(), any: new Set() }; for (const n of names) tokens(norm(n)).forEach((w, i) => { x.any.add(w); if (!i) x.first.add(w); }); heads.set(names, x); } return x; };

/* `x` : ce que findName a reconnu. `kind` : item, person ou supplier. `others` : les autres listes où un mot peut être un nom.
 * `exact(phrase)` : la règle stricte, celle des outils. `known(w)` : un mot que Kiwi comprend déjà autrement. */
export function named(x, { raw, rest, kind, names, others = [], known, exact }) {
  if (!x) return x; const R = pieces(raw), left = new Set(tokens(rest)), said = new Set(x.said), on = R.map((p) => p.ks.some((k) => said.has(k))); if (!on.includes(true)) return x;
  const latin = R.filter((p) => /^[A-Za-zÀ-ÿ]{2,}/.test(p.t)), shouty = latin.length > 3 && latin.filter((p) => /^[A-ZÀ-Þ]/.test(p.t)).length / latin.length > 0.6;
  const key = (i) => (R[i].ks.length === 1 ? R[i].ks[0] : ''), next = (i) => i > 0 && !R[i].el && /^[\s-]*$/.test(raw.slice(R[i - 1].end, R[i].at)), odd = (i) => { const k = key(i); return k.length > 1 && !/^\d/.test(k) && left.has(k) && !known(k) && !ordinary(k); };
  const cap = (i) => i > 0 && !shouty && /^[A-ZÀ-Þ][^A-Z]/.test(R[i].t) && !/[.!?:]\s*$/.test(raw.slice(0, R[i].at)) && left.has(key(i)) && !known(key(i)) && !(kind === 'person' && ordinary(key(i)));
  /* « نادية وسلمى » : le « و » collé est un « et », et Salma est quelqu'un d'autre. « وليد » reste وليد. */
  const whole = (k) => [names, ...others].some((l) => [...partsOf(l).any].some((w) => w === k || /^(?:w|ou|v)/.test(w) && skeleton(w) === skeleton(k))), calls = (k) => k.length > 2 && [names, ...others].some((l) => [...partsOf(l).first].some((w) => w === k || w.length > 2 && ARABIC.test(w) !== ARABIC.test(k) && sounds(k, w) > 0)), also = (i) => kind === 'person' && /^و[\u0621-\u064a]{3,}$/.test(key(i)) && !whole(key(i)) && calls(key(i).slice(1)), joined = (i) => next(i) && !also(i);
  const lists = [names, ...others].map(partsOf), theirs = (i) => kind !== 'item' && odd(i) && lists.some((l) => l.any.has(key(i)) || kind === 'person' && ARABIC.test(key(i)) && [...l.any].some((w) => !ARABIC.test(w) && w.length > 2 && sounds(key(i), w) > 0)), goods = (i) => kind === 'item' && goodsWord(key(i)) && !x.said.some((w) => sense(w) === sense(key(i)));
  const runs = []; for (let i = 0; i < R.length; i++) if (on[i]) { const last = runs[runs.length - 1]; if (last && last[1] === i - 1 && joined(i)) last[1] = i; else runs.push([i, i]); }
  let grown = false; for (const r of runs) {
    while (joined(r[0]) && !on[r[0] - 1] && (cap(r[0] - 1) || theirs(r[0] - 1) || goods(r[0] - 1) || kind !== 'item' && odd(r[0] - 1) && r[0] > 1 && LEAD.test(key(r[0] - 2)))) { r[0]--; grown = true; }
    while (r[1] + 1 < R.length && joined(r[1] + 1) && !on[r[1] + 1] && (cap(r[1] + 1) || theirs(r[1] + 1) || goods(r[1] + 1) || kind === 'person' && odd(r[1] + 1) && FAMILY.test(key(r[1] + 1)))) { r[1]++; grown = true; }
  }
  const text = (r) => raw.slice(R[r[0]].at, R[r[1]].end), long = runs.filter((r) => r[1] > r[0]), all = [...new Set(runs.flatMap((r) => R.slice(r[0], r[1] + 1).flatMap((p) => p.ks)))];
  if (kind === 'supplier' && !grown && !long.length && !exact(text(runs[0])).length) return /^[a-z\d ]+$/.test(x.said.join(' ')) ? null : x;
  if (!long.length) return x;
  /* « Salma Youssef » : deux prénoms de l'équipe, deux personnes. « Salma Tazi » : une seule, que personne ne connaît. */
  if (!grown && (x.names.length < 2 || kind === 'item' || long.every((r) => R.slice(r[0], r[1] + 1).every((p) => partsOf(names).first.has(p.ks[0]))))) return x;
  const out = [], full = []; for (const r of runs) { const hit = exact(text(r)); if (hit.length) { out.push(...hit); full.push(1); } else if (r[1] > r[0]) out.push(clean(text(r), names)); else out.push(...x.names.filter((n) => tokens(norm(n)).some((w) => R[r[0]].ks.includes(w)))); }
  const list = [...new Set(out)]; return { names: list, said: all, score: x.score, full: full.length === runs.length, ...(full.length ? {} : { other: true }) };
}
/* « لكريم العلوي » : le « ل » n'est pas dans le nom. */
export const clean = (s, names = []) => { const t = String(s).trim(); return ARABIC.test(t) && /^[لبو][\u0621-\u064a]{3,}/.test(t) && !names.some((n) => n.startsWith(t[0])) && t.includes(' ') ? t.slice(1) : t; };
