// L'installation d'un nouveau compte (assets/setup/), dans Chromium, sur le vrai
// tableau de bord : un café de Tanger, trois personnes avec leur poste et leur
// code, un fichier d'articles de l'ancienne caisse. Ce qui doit être VRAI à la
// fin : les quatre personnes sont dans Équipe avec leur poste et leur code, le
// profil du commerce garde les réponses du métier (12 tables, livraison), et le
// fichier s'ouvre dans l'import officiel avec sa revue.
// Les codes sont des valeurs de test (jamais ceux d'un vrai commerce).
import { suite } from './browser-trace.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };
const profiles = [];
/* The till codes reach the server through POST /api/config (merchant-config.js › syncPins).
 * It refuses them first, then takes them: the done screen must follow the server. */
let acceptCodes = false; const codeBatches = []; let configPosts = 0;
const server = http.createServer((rq, rs) => {
  const u = new URL(rq.url, 'http://local');
  if (u.pathname === '/api/account/signup-profile' && rq.method === 'POST') {
    let body = ''; rq.on('data', (c) => { body += c; }); rq.on('end', () => { profiles.push(JSON.parse(body)); rs.writeHead(200, { 'Content-Type': 'application/json' }); rs.end('{"ok":true}'); });
    return;
  }
  if (u.pathname === '/api/config' && rq.method === 'POST') {
    configPosts++;
    let body = ''; rq.on('data', (c) => { body += c; }); rq.on('end', () => {
      let pins = null; try { pins = JSON.parse(body).pins; } catch (_) {}
      if (!Array.isArray(pins) || !acceptCodes) { rs.writeHead(503, { 'Content-Type': 'application/json' }); rs.end('{"error":"offline"}'); return; }
      codeBatches.push(pins.length); rs.writeHead(200, { 'Content-Type': 'application/json' }); rs.end('{"ok":true}');
    });
    return;
  }
  if (u.pathname.startsWith('/api/')) { rs.writeHead(503, { 'Content-Type': 'application/json' }); rs.end('{"error":"offline"}'); return; }
  const p = path.resolve(root, '.' + decodeURIComponent(u.pathname));
  if (!p.startsWith(root + path.sep)) { rs.writeHead(403); rs.end(); return; }
  fs.readFile(p, (err, data) => { rs.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); rs.end(err ? '' : data); });
});
await new Promise((resolve) => {
  server.once('error', () => { console.error('Browser test server unavailable in this environment'); process.exit(3); });
  server.listen(0, '127.0.0.1', resolve);
});
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
const shots = process.env.KIWI_SETUP_SHOTS || '';
const tests = suite('setup-studio', { browser });

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-setup-'));
const csv = path.join(tmp, 'articles-ancienne-caisse.csv');
fs.writeFileSync(csv, 'nom;prix;categorie\n' + ['Café noir;12;Boissons', 'Café au lait;15;Boissons', 'Thé à la menthe;10;Boissons', 'Jus d’orange;18;Boissons', 'Croissant;8;Viennoiseries', 'Pain au chocolat;9;Viennoiseries', 'Msemen;6;Viennoiseries', 'Harcha;6;Viennoiseries', 'Omelette;25;Plats', 'Tajine du jour;45;Plats', 'Salade marocaine;22;Plats', 'Eau minérale;6;Boissons'].join('\n') + '\n');

