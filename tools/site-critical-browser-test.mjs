#!/usr/bin/env node
/* Kiwi · le premier écran des pages publiques, dessiné par la page seule, est le vrai.
 *
 * tools/site-critical.mjs écrit dans chaque page le style de l'en-tête et du premier bloc, et
 * pose les feuilles après. Ici, chaque famille de pages s'ouvre deux fois à trois largeurs : une
 * fois les feuilles retenues (ce que voit un téléphone lent), une fois les feuilles arrivées. Les
 * deux images doivent être les mêmes : une règle oubliée se verrait comme un saut. */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite, diffPngs } from './browser-trace.mjs';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); } catch { console.log('○ skip: puppeteer-core unavailable'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable'); process.exit(process.env.CI ? 1 : 0); }
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((rq, res) => {
  let p = path.resolve(root, '.' + decodeURIComponent(new URL(rq.url, 'http://local').pathname));
  if (!p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  fs.readFile(p, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(data); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const s = suite('site-critical', { browser });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

/* Une page par famille de feuilles ; l'arabe là où la page change de sens de lecture. */
const PAGES = ['fr/', 'ar/', 'fr/caisse-restaurant/', 'fr/tarifs/', 'fr/logiciel-hotel/', 'fr/outils/verifier-ice/', 'fr/boutique-en-ligne/', 'fr/fonctionnalites/', 'fr/fonctionnalites/orderpro/', 'fr/guides/', 'fr/guides/calcul-food-cost-restaurant/', 'support.html', 'status.html', '404.html']
  .concat((process.env.KIWI_CRITICAL_PAGES || '').split(',').filter(Boolean));
const VIEWS = [[390, 844], [820, 1180], [1440, 900]];

/** La page posée, sans ses scripts ; `held` : les feuilles ne sont jamais servies. */
async function shot(t, url, [width, height], held) {
  const page = await browser.newPage(); t.defer(() => page.close().catch(() => {}));
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.setViewport({ width, height });
  await page.setRequestInterception(true);
  const asked = [];
  page.on('request', (rq) => {
    const u = new URL(rq.url());
    if (u.origin !== origin || u.pathname.endsWith('.js')) return rq.abort();
    if (u.pathname.endsWith('.css')) { asked.push(u.pathname); if (held) return undefined; }
    return rq.continue();
  });
  /* Feuilles retenues, la page ne finit jamais de se charger : on attend ce qui se voit. */
  const arrival = page.goto(origin + '/' + url, { waitUntil: held ? 'domcontentloaded' : 'load', timeout: 60000 }).catch((e) => { if (!held) throw e; });
  if (!held) await arrival;
  const ready = () => page.evaluate(() => !!document.querySelector('main') && !!document.querySelector('main').firstElementChild
    && [...document.images].filter((i) => { const r = i.getBoundingClientRect(); return r.width && r.top < innerHeight && r.bottom > 0; }).every((i) => i.complete)).catch(() => false);
  const t0 = Date.now(); let calm = 0;
  while (calm < 3) { calm = await ready() ? calm + 1 : 0; check(Date.now() - t0 < 20000, `${url} : le premier écran n'arrive pas`); await new Promise((r) => setTimeout(r, 80)); }
  await page.evaluate(() => Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 3000))]));
  const seen = await page.evaluate(() => {
    const first = [...document.querySelector('main').children].find((e) => e.getAttribute('aria-hidden') !== 'true' && !/^(STYLE|LINK|SCRIPT)$/.test(e.tagName)).getBoundingClientRect();
    return { end: Math.floor(first.bottom), sheets: document.styleSheets.length, later: !!document.querySelector('main ~ footer, footer.site-footer') };
  });
  const clip = { x: 0, y: 0, width, height: Math.max(80, Math.min(seen.end, height)) };
  return { png: Buffer.from(await page.screenshot({ clip })), seen, clip, asked };
}

for (const url of PAGES) {
  await s.run(`${url} : le premier écran ne bouge pas quand les feuilles arrivent`, async (t) => {
    for (const view of VIEWS) {
      /* Une vraie différence revient à chaque prise ; un lissage de lettre changé par une machine chargée, non. */
      let early, full, d;
      for (let take = 0; take < 3; take++) {
        early = await shot(t, url, view, true); full = await shot(t, url, view, false);
        check(!early.seen.later, `${url} ${view[0]} px : la suite de la page attend les feuilles`);
        check(early.asked.length >= 3, `${url} : les feuilles sont demandées sans attendre la fin de la page`);
        check(early.seen.end === full.seen.end, `${url} ${view[0]} px : le premier bloc finit à ${early.seen.end} px, puis à ${full.seen.end} px`);
        d = await diffPngs(browser, full.png, early.png, { threshold: 16 });
        if (!d.sizeMismatch && d.changed <= 12) break;
      }
      if (d.changed) { fs.mkdirSync(t.dir, { recursive: true }); fs.writeFileSync(path.join(t.dir, `${view[0]}-diff.png`), Buffer.from(d.diff, 'base64')); fs.writeFileSync(path.join(t.dir, `${view[0]}-seule.png`), early.png); fs.writeFileSync(path.join(t.dir, `${view[0]}-feuilles.png`), full.png); }
      check(!d.sizeMismatch && d.changed <= 12, `${url} ${view[0]} px : ${d.changed} points changent quand les feuilles arrivent (${t.dir})`);
    }
  });
}
server.close();
await s.finish();
