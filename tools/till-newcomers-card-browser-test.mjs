#!/usr/bin/env node
/* Tableau de bord › carte « Ajouter Karim ? » (assets/till-newcomers.js). Vrai
 * Chromium, vrai fichier, la route /api/till-payees simulée.
 *
 * La carte écrivait toujours le montant à la française suivi de « MAD », même
 * en arabe ; sur téléphone elle se posait sur la barre d'onglets flottante ;
 * et ce role="dialog" ne prenait ni ne rendait le focus (note Fable du
 * 30 nov. 2026, 6/10). Tenu ici :
 *   - le montant passe par KiwiNumber.amount, suivi de « درهم » en arabe ;
 *   - sur téléphone, la carte s'arrête au-dessus de la capsule d'onglets ;
 *   - personne n'écrit : la carte prend le focus, et le rend en se fermant ;
 *     quelqu'un écrit dans un champ : la carte ne lui vole pas le focus ;
 *   - Échap vaut « Plus tard ». */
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

const page = (lang, extra) => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"></head><body>
<input id="search" placeholder="Rechercher">
${extra || ''}
<script>
  window.__kiwiNewcomerDelay = 0;
  window.KiwiEnv = { isReal: () => true };
  window.KiwiVenue = { getCurrentVenueData: () => ({ slug: 'test-kiwi' }) };
  window.KiwiNumber = { amount: (v) => '[' + v + ']' };
  window.Kiwi = { handlers: {}, toast() {} };
  window.fetch = async () => new Response(JSON.stringify({ newcomers: [{ kind: 'staff', key: 'karim', name: 'Karim TEST', cents: 125000, count: 2 }] }), { status: 200, headers: { 'content-type': 'application/json' } });
</script>
<script src="/assets/till-newcomers.js"></script>
</body></html>`;
const TABBAR = '<nav class="kw-tabbar" style="position:fixed;left:0;right:0;bottom:0;padding:6px 14px 18px;display:flex;justify-content:center"><div class="kw-capsule" style="height:58px;width:300px;border-radius:999px;background:#123"></div></nav>';

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/assets/till-newcomers.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(fs.readFileSync(path.join(ROOT, 'assets/till-newcomers.js'))); return; }
  const lang = url.searchParams.get('lang') || 'fr';
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(page(lang, url.searchParams.get('tabbar') ? TABBAR : ''));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('till-newcomers-card', { browser });

async function open(t, query, { width = 1280, before } = {}) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.setViewport({ width, height: 800 });
  if (before) await p.evaluateOnNewDocument(before);
  await p.goto(base + query, { waitUntil: 'load' });
  await p.waitForSelector('.kw-newcomer');
  return p;
}
const title = (p) => p.$eval('.kw-newcomer .nc-t', (b) => b.textContent);

await T.run('montant · KiwiNumber, « MAD » en français, « درهم » en arabe', async (t) => {
  let p = await open(t, '?lang=fr');
  assert.match(await title(p), /\[1250\] MAD/, 'French: the shared formatter, then MAD');
  p = await open(t, '?lang=ar');
  const ar = await title(p);
  assert.match(ar, /\[1250\] درهم/, 'Arabic: the shared formatter, then درهم');
  assert.ok(!/MAD/.test(ar), 'no MAD in Arabic');
  assert.deepEqual(p.errors, []);
});

await T.run('téléphone · la carte s’arrête au-dessus de la capsule d’onglets', async (t) => {
  const p = await open(t, '?lang=fr&tabbar=1', { width: 390 });
  await p.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished))); // where it rests, not mid-spring
  const v = await p.evaluate(() => ({ card: document.querySelector('.kw-newcomer').getBoundingClientRect().bottom, bar: document.querySelector('.kw-capsule').getBoundingClientRect().top }));
  assert.ok(v.card <= v.bar - 8, `card bottom ${v.card} stays above the capsule top ${v.bar}`);
});

await T.run('focus · pris quand personne n’écrit, rendu à la fermeture ; Échap vaut « Plus tard »', async (t) => {
  const p = await open(t, '?lang=fr');
  assert.equal(await p.evaluate(() => !!document.activeElement.closest('.kw-newcomer')), true, 'the card takes focus');
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.querySelector('.kw-newcomer'));
  assert.equal(await p.evaluate(() => !!document.activeElement.closest('.kw-newcomer')), false, 'focus left the closed card');
  assert.ok(await p.evaluate(() => { try { return Object.keys(JSON.parse(sessionStorage.getItem('kiwiTillNewcomers:test-kiwi') || '{}')).length === 1; } catch (_) { return false; } }), 'Escape is « Plus tard »: remembered for this session only');
});

await T.run('focus · quelqu’un écrit dans un champ : la carte ne lui vole pas le focus', async (t) => {
  const p = await open(t, '?lang=fr', { before: () => { window.__kiwiNewcomerDelay = 0; document.addEventListener('DOMContentLoaded', () => document.getElementById('search').focus()); } });
  assert.equal(await p.evaluate(() => document.activeElement.id), 'search', 'the search field keeps the focus');
});

await browser.close();
server.close();
await T.finish();
