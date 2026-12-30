#!/usr/bin/env node
/* Annuaire · le logo facultatif d'une inscription publique (21 Dec 2026).
 * The owner: "add in the fiche that they have to put their logo, but it is
 * optional". A business sends it with the public form (multipart), or the team
 * sets it from the console. It lives in directory_logos (migrations/0047), is
 * recognised by its first bytes (PNG, JPEG or WebP, never SVG, 600 KB at most),
 * and is public only with its approved listing. Without the table the form
 * still files the listing.
 *   node tools/directory-public-logo-test.mjs */
import assert from 'node:assert/strict';
import { directoryDb } from './directory-fixture.mjs';
import { onRequestPost as submit } from '../functions/api/directory/submit.js';
import { onRequestGet as logoRoute } from '../functions/api/directory/logo.js';
import { onRequestGet as adminGet, onRequestPatch as adminPatch } from '../functions/api/admin/directory.js';
import { directoryPage, BASE, WORDS } from '../functions/api/_directory-page.js';
import { formToken, sniffLogo, logoFromBytes, logoFromDataUrl, LOGO_MAX } from '../functions/api/_directory.js';
import { operatorToken, operatorIdToken } from '../functions/auth/_lib.js';

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('  ✓ ' + name); };
const secret = 'directory-logo-secret-0123456789abcdef01234';
const { sql, DB } = directoryDb({ seed: false });
const env = { DB, AUTH_SECRET: secret };
sql.exec("INSERT INTO operators(id,label,salt,hash,created_ts) VALUES('op-logo','Équipe','','',1)");
const opCookie = `kiwi_op=${await operatorToken(secret)}; kiwi_op_id=${await operatorIdToken(secret, 'op-logo')}`;

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 1, 2, 3]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 20, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>');
let ip = 0;
const send = async (fields, file) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  if (file) fd.append('logo', new Blob([file.bytes], { type: file.type }), file.name);
  return submit({ env, request: new Request('https://kiwi-os.com/api/directory/submit', { method: 'POST', body: fd, headers: { Origin: 'https://kiwi-os.com', 'CF-Connecting-IP': '10.44.0.' + (++ip) } }) });
};
const fields = async (o = {}) => ({ lang: 'fr', t: await formToken(env, Date.now() - 10_000), name: 'TEST KIWI Logo', trade: 'agence', city: 'rabat', address: '1 rue Test', description: 'Agence de test.', email: 'logo@test.invalid', ...o });
const row = (name) => sql.prepare('SELECT id, slug, status FROM directory_listings WHERE name = ?').get(name);
const logoRow = (id) => sql.prepare('SELECT mime, updated_ts FROM directory_logos WHERE listing_id = ?').get(id);
const route = (slug) => logoRoute({ env, request: new Request('https://kiwi-os.com/api/directory/logo?slug=' + slug) });

console.log('■ annuaire · logo d’une inscription publique');
await ok('the first bytes decide: PNG, JPEG, WebP; never SVG, never too big', () => {
  assert.equal(sniffLogo(PNG), 'image/png'); assert.equal(sniffLogo(JPG), 'image/jpeg'); assert.equal(sniffLogo(WEBP), 'image/webp');
  assert.equal(sniffLogo(SVG), ''); assert.equal(logoFromBytes(SVG), null);
  const big = new Uint8Array(LOGO_MAX + 1); big.set(PNG);
  assert.equal(logoFromBytes(big), null, 'over 600 KB');
  assert.equal(logoFromBytes(PNG).mime, 'image/png');
  assert.equal(logoFromDataUrl('data:image/png;base64,' + Buffer.from(SVG).toString('base64')), null, 'an SVG named PNG');
  assert.equal(logoFromDataUrl('data:image/webp;base64,' + Buffer.from(WEBP).toString('base64')).mime, 'image/webp');
  assert.equal(logoFromDataUrl('https://example.com/logo.png'), null, 'never a remote address');
});

await ok('the form offers it, optional, and posts multipart', async () => {
  const html = await (await directoryPage({ env, request: new Request('https://kiwi-os.com' + BASE.fr + 'ajouter/') }, 'fr')).text();
  assert.match(html, /<form class="dir-form"[^>]* enctype="multipart\/form-data"/);
  assert.match(html, /<input id="f-logo" class="dir-file" name="logo" type="file" accept="image\/png,image\/jpeg,image\/webp"/);
  assert.match(html, /Votre logo <span class="dir-opt">\(facultatif\)<\/span>/);
  assert.doesNotMatch(html, /id="f-logo"[^>]* required/, 'never required');
  for (const lang of ['en', 'ar']) {
    const h = await (await directoryPage({ env, request: new Request('https://kiwi-os.com' + BASE[lang] + encodeURIComponent(WORDS[lang].add) + '/') }, lang)).text();
    assert.match(h, /name="logo" type="file"/, lang);
  }
});

