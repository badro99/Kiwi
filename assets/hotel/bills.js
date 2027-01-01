/* Hôtel · la note suit le client, et une note close reste écrite.
 *
 * Joué le 28 décembre 2026 : un client passé de la 101 à la 102 laissait sa note dans la 101. Elle y
 * restait après son départ, « Vente walk-in · 1 200 MAD », avec ses boutons Espèces et Carte : on
 * pouvait encaisser deux fois. La note était effacée ici, et la copie du serveur la ramenait. Une note
 * qui s'en va laisse donc une note close (sans ligne) dans l'ancienne chambre : plus récente, elle gagne.
 *
 * Une note close d'un séjour se garde un mois : la facture du client y lit son dîner et ce qu'il a réglé,
 * même quand un autre client dort déjà dans la chambre.
 *
 * Trouvé le 1er janvier 2027 par des soirées tirées au hasard : une vieille tablette ajoute un café à un
 * client déjà parti de la 101 ; sa note, plus récente, prenait la place de celle du client suivant, qui
 * disparaissait. La note évincée est mise de côté (`displaced`), puis `follow` la rend à son client. */
(window.__kiwiHotelSections ||= {}).bills = () => {
  'use strict';
  const MONTH = 31 * 864e5, ROOM = 100000;   // le document des chambres tient en 400 000 signes : les notes closes en prennent un quart au plus
  const list = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []).filter(Boolean);
  const at = (f) => +(f && f.updatedAt) || 0;
  const key = (f) => (f.stayId || '') + '|' + f.room;
  const word = (l) => [l.t, l.label, l.amt, l.src].join('|');

  /* Ce que `f` a de plus que `twin` : une consommation postée sur l'ancienne chambre, une ligne réglée là-bas. */
  function news(twin, f) {
    const left = list(twin.lines).slice(), more = [], paid = [];
    list(f.lines).forEach((l) => {
      const i = left.findIndex((x) => word(x) === word(l));
      if (i < 0) { more.push(l); return; }
      const [same] = left.splice(i, 1);
      if (l.paid === true && same.paid !== true) paid.push([same, l]);
    });
    return { more, paid };
  }

  function keep(closed, now) {
    const by = new Map();
    closed.forEach((f) => { if (f && f.closedAt && f.room && (!by.has(key(f)) || at(f) >= at(by.get(key(f))))) by.set(key(f), f); });
    let size = 0;
    return [...by.values()].filter((f) => !f.stayId || f.displaced || now - f.closedAt < MONTH).sort((a, b) => b.closedAt - a.closedAt).filter((f) => (size += JSON.stringify(f).length) <= ROOM);
  }

  function close(st, room, f, extra, stamp) {
    const closedAt = Math.max(stamp(), at(f) + 1);
    const rest = list(st.closedFolios).filter((x) => !(+x.room === +room && (!x.stayId || x.stayId === f.stayId)));
    st.closedFolios = keep(rest.concat({ ...f, room: +room, ...extra, closedAt, updatedAt: closedAt }), closedAt);
    if (st.folios) delete st.folios[room];
  }

  /* Deux copies du document des chambres : une note ouverte par chambre, la plus récente, et les notes closes de chaque séjour. */
  function merge(base, mine, theirs) {
    const out = base(mine, theirs), won = list(out && out.folios), ended = won.filter((f) => f.closedAt), has = new Set(won.map(key));
    const all = list(mine && mine.folios).concat(list(theirs && theirs.folios)).filter((f) => f.stayId);
    const lost = all.filter((f) => !f.closedAt && !has.has(key(f))).map((f) => ({ ...f, closedAt: at(f) || 1, displaced: true }));
    const older = keep(all.concat(lost), Date.now()).filter((f) => !has.has(key(f)) || (!f.displaced && !ended.some((x) => key(x) === key(f))));
    out.folios = older.concat(ended, won.filter((f) => !f.closedAt));
    return out;
  }

  /* Ce que `f` a de plus passe sur `open`, la note du même séjour. */
  function gather(open, f, stamp) {
    const { more, paid } = news(open, f);
    if (!more.length && !paid.length) return;
    open.lines = list(open.lines).concat(more);
    paid.forEach(([same, l]) => Object.assign(same, { paid: true, ...(l.paidBy ? { paidBy: l.paidBy } : {}), ...(l.paidAt ? { paidAt: l.paidAt } : {}) }));
    open.updatedAt = Math.max(stamp(), at(open) + 1);
  }

  /* La note d'une chambre renumérotée, ou d'un client qui change de chambre. */
  function move(st, from, to, stamp) {
    const f = st.folios[from];
    st.folios[to] = { ...f, room: +to, updatedAt: stamp() };
    close(st, from, f, { lines: [], movedTo: +to }, stamp);
  }

  function follow(st, stays, stamp) {
    const rooms = Object.values(st.rooms || {});
    let moved = false;
    for (const [n, f] of Object.entries(st.folios || {})) {
      const b = f && f.stayId ? stays.get(f.stayId) : null, to = b && rooms.find((r) => r.id === b.resourceId);
      if (!b) continue;
      const left = b.status === 'completed' && b.checkout;
      if (to && String(to.n) !== n) {
        const open = st.folios[to.n], mine = !!open && open.stayId === f.stayId;
        const twin = mine ? open : list(st.closedFolios).find((x) => x.stayId === f.stayId && +x.room !== +n && !x.movedTo);
        const { more } = twin ? news(twin, f) : { more: [] };
        if (mine) gather(open, f, stamp);
        if (twin && (mine || !more.length)) { close(st, n, f, { lines: [], movedTo: +to.n }, stamp); moved = true; continue; }
        if (b.status === 'checked_in' && !open) { move(st, n, to.n, stamp); moved = true; continue; }
      }
      /* Parti et soldé ailleurs (à la caisse, au dossier) : rien n'est plus à encaisser ici. Un départ forcé avec un reste garde sa note. */
      if (left && +b.checkout.at > 0 && b.checkout.forced !== true && (+b.checkout.owedCents <= 0 || b.checkout.settlement === 'account')) {
        close(st, n, f, { settlementAmount: 0, settlementMethod: null, settlementState: 'settled-elsewhere' }, stamp); moved = true;
      }
    }
    /* Une note évincée retourne à son client, dans la chambre où il dort. Chambre encore prise par une autre note : elle attend. */
    for (const f of list(st.closedFolios).filter((x) => x.displaced)) {
      const b = stays.get(f.stayId), to = b && b.status === 'checked_in' && rooms.find((r) => r.id === b.resourceId), open = to && st.folios[to.n];
      if (b && b.status === 'completed') { delete f.displaced; f.updatedAt = Math.max(stamp(), at(f) + 1); moved = true; continue; }   // parti : une note close comme une autre, gardée un mois
      if (!to || (open && open.stayId !== f.stayId)) continue;
      const { closedAt, displaced, ...note } = f;
      if (open) gather(open, note, stamp); else st.folios[to.n] = { ...note, room: +to.n, updatedAt: Math.max(stamp(), at(f) + 1) };
      st.closedFolios = list(st.closedFolios).filter((x) => x !== f);
      if (+f.room !== +to.n) st.closedFolios = keep(st.closedFolios.concat({ ...note, lines: [], movedTo: +to.n, closedAt: Math.max(stamp(), at(f) + 1), updatedAt: at(f) + 1 }), stamp());
      moved = true;
    }
    return moved;
  }

  return Object.freeze({ keep, close, merge, move, follow });
};
