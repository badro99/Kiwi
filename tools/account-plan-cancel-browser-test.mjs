#!/usr/bin/env node
/* Mon profil · Résilier, Changer de formule, Mot de passe (assets/account.js).
 * Vrai Chromium, vrai fichier, vrais clics.
 *
 * « Résilier » écrivait kiwiSet:plan sur l'appareil et affichait « Demande
 * enregistrée » : rien n'arrivait chez Kiwi (note Fable du 30 nov. 2026,
 * 2,5/10). Tenu ici :
 *   - compte réel : la formule affichée est celle du serveur, « Résilier »
 *     envoie un ticket au support et montre sa référence ; aucun kiwiSet:plan ;
 *   - un refus du serveur dit « Demande non envoyée », jamais un succès ;
 *   - démo : rien n'est envoyé, et la page le dit ;
 *   - plus de ligne 2FA, « Modifier » le mot de passe poste à /auth/password
 *     et affiche le motif d'un refus. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(ROOT, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || process.env.CHROME_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const page = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><link rel="stylesheet" href="/assets/tokens.css"></head>
<body><div id="app"></div>
<script>
  window.calls = []; window.toasts = []; window.ticketStatus = 200; window.pwAnswer = { status: 200, body: { ok: true } };
  const params = new URLSearchParams(location.search);
  const real = params.get('real') === '1';
  if (real) {
    window.KiwiEnv = { isReal: () => true };
    window.KiwiMe = { email: 'patron@test.kiwi', name: 'TEST KIWI' };
    window.KiwiVenue = { getPlan: () => 'plus' };
    window.KiwiCloudDoc = { currentSlug: () => 'amira-test' };
  }
  const handlers = {};
  window.Kiwi = {
    handlers,
    toast: (m, o) => window.toasts.push({ m, type: o && o.type, desc: o && o.desc }),
    appPage: (id, { body }) => { document.getElementById('app').innerHTML = body; },
    modal: ({ body, foot }) => {
      const el = document.createElement('div'); el.className = 'kiwi-modal';
      el.innerHTML = '<div>' + body + '</div><div>' + (foot || '') + '</div>';
      document.body.appendChild(el);
      return { el, close() { el.remove(); } };
    },
  };
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-action]'); if (!a) return;
    const h = handlers[a.dataset.action]; if (h) h(a, a.dataset.arg);
  });
  handlers['upgrade-pro'] = () => window.calls.push({ url: 'upgrade-pro' });
  window.fetch = async (url, opts = {}) => {
    window.calls.push({ url: String(url), method: opts.method || 'GET', body: opts.body || null });
    const res = (b, s) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
    if (String(url) === '/auth/password') return res(window.pwAnswer.body, window.pwAnswer.status);
    if (String(url) === '/api/support/tickets') return window.ticketStatus === 200 ? res({ ok: true, ticket: { id: 't1', reference: 'KW-2026-0042' } }, 200) : res({ error: 'nope' }, window.ticketStatus);
    return res({}, 404);
  };
</script>
<script src="/assets/account.js"></script>
<script src="/assets/account-actions.js"></script>
</body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page); return; }
  const rel = url.pathname.slice(1);
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(path.join(ROOT, rel))) { res.writeHead(200, { 'content-type': rel.endsWith('.css') ? 'text/css' : 'text/javascript' }); res.end(fs.readFileSync(path.join(ROOT, rel))); return; }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('account-plan-cancel', { browser });

async function open(t, ctx, real) {
  const p = t.watch(await ctx.newPage());
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(`http://127.0.0.1:${port}/?real=${real ? 1 : 0}`, { waitUntil: 'networkidle0' });
  await p.evaluate(() => { try { localStorage.clear(); } catch (_) {} window.Kiwi.handlers['account-profile'](); });
  return p;
}

await T.run('compte réel · « Résilier » envoie un ticket et montre sa référence', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = await open(t, ctx, true);
  const text = await p.$eval('#app', (e) => e.innerText);
  assert.match(text, /Kiwi Plus/, 'the plan comes from the server');
  assert.doesNotMatch(text, /2FA|SMS/, 'no 2FA row it cannot set up');
  await p.click('[data-action="upgrade-pro"]');
  assert.ok((await p.evaluate(() => window.calls)).some((c) => c.url === 'upgrade-pro'), '« Changer de formule » opens the plan picker');
  await p.click('[data-action="account-plan-cancel"]');
  await p.waitForSelector('.kiwi-modal [data-confirm]');
  await p.click('.kiwi-modal [data-confirm]');
  await p.waitForFunction(() => window.toasts.length > 0);
  const post = (await p.evaluate(() => window.calls)).find((c) => c.url === '/api/support/tickets');
  assert.ok(post, 'a ticket is posted');
  const body = JSON.parse(post.body);
  assert.equal(body.merchant, 'amira-test');
  assert.equal(body.contact, 'patron@test.kiwi');
  assert.match(body.summary, /résiliation/);
  const toast = (await p.evaluate(() => window.toasts))[0];
  assert.equal(toast.type, 'success');
  assert.match(toast.m, /KW-2026-0042/);
  assert.equal(await p.evaluate(() => localStorage.getItem('kiwiSet:plan')), null, 'nothing is written on the device');
  assert.equal(await p.$('.kiwi-modal'), null);
  assert.deepEqual(p.errors, []);
});

await T.run('compte réel · un refus du serveur ne passe jamais pour un succès', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = await open(t, ctx, true);
  await p.evaluate(() => { window.ticketStatus = 503; });
  await p.click('[data-action="account-plan-cancel"]');
  await p.waitForSelector('.kiwi-modal [data-confirm]');
  await p.click('.kiwi-modal [data-confirm]');
  await p.waitForFunction(() => window.toasts.length > 0);
  const toast = (await p.evaluate(() => window.toasts))[0];
  assert.equal(toast.type, 'warning');
  assert.match(toast.m, /non envoyée/);
  assert.ok(await p.$('.kiwi-modal'), 'the sheet stays open to retry');
});

await T.run('compte réel · « Modifier » le mot de passe poste et dit pourquoi un refus', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = await open(t, ctx, true);
  await p.click('[data-action="account-change-pw"]');
  await p.waitForSelector('.kiwi-modal [data-pw="current"]');
  await p.type('[data-pw="current"]', 'ancien-mot-de-passe-solide');
  await p.type('[data-pw="next"]', 'nouveau-portail-vert-42');
  await p.evaluate(() => { window.pwAnswer = { status: 400, body: { error: 'wrong-current' } }; });
  await p.click('[data-pw-save]');
  await p.waitForFunction(() => document.querySelector('[data-pw-err]').textContent.length > 0);
  assert.match(await p.$eval('[data-pw-err]', (e) => e.textContent), /actuel ne correspond pas/);
  await p.evaluate(() => { window.pwAnswer = { status: 200, body: { ok: true } }; });
  await p.click('[data-pw-others]');
  await p.click('[data-pw-save]');
  await p.waitForFunction(() => window.toasts.length > 0);
  const posts = (await p.evaluate(() => window.calls)).filter((c) => c.url === '/auth/password');
  assert.equal(posts.length, 2);
  assert.deepEqual(JSON.parse(posts[1].body), { current: 'ancien-mot-de-passe-solide', password: 'nouveau-portail-vert-42', signOutOthers: true });
  assert.match((await p.evaluate(() => window.toasts))[0].m, /Mot de passe changé/);
  assert.deepEqual(p.errors, []);
});

await T.run('démo · rien n’est envoyé, et la page le dit', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = await open(t, ctx, false);
  await p.click('[data-action="account-plan-cancel"]');
  await p.waitForSelector('.kiwi-modal [data-confirm]');
  await p.click('.kiwi-modal [data-confirm]');
  await p.waitForFunction(() => window.toasts.length > 0);
  assert.match((await p.evaluate(() => window.toasts))[0].m, /Démo : aucune demande envoyée/);
  assert.equal(await p.evaluate(() => localStorage.getItem('kiwiSet:plan')), null);
  await p.click('[data-action="account-change-pw"]');
  assert.match((await p.evaluate(() => window.toasts))[1].m, /Démo/);
  assert.deepEqual(await p.evaluate(() => window.calls.filter((c) => c.url.startsWith('/'))), [], 'the demo sends nothing');
  assert.deepEqual(p.errors, []);
});

await browser.close();
server.close();
await T.finish();
