#!/usr/bin/env node
/* Shopify › « Activité récente », la carte dans un vrai Chromium
 * (assets/channel-activity.js › paintActivity). Note Fable du 30 nov. 2026 :
 * « voir plus » avec un filtre (les erreurs seulement), les commandes vers
 * l'admin Shopify, une action sur la ligne qui en demande une, les articles
 * nommés. Tenu ici :
 *   - huit lignes d'abord (la synchro et la connexion toujours dedans), « Voir
 *     tout » ouvre le reste et le referme ;
 *   - « À traiter » ne garde que ce qui attend ou a échoué, et le dit quand il
 *     n'y a rien ;
 *   - le numéro de commande ouvre la commande dans l'admin Shopify, dans un
 *     nouvel onglet ;
 *   - un envoi échoué porte « Réessayer », qui appelle l'action une fois ;
 *   - un envoi qui a plus de cinq articles nommés : cinq d'abord, « et N
 *     autres » ouvre les autres dans la ligne (et se referme), le reste non
 *     listé est dit en texte ;
 *   - en arabe sur téléphone, rien ne déborde. */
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

const NOW = Date.UTC(2026, 10, 30, 21, 0), H = 3600e3;
const ITEMS = [
  { kind: 'sync', ts: NOW - 5 * 60e3 },
  { kind: 'push', state: 'failed', n: 3, ts: NOW - 20 * 60e3, names: ['Chemise lin · Blanc M', 'Jean droit · 32'] },
  { kind: 'order', state: 'done', ref: '5688123456789', name: '#1047', ts: NOW - 40 * 60e3 },
  { kind: 'push', state: 'pushed', n: 6, ts: NOW - H, names: ['Chemise lin · Noir L'] },
  { kind: 'order', state: 'dead', ref: '5688123456700', name: '#1046', ts: NOW - 2 * H },
  { kind: 'hook', topic: 'refunds/create', n: 1, ts: NOW - 3 * H },
  { kind: 'push', state: 'drift', n: 2, ts: NOW - 4 * H },
  { kind: 'order', state: 'done', ref: '5688123456600', name: '#1045', ts: NOW - 5 * H },
  { kind: 'order', state: 'done', ref: '5688123456500', name: '#1044', ts: NOW - 6 * H },
  { kind: 'hook', topic: 'inventory_levels/update', n: 4, ts: NOW - 7 * H },
  { kind: 'order', state: 'cancelled', ref: '5688123456400', name: '#1043', ts: NOW - 8 * H },
  { kind: 'push', state: 'pushed', n: 2, ts: NOW - 9 * H },
  { kind: 'order', state: 'done', ref: '5688123456300', name: '#1042', ts: NOW - 10 * H },
  { kind: 'connected', shop: 'atlas-test.myshopify.com', ts: NOW - 48 * H },
];
/* Un envoi échoué de quarante articles dont douze sont nommés (le serveur en
 * garde cent par ligne ; ici, douze, pour que le bouton ait de la place). */
