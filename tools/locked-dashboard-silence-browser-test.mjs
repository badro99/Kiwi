#!/usr/bin/env node
/* Le vrai tableau de bord, verrouillé, sur un appareil qui garde des fiches techniques et une
 * équipe d'une visite précédente : derrière l'écran de code, rien n'est écrit au serveur et
 * aucun message n'apparaît ; le code tapé, non plus, puisque personne n'a rien modifié
 * (18 déc. 2026, « Modification refusée par le serveur » à chaque ouverture).
 * La logique est tenue par tools/locked-dashboard-silence-test.mjs ; ici, tous les modules
 * de la page tournent ensemble. Codes et plats fabriqués.   node tools/locked-dashboard-silence-browser-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = process.env.KIWI_ROOT || here;
let puppeteer;
try { puppeteer = createRequire(path.join(here, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const p = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://local').pathname));
  if (!p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); res.end(err ? '' : data); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
const S = suite('locked-dashboard-silence', { browser });
const json = (status, body) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const VENUE = { id: 'v-lock-test', name: 'lock test', fullDisplay: 'lock test', slug: 'lock-test', type: 'restaurant', custom: true, location: '', siblings: '', status: 'En service', ice: '·', txCount: 0, staffCount: 0, hours: '', methods: '', goal: 0 };
const RECIPES = { items: { p1: { name: 'Tajine', yield: 1, lines: [{ ing: 'poulet', qty: 200, unit: 'g' }] } } };
const TEAM = { members: [{ id: 'm1', firstName: 'Sara', lastName: 'Test', function: 'Cashier', department: 'Caisse', venueSlug: 'lock-test', pinCode: '4821', password: '4821' }], removed: [], hours: {}, shifts: {}, planning: {}, locks: {} };
const docs = { recipes: RECIPES, team: TEAM };
const hidden = { recipes: { items: {} }, team: { ...TEAM, members: TEAM.members.map(({ pinCode, password, ...m }) => ({ ...m, hasCode: true })) } };
let locked = true;
const writes = [];

try {
  await S.run('verrouillé puis déverrouillé, sans aucune saisie : ni écriture refusée, ni message', async (tr) => {
    const ctx = await browser.createBrowserContext();
    tr.defer(() => ctx.close());
    // coverage: surface=dashboard locale=fr viewport=desktop
    const page = tr.watch(await ctx.newPage());
    await page.setViewport({ width: 1280, height: 900 });
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      const u = new URL(req.url()), post = req.method() !== 'GET';
      if (u.origin !== base) return req.continue();
      if (u.pathname === '/kiwi-sw.js') return req.respond(json(404, {}));
      if (u.pathname === '/api/store' || u.pathname === '/api/config') {
        let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (_) {}
        const feature = body.feature || u.searchParams.get('feature') || (body.pins ? 'codes' : 'config');
        /* « Bonjour » d’un établissement (registerStore) : son nom seul, accepté, muet. Ce n’est pas une modification. */
        if (post && u.pathname === '/api/config' && Object.keys(body).every((k) => k === 'merchant' || k === 'name')) return req.respond(json(200, { ok: true }));
        if (post) { writes.push({ feature, locked, from: (req.initiator()?.stack?.callFrames || []).slice(0, 5).map((f) => f.url.split('/').pop().split('?')[0] + ':' + (f.lineNumber + 1)).join(' < '), keys: Object.keys(body).join(',') }); return req.respond(locked ? json(403, { error: u.pathname === '/api/config' ? 'tier' : 'forbidden-feature' }) : json(200, { ok: true, rev: 5, pins: [] })); }
        if (u.pathname === '/api/config') return req.respond(json(200, { pins: [] }));
        if (docs[feature]) return req.respond(json(200, { feature, rev: 4, data: locked ? hidden[feature] : docs[feature], ...(locked ? { redacted: true } : {}) }));
        return req.respond(json(200, { feature, data: null, rev: 0 }));
      }
      if (u.pathname.startsWith('/api/')) return req.respond(json(locked ? 423 : 404, locked ? { error: 'locked' } : {}));
      if (u.pathname.startsWith('/auth/')) return req.respond(json(404, {}));
      return req.continue();
    });
    page.on('dialog', async (d) => { await d.dismiss(); });
    await page.evaluateOnNewDocument((venue, recipes, team) => {
      try {
        const set = (k, v) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
        set('kiwiDemos', '0'); set('kiwiOnboarded', '1'); set('kiwiLang', 'fr'); set('kiwiCustomVenues', [venue]); set('kiwiVenue', venue.id);
        set('kiwi:recipes:v1:' + venue.id, recipes);
        set('kiwiTeamV2:custom', { byVenue: { [venue.id]: team.members }, hoursByVenue: {}, shiftsByVenue: {}, planningByVenue: {}, locksByVenue: {}, removedByVenue: {} });
        window.__toasts = [];
        new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { const t = n.nodeType === 1 ? n.textContent : ''; if (/refus|non enregistr/i.test(t) && t.length < 400) window.__toasts.push(t.trim().slice(0, 160)); }))).observe(document, { childList: true, subtree: true });
      } catch (_) {}
    }, VENUE, RECIPES, TEAM);
    await page.goto(`${base}/dashboard.html`, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => window.KiwiCloudDoc && window.KiwiRecipes && window.KiwiDashboardBoot, { timeout: 30000 });
    assert.equal(await page.evaluate(() => window.KiwiDashboardBoot.isUnlocked()), false, 'le scénario part bien d’un écran verrouillé');
    await sleep(6000);
    const said = () => page.evaluate(() => window.__toasts);
    assert.deepEqual(await said(), [], 'verrouillé : aucun message');
    assert.deepEqual(writes, [], 'verrouillé : aucune écriture : ' + JSON.stringify(writes));
    locked = false;
    await page.evaluate(() => window.__kiwiLock.hide());
    await sleep(5000);
    assert.deepEqual(writes.filter((w) => w.locked), [], 'rien n’est parti avant le code');
    assert.ok(!writes.some((w) => w.feature === 'recipes'), 'les fiches techniques n’ont pas bougé : rien à renvoyer');
    assert.deepEqual(await said(), [], 'déverrouillé : aucun message');
    console.log('  ✓ verrouillé : 0 écriture, 0 message ; après le code : ' + (writes.map((w) => w.feature).join(', ') || 'aucune écriture'));
  });
} finally { server.close(); await S.finish(); }
