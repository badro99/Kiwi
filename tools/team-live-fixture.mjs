import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { makeSession, sessionCookie, tillDeviceToken, TILL_COOKIE } from '../functions/auth/_lib.js';

export const shop = 'team-bench', other = 'team-neighbour';
export const HOUR = 3600000;
export async function fixture(days = 30) {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const env = { AUTH_SECRET: crypto.randomUUID(), DB: {
    prepare(sql) {
      const stmt = db.prepare(sql);
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        async first() { return stmt.get(...args) || null; },
        async all() { return { results: stmt.all(...args), success: true }; },
      };
    },
  } };
  const now = Date.now();
  db.prepare("INSERT INTO accounts(id,email,business,salt,hash,created_ts) VALUES('a','fixture@example.test','Team Bench','s','h',?)").run(now);
  for (const m of [shop, other]) {
    db.prepare(`INSERT INTO merchant_config(merchant, features, status, account_id, timezone, business_cutoff, updated_ts)
      VALUES (?, '{}', 'active', ?, 'Africa/Casablanca', 5, ?)`).run(m, m === shop ? 'a' : 'b', now);
  }
  const owner = sessionCookie(await makeSession('a', env.AUTH_SECRET));
  const cookie = async m => TILL_COOKIE + '=' + await tillDeviceToken(env.AUTH_SECRET, m, 0, 'test-device-123');
  const till = await cookie(shop), neighbour = await cookie(other);
  const put = db.prepare(`INSERT INTO store_docs(merchant,feature,data,rev,updated_ts) VALUES (?,?,?,1,?)
    ON CONFLICT(merchant,feature) DO UPDATE SET data=excluded.data,rev=store_docs.rev+1,updated_ts=excluded.updated_ts`);
  function write(feature, doc, m = shop) {
    put.run(m, feature, typeof doc === 'string' ? doc : JSON.stringify(doc), Date.now());
  }
  const members = Array.from({ length: 10 }, (_, i) => ({
    id: 'm' + i, firstName: 'Équipier ' + i, lastName: 'Test', function: i ? 'Serveur' : 'Barista',
    department: 'Salle', pinCode: 'private-marker', password: 'private-marker',
    jobLabels: i ? {} : { function: { en: 'Barista', ar: 'باريستا', at: 1 } },
  }));
  const entries = [];
  for (let d = days; d >= 0; d--) {
    for (const [i, member] of members.slice(0, d ? 8 : 2).entries()) {
      const inTs = now - (d * 24 + 3) * HOUR + i * 61513 + d * 2134;
      entries.push({ id: 'e' + entries.length, memberId: member.id, staffId: 's' + i, name: member.firstName,
        inTs, receivedTs: inTs, outTs: d ? inTs + 8 * HOUR : 0, pauseTs: d || !i ? 0 : inTs + HOUR,
        breaks: d ? [{ inTs: inTs + 3 * HOUR, outTs: inTs + 3.5 * HOUR }] : [] });
    }
  }
  write('team', { members });
  write('employee-access', { members });
  write('attendance', { entries });
  write('team-messages', { messages: Array.from({ length: 40 }, (_, i) => ({ id: 't' + i, target: 'ALL', ts: now - i * HOUR, text: 'Préparer la salle' })) });
  write('attendance-corrections', { items: [{ id: 'c', status: 'pending', memberId: 'm2' }, { id: 'd', status: 'approved' }] });
  function get(handler, { merchant = shop, auth = till, headers = {} } = {}) {
    const request = new Request('https://kiwi.test/api/team/live?merchant=' + encodeURIComponent(merchant),
      { headers: { Cookie: auth, ...headers } });
    return handler({ request, env });
  }
  return { db, env, get, write, till, owner, neighbour, members, entries };
}
