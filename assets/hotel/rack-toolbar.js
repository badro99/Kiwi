/* Hôtel · barre d'outils du plan des chambres : filtres d'état, compteurs repliés
 * (le « + »), étages, recherche et bouton de filtres. Module à part pour que
 * editors.js ne grossisse pas ; il porte aussi le geste « hx-kpi-toggle »
 * (clé kiwiHotelKpis : « closed » par défaut, « open »). */
(window.__kiwiHotelSections ||= {}).rackToolbar = (scope) => {
'use strict';
const { esc, tx } = scope;
const KEY = 'kiwiHotelKpis';
window.Kiwi.handlers['hx-kpi-toggle'] = () => {
  try { localStorage.setItem(KEY, localStorage.getItem(KEY) === 'open' ? 'closed' : 'open'); } catch (_) {}
  scope.rerender();
};
return ({ kpis, counts, floorRows, floorTabs, compactProperty, filterCount }) => {
  const cuRackFilter = scope.cuRackFilter;
    const IC = (name) => `<i data-icon="${name}" aria-hidden="true"></i>`;
    const statusLens = `<div class="hx-room-statuses" data-kpg-lens role="group" aria-label="${tx('État')}">${kpis.map(([key, cls, label]) => `<button type="button" data-kpg-item class="${cuRackFilter.status === key ? 'on' : ''}" aria-pressed="${cuRackFilter.status === key}" data-action="hx-room-status" data-arg="${key}">${label} <b>${counts[key]}</b></button>`).join('')}</div>`;
    const kpiOpen = (() => { try { return localStorage.getItem(KEY) === 'open'; } catch (_) { return false; } })();
    const kpiLabel = tx(kpiOpen ? 'Replier les compteurs' : 'Afficher les compteurs en détail');
    const kpiToggle = `<button type="button" class="kb-icon hx-kpi-toggle" data-hx-kpis-more data-action="hx-kpi-toggle" aria-expanded="${kpiOpen}" aria-label="${kpiLabel}" title="${kpiLabel}">${IC(kpiOpen ? 'remove' : 'add')}</button>`;
    const kpiStrip = kpiOpen ? `<div class="kx-kpi-strip hx-room-kpi-strip" data-open data-zone="figures">${kpis.map(([key, cls, label, note]) => `<button type="button" class="kx-kpi ${cuRackFilter.status === key ? 'on' : ''}" aria-pressed="${cuRackFilter.status === key}" data-action="hx-room-status" data-arg="${key}"><div class="l">${label}</div><div class="v">${counts[key]}</div><div class="d">${note}</div></button>`).join('')}</div>` : '';
    const floorLens = floorRows.length > 1 ? `<div class="hx-floor-tabs" data-kpg-lens>${floorTabs.replace(/<button class="(on)?"/g, (m, on) => `<button data-kpg-item class="${on ? 'on' : ''}"`)}</div>` : '';
    const searchField = compactProperty ? '' : `<label class="kpg-search hx-room-search">${IC('search')}<input data-hx-room-search value="${esc(cuRackFilter.q)}" placeholder="${tx('Rechercher une chambre, un client, vue…')}"><button type="button" class="kb-icon sm" data-action="hx-room-search" aria-label="${tx('Rechercher')}">${IC('arrow_forward')}</button></label>`;
    const filterBtn = `<button type="button" class="kb-icon" data-action="hx-room-filters-open" aria-label="${tx('Filtres')}${filterCount ? ' (' + filterCount + ')' : ''}" title="${tx('Filtres')}">${IC('filter_list')}${filterCount ? `<b class="hx-filter-count">${filterCount}</b>` : ''}</button>`;
  return { IC, statusLens, kpiToggle, kpiStrip, floorLens, searchField, filterBtn };
};
};
