/* Kiwi AI dans le vrai tableau de bord : l'ancien assistant prend le relais quand le nouveau ne peut pas, une mise en ligne ou un
 * réseau lent ne bloquent personne, et dans l'application le glissé du bord et la touche Retour reculent.
 *
 *   node tools/kiwi-ai-host-app-test.mjs [mot…]      KIWI_SHOTS=<dossier> garde les photos */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openHost, nap, ROOT } from './kiwi-ai/host-kit.mjs';

const { test, dash, clean, run } = await openHost();

test('l’ancien assistant prend le relais quand le nouveau ne peut pas, avec la question', async () => {
  const d = await dash('atlas', 'desktop'), p = d.page, open = () => p.evaluate(() => { document.querySelector('.ai-btn').click(); }), shut = () => p.evaluate(() => { document.querySelectorAll('.kiwi-drawer-backdrop, .fa-drawer').forEach((n) => n.remove()); });
  const cases = { classic: [() => localStorage.setItem('kiwiAi', 'classic'), () => localStorage.removeItem('kiwiAi')], équipe: [() => { window.__r = window.__kiwiRole; window.__kiwiRole = 'serveur'; }, () => { window.__kiwiRole = window.__r; }], confidentiel: [() => document.documentElement.classList.add('kiwi-privacy-mode'), () => document.documentElement.classList.remove('kiwi-privacy-mode')], Espagne: [() => document.documentElement.setAttribute('data-kiwi-country', 'ES'), () => document.documentElement.removeAttribute('data-kiwi-country')] };
  for (const [name, [on, off]] of Object.entries(cases)) { await p.evaluate(on); await open(); await nap(900); assert.equal(await d.is(), false, name); assert.equal(await d.old(), true, name + ' : l’ancien'); await shut(); await p.evaluate(off); }
  /* Le fichier ne vient pas : l'ancien répond à la question écrite sur l'accueil. */
  await p.setRequestInterception(true); const cut = (r) => (/kiwi-ai\/kiwi-ai\.js/.test(r.url()) ? r.abort() : r.continue()); p.on('request', cut); await p.evaluate(() => { const i = document.querySelector('[data-hai-input]'); i.value = 'combien hier ?'; i.closest('form').requestSubmit(); }); await nap(1600); assert.equal(await d.is(), false); assert.equal(await d.old(), true); assert.match(await p.evaluate(() => document.querySelector('.fa-thread, [data-fa-thread]').innerText), /combien hier/i); assert.equal(await p.evaluate(() => !!document.querySelector('[data-kiwi-ai-veil]')), false);
  /* Le réseau revient : le suivant s'ouvre. */
  await shut(); p.off('request', cut); await p.setRequestInterception(false); await open(); await d.up(); await d.close();
});
test('juste après une mise en ligne : l’ancien fichier sous la nouvelle adresse ne s’ouvre pas, le bon arrive', async () => {
  const d = await dash('atlas', 'desktop'), p = d.page, asked = []; await p.setRequestInterception(true); const code = fs.readFileSync(path.join(ROOT, 'assets/kiwi-ai/kiwi-ai.js'), 'utf8').replace(/KiwiAI\.PRINT="h[0-9a-f]{10}"/, 'KiwiAI.PRINT="hdisparu000";window.__stale=1');
  p.on('request', (r) => { const u = r.url(); if (!/kiwi-ai\/kiwi-ai\.js/.test(u)) return r.continue(); asked.push(new URL(u).search); return /again=/.test(u) ? r.continue() : r.respond({ status: 200, contentType: 'text/javascript', body: code }); });
  await p.evaluate(async () => { const c = await caches.open('essai'); await c.put(document.querySelector('.ai-btn') && new URL('assets/kiwi-ai/kiwi-ai.js?v=vieux', document.baseURI).href, new Response('')); document.querySelector('.ai-btn').click(); }); await d.up(); await d.settle(700);
  assert.equal(asked.length, 2); assert.match(asked[1], /again=/); assert.equal(await p.evaluate(() => window.KiwiAI.PRINT !== 'hdisparu000' && window.__stale === 1), true); assert.match(await d.text(), /1 188/); clean(d); await d.close();
});
test('un réseau lent : la page répond tout de suite, et un doigt annule', async () => {
  const d = await dash('atlas', 'phone'), p = d.page; await p.setRequestInterception(true); let go = null; p.on('request', (r) => { if (/kiwi-ai\/kiwi-ai\.js/.test(r.url())) { go = () => r.continue(); return; } r.continue(); });
  await p.tap('[data-kw-tab="ai"]'); await p.waitForSelector('[data-kiwi-ai-veil]', { timeout: 1500 }); await d.shot('host-veil'); await nap(200); await p.touchscreen.tap(195, 420); await nap(100); assert.equal(await p.evaluate(() => !!document.querySelector('[data-kiwi-ai-veil]')), false); go(); await nap(900); assert.equal(await d.is(), false, 'annulé pour de bon');
  /* Deux doigts d'affilée : un seul écran. */
  await p.evaluate(() => { const b = document.querySelector('.ai-btn'); b.click(); b.click(); }); await d.up(); await nap(500); assert.equal(await p.evaluate(() => document.querySelectorAll('kiwi-ai').length), 1); clean(d); await d.close();
});
test('l’application : le glissé du bord et la touche Retour d’Android reculent dans Kiwi AI', async () => {
  const d = await dash('atlas', 'phone'), p = d.page, src = fs.readFileSync(path.join(ROOT, 'app/src/native-navigation.js'), 'utf8');
  await p.evaluate((code) => { window.__kiwiNativeRuntime = { cap: { getPlatform: () => 'ios' }, root: document.documentElement, app: {}, call: (...a) => { (window.__calls = window.__calls || []).push(a[1]); }, closeNativeMenus() {}, nativeSheetAvailable: () => false }; new Function(code)(); window.__kiwiNativeRuntime.initNativeSwipeBack(); window.__cut = 0; document.addEventListener('touchcancel', () => { window.__cut++; }, true); }, src);
  await p.tap('[data-kw-tab="ai"]'); await d.up(); await d.settle(600); await d.ask('combien hier ?'); const back = () => p.evaluate(() => window.__kiwiNativeRuntime.handleNativeBack({ canGoBack: true }));
  await back(); await nap(300); assert.equal(await d.in((root) => root.querySelector('.k').dataset.view), 'home');
  /* Le doigt part du bord gauche et tire l'écran : il suit, puis s'en va. */
  const pull = async (to) => { await p.touchscreen.touchStart(6, 400); for (let x = 20; x <= to; x += 30) { await p.touchscreen.touchMove(x, 402); await nap(16); } const at = await p.evaluate(() => document.querySelector('kiwi-ai')?.style.transform || ''); await p.touchscreen.touchEnd(); return at; }, tries = async (to, want) => { for (let k = 0; k < 4; k++) { const at = await pull(to); if (want(at)) return; await nap(700); } assert.fail('le doigt n’a rien tiré'); };
  await tries(60, (at) => /translate3d/.test(at)); await nap(500); assert.equal(await d.is(), true, 'un petit glissé revient'); assert.equal(await p.evaluate(() => document.querySelector('kiwi-ai').style.transform), ''); /* Sur un ordinateur chargé, Chrome coupe parfois le geste en route (touchcancel) : l'écran revient, et on recommence. Sans coupure, un seul geste suffit. */
  for (let k = 0; ; k++) { const cut = await p.evaluate(() => window.__cut); await tries(300, (at) => /translate3d/.test(at)); const gone = await d.down().then(() => true, () => false); if (gone) break; assert.ok(k < 5 && await p.evaluate((n) => window.__cut > n, cut), 'le geste est allé au bout, et l’écran est resté'); await nap(700); }
  await nap(600); assert.equal(await p.evaluate(() => history.state), null); assert.equal(await p.evaluate(() => (window.__calls || []).includes('exitApp')), false);
  /* Une feuille ouverte après lui passe la première. */
  await p.tap('[data-kw-tab="ai"]'); await d.up(); await d.settle(400); await p.evaluate(() => { const v = document.createElement('div'); v.className = 'kiwi-backdrop'; v.id = 'dessus'; v.style.cssText = 'position:fixed;inset:0;z-index:10001'; v.addEventListener('click', () => v.remove()); document.body.append(v); }); await back(); assert.equal(await p.evaluate(() => !!document.querySelector('#dessus')), false); assert.equal(await d.is(), true); await back(); await d.down();
  /* L'écran se refait pendant que le doigt tire : le geste tient bon, et l'écran ne reste pas au milieu. L'accueil, lui, attend que le doigt se lève. */
  await p.tap('[data-kw-tab="ai"]'); await d.up(); await d.settle(500); for (let k = 0; ; k++) {
    const cut = await p.evaluate(() => window.__cut), was = await d.in((root) => { window.__home = root.querySelector('.home'); return !!window.__home; }); assert.ok(was); await p.touchscreen.touchStart(6, 400); await p.touchscreen.touchMove(40, 402); await d.in((root, app) => { app.home(); }); await nap(700); assert.equal(await d.in((root) => root.querySelector('.home') === window.__home), true, 'rien ne bouge sous le doigt');
    await d.in((root) => { const v = root.querySelector('.view'); v.replaceChildren(v.firstElementChild.cloneNode(true)); }); for (let x = 70; x <= 300; x += 30) { await p.touchscreen.touchMove(x, 402); await nap(16); } await p.touchscreen.touchEnd(); if (await d.down().then(() => true, () => false)) break; assert.ok(k < 5 && await p.evaluate((n) => window.__cut > n, cut), 'l’écran est resté au milieu'); await nap(700);
  }
  clean(d); await d.close();
});

await run();
