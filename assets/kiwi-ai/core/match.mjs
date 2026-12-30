/* Kiwi AI · retrouver ce qu'on a nommé : un article, un rayon, quelqu'un.
 *
 * Une seule règle : un mot dit que la fiche n'a pas, c'est une autre fiche. « Karim Alaoui » n'est pas « Karim Lahlou »,
 * « pizza Atlas » n'est pas « Burger Atlas ». Répondre à côté avec assurance est la pire réponse : mieux vaut dire qu'on ne
 * trouve pas, et proposer les noms proches. Les fournisseurs ont la même règle, avec les mots de métier (house.mjs). */
import { bones, loud, other, sense as senseOf, sounds, strip, tokens } from './read/names.mjs';
import { ARABIC, letters, lev, norm } from './read/norm.mjs';

export const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[’'`]/g, ' ').replace(/\s+/g, ' ').trim();
const sense = (w) => senseOf(letters(w)), uniq = (l) => [...new Set(l.filter(Boolean))];

/* ── la marchandise ── Chaque mot dit se retrouve sur la fiche, dans sa langue ou une autre, à une faute près. Un mot de trop qui
 * nomme autre chose (« kefta » pour un tajine au poulet, « Royal » pour un burger Atlas) écarte la fiche ; « maison » non. */
const LITTLE = new Set('de du des la le les au aux et en un une the of and with sur avec sans mon ma mes nos vos'.split(' ')), TINT = new Set(['noir', 'blanc', 'rouge', 'vert']), SIZE = new Set(['gros', 'petit']), LOOSE = new Set(['cafe', 'plat', 'soiree']);
/* Ce qui s'ajoute à un plat sans en faire un autre : « tajine maison », « grand café ». Tout autre mot inconnu en fait un autre : « burger Royal » n'est pas « Burger Atlas ». */
const SOFT = new Set('maison special speciale speciaux normal normale simple classique nature traditionnel traditionnelle marocain marocaine beldi beldia romi chaud chaude froid froide frais fraiche petit petite moyen moyenne grand grande gros grosse xl xxl menu plat plats formule assiette portion verre tasse bouteille part demi double cooking cuisine'.split(' '));
/* « dresses » sans son s n'est plus un mot : le sens se lit sur le mot entier, la fiche se cherche avec ou sans s. */
const cut = (w) => w.replace(/s$/, ''), bare = (w) => (sense(cut(w)) || !sense(w) ? cut(w) : w), has = (f, w) => f.includes(w) || f.includes(cut(w));
const clash = (w, ids) => { const k = sense(w); if (!k) return !SOFT.has(w); if (LOOSE.has(k)) return false; for (const F of [TINT, SIZE]) if (F.has(k)) return ids.some((x) => F.has(x)); return true; };
/* « العباية نور » : le nom d'un modèle n'a pas de sens, seulement un son. */
const heard = (w, own) => w.length > 2 && !sense(w) && own.some((o) => o.length > 2 && ARABIC.test(o) !== ARABIC.test(w) && !sense(o) && same(w, o));
export function match(name, names, { strict = false } = {}) {
  const q = fold(name); if (!q) return []; const all = uniq(names).map((n) => ({ n, f: fold(n) })), ex = all.filter((x) => x.f === q); if (ex.length) return ex.map((x) => x.n);
  const inc = all.filter((x) => x.f.includes(q)); if (inc.length) return inc.map((x) => x.n);
  const words = uniq(q.split(' ').filter((w) => w.length > 2 && !LITTLE.has(w)).map(bare)); if (!words.length) return []; const seen = new Set(words.filter((w) => all.some((x) => has(x.f, w))));
  const typo = (w, own) => w.length > 3 && !seen.has(w) && !sense(w) && own.some((o) => o[0] === w[0] && lev(o, w) <= (w.length > 7 ? 2 : 1));
  const hits = all.map(({ n, f }) => {
    const own = f.split(' '), ids = own.map(sense), got = words.filter((w) => has(f, w) || (sense(w) && ids.includes(sense(w))) || typo(w, own) || heard(w, own)); if (!got.length) return null; const miss = words.filter((w) => !got.includes(w)), whole = own.filter((o) => o.length > 2 && !LITTLE.has(o)).every((o) => got.some((w) => o.includes(w) || w.includes(o.replace(/s$/, '')) || (sense(w) && sense(w) === sense(o))));
    return { n, k: got.length, ok: !miss.length || whole || (!strict && got.some(sense) && !miss.some((w) => clash(w, ids))) };
  }).filter(Boolean), good = hits.filter((/** @type {any} */ x) => x.ok), best = Math.max(0, ...good.map((/** @type {any} */ x) => x.k)); if (hits.length || words.some(sense)) return good.filter((/** @type {any} */ x) => x.k === best).map((/** @type {any} */ x) => x.n);
  /* une ou deux lettres d'écart : « tajin poulé » */
  const key = words.slice().sort((a, b) => b.length - a.length)[0]; if (key.length < 4) return [];
  const near = all.map((x) => ({ n: x.n, d: Math.min(99, ...x.f.split(' ').filter((w) => w.length > 3 && w[0] === key[0]).map((w) => lev(w, key))) })).filter((x) => x.d <= (key.length > 5 ? 2 : 1)).sort((a, b) => a.d - b.d); return near.filter((x) => x.d === (near[0] || {}).d).slice(0, 3).map((x) => x.n);
}

/* « robes » : le nom d'un rayon, tout entier ; « robe Lina » : un article. */
export const isShelf = (said, cat) => { const q = fold(said).split(' ').filter((w) => w.length > 1 && !LITTLE.has(w)), own = fold(cat).split(' '); return q.length > 0 && q.every((w) => own.some((o) => cut(o) === cut(w) || (!!sense(w) && sense(w) === sense(o)))); };

/* Rien de ce nom : ce qui s'en approche, un mot en commun ou le même genre de plat. */
export function alike(name, names, n = 4) {
  const w = uniq(fold(name).split(' ').filter((x) => x.length > 2 && !LITTLE.has(x)).map(bare)); if (!w.length) return [];
  return uniq(names).map((x) => { const own = fold(x).split(' '); return { x, k: w.reduce((t, a) => t + (own.some((o) => cut(o) === cut(a)) ? 1 : sense(a) && !LOOSE.has(sense(a)) && !TINT.has(sense(a)) && !SIZE.has(sense(a)) && own.some((o) => sense(o) === sense(a)) ? 1 : own.some((o) => o.length > 3 && a.length > 3 && o[0] === a[0] && lev(o, a) <= (a.length > 6 ? 2 : 1)) ? 0.8 : 0), 0) }; }).filter((z) => z.k).sort((p, q) => q.k - p.k).slice(0, n).map((z) => z.x);
}

/* ── les gens ── Le même prénom, écrit autrement : « Yousef » et « Youssef », « Fatma » et « Fatima », « سلمى » et « Salma ».
 * Mais « Karima » n'est pas « Karim », ni « Jamil » « Jamal » : une lettre, et c'est quelqu'un d'autre. */
const vowels = (s) => s.replace(/[^aoi]/g, ''), inside = (x, y) => { let i = 0; for (const c of y) if (c === x[i]) i++; return i >= x.length; }, mute = (w) => w.replace(/(?<=[^aeiouy]{1})e$/, '');
export function same(a, b) {
  if (a === b) return true; const A = ARABIC.test(a);
  if (A !== ARABIC.test(b)) { const [ar, la] = A ? [a, b] : [b, a]; return (sounds(ar, la) > 0 || sounds(strip(ar), la) > 0) && !other(a, b); }
  const x = loud(A ? strip(a) : mute(a)), y = loud(A ? strip(b) : mute(b)); if (!x || !y) return false; if (x === y) return true; if (/a$/.test(x) !== /a$/.test(y)) return false;
  const [s, l] = x.length < y.length ? [x, y] : [y, x]; return s.length > 3 && l.length - s.length === 1 && bones(s) === bones(l) && inside(vowels(s), vowels(l));
}
const TITLE = new Set('m mr mrs ms mme mlle mle monsieur madame mademoiselle miss mister si sidi lalla moulay haj hajj hajja lhaj lhajj el al ben bent bin hadj dr docteur doctor maitre me le la l de client cliente serveur serveuse السيد السيده سيدي للا لالا مولاي الحاج الحاجه الدكتور الدكتوره الاستاذ الاستاذه'.split(' '));
export const nameBits = (n) => { const t = tokens(norm(n)), k = t.filter((w) => w.length > 1 && !TITLE.has(w)); return k.length ? k : t; };
export function folk(said, names) {
  const all = uniq(names), f = fold(said), ex = all.filter((n) => fold(n) === f); if (ex.length) return ex; const q = nameBits(said); if (!q.length) return [];
  const memo = new Map(), eq = (a, b) => { const k = a + '|' + b; if (!memo.has(k)) memo.set(k, same(a, b)); return memo.get(k); }, P = all.map((n) => ({ n, w: nameBits(n) })).filter((x) => x.w.length), on = (a, w) => w.some((b) => eq(a, b));
  const full = P.filter((x) => x.w.length === q.length && q.every((a) => on(a, x.w))); if (full.length) return full.map((x) => x.n);
  return P.filter((x) => q.every((a) => on(a, x.w)) || x.w.every((b) => q.some((a) => eq(a, b)))).map((x) => x.n);
}
/* Personne de ce nom : ceux qui s'en approchent, pour un bouton. Un mot en commun d'abord, une faute de frappe ensuite. */
export function kin(said, names, n = 4) {
  const q = nameBits(said).filter((w) => w.length > 2), close = (a, b) => (same(a, b) ? 2 : Math.min(a.length, b.length) > 3 && (a.startsWith(b) || b.startsWith(a) || lev(a, b) <= (Math.min(a.length, b.length) > 5 ? 2 : 1)) ? 1 : 0); if (!q.length) return [];
  return uniq(names).map((x) => ({ x, k: nameBits(x).reduce((t, b) => t + Math.max(0, ...q.map((a) => close(a, b))), 0) })).filter((z) => z.k).sort((a, b) => b.k - a.k).slice(0, n).map((z) => z.x);
}
