#!/usr/bin/env node
/* Paie › relevés imprimés en arabe (assets/planning/pay-statement.js,
 * statementHtml). Vrai Chromium, vraie fonction, 40 personnes aux noms longs.
 *
 * La mise en page d'un long lot en arabe n'avait jamais été rendue (note Fable
 * du 30 nov. 2026, 6,5/10, r21 planning#A2). Tenu ici, en rendu d'impression :
 *   - la page se lit de droite à gauche, en arabe, et l'unité est « درهم »
 *     (le relevé imprimait « MAD » même en arabe) ;
 *   - la police arabe auto-hébergée (IBM Plex Sans Arabic) est vraiment
 *     chargée : la feuille du relevé ne la déclarait pas, l'impression
 *     retombait sur une police système ;
 *   - aucun nom, titre ni tableau ne déborde de sa page, même un nom de
 *     80 caractères sans espace ;
 *   - 40 relevés font exactement 40 pages A4 dans le PDF. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
import { statementHtml } from '../assets/planning/pay-statement.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(ROOT, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || process.env.CHROME_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const core = { esc, trLang: () => 'ar', fmtPay: (n) => n.toFixed(2), fmtHours: (h) => String(h) };
const NAMES = ['عبد الرحمن بن عبد الله الإدريسي الحسني', 'فاطمة الزهراء بنت محمد العلوي المراكشي', 'يوسف'];
const rows = Array.from({ length: 40 }, (_, i) => {
  const name = i === 7 ? 'ا'.repeat(80) : NAMES[i % 3] + ' ' + (i + 1);
  return { id: 'm' + i, name, ref: 'RP-20261101-m' + i, replaces: i % 5 === 0 ? 'RP-20261101-old' + i : '', hours: 173.5, rate: 2500, base: 433750, gross: 1234567, advance: 50000, net: 1184567, rated: true };
});
const html = statementHtml(core, { name: 'مقهى أميرة · طنجة', ice: '001234567000089' }, { days: ['2026-11-01', '2026-11-30'] }, rows);

const TYPES = { '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(html); return; }
  const rel = url.pathname.slice(1), file = path.join(ROOT, rel);
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(file)) { res.writeHead(200, { 'content-type': TYPES[path.extname(rel)] || 'application/octet-stream' }); res.end(fs.readFileSync(file)); return; }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const T = suite('pay-statement-arabic-print', { browser });

await T.run('40 relevés en arabe · droite à gauche, درهم, police arabe chargée, rien ne déborde, 40 pages A4', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.emulateMediaType('print');
  await p.setViewport({ width: 794, height: 1123 }); // A4 at 96 dpi
  await p.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'networkidle0' });
  await p.evaluate(() => document.fonts.ready);
  const v = await p.evaluate(() => {
    const over = [];
    for (const el of document.querySelectorAll('article, article *')) {
      if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline') over.push(el.tagName + ':' + el.textContent.slice(0, 30));
    }
    return {
      dir: document.documentElement.dir, lang: document.documentElement.lang,
      articles: document.querySelectorAll('article').length,
      text: document.body.innerText,
      plex: [...document.fonts].some((f) => f.family.replace(/"/g, '') === 'IBM Plex Sans Arabic' && f.status === 'loaded'),
      over, pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  assert.equal(v.dir, 'rtl');
  assert.equal(v.lang, 'ar');
  assert.equal(v.articles, 40, 'one statement per person');
  assert.ok(/درهم/.test(v.text) && !/MAD/.test(v.text), 'the unit is درهم, never MAD, on an Arabic statement');
  assert.ok(v.plex, 'the self-hosted Arabic font is loaded for printing');
  assert.deepEqual(v.over, [], 'no name, heading or table overflows its box');
  assert.ok(v.pageOverflow <= 0, 'nothing pushes the page wider than A4');
  const pdf = Buffer.from(await p.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true }));
  const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
  assert.equal(pages, 40, `40 statements print on 40 A4 pages (got ${pages})`);
  assert.deepEqual(errors, []);
});

await browser.close();
server.close();
await T.finish();
