/* Shared, display-only catalog chrome. Models and normal product handlers stay authoritative. */
(() => {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const text = (key, fr) => window.KiwiI18n?.T?.[window.KiwiI18n.getLang()]?.['catalog.' + key] || fr;
  const label = (key, fr) => `<span data-i18n="catalog.${key}">${esc(text(key, fr))}</span>`;
  const icon = name => `<img class="catalog-icon" draggable="false" src="assets/icons/material/${name}.svg" alt="" aria-hidden="true"/>`;
  /* Les rangées : celles du gabarit de page (data-kpg-lens) et les dernières rangées privées du menu. */
  const rowSelectors = '.mi-pill-row,.mi-subchips,[data-kpg-lens]';
  function capture(root) {
    return [...root.querySelectorAll(rowSelectors)].map(row => ({ left:row.scrollLeft, active:row.querySelector('.on')?.textContent }));
  }
  let railSeq = 0;
  function settle(root, previous = []) {
    if (!root) return;
    root.querySelectorAll(rowSelectors).forEach((row, i) => {
      /* Une rangée du gabarit a déjà son allure et sa lentille : ici on ne lui donne que le clavier des onglets et la mémoire du défilement. */
      const shared = row.matches('[data-kpg-lens]');
      const buttons=[...row.querySelectorAll(':scope > button')];
      if (!shared) { row.classList.add('catalog-rail'); row.dataset.lensDemo = ''; }
      if (!shared || row.classList.contains('kpg-tabs')) row.setAttribute('role', 'tablist');
      const option = button => shared ? button.matches('.kpg-tabs > [data-kpg-item]') : button.dataset.lensItem!==undefined;
      buttons.forEach(button => {
        button.type='button';
        if (!shared && !/(?:add|manage|rename|delete|classify)/.test(button.dataset.action || '')) {
          button.dataset.lensItem='';button.setAttribute('role','tab');
          button.setAttribute('aria-selected', String(button.classList.contains('on')));
        }
      });
      /* WAI-ARIA tabs: one tab stop (the selected tab, else the first), the others
         reached by the arrow keys below, and every tab tied to the panel it controls
         (the element that follows the rail) and back through aria-labelledby. */
      const tabsOf=buttons.filter(option);
      const selected=tabsOf.find(b=>b.classList.contains('on'))||tabsOf[0];
      const next=row.nextElementSibling;
      const panel=tabsOf.length && next && !next.matches(rowSelectors) ? next : null;
      if(panel && !panel.id) panel.id='catalog-panel-'+(++railSeq);
      if(panel && !panel.getAttribute('role')) panel.setAttribute('role','tabpanel');
      tabsOf.forEach(b=>{
        if(!b.id) b.id='catalog-tab-'+(++railSeq);
        b.setAttribute('tabindex', b===selected?'0':'-1');
        if(panel) b.setAttribute('aria-controls', panel.id); else b.removeAttribute('aria-controls');
      });
      if(panel && selected && panel.getAttribute('role')==='tabpanel') panel.setAttribute('aria-labelledby', selected.id);
      /* Remettre un rail à 0 (où il est déjà) forçait une mise en page de tout
         l'écran à chaque rail : 95 ms par rail sous 600 articles (30 nov. 2026). */
      if(previous[i]?.left)row.scrollLeft=previous[i].left;
      const active=buttons.find(button=>button.classList.contains('on'));
      // Reveal a changed selection, not on every poll or ordinary scroll.
      if(active && active.textContent !== previous[i]?.active) {
        const r=row.getBoundingClientRect(), a=active.getBoundingClientRect();
        if(a.left<r.left+8)row.scrollLeft+=a.left-r.left-8;
        else if(a.right>r.right-8)row.scrollLeft+=a.right-r.right+8;
      }
      const edges=()=>{
        const r=row.getBoundingClientRect();const first=buttons[0]?.getBoundingClientRect(),last=buttons.at(-1)?.getBoundingClientRect();
        if(shared)return;
        row.classList.toggle('catalog-fade-left', !!first && Math.min(first.left,last.left)<r.left-1);
        row.classList.toggle('catalog-fade-right', !!last && Math.max(first.right,last.right)>r.right+1);
      };
      if(!row.dataset.catalogBound){row.dataset.catalogBound='1';row.addEventListener('scroll',edges,{passive:true});
        row.addEventListener('keydown',e=>{
          if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
          const tabs=buttons.filter(option);const at=tabs.indexOf(document.activeElement);if(at<0)return;
          const rtl=getComputedStyle(row).direction==='rtl';
          const n=e.key==='Home'?0:e.key==='End'?tabs.length-1:(at+(e.key==='ArrowRight'?(rtl?-1:1):(rtl?1:-1))+tabs.length)%tabs.length;
          e.preventDefault();tabs[n].click();
          const now=[...(root.querySelectorAll(rowSelectors)[i]?.querySelectorAll(shared?'[data-kpg-item]':'[data-lens-item]')||[])];
          now.forEach((b,k)=>b.setAttribute('tabindex',k===n?'0':'-1'));now[n]?.focus();
        });
      }
      requestAnimationFrame(edges);
    });
  }
  function replace(root, html) {
    if (!root || root.__catalogHTML===html) return false;
    const previous=capture(root), input=document.activeElement;
    const selector=['[data-stock-search-input]','[data-stock-waste-search]','[data-stock-count-search]','[data-rmw-search]'].find(s=>input?.matches(s))||null;
    const position=selector?input.selectionStart:null;
    root.innerHTML=html;root.__catalogHTML=html;settle(root,previous);
    if(selector){const next=root.querySelector(selector);next?.focus({preventScroll:true});try{next?.setSelectionRange(position,position);}catch(_){} }
    return true;
  }
  /* ── Les pièces du gabarit de page (docs/specs/page-template.md), écrites une seule fois
     pour les pages Stock, Menu et Marges. Aucune classe ni style propre : seulement le balisage partagé. */
  const ic = name => `<i data-icon="${name}" aria-hidden="true"></i>`;
  /* « 18 450 MAD » : le nombre, puis sa devise en petit. */
  const amount = value => {
    const m = /^([\s\S]*?)\s*(MAD|درهم|%)$/.exec(String(value ?? ''));
    return m && m[1] ? `${esc(m[1])}<wbr><span class="u">${esc(m[2])}</span>` : esc(value);
  };
  const badge = (tone, label) => `<span class="kpg-badge ${tone}">${esc(label)}</span>`;
  /* Une rangée d'options : items = [[valeur, libellé, html après le libellé]], data = nom du data-* lu par l'action. */
  const lens = (action, data, items, on, label, tabs) => `<div ${tabs ? 'class="kpg-tabs" data-zone="tabs" role="tablist"' : 'role="group"'} data-kpg-lens aria-label="${esc(label)}">${items.map(([id, name, extra]) =>
    `<button data-kpg-item class="${id === on ? 'on' : ''}" type="button" ${tabs ? `role="tab" aria-selected="${id === on}"` : `aria-pressed="${id === on}"`} data-action="${action}" data-${data}="${esc(id)}">${esc(name)}${extra || ''}</button>`).join('')}</div>`;
  const search = (attr, value, hint) => `<label class="kpg-search">${ic('search')}<input type="search" ${attr} value="${esc(value)}" placeholder="${esc(hint)}" aria-label="${esc(hint)}"></label>`;
  /* Les chiffres : [libellé, valeur (html), fait court (html), { warn, attrs }]. */
  const figures = list => `<div class="kx-kpi-strip${list.length === 2 || list.length === 3 ? ` cols-${list.length}` : ''}" data-zone="figures">${list.map(([l, v, d, o]) =>
    `<div class="kx-kpi${o?.warn ? ' warn' : ''}"><div class="l">${esc(l)}</div><div class="v"${o?.attrs ? ` ${o.attrs}` : ''}>${v}</div>${d ? `<div class="d">${d}</div>` : ''}</div>`).join('')}</div>`;
  const empty = (name, title, body, action) => `<div class="kx-empty"><div class="ico">${ic(name)}</div><h3>${esc(title)}</h3>${body ? `<p>${esc(body)}</p>` : ''}${action || ''}</div>`;
  /* Une carte : titre, petit fait à droite (texte ou html), contenu. */
  const card = (title, side, body, attrs) => `<section class="kpg-card"${attrs ? ` ${attrs}` : ''}>${title ? `<div class="kpg-card-head"><h2>${esc(title)}</h2>${side || ''}</div>` : ''}${body}</section>`;
  window.KiwiCatalogUI={text,label,icon,settle,capture,replace,ic,amount,badge,lens,search,figures,empty,card};
})();
