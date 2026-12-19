/* assets/admin/console-palette.js · « Rechercher ou agir » (⌘K) de la console.
   L'espace de travail envoie la liste (établissements, pages, gestes) dans un évènement ; la
   palette filtre, se parcourt au clavier et rappelle l'entrée choisie. Elle ne connaît ni les
   clients ni les pages. La recherche ignore les accents et lit aussi le contact, la ville et la clé. */
(function(){
  'use strict';
  var box = null, input, list, items = [], shown = [], at = 0, words = {};
  function plain(s){ return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function el(tag, cls, text){ var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function match(){
    var q = plain(input.value).split(/\s+/).filter(Boolean);
    shown = items.filter(function(i){ return q.length ? q.every(function(w){ return i.plain.indexOf(w) >= 0; }) : i.first; });
    if (q.length) shown.sort(function(a, b){ return (plain(b.label).indexOf(q[0]) === 0) - (plain(a.label).indexOf(q[0]) === 0); });
    shown = shown.slice(0, 40); at = 0; paint();
  }
  function paint(){
    list.textContent = '';
    if (!shown.length) list.appendChild(el('p', 'pal-none', words.none));
    var group = '';
    shown.forEach(function(i, n){
      if (i.group !== group) { group = i.group; list.appendChild(el('p', 'pal-group', group)); }
      var row = el('div', 'pal-item' + (n === at ? ' on' : '')); row.id = 'pal-' + n; row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(n === at));
      var name = el('bdi', 'pal-label', i.label); row.appendChild(name);
      if (i.sub) row.appendChild(el('bdi', 'pal-sub', i.sub));
      if (i.alt) { var alt = el('span', 'pal-alt', i.altLabel); alt.addEventListener('click', function(e){ e.stopPropagation(); close(); i.alt(); }); row.appendChild(alt); }
      row.addEventListener('click', function(){ run(i); });
      row.addEventListener('mousemove', function(){ if (at !== n) { at = n; mark(); } });
      list.appendChild(row);
    });
    mark();
  }
  function mark(){
    Array.prototype.forEach.call(list.querySelectorAll('.pal-item'), function(r, n){ r.classList.toggle('on', n === at); r.setAttribute('aria-selected', String(n === at)); });
    input.setAttribute('aria-activedescendant', shown.length ? 'pal-' + at : '');
  }
  function close(){ if (box && box.open) box.close(); }
  function run(i, alt){ close(); if (i) (alt && i.alt || i.run)(); }
  function move(d){ if (!shown.length) return; at = (at + d + shown.length) % shown.length; mark(); var r = document.getElementById('pal-' + at); if (r) r.scrollIntoView({ block:'nearest' }); }
  function build(){
    box = el('dialog', 'op-palette'); box.id = 'op-palette';
    input = el('input'); input.id = 'op-palette-q'; input.type = 'text'; input.autocomplete = 'off'; input.spellcheck = false;
    input.setAttribute('role', 'combobox'); input.setAttribute('aria-expanded', 'true'); input.setAttribute('aria-controls', 'op-palette-list');
    list = el('div', 'pal-list'); list.id = 'op-palette-list'; list.setAttribute('role', 'listbox');
    box.appendChild(input); box.appendChild(list); document.body.appendChild(box);
    input.addEventListener('input', match);
    input.addEventListener('keydown', function(e){
      if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
      else if (e.key === 'Enter') { e.preventDefault(); if (shown[at]) run(shown[at], e.metaKey || e.ctrlKey); }
    });
    box.addEventListener('click', function(e){ if (e.target === box) close(); });
  }
  window.addEventListener('kiwi:operator-palette', function(e){
    if (!box) build();
    if (box.open) return close();
    words = e.detail.words; items = e.detail.items.map(function(i){ return Object.assign({ plain:plain([i.label, i.sub, i.more].join(' ')) }, i); });
    input.value = ''; input.placeholder = words.placeholder; input.setAttribute('aria-label', words.placeholder); list.setAttribute('aria-label', words.placeholder);
    box.showModal(); match(); input.focus();
  });
})();
