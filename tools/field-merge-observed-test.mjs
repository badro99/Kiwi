#!/usr/bin/env node
/* B28 · A guest cancelled an online booking (H-5EA20815, 9 Nov 2026): reception, which had
 * touched nothing, got « Modifications simultanées… l'autre est gardée pour vérification ».
 * stamp() records a register for every field of the device's copy, edited or not, and merge()
 * filed a conflict whenever two registers differed, so a server-side change (guest cancel,
 * /api/hotel/stays) against a field the device only OBSERVED looked like a lost edit.
 * Runs the real assets/field-merge.js: an observed field changed by the server merges
 * silently; a field this device really edited still files the conflict. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ctx = { JSON, Object, Array, Set, Map, Number, String, Date, Math };

vm.runInNewContext(fs.readFileSync(new URL('../assets/field-merge.js', import.meta.url), 'utf8'), ctx);
const M = ctx.KiwiFieldMerge;
const clone = (x) => JSON.parse(JSON.stringify(x));
const T0 = 1794252074667, T1 = 1794252133994;

const booking = { id: 'bk-512319d0', code: 'H-5EA20815', source: 'public', status: 'confirmed', updatedAt: T0, customer: { name: 'TEST KIWI' } };
const base = { settings: { published: true, updatedAt: T0 - 5000 }, bookings: [booking] };

// The front desk saves an unrelated setting: its copy now carries registers for every field.
const desk = M.stamp({ ...clone(base), settings: { published: true, note: 'x', updatedAt: T0 + 10 } }, clone(base), T0 + 10);
// Meanwhile the guest cancels online: the server changes the booking, its journal untouched.
const server = clone(desk);
server.bookings[0] = { ...server.bookings[0], status: 'cancelled', updatedAt: T1 };
server.fieldEdits = clone(base.fieldEdits || { fields: [], conflicts: [] });

for (const [label, out] of [['desk ← server', M.merge(desk, server)], ['server ← desk', M.merge(server, desk)]]) {
  assert.equal(out.bookings[0].status, 'cancelled', label + ': the cancellation wins');
  assert.equal(out.settings.note, 'x', label + ': the desk setting is kept');
  assert.equal(out.fieldEdits.conflicts.length, 0, label + ': nothing the desk edited was lost: no warning');
}

// The desk really edits the status (checks the guest in) while the server cancels: that IS a conflict.
const edited = M.stamp({ ...clone(desk), bookings: [{ ...desk.bookings[0], status: 'checked_in', updatedAt: T0 + 20 }] }, clone(desk), T0 + 20);
const both = M.merge(edited, server);
assert.ok(both.fieldEdits.conflicts.some((c) => JSON.parse(c.field).includes('status')), 'a real edit of the status still files its conflict');

// The packed journal stays readable: an edited register keeps its mark through a round trip.
const again = M.merge(M.merge(edited, server), server);
assert.equal(again.fieldEdits.conflicts.length, both.fieldEdits.conflicts.length, 'the edit mark survives the packed journal: no new conflict on re-merge');

/* B3 · One device, one tab (yassine, 29 Nov): a reservation created at the desk, checked in 18 s
 * later, and « Modifications simultanées » with the journal holding the device's OWN « confirmed »
 * against the server's « checked_in ». The copy the desk keeps of a stay is what /api/hotel/stays
 * answered: reservations.js now records it as observed (at the record's time), not as an edit.
 * Real assets/reservations.js set() on the real field-merge.js, behind a stubbed KiwiStore. */
{
  let held = { v: 1, settings: { published: true, updatedAt: 1 }, services: [], resources: [], blocked: [], bookings: [] };
  const rctx = { console, JSON, Object, Array, Set, Map, Number, String, Date, Math, setTimeout: () => 0, clearTimeout() {}, location: { origin: 'https://kiwi.test' }, navigator: {},
    document: { addEventListener() {} }, addEventListener() {}, dispatchEvent() {}, CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } } };
  rctx.window = rctx; vm.createContext(rctx);
  vm.runInContext(fs.readFileSync(new URL('../assets/field-merge.js', import.meta.url), 'utf8'), rctx);
  rctx.KiwiVenue = { getVenue: () => 'v-yassine' };
  rctx.KiwiStore = { define: () => ({ get: () => JSON.parse(JSON.stringify(held)), set: (d) => { held = JSON.parse(JSON.stringify(d)); }, subscribe() {}, cloud: () => null }) };
  vm.runInContext(fs.readFileSync(new URL('../assets/reservations.js', import.meta.url), 'utf8'), rctx, { filename: 'assets/reservations.js' });
  const R = rctx.KiwiReservations, FM = rctx.KiwiFieldMerge;
  const created = 1795954229000, checkedIn = 1795954247132;
  const stay = { id: 'bk-a4c620e1', code: 'H-A4C620E1', status: 'confirmed', source: 'staff', serviceId: 'type-std', resourceId: 'room:mw9he2lt:102', customer: { name: 'TEST KIWI' },
    startAt: created + 864e5, endAt: created + 2 * 864e5, partySize: 1, createdAt: created, updatedAt: created, hotel: { checkIn: '2026-11-29', checkOut: '2026-11-30', nights: 1, total: 600, channel: 'direct' } };
  // The desk saves the dossier: the server answers with the stay, the desk keeps that copy.
  const doc = R.get(); doc.bookings.push(clone(stay)); R.set(doc);
  // 18 s later the desk checks the guest in: /api/hotel/stays writes the server copy (no journal).
  const server = clone(held); server.bookings[0] = { ...server.bookings[0], status: 'checked_in', updatedAt: checkedIn };
  delete server.fieldEdits;
  for (const [label, out] of [['desk ← server', R.merge(held, server)], ['server ← desk', R.merge(server, held)]]) {
    assert.equal(out.bookings[0].status, 'checked_in', label + ': the check-in stands');
    assert.equal(out.fieldEdits.conflicts.length, 0, label + ': the desk\'s own sequence is no « Modifications simultanées »');
  }
  // Then the folio Départ (server again), merged over the desk copy that kept the check-in.
  const after = R.merge(held, server), gone = clone(after);
  gone.bookings[0] = { ...gone.bookings[0], status: 'completed', updatedAt: checkedIn + 60000 };
  delete gone.fieldEdits;
  assert.equal(R.merge(after, gone).fieldEdits.conflicts.length, 0, 'nor after the departure');
  assert.equal(R.merge(after, gone).bookings[0].status, 'completed');
  // An appointment (no hotel stay) edited on this device is still an edit: a concurrent server change files the conflict.
  const appt = { id: 'bk-rdv', code: 'R-1', status: 'confirmed', source: 'staff', serviceId: 'svc', resourceId: 'res', customer: { name: 'Client' }, startAt: created + 864e5, endAt: created + 864e5 + 36e5, partySize: 1, createdAt: created, updatedAt: created };
  held = { ...held, bookings: [...held.bookings, appt] };
  const base2 = clone(held), mine = clone(held);
  mine.bookings[1] = { ...mine.bookings[1], note: 'Allergie', updatedAt: created + 5000 };
  const desk2 = FM.stamp(mine, base2, created + 5000);
  const srv2 = clone(base2); srv2.bookings[1] = { ...srv2.bookings[1], note: 'Annulé ?', updatedAt: Date.now() + 864e5 }; delete srv2.fieldEdits;
  assert.ok(FM.merge(desk2, srv2).fieldEdits.conflicts.some((c) => JSON.parse(c.field).includes('note')), 'a real edit is still journaled');
}

console.log('✓ field-merge-observed: a server-side change to a field this device only observed merges silently; a real concurrent edit is still journaled');