async function open(t, viewport) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  await page.setViewport(viewport);
  await page.setBypassServiceWorker(true);
  await page.evaluateOnNewDocument(() => { localStorage.setItem('kiwiLang', 'fr'); localStorage.removeItem('kiwiSkin2027:dashboard'); });
  // coverage: surface=onboarding locale=fr viewport=desktop
  await page.goto(base + '/dashboard.html?onboarding=1&setup=studio', { waitUntil: 'load' });
  await page.waitForSelector('.ks-root .ks-h', { timeout: 20000 });
  const classic = await page.evaluate(() => { const r = document.querySelector('.kob-root'); return r ? { shown: r.getBoundingClientRect().width > 0, inert: r.hasAttribute('inert') } : null; });
  assert.ok(!classic || (!classic.shown && classic.inert), 'the studio replaces the classic assistant (hidden and inert underneath)');
  return page;
}
const shot = async (page, name) => { if (shots) await new Promise((r) => setTimeout(r, 900)); if (shots) await page.screenshot({ path: path.join(shots, name + '.png') }); };
const type = async (page, sel, value) => { await page.$eval(sel, (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }, value); };
const next = async (page) => { await page.click('[data-ks-next]'); await new Promise((r) => setTimeout(r, 60)); };
const err = (page) => page.$eval('[data-ks-err]', (el) => el.textContent);

