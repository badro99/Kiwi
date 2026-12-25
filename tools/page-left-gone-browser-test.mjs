#!/usr/bin/env node
/* Une page quittée ne revient pas à la vente suivante.
 *
 * Mesuré le 24 décembre 2026 sur le vrai tableau de bord : on ouvre le Rapport
 * journalier (ou l'Inventaire d'une boutique), on revient à l'Accueil, une vente
 * arrive, et l'écran saute de l'Accueil au Rapport journalier. La page quittée
 * n'était que cachée ; son module la trouvait dans le document et la repeignait,
 * ce qui la remettait à l'écran. Équipe et Stock de même.
 *
 * Tenu ici, dans le restaurant et la boutique de démonstration, page par page :
 *   1 · quittée par le menu ou par le code, une page n'est plus dans le document ;
 *   2 · une vente, un article modifié et une journée close ne la ramènent pas ;
 *   3 · la page à l'écran, elle, se repeint toujours quand ses données bougent. */
import assert from 'node:assert/strict';
import { harness, dashboardWalker, sleep } from './surface-matrix-lib.mjs';

const h = await harness('page-left-gone');

const where = (page) => page.evaluate(() => ({
  active: window.Kiwi.activePage,
  shell: [...document.body.classList].filter((c) => c.startsWith('page-')).join(' '),
  leftover: document.querySelectorAll('.dash-genpage').length,
}));
const press = (page, nav) => page.evaluate((n) => document.querySelector(`.sidebar nav a[data-nav="${n}"]`).click(), nav);
/* Les trois signaux qui font se repeindre une page : une vente, le catalogue, une journée. */
const news = (page) => page.evaluate(() => {
  const V = window.KiwiVenue, sales = window.KiwiSales, C = window.KiwiBoutiqueCatalog, D = window.KiwiDayReport;
  if (sales && sales.add) sales.add(V.getVenue(), { amount: 12, method: 'cash', ts: Date.now(), label: 'TEST KIWI' });
  const p = C && C.listProducts && C.listProducts()[0];
  if (p) C.updateProduct(p.id, { priceMAD: (Number(p.priceMAD) || 100) + 1 });
  if (D && D.notify) D.notify();
});

async function venue(page, id) {
  await page.evaluate(() => document.querySelector('[data-action="venue-toggle"]').click());
  await page.waitForSelector(`[data-action="venue-pick"][data-venue="${id}"]`, { timeout: 8000 });
  await page.evaluate((v) => document.querySelector(`[data-action="venue-pick"][data-venue="${v}"]`).click(), id);
  await sleep(1200);
}
async function everyPage(t, page, label) {
  const pages = await page.evaluate(() => [...new Set([...document.querySelectorAll('.sidebar nav a[data-nav]')]
    .filter((a) => !a.hidden && getComputedStyle(a).display !== 'none').map((a) => a.dataset.nav))].filter((n) => n !== 'accueil'));
  assert.ok(pages.length > 8, label + ': the menu lists its pages (' + pages.length + ')');
  for (const nav of pages) {
    t.step(label + ' › ' + nav + ', then Home, then a sale');
    await press(page, nav); await sleep(450);
    await press(page, 'accueil'); await sleep(200);
    const left = await where(page);
    assert.equal(left.active, 'accueil', nav + ': Home is on screen');
    assert.equal(left.leftover, 0, nav + ': the page that was left is out of the document');
    await news(page); await sleep(500);
    assert.deepEqual(await where(page), left, nav + ': a sale does not bring it back');
  }
}

try {
  const walk = dashboardWalker(h);
  await h.S.run('every page of the menu, left for Home, stays left when a sale lands', async (t) => {
    const { page } = await walk.open(t, 'dashboard-transactions', 'fr', 'desktop');
    await everyPage(t, page, 'restaurant');
    await venue(page, 'maisonMansour');
    await everyPage(t, page, 'boutique');
  });

  await h.S.run('left for Team by the code, and the page on screen still repaints', async (t) => {
    const { page } = await walk.open(t, 'dashboard-inventory', 'fr', 'desktop');
    await page.waitForSelector('.dash-genpage .bqx-inv', { visible: true, timeout: 20000 });

    t.step('Inventory on screen: a change of the catalogue redraws it, in place');
    await page.evaluate(() => { window.__old = document.querySelector('.dash-genpage'); });
    await news(page); await sleep(500);
    assert.equal(await page.evaluate(() => !window.__old.isConnected && !!document.querySelector('.dash-genpage .bqx-inv')), true, 'redrawn');
    assert.equal((await where(page)).active, 'inventory');

    t.step('left for Team without the menu (search, agent, shortcut)');
    await page.evaluate(() => window.Kiwi.handlers['nav-equipe']());
    await sleep(500);
    const left = await where(page);
    assert.equal(left.leftover, 0, 'out of the document');
    await news(page); await sleep(500);
    assert.deepEqual(await where(page), left, 'Team stays on screen');
  });

  await h.S.run('another shop picked while a page is open: its Home, never a page its menu does not have', async (t) => {
    const { page } = await walk.open(t, 'dashboard-inventory', 'fr', 'desktop');
    await venue(page, 'maisonMansour');
    const pages = await page.evaluate(() => [...new Set([...document.querySelectorAll('.sidebar nav a[data-nav]')]
      .filter((a) => !a.hidden && getComputedStyle(a).display !== 'none').map((a) => a.dataset.nav))].filter((n) => n !== 'accueil'));
    const lost = [];
    for (const nav of pages) {
      t.step('boutique › ' + nav + ', then the café from the switcher');
      await press(page, nav); await sleep(450);
      await venue(page, 'cafeAtlas');
      const now = await where(page);
      if (now.active !== 'accueil' || now.leftover) lost.push(nav + ' → ' + now.active + (now.leftover ? ' (' + now.shell + ')' : ''));
      await venue(page, 'maisonMansour');
    }
    assert.deepEqual(lost, [], 'the café opens on its Home');
  });
} finally { await h.close(); await h.S.finish(); }
