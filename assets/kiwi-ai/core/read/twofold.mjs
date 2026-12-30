/* Kiwi AI · deux choses nommées, une seule cherchée : on ne répond pas pour la moitié.
 *
 *   « best salesperson on the malika and the safran only »      deux articles
 *   « شكون أحسن ف روبات ولا عبايات »                              deux rayons
 *   « Karim Lahlou » → « et Karim Bennani » → « qui a le plus de points ? »      deux clients
 *
 * lone(c, r, prev) dit ce qui manque, ou null. */
import { findName } from './names.mjs';
import { norm } from './norm.mjs';

const BETWEEN = / (?:et|and|w|ou|or|wla|ola|versus|vs|contre|against|ولا|او|و) | و(?=\S{3})/, WHOMORE = / (?:who|qui|chkoun|chkon|شكون|من منهما|which one|lequel|laquelle) (?:\S+ ){0,4}(?:plus|more|most|best|better|kter|ktar|اكثر|كتر|احسن)(?= )/;
const KINDS = [['items', 'item'], ['cats', 'category'], ['team', 'seller'], ['clients', 'name']];
export function lone(c, r, prev) {
  const k = r.calls[0], a = k.args || {}, s = ` ${c.s0} `; if (r.calls.length !== 1 || k.name === 'message' || k.name === 'change' || k.name === 'file') return null;
  if (prev && k.name === 'customers' && a.name && WHOMORE.test(s)) return 'whomore';
  if (a.except || a.against || a.items || !BETWEEN.test(s)) return null;
  for (const [list, arg] of KINDS) {
    const names = (c.W[list] || []).map((x) => (typeof x === 'string' ? x : x.name)).filter(Boolean), one = a[arg]; if (!one || one === 'all' || !names.length) continue;
    const human = list === 'team' || list === 'clients', opt = human ? { person: true, human: true } : {}, taken = names.includes(one) ? one : (findName(` ${one} `, names, norm, opt) || { names: [] }).names[0], first = taken && findName(s, [taken], norm, opt); if (!first || !first.said.length) continue;
    let rest = s; for (const w of first.said) rest = rest.replace(` ${w} `, ' • '); if (rest === s || !BETWEEN.test(rest)) continue;
    const m = /•(?: \S+)? (?:et|and|w|ou|or|wla|ola|versus|vs|contre|against|ولا|او|و) (.+)$|•(?: \S+)? و(\S{3}.*)$/.exec(rest), n = m ? null : /^(.+?) (?:et|and|w|ou|or|wla|ola|versus|vs|contre|against|ولا|او|و) (?:\S+ )?•/.exec(rest), side = m ? (m[1] || m[2]).split(' ').slice(0, 4).join(' ') : n ? n[1].split(' ').slice(-3).join(' ') : '';
    const second = side && findName(` ${side} `, names.filter((x) => x !== taken), norm, { ...opt, loose: false }); if (second && second.said.length && second.said.some((w) => w.length > 3)) return 'two';
  }
  return null;
}