await tests.run('fr-desktop-cafe-with-team-and-import', async (t) => {
  const page = await open(t, { width: 1440, height: 900 });

  t.step('business: name, trade, city');
  await next(page);
  assert.match(await err(page), /prénom|nom|activité/i, 'an empty first screen does not go through');
  await type(page, '[data-ks-f="ownerName"]', 'Salma');
  await type(page, '[data-ks-f="bizName"]', 'Café Atlas');
  if (!(await page.$('[data-ks-trade="cafe"]')) && (await page.$('[data-ks-trade-all]'))) await page.click('[data-ks-trade-all]');
  await page.click('[data-ks-trade="cafe"]');
  await type(page, '[data-ks-f="city"]', 'Tanger');
  assert.match(await page.$eval('.ks-space-top', (el) => el.textContent), /Café Atlas.*Tanger/s, 'the space on the right follows the answers');
  await shot(page, '1-business');
  await next(page);

  t.step('how the café works: tables and delivery');
  assert.ok(await page.$('[data-ks-num="setup.tables"]'), 'a food business is asked about its tables');
  assert.equal(await page.$('[data-ks-num="setup.rooms"]'), null, 'and not about hotel rooms');
  await page.click('[data-ks-inc="setup.tables"]');
  await page.click('[data-ks-inc="setup.tables"]');
  await page.click('[data-ks-opt="service"][data-v="livraison"]');
  assert.match(await page.$eval('.ks-mods', (el) => el.textContent), /12 tables/, 'the floor plan module shows 12 tables');
  assert.equal(await page.$$eval('.ks-plan i', (els) => els.length), 12, 'the miniature room has one cell per table');
  assert.match(await page.$eval('.ks-mods', (el) => el.textContent), /Livraison/, 'delivery appears once chosen');
  await shot(page, '2-work');
  await next(page);

  t.step('team: owner code, three people with their job and code');
  await next(page);
  assert.match(await err(page), /code/i, 'the owner code is required');
  assert.ok(await page.$eval('[data-ks-pin-code="0"]', (el) => el.classList.contains('masked')), 'codes are masked by default');
  await type(page, '[data-ks-pin-code="0"]', '4821');
  const people = [['Youssef Amrani', 'Serveur', '5732'], ['Imane', 'Barista', '6043'], ['Karim', 'Cuisinier', '7154']];
  for (const [i, [name, job, code]] of people.entries()) {
    await page.click('[data-ks-add]');
    const row = i + 1;
    assert.match(await page.$eval(`[data-ks-pin-code="${row}"]`, (el) => el.value), /^\d{4}$/, 'a new person comes with a generated code');
    assert.ok(!(await page.$eval(`[data-ks-pin-code="${row}"]`, (el) => el.classList.contains('masked'))), 'the code of a person being added stays readable');
    await type(page, `[data-ks-pin-name="${row}"]`, name);
    await page.select(`[data-ks-pin-job="${row}"]`, job);
    await type(page, `[data-ks-pin-code="${row}"]`, code);
  }
  await type(page, '[data-ks-pin-code="3"]', '6043');
  await next(page);
  assert.match(await err(page), /même code/, 'two people cannot share a code');
  await type(page, '[data-ks-pin-code="3"]', '0000');
  await next(page);
  assert.match(await err(page), /réservé/, 'a reserved code is refused');
  await type(page, '[data-ks-pin-code="3"]', '7154');
  assert.match(await page.$eval('[data-ks-codes]', (el) => el.textContent), /Masquer tous les codes/, 'codes being typed are readable, so the toggle offers to hide');
  await page.click('[data-ks-codes]');
  assert.equal(await page.$$eval('[data-ks-pin-code].masked', (els) => els.length), 4, 'hiding the codes masks all four');
  await page.click('[data-ks-eye="2"]');
  assert.deepEqual(await page.$$eval('[data-ks-pin-code]', (els) => els.map((el) => el.classList.contains('masked'))), [true, true, false, true], 'checking one code leaves the others masked');
  assert.match(await page.$eval('[data-ks-codes]', (el) => el.textContent), /Masquer tous les codes/, 'the toggle follows what is visible');
  assert.equal(await page.$$eval('.ks-space-team li', (els) => els.length), 4, 'the four people show in the space');
  await shot(page, '3-team');
  await next(page);

  t.step('data: the old till and its item file');
  assert.match(await page.$eval('[data-ks-next]', (el) => el.textContent), /Passer cette étape/, 'an empty optional step says it can be skipped');
  await page.click('[data-ks-before="caisse"]');
  await type(page, '[data-ks-s="tillName"]', 'Ancienne caisse');
  const input = await page.$('[data-ks-file="catalog"]');
  await input.uploadFile(csv);
  await page.waitForFunction(() => /12 lignes lues/.test(document.querySelector('[data-ks-drop="catalog"]').textContent), { timeout: 5000 });
  const peek = await page.$eval('[data-ks-drop="catalog"]', (el) => ({ rows: [...el.querySelectorAll('.ks-peek tr')].map((tr) => tr.textContent), note: (el.querySelector('.ks-peek-ok, .ks-peek-warn') || {}).textContent }));
  assert.deepEqual(peek.rows, ['Café noir12Boissons', 'Café au lait15Boissons', 'Thé à la menthe10Boissons'], 'the first rows of the file are shown as read');
  assert.equal(peek.note, 'Toutes les lignes sont complètes');
  assert.match(await page.$eval('[data-ks-drop="catalog"] .ks-cols', (el) => el.textContent), /nom.*prix/s, 'the columns read from the file are shown');
  await page.click('[data-ks-help]');
  await shot(page, '4-data');
  await next(page);

  t.step('priorities and recap');
  await page.click('[data-ks-goal="sales"]');
  await page.click('[data-ks-goal="stock"]');
  await type(page, '[data-ks-f="dailyGoal"]', '5000');
  await page.click('[data-ks-heard="instagram"]');
  await next(page);
  const recap = await page.$eval('.ks-recap', (el) => el.textContent);
  for (const w of ['Café Atlas', 'Youssef Amrani', 'Barista', 'articles-ancienne-caisse.csv', 'Vendre plus']) assert.ok(recap.includes(w), 'the recap names ' + w);
  await shot(page, '5-recap');

  t.step('create: real results');
  await page.click('[data-ks-next]');
  await page.waitForSelector('.ks-done', { timeout: 15000 });
  await shot(page, '6-done');
  const done = await page.$eval('.ks-results', (el) => el.textContent);
  assert.match(done, /Café Atlas est créé/);
  assert.match(done, /12 articles prêts à importer/, 'the file is counted, not just named');
  assert.ok(await page.$('.ks-results li [data-ks-import="catalog"]'), 'its import button sits in its row');
  assert.match(done, /4 codes pas encore actifs : le serveur les a refusés/, 'a refused code is never shown as active');
  assert.match(await page.$eval('.ks-done .ks-h', (el) => el.textContent), /presque prêt/, 'a partial result is not celebrated');
  assert.ok(await page.$('[data-ks-see-team]'), 'the owner can open Équipe to check');
  assert.deepEqual(await page.$$eval('.ks-stat', (els) => els.map((el) => el.textContent)), ['4dans Équipe', '4codes à renvoyer', '12tables au plan'], 'the results lead with people, codes and tables');
  assert.doesNotMatch(done, /codes de caisse actifs/);
  t.step('retry the refused codes');
  acceptCodes = true;
  await page.click('[data-ks-retry-codes]');
  await page.waitForFunction(() => [...document.querySelectorAll('.ks-stat')].some((el) => el.textContent === '4codes actifs'), { timeout: 10000 });
  assert.doesNotMatch(await page.$eval('.ks-results', (el) => el.textContent), /codes pas encore actifs/, 'the failed row leaves once the codes are in');
  assert.deepEqual(codeBatches, [4], 'the retry sends the four codes once');
  assert.equal(await page.$('[data-ks-retry-codes]'), null, 'the retry button leaves once the codes are in');
  assert.match(await page.$eval('.ks-done .ks-h', (el) => el.textContent), /Café Atlas est prêt/, 'once the codes are in, the space is ready');
  await shot(page, '6b-done-ok');

  const team = await page.evaluate(() => {
    const byVenue = (window.__kiwiTeamV2 && window.__kiwiTeamV2.byVenue) || {};
    const all = Object.values(byVenue).flat().filter((m) => m && m.createdAt);
    return all.map((m) => ({ name: (m.firstName + ' ' + m.lastName).trim(), fn: m.function, role: m.role, code: m.pinCode }));
  });
  for (const [name, fn, role, code] of [['Salma', 'Propriétaire', 'owner', '4821'], ['Youssef Amrani', 'Serveur', 'staff', '5732'], ['Imane', 'Barista', 'staff', '6043'], ['Karim', 'Cuisinier', 'staff', '7154']]) {
    const m = team.find((x) => x.name === name);
    assert.ok(m, name + ' is in Équipe');
    assert.equal(m.fn, fn, name + ' keeps the job chosen at setup');
    assert.equal(m.role, role, name + ' has the right role');
    assert.equal(m.code, code, name + ' opens the till with the code chosen at setup');
  }
  const saved = await page.evaluate(() => {
    const keys = Object.keys(localStorage).filter((k) => /^kiwiTeam/.test(k));
    for (const k of keys) { try { const d = JSON.parse(localStorage.getItem(k)); if (d && d.byVenue) return Object.values(d.byVenue).flat().map((m) => ({ name: (m.firstName + ' ' + m.lastName).trim(), fn: m.function })); } catch (_) {} }
    return [];
  });
  for (const [name, fn] of [['Youssef Amrani', 'Serveur'], ['Imane', 'Barista'], ['Karim', 'Cuisinier'], ['Salma', 'Propriétaire']]) {
    assert.ok(saved.some((m) => m.name === name && m.fn === fn), name + ' is saved in Équipe as ' + fn + ' (not only shown)');
  }
  const venue = await page.evaluate(() => {
    const id = localStorage.getItem('kiwiVenue') || '';
    const list = JSON.parse(localStorage.getItem('kiwiCustomVenues') || '[]');
    const v = (Array.isArray(list) ? list : Object.values(list)).find((x) => x && (x.id === id || x.name === 'Café Atlas'));
    const setup = v ? JSON.parse(localStorage.getItem('kiwiSetup:' + v.id) || 'null') : null;
    return v ? { name: v.name, setup, draft: localStorage.getItem('kiwiSetupDraft:v1') } : null;
  });
  assert.ok(venue && venue.name === 'Café Atlas', 'the business exists on this device');
  assert.equal(venue.setup && venue.setup.tables, 12, 'its answers (12 tables) stay with it on this device');
  assert.ok(venue.setup && venue.setup.service.includes('livraison'), 'and delivery');
  assert.equal(venue.draft, null, 'the in-progress copy of the answers is cleared once created');
  assert.equal(profiles.length, 1, 'the answers went to the account profile');
  assert.equal(profiles[0].trade, 'cafe');
  assert.equal(profiles[0].before, 'caisse');
  assert.equal(profiles[0].importHelp, true);
  assert.deepEqual(profiles[0].roles, ['Serveur', 'Barista', 'Cuisinier']);
  assert.ok(!JSON.stringify(profiles[0]).match(/4821|5732|6043|7154/), 'no code ever leaves in the profile');
  assert.ok(!JSON.stringify(profiles[0]).includes('Youssef'), 'nor anyone’s name');
  const draft = await page.evaluate(() => localStorage.getItem('kiwiOnboardingDraft:v1') || '');
  assert.ok(!/4821|5732|6043|7154/.test(draft), 'the draft keeps no code');

  t.step('the item file opens in the official import, with its review');
  await page.click('[data-ks-import="catalog"]');
  await page.waitForFunction(() => /Café noir|12/.test((document.querySelector('.kiwi-modal') || {}).textContent || ''), { timeout: 10000 });
  await shot(page, '7-import');
  assert.ok(await page.$('.kiwi-modal [data-kci-go]'), 'the review has its confirm button: nothing is written before it');

  t.step('enter the dashboard');
  await page.evaluate(() => { document.querySelectorAll('.kiwi-backdrop').forEach((b) => b.remove()); });
  const entered = page.evaluate(() => new Promise((r) => document.addEventListener('kiwi-onboarded', () => r(true), { once: true })));
  await page.click('[data-ks-enter]');
  assert.equal(await entered, true, 'the dashboard is told the merchant is onboarded');
  await page.waitForFunction(() => !document.querySelector('.ks-root'), { timeout: 3000 });
});

