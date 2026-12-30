/* Kiwi · the menu in four short groups, under the living sky (partner, 29 Dec 2026).
 *
 * What is opened all day comes first and needs no name: Accueil, Commandes, Réservations. Then what the trade is
 * about, under the trade's own name; the people; and what the money says. The entries are the shipped ones, where
 * they are: only their order on the screen and the names above them are said here, so a switch of the operator, a
 * role or another trade changes the menu as it always did, and an entry nobody has heard of stays with its trade.
 * Long names are said short: « Stock & approvisionnement » is « Stock ». */
(function () {
  'use strict';
  const root = document.documentElement, nav = document.querySelector('.sidebar nav'); if (!nav || !root.hasAttribute('data-sky') || root.classList.contains('kiwi-native')) return;
  const PEOPLE = ['equipe', 'payroll', 'practitioners', 'clients-directory', 'clients'], GROW = ['reports', 'rapport', 'marge', 'finance', 'expenses', 'cheques', 'hotelintel'], TOP = ['accueil', 'transactions', 'reservations'];
  const W = { fr: ['Équipe et clients', 'Croissance'], en: ['Team and customers', 'Growth'], ar: ['الفريق والزبناء', 'النمو'] };
  const shop = () => nav.querySelector('[data-vertical-section] .sect'), id = (a) => a.dataset.nav || a.dataset.action || '', seen = (a) => !a.hidden && !a.classList.contains('sk-half') && getComputedStyle(a).display !== 'none';
  const heads = [1, 2, 3].map((n) => { const h = document.createElement('div'); h.className = 'sk-gr'; h.style.setProperty('--o', n * 100); return h; });

  function sort() {
    const L = [...nav.querySelectorAll('a')], s = shop(), T = W[root.lang] || W.fr, names = [s ? s.textContent.trim() : '', ...T], n = [0, 0, 0, 0];
    L.forEach((a, i) => { const k = id(a), G = [TOP, null, PEOPLE, GROW], own = a.closest('[data-vertical-section]'); let g = G.findIndex((x) => x && x.includes(k)); if (g < 0) g = own ? 1 : 0; const o = String(g * 100 + 1 + (G[g] ? (G[g].includes(k) ? G[g].indexOf(k) : 50 + i) : i)); if (a.style.getPropertyValue('--o') !== o) a.style.setProperty('--o', o); if (seen(a)) n[g] += 1; });
    heads.forEach((h, i) => { if (h.parentElement !== nav) nav.append(h); const on = n[i + 1] > 0 && !!names[i]; if (h.hidden === on) h.hidden = !on; if (h.textContent !== names[i]) h.textContent = names[i]; });
  }
  let due = false; const later = () => { if (due) return; due = true; queueMicrotask(() => { due = false; sort(); }); };
  sort(); new MutationObserver(later).observe(nav, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'data-reception-hidden', 'class'] }); addEventListener('kiwi:langchange', () => setTimeout(sort, 0));
})();
