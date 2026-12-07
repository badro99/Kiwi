#!/usr/bin/env node
/* Site public › page d'assistance (support.html). Vrai Chromium, vrai fichier.
 *
 * La page n'existait qu'en français et n'avait pas de bouton WhatsApp, alors
 * que l'équipe répond en arabe et en anglais et que la plupart des pannes
 * arrivent par WhatsApp (note Fable du 30 nov. 2026, 5,5/10). Tenu ici :
 *   - la même adresse (/support, celle qu'Apple et Google lisent) parle
 *     français, anglais ou arabe ; l'arabe se lit de droite à gauche ;
 *   - la langue suit l'adresse : ?lang=, l'ancre #sup-xx, sinon la page du
 *     site d'où l'on arrive (/en/…, /ar/…), sinon le français. Ni la langue
 *     du navigateur ni celle choisie dans Kiwi ne changent une adresse
 *     française (revue du 7 déc. 2026 : un navigateur anglais ouvrait /support
 *     en anglais ; ce test l'exigeait avant) ;
 *   - un seul sélecteur de langue (le menu de l'en-tête) et un seul <h1>,
 *     celui de la langue affichée ;
 *   - sans JavaScript, le français s'affiche et les liens de langue marchent
 *     quand même (ancre #sup-en / #sup-ar) ;
 *   - chaque version a les trois pannes courantes, l'adresse de contact et un
 *     bouton WhatsApp dont le message pré-rempli demande l'établissement,
 *     l'appareil et ce qui s'affiche, dans la même langue ;
 *   - l'ancre #mot-de-passe-oublie (lien de l'écran de connexion) reste ;
 *   - rien ne déborde sur un téléphone. */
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

