/* Hotel · ménage. Corps recopiés sans modification. */
window.__kiwiHotelInternal.define('housekeeping', (scope) => {
  'use strict';
  const { HK_DONE, HK_QUEUE, HK_STAFF, R, ROOMS, TYPES, cuRoomStatus, cuStarter, cuWarmState, esc, isCustomHotel, roomTypeOf, tx, txn } = scope;
  function menageBody() {
    const stPill = { encours: '<span class="kpg-badge warn">EN COURS</span>', file: '<span class="kpg-badge neutral">EN FILE</span>', attente: '<span class="kpg-badge bad">APRÈS DÉPART</span>', inspect: '<span class="kpg-badge warn">À INSPECTER</span>' };
    const q = HK_QUEUE.map((it) => `
      <div class="hx-q">
        <i class="dot" style="background:${it.prio ? 'var(--danger)' : 'var(--warning)'};"></i>
        <div><div class="nm">Ch. ${it.room} · ${TYPES[ROOMS[it.room].type].name}</div><div class="nt">${it.note}</div></div>
        ${stPill[it.st] || ''}
        ${it.st === 'encours'
          ? `<button class="kb sm" data-action="hx-hk-done" data-arg="${it.room}">Terminer → inspection</button>`
          : it.who
            ? `<span style="font-size:12px;font-family:var(--mono);color:var(--n-500);">${it.who}</span>`
            : `<button class="kb sm" data-action="hx-hk-assign" data-arg="${it.room}">Assigner</button>`}
      </div>`).join('');
    const done = HK_DONE.map((d) => `
      <div class="hx-q">
        <i class="dot" style="background:var(--mint);"></i>
        <div><div class="nm">Ch. ${d.room} · remise ${d.at}</div><div class="nt">${d.by} · ${d.note}</div></div>
        <span class="kpg-badge good">INSPECTÉE ✓</span><span></span>
      </div>`).join('');
    const staff = HK_STAFF.map((s) => `
      <div class="hx-hk">
        <span class="hx-av ${s.cls}">${s.av}</span>
        <div><div style="font-weight:600;font-size:13px;color:var(--ink);">${s.name}</div><div style="font-size:12px;color:var(--n-500);">${s.role}</div></div>
        <span style="font-size:12px;color:var(--n-500);text-align:right;">${s.today}</span>
      </div>`).join('');
    return `<div class="hx-page">
      <div class="kx-kpi-strip" data-zone="figures">
        <div class="kx-kpi"><div class="l">En file</div><div class="v">${HK_QUEUE.length}</div><div class="d">dont 1 prioritaire · arrivée 17h00</div></div>
        <div class="kx-kpi"><div class="l">Remises aujourd'hui</div><div class="v">${HK_DONE.length}</div><div class="d">relouées ce soir</div></div>
        <div class="kx-kpi"><div class="l">Tourné moyen</div><div class="v">42 <span class="u">min</span></div><div class="d">cible 35 min · −7 à gagner</div><div class="hx-turn-bar"><i style="width:${Math.round(35 / 42 * 100)}%;"></i></div></div>
        <div class="kx-kpi"><div class="l">Inspections</div><div class="v">2 / 2</div><div class="d">Khadija · gouvernante</div></div>
      </div>
      <div class="hx-content" data-zone="content">
        <section class="kpg-card"><div class="kpg-card-head"><h2>File de remise à blanc</h2><span>sale → en cours → à inspecter → inspectée</span></div>${q || '<p class="hx-note">File vide, toutes les chambres sont prêtes.</p>'}</section>
        <section class="kpg-card"><div class="kpg-card-head"><h2>Remises terminées · aujourd'hui</h2></div>${done}</section>
        <section class="kpg-card"><div class="kpg-card-head"><h2>Équipe ménage · 4</h2><button class="kb sm" data-action="nav-equipe">Gérer l'équipe</button></div>${staff}</section>
      </div>
    </div>`;
  }

  function cuHousekeeping() {
    if (!isCustomHotel()) return null;
    const rooms = Object.values(R() || {}).filter((r) => r && r.id);
    return { total: rooms.length, toClean: rooms.filter((r) => cuRoomStatus(r).key === 'sale').length, loading: cuWarmState.loading };
  }

  function cuMenageBody() {
    const dirty = Object.values(R()).filter((r) => cuRoomStatus(r).key === 'sale');
    const clean = Object.values(R()).filter((r) => cuRoomStatus(r).key === 'libre').length;
    const occupied = Object.values(R()).filter((r) => cuRoomStatus(r).key === 'occ').length;
    const offline = Object.values(R()).filter((r) => cuRoomStatus(r).key === 'hs').length;
    const rows = dirty.map((r) => `
      <div class="hx-q">
        <i class="dot" style="background:var(--warning);"></i>
        <div><div class="nm">${tx('Ch. {n}', { n: r.n })} · ${esc(roomTypeOf(r.n).name)}</div><div class="nt">${esc(r.floor)} · ${esc(r.status === 'sale' ? (tx(r.meta) || tx('À remettre à blanc')) : tx('Départ enregistré · remise à blanc à faire'))}</div></div>
        <span class="kpg-badge bad">${tx('À FAIRE')}</span>
        <button class="kb sm" data-action="hx-hk-done" data-arg="${r.n}">${tx('Marquer propre')}</button>
      </div>`).join('');
    return `<div class="hx-page hx-room-workspace">
      <div class="kpg-tabs" data-kpg-lens data-zone="tabs" role="tablist" aria-label="${tx('Espaces hôtel')}">
        <button data-kpg-item role="tab" aria-selected="false" data-action="nav-chambres">${tx('Plan')} <span class="hx-tab-n">${txn(Object.values(R()).length, 'chambre')}</span></button>
        <button data-kpg-item class="on" role="tab" aria-selected="true" data-action="nav-menage">${tx('Ménage')} <span class="hx-tab-n">${tx('{n} à nettoyer', { n: dirty.length })}</span></button>
        <button data-kpg-item role="tab" aria-selected="false" data-action="nav-tarifs">${tx('Tarifs')} <span class="hx-tab-n">${tx('par catégorie')}</span></button>
      </div>
      <div class="kx-kpi-strip" data-zone="figures">
        <div class="kx-kpi"><div class="l">${tx('À nettoyer')}</div><div class="v">${dirty.length}</div><div class="d">${tx('file active')}</div></div>
        <div class="kx-kpi"><div class="l">${tx('Prêtes')}</div><div class="v">${clean}</div><div class="d">${tx('à vendre')}</div></div>
        <div class="kx-kpi"><div class="l">${tx('Occupées')}</div><div class="v">${occupied}</div><div class="d">${tx('en maison')}</div></div>
        <div class="kx-kpi"><div class="l">${tx('Hors-service')}</div><div class="v">${offline}</div><div class="d">${tx('maintenance')}</div></div>
      </div>
      <div class="hx-content" data-zone="content">
        <section class="kpg-card"><div class="kpg-card-head"><h2>${tx('File de remise à blanc')}</h2><span>${tx('chaque départ arrive ici automatiquement')}</span></div>
          ${dirty.length ? `<div class="hx-list">${rows}</div>` : cuStarter(
            tx('Tout est propre.'),
            tx('Quand un départ est encaissé, sa chambre arrive ici pour remise à blanc, assignable à votre équipe.'),
            [tx('File priorisée par les arrivées du soir'), tx('Assignation femme de chambre en un geste'), tx('Temps de rotation mesuré automatiquement')]
          )}
        </section>
      </div>
    </div>`;
  }


  return Object.freeze({ menageBody, cuHousekeeping, cuMenageBody });
});
