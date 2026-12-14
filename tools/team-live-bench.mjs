// /usr/local/bin/node tools/team-live-bench.mjs [days] [iterations]
import assert from 'node:assert/strict';
import { fixture } from './team-live-fixture.mjs';
import { onRequestGet as before } from './team-live-before.mjs';
import { onRequestGet as after } from '../functions/api/team/live.js';

const f = await fixture(Number(process.argv[2] || 30));
const runs = Number(process.argv[3] || 300);
console.log(f.entries.length, 'punches,', runs, 'calls per case. CPU ms/call, excluding fixture writes.');
const a = JSON.stringify({ entries: f.entries });
f.entries.at(-2).pauseTs = Date.now() - 5000;
const b = JSON.stringify({ entries: f.entries });
const header = 'X-Kiwi-Presence';
for (const [label, handler] of [['before', before], ['after', after]]) {
  for (const till of [true, false]) {
    const headers = till && handler === after ? { [header]: '1' } : {};
    const options = { auth: till ? f.till : f.owner, headers };
    for (const changed of [false, true]) {
      let micros = 0;
      f.write('attendance', a);
      for (let i = -30; i < runs; i++) {
        if (changed) f.write('attendance', i % 2 ? a : b);
        const start = process.cpuUsage();
        const res = await f.get(handler, options);
        const elapsed = process.cpuUsage(start);
        if (i >= 0) micros += elapsed.user + elapsed.system;
        assert.equal(res.status, !changed && i > -30 && headers[header] ? 204 : 200);
        if (headers[header] && res.status === 200) {
          headers[header] = res.headers.get(header);
          assert.ok(headers[header]);
        }
      }
      console.log(label, till ? 'till' : 'owner', changed ? 'one pause/resume' : 'idle', (micros / runs / 1000).toFixed(3));
    }
  }
}
f.db.close();
