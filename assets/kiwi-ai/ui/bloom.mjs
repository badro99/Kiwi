/* Kiwi AI · l'ouverture. Le bouton touché devient le grand vert : il part de sa place, grandit et va se poser ; la page se lève autour.
 * Son signe glisse jusqu'à l'en-tête, où il reste. Fermer ramène tout au bouton. Rien ne s'étire : on découvre le vrai bloc, à sa
 * taille, par une fenêtre qui a d'abord la forme du bouton.
 *
 * Une seule horloge fait tout avancer, image par image. Sur iPhone, deux animations du navigateur ne vont pas au même pas (l'une passe
 * par la carte graphique, l'autre par la page), et la première saute quand le téléphone est occupé à dessiner l'écran. Ici le mouvement
 * attend que l'écran soit prêt, et une image en retard le ralentit au lieu de l'avaler. */
import { h, mark } from './dom.mjs';

export const still = () => document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches;
const mix = (a, b, p) => a + (b - a) * p, part = (p, a, b) => Math.max(0, Math.min(1, (p - a) / (b - a)));
/* cubic-bezier(.32, .72, 0, 1) : part vite, se pose doucement. */
export function ease(x) {
  if (x <= 0 || x >= 1) return x <= 0 ? 0 : 1; let t = x;
  for (let i = 0; i < 8; i++) { const u = 1 - t, e = 0.96 * u * u * t + t * t * t - x, s = 0.96 * u * u - 1.92 * u * t + 3 * t * t; if (Math.abs(e) < 1e-5) break; t = Math.max(0, Math.min(1, t - e / s)); }
  return 2.16 * (1 - t) * (1 - t) * t + 3 * (1 - t) * t * t + t * t * t;
}
/* Le bouton, s'il se voit encore. */
const seen = (f) => { let b = null; try { b = f && f(); } catch (_) { /* le bouton n'est plus là */ } return b && b.width > 8 && b.height > 8 && b.x + b.width > 0 && b.y + b.height > 0 && b.x < innerWidth && b.y < innerHeight ? b : null; };
/* Ce qui bouge, et où il en est : 0, le bouton ; 1, la page. Les mesures se prennent une fois, tout à sa place. */
function scene(k, hero, b) {
  const H = hero.getBoundingClientRect(), S = getComputedStyle(hero), own = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((c) => parseFloat(S[`border${c}Radius`]) || 0);
  const w = Math.min(b.width, H.width), t = Math.min(b.height, H.height), X = (H.width - w) / 2, Y = (H.height - t) / 2, dx = b.x + b.width / 2 - H.x - H.width / 2, dy = b.y + b.height / 2 - H.y - H.height / 2;
  /* Sur un ordinateur, l'en-tête n'a pas de signe : celui du bouton s'efface sur place. */
  const m = k.querySelector('.top .mark'), r = m && m.getBoundingClientRect(), i = b.icon && b.icon.width ? b.icon : { x: b.x + b.width / 2 - 9, y: b.y + b.height / 2 - 12, width: 18, height: 24 };
  const fly = r && r.width ? { x: i.x + i.width / 2 - r.x - r.width / 2, y: i.y + i.height / 2 - r.y - r.height / 2, s: 0.91 * i.height / r.height } : null, seed = h('div', { class: 'seed', 'aria-hidden': 'true' }, fly ? null : mark()); hero.append(seed);
  return {
    at(p, veil) {
      const q = 1 - part(p, 0, 0.9), c = part(p, 0.9, 1), R = own.map((o) => mix(mix(Math.min(w, t) / 2, 36, 1 - q), o, c).toFixed(1) + 'px').join(' ');
      hero.style.transform = `translate3d(${((1 - p) * dx).toFixed(2)}px, ${((1 - p) * dy).toFixed(2)}px, 0)`; hero.style.clipPath = hero.style.webkitClipPath = `inset(${(q * Y).toFixed(2)}px ${(q * X).toFixed(2)}px round ${R})`; hero.style.opacity = veil;
      seed.style.opacity = 1 - part(p, 0, 0.55); if (fly) { m.style.transform = `translate3d(${((1 - p) * fly.x).toFixed(2)}px, ${((1 - p) * fly.y).toFixed(2)}px, 0) scale(${mix(fly.s, 1, p).toFixed(4)})`; m.style.opacity = veil; }
    },
    end() { clear(hero); if (m) m.removeAttribute('style'); },
  };
}
function clear(hero) { ['transform', 'clip-path', '-webkit-clip-path', 'opacity'].forEach((s) => hero.style.removeProperty(s)); hero.querySelectorAll('.seed').forEach((s) => s.remove()); }
/* L'horloge : trois images pour que l'écran se dessine, puis jamais plus de 48 ms d'un coup. Une page cachée n'a plus d'images : elle finit quand même. */
function play(ms, wait, step, end) {
  let last = 0, t = 0, skip = wait, done = false; const fin = () => { if (done) return; done = true; clearTimeout(net); end(); }, net = setTimeout(fin, ms * 3 + 900);
  const frame = (now) => { if (done) return; if (skip-- > 0) { last = now; requestAnimationFrame(frame); return; } t = Math.min(ms, t + Math.min(48, Math.max(0, now - last))); last = now; step(t / ms, t); if (t >= ms) fin(); else requestAnimationFrame(frame); }; requestAnimationFrame(frame);
  return () => { done = true; clearTimeout(net); };
}
const live = new WeakMap(); /* l'ouverture en cours, pour la reprendre là où elle en est si l'on ferme aussitôt */

/* Rend la promesse de l'arrivée, ou null quand il n'y a ni bouton ni grand vert : l'entrée ordinaire prend le relais. */
export function open(k, from) {
  const hero = k.querySelector('.hero'); if (!hero) return null; clear(hero); const b = !still() && seen(from); if (!b) return null;
  const s = scene(k, hero, b), st = { p: 0, stop: null, s, free: null }; k.classList.add('bloom'); s.at(0, 0); live.set(k, st);
  return new Promise((ok) => {
    st.free = ok; st.stop = play(600, 3, (x, t) => { st.p = ease(x); s.at(st.p, Math.min(1, t / 80)); if (t > 60) k.classList.add('ground'); if (t > 210) k.classList.add('landing'); }, () => { live.delete(k); s.end(); k.classList.remove('bloom', 'ground', 'landing'); ok(); });
  });
}
/* Ferme, et rend le temps que cela prend. « end » arrive à la fin du mouvement. */
export function shut(k, from, end) {
  const was = live.get(k), hero = k.querySelector('.hero'), H = hero && hero.getBoundingClientRect(), b = H && (was || (H.bottom > 90 && H.top > -120)) && seen(from); if (was) { was.stop(); was.free(); live.delete(k); }
  if (!b) { k.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-out', fill: 'forwards' }); setTimeout(end, 165); return; }
  const s = was ? was.s : scene(k, hero, b), p0 = was ? was.p : 1; k.classList.remove('enter', 'bloom', 'ground', 'landing'); k.classList.add('shut');
  play(mix(180, 400, p0), 0, (x) => s.at(p0 * (1 - ease(x)), 1 - part(x, 0.68, 0.98)), end);
}
