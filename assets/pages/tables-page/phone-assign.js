
const PDS_PHONE_STR = {
  fr: { title: 'Affectation des tables', sub: (n, u) => `${n} table${n > 1 ? 's' : ''} · ${u} sans serveur`,
        note: 'Le plan de salle se dessine sur ordinateur ou tablette. Ici, touchez un serveur, puis ses tables.',
        noStaff: 'Aucun serveur dans l’équipe. Ajoutez-en un depuis Équipe, avec le rôle Serveur.',
        noTables: 'Aucune table sur le plan. Dessinez la salle depuis un ordinateur.', reading: 'Lecture du plan de salle…',
        count: (n, c) => `${n} table${n > 1 ? 's' : ''} · ${c} couverts`, none: 'Aucune table',
        pick: 'Touchez les tables de ce serveur. Une table peut avoir jusqu’à 3 serveurs.',
        full: 'Cette table a déjà 3 serveurs', unassigned: 'Sans serveur' },
  en: { title: 'Table assignment', sub: (n, u) => `${n} table${n === 1 ? '' : 's'} · ${u} unassigned`,
        note: 'The floor plan is drawn on a computer or tablet. Here, tap a server, then their tables.',
        noStaff: 'No servers in the team yet. Add one from Team with the Server role.',
        noTables: 'No tables on the plan yet. Draw the room from a computer.', reading: 'Reading the floor plan…',
        count: (n, c) => `${n} table${n === 1 ? '' : 's'} · ${c} covers`, none: 'No tables',
        pick: 'Tap this server’s tables. A table can have up to 3 servers.',
        full: 'This table already has 3 servers', unassigned: 'Unassigned' },
  ar: { title: 'توزيع الطاولات', sub: (n, u) => `${n} طاولة · ${u} بدون نادل`,
        note: 'يُرسم مخطط القاعة من الحاسوب أو اللوحة. هنا اختر نادلاً ثم طاولاته.',
        noStaff: 'لا يوجد نُدُل في الفريق بعد. أضف واحداً من صفحة الفريق بدور نادل.',
        noTables: 'لا توجد طاولات في المخطط بعد. ارسم القاعة من الحاسوب.', reading: 'جارٍ قراءة مخطط القاعة…',
        count: (n, c) => `${n} طاولة · ${c} مقعد`, none: 'لا طاولات',
        pick: 'اختر طاولات هذا النادل. يمكن أن يكون للطاولة حتى 3 نُدُل.',
        full: 'لهذه الطاولة 3 نُدُل بالفعل', unassigned: 'بدون نادل' },
};
function pdsPhoneWanted() { return tableDrawing().pdsPhoneWanted.apply(this, arguments); }
function pdsInitials() { return tableDrawing().pdsInitials.apply(this, arguments); }
function pdsTableNum() { return tableDrawing().pdsTableNum.apply(this, arguments); }
/* Sur le téléphone du patron, la salle en direct passe avant l'affectation :
   les additions demandées d'abord, puis chaque table ouverte. Rien sans
   caisse (démo, hors ligne) · le badge le dit. */
