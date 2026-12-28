/* Kiwi AI · l'ouverture. Le bouton touché devient le grand vert : il part de sa place, grandit et va se poser ; la page se lève autour.
 * Son signe glisse jusqu'à l'en-tête, où il reste. Fermer ramène tout au bouton.
 *
 * Tout le mouvement est fait de déplacements et de transparences, que la carte graphique joue seule : le tableau de bord, derrière, peut
 * s'arrêter un dixième de seconde sans que rien ne saccade. Un bloc à coins ronds ne s'étire pas sans se déformer : il est donc fait de
 * six morceaux unis, deux barres et quatre ronds, qui bougent ensemble ; le vrai bloc apparaît dessus quand ils sont presque posés. */
import { h, mark } from './dom.mjs';

const EASE = 'cubic-bezier(.32, .72, 0, 1)', OUT = 'cubic-bezier(.16, 1, .3, 1)', R = 36, GO = 560, BACK = 380;
export const still = () => document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches;
/* Le bouton, s'il se voit encore. */
const seen = (f) => { let b = null; try { b = f && f(); } catch (_) { /* le bouton n'est plus là */ } return b && b.width > 8 && b.height > 8 && b.x + b.width > 0 && b.y + b.height > 0 && b.x < innerWidth && b.y < innerHeight ? b : null; };

/* Les six morceaux, à leur taille d'arrivée ; de « a » (le bouton) à « b » (le grand vert), chacun suit une ligne droite. */
function block(k, a, b) {
  const O = k.getBoundingClientRect(), ra = Math.min(a.width, a.height) / 2, W = b.width - 2 * R, H = b.height - 2 * R, w = Math.max(1, a.width - 2 * ra), t = Math.max(1, a.height - 2 * ra), ax = a.x - O.x, ay = a.y - O.y, bx = b.x - O.x, by = b.y - O.y;
  const bar = (B, A) => [h('i', { style: { width: B[2] + 'px', height: B[3] + 'px' } }), `translate(${A[0]}px, ${A[1]}px) scale(${A[2] / B[2]}, ${A[3] / B[3]})`, `translate(${B[0]}px, ${B[1]}px) scale(1, 1)`], dot = (B, A) => [h('i', { class: 'r' }), `translate(${A[0]}px, ${A[1]}px) scale(${ra / R})`, `translate(${B[0]}px, ${B[1]}px) scale(1)`];
  const parts = [bar([bx, by + R, b.width, H], [ax, ay + ra, a.width, t]), bar([bx + R, by, W, b.height], [ax + ra, ay, w, a.height]),
    dot([bx, by], [ax, ay]), dot([bx + b.width - 2 * R, by], [ax + a.width - 2 * ra, ay]), dot([bx, by + b.height - 2 * R], [ax, ay + a.height - 2 * ra]), dot([bx + b.width - 2 * R, by + b.height - 2 * R], [ax + a.width - 2 * ra, ay + a.height - 2 * ra])];
  /* Sur un ordinateur, l'en-tête n'a pas de signe : celui du bouton accompagne le bloc et s'efface. */
  const m = k.querySelector('.top .mark'), r = m && m.getBoundingClientRect(), i = a.icon && a.icon.width ? a.icon : { x: a.x + a.width / 2 - 9, y: a.y + a.height / 2 - 12, width: 18, height: 24 };
  const fly = r && r.width ? [m, `translate(${i.x + i.width / 2 - r.x - r.width / 2}px, ${i.y + i.height / 2 - r.y - r.height / 2}px) scale(${0.91 * i.height / r.height})`, 'translate(0px, 0px) scale(1)'] : null;
  const seed = fly ? null : [mark('seed'), `translate(${ax + a.width / 2 - 10}px, ${ay + a.height / 2 - 13}px)`, `translate(${bx + b.width / 2 - 10}px, ${by + b.height / 2 - 13}px)`];
  const el = h('div', { class: 'block', 'aria-hidden': 'true' }, parts.map((p) => p[0]), seed && seed[0]), ground = h('div', { class: 'ground', 'aria-hidden': 'true' }); k.prepend(ground, el);
  return { el, ground, parts, fly, seed };
}
const show = [{ opacity: 0 }, { opacity: 1 }], hide = [{ opacity: 1 }, { opacity: 0 }], rise = (n) => [{ opacity: 0, transform: `translateY(${n}px)` }, { opacity: 1, transform: 'none' }];
const all = (k, s) => [...k.querySelectorAll(s)];
const live = new WeakMap(); /* l'ouverture en cours : fermer aussitôt la rejoue à l'envers, d'où elle en est */
const end = (k, B, L) => { L.forEach((a) => a.cancel()); B.el.remove(); B.ground.remove(); k.classList.remove('bloom'); };

