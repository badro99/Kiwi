/* Owner: table rendering, drag operations and drawer actions. Exposes a private factory; requires immutable owner bindings and callable live-state helpers. Loaded with Tables on first open. */
window.__kiwiPagesTables.operations = (scope) => {
'use strict';
const { Kiwi, PDS_FOLD, PDS_GRID, PDS_MAX_TABLE_SERVERS, PDS_MAX_VERSIONS, PDS_SERVICE_STATUSES, handlers, pdsApplyAssignment, pdsApplyVersion, pdsBusinessDayStart, pdsClearReservation, pdsClock, pdsDefaultState, pdsDuplicateNums, pdsFind, pdsFixLabel, pdsFreeSpot, pdsHandleAction, pdsHasServer, pdsHomeZones, pdsIcon, pdsInitials, pdsK, pdsManualStatuses, pdsNewZoneId, pdsNextNum, pdsNoir, pdsNoirFixture, pdsNormalize, pdsNumKey, pdsOnShift, pdsPalSeats, pdsPeriodLabel, pdsPlane, pdsPlaneOf, pdsPush, pdsReadingOrder, pdsRecordRotation, pdsRedo, pdsRenderStatusRow, pdsRestoreTableSnapshot, pdsRotationPreview, pdsSave, pdsServerIds, pdsSetNoir, pdsSetServerIds, pdsSetStatus, pdsStaffColor, pdsStatusLabel, pdsSweepGroups, pdsTableNum, pdsTableSnapshot, pdsTablesInOrder, pdsTodayKey, pdsTypeFor, pdsUndo, pdsVersions, pdsZoneName, pdsZoomBy, toast, trLang, wireDismiss } = scope;
function pdsFixMini(kind, K) {
  const box = 26;
  const ar = K.w / K.h;
  const w = ar >= 1 ? box : Math.max(6, box * ar);
  const h = ar >= 1 ? Math.max(6, box / ar) : box;
  const g = { w, h };
  /* La vignette passe par le MÊME renderer au trait que la scène
     (pdsNoirFixture, qui choisit son encre selon la vue) : le bouton montre
     ce qui sera réellement posé. Le texte n'a pas de dessin — un Aa suffit. */
  const inkAa = pdsNoir() ? 'rgba(255,255,255,0.45)' : 'rgba(10,15,13,0.55)';
  if (K.render === 'none') {
    return `<span style="font-size:12px;font-weight:600;line-height:1;color:${inkAa};">Aa</span>`;
  }
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${pdsNoirFixture({ type: kind }, K, g)}</svg>`;
}

function pdsPlanThumb(plan) {
  const z = plan.zones[0];
  if (!z) return '';
  const W = z.room.w, H = z.room.h;
  const r = pdsRoom(z);
  const items = plan.elements.filter(e => e.zone === z.id)
    .map(e => ({ o: e, c: pdsShade(pdsColor(e), -0.04) }))
    .concat(plan.tables.filter(t => t.zone === z.id).map(t => ({ o: t, c: pdsColor(t) })));
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <rect x="0" y="0" width="${W}" height="${H}" fill="${r.floor}" stroke="${r.wall}" stroke-width="10"/>
    ${items.map(({ o, c }) => {
      const g = pdsGeom(o);
      const round = (g.shape === 'round');
      return round
        ? `<ellipse cx="${o.x + g.w / 2}" cy="${o.y + g.h / 2}" rx="${g.w / 2}" ry="${g.h / 2}" fill="${c}"/>`
        : `<rect x="${o.x}" y="${o.y}" width="${g.w}" height="${g.h}" rx="6" fill="${c}"/>`;
    }).join('')}
  </svg>`;
}

function pdsRenderRoomCard(state, T) {
  const zone = state.zones.find(z => z.id === state.activeZone) || state.zones[0];
  const r = pdsRoom(zone);
  const P = pdsPlane(zone);
  const sw = (val, field) => PDS_MAT.map(m => `
    <button data-activation=write class="salle-sw ${m.c.toLowerCase() === String(val).toLowerCase() ? 'active' : ''}"
            data-pds-room-field="${field}" data-pds-val="${m.c}"
            style="background:${m.c};" title="${T['mat' + m.id] || m.id}"
            aria-label="${T['mat' + m.id] || m.id}"></button>`).join('');
  /* A free picker alongside the 16 tokens. Any hex is allowed, but the
     handler pulls it back into a legible luminance band so pdsInk() can
     always find readable ink for a table number — see pdsSafeColor. */
  const custom = (val, field) => `
    <label class="salle-sw custom" title="${T.customColor}">
      <input type="color" data-pds-room-field="${field}" value="${pdsHexOf(val)}"/>
    </label>`;
  /* En vue nuit le rendu aplatit toute matière vers le charbon (pdsNoirC) :
     ambiance, sol, murs, fond et finition n'auraient aucun effet visible.
     On ne montre que les dimensions. La vue jour trace murs et sol à l'encre
     (pdsRoomShellJour) : seuls ambiance, teinte du sol et fond jouent encore —
     murs et finition ont suivi le même sort que la nuit. */
  const noir = pdsNoir();
  return `
    <details class="kpg-card salle-room" data-pds-fold="room"${PDS_FOLD.room ? ' open' : ''}>
      <summary class="kpg-card-head salle-head"><h2>${T.roomTitle}</h2>${pdsIcon('expand_more')}</summary>
      <p class="salle-note">${noir ? T.roomHintNuit : T.roomHint}</p>
      ${noir ? '' : `
      <div class="salle-field">
        <span class="salle-label">${T.ambianceLabel}</span>
        <div class="kpg-chips salle-ambs">
          ${Object.keys(PDS_AMBIANCE).map(k => {
            const A = PDS_AMBIANCE[k];
            return `<button data-activation=write class="salle-amb ${zone && zone.ambiance === k ? 'active' : ''}"
                            data-pds-action="ambiance" data-pds-amb="${k}" title="${T['amb'+k]}">
              <span class="salle-amb-tones" aria-hidden="true">
                <i style="background:${A.room.floor}"></i><i style="background:${A.room.wall}"></i>
                <i style="background:${A.table}"></i><i style="background:${A.backdrop}"></i>
              </span>
              <span>${T['amb'+k]}</span>
            </button>`;
          }).join('')}
        </div>
      </div>
      <div class="salle-field">
        <span class="salle-label">${T.roomFloor}</span>
        <div class="kpg-chips salle-sws">${sw(r.floor, 'floor')}${custom(r.floor, 'floor')}</div>
      </div>
      <div class="salle-field">
        <span class="salle-label">${T.roomBackdrop}</span>
        <div class="kpg-chips salle-sws">
          <button data-activation=write class="salle-sw none ${r.backdrop ? '' : 'active'}"
                  data-pds-room-field="backdrop" data-pds-val=""
                  title="${T.backdropNone}" aria-label="${T.backdropNone}"></button>
          ${sw(r.backdrop, 'backdrop')}${custom(r.backdrop || '#F7F5F0', 'backdrop')}
        </div>
      </div>`}
      <div class="salle-dims">
        <label>${T.roomW}<input class="kf-input salle-in" type="number" min="240" max="2400" step="20" data-pds-room-field="w" value="${P.w}"/></label>
        <label>${T.roomH}<input class="kf-input salle-in" type="number" min="200" max="2000" step="20" data-pds-room-field="h" value="${P.h}"/></label>
        <label>${T.roomWallW}<input class="kf-input salle-in" type="number" min="0" max="14" step="1" data-pds-room-field="wallW" value="${r.wallW}"/></label>
      </div>
    </details>
  `;
}

function pdsRenderAssignRail(state, T) {
  /* Qui est réellement là, d'après le pointage d'Équipe. Un serveur absent
     garde ses tables, mais la pastille le dit. */
  const duty = pdsOnShift();
  const nOn = duty ? state.staff.filter(x => duty[x.id] === 'on-duty').length : null;
  const dutyLabel = (st) => st === 'on-duty' ? T.onShift : st === 'on-pause' ? T.onPause : T.offShift;
  return `
    <section class="kpg-card">
      <div class="kpg-card-head"><h2>${T.rosterTitle}</h2><span>${pdsEsc(nOn == null ? T.rosterHint : T.rosterShiftNow(nOn))}</span></div>
      <div class="pds-roster">
        ${state.staff.length ? state.staff.map(s => {
          const tbls = state.tables.filter(t => pdsHasServer(t, s.id));
          const seats = tbls.reduce((acc, t) => acc + pdsGeom(t).seats, 0);
          const st = duty && s.from === 'team' ? (duty[s.id] || 'off-duty') : null;
          return `
            <div data-kpg-row class="pds-chip${st && st !== 'on-duty' ? ' is-off' : ''}" draggable="false" data-pds-chip="${pdsEsc(s.id)}" style="--chip:${pdsEsc(s.color)};">
              <span class="pds-chip-dot"></span>
              <span class="pds-chip-body">
                <b>${pdsEsc(s.name)}</b>
                <em>${st ? `${pdsEsc(dutyLabel(st))} · ` : ''}${T.rosterTables(tbls.length)} · ${T.rosterCovers(seats)}</em>
              </span>
              ${s.from === 'team' ? '' : `<button class="kb kb-icon sm pds-chip-x" type="button" title="${T.rosterRemove}" aria-label="${T.rosterRemove}" data-pds-action="del-server" data-pds-sid="${pdsEsc(s.id)}">${pdsIcon('close')}</button>`}
            </div>
          `;
        }).join('') : `<p class="salle-note">${T.rosterEmpty}</p>`}
      </div>
      <div class="salle-acts">
        <button data-activation=write class="kb sm" data-pds-action="add-server">${pdsIcon('add')}${T.rosterAdd}</button>
        <button class="kb sm salle-danger" data-pds-action="clear-assign">${T.clearAssign}</button>
      </div>
    </section>
  `;
}

function pdsRenderAssignSummary(state, T) {
  /* Tables per server — quick overview when no table is selected */
  return `
    <div class="salle-sum">
      ${state.staff.map(s => {
        const tbls = state.tables.filter(t => pdsHasServer(t, s.id));
        return `<div style="--chip:${s.color};">
          <i class="salle-dot"></i>
          <span>${pdsEsc(s.name.split(' ')[0])}</span>
          <b>${tbls.length}</b>
        </div>`;
      }).join('')}
      ${state.tables.filter(t => !pdsServerIds(t).length).length > 0 ? `
        <div>
          <i class="salle-dot"></i>
          <span>${T.rosterUnassigned}</span>
          <b>${state.tables.filter(t => !pdsServerIds(t).length).length}</b>
        </div>
      ` : ''}
    </div>
  `;
}

function pdsRenderInspector(state, T, obj) {
  const found = pdsFind(state, obj.id) || { o: obj, table: true };
  const isT = found.table;
  const g = pdsGeom(obj);
  const c = pdsColor(obj);
  const K = isT ? (PDS_TABLE_TYPES[obj.type] || {}) : (PDS_FIX[obj.type] || {});
  const title = isT ? T.inspectorTitle(obj.num)
                    : (T['fix' + obj.type] || obj.type);
  const swatches = PDS_MAT.map(m => `
    <button data-activation=write class="salle-sw ${m.c.toLowerCase() === String(c).toLowerCase() ? 'active' : ''}"
            data-pds-field="color" data-pds-val="${m.c}" style="background:${m.c};"
            title="${T['mat' + m.id] || m.id}" aria-label="${T['mat' + m.id] || m.id}"></button>`).join('')
    /* Free picker per object. Choosing one sets colorLock, so a later
       ambiance repaints the room around this piece and leaves it alone. */
    + `<label class="salle-sw custom ${obj.colorLock ? 'active' : ''}" title="${T.customColor}">
         <input type="color" data-pds-field="color" value="${pdsHexOf(c)}"/>
       </label>`;
  return `
    <section class="kpg-card" data-pds-inspect data-pds-inspect-id="${obj.id}">
      <div class="kpg-card-head salle-head">
        <h2>${pdsEsc(title)}</h2>
        <button class="kb kb-icon sm" data-pds-action="deselect" title="${T.bulkClear}" aria-label="${T.bulkClear}">${pdsIcon('close')}</button>
      </div>
      <div class="salle-fields">

      ${isT ? `
        <div class="salle-field">
          <label>${T.inspectorNum}</label>
          <input class="kf-input salle-in" data-pds-field="num" value="${pdsEsc(obj.num)}"/>
          ${state.tables.some(o => o.id !== obj.id && pdsNumKey(o.num) && pdsNumKey(o.num) === pdsNumKey(obj.num))
            ? `<span class="salle-warn" role="status">${pdsEsc(T.dupNumField)}</span>` : ''}
        </div>
        <div class="salle-field">
          <label>${T.inspectorType}</label>
          <select class="kf-input salle-in" data-pds-field="type">
            ${Object.entries(PDS_TABLE_TYPES).map(([k,v]) => `<option value="${k}" ${k===obj.type?'selected':''}>${v.label(T)}</option>`).join('')}
          </select>
        </div>
        <div class="salle-field">
          <label>${T.inspectorSeats}</label>
          <div class="salle-step">
            <button class="kb kb-icon sm" data-pds-action="seats-down" data-pds-id="${obj.id}" aria-label="${pdsEsc(T.inspectorSeats)} −">${pdsIcon('remove')}</button>
            <input class="kf-input salle-in" type="number" min="0" max="24" data-pds-field="seats" value="${g.seats}"/>
            <button class="kb kb-icon sm" data-pds-action="seats-up" data-pds-id="${obj.id}" aria-label="${pdsEsc(T.inspectorSeats)} +">${pdsIcon('add')}</button>
          </div>
        </div>
      ` : `
        <div class="salle-field">
          <label>${T.inspectorLabel}</label>
          <input class="kf-input salle-in" data-pds-field="label"
                 value="${pdsEsc(pdsFixLabel(obj, K, T))}" placeholder="·"/>
        </div>
      `}

      <div class="salle-field">
        <span class="salle-label">${T.inspectorSize} (${T.unitCm})</span>
        <div class="salle-dims four">
          <label>L<input class="kf-input salle-in" type="number" min="${K.minW||16}" max="2400" data-pds-field="w" value="${Math.round(g.w)}"/></label>
          <label>H<input class="kf-input salle-in" type="number" min="${K.minH||16}" max="2000" data-pds-field="h" value="${Math.round(g.h)}"/></label>
          <label>X<input class="kf-input salle-in" type="number" min="0" max="2400" data-pds-field="x" value="${Math.round(obj.x)}"/></label>
          <label>Y<input class="kf-input salle-in" type="number" min="0" max="2000" data-pds-field="y" value="${Math.round(obj.y)}"/></label>
        </div>
      </div>

      <div class="salle-field">
        <label>${T.inspectorRotation} <span data-pds-rotout>${Math.round(obj.rot||0)}°</span></label>
        <div class="salle-turn">
          <input type="range" min="0" max="359" step="1" data-pds-field="rot" value="${Math.round(obj.rot||0)}"/>
          <input class="kf-input salle-in" type="number" min="0" max="359" step="1"
                 data-pds-field="rot" value="${Math.round(obj.rot||0)}" aria-label="${T.inspectorRotation}"/>
          <button class="kb sm" data-pds-action="rot-90" data-pds-id="${obj.id}" title="+90°">90°</button>
        </div>
      </div>

      ${!pdsNoir() && isT ? `
      <div class="salle-field">
        <span class="salle-label">${T.inspectorMaterial}</span>
        <div class="kpg-chips salle-sws">${swatches}</div>
      </div>` : ''}

      ${isT ? `
        ${pdsRenderStatusRow(state, T, obj)}
        ${obj.status === 'reserved' ? `
          <label class="salle-field">
            <span class="salle-label">${T.reservationName}</span>
            <input class="kf-input salle-in" data-pds-field="reservationName"
                   value="${pdsEsc(obj.reservationName || '')}" placeholder="${pdsEsc(T.reservationNamePlaceholder)}"/>
          </label>
          <label class="salle-field">
            <span class="salle-label">${T.reservationTime}</span>
            <input class="kf-input salle-in" type="time" data-pds-field="reservationTime"
                   value="${pdsEsc(obj.reservationTime || '')}"/>
          </label>` : ''}
        <div class="salle-field">
          <label>${T.inspectorServer} · ${PDS_MAX_TABLE_SERVERS} max.</label>
          ${(() => {
            /* An empty roster used to render three selects reading
               "Aucun", "·", "·" — a picker with nothing to pick. Say so,
               and otherwise offer one empty slot after the filled ones. */
            if (!state.staff.length) return `<p class="salle-note">${pdsEsc(T.inspectorNoStaff)}</p>`;
            const assigned = pdsServerIds(obj);
            const spare = state.staff.length > assigned.length ? 1 : 0;
            const shown = Math.min(PDS_MAX_TABLE_SERVERS, Math.max(1, assigned.length + spare));
            return Array.from({ length: shown }, (_, slot) => `<select class="kf-input salle-in" data-pds-server-slot="${slot}">
              <option value="">${slot === 0 ? T.inspectorUnassigned : pdsEsc(T.inspectorAddServer)}</option>
              ${state.staff.filter(s => s.id === assigned[slot] || !assigned.includes(s.id))
                .map(s => `<option value="${pdsEsc(s.id)}" ${s.id===assigned[slot]?'selected':''}>${pdsEsc(s.name)}</option>`).join('')}
            </select>`).join('');
          })()}
        </div>
        <div class="salle-field">
          <label>${T.inspectorNotes}</label>
          <input class="kf-input salle-in" data-pds-field="notes" value="${pdsEsc(obj.notes || '')}" placeholder="·"/>
        </div>
      ` : `
        <div class="salle-field">
          <span class="salle-label">${T.inspectorDepth}</span>
          <div class="salle-acts">
            <button class="kb sm" data-pds-action="layer-back" data-pds-id="${obj.id}">${T.layerBack}</button>
            <button class="kb sm" data-pds-action="layer-front" data-pds-id="${obj.id}">${T.layerFront}</button>
          </div>
        </div>
      `}

      ${isT && obj.group ? (() => {
        /* La fusion se lit ici aussi : partenaires et capacité partagée. */
        const disp = (n) => /^\d$/.test(String(n)) ? '0' + n : n;
        const peers = state.tables.filter(tt => tt.group === obj.group && tt.id !== obj.id)
          .sort((a, b) => String(a.num).localeCompare(String(b.num), undefined, { numeric: true }));
        const seats = state.tables.filter(tt => tt.group === obj.group)
          .reduce((s, tt) => s + (pdsGeom(tt).seats || 0), 0);
        return `<p class="salle-note wide">${pdsEsc(T.groupedWith(peers.map(p => disp(p.num)).join(' + ')))} · ${pdsEsc(T.groupCovers(seats))}</p>`;
      })() : ''}
      </div>
      <div class="salle-acts">
        <button class="kb sm" data-pds-action="obj-lock" data-pds-id="${obj.id}">${obj.locked ? T.unlock : T.lock}</button>
        ${isT ? `<button class="kb sm ${state._groupPickFrom === obj.id ? 'pds-group-arming' : ''}" data-pds-action="table-group" data-pds-id="${obj.id}">${T.groupTables}</button>` : ''}
        ${isT && obj.group ? `<button class="kb sm" data-pds-action="table-ungroup" data-pds-id="${obj.id}">${T.ungroupTables}</button>` : ''}
        <button class="kb sm" data-pds-action="table-duplicate" data-pds-id="${obj.id}">${T.inspectorDuplicate}</button>
        <button data-activation=write class="kb sm salle-danger" data-pds-action="table-delete" data-pds-id="${obj.id}">${T.inspectorDelete}</button>
      </div>
    </section>
  `;
}

function pdsRenderBulkInspector(state, T, selectedIds) {
  const act = (id, label, tone) => `<button${tone ? ' data-activation=write' : ''} class="kb sm${tone || ''}" data-pds-action="${id}">${label}</button>`;
  return `
    <section class="kpg-card" data-pds-inspect>
      <div class="kpg-card-head salle-head">
        <h2>${T.selection} · ${selectedIds.length}</h2>
        <button class="kb kb-icon sm" data-pds-action="deselect" title="${T.bulkClear}" aria-label="${T.bulkClear}">${pdsIcon('close')}</button>
      </div>
      <div class="salle-field">
        <span class="salle-label">${T.bulkSetStatus}</span>
        <div class="kpg-chips">
          ${pdsManualStatuses().map(st => `
            <button class="salle-chip" data-pds-action="bulk-status" data-pds-status="${st}">
              <span class="pds-legend-swatch pds-sw-${st}"></span>${pdsEsc(pdsStatusLabel(st, T))}
            </button>
          `).join('')}
        </div>
      </div>
      <div class="salle-acts">
        ${act('bulk-align-h', T.bulkAlignH)}${act('bulk-align-v', T.bulkAlignV)}${act('bulk-dist-h', T.bulkDistH)}${act('bulk-dist-v', T.bulkDistV)}
        ${act('bulk-group', T.bulkGroup)}${act('bulk-clear', T.bulkClear)}${act('bulk-delete', T.bulkDelete, ' salle-danger')}
      </div>
    </section>
  `;
}

function pdsSyncGroupService(state, gid, anchor) {
  if (!gid || !anchor) return;
  state.tables.forEach(t => {
    if (t.group !== gid || t.id === anchor.id) return;
    t.status = anchor.status || 'free';
    if ((anchor.status === 'occupied' || anchor.status === 'ordering' || anchor.status === 'bill') && anchor.since) t.since = anchor.since;
    else delete t.since;
    if (anchor.status === 'reserved') {
      if (anchor.reservationName) t.reservationName = anchor.reservationName;
      else delete t.reservationName;
      if (anchor.reservationTime) t.reservationTime = anchor.reservationTime;
      else delete t.reservationTime;
      if (anchor.reservationDate) t.reservationDate = anchor.reservationDate;
      else delete t.reservationDate;
    } else {
      pdsClearReservation(t);
    }
  });
}

function pdsExpireReservations(state, now) {
  now = now == null ? Date.now() : now;
  const expiredGroups = new Set();
  const expiredIds = new Set();
  let changed = false;
  state.tables.forEach(t => {
    if (t.status !== 'reserved' || !/^\d{2}:\d{2}$/.test(t.reservationTime || '')) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t.reservationDate || '')) {
      t.reservationDate = pdsTodayKey(now);
      changed = true;
    }
    const day = t.reservationDate;
    const stamp = new Date(`${day}T${t.reservationTime}:00`).getTime();
    if (Number.isFinite(stamp) && now > stamp + 2 * 60 * 60 * 1000) {
      if (t.group) expiredGroups.add(t.group);
      else expiredIds.add(t.id);
    }
  });
  state.tables.forEach(t => {
    if (!expiredIds.has(t.id) && !(t.group && expiredGroups.has(t.group))) return;
    t.status = 'free';
    delete t.since;
    pdsClearReservation(t);
    changed = true;
  });
  return changed;
}

