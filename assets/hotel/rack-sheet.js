/* Plan des chambres · « Rack » : toutes les chambres sur un écran, une colonne
 * par étage, une ligne par chambre (numéro, lettre du séjour, client). C'est la
 * vue que la réception d'un hôtel garde ouverte toute la journée (Hôtel Yassine,
 * 30 nov. 2026 : leur ancien logiciel l'appelle « Rack pour la nuit du »).
 *
 * Premier bouton de la rangée des étages, allumé par défaut ; le choix reste
 * sur l'appareil (localStorage kiwiHotelRack, « 0 » = cartes). La vue se lit
 * dans les cartes que le plan vient de peindre : mêmes chambres, mêmes états,
 * mêmes filtres (tuiles, recherche), rien n'est recalculé ici. Une ligne porte
 * le même data-action que sa carte, donc la toucher ouvre la même fiche.
 * Le plan à un seul étage n'a pas de rangée d'étages : il garde ses cartes. */
(() => {
  'use strict';
  if (typeof document === 'undefined' || document.__hxRackSheet) return;
  document.__hxRackSheet = true;

  const KEY = 'kiwiHotelRack';
  const STR = {
    fr: { rack: 'Rack', arr: 'Arrivée', stay: 'Séjour', dep: 'Départ', clean: 'À nettoyer', hs: 'Hors-service', free: 'Libre', letters: { arr: 'A', stay: 'S', dep: 'D' }, todo: 'Fiche à compléter' },
    en: { rack: 'Rack', arr: 'Arrival', stay: 'Stay', dep: 'Departure', clean: 'To clean', hs: 'Out of order', free: 'Vacant', letters: { arr: 'A', stay: 'S', dep: 'D' }, todo: 'Details to complete' },
    ar: { rack: 'كل الغرف', arr: 'وصول', stay: 'إقامة', dep: 'مغادرة', clean: 'للتنظيف', hs: 'خارج الخدمة', free: 'شاغرة', letters: { arr: 'و', stay: 'ق', dep: 'غ' }, todo: 'معلومات ناقصة' },
  };
  /* Une carte « occupée » dit si le client part aujourd'hui (ou devait partir) :
     l'étiquette est la seule trace, dans les trois langues du plan. */
  const DEPARTING = /Départ aujourd|Départ dépassé|Departing today|Departure overdue|مغادرة اليوم|تجاوز موعد المغادرة/;

  const lang = () => {
    let l = '';
    try { l = window.KiwiI18n?.getLang?.() || ''; } catch (_) {}
    l = String(l || document.documentElement.lang || 'fr').slice(0, 2);
    return STR[l] ? l : 'fr';
  };
  const read = () => { try { return localStorage.getItem(KEY) !== '0'; } catch (_) { return true; } };
  const write = (v) => { try { localStorage.setItem(KEY, v ? '1' : '0'); } catch (_) {} };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let on = read();
  let switching = false;

  const CSS = `
.hx-floor-tabs [data-hx-rack-pill] { order:-1; }
.hx-room-workspace[data-hx-rack-on] [data-hx-floor-section], .hx-room-workspace[data-hx-rack-on] .hx-room-no-match { display:none; }
.hx-rk { display:grid; gap:12px; margin-top:4px; }
.hx-rk-legend { display:flex; flex-wrap:wrap; align-items:center; gap:6px 16px; font:500 12px var(--sans); color:var(--n-600); }
.hx-rk-legend span { display:inline-flex; align-items:center; gap:7px; }
.hx-rk-legend i { width:16px; height:16px; border-radius:4px; border:1px solid var(--n-200); background:var(--surface,#fff); font:600 12px var(--sans); font-style:normal; display:inline-grid; place-items:center; }
.hx-rk-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(190px,1fr)); gap:12px; align-items:start; }
.hx-rk-col { padding:0; margin:0; border:1px solid var(--n-200); border-radius:16px; background:var(--surface,#fff); overflow:hidden; min-width:0; }
.hx-rk-head { display:flex; justify-content:space-between; align-items:baseline; gap:8px; padding:10px 12px; border-bottom:1px solid var(--n-200); background:var(--n-50,var(--paper)); }
.hx-rk-head b { font:600 13px var(--sans); color:var(--ink); }
.hx-rk-head small { font:600 12px var(--mono); color:var(--n-500); }
.hx-rk-row { display:grid; grid-template-columns:auto 22px minmax(0,1fr); align-items:center; gap:8px; min-height:34px; padding:0 12px; border-bottom:1px solid var(--n-100); cursor:pointer; font:500 13px var(--sans); color:var(--ink); background:var(--surface,#fff); }
.hx-rk-row:last-child { border-bottom:0; }
.hx-rk-row:hover { filter:brightness(.97); }
.hx-rk-row:focus-visible { outline:2px solid var(--atlas); outline-offset:-2px; }
.hx-rk-row .no { font:600 13px var(--mono); min-width:36px; }
.hx-rk-row .lt { width:20px; height:20px; border-radius:6px; display:inline-grid; place-items:center; font:600 12px var(--sans); }
.hx-rk-row .gu { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.hx-rk-row .ex { color:var(--warn-ink); font-weight:600; margin-inline-start:4px; }
.hx-rk-row.st-occ, .hx-rk-legend i.st-occ { background:color-mix(in srgb, var(--atlas) 13%, var(--surface,#fff)); }
.hx-rk-row.st-occ .no { color:var(--atlas); }
.hx-rk-row.st-occ .lt, .hx-rk-legend i.lt-stay { background:var(--atlas); color:var(--paper); border-color:var(--atlas); }
.hx-rk-row.st-occ.dep .lt, .hx-rk-legend i.lt-dep { background:var(--riad); color:var(--paper); border-color:var(--riad); }
.hx-rk-row.st-arrivee, .hx-rk-legend i.st-arrivee { background:#eaf3ff; }
.hx-rk-row.st-arrivee { box-shadow:inset 3px 0 0 #245e99; }
.hx-rk-row.st-arrivee .lt, .hx-rk-legend i.lt-arr { background:#245e99; color:#fff; border-color:#245e99; }
.hx-rk-row.st-sale, .hx-rk-legend i.st-sale { background:var(--warn-soft); color:var(--warn-ink); }
.hx-rk-row.st-hs, .hx-rk-legend i.st-hs { background:repeating-linear-gradient(45deg, var(--n-100), var(--n-100) 6px, transparent 6px, transparent 12px); color:var(--n-500); }
[data-theme="dark"] .hx-rk-row.st-arrivee, [data-theme="dark"] .hx-rk-legend i.st-arrivee { background:color-mix(in srgb, #245e99 30%, var(--surface,#111)); }
@media (max-width:480px) { .hx-rk-row { min-height:40px; } }
`;
  function ensureCss() {
    if (document.getElementById('hx-rack-css')) return;
    const st = document.createElement('style');
    st.id = 'hx-rack-css';
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  function sheetHtml(ws, S) {
    const cols = [...ws.querySelectorAll('[data-hx-floor-section]')].map((sec) => {
      const label = sec.querySelector('.hx-floor-head b')?.textContent.trim() || '';
      const rows = [...sec.querySelectorAll('[data-hx-room-card]')].map((card) => {
        const n = card.dataset.arg;
        const key = (card.className.match(/\bst-(occ|arrivee|sale|hs|libre)\b/) || [])[1] || 'libre';
        const state = card.querySelector('.hx-room-state')?.textContent.trim() || '';
        const dep = key === 'occ' && DEPARTING.test(state);
        const letter = key === 'arrivee' ? S.letters.arr : key === 'occ' ? (dep ? S.letters.dep : S.letters.stay) : '';
        const guest = key === 'occ' || key === 'arrivee' ? (card.querySelector('.gu')?.textContent.trim() || '') : '';
        const ex = card.querySelector('.hx-exc-chip');
        const title = [n, state, guest, ex ? ex.getAttribute('title') || ex.textContent.trim() : ''].filter(Boolean).join(' · ');
        return `<div class="hx-rk-row st-${key}${dep ? ' dep' : ''}" role="button" tabindex="0" data-hx-rack-row="${esc(n)}" data-action="hx-room" data-arg="${esc(n)}" title="${esc(title)}">`
          + `<b class="no">${esc(n)}</b><span class="lt" data-hx-rack-letter>${esc(letter)}</span>`
          + `<span class="gu"><span data-hx-rack-guest>${esc(guest)}</span>${ex ? `<span class="ex" title="${esc(S.todo)}">!</span>` : ''}</span></div>`;
      });
      return { label, rows };
    });
    const legend = `<div class="hx-rk-legend" data-hx-rack-legend>`
      + `<span><i class="st-arrivee lt-arr">${esc(S.letters.arr)}</i>${esc(S.arr)}</span>`
      + `<span><i class="st-occ lt-stay">${esc(S.letters.stay)}</i>${esc(S.stay)}</span>`
      + `<span><i class="st-occ lt-dep">${esc(S.letters.dep)}</i>${esc(S.dep)}</span>`
      + `<span><i class="st-sale"></i>${esc(S.clean)}</span>`
      + `<span><i class="st-hs"></i>${esc(S.hs)}</span>`
      + `<span><i></i>${esc(S.free)}</span></div>`;
    const grid = cols.map((c) => `<div class="hx-rk-col" data-hx-rack-col><div class="hx-rk-head"><b data-hx-rack-floor>${esc(c.label)}</b><small>${c.rows.length}</small></div>${c.rows.join('')}</div>`).join('');
    return `<div class="hx-rk" data-hx-rack-sheet>${legend}<div class="hx-rk-grid" data-kpg-exempt>${grid}</div></div>`;
  }

  function apply(ws) {
    const tabs = ws.querySelector('.hx-floor-tabs');
    const old = ws.querySelector('[data-hx-rack-sheet]');
    if (!tabs) { if (old) old.remove(); ws.removeAttribute('data-hx-rack-on'); return; }
    const S = STR[lang()];
    let pill = tabs.querySelector('[data-hx-rack-pill]');
    if (!pill) {
      pill = document.createElement('button');
      pill.type = 'button';
      pill.setAttribute('data-hx-rack-pill', '');
      pill.setAttribute('data-kpg-item', '');
      tabs.insertBefore(pill, tabs.firstChild);
    }
    const total = ws.querySelectorAll('[data-hx-room-card]').length;
    const allPill = tabs.querySelector('button[data-arg="all"]');
    const allCount = allPill?.querySelector('b')?.textContent.trim() || String(total);
    const pillHtml = `${esc(S.rack)} <b>${esc(allCount)}</b>`;
    if (pill.innerHTML !== pillHtml) pill.innerHTML = pillHtml;
    /* La sélection groupée travaille sur les cartes : le rack s'efface le temps qu'elle dure. */
    const active = on && !ws.querySelector('.hx-room-bulk-bar, .hx-room-select-cb');
    pill.classList.toggle('on', active);
    pill.setAttribute('aria-pressed', active ? 'true' : 'false');
    if (!active) {
      if (old) old.remove();
      ws.removeAttribute('data-hx-rack-on');
      return;
    }
    tabs.querySelectorAll('button.on:not([data-hx-rack-pill])').forEach((b) => b.classList.remove('on'));
    ws.setAttribute('data-hx-rack-on', '');
    const html = sheetHtml(ws, S);
    if (old && old.__hxRackHtml === html) return;
    const host = document.createElement('div');
    host.innerHTML = html;
    const sheet = host.firstChild;
    sheet.__hxRackHtml = html;
    if (old) old.replaceWith(sheet);
    else {
      /* Le rack est le contenu de la page, pas une pièce de la barre d'outils : il va dans la zone « content ». */
      const content = ws.querySelector('[data-zone="content"]');
      if (content) content.insertBefore(sheet, content.firstChild); else tabs.parentNode.insertBefore(sheet, tabs.nextSibling);
    }
  }

  function applyAll() {
    ensureCss();
    document.querySelectorAll('.hx-room-workspace').forEach(apply);
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest && e.target.closest('.hx-floor-tabs button');
    if (!btn || switching) return;
    if (btn.hasAttribute('data-hx-rack-pill')) {
      on = true; write(true);
      /* Le rack montre tout l'hôtel : on remet le plan sur « Tous les étages ». */
      const all = btn.parentNode.querySelector('button[data-arg="all"]');
      if (all) { switching = true; try { all.click(); } finally { switching = false; } }
      applyAll();
      return;
    }
    if (on) { on = false; write(false); }
  }, true);

  /* Seules les peintures du plan comptent : un folio, un tiroir ou un minuteur
     ailleurs dans la page ne réveille pas le rack, et ses propres lignes non plus. */
  const WS = '.hx-room-workspace';
  const touchesPlan = (r) => {
    const t = r.target;
    if (t.nodeType !== 1 || (t.closest && t.closest('[data-hx-rack-sheet]'))) return false;
    if (t.closest && t.closest(WS)) return true;
    return [...r.addedNodes].some((n) => n.nodeType === 1 && (n.matches(WS) || !!n.querySelector(WS)));
  };
  new MutationObserver((records) => { if (records.some(touchesPlan)) applyAll(); })
    .observe(document.documentElement, { childList: true, subtree: true });
  applyAll();
})();
