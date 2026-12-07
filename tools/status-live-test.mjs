/* kiwi-os.com/status mesure au lieu d'affirmer (functions/api/status.js,
 * assets/status-live.js).
 *   · la base répond : tout « Opérationnel », avec le temps de réponse ;
 *   · la base ne répond pas : « Indisponible », la caisse en « Mode hors
 *     ligne », Live Link « En attente », jamais « tout va bien » ;
 *   · la réponse ne porte aucune donnée marchande et se lit sans session ;
 *   · la page dit « Kiwi ne répond pas » quand /api/status est injoignable ;
 *   · chaque ligne de status.html correspond à un composant mesuré, et la
 *     page ne prétend plus être tenue à la main. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { measure, onRequestGet } from '../functions/api/status.js';
import { onRequest } from '../functions/_middleware.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { view, T, KEYS } = require('../assets/status-live.js');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };
const db = (fn) => ({ prepare: () => ({ first: fn }) });

const up = await measure({ DB: db(async () => ({ ok: 1 })) }, 1000);
ok(up.db === 'operational' && Number.isFinite(up.dbMs) && Object.values(up.components).every((s) => s === 'operational'), 'database answers: every component operational, with its response time');
const broken = await measure({ DB: db(async () => { throw new Error('D1_ERROR'); }) }, 1000);
ok(broken.db === 'down' && broken.components.dashboard === 'down' && broken.components.caisse === 'offline' && broken.components.livelink === 'queued', 'database fails: dashboard down, till in offline mode, Live Link queued');
const none = await measure({}, 1000);
ok(none.db === 'down' && none.dbMs === null, 'no database binding is never reported as operational');

const res = await onRequestGet({ env: { DB: db(async () => ({ ok: 1 })) } });
const body = await res.json();
ok(res.status === 200 && /public/.test(res.headers.get('Cache-Control') || ''), 'GET /api/status answers 200, publicly cacheable');
ok(Object.keys(body).sort().join() === 'api,at,components,db,dbMs,incidents,ok', 'the answer carries states, timing and incidents only, no merchant data: ' + Object.keys(body).sort().join());

const gate = await onRequest({
  request: new Request('https://kiwi-os.com/api/status', { headers: { Accept: 'application/json' } }),
  env: { AUTH_SECRET: 'test-secret-not-a-real-one-0123456789abcdef', DB: db(async () => ({ ok: 1 })) },
  next: async () => new Response('{"ok":true}', { status: 200, headers: { 'Content-Type': 'application/json' } }),
});
ok(gate.status === 200, `signed out, /api/status passes the account gate (got ${gate.status})`);
const post = await onRequest({
  request: new Request('https://kiwi-os.com/api/status', { method: 'POST', body: '{}' }),
  env: { AUTH_SECRET: 'test-secret-not-a-real-one-0123456789abcdef' },
  next: async () => new Response('served', { status: 200 }),
});
ok(post.status !== 200 || (await post.text()) !== 'served', 'only reads are public: a POST is not waved through');

for (const lang of ['fr', 'en', 'ar']) {
  const v = view(up && { ok: true, ...up }, lang), d = view({ ok: true, ...broken }, lang), u = view(null, lang);
  ok(v.hero === 'operational' && v.text === T[lang].allOk && /\d+ (ms|ملّي ثانية)/.test(v.meta), `${lang}: all good says so, with the measured time (Arabic spells the unit out)`);
  ok(d.hero === 'down' && d.rows.caisse.tag === T[lang].offline && d.text === T[lang].someDown, `${lang}: an outage is said, the till reads offline mode`);
  ok(u.hero === 'down' && u.text === T[lang].noReach, `${lang}: unreachable says Kiwi does not answer from this connection`);
  ok(KEYS.every((k) => u.rows[k] && u.rows[k].state === 'unknown' && u.rows[k].tag === T[lang].unknown), `${lang}: unreachable turns every row to « ${T[lang].unknown} », never operational`);
  ok(view({ ok: true, ...up, components: { dashboard: 'operational' } }, lang).fallback.tag === T[lang].unknown, `${lang}: a row the server did not report reads « ${T[lang].unknown} »`);
}
const all = JSON.stringify(T);
ok(!all.includes('—'), 'no em dash in the page copy');

const html = fs.readFileSync(path.join(root, 'status.html'), 'utf8');
const keys = [...html.matchAll(/data-status-key="([a-z]+)"/g)].map((m) => m[1]);
ok(keys.length === 5 && keys.every((k) => k in up.components), 'every status.html row is a measured component: ' + keys.join(', '));
const main = html.slice(html.indexOf('<main'), html.indexOf('</main>')).replace(/<!--[\s\S]*?-->/g, '');
ok(!/Opérationnel|Statut opérationnel/.test(main) && /État des services/.test(main) && (main.match(/Mesure en cours/g) || []).length === 5, 'before the measure comes back the page affirms nothing: a neutral title, every row « Mesure en cours »');
for (const lang of ['en', 'ar']) {
  const keys = [...main.matchAll(/data-st(?:-href)?="([a-zA-Z]+)"/g)].map((m) => m[1]);
  ok(keys.every((k) => T[lang].page[k]), `${lang}: every French text of the page has its ${lang} version in status-live.js`);
}
ok(/assets\/status-live\.js\?v=\d+/.test(html) && !/tenue à jour manuellement/.test(html) && !/9 novembre 2026/.test(html), 'the page loads the live script and no longer claims a hand-typed date');
console.log(`status-live: ${n} passed`);
