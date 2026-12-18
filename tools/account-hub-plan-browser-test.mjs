#!/usr/bin/env node
/* Mon profil › la formule et le commerce affichés (assets/account.js, openProfile
 * et openBilling). Vrai Chromium, vrais fichiers.
 *
 * Note Fable du 30 nov. 2026 (6,5/10) : le hub du compte gardait des
 * constantes de démo. Un vrai compte en Basic voyait le badge « KIWI PRO »
 * (réglage local par défaut « pro »), le commerce « Amira Boutique » quand
 * aucun nom n'était connu, et l'app native « Kiwi Pro » pour tout le monde.
 * Tenu ici :
 *   - compte réel : la formule vient du serveur, même si l'appareil garde un
 *     ancien réglage ; nom et prix viennent du catalogue (assets/plan-catalog.js),
 *     en FR, EN et AR ;
 *   - formule inconnue du serveur : aucun badge inventé ;
 *   - aucun nom de commerce de démo dans un vrai compte ;
 *   - app native : la carte d'abonnement nomme la vraie formule ;
 *   - démo : la formule choisie en démo, prix du catalogue. */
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
  const real = params.get('real') === '1'; const plan = params.get('plan') || ''; if (params.get('lang')) window.KiwiI18n = { getLang: () => params.get('lang') }; if (params.get('local')) localStorage.setItem('kiwiSet:plan', params.get('local')); if (params.get('native') === '1') document.documentElement.classList.add('kiwi-native');
  if (real) {
    window.KiwiEnv = { isReal: () => true };
    window.KiwiMe = { email: 'patron@test.kiwi', name: 'TEST KIWI' };
    window.KiwiVenue = { getPlan: () => plan };
    window.KiwiCloudDoc = { currentSlug: () => 'amira-test' };
  }
  const handlers = {};
  window.Kiwi = {
    handlers,
    toast: (m, o) => window.toasts.push({ m, type: o && o.type, desc: o && o.desc }),
    appPage: (id, { body, title }) => { document.getElementById('app').innerHTML = '<h1 class="t">' + (title || '') + '</h1>' + body; },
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
<script src="/assets/plan-catalog.js"></script>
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
const T = suite('account-hub-plan', { browser });
async function open(t, query, handler) {
  const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage()); const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.goto('http://127.0.0.1:' + port + '/?' + query, { waitUntil: 'networkidle0' });
  await p.evaluate((h) => window.Kiwi.handlers[h](), handler);
  await p.waitForFunction(() => document.getElementById('app').textContent.length > 20);
  const text = await p.$eval('#app', (el) => el.innerText);
  const badge = await p.$eval('#app', (el) => { const b = el.querySelector('.acc-plan-badge'); return b ? b.textContent : null; });
  return { text, badge, errors };
}

await T.run('compte réel en Basic, appareil resté sur « pro » : le hub dit Basic', async (t) => {
  const r = await open(t, 'real=1&plan=basic&local=pro', 'account-billing');
  assert.equal(r.badge, 'Kiwi Basic'); assert.doesNotMatch(r.text, /KIWI PRO|Kiwi Pro/); assert.deepEqual(r.errors, []);
});
await T.run('le titre du hub suit la langue (Mon Kiwi, My Kiwi, عربي)', async (t) => {
  for (const [lang, want] of [['fr', 'Mon Kiwi'], ['en', 'My Kiwi'], ['ar', 'Kiwi الخاص بي']]) {
    const r = await open(t, 'real=1&plan=basic&lang=' + lang, 'account-billing');
    assert.ok(r.text.startsWith(want), lang + ': ' + r.text.slice(0, 30));
  }
});
await T.run('compte réel : aucun commerce de démo quand aucun nom n’est connu', async (t) => {
  const r = await open(t, 'real=1&plan=plus', 'account-billing');
  assert.doesNotMatch(r.text, /Amira Boutique|Café Atlas|Rachid/); assert.equal(r.badge, 'Kiwi Plus');
});
await T.run('compte réel sans formule connue : pas de badge inventé', async (t) => {
  const r = await open(t, 'real=1&local=ultra', 'account-billing');
  assert.equal(r.badge, null); assert.doesNotMatch(r.text, /Kiwi Ultra|Kiwi Pro/);
});
await T.run('profil réel : la ligne de formule nomme la formule du serveur, en EN et AR aussi', async (t) => {
  for (const [lang, re] of [['fr', /Kiwi Plus/], ['en', /Kiwi Plus/], ['ar', /Kiwi Plus/]]) {
    const r = await open(t, 'real=1&plan=plus&local=pro&lang=' + lang, 'account-profile');
    assert.match(r.text, re, lang); assert.doesNotMatch(r.text, /Kiwi Pro\b/, lang);
  }
});
await T.run('app native : la carte d’abonnement nomme la vraie formule', async (t) => {
  const r = await open(t, 'real=1&plan=ultra&native=1', 'account-profile');
  assert.match(r.text, /Kiwi Ultra/i); assert.doesNotMatch(r.text, /Kiwi Pro\b/i);
});
await T.run('démo : la formule choisie en démo, prix du catalogue', async (t) => {
  const fr = await open(t, 'local=plus', 'account-profile');
  assert.match(fr.text, /Kiwi Plus · 300 MAD/);
  const ar = await open(t, 'local=plus&lang=ar', 'account-profile');
  assert.match(ar.text, /300 درهم/);
});

await browser.close();
server.close();
await T.finish();
