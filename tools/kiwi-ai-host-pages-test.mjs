/* Kiwi AI dans le vrai tableau de bord : un prix s'écrit par la carte et par le catalogue, et chaque page promise s'ouvre.
 *
 *   node tools/kiwi-ai-host-pages-test.mjs [mot…]      KIWI_SHOTS=<dossier> garde les photos */
import assert from 'node:assert/strict';
import { openHost, nap } from './kiwi-ai/host-kit.mjs';

const { stage, test, dash, clean, run } = await openHost();

test('un prix se change par la carte du café, et par le catalogue de la boutique ; annuler le remet', async () => {
  for (const [shop, q, table] of [['atlas', 'mets le tajine poulet citron à 78', 'menus'], ['nour', 'mets le foulard en soie à 260', 'catalogs']]) {
    const d = await dash(shop, 'desktop'), p = d.page, read = () => { const r = stage.db.prepare(`SELECT data FROM ${table} WHERE merchant = ?`).get(stage.shops[shop].shop.merchant), j = JSON.parse(r.data); return JSON.stringify((j.items || j.products).map((x) => [x.id, x.price ?? x.priceMAD])); }, before = read();
    await p.evaluate(() => { document.querySelector('.ai-btn').click(); }); await d.up(); await d.settle(700); await d.ask(q); const said = await d.text(); await d.press('.card button', 'Mettre ce prix'); await p.waitForFunction(() => /C’est fait/.test(document.querySelector('kiwi-ai').shadowRoot.querySelector('.view').innerText), { timeout: 20000 }); await d.shot('host-price-' + shop);
    const after = read(); assert.notEqual(after, before, shop + ' : ' + said.slice(-200)); assert.match(after, shop === 'atlas' ? /,78\]/ : /,260\]/); await d.press('button', 'Annuler'); const t0 = Date.now(); while (read() !== before && Date.now() - t0 < 15000) await nap(200); assert.equal(read(), before, 'annulé'); clean(d); await d.close();
  }
});
test('chaque page promise s’ouvre, et l’adresse suit', async () => {
  const d = await dash('atlas', 'desktop'), p = d.page;
  for (const [name, key] of [['team', 'equipe'], ['menu', 'menu'], ['charges', 'expenses']]) { await p.evaluate(() => { document.querySelector('.ai-btn').click(); }); await d.up(); await d.settle(500); await d.in((root, app, x) => app.x.openPage(x), name); await d.down(); await p.waitForFunction((k) => window.Kiwi.activePage === k, { timeout: 15000 }, key).catch(async () => assert.fail(name + ' → ' + await p.evaluate(() => window.Kiwi.activePage))); await nap(700); assert.match(await p.evaluate(() => location.hash), new RegExp('^#/' + key + '(\\?|$)')); assert.equal(await p.evaluate(() => window.Kiwi.activePage), key, 'elle y reste'); }
  await p.evaluate(() => { document.querySelector('.ai-btn').click(); }); await d.up(); await d.settle(500); await d.in((root, app) => app.x.openPage('identity')); await d.down(); await p.waitForFunction(() => [...document.querySelectorAll('.kiwi-modal, .kiwi-drawer')].some((m) => /ICE/.test(m.innerText)), { timeout: 15000 }); await d.shot('host-identity'); clean(d); await d.close();
});
test('« comment faire » : le bouton de chaque réponse mène à une vraie page, au café, à la boutique et au téléphone', async () => {
  const { HOW } = await import('../assets/kiwi-ai/core/how.mjs'), pages = [...new Set(Object.values(HOW).flatMap((h) => h[0].replace(/[{}]/g, '').split('|')).filter(Boolean))], want = { 'nav-equipe': ['equipe'], 'nav-expenses': ['expenses', 'depenses'], 'nav-menu': ['menu', 'inventory'], 'nav-reports': ['reports'], 'nav-stock': ['stock'], 'nav-tables': ['tables'], 'nav-reservations': ['reservations'] /* éteinte à la création d'une boutique : la réponse n'a alors pas de bouton (kiwi-ai-bookings-test) */, 'nav-promos': ['promos'], 'nav-transactions': ['transactions'], 'clients-directory': ['crm'], settings: ['settings'],
    /* Celles-là s'ouvrent par-dessus la page : une fenêtre ou un tiroir, avec ce que la réponse a promis. */
    'charges-open': 'Charges et commissions', loyalty: 'Votre carte de fidélité', 'settings-hours': 'Horaires d’ouverture', 'settings-receipt': 'Reçu de caisse', 'settings-accountant': 'Espace comptable' };
  assert.deepEqual(pages.filter((x) => !want[x]), [], 'une page que ce test ne connaît pas');
  for (const [shop, view] of [['atlas', 'phone'], ['nour', 'desktop']]) { const d = await dash(shop, view), p = d.page; for (const name of pages.filter((x) => !(shop === 'atlas' ? ['nav-promos'] : ['nav-tables']).concat('nav-reservations').includes(x))) { await p.evaluate(() => { document.querySelector('.ai-btn').click(); }); await d.up(); await d.settle(300); await d.in((root, app, x) => app.x.openPage(x), name); await d.down(); await p.waitForFunction((x) => (Array.isArray(x) ? x.includes(window.Kiwi.activePage) : [...document.querySelectorAll('.kiwi-modal, .kiwi-drawer')].some((m) => m.getClientRects().length && m.innerText.replace(/\s+/g, ' ').includes(x))), { timeout: 8000 }, want[name]).catch(async () => assert.fail(`${shop} ${name} → ` + await p.evaluate(() => window.Kiwi.activePage))); await nap(500); await p.evaluate(() => { document.querySelectorAll('.kiwi-modal, .kiwi-drawer').forEach((m) => (m.closest('.kiwi-backdrop, .kiwi-modal-backdrop, .kiwi-drawer-backdrop') || m).remove()); }); } clean(d); await d.close(); }
});

await run();
