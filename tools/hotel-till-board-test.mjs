import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const business = require('../assets/kit/business-day.js');
const window = { KiwiCloudDoc: { currentSlug: () => 'hotel' }, KiwiDayReport: { businessDay: (t) => business.businessDate(t, 5, 'UTC') } };
let now = Date.parse('2026-11-30T04:59:00Z');
class Clock extends Date { static now() { return now; } }
let result = { ok: true, json: async () => ({ stays: [
  { id: 'a', resourceId: 'r', customer: { name: 'Guest' }, hotel: { checkIn: '2026-11-29', checkOut: '2026-11-30' }, status: 'checked_in', startAt: now, endAt: now },
  { id: 'b', resourceId: 'r', customer: { name: 'Other' }, hotel: { checkIn: '2026-11-30', checkOut: '2026-12-01' }, status: 'confirmed' },
  { id: 'c', hotel: { checkIn: '2026-11-30' }, status: 'cancelled' },
] }) };
let refresh;
const document = { addEventListener: (_, fn) => { refresh = (detail) => fn({ detail }); } };
const context = vm.createContext({ window, document, Date: Clock, fetch: async () => result });
vm.runInContext(fs.readFileSync(new URL('../assets/pos-hotel/stays-board.js', import.meta.url), 'utf8'), context);
const board = { demo: false, arrivals: [], departures: [], rooms: { 1: { id: 'r', n: 1 } }, onChange() {} };
await refresh(board);
assert.equal(board.arrivals[0].id, 'a'); assert.equal(board.arrivals[0].done, true); assert.equal(board.departures.length, 0);
now = Date.parse('2026-11-30T05:00:00Z');
await refresh(board);
assert.equal(board.arrivals.length, 1); assert.equal(board.arrivals[0].id, 'b'); assert.equal(board.departures[0].id, 'a');
const before = JSON.stringify(board.arrivals); result = { ok: false };
await refresh(board); assert.equal(JSON.stringify(board.arrivals), before);
board.demo = true; result = { ok: true, json: async () => ({ stays: [] }) };
await refresh(board); assert.equal(JSON.stringify(board.arrivals), before);
console.log('hotel till board: passed');
