/* Kiwi · the sample café has a room, and its tables live the day of its tickets.
 *
 * A table is taken from the moment its guests sat down until their ticket is paid: the very tickets of the home and of
 * the orders (assets/demoClock.js › seat). So its bill, once paid, is a sale of the day, and « 3 services » on a table is
 * three tickets one can open. The room itself is an ordinary plan, written once through the plan's own storage: from
 * then on it is to move, rename or empty. Local sample only, never in a real shop. */
(() => {
  'use strict';
  const root = document.documentElement; if (!root.classList.contains('kiwi-local-demo')) return;
  const SHOP = 'cafeAtlas', KEY = 'kiwiPlanDeSalle:' + SHOP, W = window, MIN = 6e4, here = () => W.KiwiDemoClock && W.KiwiDayReport && W.KiwiVenue && W.KiwiVenue.getVenue() === SHOP && !W.KiwiEnv.isReal();

  /* ── the plan: a room with its bench and its kitchen, a terrace, a bar ── */
  const STAFF = [['fatima', 'Fatima Khalki', '#0B6E4F'], ['lina', 'Lina Saidi', '#7A5C9E'], ['hamid', 'Hamid Jelloul', '#8A6A45'], ['youssef', 'Youssef Amrani', '#053B2C'], ['sofia', 'Sofia Belkadi', '#C4784F']];
  /* a table is held by whoever is on shift at that hour (demoClock.js › ROTA) */
  const boss = (n, h) => STAFF.find((s) => s[1] === W.KiwiDemoClock.serving(n, h))[0], hourNow = () => W.KiwiDayReport.hourOf(Date.now());
  const plan = () => {
    const T = { z1: [['1', 'round4', 64, 96], ['2', 'round4', 216, 96], ['3', 'round2', 372, 104], ['4', 'sq4', 512, 96], ['5', 'round6', 70, 240], ['6', 'round4', 252, 248], ['7', 'rect6', 412, 260], ['8', 'round2', 634, 256], ['9', 'rect8', 88, 414], ['10', 'round4', 340, 402], ['11', 'sq2', 508, 410], ['12', 'round4', 648, 376]], z2: [['21', 'round2', 76, 76], ['22', 'round4', 226, 68], ['23', 'round4', 408, 116], ['24', 'round6', 588, 60], ['25', 'rect4', 112, 268], ['26', 'rect4', 350, 268], ['27', 'round4', 588, 256]], z3: [['B1', 'bar', 116, 152], ['B2', 'bar', 246, 152], ['B3', 'bar', 376, 152], ['B4', 'high', 132, 292], ['B5', 'high', 346, 292]] };
    const E = { z1: [['banquette', 44, 14, 580, 50, '#8A6A45'], ['cuisine', 684, 14, 182, 150, '#E0D7C4'], ['passe', 684, 170, 182, 14, '#BFA86A'], ['comptoir', 806, 226, 54, 176, '#3A3128', ''], ['caisse', 806, 412, 54, 48, '#1F2820'], ['porte', 688, 526, 92, 14, '#8A6A45'], ['plante', 14, 478, 50, 50, '#0B6E4F'], ['plante', 810, 478, 50, 50, '#0B6E4F'], ['colonne', 580, 356, 30, 30, '#E0D7C4']], z2: [['plante', 786, 44, 58, 58, '#0B6E4F'], ['plante', 786, 132, 58, 58, '#7A9E8E'], ['plante', 786, 220, 58, 58, '#0B6E4F'], ['plante', 786, 308, 58, 58, '#7A9E8E'], ['garde', 40, 430, 804, 10, '#8A6A45'], ['porte', 404, 0, 92, 14, '#8A6A45']], z3: [['vitrine', 70, 14, 420, 30, '#BFD9E8'], ['comptoir', 70, 70, 420, 58, '#3A3128', ''], ['plante', 502, 330, 50, 50, '#0B6E4F']] };
    const ROOM = { z1: { floor: '#EFE7D6', finish: 'bois', w: 880, h: 540 }, z2: { floor: '#CFC0A6', finish: 'carreaux', w: 880, h: 460 }, z3: { floor: '#C9A46B', finish: 'bois', w: 570, h: 400 } }, h = hourNow();
    let k = 0, q = 0; return { v: 2, zones: [['z1', 'Salle principale'], ['z2', 'Terrasse'], ['z3', 'Bar']].map(([id, name]) => ({ id, name, room: { wallW: 2, ...ROOM[id] } })), activeZone: 'z1', tables: Object.keys(T).flatMap((z) => T[z].map(([num, type, x, y]) => ({ id: 't' + ++k, zone: z, type, x, y, num, status: 'free', server: boss(num, h), servers: [boss(num, h)], notes: '', rot: 0 }))),
      elements: Object.keys(E).flatMap((z) => E[z].map(([type, x, y, w, h, color, label], i) => ({ id: 'em' + ++q + '_s', zone: z, type, x, y, w, h, rot: 0, color, label: label == null ? null : label, z: i, locked: false }))), staff: STAFF.map(([id, name, color]) => ({ id, name, role: '', color })), rotation: { period: 'shift', strategy: 'zones', enabled: true, auto: false }, history: [], snap: true, mode: 'layout' };
  };
  /* the evening team takes over the day's tables, unless someone has shared them out themselves */
  const OLD = (n) => (n[0] === 'B' ? 'youssef' : n > 20 ? 'sofia' : n > 6 ? 'hamid' : 'fatima');
  const relay = (p) => { const T = (p.tables || []).filter((t) => /^(B?\d+)$/.test(t.num)), as = (f) => T.length > 20 && T.every((t) => (t.servers || []).length === 1 && t.servers[0] === f(t.num)), h = hourNow(); if (as((n) => boss(n, h)) || ![OLD, ...[8, 12, 15, 20].map((x) => (n) => boss(n, x))].some(as)) return; T.forEach((t) => { t.server = boss(t.num, h); t.servers = [t.server]; }); STAFF.forEach(([id, name, color]) => { if (!(p.staff || []).some((s) => s.id === id)) (p.staff = p.staff || []).push({ id, name, role: '', color }); }); localStorage.setItem(KEY, JSON.stringify(p)); };
  /* once, and never over a room someone has touched: the old sample, still as it came, gives way */
  const put = () => { if (!here()) return; try { const p = JSON.parse(localStorage.getItem(KEY) || 'null'), old = p && p.tables && p.tables.length === 24 && [['t1', 80, 80], ['t9', 176, 400], ['t13', 96, 96], ['t24', 500, 200]].every(([id, x, y]) => p.tables.some((t) => t.id === id && t.x === x && t.y === y)); if (!p || old) localStorage.setItem(KEY, JSON.stringify(plan())); else relay(p); } catch (_) { /* that page draws its own */ } };

  /* ── the room now ── */
  const live = () => {
    if (!here()) return null; const R = W.KiwiDayReport, day = R.today(), B = R.dayBounds(day), now = Date.now(), tables = {}, sums = {};
    W.KiwiDemoClock.ledger(day).forEach((r) => {
      if (!r.table) return; if (r.ts <= now) { const s = sums[r.table] || (sums[r.table] = { turns: 0, open: 0, min: 0, revenueCents: 0 }); s.turns++; s.min += (r.ts - r.seatedAt) / MIN; s.revenueCents += Math.round(r.amount * 100); if (now - r.ts < 4 * MIN) tables[r.table] = { status: 'khlass', since: r.seatedAt, covers: r.guests, billCents: 0, askBill: false }; return; }
      if (r.seatedAt > now) return; const gone = (now - r.seatedAt) / (r.ts - r.seatedAt), ask = r.ts - now < 6 * MIN, new0 = now - r.seatedAt < 6 * MIN; /* the last line of a ticket is ordered late in the meal */ const cut = r.lines.length > 1 && gone < .6 ? r.lines[r.lines.length - 1].total : 0;
      tables[r.table] = { status: ask ? 'bgha-ykhlass' : new0 ? 'a-commander' : 'ka-yaklo', since: r.seatedAt, covers: r.guests, billCents: new0 ? 0 : Math.round((r.amount - cut) * 100), askBill: ask }; });
    const stats = {}; Object.keys({ ...sums, ...tables }).forEach((k) => { const s = sums[k] || { turns: 0, min: 0, revenueCents: 0 }; stats[k] = { turns: s.turns, open: tables[k] && tables[k].status !== 'khlass' ? 1 : 0, avgMinutes: s.turns ? Math.round(s.min / s.turns) : 0, revenueCents: s.revenueCents }; });
    return { ok: true, live: true, stale: false, tables, stats, dayStart: B.from, dayEnd: B.to, partial: {}, tillSeen: now, at: now, skew: 0 };
  };
  /* what its kitchen has in hand: the guests of a table order six minutes after they sat down (before that, the plan
     says « à commander »), a paid takeaway is made at once. Coffee is quick, a dish takes ten to sixteen minutes. */
  const kitchen = () => {
    if (!here()) return null; const now = Date.now(), O = [], cup = (L) => L.every((l) => ['Boissons', 'Drinks', 'المشروبات'].includes(l.cat));
    W.KiwiDemoClock.ledger(W.KiwiDayReport.today()).forEach((r) => {
      const from = r.table ? r.seatedAt + 6 * MIN : r.ts; if (from > now || now - from > 40 * MIN || r.table && r.ts < now) return; const L = r.table && r.lines.length > 1 ? r.lines.slice(0, -1) : r.lines, x = Math.floor(from / 1000) % 97, made = from + (cup(L) ? 2 + x % 4 : x % 19 === 0 ? 24 : 10 + x % 7) * MIN; if (now > made + (1 + x % 4) * MIN) return;
      O.push({ id: r.id, number: r.table ? '' : r.ref, mode: r.table ? 'table' : 'takeout', table: r.table || '', channel: r.channel, status: now < made ? 'accepted' : 'ready', created_ts: from, updated_ts: now < made ? from : made, lines: L.map((l) => ({ name: l.name, qty: l.qty, stationReady: now >= made })) }); });
    /* its kitchen says « ready » */
    return { ok: true, now, orders: O.concat({ id: 'said', status: 'served', kitchen_done_ts: 1, lines: [] }) };
  };
  addEventListener('kiwi:sample', (e) => { if (e.detail.page === 'kitchen' && root.hasAttribute('data-sky') && here()) e.detail.take(kitchen); });
  addEventListener('kiwi:sample', (e) => { if (e.detail.page === 'floor' && root.hasAttribute('data-sky') && here()) e.detail.take(live); });
  put(); document.addEventListener('kiwi:dashboard-owners-ready', put, { once: true }); addEventListener('kiwi:venuechange', () => setTimeout(put));
})();
