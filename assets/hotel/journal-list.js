/* Réception · journal en liste. La réception lit d'abord une vue d'ensemble,
 * une ligne par dossier (chambre, client, dossier et compte, séjour, statut),
 * comme les « Dossiers de réservation » de leur ancien logiciel (Chellah,
 * 30 nov. 2026) ; « Détail » rend les cartes et tous leurs gestes.
 *
 * Mêmes lignes, même ordre, mêmes boutons : la liste n'est qu'une mise en page
 * des articles que le journal vient de peindre (aucune donnée recalculée).
 * Le geste dû (check-in, check-out du jour) reste sur la ligne ; toucher le
 * reste de la ligne ouvre le dossier. Le choix reste sur l'appareil
 * (localStorage kiwiHotelJournal : « list » par défaut, « cards »). */
(() => {
  'use strict';
  if (typeof document === 'undefined' || document.__hxJournalList) return;
  document.__hxJournalList = true;

  const KEY = 'kiwiHotelJournal';
  const STR = {
    fr: { list: 'Liste', cards: 'Détail', room: 'Ch.', guest: 'Client', file: 'Dossier · compte', stay: 'Séjour', status: 'Statut', aria: 'Affichage du journal' },
    en: { list: 'List', cards: 'Detail', room: 'Rm', guest: 'Guest', file: 'Booking · account', stay: 'Stay', status: 'Status', aria: 'Journal layout' },
    ar: { list: 'قائمة', cards: 'تفاصيل', room: 'غرفة', guest: 'الزبون', file: 'الملف · الحساب', stay: 'الإقامة', status: 'الحالة', aria: 'عرض السجل' },
  };
  const lang = () => {
    let l = '';
    try { l = window.KiwiI18n?.getLang?.() || ''; } catch (_) {}
    l = String(l || document.documentElement.lang || 'fr').slice(0, 2);
    return STR[l] ? l : 'fr';
  };
  const read = () => { try { return localStorage.getItem(KEY) === 'cards' ? 'cards' : 'list'; } catch (_) { return 'list'; } };
  const write = (v) => { try { localStorage.setItem(KEY, v); } catch (_) {} };
  let mode = read();

  const L = '.hx-daily[data-hx-list]';
  const CSS = `
.hx-journal-mode { display:inline-flex; gap:4px; padding:3px; margin-top:8px; border:1px solid var(--n-200); border-radius:999px; background:var(--surface,#fff); position:relative; }
.hx-journal-mode button { border:0; background:transparent; border-radius:999px; padding:7px 14px; min-height:36px; font:600 12px var(--sans); color:var(--n-600); cursor:pointer; position:relative; z-index:1; }
.hx-journal-mode button.on { background:var(--atlas); color:var(--paper); }
${L} .hx-daily-list { margin-top:14px; border:1px solid var(--n-200); border-radius:12px; overflow:hidden; background:var(--surface,#fff); }
${L} .hx-dl-head, ${L} .hx-daily-row { display:flex; align-items:center; gap:12px; padding:0 14px; }
${L} .hx-dl-head { min-height:34px; background:var(--n-50,var(--paper)); border-bottom:1px solid var(--n-200); font:600 11px var(--sans); color:var(--n-500); }
${L} .hx-daily-row { min-height:44px; padding-block:4px; border-bottom:1px solid var(--n-100); cursor:pointer; }
${L} .hx-daily-row:last-of-type { border-bottom:0; }
${L} .hx-daily-row:nth-of-type(even) { background:color-mix(in srgb, var(--n-100) 45%, transparent); }
${L} .hx-daily-row:hover { background:color-mix(in srgb, var(--atlas) 7%, var(--surface,#fff)); }
${L} .hx-daily-guest { display:contents; }
${L} .hx-dl-head > span, ${L} .hx-daily-row > *, ${L} .hx-daily-guest > * { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
${L} .hx-dl-room, ${L} .hx-daily-room { flex:0 0 58px; font-size:13px; }
${L} .hx-daily-room { padding:0; border:0; border-radius:0; background:none; text-align:start; font-weight:650; }
${L} .hx-dl-guest, ${L} .hx-daily-guest b { flex:1.1 1 0; font-size:13px; }
${L} .hx-dl-file, ${L} .hx-daily-guest > span:nth-of-type(1) { flex:1.4 1 0; font-size:12px; line-height:1.4; }
${L} .hx-dl-stay, ${L} .hx-daily-guest > span:nth-of-type(2) { flex:1.4 1 0; font-size:12px; line-height:1.4; }
${L} .hx-daily-guest > .hx-daily-note { display:none; }
${L} .hx-dl-status, ${L} .hx-daily-status { flex:0 0 96px; text-align:center; }
${L} .hx-daily-status { padding:3px 8px; font-size:11.5px; }
${L} .hx-dl-act { flex:0 0 112px; }
${L} .hx-daily-row > .hx-btn { display:none; }
${L} .hx-daily-row > .hx-btn.atlas { display:inline-flex; align-items:center; justify-content:center; flex:0 0 112px; min-height:34px; padding:4px 10px; font-size:12px; }
${L} .hx-daily-row::after { content:''; flex:0 0 112px; }
${L} .hx-daily-row:has(> .hx-btn.atlas)::after { display:none; }
@media (max-width:640px) {
  ${L} .hx-dl-head { display:none; }
  ${L} .hx-daily-row { flex-wrap:wrap; gap:4px 10px; padding-block:10px; }
  ${L} .hx-daily-room { flex:0 0 auto; font-weight:700; }
  ${L} .hx-daily-guest b { flex:1 1 0; }
  ${L} .hx-daily-status { flex:0 0 auto; }
  ${L} .hx-daily-guest > span:nth-of-type(1), ${L} .hx-daily-guest > span:nth-of-type(2) { flex:1 1 100%; white-space:normal; }
  ${L} .hx-daily-row > .hx-btn.atlas { flex:1 1 100%; min-height:44px; }
  ${L} .hx-daily-row::after { display:none; }
}
`;
  function ensureCss() {
    if (document.getElementById('hx-journal-css')) return;
    const st = document.createElement('style');
    st.id = 'hx-journal-css';
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  function apply(sec) {
    const S = STR[lang()];
    const headCopy = sec.querySelector('.hx-daily-head > div');
    if (!headCopy) return;
    let seg = sec.querySelector('[data-hx-journal-mode]');
    if (!seg) {
      seg = document.createElement('div');
      seg.className = 'hx-journal-mode';
      seg.setAttribute('data-hx-journal-mode', '');
      seg.setAttribute('data-lens-demo', '');
      seg.setAttribute('role', 'group');
      seg.setAttribute('aria-label', S.aria);
      ['list', 'cards'].forEach((m) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.mode = m;
        b.setAttribute('data-lens-item', '');
        b.textContent = S[m];
        seg.appendChild(b);
      });
      headCopy.appendChild(seg);
    }
    seg.querySelectorAll('button').forEach((b) => {
      const on = b.dataset.mode === mode;
      if (b.classList.contains('on') !== on) b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const list = sec.querySelector('.hx-daily-list');
    const head = list && list.querySelector('[data-hx-list-head]');
    const rows = list ? list.querySelectorAll('.hx-daily-row').length : 0;
    if (mode !== 'list') {
      sec.removeAttribute('data-hx-list');
      if (head) head.remove();
      return;
    }
    if (!sec.hasAttribute('data-hx-list')) sec.setAttribute('data-hx-list', '');
    if (!list) return;
    if (!rows) { if (head) head.remove(); return; }
    if (!head) {
      const h = document.createElement('div');
      h.className = 'hx-dl-head';
      h.setAttribute('data-hx-list-head', '');
      h.setAttribute('aria-hidden', 'true');
      [['room', 'hx-dl-room'], ['guest', 'hx-dl-guest'], ['file', 'hx-dl-file'], ['stay', 'hx-dl-stay'], ['status', 'hx-dl-status'], [null, 'hx-dl-act']].forEach(([k, cls]) => {
        const s = document.createElement('span');
        s.className = cls;
        s.textContent = k ? S[k] : '';
        h.appendChild(s);
      });
      list.insertBefore(h, list.firstChild);
    }
  }
  function applyAll() {
    ensureCss();
    document.querySelectorAll('.hx-daily').forEach(apply);
  }

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!t.closest) return;
    const pick = t.closest('[data-hx-journal-mode] button');
    if (pick) {
      if (pick.dataset.mode !== mode) { mode = pick.dataset.mode; write(mode); applyAll(); }
      return;
    }
    /* En liste, la ligne entière ouvre le dossier ; un bouton garde son geste. */
    const row = t.closest(L + ' .hx-daily-row');
    if (!row || t.closest('button, a, input, select, label')) return;
    const open = row.querySelector('[data-action="hx-stay-edit"]');
    if (open) open.click();
  });

  const touchesJournal = (r) => {
    const t = r.target;
    if (t.nodeType !== 1) return false;
    if (t.closest && (t.closest('[data-hx-journal-mode]') || t.closest('[data-hx-list-head]'))) return false;
    if (t.closest && t.closest('.hx-daily')) return true;
    return [...r.addedNodes].some((n) => n.nodeType === 1 && (n.matches('.hx-daily') || !!n.querySelector('.hx-daily')));
  };
  new MutationObserver((records) => { if (records.some(touchesJournal)) applyAll(); })
    .observe(document.documentElement, { childList: true, subtree: true });
  applyAll();
})();
