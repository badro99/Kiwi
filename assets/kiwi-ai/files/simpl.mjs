/* Kiwi AI · le relevé des déductions au format que SIMPL-TVA importe (échange de fichiers, un ZIP d'un seul XML).
 * L'ordre des balises compte. Écrit d'après des descriptions publiques du cahier des charges, jamais essayé sur le
 * vrai portail : l'écran le dit. Le portail en fait un brouillon, le patron le relit et le valide. Kiwi n'a pas
 * l'identifiant fiscal des fournisseurs : la balise reste vide, l'ICE est là. */
import { zip } from './zip.mjs';
const X = (s) => String(s == null ? '' : s).replace(/[\u0000-\u001f\ufffe\uffff]/g, ' ').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'), n2 = (v) => Number(v).toFixed(2), tag = (k, v) => `<${k}>${v}</${k}>`;
export function simplXml(d) {
  const row = (r) => tag('rd', tag('ord', r.ord) + tag('num', X(r.num)) + tag('des', X(r.des)) + tag('mht', n2(r.ht)) + tag('tva', n2(r.vat)) + tag('ttc', n2(r.ttc)) + tag('refF', tag('if', '') + tag('nom', X(r.name)) + tag('ice', X(r.ice))) + tag('tx', n2(r.rate)) + tag('prorata', '100.00') + tag('mp', tag('id', r.mode)) + tag('dpai', r.paid) + tag('dfac', r.date));
  return '\ufeff' + tag('DeclarationReleveDeduction', tag('identifiantFiscal', X(d.if)) + tag('annee', d.year) + tag('periode', d.period) + tag('regime', d.regime) + tag('releveDeductions', d.rows.map(row).join('')));
}
export const simplZip = (d) => zip([{ name: 'DeclarationReleveDeduction.xml', data: simplXml(d) }]);