await tests.run('fr-phone-studio-fits', async (t) => {
  // coverage: surface=onboarding locale=fr viewport=phone
  const page = await open(t, { width: 390, height: 844, isMobile: true });
  const fit = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth > innerWidth, aside: getComputedStyle(document.querySelector('.ks-space')).display }));
  assert.equal(fit.overflow, false, 'nothing overflows sideways on a phone');
  assert.equal(fit.aside, 'none', 'the preview panel steps aside on a phone');
  await shot(page, 'phone-1');
  t.step('the pill opens the whole space');
  await type(page, '[data-ks-f="bizName"]', 'Café Atlas');
  assert.match(await page.$eval('[data-ks-pulse]', (el) => el.textContent), /Café Atlas/, 'the pill follows the answers');
  await page.click('[data-ks-pulse]');
  const sheet = await page.evaluate(() => ({ shown: getComputedStyle(document.querySelector('.ks-space')).display, expanded: document.querySelector('[data-ks-pulse]').getAttribute('aria-expanded'), name: document.querySelector('.ks-space').textContent }));
  assert.equal(sheet.shown, 'block', 'tapping the pill shows the space');
  assert.equal(sheet.expanded, 'true');
  assert.match(sheet.name, /Café Atlas/, 'the sheet is the live space');
  await shot(page, 'phone-2');
  await page.click('[data-ks-sheet-close]');
  assert.equal(await page.$eval('.ks-space', (el) => getComputedStyle(el).display), 'none', 'the close button shuts the sheet');
  assert.equal(await page.$eval('[data-ks-pulse]', (el) => el.getAttribute('aria-expanded')), 'false');
});

