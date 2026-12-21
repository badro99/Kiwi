#!/usr/bin/env node
/* Le compteur du site public (21 déc. 2026) : quelle page fait écrire, essayer
 * ou s'inscrire. Il ne garde rien sur le visiteur, ne se laisse pas remplir de
 * lignes par un robot, et ne casse jamais la page quand la base lui manque.
 *   node tools/site-event-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { directoryDb } from './directory-fixture.mjs';
import { onRequestPost as post, sitePage, SITE_EVENTS } from '../functions/api/site-event.js';
import { onRequestGet as read } from '../functions/api/admin/site-counts.js';
import { onRequestGet as demoPage } from '../functions/demo/index.js';
import { isPublicDirectoryRequest } from '../functions/_public-pages.js';
import { operatorToken, operatorIdToken } from '../functions/auth/_lib.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('  ✓ ' + name); };
const { sql, DB } = directoryDb({ seed: false });
const secret = 'site-event-secret-0123456789abcdef0123456';
const env = { DB, AUTH_SECRET: secret };
const send = (body, headers = {}, e = env) => post({ env: e, request: new Request('https://kiwi-os.com/api/site-event', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { Origin: 'https://kiwi-os.com', 'CF-Connecting-IP': '203.0.113.9', 'User-Agent': 'Essai/1.0', Cookie: 'kiwi_lang=fr', ...headers } }) });
const rows = () => sql.prepare('SELECT * FROM site_counts ORDER BY page, event').all().map((r) => ({ ...r }));

await ok('une visite et deux clics font deux lignes et un total', async () => {
  for (const b of [{ e: 'view', p: '/fr/caisse-epicerie/' }, { e: 'whatsapp', p: '/fr/caisse-epicerie/' }, { e: 'whatsapp', p: '/fr/caisse-epicerie' }]) assert.equal((await send(b)).status, 204);
  assert.deepEqual(rows().map((r) => [r.page, r.event, r.n]), [['/fr/caisse-epicerie/', 'view', 1], ['/fr/caisse-epicerie/', 'whatsapp', 2]]);
});

await ok('rien sur le visiteur n’est gardé', () => {
  assert.deepEqual(Object.keys(rows()[0]).sort(), ['day', 'event', 'n', 'page']);
  assert.match(rows()[0].day, /^\d{4}-\d{2}-\d{2}$/, 'le jour, jamais l’heure');
  assert.equal(sql.prepare("SELECT COUNT(*) AS c FROM pair_attempts").get().c, 0, 'aucune adresse IP, même pas pour limiter');
});

await ok('un robot ne crée ni page, ni bouton, ni ligne depuis un autre site', async () => {
  const before = rows().length;
  await send({ e: 'view', p: '/fr/caisse-epicerie/' }, { Origin: 'https://ailleurs.example' });
  await send({ e: 'piratage', p: '/fr/' }); await send('pas du json'); await send('x'.repeat(5000)); await send({ e: 'view', p: '/fr/caisse-epicerie/' }, { Origin: '' });
  assert.equal(rows().length, before);
  for (let i = 0; i < 20; i++) await send({ e: 'view', p: '/fr/page-inventee-' + i });
  assert.deepEqual(rows().filter((r) => r.page === 'autre').map((r) => r.n), [20], 'vingt pages inventées, une seule ligne');
  const real = Date.now; const t0 = real() + 600000; Date.now = () => t0;
  try { for (let i = 0; i < 400; i++) await send({ e: 'app', p: '/en/' }); } finally { Date.now = real; }
  assert.equal(sql.prepare("SELECT SUM(n) AS n FROM site_counts WHERE event = 'app'").get().n, 240, 'plafond par minute');
});

await ok('les adresses arabes et l’accueil se rangent sous leur page', () => {
  assert.equal(sitePage(encodeURI('/ar/كاشير-البقالة/')), '/ar/كاشير-البقالة/');
  assert.equal(sitePage('/'), '/fr/'); assert.equal(sitePage('/fr/index.html'), '/fr/'); assert.equal(sitePage('/demo'), '/demo/'); assert.equal(sitePage('%E0%A4%A'), 'autre');
});

await ok('la porte laisse passer l’envoi, pas la lecture', () => {
  assert.ok(isPublicDirectoryRequest('POST', '/api/site-event')); assert.ok(!isPublicDirectoryRequest('GET', '/api/site-event'));
  assert.ok(!isPublicDirectoryRequest('GET', '/api/admin/site-counts'));
});

await ok('la console lit les totaux ; sans la table, elle le dit', async () => {
  sql.exec("INSERT INTO operators(id,label,salt,hash,created_ts) VALUES('op-site','Équipe','','',1)");
  const cookie = `kiwi_op=${await operatorToken(secret)}; kiwi_op_id=${await operatorIdToken(secret, 'op-site')}`;
  const get = (c) => read({ env, request: new Request('https://kiwi-os.com/api/admin/site-counts?days=7', { headers: c ? { Cookie: c } : {} }) });
  assert.equal((await get('')).status, 403);
  const j = await (await get(cookie)).json();
  assert.equal(j.ready, true); assert.equal(j.pages['/fr/caisse-epicerie/'].whatsapp, 2);
  sql.exec('DROP TABLE site_counts');
  assert.equal((await send({ e: 'view', p: '/fr/' })).status, 204, 'le visiteur ne voit rien');
  const none = await (await get(cookie)).json(); assert.equal(none.ready, false); assert.deepEqual(none.pages, {});
});

await ok('la page compte chaque bouton une fois, et se tait si le navigateur le demande', () => {
  const src = fs.readFileSync(path.join(ROOT, 'assets/landing-demo-funnel.js'), 'utf8');
  const block = src.slice(src.indexOf('  var nav = window.navigator'), src.indexOf("  count('view');") + 17);
  const run = (nav, hostname = 'kiwi-os.com') => {
    const sent = [], clicks = [];
    vm.runInNewContext(`(function(){${block}})()`, { window: { navigator: { sendBeacon: (u, b) => { sent.push([u, JSON.parse(b)]); return true; }, ...nav } }, location: { hostname, pathname: '/fr/' }, document: { addEventListener: (_, fn) => clicks.push(fn) } });
    const click = (href, demo) => clicks.forEach((fn) => fn({ target: { closest: () => ({ getAttribute: () => href, hasAttribute: () => !!demo }) } }));
    return { sent, click };
  };
  const p = run({});
  p.click('https://wa.me/212600000000?text=x'); p.click('/dashboard.html?plan=plus&period=monthly'); p.click('/fr/?demo=1', true); p.click('/demo?trade=hotel&lang=fr'); p.click('https://apps.apple.com/ma/app/x'); p.click('tel:+212'); p.click('/fr/guides/');
  assert.deepEqual(p.sent.map((s) => s[1].e), ['view', 'whatsapp', 'trial', 'demo', 'try', 'app', 'call']);
  assert.ok(p.sent.every((s) => s[0] === '/api/site-event' && SITE_EVENTS.includes(s[1].e) && s[1].p === '/fr/' && Object.keys(s[1]).length === 2));
  for (const nav of [{ globalPrivacyControl: true }, { doNotTrack: '1' }]) { const q = run(nav); q.click('https://wa.me/212600000000'); assert.equal(q.sent.length, 0); }
  for (const host of ['localhost', 'badro99.github.io', 'x.kiwi.pages.dev', 'faux-kiwi-os.com']) assert.equal(run({}, host).sent.length, 0, host + ' n’a pas de compteur');
  assert.equal(run({}, 'www.kiwi-os.com').sent.length, 1);
});
await ok('la page de la caisse d’essai suit la même règle', async () => {
  const html = await (await demoPage({ request: new Request('https://kiwi-os.com/demo') })).text();
  const code = html.slice(html.indexOf('(function(n){'), html.indexOf('(navigator)') + 11);
  const run = (hostname) => { const sent = []; vm.runInNewContext(code, { navigator: { sendBeacon: (u, b) => sent.push(JSON.parse(b)) }, location: { hostname }, document: { querySelector: () => ({ addEventListener: (_, fn) => fn() }) } }); return sent; };
  assert.deepEqual(run('kiwi-os.com').map((s) => [s.e, s.p]), [['view', '/demo'], ['trial', '/demo']]);
  assert.equal(run('localhost').length, 0);
});
console.log(`site-event: ${n} vérifications`);
