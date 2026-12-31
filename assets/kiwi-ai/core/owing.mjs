/* Kiwi AI · qui doit de l'argent au commerce : le carnet de crédit, les tickets à solder et les factures émises.
 *
 * Une facture et un carnet ne parlent jamais de la même vente : leurs restes dus s'ajoutent. Un client
 * qui est dans les deux ne se lit qu'une fois, avec tout ce qu'il doit. */
import { fold } from './match.mjs';

const first = (d) => (d.pieces || []).map((p) => p.day).filter(Boolean).sort()[0];
export function owing(L) {
  const due = L.filter((d) => d.owedCents > 0), out = due.filter((d) => d.source !== 'invoice').map((d) => ({ ...d, since: first(d) }));
  for (const d of due.filter((x) => x.source === 'invoice')) {
    const k = fold(d.name), same = k ? out.filter((x) => fold(x.name) === k) : [], since = first(d);
    if (same.length !== 1) { out.push({ ...d, since }); continue; }
    const x = same[0]; x.owedCents += d.owedCents; x.pieces = [...(x.pieces || []), ...d.pieces]; x.phone = x.phone || d.phone; x.since = [x.since, since].filter(Boolean).sort()[0];
  }
  return out.sort((a, b) => b.owedCents - a.owedCents);
}
