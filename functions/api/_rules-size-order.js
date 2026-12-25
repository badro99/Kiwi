/* L'ordre où l'on lit des tailles : taille unique, XS, S, M, 3XL ; puis les nombres (37 avant 37,5 avant 38,
   6 mois avant 2 ans) ; puis le reste, dans l'ordre où il a été créé. Une taille ajoutée après coup se range à sa
   place partout : fenêtre des tailles, étiquettes, fiche de vente, page du client (25 déc. 2026). */
export function sizeRank(size) {
  const s = String(size).trim().toUpperCase();
  if (s === 'TU') return 0;
  const letter = /^(?:(\d)X|(X*))([SL])\b|^M\b/.exec(s);
  if (letter) {
    const x = letter[1] ? Number(letter[1]) : (letter[2] || '').length;
    return letter[3] === 'S' ? 10 - x : letter[3] === 'L' ? 12 + x : 11;
  }
  const number = /^\d+(?:[.,]\d+)?/.exec(s);
  return number ? 100 + Number(number[0].replace(',', '.')) * (/ANS?\b|YEARS?\b/.test(s) ? 12 : 1) : 1e6;
}
export function sortSizes(list) {
  return list.slice().sort((a, b) => sizeRank(a) - sizeRank(b)
    || (sizeRank(a) < 1e6 ? String(a).localeCompare(String(b), 'fr', { numeric: true }) : 0));
}
