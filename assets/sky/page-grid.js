/* Kiwi · the catalogue as a sheet of figures, under the living sky.
 * The sheet itself (assets/pages-pro/catalog-bulk/grid.js) is a machine: two thousand articles, only the lines on
 * screen exist, Excel pastes into it, Ctrl Z takes back. The very same machine is moved into the new page and dressed
 * anew (pages.css); its tools, its counts and its « Enregistrer » are read from today's page and drawn here. */
(function () {
  'use strict';
  const L = window.KiwiSkyLive; if (!L) return; const { $, $$, T, own, act, track, field } = L.api, esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const D = () => window.KiwiSkyDrawing, kept = new WeakMap(), fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe'); let n = 0;
  const machine = (e) => { let m = kept.get(e); if (!m) { const g = $('[data-cgp-grid]>.cbg', e); if (g) kept.set(e, m = { g, id: 'g' + ++n }); } return m; };
  const plain = (b) => { const a = act(b); a.ic = ''; return a; };

  L.kind('[data-cgp]', (e, a) => {
    const seen = (b) => b && !b.hidden && !b.closest('[hidden]'), all = (s) => $$(s, e).filter(seen), back = $('[data-action=cg-back]', e), empty = $('[data-cgp-empty]', e), top = { k: 'top', L: all('.cgp-bar [data-action]:not([data-action=cg-back],[data-action=cg-filter])').reverse().map((b, i, A) => ({ ...plain(b), k: i === A.length - 1 || undefined })) };
    const first = { ...act(back), k: 'back', first: true }; if (seen(empty)) return [top, first, ...a.blocks([empty])];
    const m = machine(e); if (!m) return [top, first]; const sel = $('[data-cgp-sel]', e), st = $('[data-cgp-st]', e), err = $('[data-cgp-err]', e), save = $('[data-cgp-save]', e), undo = $('[data-cgp-undo]', e), live = !save.disabled || /…$/.test(T(save)), q = field($('[data-cgp-q]', e)); q.k = 'find';
    return [top, first, track($('[data-cgp-seg]', e)), field($('[data-cgp-cat]', e)), q, { k: 'sheet', id2: m.id, m, keys: $('.cgp-keys', e).innerHTML, err: seen(err) ? T(err) : '', pick: seen(sel) ? { t: T($('.t', sel)), L: $$('button', sel).map((b, i) => ({ ...plain(b), k: undefined, first: !i })) } : null, save: live || seen(undo) ? { t: live ? st.innerHTML.replace(/\s·\s/g, ', ') : '', L: [seen(undo) && plain(undo), live && plain($('[data-cgp-discard]', e)), live && { ...plain(save), k: true }].filter(Boolean) } : null }];
  }, {
    back: (b) => D().AL([{ ...b, k: undefined, ic: window.KiwiSkyForm.mi('arrow_back') }]),
    sheet: (b) => { const S = D(), bar = (x, c) => (x ? `<div class="${c}" data-key="${c}" role="status">${x.t ? `<p>${x.t}</p>` : ''}${x.L.map((q) => S.AL([q])).join('')}</div>` : ''); return `<div class="pg-gr" data-key="${b.id2}" data-alive></div><p class="pg-gk">${b.keys}</p><div class="pg-gf">${b.err ? `<p class="er" data-key="er" role="alert">${esc(b.err)}</p>` : ''}${bar(b.pick && { ...b.pick, t: esc(b.pick.t) }, 'pk')}${bar(b.save, 'sv')}</div>`; }
  });

  /* the machine takes its place, once, and is given the room there is */
  const put = (box) => { const h = $('.pg-gr', box), M = L.model, b = h && M && M.L.find((x) => x.k === 'sheet'); if (!b) return; const g = b.m.g; if (g.parentElement !== h) { h.replaceChildren(g); wire(h, g); size(h); if (matchMedia('(hover:hover)').matches && !document.querySelector('.pp')) g.focus({ preventScroll: true }); } };
  function size(h) { const s = $('.cbg-scroll', h); if (!s) return; const y = h.getBoundingClientRect().top, one = window.KiwiBulkGrid.ROW_H, head = $('.cbg-head', h).offsetHeight, room = Math.max(340, innerHeight - Math.min(y, innerHeight * .46) - 74); /* whole lines only: none is cut in two */ h.style.setProperty('--gh', head + Math.floor((room - head) / one) * one + 'px'); /* and whole columns: the last stop is a stop like the others */ const W = $$('.cbg-h', h).map((q) => q.offsetWidth), pin = W[0] + W[1], left = W.slice(2).reduce((a, b) => a + b, 0) - (s.clientWidth - pin); let at = 0; for (const w of W.slice(2)) { if (at >= left) break; at += w; } h.style.setProperty('--gp', pin + 'px'); h.style.setProperty('--gt', left > 0 ? at - left + 'px' : '0px'); s.dispatchEvent(new Event('scroll')); }
  document.addEventListener('kw:drawn', (e) => put(e.target)); addEventListener('resize', () => { const h = $('.pg-gr'); if (h) size(h); });

  /* a cell that takes one name of a list: the names, under it, in the page's own hand */
  function wire(h, g) {
    if (g._sky) return; g._sky = 1; let box = null, inp = null, all = []; const shut = () => { if (box) box.remove(); box = inp = null; }, at = () => (box ? $$('button', box) : []);
    const fill = () => { const q = fold(inp.value.trim()), hit = all.filter((t) => !q || fold(t) !== q && fold(t).split(/\s+/).some((x) => x.startsWith(q)) || all.includes(inp.value)); if (!hit.length) { if (box) box.remove(); box = null; return; } if (!box) { box = document.createElement('div'); box.className = 'pg-gs'; box.setAttribute('role', 'listbox'); h.append(box); box.addEventListener('pointerdown', (e) => { const b = e.target.closest('button'); if (!b) return; e.preventDefault(); take(b); }); } box.innerHTML = hit.map((t) => `<button type="button" role="option" tabindex="-1" class="${t === inp.value ? 'on' : ''}">${esc(t)}</button>`).join('');
      const a = inp.getBoundingClientRect(), b = h.getBoundingClientRect(), up = a.bottom + box.offsetHeight + 12 > Math.min(innerHeight, b.bottom + 60); box.style.insetInlineStart = (document.documentElement.dir === 'rtl' ? b.right - a.right : a.left - b.left) + 'px'; box.style.top = (up ? a.top - b.top - box.offsetHeight - 6 : a.bottom - b.top + 6) + 'px'; box.style.minWidth = a.width + 'px'; };
    const take = (b) => { const i = inp; i.value = b.textContent; shut(); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); };
    g.addEventListener('focusin', (e) => { const l = e.target.getAttribute && e.target.getAttribute('list'), d = l && document.getElementById(l); if (!d) return; inp = e.target; all = [...d.options].map((o) => o.value).filter(Boolean); inp.removeAttribute('list'); inp.autocomplete = 'off'; fill(); });
    g.addEventListener('focusout', (e) => { if (e.target === inp) shut(); }); g.addEventListener('input', (e) => { if (e.target === inp) fill(); });
    g.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && /^s$/i.test(e.key)) { const b = $('[data-cgp] [data-cgp-save]'); e.preventDefault(); if (b && !b.disabled) b.click(); return; } if (!box || e.target !== inp) return; const B = at(), i = B.findIndex((q) => q.matches('.on'));
      if (/^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); e.stopPropagation(); if (i >= 0) B[i].classList.remove('on'); const z = B[(i + (e.key === 'ArrowDown' ? 1 : -1) + (i < 0 && e.key === 'ArrowUp' ? 1 : 0) + B.length) % B.length]; z.classList.add('on'); z.scrollIntoView({ block: 'nearest' }); } else if (/^(Enter|Tab)$/.test(e.key) && i >= 0) { inp.value = B[i].textContent; shut(); } else if (e.key === 'Escape') shut();
    }, true);
    /* under a finger there is no double click: the cell one is on, touched again, is written in */
    let hand = '', again = false; g.addEventListener('pointerdown', (e) => { hand = e.pointerType; }, true); g.addEventListener('mousedown', (e) => { const c = e.target.closest('[data-r]'); again = hand === 'touch' && !!c && c.matches('.act') && !e.target.matches('input'); }, true);
    g.addEventListener('mouseup', () => { const c = again && $('.cbg-c.act', g); again = false; if (c) c.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
    $('.cbg-scroll', g).addEventListener('scroll', () => { const s = g.firstElementChild; g.classList.toggle('mx', s.scrollWidth - s.clientWidth - Math.abs(s.scrollLeft) > 4); if (box) shut(); }, { passive: true });
  }
})();
