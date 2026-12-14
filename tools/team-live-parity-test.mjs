// GET /api/team/live (14 déc. 2026 : 39 000 sondages par jour, presque tous de
// la caisse appairée toutes les 5 s, ~7 ms de CPU chacun). Les quatre documents
// sont lus en une requête, et une caisse qui renvoie la révision qu'elle a déjà
// reçoit 204 tant que l'équipe et les pointages n'ont pas bougé : elle ne
// repeint que les membres et l'historique, qui ne dépendent que de ces
// documents. Ce test rejoue l'ancien gestionnaire (tools/team-live-before.mjs,
// figé à 35bbf9248) et exige la même réponse, octet pour octet, pour chaque
// appelant ; puis il vérifie quand le 204 est permis et quand il ne l'est pas.
import assert from 'node:assert/strict';
import { onRequestGet as before } from './team-live-before.mjs';
import { onRequestGet as after } from '../functions/api/team/live.js';
import { fixture, shop } from './team-live-fixture.mjs';

const realNow = Date.now;
const T = realNow();
let passed = 0;
async function answer(res) {
  return { status: res.status, body: await res.text(), cache: res.headers.get('Cache-Control'), type: res.headers.get('Content-Type') };
}

const scenes = {
  'a working team': () => {},
  'no documents at all': (f) => { f.db.exec("DELETE FROM store_docs"); },
  'only the employee-access roster': (f) => { f.db.exec("DELETE FROM store_docs WHERE feature = 'team'"); },
  'unreadable attendance': (f) => { f.write('attendance', '{not json'); },
  'attendance that is not an object': (f) => { f.write('attendance', '[1,2]'); },
  'no corrections ledger': (f) => { f.db.exec("DELETE FROM store_docs WHERE feature = 'attendance-corrections'"); },
};
for (const [label, setup] of Object.entries(scenes)) {
  for (const who of ['till', 'owner', 'neighbour', 'till asking with an old revision', 'till asking with a forged revision']) {
    const results = [];
    for (const handler of [before, after]) {
      Date.now = () => T;
      const f = await fixture(10);
      setup(f);
      try {
        const headers = who === 'till asking with an old revision' ? { 'X-Kiwi-Presence': 'p1/till/' + shop + '/1.0.1/-/-/-/-' }
          : who === 'till asking with a forged revision' ? { 'X-Kiwi-Presence': 'p1/till/team-neighbour/1.0.1/-/-/-/-' } : {};
        const auth = who === 'owner' ? f.owner : who === 'neighbour' ? f.neighbour : f.till;
        results.push(await answer(await f.get(handler, { auth, headers })));
      } finally { Date.now = realNow; }
      f.db.close();
    }
    assert.deepEqual(results[1], results[0], `${label} · ${who}: same answer as before`);
    passed++;
  }
}

/* Le 204 : seulement à la caisse appairée qui renvoie exactement la révision reçue. */
{
  Date.now = () => T;
  const f = await fixture(10);
  try {
    const first = await f.get(after, { headers: { 'X-Kiwi-Presence': '1' } });
    assert.equal(first.status, 200);
    const revision = first.headers.get('X-Kiwi-Presence');
    assert.match(revision, /^p1\/till\/team-bench\//, 'the till receives a revision');
    const same = await f.get(after, { headers: { 'X-Kiwi-Presence': revision } });
    assert.equal(same.status, 204, 'nothing moved: 204');
    assert.equal(await same.text(), '', '204 carries nothing');
    assert.equal(same.headers.get('Cache-Control'), 'no-store');

    const owner = await f.get(after, { auth: f.owner, headers: { 'X-Kiwi-Presence': revision } });
    assert.equal(owner.status, 200, 'the owner dashboard always gets the full answer');
    assert.equal(owner.headers.get('X-Kiwi-Presence'), null, 'and never a revision');
    const neighbour = await f.get(after, { auth: f.neighbour, merchant: shop, headers: { 'X-Kiwi-Presence': revision } });
    assert.notEqual(neighbour.status, 204, "another shop's till never gets a 204 for this shop");

    for (const [what, change] of [
      ['a clock-in', () => { const doc = JSON.parse(f.db.prepare("SELECT data FROM store_docs WHERE feature='attendance'").get().data); doc.entries.push({ id: 'new', memberId: 'm9', inTs: T, outTs: 0 }); f.write('attendance', doc); }],
      ['a roster edit', () => f.write('team', { members: f.members.slice(0, 5) })],
      ['a new access list', () => f.write('employee-access', { members: f.members.slice(0, 3) })],
      ['a correction request', () => f.write('attendance-corrections', { items: [{ id: 'z', status: 'pending', memberId: 'm1' }] })],
      ['a message', () => f.write('team-messages', { messages: [{ id: 'n', target: 'ALL', ts: T, text: 'Fermeture' }] })],
    ]) {
      const known = (await f.get(after, { headers: { 'X-Kiwi-Presence': '1' } })).headers.get('X-Kiwi-Presence');
      change();
      const res = await f.get(after, { headers: { 'X-Kiwi-Presence': known } });
      assert.equal(res.status, 200, `${what} gives the till a full answer again`);
      assert.notEqual(res.headers.get('X-Kiwi-Presence'), known, `${what} moves the revision`);
    }
    passed++;
  } finally { Date.now = realNow; }
  f.db.close();
}

/* Le client : sur 204 il repeint avec la dernière réponse complète, rien d'autre. */
{
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../assets/caisse/catalogue.js', import.meta.url), 'utf8');
  assert.match(src, /response\.status === 204\) return applyLiveTeam\(last\)/, 'a 204 repaints the last full answer');
  assert.match(src, /'X-Kiwi-Presence': last\?\.revision \|\| '1'/, 'the till sends the revision it holds');
  passed++;
}
console.log(`✓ team/live parity: ${passed} checks, same answers as the previous handler, 204 only for an unchanged till`);