const WIDE_NAMES = ['Chemise lin · Blanc M', 'Jean droit · 32', 'Caftan brodé · Bleu nuit S', 'Veste lin · Sable L', 'Chemise lin · Noir M', 'Jean droit · 34', 'Robe longue · Vert sauge M', 'Caftan brodé · Bordeaux M', 'Veste lin · Blanc XL', 'Pantalon chino · Kaki 36', 'Robe longue · Rose poudré S', 'Pantalon chino · Marine 38'];
const WIDE = [
  { kind: 'sync', ts: NOW - 5 * 60e3 },
  { kind: 'push', state: 'failed', n: 40, ts: NOW - 20 * 60e3, names: WIDE_NAMES },
  { kind: 'push', state: 'pushed', n: 6, ts: NOW - H, names: ['Chemise lin · Noir L'] },
];
/* Une ligne d'envoi échoué dit pourquoi, en une phrase (causes du serveur). */
const CAUSE = [
  { kind: 'sync', ts: NOW - 5 * 60e3 },
  { kind: 'push', state: 'failed', n: 40, ts: NOW - 20 * 60e3, causes: ['quota'], names: WIDE_NAMES },
  { kind: 'push', state: 'failed', n: 3, ts: NOW - 2 * H, causes: ['auth', 'missing'], causeCounts: { auth: 2, missing: 1 }, names: ['Chemise lin · Blanc M'] },
];
const page = (lang, items) => `<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/assets/tokens.css"><style>body{margin:0;padding:16px;background:var(--paper,#F7F5F0)}</style></head>
<body><div id="slot"></div><script>window.KiwiI18n = { getLang: () => '${lang}' }; window.ran = [];</script>
<script type="module">
  import { paintActivity } from '/assets/channel-activity.js';
  const act = (k) => ({ label: ${JSON.stringify({ fr: 'Réessayer', ar: 'إعادة المحاولة' })}['${lang}'], run: () => new Promise((r) => { window.ran.push(k); setTimeout(r, 150); }) });
  /* Comme channel-link.js : le bouton d'un envoi échoué suit sa première cause. */
  const reauth = { label: 'Réautoriser Shopify', run: () => { window.ran.push('reauth'); return Promise.resolve(); } };
  const pushAct = act('push');
  paintActivity(document.getElementById('slot'), ${JSON.stringify(items)}, ${NOW}, { shop: 'atlas-test.myshopify.com', actions: { 'push:failed': (x) => ((x.causes || []).includes('auth') ? ((x.causes || []).length > 1 ? [reauth, pushAct] : reauth) : pushAct), 'order:dead': act('order') } });
  window.painted = true;
</script></body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/fr-wide' || url.pathname === '/ar-wide') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(page(url.pathname.slice(1, 3), WIDE)); return;
  }
  if (url.pathname === '/fr-cause' || url.pathname === '/ar-cause') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(page(url.pathname.slice(1, 3), CAUSE)); return;
  }
  if (url.pathname === '/fr' || url.pathname === '/ar' || url.pathname === '/fr-ok') {
    const items = url.pathname === '/fr-ok' ? ITEMS.filter((x) => x.kind !== 'push' || x.state === 'pushed').filter((x) => !(x.kind === 'order' && x.state === 'dead')) : ITEMS;
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(page(url.pathname.slice(1, 3), items)); return;
  }
  const rel = url.pathname.slice(1);
  if (rel.startsWith('assets/') && !rel.includes('..') && fs.existsSync(path.join(ROOT, rel))) { res.writeHead(200, { 'content-type': rel.endsWith('.css') ? 'text/css' : 'text/javascript' }); res.end(fs.readFileSync(path.join(ROOT, rel))); return; }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const S = suite('shopify-activity-card', { browser });
async function open(t, route, viewport = { width: 760, height: 900 }) {
  const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage()); const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.setViewport(viewport);
  await p.goto(base + route, { waitUntil: 'load' });
  await p.waitForFunction(() => window.painted);
  return { p, errors };
}
const rows = (p) => p.$$eval('.shp-activity li', (els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));

await S.run('huit lignes, puis « Voir tout » ouvre et referme le reste', async (t) => {
  const { p, errors } = await open(t, '/fr');
  let r = await rows(p);
  assert.equal(r.length, 8, 'eight lines first');
  assert.match(r[0], /synchronisé/); assert.match(r.at(-1), /Boutique connectée/, 'the connection keeps its line');
  assert.equal(await p.$eval('.shp-activity-more', (b) => b.textContent), 'Voir tout (14)');
  await p.click('.shp-activity-more');
  assert.equal((await rows(p)).length, 14, 'everything');
  assert.equal(await p.$eval('.shp-activity-more', (b) => [b.textContent, b.getAttribute('aria-expanded')].join('|')), 'Réduire|true');
  await p.click('.shp-activity-more');
  assert.equal((await rows(p)).length, 8, 'and back');
  assert.deepEqual(errors, []);
});

await S.run('« À traiter » ne garde que ce qui attend ou a échoué', async (t) => {
  const { p, errors } = await open(t, '/fr');
  await p.click('[data-shp-filter="issues"]');
  const r = await rows(p);
  assert.equal(r.length, 3, 'the failed push, the dead order, the drift: ' + r.join(' / '));
  assert.ok(r.every((x) => /échoué|à traiter à la main|Écart/.test(x)));
  assert.equal(await p.$('.shp-activity-more'), null, 'no « see all » inside the filter');
  assert.equal(await p.$eval('[data-shp-filter="issues"]', (b) => b.getAttribute('aria-pressed') + '|' + b.className), 'true|on');
  await p.click('[data-shp-filter="all"]');
  assert.equal((await rows(p)).length, 8);
  const quiet = await open(t, '/fr-ok');
  assert.equal(await quiet.p.$('[data-shp-filter]'), null, 'nothing to handle: no filter offered');
  assert.deepEqual(errors, []);
});

await S.run('la commande ouvre l’admin Shopify ; l’envoi échoué nomme ses articles et porte « Réessayer »', async (t) => {
  const { p, errors } = await open(t, '/fr');
  const link = await p.$eval('.shp-activity li a', (a) => ({ href: a.href, text: a.textContent, target: a.target, rel: a.rel }));
  assert.deepEqual(link, { href: 'https://atlas-test.myshopify.com/admin/orders/5688123456789', text: '#1047', target: '_blank', rel: 'noopener noreferrer' });
  const failed = await p.$eval('[data-shp-act="push:failed"]', (b) => b.closest('li').innerText.replace(/\s+/g, ' '));
  assert.match(failed, /Chemise lin · Blanc M, Jean droit · 32 et 1 autre/);
  await p.click('[data-shp-act="push:failed"]');
  assert.equal(await p.$eval('[data-shp-act="push:failed"]', (b) => b.disabled), true, 'busy while it runs');
  await p.waitForFunction(() => !document.querySelector('[data-shp-act="push:failed"]').disabled);
  assert.deepEqual(await p.evaluate(() => window.ran), ['push'], 'the action ran once');
  assert.ok(await p.$('[data-shp-act="order:dead"]'), 'a dead order has its action too');
  assert.equal(await p.$('[data-shp-act="push:pushed"]'), null, 'a line that went through has none');
  assert.deepEqual(errors, []);
});

await S.run('en arabe sur téléphone · libellés arabes, rien ne déborde', async (t) => {
  const { p, errors } = await open(t, '/ar', { width: 375, height: 812, isMobile: true, hasTouch: true });
  await p.click('.shp-activity-more');
  const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(over <= 0, 'nothing pushes the page sideways (' + over + ' px)');
  const text = await p.$eval('.shp-activity', (e) => e.innerText);
  assert.match(text, /النشاط الأخير/); assert.match(text, /عرض أقل/); assert.ok(!/[٠-٩]/.test(text), 'Latin digits');
  const pills = await p.$eval('.shp-activity-pills', (e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= 375; });
  assert.ok(pills, 'the filter fits the screen');
  const act = await p.$eval('[data-shp-act="push:failed"]', (b) => b.getBoundingClientRect().height);
  assert.ok(act >= 30, 'the action is big enough to touch (' + act + ' px)');
  assert.deepEqual(errors, []);
});

await S.run('cinq noms, « et 7 autres » ouvre les douze, « Réduire » referme ; le reste non listé reste en texte', async (t) => {
  const { p, errors } = await open(t, '/fr-wide');
  const failed = '.shp-activity li[data-tone="bad"]';
  const state = () => p.$eval(failed, (li) => ({
    names: [...li.querySelectorAll('small.shp-activity-names bdi')].map((b) => b.textContent),
    text: li.querySelector('small.shp-activity-names').textContent,
    btn: li.querySelector('.shp-activity-names-more') && [li.querySelector('.shp-activity-names-more').textContent, li.querySelector('.shp-activity-names-more').getAttribute('aria-expanded')],
  }));
  let s0 = await state();
  assert.equal(s0.names.length, 5, 'five named articles first: ' + s0.names.join(' | '));
  assert.deepEqual(s0.btn, ['et 7 autres', 'false'], 'a real button counts the seven hidden names');
  assert.match(s0.text, /Noir M et 7 autres ·\u00a028 autres non listés$/, 'the unlisted rest is plain text after the button, without a second « et »: ' + s0.text);
  assert.equal(await p.$eval(failed + ' .shp-activity-names-more', (b) => b.tagName + '|' + b.type), 'BUTTON|button');
  await p.click(failed + ' .shp-activity-names-more');
  const s1 = await state();
  assert.equal(s1.names.length, 12, 'opened: all twelve names');
  assert.deepEqual(s1.btn, ['Réduire', 'true']);
  assert.match(s1.text, /Marine 38 et 28 autres, non listés ·\u00a0Réduire$/, 'opened: the twelve names, the unlisted rest, « Réduire » last: ' + s1.text);
  assert.equal(await p.evaluate(() => document.activeElement && document.activeElement.className), 'shp-activity-names-more', 'focus stays on the toggle after the redraw');
  assert.equal(await p.$eval('.shp-activity li[data-tone="ok"]', (li) => li.querySelectorAll('.shp-activity-names-more').length), 0, 'a line without more names has no button');
  await p.click(failed + ' .shp-activity-names-more');
  assert.equal((await state()).names.length, 5, 'folded back to five');
  assert.deepEqual(errors, []);
});

await S.run('en arabe sur téléphone · la ligne aux douze noms tient, sans débordement', async (t) => {
  const { p, errors } = await open(t, '/ar-wide', { width: 390, height: 844, isMobile: true, hasTouch: true });
  const failed = '.shp-activity li[data-tone="bad"]';
  assert.equal(await p.$eval(failed + ' .shp-activity-names-more', (b) => b.textContent), 'و7 أخرى');
  await p.click(failed + ' .shp-activity-names-more');
  assert.equal(await p.$eval(failed + ' .shp-activity-names-more', (b) => [b.textContent, b.getAttribute('aria-expanded')].join('|')), 'عرض أقل|true');
  const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(over <= 0, 'nothing pushes the page sideways once the names are open (' + over + ' px)');
  const box = await p.$eval(failed + ' .shp-activity-names', (e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= 390; });
  assert.ok(box, 'the names block fits the phone width');
  const whole = await p.$$eval(failed + ' .shp-activity-nm', (els) => els.map((e) => [e.getClientRects().length, e.textContent.endsWith('،')]));
  assert.ok(whole.length === 12 && whole.every(([boxes], i) => boxes === 1) && whole.slice(0, -1).every(([, comma]) => comma) && !whole.at(-1)[1], 'each name wraps whole, with its Arabic comma, never split across two lines: ' + JSON.stringify(whole));
  const txt = await p.$eval(failed + ' .shp-activity-names', (e) => e.innerText);
  assert.ok(!/[٠-٩]/.test(txt) && /و28 أخرى غير مُدرجة ·\s?عرض أقل$/.test(txt.trim()), 'Latin digits, the unlisted text in Arabic, « عرض أقل » last: ' + txt);
  assert.deepEqual(errors, []);
});

await S.run('une ligne d’envoi échoué dit pourquoi, en une phrase, avant ses noms', async (t) => {
  const { p, errors } = await open(t, '/fr-cause');
  const cause = await p.$eval('.shp-activity li[data-tone="bad"] .shp-activity-cause', (e) => ({ text: e.textContent, tag: e.tagName, size: getComputedStyle(e).fontSize, style: getComputedStyle(e).fontStyle }));
  assert.equal(cause.tag, 'SMALL');
  assert.equal(cause.text, 'Shopify a freiné les envois : trop de demandes en même temps. Kiwi réessaie tout seul.', 'the quota sentence, in French');
  assert.equal(cause.size, '12px'); assert.equal(cause.style, 'normal', 'roman, 12 px');
  const order = await p.$eval('.shp-activity li[data-tone="bad"] .shp-activity-main', (m) => [...m.children].map((c) => c.className || c.tagName));
  assert.ok(order.indexOf('shp-activity-cause') > -1 && order.indexOf('shp-activity-cause') < order.indexOf('shp-activity-names'), 'the sentence sits before the names: ' + order.join(' > '));
  const two = await p.$$eval('.shp-activity-cause', (els) => els.map((e) => e.textContent));
  assert.equal(two.length, 3, 'one sentence per cause: one for the quota line, two for the line with two causes');
  assert.equal(two[1], '2 articles : Kiwi n’a plus accès à votre boutique Shopify. Touchez « Réautoriser Shopify ».', 'each cause on its own line, with how many articles it covers');
  assert.equal(two[2], '1 article : Article introuvable dans Shopify : supprimé ou déplacé. Touchez « Actualiser les correspondances » pour le relier de nouveau.', '« introuvable » says what to do next');
  const buttons = await p.$$eval('[data-shp-act="push:failed"]', (bs) => bs.map((b) => b.textContent));
  assert.deepEqual(buttons, ['Réessayer', 'Réautoriser Shopify', 'Réessayer'], 'the buttons follow the causes: quota retries; a line with two causes carries both ways out, lost access first');
  await p.click('.shp-activity li:last-child [data-shp-act="push:failed"]');
  await p.waitForFunction(() => window.ran.length === 1);
  assert.deepEqual(await p.evaluate(() => window.ran), ['reauth'], 'the reauthorize action ran, not a retry');
  assert.equal(await p.$eval('.shp-activity li[data-tone="ok"]', (li) => li.querySelectorAll('.shp-activity-cause').length), 0, 'a line that went through has no cause');
  assert.deepEqual(errors, []);
});

await S.run('en arabe sur téléphone · la phrase de cause tient, sans débordement', async (t) => {
  const { p, errors } = await open(t, '/ar-cause', { width: 390, height: 844, isMobile: true, hasTouch: true });
  const text = await p.$eval('.shp-activity-cause', (e) => e.textContent);
  assert.equal(text, 'Shopify خفّف وتيرة الإرسال بسبب كثرة الطلبات في وقت واحد، وKiwi يعيد المحاولة من تلقاء نفسه.');
  const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(over <= 0, 'nothing pushes the page sideways (' + over + ' px)');
  const fits = await p.$$eval('.shp-activity-cause', (els) => els.every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= 390; }));
  assert.ok(fits, 'the sentences fit the phone width');
  assert.deepEqual(errors, []);
});

await browser.close();
server.close();
await S.finish();