/* ?setup=preview : the whole setup on a throwaway state. Nothing may reach the
 * server (no profile, no codes), the team and the classic draft stay as they
 * were, and leaving reloads the page without the parameter. */
await tests.run('fr-desktop-preview-saves-nothing', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  await page.setViewport({ width: 1440, height: 900 });
  await page.setBypassServiceWorker(true);
  await page.evaluateOnNewDocument(() => { localStorage.setItem('kiwiLang', 'fr'); localStorage.removeItem('kiwiSkin2027:dashboard'); });
  // coverage: surface=onboarding locale=fr viewport=desktop
  await page.goto(base + '/dashboard.html?setup=preview', { waitUntil: 'load' });
  await page.waitForSelector('.ks-root.preview .ks-h', { timeout: 20000 });
  const keys = () => page.evaluate(() => ({ team: JSON.stringify((window.__kiwiTeamV2 || {}).byVenue || {}), setup: Object.keys(localStorage).filter((k) => /^kiwiSetup|^kiwiOnboard|^kiwiPins$|^kiwiBizName$|^kiwiOwnerName$/.test(k)).sort() }));
  const before = await keys();
  const profilesBefore = profiles.length, postsBefore = configPosts;
  assert.match(await page.$eval('[data-ks-trial]', (el) => el.textContent), /Essai.*rien n’est enregistré/s, 'every screen says it is a trial');
  // Kiwi.toast builds its container on the next animation frame: wait two before measuring.
  const hush = await page.evaluate(() => new Promise((done) => { try { window.Kiwi.toast('Codes de l’équipe non enregistrés', { type: 'danger', force: true }); } catch (_) {} requestAnimationFrame(() => requestAnimationFrame(() => { const c = document.querySelector('.kiwi-toasts'); done(c ? getComputedStyle(c).display : 'missing'); })); }));
  assert.equal(hush, 'none', 'the dashboard underneath keeps its notices to itself during the trial');

  t.step('walk it with a team member');
  await type(page, '[data-ks-f="ownerName"]', 'Salma');
  await type(page, '[data-ks-f="bizName"]', 'Café Essai');
  if (!(await page.$('[data-ks-trade="cafe"]')) && (await page.$('[data-ks-trade-all]'))) await page.click('[data-ks-trade-all]');
  await page.click('[data-ks-trade="cafe"]');
  await type(page, '[data-ks-f="city"]', 'Tanger');
  await next(page); await next(page);
  await type(page, '[data-ks-pin-code="0"]', '4821');
  await page.click('[data-ks-add]');
  await type(page, '[data-ks-pin-name="1"]', 'Imane');
  await page.select('[data-ks-pin-job="1"]', 'Barista');
  await type(page, '[data-ks-pin-code="1"]', '6043');
  await next(page); await next(page); await next(page);
  await page.click('[data-ks-next]');
  await page.waitForSelector('.ks-done', { timeout: 20000 });
  await shot(page, '8-preview-done');
  const done = await page.$eval('.ks-done', (el) => el.textContent);
  assert.match(done, /Café Essai est prêt/, 'the trial ends on the same success screen');
  assert.match(done, /rien n’a été enregistré/, 'which says nothing was saved');
  assert.match(done, /Café Essai serait créé/, "the result lines speak in the conditional");
  assert.doesNotMatch(done, /codes actifs|est créé/, "and claim nothing was created");
  assert.equal(await page.$('[data-ks-see-team]'), null, 'no « Voir mon équipe »: nobody was added');
  assert.equal(await page.$('[data-ks-import]'), null, 'no import from a trial');

  t.step('nothing was written');
  assert.equal(profiles.length, profilesBefore, 'no signup profile sent');
  assert.equal(configPosts, postsBefore, 'no codes sent');
  assert.deepEqual(await keys(), before, 'team, draft and setup keys unchanged on this device');

  t.step('leave the trial');
  await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), page.click('[data-ks-enter]')]);
  assert.equal(new URL(page.url()).searchParams.has('setup'), false, 'leaving reloads the page without ?setup');
});

await browser.close();
fs.rmSync(tmp, { recursive: true, force: true });
server.closeAllConnections();
await new Promise((resolve) => server.close(resolve));
await tests.finish();
