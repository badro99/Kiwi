
function pdsRotationKey(period, now) {
  now = now == null ? Date.now() : now;
  const start = new Date(pdsBusinessDayStart(now));
  const day = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
  if (period === 'daily') return day;
  if (period === 'weekly') {
    const d = new Date(Date.UTC(start.getFullYear(), start.getMonth(), start.getDate()));
    const wd = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - wd);
    const y0 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return `${d.getUTCFullYear()}-W${String(Math.ceil(((d - y0) / 86400000 + 1) / 7)).padStart(2, '0')}`;
  }
  const h = +pdsClock(now).slice(0, 2); /* l'heure du commerce : sinon, vu d'un autre pays, deux appareils se rendaient la rotation */
  return day + ((h >= 16 || h < 5) ? '-soir' : '-midi');
}

function pdsRotateStep(state, tables, strategy, pairs) {
  const ids = state.staff.map(x => x.id);
  const ordered = pdsTablesInOrder(state, tables);
  const next = {};
  ordered.forEach(t => { next[t.id] = pdsServerIds(t); });
  if (ids.length < 2 && strategy !== 'pairs') return next;
  if (strategy === 'pairs') {
    const swap = {};
    (pairs || []).forEach(p => { if (p && p[0] && p[1] && p[0] !== p[1]) { swap[p[0]] = p[1]; swap[p[1]] = p[0]; } });
    ordered.forEach(t => { next[t.id] = pdsServerIds(t).map(id => swap[id] || id); });
    return next;
  }
  if (strategy === 'tables') {
    ordered.forEach((t, i) => {
      const cur = pdsServerIds(t)[0];
      const at = ids.indexOf(cur);
      next[t.id] = [ids[at >= 0 ? (at + 1) % ids.length : i % ids.length]];
    });
    return next;
  }
  /* zones: the room is a ring of seats, one per server, each zone holding
     seats in proportion to its tables (12 in the salle, 5 at the bar: the
     salle needs more hands). Servers sit on the ring in their current
     order, and every rotation moves everyone the same number of seats, a
     step coprime with the head count, so over a full cycle each server
     passes through every zone for its share of the time. Inside a zone
     each server takes a run of neighbouring tables, not every third one.
     With more zones than servers, an unstaffed zone goes to whoever holds
     the fewest tables. */
  const zones = state.zones.filter(z => ordered.some(t => t.zone === z.id)).map(z => z.id);
  if (!zones.length) return next;
  const n = ids.length;
  const nOf = {};
  zones.forEach(z => { nOf[z] = ordered.filter(t => t.zone === z).length; });
  const floor = n >= zones.length ? 1 : 0;
  const target = {};
  zones.forEach(z => { target[z] = Math.max(floor, Math.round(nOf[z] / ordered.length * n)); });
  const ratio = (z) => nOf[z] / Math.max(target[z], 0.0001);
  let sum = zones.reduce((a, z) => a + target[z], 0);
  while (sum > n) {
    const z = zones.filter(x => target[x] > floor).sort((a, b) => ratio(a) - ratio(b))[0];
    if (!z) break;
    target[z] -= 1; sum -= 1;
  }
  while (sum < n) {
    const z = zones.slice().sort((a, b) => ratio(b) - ratio(a))[0];
    target[z] += 1; sum += 1;
  }
  const slots = [];
  zones.forEach(z => { for (let k = 0; k < target[z]; k++) slots.push(z); });
  /* Where each server sits now: their zone, then their first table. */
  const home = pdsHomeZones(state, ordered);
  const firstAt = {};
  ordered.forEach((t, i) => pdsServerIds(t).forEach(id => { if (firstAt[id] == null) firstAt[id] = i; }));
  const ring = ids.slice().sort((a, b) => {
    const za = zones.indexOf(home[a]), zb = zones.indexOf(home[b]);
    return (za < 0 ? 1e6 : za) - (zb < 0 ? 1e6 : zb) || (firstAt[a] ?? 1e6) - (firstAt[b] ?? 1e6) || ids.indexOf(a) - ids.indexOf(b);
  });
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  let step = Math.max(1, Math.ceil(n / zones.length));
  while (n > 1 && gcd(step, n) !== 1) step += 1;
  const onZone = {};
  zones.forEach(z => { onZone[z] = []; });
  const seated = new Array(slots.length);
  ring.forEach((sid, p) => { if (slots.length) seated[(p + step) % slots.length] = sid; });
  seated.forEach((sid, k) => { if (sid != null) onZone[slots[k]].push(sid); });
  const load = {};
  ids.forEach(id => { load[id] = 0; });
  zones.forEach(z => {
    const ts = ordered.filter(t => t.zone === z);
    const crew = onZone[z];
    ts.forEach((t, i) => {
      const sid = crew.length
        ? crew[Math.min(crew.length - 1, Math.floor(i * crew.length / ts.length))]
        : ids.slice().sort((a, b) => load[a] - load[b])[0];
      load[sid] += 1;
      next[t.id] = [sid];
    });
  });
  return next;
}

