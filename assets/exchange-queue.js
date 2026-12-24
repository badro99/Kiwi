/* L'échange de plusieurs pièces d'un même ticket, boutique et maison.
 *
 * L'échange prend les pièces une à une, dans l'ordre du ticket, chacune avec
 * son remplacement et son règlement. Le chemin d'une pièce reste celui de la
 * caisse (stock, avoir, encaissement) ; on ne fait que l'enchaîner. Une ligne
 * rendue en 2 exemplaires compte 2. Fonctions pures : la caisse donne les
 * lignes cochées et la quantité choisie pour chacune. */

/* picks : indices de lignes cochés ; qtyOf(i) : pièces rendues sur la ligne i. */
export function exchangeQueue(picks, qtyOf) {
  const q = [];
  Array.from(picks).sort((a, b) => a - b).forEach((i) => {
    const n = qtyOf(i);
    for (let k = 0; k < n; k++) q.push(i);
  });
  return q;
}

/* L'échange en cours, passé à la pièce suivante ; null quand il n'en reste plus. */
export function nextExchange(ex) {
  const rest = (ex && ex.queue) || [];
  return rest.length ? Object.assign({}, ex, { idx: rest[0], queue: rest.slice(1), step: (ex.step || 1) + 1 }) : null;
}

export function exchStartToast(saleId, n) {
  return n > 1
    ? `Échange ${saleId}, ${n} pièces, choisissez le remplacement de la première`
    : `Échange ${saleId}, choisissez l'article de remplacement dans la grille`;
}

/* « Taille » ou « Couleur » : la cliente reprend le même article. Sa fiche s'ouvre toute seule, sur une
 * autre taille (ou une autre couleur) qui est en rayon. Un autre motif, ou rien d'autre en stock : la
 * grille, comme avant (null). `stock(pid, taille, couleur)` : pièces en rayon. */
export function sameArticle(motif, ln, p, stock) {
  const has = (size, color) => stock(p.id, size, color) > 0;
  if (!p || !ln) return null;
  if (motif === 'Taille') { const size = Object.keys(p.sizes || {}).find((x) => x !== ln.size && has(x, ln.color)); return size ? { exchange: true, size, color: ln.color } : null; }
  if (motif === 'Couleur') { const color = (p.colors || []).find((x) => x !== ln.color && has(ln.size, x)); return color ? { exchange: true, size: ln.size, color } : null; }
  return null;
}

/* L'article choisi est celui qu'on rend : il garde le prix payé (`paid(ligne)`, en MAD). null sinon. */
export function keptPrice(ex, sale, pid, paid) {
  if (!ex || !sale) return null;
  const i = (ex.returns ? ex.returns.map((r) => r.idx) : [ex.idx]).find((x) => sale.lines[x] && sale.lines[x].pid === pid);
  return i == null ? null : paid(sale.lines[i]);
}
