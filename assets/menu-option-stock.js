/* Ce que sort une option du stock (« Boisson : Coca-Cola » sort une canette,
 * « Supplément cheddar » 0,03 kg de cheddar).
 *
 * Le lien ne vit pas sur la carte : la carte est publique (page client, QR) et
 * un grammage est une fiche technique. Il vit dans le document privé des coûts,
 * comme les recettes, sous la clé `opt:<id du choix>` ; la caisse le lit déjà
 * et assets/inventory-consumption.js le décompte à chaque vente, multiplié par
 * la quantité du plat. L'article y a sa ligne d'ingrédient `optstock:<id>`,
 * au prix de l'unité de stock, tenue à jour quand le stock change : la fiche
 * se chiffre donc comme une recette, et assets/cost.js ajoute l'option au
 * coût matière du plat vendu.
 *
 * Ce module habille la fenêtre « Options » de la carte
 * (assets/menu-catalog/modifiers.js), qui annonce chaque rendu par l'événement
 * DOM `kiwi-menu-options-painted`. Sans stock ni document des coûts, rien ne
 * s'affiche et la fenêtre reste celle d'avant. */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;

  const STR = {
    none: { fr: 'Ne sort rien du stock', en: 'Takes nothing from stock', ar: 'ما كيخرّج والو من المخزون' },
    label: { fr: 'Sort du stock', en: 'Takes from stock', ar: 'كيخرّج من المخزون' },
    qty: { fr: 'Quantité par plat', en: 'Quantity per dish', ar: 'الكمية لكل طبق' },
  };
  const lang = () => {
    try { return window.KiwiI18n?.getLang?.() || 'fr'; } catch (_) { return 'fr'; }
  };
  const tr = (key) => STR[key][lang()] || STR[key].fr;
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clean = (v) => String(v == null ? '' : v).trim();
  const fine = (v) => Math.round(Math.max(0, Number(v) || 0) * 1000) / 1000;
  const venue = () => window.KiwiVenue?.getCurrentVenueData?.()?.id || window.KiwiVenue?.getVenue?.() || undefined;
  const ICON = '<svg viewBox="0 -960 960 960" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M200-80q-33 0-56.5-23.5T120-160v-451q-18-11-29-28.5T80-680v-120q0-33 23.5-56.5T160-880h640q33 0 56.5 23.5T880-800v120q0 23-11 40.5T840-611v451q0 33-23.5 56.5T760-80H200Zm0-520v440h560v-440H200Zm-40-80h640v-120H160v120Zm200 280h240v-80H360v80Zm120 20Z"/></svg>';

  function articles() {
    try {
      const rows = window.KiwiRestaurantStock?.rows?.() || [];
      return rows.filter((r) => r && r.id && clean(r.name))
        .map((r) => ({ id: String(r.id), name: clean(r.name), unit: clean(r.unit), cost: unitCost(r) }))
        .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    } catch (_) { return []; }
  }
  /* Le prix de l'unité de stock, ou null quand personne ne l'a saisi : un
   * zéro inventé donnerait une option gratuite et une marge trop belle. */
  function unitCost(row) {
    const raw = row.costPerUnit != null && String(row.costPerUnit).trim() !== '' ? row.costPerUnit : row.cost;
    const n = raw == null || String(raw).trim() === '' ? NaN : Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  const ingId = (stockId) => 'optstock:' + stockId;
  function ingredientRow(art) {
    return { id: ingId(art.id), name: art.name, unit: art.unit, useCost: art.cost, stockId: art.id, at: Date.now() };
  }
  function putIngredient(d, art) {
    d.ingredients = Array.isArray(d.ingredients) ? d.ingredients : [];
    const at = d.ingredients.findIndex((x) => x && String(x.id) === ingId(art.id));
    if (at >= 0) d.ingredients[at] = ingredientRow(art); else d.ingredients.push(ingredientRow(art));
  }
  function costDoc() {
    try { return window.KiwiCost?.doc?.() || null; } catch (_) { return null; }
  }
  function linkOf(choiceId) {
    const rec = costDoc()?.recipes?.['opt:' + choiceId];
    const line = rec && Array.isArray(rec.lines) ? rec.lines[0] : null;
    return line && line.stock ? { stock: String(line.stock), qty: +line.stockQty || +line.qty || 0, rec } : null;
  }

  /* Écrire le lien. Une quantité nulle ou aucun article retire la fiche,
   * comme une recette supprimée (pierre tombale comprise, pour que l'autre
   * appareil ne la ressuscite pas). */
  function save(ref, stockId, qty) {
    const K = window.KiwiCost;
    if (!K?.store?.update) return;
    const key = 'opt:' + ref.choiceId;
    const amount = fine(qty);
    if (!stockId || !(amount > 0)) {
      if (costDoc()?.recipes?.[key] && K.removeRecipe) K.removeRecipe(key, venue());
      return;
    }
    const art = articles().find((a) => a.id === stockId);
    K.store.update((d) => {
      d.recipes = d.recipes || {};
      const gone = d.removed && d.removed.recipes && +d.removed.recipes[key];
      d.recipes[key] = {
        status: 'complete', kind: 'option', name: ref.name, group: ref.groupId, groupName: ref.groupName, yield: 1,
        lines: [{ ing: ingId(stockId), qty: amount, stock: stockId, stockQty: amount, stockUnit: art ? art.unit : '' }],
        at: Math.max(Date.now(), gone ? gone + 1 : 0),
      };
      if (art) putIngredient(d, art);
      if (gone) delete d.removed.recipes[key];
      return d;
    }, venue());
  }

  /* Le nom du choix voyage avec la fiche : une commande venue du serveur ne
   * porte plus que « Groupe : Choix ». Renommer le choix renomme la fiche. */
  function syncNames(body) {
    const K = window.KiwiCost;
    if (!K?.store?.update) return;
    const stale = refs(body).filter((ref) => {
      const rec = costDoc()?.recipes?.['opt:' + ref.choiceId];
      return rec && (rec.name !== ref.name || rec.groupName !== ref.groupName);
    });
    if (!stale.length) return;
    K.store.update((d) => {
      stale.forEach((ref) => {
        const rec = d.recipes && d.recipes['opt:' + ref.choiceId];
        if (rec) Object.assign(rec, { name: ref.name, groupName: ref.groupName, at: Math.max(Date.now(), (+rec.at || 0) + 1) });
      });
      return d;
    }, venue());
  }

  /* Le prix d'un article change (réception, inventaire) : chaque fiche
   * d'option qui le sort suit, et une fiche d'avant le chiffrage (ligne
   * `stock:<id>`) passe à son ingrédient `optstock:`. Rien ne s'écrit quand
   * tout est déjà juste, ni pour un article que le stock ne montre pas
   * encore (pas chargé, ou retiré). */
  function refresh() {
    const K = window.KiwiCost, d = costDoc();
    if (!K?.store?.update || !d || !d.recipes) return;
    const byId = new Map(articles().map((a) => [a.id, a]));
    if (!byId.size) return;
    const ings = new Map((d.ingredients || []).filter(Boolean).map((x) => [String(x.id), x]));
    const stale = Object.keys(d.recipes).filter((k) => {
      const line = k.indexOf('opt:') === 0 && d.recipes[k] && Array.isArray(d.recipes[k].lines) ? d.recipes[k].lines[0] : null;
      const art = line && byId.get(String(line.stock || ''));
      if (!art) return false;
      const row = ings.get(ingId(art.id));
      return line.ing !== ingId(art.id) || !row || row.useCost !== art.cost || row.unit !== art.unit || row.name !== art.name;
    });
    if (!stale.length) return;
    K.store.update((doc) => {
      stale.forEach((k) => {
        const rec = doc.recipes && doc.recipes[k], line = rec && rec.lines && rec.lines[0];
        const art = line && byId.get(String(line.stock || ''));
        if (!art) return;
        line.ing = ingId(art.id);
        putIngredient(doc, art);
      });
      return doc;
    }, venue());
  }
  let refreshTimer = null;
  const refreshSoon = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(() => { try { refresh(); } catch (_) {} }, 600); };

  function refs(body) {
    return Array.from(body.querySelectorAll('.mx-og-ch[data-oc]')).map((row) => {
      const card = row.closest('[data-og]');
      return {
        row, choiceId: row.dataset.oc, groupId: card ? card.dataset.og : '',
        name: clean(row.querySelector('[data-oc-name]')?.value),
        groupName: clean(card?.querySelector('[data-og-name]')?.value),
      };
    }).filter((ref) => ref.choiceId);
  }

  function ensureStyle() {
    if (document.getElementById('kiwi-option-stock-style')) return;
    const style = document.createElement('style');
    style.id = 'kiwi-option-stock-style';
    style.textContent = `
      .mx-og-stock { display: flex; align-items: center; gap: 8px; margin: -2px 0 4px 56px; color: var(--n-500); font-size: 12px; }
      .mx-og-stock > svg { flex: 0 0 16px; }
      .mx-og-stock select { flex: 1 1 auto; min-width: 0; border: 1px solid var(--line); border-radius: 8px; padding: 5px 8px;
        font: inherit; font-size: 12.5px; color: var(--ink); background: var(--paper-soft); }
      .mx-og-stock input { width: 70px; border: 1px solid var(--line); border-radius: 8px; padding: 5px 8px; font: inherit;
        font-size: 12.5px; font-family: var(--mono); text-align: right; color: var(--ink); background: var(--paper-soft); }
      .mx-og-stock select:focus, .mx-og-stock input:focus { border-color: var(--atlas); background: var(--surface); outline: none; }
      .mx-og-stock .kiwi-select { flex: 1 1 auto; min-width: 0; }
      .mx-og-stock .kiwi-select .kiwi-select-trigger { min-height: 32px; padding: 4px 8px 4px 10px; border-radius: 8px;
        border-color: var(--line); background: var(--paper-soft); box-shadow: none; font-size: 12.5px; }
      .mx-og-stock .kiwi-select .kiwi-select-value-label { font-weight: 400; }
      .mx-og-stock .u { font-family: var(--mono); font-size: 11px; min-width: 28px; }
      .mx-og-stock input[hidden], .mx-og-stock .u[hidden] { display: none; }
      [dir="rtl"] .mx-og-stock { margin: -2px 56px 4px 0; }`;
    document.head.appendChild(style);
  }

  function decorate(body) {
    const list = articles();
    if (!list.length || !window.KiwiCost?.store) return;
    ensureStyle();
    refreshSoon();
    refs(body).forEach((ref) => {
      if (ref.row.nextElementSibling && ref.row.nextElementSibling.classList.contains('mx-og-stock')) return;
      const link = linkOf(ref.choiceId);
      const known = link && list.some((a) => a.id === link.stock);
      const options = list.map((a) => `<option value="${esc(a.id)}"${link && link.stock === a.id ? ' selected' : ''}>${esc(a.name)}</option>`).join('');
      const unit = link ? (list.find((a) => a.id === link.stock)?.unit || '') : '';
      const wrap = document.createElement('div');
      wrap.className = 'mx-og-stock';
      wrap.dataset.ocs = ref.choiceId;
      wrap.innerHTML = `${ICON}
        <select data-ocs-item aria-label="${esc(tr('label'))} · ${esc(ref.name)}">
          <option value="">${esc(tr('none'))}</option>${options}
          ${link && !known ? `<option value="${esc(link.stock)}" selected>${esc(link.stock)}</option>` : ''}
        </select>
        <input type="number" inputmode="decimal" min="0" step="any" data-ocs-qty value="${link ? esc(link.qty) : ''}"
               placeholder="1" aria-label="${esc(tr('qty'))} · ${esc(ref.name)}"${link ? '' : ' hidden'} />
        <span class="u"${link ? '' : ' hidden'}>${esc(unit)}</span>`;
      ref.row.after(wrap);
    });
    if (body.dataset.ocsWired) return;
    body.dataset.ocsWired = '1';
    const refFor = (wrap) => refs(body).find((r) => r.choiceId === wrap.dataset.ocs);
    const commit = (wrap) => {
      const ref = refFor(wrap); if (!ref) return;
      const item = wrap.querySelector('[data-ocs-item]').value;
      const qtyInput = wrap.querySelector('[data-ocs-qty]');
      const unit = wrap.querySelector('.u');
      if (item && !(+qtyInput.value > 0)) qtyInput.value = '1';
      qtyInput.hidden = !item; unit.hidden = !item;
      unit.textContent = item ? (articles().find((a) => a.id === item)?.unit || '') : '';
      save(ref, item, item ? qtyInput.value : 0);
    };
    let timer = null;
    body.addEventListener('change', (e) => {
      const wrap = e.target.closest('.mx-og-stock');
      if (wrap) { clearTimeout(timer); commit(wrap); }
    });
    body.addEventListener('input', (e) => {
      const wrap = e.target.closest('.mx-og-stock');
      if (wrap && e.target.matches('[data-ocs-qty]')) { clearTimeout(timer); timer = setTimeout(() => commit(wrap), 400); }
    });
    body.addEventListener('focusout', (e) => {
      if (e.target.matches('[data-oc-name], [data-og-name]')) setTimeout(() => syncNames(body), 450);
    });
  }

  try { window.KiwiStore?.subscribe?.('stock', refreshSoon); } catch (_) {}
  refreshSoon();

  document.addEventListener('kiwi-menu-options-painted', (e) => {
    try { if (e.target && e.target.querySelectorAll) decorate(e.target); } catch (_) {}
  });
})();

