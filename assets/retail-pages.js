/* Les longues listes des caisses de commerce, peintes par pages.
 *
 * Une boutique de 3 000 articles peignait 3 000 cartes à la Vente et 3 000
 * lignes à l'Inventaire, puis les gardait : 50 000 éléments que chaque geste
 * faisait relire (recherche, scan, changement d'écran, 20 déc. 2026). On peint
 * les 240 premiers, la suite quand on approche du bas. Sous 240 articles rien
 * ne change. Un écran repeint garde ce qui était déjà descendu : la liste ne
 * remonte pas sous le doigt.
 *
 * Sans IntersectionObserver, tout est peint d'un coup, comme avant. */
export const PAGE = 240;

/* Combien peindre : ce qui l'était déjà si la sélection n'a pas changé. */
export function shown(host, key) { const p = host.__pages; return p && p.key === key ? p.n : PAGE; }

/* Les cartes from..to d'une suite de rayons. La tête d'un rayon n'est écrite
   qu'avec sa première carte ; un rayon vide garde la sienne. i = rang. */
export function cut(rayons, from, to) {
  const total = rayons.reduce((n, r) => n + r.items.length, 0), out = [];
  let at = 0;
  rayons.forEach((r) => {
    const a = Math.max(from - at, 0), items = r.items.slice(a, Math.max(to - at, a));
    const head = at >= from && (at < to || to >= total);
    if (head || items.length) out.push({ r, head, items, i: at + a });
    at += r.items.length;
  });
  return out;
}

/* parts : [tête, cartes] par rayon. sig : la même chaîne que l'on ait peint en une ou plusieurs pages. */
export function shelf(rayons, from, to, head, tile) {
  const parts = cut(rayons, from, to).map((c) => [c.head ? head(c.r) : '', c.items.map((p, k) => tile(p, c.i + k)).join('')]);
  return { parts, sig: parts.map((p) => p.join('')).join('') };
}
export const shelfHtml = (parts, cls) => parts.map(([h, t]) => `${h}<div class="${cls}">${t}</div>`).join('');
export function shelfAdd(wrap, parts, cls) {
  parts.forEach(([h, t]) => {
    if (h || !wrap.lastElementChild) wrap.insertAdjacentHTML('beforeend', shelfHtml([[h, t]], cls));
    else wrap.lastElementChild.insertAdjacentHTML('beforeend', t);
  });
}

/* Suivre le bas de `list`. host retient l'état (il survit aux repeintures) ;
   add(from, to) peint la page suivante. */
export function follow(host, list, key, n, total, add, IO = globalThis.IntersectionObserver) {
  const old = host.__pages;
  if (old && old.mark && old.mark.parentNode === list && old.key === key && old.n === n && n < total) { old.add = add; old.total = total; return; }
  if (old && old.io) old.io.disconnect();
  if (old && old.mark) old.mark.remove();
  const p = host.__pages = { key, n, total, add, io: null, mark: null };
  if (n >= total) return;
  const next = () => {
    if (host.__pages !== p) return;
    const to = IO ? Math.min(p.total, n + PAGE) : p.total;
    if (p.io) p.io.disconnect();
    if (p.mark) { p.mark.remove(); p.mark = null; }
    p.add(n, to);
    follow(host, list, key, to, p.total, p.add, IO);
  };
  if (!IO) { next(); return; }
  p.mark = list.ownerDocument.createElement('div');
  p.mark.setAttribute('aria-hidden', 'true');
  p.mark.style.cssText = 'flex:none;height:1px';
  list.appendChild(p.mark);
  p.io = new IO((es) => { if (es.some((e) => e.isIntersecting)) next(); }, { rootMargin: '1200px 0px', scrollMargin: '1200px 0px' });
  p.io.observe(p.mark);
}

/* La liste de l'Inventaire : un seul écouteur pour toutes ses lignes. */
export function stockList(panel, list, key, products, row, on) {
  if (!list || !products.length) return;
  list.addEventListener('click', (e) => {
    const print = e.target.closest('[data-inv-print]');
    if (print) { e.stopPropagation(); on.print(print.getAttribute('data-inv-print')); return; }
    const open = e.target.closest('[data-inv-open]');
    if (open) on.open(open.getAttribute('data-inv-open'));
  });
  follow(panel, list, key, Math.min(shown(panel, key), Math.max(products.length, PAGE)), products.length, (from, to) => {
    list.insertAdjacentHTML('beforeend', products.slice(from, to).map(row).join(''));
    on.icons();
  });
}
