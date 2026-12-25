/* Kiwi AI dans le vrai tableau de bord : on l'ouvre de partout où l'ancien s'ouvrait, il couvre ce qui flotte, la touche Retour
 * recule au lieu de quitter, la réception ne l'a pas, et changer de boutique le ferme.
 *
 *   node tools/kiwi-ai-host-test.mjs [mot…]      KIWI_SHOTS=<dossier> garde les photos */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openHost, nap } from './kiwi-ai/host-kit.mjs';

const { stage, test, dash, clean, run } = await openHost();

test('l’onglet du téléphone l’ouvre, il couvre ce qui flotte, la touche Retour recule d’un étage puis le ferme', async () => {
  const d = await dash('atlas', 'phone', 'fr', { storage: { kiwiOwnerName: 'Youssef Alami' } }), p = d.page, was = await p.evaluate(() => ({ url: location.href, tint: document.querySelector('meta[name="theme-color"]').content, sales: document.querySelector('[data-kpi-band]').innerText }));
  assert.equal(await p.evaluate(() => !!window.KiwiAI), false, 'rien ne se charge avant qu’on le demande');
  await p.tap('[data-kw-tab="ai"]'); await d.up(); await d.settle(1200); await d.shot('host-phone'); const t = await d.text(); assert.match(t, /Bonjour Youssef/, 'le code s’appelle « Patron » : le prénom vient du compte'); assert.match(t, /1 188/); assert.equal(await d.old(), false);
  for (const s of ['.kw-tabbar', '#kcl-chip', '.topbar']) assert.equal(await d.under(s), 'kiwi-ai', s + ' ne passe pas devant'); assert.equal(await p.evaluate(() => document.querySelector('meta[name="theme-color"]').content), '#F7F5F0');
  /* Une question, puis le volet des conversations : deux étages. */
  await d.ask('combien hier ?'); await d.press('.hist'); assert.equal(await d.in((root, app) => app.layers()), 2); await d.back(); assert.equal(await d.in((root, app) => app.layers()), 1, 'le volet se referme'); await d.back(); assert.equal(await d.in((root) => root.querySelector('.k').dataset.view), 'home'); await d.back(); await d.down();
  const now = await p.evaluate(() => ({ url: location.href, tint: document.querySelector('meta[name="theme-color"]').content, sales: document.querySelector('[data-kpi-band]').innerText, state: history.state, of: document.documentElement.style.overflow })); assert.equal(now.url, was.url); assert.equal(now.tint, was.tint); assert.equal(now.state, null, 'l’historique est revenu où il était'); assert.equal(now.of, '');
  /* L'entretien des impôts recule d'une question à la fois. */
  await p.tap('[data-kw-tab="ai"]'); await d.up(); await d.settle(700); await d.press('.seg button:nth-child(2), .tabs button:nth-child(2)', 'Impôts').catch(async () => { await d.in((root, app) => app.go('tax')); }); await d.settle(700); assert.equal(await d.in((root) => root.querySelector('.k').dataset.view), 'tax');
  await d.back(); assert.equal(await d.in((root) => root.querySelector('.k').dataset.view), 'home'); await d.back(); await d.down(); assert.equal(await p.evaluate(() => location.pathname), '/dashboard.html'); clean(d); await d.close();
});
test('l’entretien : chaque Retour reprend la question d’avant, et on ne sort jamais du tableau de bord', async () => {
  const d = await dash('nour', 'phone'), p = d.page, step = () => d.in((root) => { const iv = root.querySelector('.iv'); return iv ? iv.dataset.step : ''; }), layers = () => d.in((root, app) => app.layers());
  await p.tap('[data-kw-tab="ai"]'); await d.up(); await d.settle(700); await d.in((root, app) => app.go('tax')); await d.settle(800); await d.press('.wide', 'réponses'); await d.settle(700); const at = await step(), deep = await layers(); assert.ok(at && deep > 1, `${at} ${deep}`);
  /* Chaque question d'avant, une seule fois, puis la page des impôts d'où l'on vient. */
  const seen = [at], tax = async () => { assert.equal(await step(), ''); assert.equal(await d.in((root) => root.querySelector('.k').dataset.view), 'tax'); assert.match(await d.text(), /1 071/); }; for (let k = 0; k < deep - 2; k++) { await d.back(); await d.settle(300); seen.push(await step()); } assert.equal(new Set(seen).size, deep - 1, seen.join(' ')); assert.ok(!seen.includes('')); await d.back(); await d.settle(900); await tax();
  /* La dernière réponse mène au récapitulatif ; une ligne touchée s'ouvre, Retour la referme, puis le récapitulatif. */
  await d.press('.wide', 'réponses'); await d.settle(700); assert.equal(await step(), at); await d.press('.iv .ivb .opt', 'pas d’employés'); await d.settle(900); assert.equal(await step(), 'recap'); await d.press('.iv .ivb button', 'Statut'); await d.settle(600); assert.equal(await step(), 'regime'); assert.equal(await layers(), 3); await d.back(); await d.settle(400); assert.equal(await step(), 'recap'); await d.back(); await d.settle(900); await tax();
  await d.back(); assert.equal(await d.in((root) => root.querySelector('.k').dataset.view), 'home'); await d.back(); await d.down(); assert.equal(await p.evaluate(() => location.pathname), '/dashboard.html'); clean(d); await d.close();
});
test('la question de l’accueil part toute seule, et la photo aussi', async () => {
  const d = await dash('atlas', 'desktop'), p = d.page; await p.waitForSelector('[data-hai-input]', { visible: true }); await p.type('[data-hai-input]', 'mes meilleures ventes ce mois ?'); await p.keyboard.press('Enter'); await d.up(); await d.settle(700);
  const said = await d.text(); assert.match(said, /mes meilleures ventes ce mois \?/); assert.match(said, /Tajine poulet citron/); assert.equal(await p.evaluate(() => document.querySelector('[data-hai-input]').value), ''); await d.shot('host-desktop-question');
  /* Échap ferme, et le curseur revient d'où il venait. */
  await p.keyboard.press('Escape'); await d.down(); await nap(450); assert.equal(await p.evaluate(() => history.state), null); assert.equal(await p.evaluate(() => document.activeElement.hasAttribute('data-hai-input')), true);
  const png = path.join(os.tmpdir(), `kiwi-host-${process.pid}.png`); fs.writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
  const [pick] = await Promise.all([p.waitForFileChooser({ timeout: 8000 }), p.click('.hai-input .kv-attach')]); await pick.accept([png]); await d.up(); await nap(900); assert.ok(await d.in((root) => !!root.querySelector('.agree')), 'la permission des photos d’abord'); assert.equal(await p.evaluate(() => !!document.querySelector('.kv-attach-preview')), false, 'pas deux fois'); fs.unlinkSync(png); clean(d); await d.close();
});
test('le bouton du haut, en sombre et en arabe, par-dessus un tiroir déjà ouvert', async () => {
  const d = await dash('atlas', 'desktop', 'ar', { storage: { kiwiDashTheme: 'dark' } }), p = d.page; await p.evaluate(() => { window.Kiwi.drawer({ title: 'essai', body: '<p>dessous</p>' }); }); await nap(500); await p.evaluate(() => { document.querySelector('.ai-btn').click(); }); await d.up(); await d.settle(1000); await d.shot('host-desktop-ar-dark');
  assert.deepEqual(await d.in((root) => { const k = root.querySelector('.k'); return [k.lang, k.dir, k.dataset.mode]; }), ['ar', 'rtl', 'dark']); assert.equal(await d.under('.kiwi-drawer'), 'kiwi-ai'); clean(d); await d.close();
});
test('la réception n’a pas Kiwi AI', async () => {
  const d = await dash('atlas', 'desktop'), p = d.page; assert.equal(await p.evaluate(() => window.KiwiAIHost.can()), true); await p.evaluate(() => { window.__kiwiRole = 'reception'; }); assert.equal(await p.evaluate(() => window.KiwiAIHost.can()), false); await d.close();
});
/* En dernier : ce commerce d'essai a deux boutiques ensuite. */
test('changer de boutique ferme Kiwi AI : les chiffres de la première ne restent pas', async () => {
  stage.db.prepare("UPDATE merchant_config SET plan = 'ultra' WHERE merchant = ?").run(stage.shops.atlas.shop.merchant); const d = await dash('atlas', 'desktop'), p = d.page, id = await p.evaluate(() => window.KiwiVenue.createVenue({ name: 'Essai Deux', type: 'restaurant', subtype: 'cafe', location: 'Fès', throwOnError: true })); assert.ok(id, 'une deuxième boutique'); assert.equal(await p.evaluate(() => window.KiwiCloudDoc.currentSlug()), stage.shops.atlas.shop.merchant);
  await p.evaluate(() => { document.querySelector('.ai-btn').click(); }); await d.up(); await d.settle(400); assert.match(await d.text(), /1 188/); await p.evaluate((x) => { window.KiwiVenue.setVenue(x); }, id); await d.down(); const slug = await p.evaluate(() => window.KiwiCloudDoc.currentSlug()); assert.notEqual(slug, stage.shops.atlas.shop.merchant);
  /* Rouvert dans l'autre : ses chiffres à elle, c'est-à-dire aucun. */
  await nap(900); await p.evaluate(() => { document.querySelector('.ai-btn').click(); }); await d.up(); await d.settle(700); assert.equal(await p.evaluate(() => document.querySelector('kiwi-ai').o.merchant), slug); const t = await d.text(); assert.ok(!/1 188|Tajine/.test(t), t.slice(0, 300)); await d.shot('host-new-shop'); clean(d); await d.close();
});

await run();
