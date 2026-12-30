/* Kiwi AI · les tailles : laquelle part, ce qu'il en reste.
 *
 * Une ligne vendue porte la variante du catalogue ; c'est elle qui donne la taille. Une vieille vente dont la variante
 * a disparu garde sa taille au bout de son nom (« Abaya Nour · M »). « TU » n'est pas une taille : c'est l'absence de choix. */
import { fold, match } from './match.mjs';
const ORDER = ['XXXS', 'XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', '2XL', '3XL', '4XL', '5XL'], NONE = /^(?:t\.?u\.?|u|unique|taille unique|one size|os|standard|std|-)?$/i;
export const realSize = (s) => !NONE.test(String(s || '').trim());
const rank = (s) => { const t = String(s).trim().toUpperCase(), i = ORDER.indexOf(t); return i >= 0 ? i : 100 + (parseFloat(t.replace(',', '.')) || 1000); };
export const inOrder = (l) => [...l].sort((a, b) => rank(a) - rank(b) || String(a).localeCompare(String(b)));
/* Les tailles que cette boutique vend, de la plus petite à la plus grande. */
export const sizesOf = (cat) => inOrder(new Set(((cat && cat.variants) || []).filter((v) => v && !v.archived && !v.deleted).map((v) => String(v.size || '').trim()).filter(realSize)));
export const sameSize = (a, b) => fold(a) === fold(b);
/* « Sans couleur », « Standard » : l'article n'a pas de choix de couleur. */
const PLAIN = /^(?:sans couleur|standard|unique|couleur unique|d[ée]faut|default|aucune?|none|-)?$/i;
export const realColor = (s) => !PLAIN.test(String(s || '').trim());
export const colorsOf = (cat) => [...new Set(((cat && cat.variants) || []).filter((v) => v && !v.archived && !v.deleted).map((v) => String(v.colorLabel || '').trim()).filter(realColor))];

/* Les pièces vendues, une ligne par article et par taille : { k: article, size, q, net, cat, day?, hour? }. */
/* `of: 'color'` : la même lecture, par couleur ; là, une vieille vente dont la variante a disparu ne se devine pas. */
export async function soldInSizes(shop, /** @type {any} */ { from, to, time, filter, of }) {
  const cat = await shop.catalog(), color = of === 'color', V = new Map(((cat && cat.variants) || []).map((v) => [String(v.id), String((color ? v.colorLabel : v.size) || '').trim()])); if (color) return (await shop.lines({ from, to, by: 'variant', time, filter })).map((l) => { const [name, id] = l.k.split('\u001f'), c = V.get(id) || ''; return { ...l, k: name, size: realColor(c) ? c : '' }; });
  return (await shop.lines({ from, to, by: 'variant', time, filter })).map((l) => {
    const [name, id, full] = l.k.split('\u001f'), tail = full && full.length > name.length && fold(full).startsWith(fold(name)) ? full.slice(name.length).split(/\s*[·,/|]\s*|\s+-\s+/).map((x) => x.trim()).filter(Boolean).pop() || '' : '';
    return { ...l, k: name, size: V.has(id) ? V.get(id) : tail };
  });
}
/* Le rang des tailles : { size, q, net }, la plus vendue d'abord. */
export function bySize(rows) { const m = new Map(); for (const r of rows) { if (!realSize(r.size)) continue; const k = r.size.toUpperCase(), x = m.get(k) || { k: r.size, q: 0, net: 0 }; x.q += r.q; x.net += r.net; m.set(k, x); } return [...m.values()].filter((x) => x.q > 0).sort((a, b) => b.q - a.q || b.net - a.net); }
/* Ce qu'il reste dans une taille, toutes couleurs réunies ; null : l'article n'existe pas dans cette taille. */
export function leftIn(it, size) { const l = (it.sizes || []).filter((v) => sameSize(v.size, size)); return l.length ? l.reduce((t, v) => t + v.stock, 0) : null; }
export const sizeNames = (it) => inOrder(new Set((it.sizes || []).map((v) => v.size).filter(realSize)));
export const one = (name, all) => match(name, all.map((x) => x.name));

/* « noir », « black », « k7el », « كحلة » : la même couleur, telle que la boutique l'écrit. */
const HUES = ['noir noire noirs noires black blacks k7el k7al ka7la ke7la lk7el k7ela اسود سوداء كحل كحله كحلين', 'blanc blanche blancs blanches white whites byed bida beda bayda ابيض بيضاء', 'rouge rouges red reds 7mer 7amra 7mra احمر حمراء حمر', 'bleu bleue bleus bleues blue zre9 zer9a ازرق زرقاء زرق', 'vert verte verts vertes green اخضر خضراء', 'jaune jaunes yellow sfer safra اصفر صفراء', 'rose roses pink werdi وردي ورديه زهري', 'beige beiges بيج', 'marron marrons brown 9ehwi بني', 'gris grise grises gray grey rmadi رمادي', 'violet violette violets violettes purple mauve بنفسجي موف', 'dore doree dores gold دهبي ذهبي', 'argente argentee argent silver فضي', 'bordeaux burgundy', 'olive olives زيتوني', 'kaki khaki', 'turquoise', 'ecru', 'taupe', 'nude', 'marine navy'].map((l) => l.split(' '));
const plain = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/^ال/, '').trim();
export function sameHue(said, hues) { const w = plain(said), g = HUES.find((l) => l.includes(w)); return (hues || []).find((h) => plain(h) === w) || (hues || []).find((h) => { const x = plain(h).split(/[^\p{L}\d]+/u); return x.includes(w) || !!g && x.some((y) => g.includes(y)); }) || null; }
