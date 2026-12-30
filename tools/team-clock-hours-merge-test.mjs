#!/usr/bin/env node
/* 29 Dec 2026 · « Équipe : deux modifications en même temps » came up at every login. A clock-in
 * never closed keeps counting, and each dashboard stamped the value it had read as its own edit.
 * Runs the real field-merge.js and team/merge.js as two devices: hours read from the time clock
 * merge without a word; the same cell typed by two people is still reported. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (f) => fs.readFileSync(new URL('../assets/' + f, import.meta.url), 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));
const V = 'v1', DAY = '2026-08-21';
function device(saved) {
  const said = [];
  const w = { console, Kiwi: { toast: (m) => said.push(m) }, KiwiTeamFormer: { merge: () => [] } };
  w.window = w; w.globalThis = w; vm.createContext(w);
  vm.runInContext(read('field-merge.js'), w); vm.runInContext(read('team/merge.js'), w);
  const M = w.Kiwi.__teamMerge;
  const state = { byVenue: { [V]: plain(saved.members) }, hoursByVenue: { [V]: plain(saved.hours) }, shiftsByVenue: {}, planningByVenue: {}, mergeByVenue: { [V]: saved.fieldEdits && plain(saved.fieldEdits) } };
  M.remember(state, V);
  const set = (h) => { state.hoursByVenue[V] = { m1: { ...state.hoursByVenue[V].m1, [DAY]: h } }; };
  return {
    said, state,
    clock(h) { set(h); M.clock(V, { m1: { [DAY]: h } }); },
    type: set,
    save() { M.stamp(state, V); return plain({ members: state.byVenue[V], hours: state.hoursByVenue[V], shifts: {}, planning: {}, fieldEdits: state.mergeByVenue[V] }); },
    take(mine, theirs) { return plain(M.merge(mine, theirs, [], null)); },
  };
}
const base = { members: [{ id: 'm1', firstName: 'A' }], hours: { m1: { [DAY]: 3100 } } };

{
  const a = device(base), b = device(base);
  a.clock(3116.78); const da = a.save();
  b.clock(3126.41); const db = b.save();
  const out = b.take(db, da);
  assert.equal(b.said.length, 0, 'two dashboards that only read the time clock: no message');
  assert.equal(out.fieldEdits.conflicts.length, 0, 'and nothing filed as a conflict');
  assert.equal(device(base).take(da, db).hours.m1[DAY], out.hours.m1[DAY], 'both sides settle on the same hours');
}
{
  const a = device(base), b = device(base);
  a.clock(3116.78); a.type(8); const da = a.save();
  b.clock(3126.41); b.type(9); const db = b.save();
  const out = b.take(db, da);
  assert.equal(b.said.length, 1, 'two people typing the same day: still said, once');
  assert.ok([8, 9].includes(out.hours.m1[DAY]));
}
{
  const a = device(base), b = device(base);
  a.clock(3116.78); a.type(8); const da = a.save();
  b.clock(3126.41); const db = b.save();
  assert.equal(b.take(db, da).hours.m1[DAY], 8, 'a typed correction wins over the clock');
  assert.equal(b.said.length, 0);
}
console.log('team-clock-hours-merge-test: ok');