const TYPES = { '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.js': 'text/javascript' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const rel = url.pathname === '/support' ? 'support.html' : url.pathname.slice(1);
  const file = path.join(ROOT, rel);
  if (!rel.includes('..') && fs.existsSync(file) && fs.statSync(file).isFile()) {
    res.writeHead(200, { 'content-type': rel.endsWith('.html') ? 'text/html; charset=utf-8' : TYPES[path.extname(rel)] || 'application/octet-stream' });
    res.end(fs.readFileSync(file)); return;
  }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('support-page-languages', { browser });

async function open(t, url, { js = true, store, acceptLang, referer, width = 1280 } = {}) {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewport({ width, height: 900 });
  await page.setJavaScriptEnabled(js);
  if (acceptLang) await page.setExtraHTTPHeaders({ 'Accept-Language': acceptLang });
  if (acceptLang) await page.evaluateOnNewDocument((l) => { Object.defineProperty(navigator, 'language', { get: () => l }); Object.defineProperty(navigator, 'languages', { get: () => [l] }); }, acceptLang);
  if (store) await page.evaluateOnNewDocument((v) => { try { localStorage.setItem('kiwiLang', v); } catch (_) {} }, store);
  await page.goto(base + url, { waitUntil: 'networkidle0', ...(referer ? { referer: base + referer } : {}) });
  page.errors = errors;
  return page;
}
/* Which language blocks paint, and what the painted one says. */
const look = (page) => page.evaluate(() => {
  const shown = [...document.querySelectorAll('[data-sup-lang]')].filter((b) => b.getClientRects().length > 0);
  const b = shown[0];
  const wa = b && b.querySelector('a[href^="https://wa.me/"]');
  return {
    shown: shown.map((x) => x.getAttribute('data-sup-lang')),
    lang: document.documentElement.lang, dir: document.documentElement.dir || 'ltr',
    h1: b && (b.querySelector('h1') || b.querySelector('h2.legal-title')).textContent.trim(),
    h1s: [...document.querySelectorAll('h1')].map((h) => h.closest('[data-sup-lang]')?.getAttribute('data-sup-lang') || 'outside'),
    pickers: document.querySelectorAll('.language-menu, .sup-langs').length,
    h3: b ? b.querySelectorAll('h3').length : 0,
    contact: !!(b && b.querySelector('a[href="mailto:contact@kiwi-os.com"]')),
    wa: wa && wa.getAttribute('href'), waVisible: !!(wa && wa.getClientRects().length),
    back: document.querySelector('.site-header .nav-signin').textContent.trim(),
    overflow: document.documentElement.scrollWidth - innerWidth,
  };
});
const waText = (href) => decodeURIComponent(href.split('?text=')[1] || '');

await T.run('par défaut · français, trois pannes, WhatsApp avec un message qui demande le diagnostic', async (t) => {
  const page = await open(t, '/support', { acceptLang: 'fr-FR' });
  const v = await look(page);
  assert.deepEqual(v.shown, ['fr'], 'only the French block paints');
  assert.equal(v.lang, 'fr');
  assert.match(v.h1, /Besoin d'aide/);
  assert.equal(v.h3, 3, 'the three common failures');
  assert.ok(v.contact, 'the contact address');
  assert.ok(v.waVisible && v.wa.startsWith('https://wa.me/212624495159?text='), 'a WhatsApp button to the support number');
  assert.match(waText(v.wa), /établissement/i); assert.match(waText(v.wa), /appareil/i); assert.match(waText(v.wa), /écran/i);
  assert.ok(await page.$('#mot-de-passe-oublie'), 'the forgotten-password anchor stays');
  assert.deepEqual(v.h1s, ['fr'], 'a single <h1>, the French one');
  assert.equal(v.pickers, 1, 'one language switcher: the header menu');
  assert.deepEqual(page.errors, []);
});

await T.run('?lang=en · la version anglaise, navigation comprise', async (t) => {
  const v = await look(await open(t, '/support?lang=en', { acceptLang: 'fr-FR' }));
  assert.deepEqual(v.shown, ['en']);
  assert.equal(v.lang, 'en');
  assert.match(v.h1, /Need help/);
  assert.equal(v.h3, 3);
  assert.ok(v.contact);
  assert.match(waText(v.wa), /business/i); assert.match(waText(v.wa), /device/i);
  assert.match(v.back, /Sign in/);
  assert.deepEqual(v.h1s, ['en'], 'a single <h1>, the English one');
});

await T.run('?lang=ar · la version arabe, de droite à gauche, sans débordement sur téléphone', async (t) => {
  const v = await look(await open(t, '/support?lang=ar', { acceptLang: 'fr-FR', width: 375 }));
  assert.deepEqual(v.shown, ['ar']);
  assert.equal(v.lang, 'ar');
  assert.equal(v.dir, 'rtl');
  assert.match(v.h1, /مساعدة/);
  assert.equal(v.h3, 3);
  assert.match(waText(v.wa), /[؀-ۿ]/, 'the WhatsApp message is in Arabic');
  assert.ok(v.overflow <= 0, `no horizontal scroll at 375 px (overflow ${v.overflow})`);
});

await T.run('la langue de l’adresse, pas celle du navigateur', async (t) => {
  assert.deepEqual((await look(await open(t, '/support', { acceptLang: 'en-US' }))).shown, ['fr'], 'an English browser on the French address reads French');
  assert.deepEqual((await look(await open(t, '/support', { store: 'ar', acceptLang: 'fr-FR' }))).shown, ['ar'], 'the app links /support without ?lang=: the language chosen in Kiwi wins over the French default');
  assert.deepEqual((await look(await open(t, '/support?lang=fr', { store: 'en', acceptLang: 'en-US' }))).shown, ['fr'], '?lang=fr stays French');
  assert.deepEqual((await look(await open(t, '/support', { referer: '/ar/' }))).shown, ['ar'], 'arriving from an Arabic page of the site opens Arabic');
});

await T.run('sans JavaScript · le français, et les liens de langue marchent par ancre', async (t) => {
  let v = await look(await open(t, '/support', { js: false }));
  assert.deepEqual(v.shown, ['fr']);
  v = await look(await open(t, '/support?lang=ar#sup-ar', { js: false }));
  assert.deepEqual(v.shown, ['ar'], 'the anchor alone shows the Arabic block');
});

/* Les documents juridiques n'existent qu'en français et ne sont pas traduits à
 * la machine : ils le disent, dans la langue du visiteur, sans l'envoyer
 * ailleurs (revue du 7 déc. 2026). */
const legal = (page) => page.evaluate(() => ({
  lang: document.documentElement.lang,
  notes: [...document.querySelectorAll('[data-lang-note]')].filter((n) => n.getClientRects().length).map((n) => ({ lang: n.lang, dir: n.dir, text: n.textContent })),
  menu: [...document.querySelectorAll('.language-menu .menu-pop a')].map((a) => ({ lang: a.lang, href: a.getAttribute('href'), text: a.textContent })),
  docs: [...document.querySelectorAll('.docs-nav a')].map((a) => a.getAttribute('href')),
  overflow: document.documentElement.scrollWidth - innerWidth,
}));
await T.run('documents en français seul · le menu reste sur la page et le dit, ?lang=ar affiche l’avis arabe', async (t) => {
  let v = await legal(await open(t, '/privacy.html', { acceptLang: 'en-US' }));
  assert.equal(v.lang, 'fr');
  assert.deepEqual(v.notes, [], 'no notice on the French page, whatever the browser language');
  assert.ok(v.menu.every((a) => a.href.startsWith('/privacy.html')), 'every language choice stays on the document: ' + v.menu.map((a) => a.href).join(' '));
  assert.match(v.menu.find((a) => a.lang === 'en').text, /French only/);
  assert.match(v.menu.find((a) => a.lang === 'ar').text, /بالفرنسية فقط/);
  const page = await open(t, '/privacy.html?lang=ar', { width: 360 });
  v = await legal(page);
  assert.equal(v.lang, 'fr', 'the document itself stays French');
  assert.equal(v.notes.length, 1);
  assert.equal(v.notes[0].lang, 'ar'); assert.equal(v.notes[0].dir, 'rtl');
  assert.match(v.notes[0].text, /بالفرنسية فقط/);
  assert.ok(v.docs.every((h) => h.endsWith('?lang=ar')), 'the other documents keep the notice: ' + v.docs.join(' '));
  assert.ok(v.overflow <= 0, `no horizontal scroll at 360 px (overflow ${v.overflow})`);
  assert.deepEqual(page.errors, []);
  v = await legal(await open(t, '/terms.html', { referer: '/en/' }));
  assert.deepEqual(v.notes.map((n) => n.lang), ['en'], 'arriving from the English site shows the English notice');
});

await T.run('état du service · ?lang=ar traduit la page, une mesure injoignable n’affirme rien', async (t) => {
  const page = await open(t, '/status.html?lang=ar', { width: 390 });
  await page.waitForFunction(() => !document.querySelector('[data-status-hero]').classList.contains('pending'));
  const v = await page.evaluate(() => ({
    lang: document.documentElement.lang, dir: document.documentElement.dir,
    h1: document.querySelector('h1').textContent.trim(),
    tags: [...document.querySelectorAll('[data-status-key] .status-tag')].map((x) => x.textContent.trim()),
    headers: document.querySelectorAll('.site-header').length,
  }));
  assert.equal(v.lang, 'ar'); assert.equal(v.dir, 'rtl');
  assert.equal(v.h1, 'حالة الخدمات');
  assert.equal(v.headers, 1, 'one header, the Arabic one');
  assert.deepEqual(v.tags, Array(5).fill('لم يُقَس بعد'), '/api/status is unreachable here: every row reads « not measured »');
});

await browser.close();
server.close();
await T.finish();
