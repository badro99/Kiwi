#!/usr/bin/env node
/* Annuaire · le logo du commerce sur sa fiche (scorecard 830, 2 Dec 2026).
 * A Kiwi client's listing shows the logo the shop already gave Kiwi (receipt
 * logo, unless switched off there, else the business profile's). Served by
 * GET /api/directory/logo?slug=, public like the pages, for approved client
 * listings only, PNG, JPEG or WebP only (never SVG), nosniff. No logo, no
 * <img>: a listing never shows a broken image.
 *   node tools/directory-logo-test.mjs */
import assert from 'node:assert/strict';
import { directoryDb } from './directory-fixture.mjs';
import { onRequestGet as logoRoute } from '../functions/api/directory/logo.js';
import { directoryPage, BASE } from '../functions/api/_directory-page.js';
import { isPublicDirectoryRequest } from '../functions/_public-pages.js';
import { pickLogo } from '../functions/api/_directory.js';

let n = 0; const ok = (c, m) => { n++; assert.ok(c, m); };
const PNG = 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]).toString('base64');
const JPG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 9, 9]).toString('base64');
const SVG = 'data:image/svg+xml;base64,' + Buffer.from('<svg onload="alert(1)"/>').toString('base64');

/* The choice */
ok(pickLogo({ receipt: { look: { logo: PNG } }, business: { logo: JPG } }).mime === 'image/png', 'the receipt logo first');
ok(pickLogo({ receipt: { look: { logo: PNG, logoOn: false } }, business: { logo: JPG } }).mime === 'image/jpeg', 'switched off on the receipt: the business profile');
ok(pickLogo({ receipt: { look: { logo: SVG } } }) === null, 'never an SVG');
ok(pickLogo({ business: { logo: 'https://example.com/x.png' } }) === null, 'never a remote URL');
ok(pickLogo({}) === null && pickLogo(null) === null, 'nothing');

/* The route */
const { sql, DB } = directoryDb();
const put = (merchant, feature, data) => sql.prepare('INSERT OR REPLACE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?,?,?,1,?)').run(merchant, feature, JSON.stringify(data), 1700000000000);
put('fixture-cafe-atlas', 'receipt', { look: { logo: PNG } });
const get = (slug) => logoRoute({ env: { DB }, request: new Request('https://kiwi-os.com/api/directory/logo?slug=' + encodeURIComponent(slug)) });
let r = await get('cafe-atlas-casablanca');
ok(r.status === 200 && r.headers.get('Content-Type') === 'image/png', 'the client listing serves its PNG');
ok(Buffer.from(await r.arrayBuffer()).subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])), 'the bytes');
ok(r.headers.get('X-Content-Type-Options') === 'nosniff' && /max-age=\d+/.test(r.headers.get('Cache-Control') || ''), 'nosniff, cached');
ok((await get('epicerie-al-baraka-casablanca')).status === 404, 'a public (non-client) listing has no logo route');
ok((await get('nexiste-pas')).status === 404 && (await get('../etc')).status === 404, 'unknown or malformed slug');
put('fixture-cafe-atlas', 'receipt', { look: { logo: SVG } });
ok((await get('cafe-atlas-casablanca')).status === 404, 'an SVG is not served');
put('fixture-cafe-atlas', 'receipt', { look: { logo: PNG } });

/* The gate */
ok(isPublicDirectoryRequest('GET', '/api/directory/logo') && isPublicDirectoryRequest('HEAD', '/api/directory/logo'), 'the gate opens the logo for reading');
ok(!isPublicDirectoryRequest('POST', '/api/directory/logo'), 'not for writing');

/* The page */
const page = async (slug, lang = 'fr') => (await (await directoryPage({ env: { DB }, request: new Request('https://kiwi-os.com' + BASE[lang] + slug + '/') }, lang)).text());
let html = await page('cafe-atlas-casablanca');
ok(/<img class="dir-logo" src="\/api\/directory\/logo\?slug=cafe-atlas-casablanca&amp;v=\d+" alt="" width="112" height="112"/.test(html), 'the listing shows it');
/* December 2026: the client's card on the hub carries the logo on its zellige cover. */
const hub = await (await directoryPage({ env: { DB }, request: new Request('https://kiwi-os.com' + BASE.fr) }, 'fr')).text();
ok(/<span class="dir-cover-logo"><img src="\/api\/directory\/logo\?slug=cafe-atlas-casablanca&amp;v=\d+" alt=""/.test(hub), 'the hub card shows it');
ok(/"logo":"https:\/\/kiwi-os\.com\/api\/directory\/logo\?slug=cafe-atlas-casablanca/.test(html), 'and names it in its structured data');
sql.prepare("DELETE FROM store_docs WHERE merchant = 'fixture-cafe-atlas' AND feature IN ('receipt','business')").run();
html = await page('cafe-atlas-casablanca');
ok(!/<img class="dir-logo"/.test(html), 'no logo, no image');
ok(!/<img class="dir-logo"/.test(await page('epicerie-al-baraka-casablanca')), 'a public listing never shows one');
console.log('✓ directory-logo: ' + n + ' checks');
