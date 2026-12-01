/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · growth kit — shared premium primitives for the Croissance features.
 *
 * One source of truth for the things that make a surface feel 10/10 rather than
 * average: the hero's atmosphere/glow, an
 * Instrument-Serif display accent, refined toggles/segmented controls, and a
 * staggered reveal on open. Loaded once; used by the Clients page (reveal). The decorative QR
 * (never scannable) left on 1 Dec 2026 with growth-crm.
 *
 * window.KiwiKit.reveal(rootEl)  → stagger-in the direct children of rootEl
 * ─────────────────────────────────────────────────────────────────────────── */
(() => {
  'use strict';

  /* Stagger-reveal the direct children of a container (called after a drawer
   * paints). Respects reduced-motion via the CSS guard below. */
  function reveal(root) {
    if (!root) return;
    const kids = Array.prototype.slice.call(root.children);
    kids.forEach((el, i) => {
      el.style.setProperty('--gk-i', i);
      el.classList.add('gk-rise');
    });
  }

  const CSS = `
  /* ── Hero atmosphere · the deep-green glow used on the dashboard hero ── */
  .gk-hero { position:relative; overflow:hidden; color:var(--paper);
    background:linear-gradient(152deg, var(--riad) 0%, var(--atlas) 78%); border-radius:20px; }
  .gk-hero::before { content:''; position:absolute; inset:0; pointer-events:none;
    background:radial-gradient(120% 90% at 88% -10%, rgba(125,242,176,.20), transparent 55%); }
  .gk-hero::after { content:''; position:absolute; inset:0; pointer-events:none; opacity:.5;
    background-image:radial-gradient(rgba(255,255,255,.05) 1px, transparent 1px); background-size:5px 5px; }
  .gk-hero > * { position:relative; }

  /* ── Editorial display accent (Inter Tight) ── */
  .gk-serif { font-family:var(--serif); font-weight:400; letter-spacing:-.01em; font-feature-settings:"tnum" 1; }

  /* ── Premium toggle (replaces the flat checkbox toggles) ── */
  .gk-tg { position:relative; width:42px; height:24px; border-radius:999px; flex:0 0 auto;
    background:var(--n-300); cursor:pointer; transition:background .2s cubic-bezier(.32,.72,0,1); border:0; padding:0; }
  .gk-tg::after { content:''; position:absolute; top:3px; left:3px; width:18px; height:18px; border-radius:50%;
    background:var(--surface); box-shadow:0 1px 3px rgba(10,15,13,.3); transition:transform .2s cubic-bezier(.32,.72,0,1); }
  .gk-tg.on { background:var(--atlas); }
  .gk-tg.on::after { transform:translateX(18px); }
  /* On the dark hero, use mint for contrast against the green gradient. */
  .gk-hero .gk-tg { background:rgba(255,255,255,.22); }
  .gk-hero .gk-tg.on { background:var(--mint); }
  .gk-hero .gk-tg.on::after { background:var(--riad); }

  /* ── Staggered rise-in ── */
  @keyframes gkRise { from { opacity:0; transform:translateY(12px); } to { opacity:1; transform:translateY(0); } }
  .gk-rise { opacity:0; animation:gkRise .55s cubic-bezier(.32,.72,0,1) forwards; animation-delay:calc(var(--gk-i, 0) * 55ms); }
  @media (prefers-reduced-motion: reduce) { .gk-rise { animation:none; opacity:1; } }

  `;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

  /* KiwiKit is the design kit's namespace (assets/kit/core.js): add the growth
     helper to it, never replace it, or every kit module loaded after
     this one would find KiwiKit.define and KiwiKit.controls missing. */
  window.KiwiKit = Object.assign(window.KiwiKit || {}, { reveal });
})();