await ok('a logo sent with the form waits with the listing, and goes public with it', async () => {
  const r = await send(await fields(), { bytes: WEBP, type: 'image/webp', name: 'logo.webp' });
  assert.equal(r.status, 303);
  const l = row('TEST KIWI Logo');
  assert.equal(l.status, 'pending');
  assert.equal(logoRow(l.id).mime, 'image/webp');
  assert.equal((await route(l.slug)).status, 404, 'not public while pending');
  sql.prepare("UPDATE directory_listings SET status = 'approved' WHERE id = ?").run(l.id);
  const got = await route(l.slug);
  assert.equal(got.status, 200); assert.equal(got.headers.get('Content-Type'), 'image/webp');
  assert.equal(got.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.deepEqual(new Uint8Array(await got.arrayBuffer()), WEBP);
  const page = await (await directoryPage({ env, request: new Request('https://kiwi-os.com' + BASE.fr + l.slug + '/') }, 'fr')).text();
  assert.match(page, new RegExp(`<img class="dir-logo" src="/api/directory/logo\\?slug=${l.slug}&amp;v=\\d+"`));
  assert.match(page, /"logo":"https:\/\/kiwi-os\.com\/api\/directory\/logo\?slug=/, 'named in the structured data');
  const hub = await (await directoryPage({ env, request: new Request('https://kiwi-os.com' + BASE.fr) }, 'fr')).text();
  assert.match(hub, new RegExp(`<span class="dir-cover-logo"><img src="/api/directory/logo\\?slug=${l.slug}&amp;v=\\d+"`));
});

await ok('no logo is fine; a bad one re-shows the form with its error, nothing filed', async () => {
  assert.equal((await send(await fields({ name: 'TEST KIWI Sans Logo', email: 'sans@test.invalid' }))).status, 303);
  assert.ok(row('TEST KIWI Sans Logo') && !logoRow(row('TEST KIWI Sans Logo').id));
  const r = await send(await fields({ name: 'TEST KIWI Svg', email: 'svg@test.invalid' }), { bytes: SVG, type: 'image/png', name: 'logo.png' });
  assert.equal(r.status, 400);
  assert.match(await r.text(), /Ce logo n’a pas pu être lu/);
  assert.equal(row('TEST KIWI Svg'), undefined);
  const big = new Uint8Array(LOGO_MAX + 10); big.set(PNG);
  assert.equal((await send(await fields({ name: 'TEST KIWI Big', email: 'big@test.invalid' }), { bytes: big, type: 'image/png', name: 'big.png' })).status, 400);
});

await ok('the team sees it before approving, and can set, replace or remove it', async () => {
  const admin = (method, q, body) => (method === 'GET' ? adminGet : adminPatch)({ env, request: new Request('https://kiwi-os.com/api/admin/directory' + q, { method, headers: { Cookie: opCookie, 'Content-Type': 'application/json', Origin: 'https://kiwi-os.com' }, ...(body ? { body: JSON.stringify(body) } : {}) }) });
  const l = row('TEST KIWI Sans Logo');
  assert.equal((await adminGet({ env, request: new Request('https://kiwi-os.com/api/admin/directory?logo=' + l.id) })).status, 403, 'operators only');
  const list = await (await admin('GET', '?view=pending')).json();
  assert.equal(list.listings.find((x) => x.id === l.id).logo_ts, 0);
  const set = await admin('PATCH', '', { id: l.id, action: 'logo', data: 'data:image/png;base64,' + Buffer.from(PNG).toString('base64') });
  assert.equal(set.status, 200);
  assert.ok((await set.json()).listing.logo_ts > 0);
  const img = await admin('GET', '?logo=' + l.id);
  assert.equal(img.status, 200); assert.equal(img.headers.get('Content-Type'), 'image/png');
  assert.equal((await admin('PATCH', '', { id: l.id, action: 'logo', data: 'data:image/png;base64,' + Buffer.from(SVG).toString('base64') })).status, 400, 'an SVG is refused');
  assert.equal((await admin('PATCH', '', { id: l.id, action: 'logo', data: '' })).status, 200);
  assert.equal(logoRow(l.id), undefined, 'removed');
});

await ok('a brand the owner named wears its whole logo as cover and banner, its symbol as profile; the others keep theirs', async () => {
  const put = (id, slug) => { sql.prepare("INSERT INTO directory_listings(id,slug,name,trade,city,status,created_ts,updated_ts) VALUES(?,?,?,'autre','casablanca','approved',1,1)").run(id, slug, slug); sql.prepare('INSERT INTO directory_logos VALUES(?,?,?,1)').run(id, 'image/png', Buffer.from(PNG).toString('base64')); };
  put('full-1', 'dar-bouazza-immo-casablanca'); put('full-2', 'essai-ordinaire-casablanca');
  const read = async (p) => (await directoryPage({ env, request: new Request('https://kiwi-os.com' + BASE.fr + p) }, 'fr')).text();
  const hub = await read('casablanca/'), cards = hub.split('<li class="dir-card');
  const named = cards.find((c) => c.includes('dir-dar-bouazza')), plain = cards.find((c) => c.includes('dir-essai-ordinaire'));
  assert.match(named, /dir-cover--full/); assert.match(named, /class="dir-mark dir-mark--card"/); assert.doesNotMatch(named, /dir-cover-logo/);
  assert.match(plain, /dir-cover-logo/); assert.doesNotMatch(plain, /dir-cover--full|dir-mark/);
  const own = await read('dar-bouazza-immo-casablanca/'); assert.match(own, /dir-banner--full/); assert.match(own, /class="dir-mark dir-logo"/);
  sql.exec("DELETE FROM directory_logos WHERE listing_id='full-1'"); assert.doesNotMatch(await read('dar-bouazza-immo-casablanca/'), /dir-banner--full/, 'no logo, no empty white banner');
  sql.exec("DELETE FROM directory_logos WHERE listing_id='full-2'; DELETE FROM directory_listings WHERE id IN ('full-1','full-2')");
});

await ok('without the table (migration not applied yet) the form still files the listing', async () => {
  sql.exec('DROP TABLE directory_logos');
  const r = await send(await fields({ name: 'TEST KIWI Avant Migration', email: 'avant@test.invalid' }), { bytes: PNG, type: 'image/png', name: 'logo.png' });
  assert.equal(r.status, 303);
  assert.equal(row('TEST KIWI Avant Migration').status, 'pending');
  const hub = await directoryPage({ env, request: new Request('https://kiwi-os.com' + BASE.fr) }, 'fr');
  assert.equal(hub.status, 200, 'pages never fail on it');
});

console.log(`✓ directory-public-logo: ${n} checks`);
