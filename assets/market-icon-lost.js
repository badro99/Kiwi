/* Kiwi · market-icon-lost · une icône de supermarché qui n'arrive pas.
 *
 * Les icônes (assets/market-icons/) ne voyagent pas dans l'app : elle les
 * demande à kiwi-os.com la première fois qu'un rayon les montre, puis les
 * garde. Sans Internet, une icône jamais vue ne peut pas arriver : la photo
 * d'après le nom prend sa place, sinon les initiales, jamais une image cassée.
 * Vaut aussi pour une caisse du navigateur ouverte hors ligne. Quand Internet
 * revient, les icônes sont redemandées au prochain dessin. */
const names = new Map(), lost = new Set();
let heard = false;

const initials = (name) => {
  const w = String(name || '').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/);
  return ((w[0] || '?')[0] + ((w[1] || '')[0] || '')).toUpperCase();
};
/* Chaque écran dit « pas de photo » à sa façon : la sienne, pas une nouvelle. */
function giveWay(img, name) {
  const K = window.KiwiStockPics, key = K && K.match(name);
  if (key) { img.src = K.src(key); return; }
  const cls = img.classList.contains('mk-pic') ? 'mk-ini' : img.classList.contains('bqx-till') ? 'bqx-ini' : '';
  if (!cls) { img.style.visibility = 'hidden'; return; }   // la place reste, les noms restent alignés
  const s = document.createElement('span'); s.className = cls; s.setAttribute('aria-hidden', 'true'); s.textContent = initials(name); img.replaceWith(s);
}
function listen() {
  heard = true;
  document.addEventListener('error', (e) => {
    const img = e.target, src = img && img.tagName === 'IMG' ? img.getAttribute('src') : '';
    if (!src || !names.has(src)) return;
    lost.add(src); giveWay(img, names.get(src));
  }, true);
  window.addEventListener('online', () => lost.clear());
}
/* L'adresse à dessiner pour cet article, ou '' tant qu'elle ne peut pas arriver. */
export function orElse(src, p) {
  if (!src) return '';
  if (!heard) listen();
  names.set(src, (p && p.name) || '');
  return lost.has(src) ? '' : src;
}
