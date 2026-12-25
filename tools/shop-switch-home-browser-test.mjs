#!/usr/bin/env node
/* Un patron de deux commerces change d'établissement : il arrive sur l'Accueil du nouveau.
 *
 * Vu le 24 décembre 2026 sur la version publiée : la page « Inventaire produits » de la
 * boutique ouverte, on choisit le café, et l'écran reste sur un inventaire vide que le
 * menu du café n'a même pas. Le Planning et le Rapport journalier revenaient de même.
 * Le changement ferme bien la page, mais son module la trouvait encore dans le document
 * (l'inventaire) ou se repeignait à la prochaine nouvelle de l'équipe (le planning).
 *
 * tools/page-left-gone-browser-test.mjs tient le cas de la démonstration ; ici, un vrai
 * compte avec deux commerces, l'équipe et le catalogue lus au serveur. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const w = await openShop({ type: 'boutique', name: 'shop-switch-home' });
const row = { ...w.db.prepare('SELECT * FROM merchant_config WHERE merchant = ?').get(w.merchant), merchant: w.merchant + '-cafe', name: 'TEST KIWI CAFE', type: 'cafe' };
const cols = Object.keys(row);
w.db.prepare(`INSERT INTO merchant_config (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map((c) => row[c]));

try {
  await w.S.run('an owner of two shops picks the other one with a page open: its Home, and it stays', async (t) => {
    const d = await w.dashboard(t, 'desktop');
    const toggle = () => d.page.evaluate(() => document.querySelector('[data-action="venue-toggle"]').click());
    await toggle();
    await d.page.waitForFunction(() => document.querySelectorAll('[data-action="venue-pick"][data-venue]').length === 2, { timeout: 15000 });
    const [shop, cafe] = await d.page.evaluate(() => [...document.querySelectorAll('[data-action="venue-pick"][data-venue]')]
      .sort((a, b) => /CAFE/.test(a.innerText) - /CAFE/.test(b.innerText)).map((e) => e.dataset.venue));
    await toggle();
    const pick = async (id) => {
      await toggle(); await sleep(300);
      await d.page.evaluate((v) => document.querySelector(`[data-action="venue-pick"][data-venue="${v}"]`).click(), id);
      await sleep(3500);   // la relève de l'équipe et du catalogue du nouveau commerce
    };
    for (const nav of ['inventory', 'payroll', 'rapport']) {
      t.step('boutique › ' + nav + ', then the café');
      await d.nav(nav); await pick(cafe);
      assert.deepEqual(await d.page.evaluate(() => ({ active: window.Kiwi.activePage, title: document.querySelector('.dash-genpage h1')?.textContent || '' })),
        { active: 'accueil', title: '' }, nav);
      await pick(shop);
    }
  });
} finally { await w.stop(); await w.S.finish(); }
