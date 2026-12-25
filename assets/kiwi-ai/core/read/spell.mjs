/* Kiwi AI · la darija en lettres latines n'a pas d'orthographe : « bqa », « b9a » ; « 5obz », « khobz » ; « shno », « chno ».
 *
 * Un mot que Kiwi ne connaît pas essaie les autres écritures du même son ; la première qu'il connaît l'emporte, sinon le
 * mot reste comme il est. Un mot connu ne change jamais : « cinq », « cash », « shop » sont à leur place. */
const SAME = [[/q(?!u)/g, '9'], [/sh/g, 'ch'], [/x(?!$)/g, 'ch'], [/5/g, 'kh'], [/4/g, 'gh'], [/8/g, 'h'], [/6/g, 't'], [/ou/g, 'o'], [/w(?=[^aeiouy]|$)/g, 'ou']];
/* « nkhalles », « nkhlles », « nkhellas » : le même verbe, payer, écrit d'une seule façon. « khlass », le paiement, reste. */
const PAYS = /(?<![a-z0-9])((?:(?:ghadi |ma ?)?(?:ka|ta|gha)?[nty]?)?)kh(?:[ae]ll?[ae]s+|ll[ae]?s+|les+)(?=[a-z]*(?![a-z0-9]))/g;
export function respell(s0, known) {
  if (!/[a-z]/.test(s0)) return s0; const s = s0.replace(PAYS, (_, a) => `${a}khelles`);
  return s.replace(/(?<![a-z0-9\u0621-\u064a])(?=[a-z0-9]*[a-z][a-z0-9]*)[a-z0-9]{3,}(?![a-z0-9\u0621-\u064a])/g, (w) => {
    if (/^\d+[a-z]{1,2}$/.test(w) || known(w)) return w; const can = SAME.filter((/** @type {any} */ [r]) => { r.lastIndex = 0; return r.test(w); }); let all = w;
    for (const [r, to] of can) { const one = w.replace(r, to); if (known(one)) return one; all = all.replace(r, to); }
    return can.length > 1 && known(all) ? all : w;
  });
}
