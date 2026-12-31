/* Kiwi AI · qui doit de l'argent au commerce : le carnet de crédit, les tickets à solder et les factures émises.
 *
 * Une facture et un carnet ne parlent jamais de la même vente : leurs restes dus s'ajoutent. Mais un nom
 * ne suffit pas à dire que c'est la même personne : deux « Mohamed Alami » gardent chacun leur dette, sinon
 * l'un recevrait le rappel de l'autre. On ne réunit que sur une preuve : la fiche du client, l'ICE, ou le
 * même nom avec le même numéro. */
import { fold } from './match.mjs';

const first = (d) => (d.pieces || []).map((p) => p.day).filter(Boolean).sort()[0], digits = (v) => String(v || '').replace(/\D/g, '').slice(-9), full = (v) => (digits(v).length === 9 ? digits(v) : '');
const same = (a, b) => (!!b.clientId && (a.clientId === b.clientId || (a.source === 'client' && String(a.key) === b.clientId))) || (!!b.ice && a.ice === b.ice) || (!!full(b.phone) && full(a.phone) === full(b.phone) && fold(a.name) === fold(b.name));
export function owing(L) {
  const due = L.filter((d) => d.owedCents > 0), out = due.filter((d) => d.source !== 'invoice').map((d) => ({ ...d }));
  for (const d of due.filter((x) => x.source === 'invoice')) {
    const x = out.find((y) => same(y, d)); if (!x) { out.push({ ...d }); continue; }
    /* les factures viennent dans l'ordre des dates : le nom de la dernière est le bon */ if (x.source === 'invoice') x.name = d.name || x.name;
    x.owedCents += d.owedCents; x.pieces = [...(x.pieces || []), ...d.pieces]; x.phone = x.phone || d.phone; x.clientId = x.clientId || d.clientId; x.ice = x.ice || d.ice;
  }
  return out.map((d) => ({ ...d, since: first(d) })).sort((a, b) => b.owedCents - a.owedCents);
}
