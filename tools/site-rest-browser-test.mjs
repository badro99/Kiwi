#!/usr/bin/env node
/* Kiwi · une page publique qu'on lit ne fait presque rien travailler.
 *
 * Jusqu'au 23 déc. 2026 l'accueil redessinait l'écran 60 fois par seconde sans que personne ne le
 * touche (deux lueurs, un champ de points, le globe, les bandes de lumière), et chaque image d'un
 * défilement refaisait le style de toute la page, parce que --scroll était posée sur <html>. Le
 * nombre d'images demandées et ce qui bat hors de l'écran ne dépendent pas de la machine : c'est
 * ce qu'on compte ici, jamais des millisecondes. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';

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
const s = suite('site-rest', { browser });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(t, url, [width, height], calm = false) {
  const page = t.watch(await browser.newPage()); t.defer(() => page.close());
  if (calm) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.setViewport({ width, height });
  await page.evaluateOnNewDocument(() => { const ask = window.requestAnimationFrame; window.__asked = 0; window.requestAnimationFrame = function (f) { window.__asked++; return ask.call(window, f); }; });
  await page.goto(`${origin}/${url}`, { waitUntil: 'load', timeout: 60000 });
  await sleep(4500); /* l'ouverture du globe (2,6 s) est finie */
  return page;
}
/** Images demandées par seconde, et ce qui bat sans être vu, une fois arrêté à cette hauteur. */
async function rest(page, y) {
  await page.evaluate((top) => window.scrollTo(0, top), y); await sleep(1900); /* apparitions et compteurs finis */
  return page.evaluate(async () => {
    const from = window.__asked, t0 = performance.now(); await new Promise((r) => setTimeout(r, 2000));
    const hidden = document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations === Infinity)
      .map((a) => a.effect.target).filter((e) => { const r = e.getBoundingClientRect(); return r.bottom < -40 || r.top > innerHeight + 40; });
    return { asked: (window.__asked - from) / ((performance.now() - t0) / 1000), hidden: hidden.map((e) => (e.className.baseVal ?? e.className) || e.tagName) };
  });
}
/* Le pied de page : loin du globe et des bandes de lumière, il ne reste que les lueurs et les points. */
const quietY = (page) => page.evaluate(() => Math.round(document.querySelector('.site-footer').getBoundingClientRect().top + scrollY));

for (const [name, view, most] of [['au téléphone', [390, 844], 45], ['sur un ordinateur', [1440, 900], 45]]) {
  await s.run(`${name}, l'accueil au repos demande au plus une image sur deux`, async (t) => {
    const page = await open(t, 'fr/', view), top = await rest(page, 0), low = await rest(page, await quietY(page));
    assert.ok(top.asked <= most, `en haut : ${top.asked.toFixed(0)} images par seconde, au plus ${most}`);
    assert.ok(low.asked <= 3, `au pied de la page : ${low.asked.toFixed(0)} images par seconde, au plus 3`);
    for (const [where, r] of [['en haut', top], ['plus bas', low]]) assert.deepEqual(r.hidden, [], `${where}, rien ne bat hors de l'écran`);
  });
}
await s.run('le globe et les points bougent toujours', async (t) => {
  const page = await open(t, 'fr/', [390, 844]);
  const dots = () => page.evaluate(() => document.querySelector('.aura-dots').toDataURL());
  const a = await dots(); await sleep(700); assert.notEqual(await dots(), a, 'le champ de points dérive');
  const glow = () => page.evaluate(() => [...document.querySelectorAll('.aura-glow')].map((e) => +getComputedStyle(e).opacity));
  const g = await glow(); await sleep(2200); const h = await glow();
  assert.ok(g.every((v, i) => v >= 0.6 && v <= 1 && v !== h[i]), `les deux lueurs respirent (${g} puis ${h})`);
  if (await page.evaluate(() => !!document.createElement('canvas').getContext('webgl'))) assert.ok((await rest(page, 0)).asked >= 5, 'le globe tourne');
  else t.notice('pas de WebGL ici : le globe reste éteint');
});
await s.run("défiler ne refait que l'aura, jamais toute la page", async (t) => {
  const page = await open(t, 'fr/', [390, 844]); await rest(page, 5000);
  const [html, aura] = await page.evaluate(() => [document.documentElement.style.getPropertyValue('--scroll'), document.querySelector('.aura').style.getPropertyValue('--scroll')]);
  assert.equal(html, '', '--scroll ne touche plus <html>'); assert.ok(+aura > 0.05, `--scroll suit la lecture sur l'aura (${aura})`);
});
await s.run('« réduire les animations » ne laisse rien battre', async (t) => {
  const page = await open(t, 'fr/', [390, 844], true), r = await rest(page, 0);
  assert.ok(r.asked < 2, `${r.asked.toFixed(1)} images par seconde`);
  assert.equal(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length), 0, 'aucune animation');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.aura-glow')].map((e) => getComputedStyle(e).opacity)), ['1', '1'], 'les lueurs restent pleines');
});
/* Les accueils de, es, it et nl viennent encore de l'ancien export : 165 dessins y jouaient sous l'écran. */
await s.run("accueil allemand : ce qu'on ne voit pas dort, ce qu'on regarde joue", async (t) => {
  const page = await open(t, 'de/', [390, 844]);
  const moving = (id) => page.evaluate(async (at) => {
    document.getElementById(at).scrollIntoView({ behavior: 'instant' }); await new Promise((r) => setTimeout(r, 900));
    const near = (a) => { const r = a.effect.target.closest('main > section, body footer')?.getBoundingClientRect(); return !r || (r.bottom > -161 && r.top < innerHeight + 161); };
    const all = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.target);
    return { seen: all.filter(near).length, unseen: all.filter((a) => !near(a)).length };
  }, id);
  assert.equal((await moving('top')).unseen, 0, 'en haut, rien ne joue plus bas');
  const mid = await moving('fresh'); assert.ok(mid.seen > 50, `les dessins de la partie regardée jouent (${mid.seen})`); assert.equal(mid.unseen, 0, 'et eux seuls');
  assert.ok((await moving('security')).seen > 20, 'la partie suivante aussi'); assert.ok((await moving('fresh')).seen > 50, 'et ils reprennent quand on revient');
});
server.close();
await s.finish();
