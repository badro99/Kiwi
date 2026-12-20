#!/usr/bin/env node
/* Site public › page 404 (404.html, copiée dans 404/index.html). Vrai
 * Chromium, vrai fichier servi comme Cloudflare Pages le sert : à l'adresse
 * du lien mort, avec un statut 404.
 *
 * La page parlait français à tout le monde, avec une ligne en anglais et une
 * en arabe en bas, et n'offrait ni la connexion ni la démo (note Fable du
 * 30 nov. 2026, 7/10). Tenu ici :
 *   - un lien mort sous /en/, /ar/, /de/, /es/, /it/, /nl/ montre la page dans
 *     cette langue (lang, dir, titre, boutons), l'accueil pointe vers la même
 *     langue ;
 *   - un lien mort sans langue reste en français ;
 *   - chaque version propose Se connecter (/dashboard.html), la démo (le même
 *     formulaire de rappel que la page d'accueil, dans cette langue) et l'assistance ;
 *   - les deux fichiers 404 restent identiques ; aucune erreur de script ;
 *   - la page porte l'en-tête et le pied de page du site (revue du 7 déc. 2026),
 *     un seul de chaque, dans la langue du chemin : arabe sous /ar/, anglais
 *     sous /en/ (et /de/, /es/, /it/, /nl/, dont le logo mène à leur accueil),
 *     français ailleurs. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(ROOT, '404.html'), 'utf8');
assert.equal(fs.readFileSync(path.join(ROOT, '404/index.html'), 'utf8'), html, '404.html and 404/index.html stay identical');

let puppeteer;
try { puppeteer = createRequire(path.join(ROOT, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || process.env.CHROME_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

/* What the callback form asks in each language (assets/landing-demo-funnel.js): the demo
   button opens that form over the page, and its plain link is an e-mail without script. */
const DEMO_TITLE = { fr: /démo de 20 minutes/, en: /20-minute demo/, ar: /20 دقيقة/, de: /20 Minuten/, es: /demo de 20 minutos/, it: /demo di 20 minuti/, nl: /demo van 20 minuten/ };
const DEMO_FALLBACK = 'mailto:contact@kiwi-os.com?subject=Kiwi%20Demo';

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const rel = url.pathname.slice(1);
  if (/^(images|assets)\//.test(rel) && !rel.includes('..') && fs.existsSync(path.join(ROOT, rel))) {
    res.writeHead(200, { 'content-type': rel.endsWith('.svg') ? 'image/svg+xml' : rel.endsWith('.css') ? 'text/css' : rel.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' });
    res.end(fs.readFileSync(path.join(ROOT, rel))); return;
  }
  res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' }); res.end(html);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('public-404-locale', { browser });

async function look(t, p404) {
  const page = t.watch(await browser.newPage());
  t.defer(() => page.close());
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${port}${p404}`, { waitUntil: 'networkidle0' });
  const v = await page.evaluate(() => ({
    lang: document.documentElement.lang, dir: document.documentElement.dir, title: document.title,
    h1: document.querySelector('h1').textContent,
    links: [...document.querySelectorAll('.actions a')].map((a) => ({ text: a.textContent.trim(), href: a.getAttribute('href') })),
    home: document.querySelector('.site-header .brand').getAttribute('href'),
    headers: document.querySelectorAll('.site-header').length,
    footers: document.querySelectorAll('.site-footer').length,
    chrome: [...document.querySelectorAll('[data-chrome]')].map((el) => el.getAttribute('data-chrome')),
    signin: document.querySelector('.site-header .nav-signin').textContent.trim(),
  }));
  await page.click('.actions [data-kiwi-demo]');
  await page.waitForSelector('[role=dialog][aria-labelledby=kdf-title]', { visible: true });
  v.demoTitle = await page.$eval('#kdf-title', (e) => e.textContent);
  v.errors = errors;
  return v;
}
const has = (v, href) => v.links.find((l) => l.href === href);

const CASES = [
  { p: '/en/old-pricing', lang: 'en', dir: 'ltr', h1: /does not exist/, login: 'Sign in' },
  { p: '/ar/old-pricing', lang: 'ar', dir: 'rtl', h1: /غير موجودة/, login: 'تسجيل الدخول' },
  { p: '/de/alt', lang: 'de', dir: 'ltr', h1: /gibt es nicht/, login: 'Anmelden' },
  { p: '/es/viejo', lang: 'es', dir: 'ltr', h1: /no existe/, login: 'Iniciar sesión' },
  { p: '/it/vecchio', lang: 'it', dir: 'ltr', h1: /non esiste/, login: 'Accedi' },
  { p: '/nl/oud', lang: 'nl', dir: 'ltr', h1: /bestaat niet/, login: 'Log in' },
  { p: '/fr/ancien', lang: 'fr', dir: 'ltr', h1: /n’existe pas/, login: 'Se connecter' },
  { p: '/zzz-nonexist', lang: 'fr', dir: 'ltr', h1: /n’existe pas/, login: 'Se connecter', homeLocale: 'fr' },
];

for (const c of CASES) {
  await T.run(`${c.p} · la page parle ${c.lang}, avec connexion, démo et assistance`, async (t) => {
    const v = await look(t, c.p);
    const loc = c.homeLocale || c.lang;
    assert.equal(v.lang, c.lang, 'html lang follows the path');
    assert.equal(v.dir, c.dir, 'direction follows the language');
    assert.match(v.h1, c.h1, 'the heading is in that language');
    assert.equal(v.home, `/${loc}/`, 'the logo goes to that language’s homepage');
    assert.ok(has(v, `/${loc}/`), 'a homepage button in that language');
    const login = has(v, '/dashboard.html');
    assert.ok(login, 'a sign-in button');
    assert.equal(login.text, c.login, 'the sign-in label matches the landing page');
    assert.ok(has(v, DEMO_FALLBACK), 'the demo button still reaches Kiwi without script');
    assert.match(v.demoTitle, DEMO_TITLE[c.lang], 'the demo button opens the callback form in that language');
    assert.ok(has(v, '/support'), 'the support button stays');
    assert.equal(v.headers, 1, 'one site header');
    assert.equal(v.footers, 1, 'one site footer');
    const chrome = c.lang === 'fr' || c.lang === 'ar' ? c.lang : 'en';
    assert.deepEqual(v.chrome, [chrome, chrome], `the header and footer of the ${chrome} site`);
    assert.equal(v.signin, { fr: 'Se connecter', en: 'Sign in', ar: 'تسجيل الدخول' }[chrome], 'the header speaks that language');
    if (c.lang !== 'fr') assert.ok(!/introuvable|ERREUR|Retour/.test(v.title + v.links.map((l) => l.text).join(' ')), 'no French left in the title or buttons');
    assert.deepEqual(v.errors, []);
  });
}

await browser.close();
server.close();
await T.finish();