function pdsPhoneLive(state) {
  const T = PDS_STR[trLang()] || PDS_STR.fr;
  if (!(PDS_LIVE && PDS_LIVE.live)) {
    return `<div class="pdsp-live" data-pdsp-live>${pdsLiveBadge(T)}</div>`;
  }
  const rank = { bill: 0, ordering: 1, occupied: 2, paid: 3, reserved: 4 };
  const open = state.tables.map(t => ({ t, e: pdsEff(t) }))
    .filter(r => rank[r.e.status] != null)
    .sort((a, b) => rank[a.e.status] - rank[b.e.status]
      || String(pdsTableNum(a.t)).localeCompare(String(pdsTableNum(b.t)), undefined, { numeric: true }));
  const rows = open.map(({ t, e }) => {
    const si = e.since && e.status !== 'reserved' ? pdsSince(e.since) : null;
    const meta = [pdsStatusLabel(e.status, T)];
    if (e.covers && e.status !== 'reserved') meta.push(T.coversNow(e.covers, pdsGeom(t).seats));
    if (si) meta.push(si.check ? T.checkTable : `\u2066${si.label}\u2069`);
    return `<div class="salle-row${e.status === 'bill' ? ' urgent' : ''}" data-kpg-row><b>${pdsEsc(pdsTableNum(t))}</b><span>${pdsEsc(meta.join(' · '))}</span>${e.billCents ? `<em>${pdsEsc(T.mad(e.billCents / 100))}</em>` : ''}</div>`;
  }).join('');
  return `<section class="kpg-card" data-pdsp-live>
    <div class="kpg-card-head"><h2>${pdsEsc(T.liveTitle)}</h2>${pdsLiveBadge(T)}</div>
    ${rows || `<p class="salle-note">${pdsEsc(T.liveAllFree)}</p>`}
  </section>`;
}
function pdsPhoneBody() { return tableDrawing().pdsPhoneBody.apply(this, arguments); }
function pdsOpenPhoneAssign(state, v, read) {
  const words = PDS_PHONE_STR[trLang()] || PDS_PHONE_STR.fr;
  /* Un téléphone qui n'a jamais vu ce plan part d'une salle vide : tant que le serveur n'a pas
     répondu, la page dit qu'elle lit, jamais « 0 table ». */
  let P = read && !state.tables.length ? { ...words, wait: true, noTables: words.reading } : words;
  const free = () => state.tables.filter(t => !pdsServerIds(t).length).length;
  const subtitle = () => P.wait ? v.name : `${v.name} · ${P.sub(state.tables.length, free())}`;
  let openSid = state.staff.length === 1 ? String(state.staff[0].id) : null;
  const dr = window.Kiwi.appPage('tables', {
    title: P.title,
    subtitle: subtitle(),
    body: `<div data-pds-body>${pdsPhoneBody(state, P, openSid)}</div>`,
  });
  if (!dr || !dr.el) return;
  /* La salle en direct : seul le bloc du haut est remplacé, jamais la
     liste qu'on est en train de toucher (un rebuild sous le doigt avale
     le tap). */
  const repaintLive = () => {
    const host = dr.el.querySelector('[data-pdsp-live]');
    if (!host) return;
    const html = pdsPhoneLive(state);
    if (html === lastLive) return;
    lastLive = html;
    host.outerHTML = html;
  };
  let lastLive = '';
  pdsIndexBookings(state);
  const unwatch = window.KiwiFloorLive ? window.KiwiFloorLive.watch((d) => { PDS_LIVE = d; repaintLive(); }) : null;
  pdsOnLeave(dr.el, () => {
    try { unwatch && unwatch(); } catch (_) {}
    try { pdsSave(state); } catch (_) {}
    if (pdsLive === state) pdsLive = null;
  });
  const paint = () => {
    const restoreFocus = pdsRememberFocus(dr.el);
    const y = window.scrollY;
    dr.el.querySelector('[data-pds-body]').innerHTML = pdsPhoneBody(state, P, openSid);
    pdsSetHead(dr.el, subtitle());
    window.scrollTo({ top: y });
    restoreFocus();
  };
  /* Le plan ou l'équipe arrivent du serveur : la page ouverte se repeint, comme sur ordinateur. */
  state._refresh = () => { if (state.tables.length) P = words; if (dr.el.isConnected) paint(); };
  if (P.wait) Promise.resolve(read).finally(() => { P = words; state._refresh(); });
  dr.el.addEventListener('click', (e) => {
    const head = e.target.closest('[data-pdsp-srv]');
    if (head) {
      const sid = head.getAttribute('data-pdsp-srv');
      openSid = openSid === sid ? null : sid;
      paint();
      const sec = dr.el.querySelector(`[data-pdsp-srv="${CSS.escape(sid)}"]`);
      if (sec && openSid) sec.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      return;
    }
    const cell = e.target.closest('[data-pdsp-t]');
    if (!cell || !openSid) return;
    const tid = cell.getAttribute('data-pdsp-t');
    const t = state.tables.find(o => String(o.id) === tid);
    if (!t) return;
    const ids = pdsServerIds(t);
    if (ids.includes(openSid)) pdsSetServerIds(t, ids.filter(id => id !== openSid));
    else if (ids.length >= PDS_MAX_TABLE_SERVERS) { Kiwi.toast(P.full, { type: 'info', duration: 1600 }); return; }
    else pdsSetServerIds(t, ids.concat(openSid));
    /* A chip toggle is a Choose, on the confirmed tap (design 2027, §20.3). */
    try { if (window.KiwiHaptics) window.KiwiHaptics.play('Choose', window.KiwiHaptics.gid('table-servers'), { trigger: 'tap', eventTimeStamp: e.timeStamp }); } catch (_) {}
    try { pdsSave(state); } catch (_) {}
    paint();
  });
}