/* ═══════ UN CHOIX QUI EST UN ARTICLE DE LA CARTE ═══════════════════════════
 * Browse, 20 déc. 2026 : les boissons d'une option se vendent aussi seules.
 * Choisies dans la carte au lieu d'être réécrites, elles sortent à LEUR poste
 * (le bar), de LEUR stock, à LEUR coût, et disparaissent quand elles sont
 * épuisées. Le choix porte `itemId` (menu-catalog) ; ici :
 *   · `mount` : le bouton « Choisir dans la carte » et sa recherche, dans
 *     l'éditeur de groupe (assets/restaurant-menu-workspace.js) ;
 *   · `hint`  : ce que dit une ligne liée (poste, prix vendu seul) ;
 *   · `sync`  : la fiche `opt:<choix>` du document privé des coûts, qui nomme
 *     l'article. Tenue depuis la carte, jamais deux liens pour un choix. */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  const STR = {
    pick: { fr: 'Choisir dans la carte', en: 'Pick from the menu', ar: 'اختيار من القائمة' },
    write: { fr: 'Écrire un choix', en: 'Write a choice', ar: 'كتابة خيار' },
    search: { fr: 'Rechercher un article', en: 'Search an item', ar: 'البحث عن صنف' },
    none: { fr: 'Aucun article trouvé', en: 'No item found', ar: 'لم يتم العثور على أي صنف' },
    empty: { fr: 'La carte n’a pas encore d’article.', en: 'The menu has no item yet.', ar: 'لا توجد أصناف في القائمة بعد.' },
    other: { fr: 'Sans section', en: 'No section', ar: 'بدون قسم' },
    done: { fr: 'Terminé', en: 'Done', ar: 'تم' },
    count: { fr: '{n} dans ce groupe', en: '{n} in this group', ar: '{n} في هذه المجموعة' },
    alone: { fr: 'vendu seul {p}', en: 'sold alone at {p}', ar: 'يباع منفرداً بـ {p}' },
    off: { fr: 'épuisé, masqué à la commande', en: 'sold out, hidden when ordering', ar: 'نفد، مخفي عند الطلب' },
    help: { fr: 'Un article de la carte part à son poste et sort de son stock, comme vendu seul.', en: 'A menu item goes to its own station and leaves its own stock, as when sold alone.', ar: 'يُرسل صنف القائمة إلى محطته ويُخصم من مخزونه كما لو بيع منفرداً.' },
  };
  const lang = () => { try { return window.KiwiI18n?.getLang?.() || 'fr'; } catch (_) { return 'fr'; } };
  const tr = (k, p) => Object.entries(p || {}).reduce((s, [a, b]) => s.replace('{' + a + '}', b), STR[k][lang()] || STR[k].fr);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fold = (v) => String(v == null ? '' : v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const venue = () => window.KiwiVenue?.getCurrentVenueData?.()?.id || window.KiwiVenue?.getVenue?.() || undefined;
  const dish = (name) => { try { return window.KiwiMenuI18n ? window.KiwiMenuI18n.t(name, lang()) : name; } catch (_) { return name; } };
  const cash = (n) => { const v = +n || 0; return v.toLocaleString(lang() === 'en' ? 'en-GB' : 'fr-FR', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 }) + ' MAD'; };
  const svg = (d) => `<svg viewBox="0 -960 960 960" aria-hidden="true"><path d="${d}"/></svg>`;
  const ICON = {   // Material Symbols : menu_book, search, add, check, edit
    book: svg('M560-564v-68q33-14 67.5-21t72.5-7q26 0 51 4t49 10v64q-24-9-48.5-13.5T700-600q-38 0-73 9.5T560-564Zm0 220v-68q33-14 67.5-21t72.5-7q26 0 51 4t49 10v64q-24-9-48.5-13.5T700-380q-38 0-73 9t-67 27Zm0-110v-68q33-14 67.5-21t72.5-7q26 0 51 4t49 10v64q-24-9-48.5-13.5T700-490q-38 0-73 9.5T560-454ZM260-320q47 0 91.5 10.5T440-278v-394q-41-24-87-36t-93-12q-36 0-71.5 7T120-692v396q35-12 69.5-18t70.5-6Zm260 42q44-21 88.5-31.5T700-320q36 0 70.5 6t69.5 18v-396q-33-14-68.5-21t-71.5-7q-47 0-93 12t-87 36v394Zm-40 118q-48-38-104-59t-116-21q-42 0-82.5 11T100-198q-21 11-40.5-1T40-234v-482q0-11 5.5-21T62-752q46-24 96-36t102-12q58 0 113.5 15T480-740q51-30 106.5-45T700-800q52 0 102 12t96 36q11 5 16.5 15t5.5 21v482q0 23-19.5 35t-40.5 1q-37-20-77.5-31T700-240q-60 0-116 21t-104 59ZM280-494Z'),
    search: svg('M784-120 532-372q-30 24-69 38t-83 14q-109 0-184.5-75.5T120-580q0-109 75.5-184.5T380-840q109 0 184.5 75.5T640-580q0 44-14 83t-38 69l252 252-56 56ZM380-400q75 0 127.5-52.5T560-580q0-75-52.5-127.5T380-760q-75 0-127.5 52.5T200-580q0 75 52.5 127.5T380-400Z'),
    add: svg('M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z'),
    check: svg('M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z'),
    edit: svg('M200-200h57l391-391-57-57-391 391v57Zm-80 80v-170l528-527q12-11 26.5-17t30.5-6q16 0 31 6t26 18l55 56q12 11 17.5 26t5.5 30q0 16-5.5 30.5T817-647L290-120H120Zm640-584-56-56 56 56Zm-141 85-28-29 57 57-29-28Z'),
  };
  const menu = () => { const d = window.KiwiMenuStore?.data?.(venue()) || {}; return { items: d.items || [], cats: d.cats || [], stations: d.stations || [], opts: d.opts || [] }; };
  function stationName(item, d) {
    const cat = d.cats.find((c) => c && c.id === item.catId), kitchen = window.KiwiMenuStore?.kitchenId?.(venue());
    const s = d.stations.find((x) => x && x.id === (cat && cat.station)) || d.stations.find((x) => x && x.id === kitchen) || d.stations[0];
    return s ? s.name : '';
  }
  function hint(itemId) {
    const d = menu(), item = d.items.find((i) => i && i.id === itemId);
    if (!item) return '';
    const gone = item.archived || item.avail === false, station = stationName(item, d);
    return `<small class="rmw-og-link${gone ? ' is-off' : ''}">${ICON.book}<span>${esc([station, gone ? tr('off') : tr('alone', { p: cash(item.price) })].filter(Boolean).join(' · '))}</span></small>`;
  }

  function style() {
    if (document.getElementById('rmw-oi-css')) return;
    const s = document.createElement('style');
    s.id = 'rmw-oi-css';
    s.textContent = `
.rmw-og-row[data-item]:not([data-item=""]){align-items:start}
.rmw-og-name{display:grid;gap:5px;min-width:0}
.rmw-og-link{display:flex;align-items:center;gap:5px;min-width:0;padding-inline-start:2px;color:var(--atlas);font:500 11.5px var(--sans);line-height:1.3}
.rmw-og-link span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rmw-og-link svg{flex:none;width:14px;height:14px;fill:currentColor}
.rmw-og-link.is-off{color:var(--n-500)}
.rmw-og-adds{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.rmw-og-adds .rmw-rx-add{margin-top:0}
.rmw-og-adds .rmw-rx-add svg{width:18px;height:18px;fill:currentColor}
.rmw-og-adds .rmw-rx-add[data-choice-pick]{border-style:solid;border-color:color-mix(in srgb,var(--atlas) 34%,var(--n-200));background:color-mix(in srgb,var(--atlas) 9%,var(--rx-field))}
.rmw-og-adds .rmw-rx-add[aria-expanded="true"]{border-color:var(--atlas)}
.rmw-og .rmw-oi{margin-top:10px;scroll-margin-bottom:96px;border-radius:12px;box-shadow:none;background:var(--rx-card)}
.rmw-oi .rmw-formula-picker-search{display:flex;align-items:center;gap:10px;position:static;backdrop-filter:none;background:transparent}
body .rmw-oi .rmw-formula-picker-search:focus-within{border-color:var(--n-200)!important;box-shadow:none!important}
.rmw-oi .rmw-formula-picker-search label{flex:1 1 auto;min-width:0;height:40px;box-sizing:border-box;transition:border-color 140ms,box-shadow 140ms}
.rmw-oi .rmw-formula-picker-search label:focus-within{border-color:var(--atlas);box-shadow:0 0 0 3px color-mix(in srgb,var(--atlas) 16%,transparent)}
.rmw-oi input::-webkit-search-cancel-button{display:none}
.rmw-oi .rmw-formula-picker-search svg{flex:none;width:18px;height:18px;fill:currentColor}
.rmw-oi .rmw-formula-picker-search input{font-size:13.5px}
.rmw-oi-count{flex:none;color:var(--n-500);font-size:12px;font-variant-numeric:tabular-nums}
.rmw-oi .rmw-formula-picker-results{max-height:300px}
.rmw-oi .rmw-formula-picker-group-title{font:600 11px var(--sans);letter-spacing:0;text-transform:none}
.rmw-oi .rmw-formula-picker-price{font:500 12px var(--sans);font-variant-numeric:tabular-nums}
.rmw-oi .rmw-formula-picker-add svg{width:16px;height:16px;fill:currentColor}
.rmw-oi [aria-selected="true"]{background:color-mix(in srgb,var(--atlas) 8%,transparent)}
.rmw-oi [aria-selected="true"] .rmw-formula-picker-add{background:var(--atlas);color:var(--paper)}
.rmw-oi-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px;border-top:1px solid var(--n-200)}
.rmw-oi-foot p{margin:0;font-size:11.5px;line-height:1.4;color:var(--n-500)}
@media(max-width:620px){.rmw-oi-count{display:none}.rmw-og-row>.rmw-og-name{grid-area:name}.rmw-og-adds .rmw-rx-add{flex:1 1 100%;justify-content:center;min-height:44px}.rmw-oi .rmw-formula-picker-search input{font-size:16px}.rmw-oi .rmw-formula-picker-results{max-height:46dvh}.rmw-oi-foot{align-items:stretch;flex-direction:column}}
`;
    document.head.appendChild(s);
  }

  /* `addBtn` : « Ajouter un choix ». `wrap` : les lignes. `row(choix)` : leur HTML. */
  function mount({ addBtn, wrap, row, onAdd, skipItem }) {
    if (!addBtn || !wrap) return;
    style();
    const bar = document.createElement('div');
    bar.className = 'rmw-og-adds';
    addBtn.replaceWith(bar);
    const pickBtn = document.createElement('button');
    pickBtn.type = 'button'; pickBtn.className = 'rmw-rx-add'; pickBtn.setAttribute('data-choice-pick', '');
    pickBtn.setAttribute('data-activation', 'write'); pickBtn.setAttribute('aria-expanded', 'false');
    pickBtn.innerHTML = `${ICON.book}<span>${esc(tr('pick'))}</span>`;
    addBtn.innerHTML = `${ICON.edit}<span>${esc(tr('write'))}</span>`;
    bar.append(pickBtn, addBtn);
    const panel = document.createElement('div');
    panel.className = 'rmw-formula-picker rmw-oi'; panel.hidden = true;
    bar.after(panel);

    const rows = () => Array.from(wrap.querySelectorAll('[data-choice]'));
    const rowOf = (id) => rows().find((r) => r.dataset.item === id);
    const input = () => panel.querySelector('[data-oi-search]');
    const options = () => Array.from(panel.querySelectorAll('[data-oi-item]')).filter((o) => !o.hidden);
    function mark() {
      let n = 0;
      panel.querySelectorAll('[data-oi-item]').forEach((o) => {
        const on = !!rowOf(o.dataset.oiItem); if (on) n++;
        o.setAttribute('aria-selected', on ? 'true' : 'false');
        o.querySelector('.rmw-formula-picker-add').innerHTML = on ? ICON.check : ICON.add;
      });
      const c = panel.querySelector('.rmw-oi-count'); if (c) c.textContent = n ? tr('count', { n }) : '';
    }
    function paint() {
      const d = menu(), items = d.items.filter((i) => i && i.id && i.name && !i.archived && !i.formula && i.id !== skipItem);
      const option = (i, cat) => {
        const sub = cat && (cat.sub || []).find((s) => s.id === i.subId), station = stationName(i, d), context = [sub ? dish(sub.name) : '', station].filter(Boolean).join(' · ');
        return `<button type="button" class="rmw-formula-picker-option" role="option" aria-selected="false" data-oi-item="${esc(i.id)}" data-oi-text="${esc(fold([i.name, dish(i.name), cat ? cat.name : '', cat ? dish(cat.name) : '', sub ? sub.name : '', station].join(' ')))}"><span class="rmw-formula-picker-option-copy"><strong>${esc(dish(i.name))}</strong>${context ? `<small>${esc(context)}</small>` : ''}</span><span class="rmw-formula-picker-price">${esc(cash(i.price))}</span><span class="rmw-formula-picker-add"></span></button>`;
      };
      const group = (title, list, cat) => list.length ? `<section class="rmw-formula-picker-group" data-oi-group role="group" aria-label="${esc(title)}"><div class="rmw-formula-picker-group-title" aria-hidden="true">${esc(title)}</div>${list.map((i) => option(i, cat)).join('')}</section>` : '';
      const html = d.cats.map((c) => group(dish(c.name), items.filter((i) => i.catId === c.id), c)).join('') + group(tr('other'), items.filter((i) => !d.cats.some((c) => c.id === i.catId)), null);
      panel.innerHTML = `<div class="rmw-formula-picker-search"><label>${ICON.search}<input type="search" data-oi-search placeholder="${esc(tr('search'))}" aria-label="${esc(tr('search'))}" autocomplete="off"/></label><span class="rmw-oi-count" aria-live="polite"></span></div>
        <div class="rmw-formula-picker-results" role="listbox" aria-multiselectable="true" aria-label="${esc(tr('pick'))}">${html}<div class="rmw-formula-picker-empty" data-oi-empty${items.length ? ' hidden' : ''}>${esc(tr(items.length ? 'none' : 'empty'))}</div></div>
        <div class="rmw-oi-foot"><p>${esc(tr('help'))}</p><button type="button" class="rmw-it-sbtn" data-oi-done>${esc(tr('done'))}</button></div>`;
      mark();
    }
    const close = (focus) => { panel.hidden = true; pickBtn.setAttribute('aria-expanded', 'false'); if (focus) pickBtn.focus(); };
    function filter() {
      const words = fold(input().value).split(/\s+/).filter(Boolean);
      let seen = 0;
      panel.querySelectorAll('[data-oi-item]').forEach((o) => { o.hidden = !words.every((w) => o.dataset.oiText.includes(w)); if (!o.hidden) seen++; });
      panel.querySelectorAll('[data-oi-group]').forEach((g) => { g.hidden = !g.querySelector('[data-oi-item]:not([hidden])'); });
      panel.querySelector('[data-oi-empty]').hidden = seen > 0;
    }
    function toggle(id) {
      const had = rowOf(id);
      if (had) {
        if (rows().length > 1) had.remove(); else had.outerHTML = row(null);
      } else {
        const item = menu().items.find((i) => i && i.id === id); if (!item) return;
        const choice = { id: '', name: String(item.name).slice(0, 60), price: 0, emoji: '', itemId: id };
        const blank = rows().find((r) => !r.dataset.id && !r.dataset.item && !r.querySelector('[data-choice-name]').value.trim() && !r.querySelector('[data-choice-price]').value && !r.querySelector('[data-emoji-btn]').dataset.value);
        if (blank) blank.outerHTML = row(choice); else wrap.insertAdjacentHTML('beforeend', row(choice));
        if (onAdd) onAdd();
      }
      mark();
    }
    pickBtn.onclick = () => {
      if (!panel.hidden) { close(); return; }
      paint(); panel.hidden = false; pickBtn.setAttribute('aria-expanded', 'true');
      if (!window.matchMedia?.('(pointer: coarse)').matches) input().focus({ preventScroll: true });   // au doigt, le clavier cacherait la liste
      panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    panel.addEventListener('input', (e) => { if (e.target.matches('[data-oi-search]')) filter(); });
    panel.addEventListener('click', (e) => {
      if (e.target.closest('[data-oi-done]')) { close(true); return; }
      const o = e.target.closest('[data-oi-item]'); if (o) toggle(o.dataset.oiItem);
    });
    panel.addEventListener('keydown', (e) => {
      const list = options(), at = list.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }
      if (e.key === 'Enter' && e.target.matches('[data-oi-search]')) { e.preventDefault(); if (e.target.value.trim() && list[0]) { toggle(list[0].dataset.oiItem); e.target.select(); } return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const next = e.key === 'ArrowDown' ? Math.min(list.length - 1, at + 1) : at - 1;
      if (next < 0) input().focus(); else if (list[next]) list[next].focus();
    });
    wrap.addEventListener('click', () => { if (!panel.hidden) setTimeout(mark, 0); });   // une ligne retirée se décoche
  }

  /* La fiche privée de chaque choix lié, telle que la carte la dit aujourd'hui :
   * nom du choix et du groupe compris, qu'une commande venue du serveur relit.
   * Un choix redevenu libre perd la sienne. Rien ne s'écrit quand tout est juste. */
  function sync() {
    const K = window.KiwiCost, vid = venue();
    if (!K?.store?.update || !window.KiwiMenuStore || !vid) return;
    const book = (K.store.get(vid) || {}).recipes || {}, want = new Map(), drop = [];
    const live = new Set(), labels = new Set();
    menu().opts.forEach((g) => (g && g.choices || []).forEach((c) => {
      if (!c || !c.id) return;
      const key = 'opt:' + c.id, have = book[key]; live.add(key); if (c.itemId) labels.add(g.name + '\n' + c.name);
      if (!c.itemId) { if (have && have.item) drop.push(key); return; }
      if (!have || have.item !== c.itemId || have.name !== c.name || have.group !== g.id || have.groupName !== g.name) want.set(key, { item: c.itemId, name: c.name, group: g.id, groupName: g.name });
    }));
    /* Un choix retiré puis refait sous le même nom : deux fiches pour « Boissons : Coca »,
       et une commande qui ne porte que ce texte n'en trouverait aucune. L'ancienne part. */
    Object.keys(book).forEach((key) => { const r = book[key]; if (r && r.item && key.startsWith('opt:') && !live.has(key) && labels.has(r.groupName + '\n' + r.name)) drop.push(key); });
    drop.forEach((key) => K.removeRecipe && K.removeRecipe(key, vid));
    if (!want.size) return;
    K.store.update((d) => {
      d.recipes = d.recipes || {};
      want.forEach((link, key) => {
        const gone = +(d.removed && d.removed.recipes && d.removed.recipes[key]) || 0;
        d.recipes[key] = Object.assign({ status: 'complete', kind: 'option', yield: 1, lines: [] }, link, { at: Math.max(Date.now(), gone + 1, (+(d.recipes[key] || {}).at || 0) + 1) });
        if (gone) delete d.removed.recipes[key];
      });
      return d;
    }, vid);
  }
  let timer = null;
  const syncSoon = () => { clearTimeout(timer); timer = setTimeout(() => { try { sync(); } catch (_) {} }, 700); };
  let wired = false;
  const wire = () => { if (wired || !window.KiwiMenuStore?.subscribe) return wired; wired = true; window.KiwiMenuStore.subscribe(syncSoon); syncSoon(); return true; };
  (function retry(n) { if (!wire() && n < 40) setTimeout(() => retry(n + 1), 500); })(0);

  (window.KiwiMenuWorkspaceParts ||= {}).optionItems = { hint, mount };
})();
