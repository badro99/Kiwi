/* Plan des chambres · compteurs repliés. Les six cartes (Total, Prêtes, Occupées,
 * Arrivées, À nettoyer, Hors-service) prennent une bande entière au-dessus du plan ;
 * la réception veut le plan d'abord (Hôtel Yassine, 30 nov. 2026 : « réduits par
 * défaut, ouverts seulement par le + »).
 *
 * Repliées, les cartes deviennent une ligne de pastilles « Prêtes 21 » qui filtrent
 * exactement comme avant (mêmes boutons, même data-action) ; le + rend les cartes,
 * le − les replie. Rien n'est recalculé : c'est une mise en page des boutons que le
 * plan vient de peindre. Le choix reste sur l'appareil (localStorage
 * kiwiHotelKpis : « closed » par défaut, « open »). */
(() => {
  'use strict';
  if (typeof document === 'undefined' || document.__hxKpiFold) return;
  document.__hxKpiFold = true;

  const KEY = 'kiwiHotelKpis';
  const STR = {
    fr: { more: 'Afficher les compteurs en détail', less: 'Replier les compteurs' },
    en: { more: 'Show counters in detail', less: 'Fold the counters' },
    ar: { more: 'عرض العدادات بالتفصيل', less: 'طي العدادات' },
  };
  const lang = () => {
    let l = '';
    try { l = window.KiwiI18n?.getLang?.() || ''; } catch (_) {}
    l = String(l || document.documentElement.lang || 'fr').slice(0, 2);
    return STR[l] ? l : 'fr';
  };
  const read = () => { try { return localStorage.getItem(KEY) === 'open'; } catch (_) { return false; } };
  const write = (v) => { try { localStorage.setItem(KEY, v ? 'open' : 'closed'); } catch (_) {} };
  let open = read();

  const F = '.hx-room-kpis[data-hx-kpi-fold]';
  const CSS = `
${F} { position:relative; }
${F}:not([data-open]) { display:flex; flex-wrap:wrap; align-items:center; gap:6px; }
${F}:not([data-open]) > button[data-action] { display:inline-flex; align-items:baseline; gap:6px; padding:6px 12px; min-height:34px; border-radius:999px; }
${F}:not([data-open]) > button[data-action]:hover { transform:none; box-shadow:none; }
${F}:not([data-open]) > button[data-action] span { display:inline; font-size:12px; font-weight:600; color:var(--n-600); }
${F}:not([data-open]) > button[data-action] b { display:inline; margin:0; font-size:14px; letter-spacing:0; }
${F}:not([data-open]) > button[data-action] small { display:none; }
${F}:not([data-open]) > button.on[data-action] span { color:rgba(255,255,255,.8); }
${F}[data-open] { grid-template-columns:repeat(var(--hx-kpi-count,6),minmax(104px,1fr)) 34px; }
${F} > [data-hx-kpi-toggle] { display:inline-flex; align-items:center; justify-content:center; width:34px; height:34px; min-width:34px; min-height:34px; max-height:34px; padding:0; border:1px solid var(--n-200); border-radius:999px; background:var(--surface,#fff); color:var(--atlas); font:600 18px/1 var(--sans); cursor:pointer; }
${F} > [data-hx-kpi-toggle]:hover { border-color:var(--atlas); }
${F}[data-open] > [data-hx-kpi-toggle] { align-self:start; }
`;
  function ensureCss() {
    if (document.getElementById('hx-kpi-fold-css')) return;
    const st = document.createElement('style');
    st.id = 'hx-kpi-fold-css';
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  function apply(box) {
    const S = STR[lang()];
    if (!box.hasAttribute('data-hx-kpi-fold')) box.setAttribute('data-hx-kpi-fold', '');
    if (box.hasAttribute('data-open') !== open) box.toggleAttribute('data-open', open);
    let t = box.querySelector(':scope > [data-hx-kpi-toggle]');
    if (!t) {
      t = document.createElement('button');
      t.type = 'button';
      t.setAttribute('data-hx-kpi-toggle', '');
      box.appendChild(t);
    }
    const glyph = open ? '−' : '+';
    if (t.textContent !== glyph) t.textContent = glyph;
    t.setAttribute('aria-expanded', open ? 'true' : 'false');
    t.setAttribute('aria-label', open ? S.less : S.more);
    t.title = open ? S.less : S.more;
  }
  function applyAll() {
    ensureCss();
    document.querySelectorAll('.hx-room-kpis').forEach(apply);
  }

  document.addEventListener('click', (e) => {
    const t = e.target && e.target.closest && e.target.closest('[data-hx-kpi-toggle]');
    if (!t) return;
    e.preventDefault();
    open = !open;
    write(open);
    applyAll();
  });

  const touches = (r) => [...r.addedNodes].some((n) => n.nodeType === 1
    && !n.matches('[data-hx-kpi-toggle]')
    && (n.matches('.hx-room-kpis') || !!n.querySelector('.hx-room-kpis')));
  new MutationObserver((records) => { if (records.some(touches)) applyAll(); })
    .observe(document.documentElement, { childList: true, subtree: true });
  applyAll();
})();