/* Rend la promesse de l'arrivée, ou null quand il n'y a ni bouton ni grand vert : l'entrée ordinaire prend le relais. */
export function open(k, from) {
  /* L'accueil gardé porte encore sa sortie. */
  for (const x of k.querySelector('.view').getAnimations({ subtree: true })) if (!('animationName' in x) && !('transitionProperty' in x)) x.cancel();
  const hero = k.querySelector('.hero'), a = !still() && hero && hero.animate && seen(from); if (!a) return null;
  const B = block(k, a, hero.getBoundingClientRect()), L = [], go = (n, f, o) => { if (n) L.push(n.animate(f, { fill: 'both', ...o })); }; k.classList.add('bloom');
  for (const [n, x, y] of [...B.parts, B.fly, B.seed].filter(Boolean)) go(n, [{ transform: x }, { transform: y }], { duration: GO, easing: EASE });
  go(B.el, show, { duration: 70, easing: 'ease-out' }); go(B.ground, show, { duration: 190, delay: 50, easing: 'ease-out' }); if (B.fly) go(B.fly[0], show, { duration: 70 }); else go(B.seed[0], hide, { duration: 200, delay: 30 });
  go(hero, show, { duration: 120, delay: 330, easing: 'linear' }); for (const n of all(k, '.hero > :not(.glow)')) go(n, rise(7), { duration: 400, delay: 345, easing: OUT });
  for (const n of all(k, '.rail')) go(n, show, { duration: 240, delay: 110, easing: 'ease-out' }); for (const n of all(k, '.top > :not(.brand), .brand b, .veil')) go(n, show, { duration: 260, delay: 240, easing: 'ease-out' });
  for (const n of all(k, '.view .title, .view .cols, .view .ivb')) go(n, rise(14), { duration: 460, delay: 230, easing: OUT }); go(k.querySelector('.ask'), rise(20), { duration: 460, delay: 260, easing: OUT });
  /* Les calques se dessinent d'abord, à l'arrêt ; le mouvement part trois images plus tard, tout ensemble. */
  L.forEach((x) => { x.pause(); x.currentTime = 0; }); let wait = 3, gone = false; const st = { B, L, stop: () => { gone = true; } }; live.set(k, st);
  return new Promise((ok) => {
    const fin = () => { if (gone) return; gone = true; live.delete(k); end(k, B, L); ok(); }; st.free = ok; const net = setTimeout(fin, 2600), start = () => { L.forEach((x) => x.play()); Promise.all(L.map((x) => x.finished)).then(() => { clearTimeout(net); fin(); }, () => {}); };
    const tick = () => { if (gone) return; if (wait-- > 0) requestAnimationFrame(tick); else start(); }; requestAnimationFrame(tick);
  });
}
/* Ferme ; « done » arrive à la fin du mouvement. */
export function shut(k, from, done) {
  const st = live.get(k); let over = false; const fin = () => { if (over) return; over = true; done(); };
  if (st) { st.stop(); st.free(); live.delete(k); st.L.forEach((x) => { x.updatePlaybackRate(-1.4); x.play(); }); Promise.all(st.L.map((x) => x.finished)).then(fin, fin); setTimeout(fin, 700); return; }
  const hero = k.querySelector('.view > :not(.passing) .hero, .view > .hero'), H = hero && hero.getBoundingClientRect(), a = H && H.bottom > 90 && H.top > -120 && seen(from);
  if (!a) { k.animate(hide, { duration: 160, easing: 'ease-out', fill: 'forwards' }); setTimeout(fin, 165); return; }
  const B = block(k, a, H), L = [], go = (n, f, o) => { if (n) L.push(n.animate(f, { fill: 'both', ...o })); }; k.classList.remove('enter'); k.classList.add('bloom');
  for (const [n, x, y] of [...B.parts, B.fly, B.seed].filter(Boolean)) go(n, [{ transform: y }, { transform: x }], { duration: BACK, delay: 70, easing: EASE });
  go(hero, hide, { duration: 75, easing: 'linear' }); go(B.ground, hide, { duration: 230, delay: 50, easing: 'ease-out' }); go(B.el, hide, { duration: 110, delay: 330, easing: 'ease-in' }); go(B.fly ? B.fly[0] : null, hide, { duration: 110, delay: 330, easing: 'ease-in' }); if (B.seed) go(B.seed[0], show, { duration: 150, delay: 140 });
  for (const n of all(k, '.rail, .top > :not(.brand), .brand b, .veil, .ask, .view .title, .view .cols, .view .ivb')) go(n, hide, { duration: 110, easing: 'ease-out' });
  const off = () => { fin(); L.forEach((x) => x.cancel()); }; Promise.all(L.map((x) => x.finished)).then(off, fin); setTimeout(off, 900);
}
