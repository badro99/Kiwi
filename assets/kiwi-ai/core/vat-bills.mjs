/* Kiwi AI · dans quelle déclaration de TVA va chaque facture.
 *
 * Le droit à déduire naît le mois où la facture est payée et s'exerce pendant un an (CGI 2026, art. 101-3°). Une facture
 * retrouvée après le dépôt se déduit donc dans la première déclaration encore ouverte, une seule fois, et ce qui est
 * déposé ne bouge plus. « C'est déposé » garde la marque des factures comptées ; une vieille marque sans cette liste
 * tient les factures qui étaient déjà dans Kiwi ce jour-là. Tant que rien n'est marqué, chaque facture reste dans son mois. */
import { addMonth } from './period.mjs';
import { done } from './tax-who.mjs';
import { checkBill } from './tax-ma.mjs';

/* Quatre lettres tirées de l'identifiant : de quoi reconnaître une facture sans garder toute la liste. Une facture entrée après le
 * dépôt n'est jamais dans la liste, même si le hasard lui donne les mêmes lettres ; deux jours pour les appareils mal à l'heure. */
export const tag = (id) => { let n = 2166136261; for (const c of String(id)) n = Math.imul(n ^ c.charCodeAt(0), 16777619); return ((n >>> 0) % 1679616).toString(36).padStart(4, '0'); };
export const tagsOf = (bills) => [...new Set(bills.map((b) => tag(b.id)))].join('');
const cut = (list) => (typeof list === 'string' && /^(?:[0-9a-z]{4})*$/.test(list) ? list.match(/.{4}/g) || [] : null), SLACK = 2 * 864e5;

/* Les déclarations de TVA marquées déposées, de la plus ancienne à la plus récente. Au mois ou au trimestre : la boutique a pu changer. */
function marks(P, at) {
  const L = []; for (const k of Object.keys(P.filed)) { const /** @type {any} */ m = /^tva:(\d{4})-(?:(\d{2})|T([1-4]))$/.exec(k), f = m && done(P, k); if (f) L.push({ ...at(m[2] ? `${m[1]}-${m[2]}` : `${m[1]}-${String(m[3] * 3).padStart(2, '0')}`, !m[2]), at: f.at, tags: cut(P.filed[k].bills) }); }
  return L.sort((a, b) => (a.to < b.to ? -1 : 1));
}
/* Les périodes où une facture d'il y a un an peut encore aller, jusqu'à `per`. Une période est fermée quand elle est marquée, ou qu'une suivante l'est. */
function windowOf(per, P, at) {
  const quarter = P.vat === 'quarter', F = marks(P, at), end = F[F.length - 1], W = [];
  for (let n = quarter ? 4 : 12; n >= 0; n--) { const p = at(addMonth(per.to.slice(0, 7), quarter ? -3 * n : -n), quarter), own = F.filter((f) => (f.from >= p.from && f.to <= p.to) || (f.from <= p.from && f.to >= p.to)); W.push({ ...p, own, shut: own.length > 0 || (!!end && p.to < end.from) }); }
  return { W, F, end };
}
/* Un mois déjà déposé → la période où sa facture se déduira. Pour le dire au moment où on la note. */
export function movesTo(per, P, at) { const { W } = windowOf(per, P, at), out = {}; W.forEach((p, i) => { if (!p.shut) return; const to = W.slice(i).find((q) => !q.shut); if (to) for (let m = p.from.slice(0, 7); m <= p.to.slice(0, 7); m = addMonth(m, 1)) out[m] = to; }); return out; }

/* per : la période calculée ; all : toutes les factures, avec leur date et l'heure où elles sont entrées ; at(mois, trimestre) → une période.
 * Rend `bills` (celles de cette déclaration, `late` quand elles viennent d'avant), `others` (celles d'une déclaration d'avant : elles comptent
 * pour les doublons et pour la limite des espèces, jamais deux fois) et `seen` (l'heure du dernier dépôt). */
export function share(per, all, P, at) {
  const { W, F, end } = windowOf(per, P, at), last = W.length - 1, here = W[last], named = new Map(), bills = [], others = []; for (const f of F) for (const t of f.tags || []) if (!named.has(t)) named.set(t, f);
  /* La période tient-elle cette facture ? Ouverte : oui. Fermée sans liste : si la facture était déjà là. */
  const keeps = (p, b) => !p.shut || (p.own.length ? p.own.some((f) => !f.tags && b.at <= f.at) : b.at <= end.at);
  /* −1 : dans une déclaration d'avant ; 0 : dans celle-ci ; 1 : dans une suivante. */
  const where = (b, i) => { const f = named.get(tag(b.id)); if (f && b.at <= f.at + SLACK) return here.own.includes(f) ? 0 : f.to < per.from ? -1 : 1; const k = W.findIndex((p, j) => j >= i && keeps(p, b)); return k < 0 ? 1 : k === last ? 0 : -1; };
  for (const b of all) {
    const i = W.findIndex((p) => b.date >= p.from && b.date <= p.to); if (i < 0) continue; const w = where(b, i); if (w > 0) continue; if (w < 0) { others.push(b); continue; }
    if (b.date >= per.from) bills.push(b); else { const c = checkBill(b, per); if (c.ok || c.fix) bills.push({ ...b, late: true }); }
  }
  const order = (a, b) => (a.date === b.date ? a.at - b.at : a.date < b.date ? -1 : 1); return { bills: bills.sort(order), others, seen: F.reduce((t, f) => Math.max(t, f.at), 0) };
}