function pdsFairness(state) {
  const fair = {};
  const history = (state.history || []).filter(h => h && h.at);
  if (history.length < 2) return null;
  const zoneIds = state.zones.filter(z => state.tables.some(t => t.zone === z.id)).map(z => z.id);
  state.staff.forEach(sv => {
    const count = {};
    history.forEach(h => { const z = h.servers && h.servers[sv.id]; if (z) count[z] = (count[z] || 0) + 1; });
    const seen = Object.keys(count).length;
    const total = Object.values(count).reduce((a, b) => a + b, 0);
    if (!total) { fair[sv.id] = null; return; }
    const uniqueRatio = zoneIds.length ? Math.min(1, seen / Math.min(zoneIds.length, total)) : 1;
    const maxRatio = Math.max(...Object.values(count)) / total;
    const score = Math.max(0, Math.min(100, Math.round(uniqueRatio * 70 + (1 - maxRatio) * 30)));
    let hot = null;
    Object.entries(count).forEach(([z, c]) => { if (total >= 3 && c / total >= 0.6) hot = z; });
    fair[sv.id] = { score, hot };
  });
  return fair;
}

function pdsRenderRotateStage(state, T) {
  const rot = state.rotation || { period: 'shift', strategy: 'zones' };
  const zoneName = (id) => (state.zones.find(z => z.id === id) || {}).name || '·';
  const strategyLabel = rot.strategy === 'zones' ? T.rotZones : rot.strategy === 'tables' ? T.rotTables : T.rotPairs;
  const preview = pdsRotationPreview(state, 3), enough = preview.length > 0;
  const fairness = pdsFairness(state);
  const history = (state.history || []).filter(h => h && h.at).slice(-7);
  const autoTxt = rot.auto
    ? T.rotateAuto(rot.period === 'daily' ? T.rotateAutoDaily : rot.period === 'weekly' ? T.rotateAutoWeekly : T.rotateAutoShift)
    : T.rotateOff;
  const loc = trLang() === 'ar' ? 'ar-MA' : trLang() === 'en' ? 'en-GB' : 'fr-FR';
  const fmt = (ts) => `${new Date(ts).toLocaleDateString(loc, { weekday: 'short', day: 'numeric', month: 'short' })} ${pdsClock(ts)}`;
  const zoneTag = (z) => 'abcd'.charAt(Math.max(0, state.zones.findIndex(x => x.id === z)) % 4) || 'd';
  const first = (sv) => pdsEsc(String(sv.name).split(' ')[0]);
  const need = pdsEsc(rot.strategy === 'pairs' ? T.rotPairsNone : T.rotNeedStaff);
  return `
    <div class="salle-cards">
      <section class="kpg-card">
        <div class="kpg-card-head"><h2>${T.modeRotate}</h2></div>
        <div class="salle-sum">
          <div><span>${T.rotatePeriod}</span><b>${pdsEsc(pdsPeriodLabel(T, rot.period))}</b></div>
          <div><span>${T.rotateStrategy}</span><b>${pdsEsc(strategyLabel)}</b></div>
        </div>
        <p class="salle-note">${pdsEsc(autoTxt)}</p>
        <p class="salle-note">${pdsEsc(rot.lastAt ? T.rotateLast(fmt(rot.lastAt)) : T.rotateNever)}</p>
      </section>
      <section class="kpg-card">
        <div class="kpg-card-head"><h2>${T.rotFairness}</h2>${fairness ? `<span>${T.rotHistoryHint}</span>` : ''}</div>
        ${fairness ? `<div class="salle-fair">
          ${state.staff.slice(0, 8).map(sv => {
            const f = fairness[sv.id];
            if (!f) return '';
            const cls = f.score >= 70 ? 'good' : f.score >= 50 ? 'warn' : 'bad';
            return `<div style="--chip:${pdsEsc(sv.color)};">
                <i class="salle-dot"></i><b>${first(sv)}</b>
                <span class="salle-gauge"><i class="${cls}" style="width:${f.score}%;"></i></span><span>${f.score}%</span>
                <small>${f.hot ? `${pdsEsc(zoneName(f.hot))} · ${T.fairnessLow}` : T.fairnessHigh}</small>
              </div>`;
          }).join('')}
        </div>` : `<p class="salle-note">${pdsEsc(T.fairnessEmpty)}</p>`}
      </section>
      <section class="kpg-card">
        <div class="kpg-card-head"><h2>${T.rotPreview}</h2><span>${pdsEsc(rot.strategy === 'zones' ? T.rotZonesDesc : rot.strategy === 'tables' ? T.rotTablesDesc : T.rotPairsDesc)}</span></div>
        ${enough ? `<div class="salle-steps">
          ${preview.map((step, idx) => `
            <div class="salle-sum"><h3>\u200e+${idx + 1}</h3>
              ${state.staff.slice(0, 8).map(sv => `<div style="--chip:${pdsEsc(sv.color)};">
                  <i class="salle-dot"></i><span>${first(sv)}</span>
                  <b>${pdsEsc(rot.strategy === 'zones' ? zoneName(step.home[sv.id]) : (step.tablesOf[sv.id] || []).slice(0, 4).join(' · ') || '·')}</b>
                </div>`).join('')}
            </div>`).join('')}
        </div>` : `<p class="salle-note">${need}</p>`}
      </section>
      <section class="kpg-card">
        <div class="kpg-card-head"><h2>${T.rotHistoryTitle}</h2></div>
        ${history.length ? `<table class="kpg-rows salle-hist">
          <thead><tr><th>${T.kpiServers}</th>${history.map(h => `<th title="${pdsEsc(fmt(h.at))}">${pdsEsc(new Date(h.at).toLocaleDateString(loc, { weekday: 'short' }))}</th>`).join('')}</tr></thead>
          <tbody>${state.staff.slice(0, 8).map(sv => `<tr style="--chip:${pdsEsc(sv.color)};">
            <td><i class="salle-dot"></i> ${first(sv)}</td>
            ${history.map(h => {
              const z = h.servers && h.servers[sv.id];
              const zname = z ? zoneName(z) : '·';
              return `<td><span class="salle-z ${z ? zoneTag(z) : ''}" title="${pdsEsc(zname)}">${pdsEsc(zname.slice(0, 1))}</span></td>`;
            }).join('')}
          </tr>`).join('')}</tbody>
        </table>` : `<p class="salle-note">${pdsEsc(T.rotHistoryEmpty)}</p>`}
      </section>
    </div>
  `;
}

function pdsRenderActions(state, T) {
  const nv = pdsVersions(state).length;
  const dups = pdsDuplicateNums(state).length;
  const act = (id, label, cls) => `<button class="kb${cls || ''}" data-pds-action="${id}">${pdsEsc(label)}</button>`;
  const versions = act('versions', nv ? `${T.versions} · ${nv}` : T.versions);
  const rare = act('renumber', dups ? `${T.renumber} · ${T.dupShort(dups)}` : T.renumber)
    + act('open-wizard', T.wizTitle) + act('scan-salle', T.scanSalle) + act('reset', T.reset);
  const give = (cls) => `<button data-activation=money class="kb${cls}" data-pds-action="export">${pdsEsc(T.export)}</button>`;
  if (state.mode === 'rotate') {
    return Kiwi.pageMore(versions + give('') + rare)
      + `<button class="kb" data-pds-action="rotate-now"${pdsRotationPreview(state, 1).length ? '' : ' disabled'}>${pdsEsc(T.rotNow)}</button>`
      + act('rotate-configure', T.rotateTitle, ' atlas');
  }
  return Kiwi.pageMore(rare) + versions + give(' atlas');
}
