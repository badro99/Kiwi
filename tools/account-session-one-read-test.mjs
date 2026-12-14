// activeAccountSession lit le compte et la révocation en une requête D1
// (14 déc. 2026, docs/ops/CPU.md). Ce test garde les règles d'origine : compte
// suspendu, époque de session changée, session fermée par « Sortir », compte
// supprimé, table de révocation absente, base en panne. SQLite en mémoire.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { activeAccountSession, makeSession, sessionCookie, readSession, revokeSession } from '../functions/auth/_lib.js';

const SECRET = 'one-read-secret-0123456789abcdef';
function world() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  db.prepare("INSERT INTO accounts (id,email,business,salt,hash,created_ts,status,session_epoch) VALUES ('acc','x@example.invalid','Shop','s','h',1,'active',0)").run();
  const state = { calls: 0, down: false };
  const env = { AUTH_SECRET: SECRET, DB: { prepare(sql) {
    return { bind(...args) { return {
      async first() { state.calls++; if (state.down) throw new Error('D1_ERROR: unavailable'); return db.prepare(sql).get(...args) || null; },
      async run() { state.calls++; if (state.down) throw new Error('D1_ERROR: unavailable'); return { meta: db.prepare(sql).run(...args) }; },
    }; } };
  } } };
  return { db, env, state };
}
const request = (cookie) => new Request('https://kiwi.test/api/feed', { headers: { Cookie: cookie } });
let checks = 0;
const ok = (cond, label) => { assert.ok(cond, label); checks++; };

{
  const { env, state } = world();
  const cookie = sessionCookie(await makeSession('acc', SECRET)).split(';')[0];
  state.calls = 0;
  ok(await activeAccountSession(request(cookie), env), 'an active account with a live session is let in');
  assert.equal(state.calls, 1, 'one D1 read, not two');
  checks++;
}
{
  const { db, env } = world();
  const cookie = sessionCookie(await makeSession('acc', SECRET)).split(';')[0];
  db.exec("UPDATE accounts SET status = 'suspended'");
  ok(!(await activeAccountSession(request(cookie), env)), 'a suspended account is refused');
  db.exec("UPDATE accounts SET status = ' Suspended '");
  ok(!(await activeAccountSession(request(cookie), env)), 'whatever its spelling');
}
{
  const { db, env } = world();
  const cookie = sessionCookie(await makeSession('acc', SECRET)).split(';')[0];
  db.exec('UPDATE accounts SET session_epoch = 3');
  ok(!(await activeAccountSession(request(cookie), env)), 'a session from before « disconnect everywhere » is refused');
}
{
  const { env } = world();
  const value = await makeSession('acc', SECRET);
  const cookie = sessionCookie(value).split(';')[0];
  await revokeSession(env, await readSession(value, SECRET));
  ok(!(await activeAccountSession(request(cookie), env)), 'a session closed by « Sortir » is refused');
}
{
  const { db, env } = world();
  const cookie = sessionCookie(await makeSession('acc', SECRET)).split(';')[0];
  db.exec("DELETE FROM accounts");
  ok(!(await activeAccountSession(request(cookie), env)), 'a deleted account is refused');
}
{
  const { db, env } = world();
  const cookie = sessionCookie(await makeSession('acc', SECRET)).split(';')[0];
  db.exec('DROP TABLE session_revocations');
  ok(await activeAccountSession(request(cookie), env), 'before the revocation migration, a live session still works (original rule)');
}
{
  const { env, state } = world();
  const cookie = sessionCookie(await makeSession('acc', SECRET)).split(';')[0];
  state.down = true;
  ok(!(await activeAccountSession(request(cookie), env)), 'with the database down, nobody is let in');
}
{
  const { env } = world();
  const forged = sessionCookie(await makeSession('acc', 'another-secret-0123456789abcdef')).split(';')[0];
  ok(!(await activeAccountSession(request(forged), env)), 'a cookie signed with another secret is refused');
}
console.log(`✓ account session in one read: ${checks} checks, same rules as before`);
