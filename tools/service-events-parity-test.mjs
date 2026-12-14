// GET /api/service/events (14 déc. 2026 : 31 000 sondages par jour, ~5,6 ms de
// CPU). Deux lectures D1 devenues conditionnelles : les visites ouvertes ne sont
// lues que s'il y a un appel de table à croiser, et les pointages du téléphone
// serveur que si la relève d'un collègue en pause peut changer ce qu'il voit.
// Ce test rejoue l'ancien gestionnaire (tools/service-events-before.mjs, figé à
// 35bbf9248) et exige la même réponse dans chaque cas. Données synthétiques.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { employeeToken, employeeCookie, tillDeviceToken, tillCookie } from '../functions/auth/_lib.js';
import { onRequestGet as before } from './service-events-before.mjs';
import { onRequestGet as after } from '../functions/api/service/events.js';

const realNow = Date.now;
const start = realNow();
const merchant = 'test-salle';
let calls = 0;
async function world(setup) {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const env = { AUTH_SECRET: 'parity-secret-' + merchant, DB: { prepare(sql) {
    return { bind(...args) { return {
      async first() { calls++; return db.prepare(sql).get(...args) || null; },
      async all() { calls++; return { results: db.prepare(sql).all(...args) }; },
      async run() { calls++; return { meta: db.prepare(sql).run(...args) }; },
    }; } };
  } } };
  const put = (feature, data) => db.prepare('INSERT OR REPLACE INTO store_docs (merchant,feature,data,rev,updated_ts) VALUES (?,?,?,1,?)')
    .run(merchant, feature, typeof data === 'string' ? data : JSON.stringify(data), start);
  db.prepare("INSERT INTO merchant_config (merchant,features,type,status,name,updated_ts) VALUES (?, '{}','restaurant','active','Test',?)").run(merchant, start);
  const members = ['Léa', 'Omar', 'Sami'].map((firstName, i) => ({ id: 'm-' + i, firstName, lastName: 'T', function: 'Serveur', department: 'Salle' }));
  put('team', { members });
  const entries = members.map((m) => ({ memberId: m.id, name: m.firstName + ' T', inTs: start - 4 * 3600000 }));
  put('attendance', { entries });
  for (let i = 1; i <= 6; i++) db.prepare("INSERT INTO table_sessions (id,merchant,table_no,opened_ts,seen_ts) VALUES (?,?,?,?,?)").run('visit-' + i, merchant, String(i), start - 300000, start);
  const ev = (i, who, extra = {}) => ({ id: 'evt-' + i, type: 'table-state', ts: start - 10000 + i, table: String(i % 6 + 1), status: 'ka-yaklo', covers: 2,
    ...(who === null ? {} : who.byName ? { servers: [who.byName] } : { serverId: who, serverIds: [who] }), ...extra });
  const doc = { events: [], states: { 1: { table: '1', status: 'ka-yaklo', covers: 2, ts: start - 5000, source: 'caisse' } }, locks: { 2: { ts: start - 1000, by: 'Omar T' }, 3: { ts: start - 120000, by: 'x' } } };
  setup({ doc, ev, entries, put, db });
  if (doc !== null) put('service-events', doc.raw ?? doc);
  put('attendance', { entries });
  const till = tillCookie(await tillDeviceToken(env.AUTH_SECRET, merchant, 0, 'test-device-123')).split(';')[0];
  const phone = async (id) => employeeCookie(await employeeToken(env.AUTH_SECRET, { merchant, staffId: id })).split(';')[0];
  return { db, env, till, phone };
}

const scenes = {
  'quiet floor': () => {},
  'only my events': ({ doc, ev }) => { doc.events = [ev(1, 'm-0'), ev(2, 'm-0')]; },
  'unassigned events': ({ doc, ev }) => { doc.events = [ev(1, null), ev(2, null)]; },
  "a colleague's event, colleague on duty": ({ doc, ev }) => { doc.events = [ev(1, 'm-1'), ev(2, 'm-0')]; },
  "a colleague's event, colleague on a break": ({ doc, ev, entries }) => { doc.events = [ev(1, 'm-1'), ev(2, 'm-0')]; entries[1].pauseTs = start - 60000; },
  'a colleague on a break, named only': ({ doc, ev, entries }) => { doc.events = [ev(1, { byName: 'Omar T' })]; entries[1].pauseTs = start - 60000; },
  'me on a break': ({ doc, ev, entries }) => { doc.events = [ev(1, 'm-0'), ev(2, 'm-1')]; entries[0].pauseTs = start - 60000; entries[1].pauseTs = start - 60000; },
  'a guest calling from an open table': ({ doc, ev }) => {
    doc.events = [ev(1, 'm-0')];
    doc.requests = [{ id: 'rq-1', table: '2', sessionId: 'visit-2', status: 'bgha-ykhlass', ts: start - 3000, serverIds: ['m-1'] }];
  },
  'a guest call from a visit since closed': ({ doc }) => {
    doc.requests = [{ id: 'rq-2', table: '9', sessionId: 'visit-gone', status: 'bgha-ykhlass', ts: start - 3000 }];
  },
  "a guest call for a colleague on a break": ({ doc, entries }) => {
    doc.requests = [{ id: 'rq-3', table: '3', sessionId: 'visit-3', status: 'bgha-ykhlass', ts: start - 3000, serverIds: ['m-2'] }];
    entries[2].pauseTs = start - 60000;
  },
  'an empty requests list': ({ doc, ev }) => { doc.events = [ev(1, 'm-0')]; doc.requests = []; },
  'no service document yet': ({ db }) => { db.exec('SELECT 1'); },
  'unreadable attendance': ({ doc, ev, put }) => { doc.events = [ev(1, 'm-1')]; },
};
let passed = 0, savedReads = 0;
for (const [label, setup] of Object.entries(scenes)) {
  for (const [who, query] of [['till', 'role=caisse&since=0'], ['till since', 'role=caisse&since=' + (start - 9995)],
    ['waiter', 'role=service&since=0'], ['waiter since', 'role=service&since=' + (start - 9995)], ['colleague', 'role=service&since=0']]) {
    const out = [];
    for (const handler of [before, after]) {
      Date.now = () => start;
      try {
        const w = await world(label === 'no service document yet' ? (s) => { s.doc = null; } : setup);
        if (label === 'no service document yet') w.db.exec("DELETE FROM store_docs WHERE feature = 'service-events'");
        if (label === 'unreadable attendance') w.db.exec("UPDATE store_docs SET data = '{oops' WHERE feature = 'attendance'");
        const cookie = who.startsWith('till') ? w.till : await w.phone(who === 'colleague' ? 'm-1' : 'm-0');
        calls = 0;
        const res = await handler({ env: w.env, request: new Request(`https://kiwi.test/api/service/events?merchant=${merchant}&${query}`, { headers: { Cookie: cookie } }) });
        out.push({ status: res.status, body: await res.text(), reads: calls });
        w.db.close();
      } finally { Date.now = realNow; }
    }
    const [a, b] = out;
    assert.equal(b.status, a.status, `${label} · ${who}: same status`);
    assert.equal(b.body, a.body, `${label} · ${who}: same answer`);
    if (process.env.SHOW) console.log(label, who, a.status, a.body.slice(0, 90));
    assert.ok(b.reads <= a.reads, `${label} · ${who}: never more reads`);
    savedReads += a.reads - b.reads;
    passed++;
  }
}
assert.ok(savedReads > 20, 'the quiet cases skip reads');
console.log(`✓ service events parity: ${passed} cases identical to the previous handler, ${savedReads} D1 reads saved`);
