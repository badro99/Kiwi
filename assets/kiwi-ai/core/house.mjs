/* Kiwi AI · est-ce la même maison ? Un fournisseur lu sur une photo, tapé à la main ou dit à voix haute, face aux noms que la
 * boutique connaît. Une seule règle pour tout le monde : se tromper de maison, c'est solder le compte d'un autre. */
import { fold, same } from './match.mjs';
import { ARABIC } from './read/norm.mjs';

const FORM = new Set('sarl sarlau s.a.r.l sa sas snc au gie ste societe ets etablissement etablissements entreprise maroc morocco de du des d l la le les al el et and the a chez mon ma mes'.split(' '));
const TRADE = new Set('boucherie boulangerie patisserie epicerie supermarche supermarket hypermarche marche grossiste station pharmacie quincaillerie droguerie restaurant cafe distribution distributions boissons electricite eau regie transport transports service services commerce trading import export magasin librairie papeterie imprimerie fournisseur مخبزة جزارة بقالة سوق محطة صيدلية'.split(' '));
const words = (n) => fold(n).split(/[^\p{L}\d.]+/u).filter((w) => w && !FORM.has(w));

/* Sur un papier, au mot près : « SAHEL BOISSONS SARL » et « Sahel ». Un mot de métier seul ne suffit pas : « Boucherie » n'est pas
 * forcément « Boucherie Najib », et deux « Al Baraka » ne sont pas la même maison. */
export function sameName(a, b) { const A = words(a), B = words(b); if (!A.length || !B.length) return false; const [s, l] = A.length <= B.length ? [A, new Set(B)] : [B, new Set(A)]; return s.every((w) => l.has(w)) && (s.some((w) => !TRADE.has(w)) || s.length === l.size); }

/* Tapé ou dicté : à une lettre près, ou le début du mot. Mais chaque mot donné doit se retrouver sur la fiche : « Atlas Froid » n'est
 * pas « Froid Service Maroc ». Rend toutes les maisons possibles : à celui qui demande de choisir, jamais de deviner. */
function off(a, b) { if (Math.abs(a.length - b.length) > 1) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++; const s = a.slice(i), t = b.slice(i); return s.slice(1) === t.slice(1) || s.slice(1) === t || s === t.slice(1) || (s[0] === t[1] && s[1] === t[0] && s.slice(2) === t.slice(2)); }
const near = (a, b) => a === b || (Math.min(a.length, b.length) > 3 && (b.startsWith(a) || a.startsWith(b) || off(a, b))) || (ARABIC.test(a) !== ARABIC.test(b) && same(a, b));
export function houses(said, names) {
  const q = words(said), all = [...new Set(names.filter(Boolean))], ex = all.filter((n) => fold(n) === fold(said)); if (ex.length) return ex.slice(0, 1); if (!q.length) return [];
  const W = all.map((n) => ({ n, w: words(n) })).filter((x) => x.w.length), full = W.filter((x) => x.w.length === q.length && q.every((a) => x.w.some((b) => near(a, b)))); if (full.length) return full.map((x) => x.n);
  return W.filter((x) => q.every((a) => x.w.some((b) => near(a, b))) || (x.w.some((b) => !TRADE.has(b)) && x.w.every((b) => q.some((a) => near(a, b))))).map((x) => x.n);
}
