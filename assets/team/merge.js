/* Team edit provenance is saved beside, never inside, payroll cells or codes. */
(function (root) {
  'use strict';
  const snapshots = new WeakMap();
  /* Hours the time clock counted: this device copied them from the server, nobody typed them.
     An open clock-in grows every second, so two dashboards stamped two different values as two
     edits and said « deux modifications en même temps » at every login (29 Dec 2026). */
  const clocked = new Map();
  function clock(venue, hours) { clocked.set(venue, hours || {}); }
  function doc(state, venue) {
    return { members:state.byVenue[venue] || [], hours:state.hoursByVenue[venue] || {}, shifts:state.shiftsByVenue[venue] || {}, planning:state.planningByVenue[venue] || {}, fieldEdits:(state.mergeByVenue || {})[venue] };
  }
  function remember(state, venue) {
    let map = snapshots.get(state);
    if (!map) { map = new Map(); snapshots.set(state, map); }
    map.set(venue, JSON.parse(JSON.stringify(doc(state, venue))));
  }
  function stamp(state, venue) {
    const previous = snapshots.get(state)?.get(venue) || {};
    const next = root.KiwiFieldMerge.stamp(doc(state, venue), previous, 0, (path) => {
      const [part, id, day] = path, seen = part === 'hours' && path.length === 3 ? (clocked.get(venue) || {})[id] : null;
      return !!seen && seen[day] != null && seen[day] === ((state.hoursByVenue[venue] || {})[id] || {})[day];
    });
    (state.mergeByVenue || (state.mergeByVenue = {}))[venue] = next.fieldEdits;
    remember(state, venue);
  }
  /* Ceux qui sont partis se fusionnent par personne (former.js), pas champ par champ ; leurs heures restent. */
  function merge(a, b, removed, fillCodes) {
    const { former:left, ...mine } = a, { former:theirs, ...other } = b;
    const out = root.KiwiFieldMerge.merge(mine, other);
    out.former = root.KiwiTeamFormer.merge(left, theirs, removed);
    const gone = new Set(removed.map(r => r.id));
    out.removed = removed;
    out.members = (out.members || []).filter(m => !gone.has(m.id));
    if (fillCodes) out.members = fillCodes(fillCodes(out.members, b.members || []), a.members || []);
    const alive = new Set(out.members.map(m => m.id)), kept = new Set([...alive, ...out.former.map(m => m.id)]);
    ['hours','shifts'].forEach(k => { out[k] = out[k] || {}; Object.keys(out[k]).forEach(id => { if (!(k === 'hours' ? kept : alive).has(id)) delete out[k][id]; }); });
    out.planning = root.KiwiPlanningCore?.normalize(out.planning, out.members) || out.planning || {};
    root.KiwiFieldMerge.notice(out, 'team');
    return out;
  }
  function notice(doc) { root.KiwiFieldMerge?.notice(doc, 'team'); }
  /* Team-internal part: handed to team.js on the Kiwi namespace, like
     Kiwi.__teamProfileCore, instead of a new window global. */
  if (root.Kiwi) Object.defineProperty(root.Kiwi, '__teamMerge', { value: Object.freeze({ remember, stamp, merge, notice, clock }), configurable: true });
})(window);
