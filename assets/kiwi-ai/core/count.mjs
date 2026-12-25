/* Kiwi AI · compter ce qui s'est vendu.
 *
 * « 43,9 œufs vendus » : un remboursement d'une partie du ticket retire une fraction de plat. Ce qui se vend à la pièce se
 * compte en pièces ; ce qui se vend au poids (`loose` : une quantité à virgule sur un ticket) garde sa décimale. */
export const pcs = (x) => (x.loose ? Math.round(x.q * 10) / 10 : Math.round(x.q));