function pdsOfferTableUndo(state, T, snapshot, refresh, selection, title, restoredTitle, selectId) {
  let restored = false;
  Kiwi.toast(title, {
    type: 'warn', duration: 5200, force: true,
    action: {
      label: T.undoAction,
      onClick: () => {
        if (restored) return;
        restored = true;
        pdsPush(state);
        const back = pdsRestoreTableSnapshot(state, snapshot);
        if (selectId && back.length === 1) selectId = back[0];
        selection.clear();
        if (selectId && state.tables.some(t => t.id === selectId)) selection.add(selectId);
        refresh();
        if (selectId) setTimeout(() => state._openInspector(selectId), 0);
        Kiwi.toast(restoredTitle, { type: 'success', duration: 1400, force: true });
      },
    },
  });
}

function pdsRenderGroups(tables, state, T) {
  const byGroup = new Map();
  tables.forEach(t => {
    if (!t.group) return;
    if (!byGroup.has(t.group)) byGroup.set(t.group, []);
    byGroup.get(t.group).push(t);
  });
  let out = '';
  byGroup.forEach((members, gid) => {
    if (members.length < 2) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    let seats = 0;
    members.forEach(t => {
      const g = pdsGeom(t);
      x0 = Math.min(x0, t.x); y0 = Math.min(y0, t.y);
      x1 = Math.max(x1, t.x + g.w); y1 = Math.max(y1, t.y + g.h);
      seats += g.seats || 0;
    });
    const pad = 8;
    const nums = members.slice()
      .sort((a, b) => String(a.num).localeCompare(String(b.num), undefined, { numeric: true }))
      .map(t => /^\d$/.test(String(t.num)) ? '0' + t.num : t.num);
    out += `
      <div class="pds-group-env" data-pds-group="${pdsEsc(gid)}" style="left:${x0 - pad}px; top:${y0 - pad}px; width:${(x1 - x0) + pad * 2}px; height:${(y1 - y0) + pad * 2}px;">
        <span class="pds-group-chip">${pdsEsc(nums.join(' + '))}<span class="pds-group-covers"> · ${pdsEsc(T.groupCovers(seats))}</span></span>
      </div>`;
  });
  return out;
}
