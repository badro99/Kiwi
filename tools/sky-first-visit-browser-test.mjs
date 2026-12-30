/* A device that has never seen the shop, on a line that answers late: nothing is known yet, and that is not an empty shop.
 * Each page says it is being read, never « vide », « aucune vente » or nought; what was held then takes its place, and the page
 * one had opened stays on screen when the server confirms the shop. What is truly empty is still said to be empty.
 * node tools/sky-first-visit-browser-test.mjs */
import assert from 'node:assert/strict';
import { openShop } from './shop-world.mjs';

const shop = await openShop({ type: 'restaurant', name: 'premiere visite' }), now = Date.now(), sleep = (t) => new Promise((r) => setTimeout(r, t));
const who = shop.db.prepare('INSERT INTO clients (merchant, id, name, phone, visits, spend, first_seen, last_seen, updated_ts, srv_ts) VALUES (?,?,?,?,?,?,?,?,?,?)');
for (let i = 0; i < 12; i++) who.run(shop.merchant, 'fv' + i, 'Cliente ' + i, '06610000' + (10 + i), 2 + i, 200 + i, now - 9e9, now - i * 864e5, now - i, now - i);
const sale = shop.db.prepare('INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ref, ts, channel, received_ts) VALUES (?,?,?,?,?,?,?,?,?,?)');
for (let i = 0; i < 60; i++) { const ts = now - i * 36e5 - 6e4; sale.run('fv' + i, shop.merchant, 60 + i, (60 + i) * 100, 'cash', 'Table ' + (1 + i % 9), 'V' + i, ts, 'surplace', ts); }

const EMPTY = /encore vide|menu est vide|Aucun article|Aucune vente|Rien à cette période|Rien de vendu|Préparez votre agenda|\b0 (?:articles|MAD)|À définir/;
const PAGES = [
  ['accueil', /Lecture de vos ventes/, /MAD/],
  ['clients-directory', /Lecture de votre carnet/, /Cliente 11/],
  ['stock', /Lecture de votre stock/, /articles suivis/],
  ['menu', /Lecture de votre menu/, /Tajine poulet/],
  ['tables', /Lecture de votre plan/, /Salle par salle/],
  ['transactions', /Lecture de vos ventes/, /Table 1/],
  ['reports', /Lecture de vos ventes/, /Net du jour/],
  ['reservations', /Lecture de vos réservations/, /Préparez votre agenda/],
];
const words = (page) => page.evaluate(() => { const H = document.querySelector('.sk-own.is[data-own]') || (document.documentElement.dataset.sky === 'home' && document.querySelector('.dash-standard')); return H && H.checkVisibility({ visibilityProperty: true }) ? (H.innerText || '').replace(/[ \t\u00a0\u202f]+/g, ' ') : ''; }).catch(() => '');
/* « Rapports » opens on its day */ const here = (page) => page.evaluate(() => ({ rapport: 'reports' })[window.KiwiSkyTrip.page] || window.KiwiSkyTrip.page || 'accueil');

await shop.S.run('a first visit on a slow line: each page is being read, not empty, and stays where it is', async (t) => {
  const d = await shop.dashboard(t, 'desktop', { storage: { kiwiSky: '1' } }), { page } = d, held = []; let hold = false, name = true;
  await page.setRequestInterception(true); page.on('request', (q) => { if (q.isInterceptResolutionHandled()) return; if (hold && q.method() === 'GET' && /\/api\//.test(q.url()) && !(name && /\/api\/(?:config|me)\b/.test(q.url()))) held.push(q); /* the code itself is checked by the server: that one is let through */ else q.continue().catch(() => {}); });
  const soon = async (what, f, ms = 15000) => { const t0 = Date.now(); let x; for (;;) { x = await f(); if (x) return x; if (Date.now() - t0 > ms) throw new Error(`${what} (what the page says: ${(await words(page)).split('\n').filter(Boolean).slice(0, 12).join(' | ')})`); await sleep(120); } };
  for (const [nav, way, full] of PAGES) {
    t.step(`${nav}: on its way`); await page.evaluate(async () => { localStorage.clear(); sessionStorage.clear(); for (const x of await indexedDB.databases()) indexedDB.deleteDatabase(x.name); });
    /* the first two before the shop has even said its name; the others exist only once its trade is known */ name = nav !== 'accueil' && nav !== 'clients-directory'; hold = true; await d.open(''); if (nav !== 'accueil') { await page.evaluate((n) => document.querySelector(`.sidebar nav :is([data-nav="${n}"],[data-action="${n}"])`).click(), nav); await soon(`${nav} opens`, async () => (await here(page)) === nav); }
    await soon(`${nav} says it is being read`, async () => way.test(await words(page)));
    for (let i = 0; i < 6; i++) { const s = await words(page), no = EMPTY.exec(s); assert.equal(no && no[0], null, `${nav} says nothing is there while nothing has been read`); await sleep(120); }
    t.step(`${nav}: here`); hold = false; held.splice(0).forEach((q) => q.continue().catch(() => {}));
    await soon(`${nav} shows what the shop has`, async () => { const s = await words(page); return full.test(s) && !way.test(s); });
    /* the server's own word on the shop comes last (its trade, its hours): one stays where one is */
    await soon('the shop is confirmed', () => page.evaluate(() => !!(window.KiwiConfig && window.KiwiConfig.plan))); await sleep(900); assert.equal(await here(page), nav, `${nav} is still the page on screen once the shop is confirmed`);
  }
  assert.deepEqual(d.errors, []);
});

process.exit(await shop.S.finish({ exit: false }));
