/* Kiwi · Catégories (boutique, maison) · la page du tableau de bord.
 *
 * Seulement l'affichage. Les gestes restent ceux de pages-pro-boutique.js,
 * appelés par leurs data-action : bqx-cat-new, bqx-cat-rename, bqx-cat-color,
 * bqx-cat-del (qui demande où déplacer les produits). Ce fichier rend des
 * cartes, une recherche réelle (l'ancienne barre n'était qu'un texte) et UNE
 * pastille de couleur par catégorie : la palette ne s'ouvre qu'au clic, au
 * lieu de six points répétés sur chaque ligne.
 *
 * Kiwi.categoriesView.body(ctx) rend le HTML, .wire(root) branche
 * la recherche et la palette. pages-pro-boutique.js retombe sur une liste
 * simple si ce fichier n'est pas chargé. */
(() => {
  'use strict';
  if (!window.Kiwi || window.Kiwi.categoriesView) return;

  const W = {
    fr: { search: 'Rechercher une catégorie', add: 'Nouvelle catégorie', 
      products: (n) => `${n} produit${n > 1 ? 's' : ''}`, share: (p) => `${p} %`,
      none: 'Sans catégorie', noneSub: 'Rangez-les depuis la fiche du produit.', color: 'Couleur', changeColor: 'Changer la couleur de',
      rename: 'Renommer', del: 'Supprimer', empty: 'Aucune catégorie', emptySub: 'Créez votre premier rayon : il apparaît aussitôt en caisse.',
      noMatch: 'Aucune catégorie ne porte ce nom.' },
    en: { search: 'Search a category', add: 'New category', 
      products: (n) => `${n} product${n === 1 ? '' : 's'}`, share: (p) => `${p}%`,
      none: 'Uncategorised', noneSub: 'File them from the product sheet.', color: 'Colour', changeColor: 'Change the colour of',
      rename: 'Rename', del: 'Delete', empty: 'No categories', emptySub: 'Create your first section: it shows on the till right away.',
      noMatch: 'No category has this name.' },
    ar: { search: 'ابحث عن فئة', add: 'فئة جديدة', 
      products: (n) => (n === 1 ? 'منتج واحد' : n === 2 ? 'منتجان' : `${n} ${n > 10 ? 'منتجًا' : 'منتجات'}`), share: (p) => `${p}%`,
      none: 'بدون فئة', noneSub: 'رتّبها من بطاقة المنتج.', color: 'اللون', changeColor: 'تغيير لون',
      rename: 'إعادة تسمية', del: 'حذف', empty: 'لا توجد فئات', emptySub: 'أنشئ أول قسم لك: يظهر فورًا في الصندوق.',
      noMatch: 'لا توجد فئة بهذا الاسم.' },
  };
  const lang = () => { const l = (window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang()) || 'fr'; return W[l] ? l : 'fr'; };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ic = (name, px) => (window.KiwiIcon ? window.KiwiIcon.svg(name, px || 18) : '');
  /* Une couleur claire (menthe, safran) porte une lettre sombre. */
  const light = (hex) => { const h = String(hex || '').replace('#', ''); if (h.length !== 6) return false; const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16); return (0.299 * r + 0.587 * g + 0.114 * b) > 150; };
  const initial = (name) => { const ch = Array.from(String(name || '').trim())[0] || '·'; return ch.toLocaleUpperCase(); };
  let query = '';

  let cssDone = false;
  function css() {
    if (cssDone || typeof document === 'undefined') return;
    cssDone = true;
    const style = document.createElement('style');
    style.id = 'kiwi-boutique-categories-css';
    style.textContent = `
.bqcv-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 16px; }
.kpg .bqcv-grid > .bqcv-card.kpg-card { position: relative; display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 14px; padding: 16px; margin: 0; }
.bqcv-card:hover { border-color: color-mix(in srgb, var(--c, var(--atlas)) 45%, var(--n-200)); }
.bqcv-pick { display: inline-flex; }
.bqcv-tile { position: relative; width: 40px; height: 40px; border: 0; border-radius: 12px; background: var(--c, var(--atlas)); color: #F7F5F0; font: 600 16px var(--sans); cursor: pointer; display: grid; place-items: center; }
.bqcv-tile.is-light { color: #053B2C; }
.bqcv-tile:focus-visible, .bqcv-sw:focus-visible { outline: 2px solid var(--atlas); outline-offset: 2px; }
.bqcv-main { min-width: 0; }
.bqcv-main h3 { margin: 0; font: 500 14px/1.25 var(--sans); color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bqcv-main p { margin: 3px 0 0; font-size: 13px; color: var(--n-500); font-variant-numeric: tabular-nums; }
.bqcv-meter { height: 4px; margin-top: 9px; border-radius: 99px; background: var(--n-100); overflow: hidden; }
.bqcv-meter i { display: block; height: 100%; border-radius: inherit; background: var(--c, var(--atlas)); }
.bqcv-acts { display: flex; gap: 4px; align-self: start; }
.bqcv-pal { position: absolute; z-index: 5; top: calc(100% - 8px); inset-inline-start: 12px; display: flex; gap: 8px; align-items: center; padding: 10px 12px; border: 1px solid var(--n-200); border-radius: 12px; background: var(--vx-overlay-bg, var(--surface)); backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px); }
.bqcv-pal[hidden] { display: none; }
.bqcv-pal span { font-size: 12px; font-weight: 500; color: var(--n-500); margin-inline-end: 2px; }
.bqcv-sw { width: 26px; height: 26px; border: 0; border-radius: 9px; background: var(--s); cursor: pointer; display: grid; place-items: center; color: #F7F5F0; }
.bqcv-sw.is-light { color: #053B2C; }
.bqcv-sw svg { width: 15px; height: 15px; }
.bqcv-sw[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--s); }
.kpg .bqcv-grid > .bqcv-card.is-none { border-style: dashed; background: transparent; grid-template-columns: auto minmax(0, 1fr); }
.bqcv-card.is-none .bqcv-tile { background: var(--n-100); color: var(--n-500); cursor: default; }
.bqcv-nomatch { margin: 0; font-size: 14px; color: var(--n-500); }
.bqcv-note { display: flex; gap: 10px; align-items: flex-start; margin: 16px 0 0; font-size: 13px; line-height: 1.5; color: var(--n-600); }
.bqcv-note svg { width: 18px; height: 18px; flex: none; color: var(--atlas); margin-top: 1px; }
`;
    document.head.appendChild(style);
  }

  /* ctx: { cats: [{ id, name, color, count }], products, uncategorised,
            tags: [{ id, hex, name }], tagName(tag), hint } */
  function body(ctx) {
    css();
    const t = W[lang()];
    const tags = ctx.tags || [];
    const hexOf = (id) => (tags.find((x) => x.id === id) || tags[0] || { hex: '#0B6E4F' }).hex;
    const total = Math.max(1, +ctx.products || 0);
    const cards = (ctx.cats || []).map((c) => {
      const hex = hexOf(c.color);
      const pct = Math.round(((+c.count || 0) / total) * 100);
      const pal = tags.map((g) => `<button type="button" class="bqcv-sw${light(g.hex) ? ' is-light' : ''}" style="--s:${g.hex}" data-action="bqx-cat-color" data-arg="${esc(c.id)}::${esc(g.id)}" aria-pressed="${g.id === c.color}" title="${esc(ctx.tagName ? ctx.tagName(g) : g.name)}" aria-label="${esc(ctx.tagName ? ctx.tagName(g) : g.name)}">${g.id === c.color ? ic('check', 15) : ''}</button>`).join('');
      return `<article class="bqcv-card kpg-card" style="--c:${hex}" data-bqcv-card data-name="${esc(String(c.name + ' ' + (c.words || '')).toLocaleLowerCase())}">
        <span class="kpg-chips bqcv-pick"><button type="button" class="bqcv-tile${light(hex) ? ' is-light' : ''}" data-bqcv-color aria-expanded="false" aria-label="${esc(t.changeColor + ' ' + c.name)}">${esc(initial(c.name))}</button></span>
        <div class="bqcv-main"><h3>${esc(c.name)}</h3><p>${esc(t.products(+c.count || 0))}${ctx.products ? ` · ${esc(t.share(pct))}` : ''}</p><div class="bqcv-meter" aria-hidden="true" title=""><i style="width:${Math.min(100, pct)}%"></i></div></div>
        <div class="bqcv-acts">
          <button type="button" class="kb-icon sm" data-action="bqx-cat-rename" data-arg="${esc(c.id)}" title="${esc(t.rename)}" aria-label="${esc(t.rename + ' ' + c.name)}">${ic('edit')}</button>
          <button type="button" data-activation=write class="kb-icon sm" data-action="bqx-cat-del" data-arg="${esc(c.id)}" title="${esc(t.del)}" aria-label="${esc(t.del + ' ' + c.name)}">${ic('delete')}</button>
        </div>
        <div class="bqcv-pal" data-bqcv-pal hidden><span>${esc(t.color)}</span>${pal}</div>${c.under || ''}
      </article>`;
    }).join('');
    const none = ctx.uncategorised ? `<article class="bqcv-card kpg-card is-none" data-bqcv-card data-name="${esc(t.none.toLocaleLowerCase())}">
        <span class="bqcv-tile" aria-hidden="true">${ic('category', 20)}</span>
        <div class="bqcv-main"><h3>${esc(t.none)}</h3><p>${esc(t.products(ctx.uncategorised))} · ${esc(t.noneSub)}</p></div>
      </article>` : '';
    const add = `<button type="button" data-activation=write class="kb atlas" data-action="bqx-cat-new">${ic('add')}<span>${esc(t.add)}</span></button>`;
    const has = (ctx.cats || []).length;
    const grid = has ? cards + none
      : `<div class="kx-empty" style="grid-column:1/-1"><span class="ico">${ic('category', 22)}</span><h3>${esc(t.empty)}</h3><p>${esc(t.emptySub)}</p>${add}</div>${none}`;
    return `<div class="bqcv" data-bqcv>
      ${ctx.kpis || ''}
      <div class="bqcv-content" data-zone="content">
      ${has > 3 ? `<div class="kpg-toolbar"><label class="kpg-search">${ic('search')}<input type="search" data-bqcv-q value="${esc(query)}" placeholder="${esc(t.search)}" aria-label="${esc(t.search)}" autocomplete="off" /></label></div>` : ''}
      <div class="bqcv-grid" data-bqcv-grid>${grid}</div>
      <p class="bqcv-nomatch" data-bqcv-nomatch hidden>${esc(t.noMatch)}</p>
      ${ctx.hint ? `<p class="bqcv-note">${ic('info')}<span>${esc(ctx.hint)}</span></p>` : ''}
      </div>
    </div>`;
  }

  function wire(root) {
    const host = root && root.querySelector ? root.querySelector('[data-bqcv]') : null;
    if (!host) return;
    const q = host.querySelector('[data-bqcv-q]');
    const filter = () => {
      const v = String(query || '').trim().toLocaleLowerCase();
      let shown = 0;
      host.querySelectorAll('[data-bqcv-card]').forEach((c) => { const on = !v || (c.getAttribute('data-name') || '').includes(v); c.hidden = !on; if (on) shown++; });
            const nm = host.querySelector('[data-bqcv-nomatch]'); if (nm) nm.hidden = !(v && !shown);
    };
    if (q) q.addEventListener('input', () => { query = q.value; filter(); });
    else query = '';
    filter();
    const close = (except) => host.querySelectorAll('[data-bqcv-pal]').forEach((p) => { if (p === except) return; p.hidden = true; const b = p.parentElement.querySelector('[data-bqcv-color]'); if (b) b.setAttribute('aria-expanded', 'false'); });
    host.querySelectorAll('[data-bqcv-color]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const pal = b.parentElement.querySelector('[data-bqcv-pal]');
      if (!pal) return;
      close(pal);
      pal.hidden = !pal.hidden;
      b.setAttribute('aria-expanded', pal.hidden ? 'false' : 'true');
      if (!pal.hidden) { const cur = pal.querySelector('[aria-pressed="true"]') || pal.querySelector('.bqcv-sw'); if (cur) cur.focus(); }
    }));
    host.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    const outside = (e) => { if (!host.isConnected) { document.removeEventListener('click', outside, true); return; } if (!e.target.closest || !e.target.closest('[data-bqcv-pal], [data-bqcv-color]')) close(); };
    document.addEventListener('click', outside, true);
  }

  window.Kiwi.categoriesView = { body, wire };
})();
