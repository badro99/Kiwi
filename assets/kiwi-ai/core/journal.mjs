/* Kiwi AI · le journal des ventes : chaque journée, ce qui est entré, par taux de TVA et par moyen de paiement.
 * La déclaration de TVA et le dossier du comptable lisent les mêmes lignes : leurs totaux tombent pareil, au centime. */
import { vatOf, roll } from './sales.mjs';

/* Partager une somme selon des poids sans perdre un centime : le dernier prend l'arrondi. */
export function share(total, parts) {
  const sum = parts.reduce((t, [, w]) => t + w, 0); let left = total;
  return parts.map(([k, w], i) => { const c = i === parts.length - 1 ? left : Math.round(total * w / sum); left -= c; return [k, c]; });
}
/* Une journée vaut ses tickets moins ses remboursements ; ce total se partage entre les taux de ses rayons.
 * Un jour sans détail prend le taux du ticket. `rates` : [[centièmes de pour cent, centimes TTC]…], 0 = sans TVA. */
export async function byRate(shop, from, to) {
  const V = await vatOf(shop), days = roll(await shop.tickets({ from, to }), (r) => r.day), L = await shop.lines({ from, to, by: 'cat', time: true }), at = new Map();
  for (const l of L) { const rate = Math.round(V.at(l.k, l.day) * 100), d = at.get(l.day) || new Map(); d.set(rate, (d.get(rate) || 0) + l.net); at.set(l.day, d); }
  const plain = V.rate != null ? Math.round(V.rate * 100) : L.length ? 0 : 2000;
  return [...days].sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, t]) => {
    const total = t.pos - t.neg, sign = total < 0 ? -1 : 1, parts = [...(at.get(day) || [])].filter(([, w]) => w * sign > 0).sort(([a], [b]) => a - b);
    return { day, n: t.n, pos: t.pos, neg: t.neg, nref: t.nref, disc: t.disc, net: total, rates: parts.length ? share(total, parts) : [[plain, total]] };
  });
}
/* Le même journal, avec les moyens de paiement du jour en centimes. `paid` : encaissé moins rendu, dont la somme est
 * le net du jour ; `given` : ce qui a été rendu. */
export async function journal(shop, from, to) {
  const D = await byRate(shop, from, to), by = new Map();
  for (const m of await shop.methods({ from, to, time: true })) { const d = by.get(m.day) || { paid: {}, given: {} }, k = m.k || '?'; d.paid[k] = (d.paid[k] || 0) + m.cents - (m.back || 0); if (m.back) d.given[k] = (d.given[k] || 0) + m.back; by.set(m.day, d); }
  return D.map((d) => ({ ...d, paid: {}, given: {}, ...by.get(d.day) }));
}
