/* Kiwi AI dans le vrai tableau de bord : l'ancien assistant prend le relais quand le nouveau ne peut pas, une mise en ligne ou un
 * réseau lent ne bloquent personne, et dans l'application le glissé du bord et la touche Retour reculent.
 *
 *   node tools/kiwi-ai-host-app-test.mjs [mot…]      KIWI_SHOTS=<dossier> garde les photos */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { nativeRuntimeFiles } from './native-runtime-source.mjs';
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

/* Tout le runtime de l'application, comme dans l'app : ce qu'il dit à la barre d'onglets (dessinée par iOS, au-dessus de la page) et à l'heure. */
async function phoneApp(o) {
  const d = await dash('atlas', 'phone', 'fr', o), p = d.page;
  await p.addStyleTag({ content: fs.readFileSync(path.join(ROOT, 'app/src/native-runtime.css'), 'utf8') });
  await p.evaluate((files) => {
    const told = window.__told = { tabs: [], clock: '', posts: 0 }, plug = (over) => new Proxy({}, { get: (t, k) => (k === 'then' ? undefined : over[k] || (k === 'addListener' ? () => ({ remove() {} }) : () => Promise.resolve({}))) });
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { StatusBar: plug({ setStyle: (x) => { told.clock = x.style === 'DARK' ? 'claire' : 'foncée'; return Promise.resolve(); } }), App: plug({}), Network: plug({}), KeepAwake: plug({}), SplashScreen: plug({}), Keyboard: plug({}), KiwiPrinterSocket: plug({}), KiwiHaptics: plug({}) } };
    window.webkit = { messageHandlers: { kiwiShell: { postMessage: (v) => { if (v && v.screen === 'workspace') { told.tabs = v.tabs.map((t) => t.id); told.posts++; } } } } };
    for (const [name, code] of files) new Function(code + '\n//# sourceURL=' + name)();
  }, nativeRuntimeFiles().map((f) => [f.name, f.source]));
  const told = () => p.evaluate(() => ({ ...window.__told })), sees = async (key, want, why) => { for (let k = 0; ; k++) { const v = (await told())[key], same = JSON.stringify(v) === JSON.stringify(want); if (same) return; if (k > 30) assert.deepEqual(v, want, why); await nap(100); } };
  return Object.assign(d, { told, sees });
}
const ALL = ['accueil', 'transactions', 'rapport', 'clients'];
test('l’application : la barre d’onglets s’efface sous Kiwi AI et revient après lui', async () => {
  const d = await phoneApp({}), p = d.page; await d.sees('tabs', ALL, 'sur l’accueil du tableau de bord');
  await p.evaluate(() => { document.querySelector('.ai-btn').click(); }); await d.up(); await d.settle(700); await d.sees('tabs', [], 'la barre couvrirait la question'); await d.shot('app-home-light');
  assert.deepEqual(await d.in((root) => [...root.querySelectorAll('.sig')].filter((e) => e.querySelector('.st').getBoundingClientRect().left < e.querySelector('.ri').getBoundingClientRect().right).map((e) => e.innerText)), [], 'l’icône est à côté du texte, sur les lignes urgentes aussi');
  await d.ask('combien hier ?'); await d.sees('tabs', [], 'dans une réponse aussi'); const n = (await d.told()).posts; await d.in((root, app) => { for (let x = 0; x < 40; x++) app.style.transform = `translate3d(${x}px,0,0)`; app.style.transform = ''; }); await nap(600); assert.ok((await d.told()).posts - n <= 1, 'le glissé du bord ne réveille pas la barre à chaque image');
  await p.evaluate(() => { document.querySelector('kiwi-ai').close(); }); await d.down(); await d.sees('tabs', ALL, 'elle revient');
  /* Sur un réseau lent, le voile couvre déjà la page. */
  await p.evaluate(() => { const v = document.createElement('div'); v.dataset.kiwiAiVeil = ''; v.style.cssText = 'position:fixed;inset:0;z-index:9999'; document.body.append(v); }); await d.sees('tabs', [], 'sous le voile'); await p.evaluate(() => { document.querySelector('[data-kiwi-ai-veil]').remove(); }); await d.sees('tabs', ALL);
  clean(d); await d.close();
});
test('l’application : l’heure du téléphone se lit sur l’en-tête de Kiwi AI, clair ou sombre', async () => {
  const d = await phoneApp({}), p = d.page; await d.sees('clock', 'foncée', 'sur le papier clair');
  await p.evaluate(() => { document.querySelector('.ai-btn').click(); }); await d.up(); await d.settle(700); await d.sees('clock', 'claire', 'sur le vert profond de l’accueil');
  await d.in((root, app) => { app.stage.scrollTop = 500; }); await d.sees('clock', 'foncée', 'l’en-tête devient clair quand on descend'); await d.shot('app-scrolled-light'); await d.in((root, app) => { app.stage.scrollTop = 0; }); await d.sees('clock', 'claire', 'et reprend son vert en haut');
  await d.ask('combien hier ?'); await d.sees('clock', 'foncée', 'une réponse est sur papier clair'); await d.shot('app-talk-light');
  /* La colonne et la photo en grand sont sombres, même par-dessus le papier. */
  await d.in((root, app) => { app.menu(true); }); await d.sees('clock', 'foncée', 'sur la colonne, en papier'); await d.in((root, app) => { app.menu(false); }); await d.sees('clock', 'foncée'); await d.in((root, app) => { app.view_('data:image/gif;base64,R0lGODlhAQABAAAAACw='); }); await d.sees('clock', 'claire', 'sur la photo en grand'); await d.in((root, app) => { app.view_(); }); await d.sees('clock', 'foncée');
  await d.in((root, app) => { app.go('tax'); }); await d.settle(900); await d.sees('clock', 'claire', 'les impôts ont leur vert'); await d.shot('app-tax-light');
  /* Sur une tablette, l'en-tête et la colonne sont sur le papier. */
  await p.setViewport({ width: 834, height: 1194, isMobile: true, hasTouch: true }); await d.sees('clock', 'foncée', 'tablette debout'); await p.setViewport({ width: 1194, height: 834, isMobile: true, hasTouch: true }); await d.sees('clock', 'foncée', 'tablette couchée'); await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.evaluate(() => { document.querySelector('kiwi-ai').close(); }); await d.down(); await d.sees('clock', 'foncée', 'le tableau de bord clair'); clean(d); await d.close();
});

test('sans réseau : l’en-tête se lit, le message est dessous, et « Réessayer » ramène les chiffres', async () => {
  const d = await phoneApp({}), p = d.page; await p.evaluate(() => { document.querySelector('.ai-btn').click(); }); await d.up(); await d.settle(700);
  const look = () => d.in((root) => { const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map(Number); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }, top = root.querySelector('.top'), card = root.querySelector('.calm'), r = card && card.getBoundingClientRect(); return { ink: lum(getComputedStyle(top).color), below: !!r && r.top >= top.getBoundingClientRect().bottom, inset: !!r && r.left >= 12 && innerWidth - r.right >= 12, retry: !!card && !!card.querySelector('.btn') }; });
  const good = { below: true, inset: true, retry: true }, check = async (name) => { await d.sees('clock', 'foncée', name); await nap(500); const { ink, ...v } = await look(); assert.ok(ink < 60, name + ' : l’en-tête est écrit clair sur du papier'); assert.deepEqual(v, good, name); await d.shot('app-offline-' + name); };
  await p.setOfflineMode(true); await d.in((root, app) => { app.forget(); app.go('home'); }); await check('accueil'); await d.in((root, app) => { app.go('tax'); }); await check('impôts');
  await p.setOfflineMode(false); await d.press('.calm .btn'); await d.settle(700); await d.sees('clock', 'claire', 'le vert revient'); assert.equal(await d.in((root) => !!root.querySelector('.hero') && !root.querySelector('.calm')), true); await d.in((root, app) => { app.go('home'); }); await d.settle(700); assert.match(await d.text(), /1 188/); await d.close();
});

test('l’objectif et l’heure sur le côté : rien ne passe dessous, le vert va jusqu’au bord', async () => {
  const d = await phoneApp({}), p = d.page, EDGE = 86; await p.evaluate((n) => { document.documentElement.style.setProperty('--kiwi-host-safe-right', n + 'px'); }, EDGE); await p.evaluate(() => { document.querySelector('.ai-btn').click(); }); await d.up(); await d.settle(700);
  /* Le bord droit de chaque chose qu'on lit ou qu'on touche, contre la bande de l'objectif. */
  const over = (list) => d.in((root, app, L, n) => L.flatMap((s) => [...root.querySelectorAll(s)].filter((e) => e.offsetWidth).map((e) => [s, Math.round(e.getBoundingClientRect().right)])).filter(([, r]) => r > innerWidth - n), list, EDGE), clear = async (name, list) => { assert.ok(await d.in((root, app, L) => L.every((s) => [...root.querySelectorAll(s)].some((e) => e.offsetWidth)), list), name + ' : introuvable'); assert.deepEqual(await over(list), [], name); };
  await clear('accueil', ['.top .ib', '.top .seg', '.hero h1', '.hero .hb', '.cols > *', '.ask']); assert.equal(await d.in((root) => Math.round(root.querySelector('.hero').getBoundingClientRect().right) === innerWidth), true, 'le vert va jusqu’au bord'); await d.shot('app-side');
  await d.in((root, app) => { app.stage.scrollTop = 60; }); await nap(300); await d.sees('clock', 'claire', 'l’heure est encore sur le vert'); await d.in((root, app) => { app.stage.scrollTop = 600; }); await d.sees('clock', 'foncée', 'puis sur le papier');
  await d.ask('combien hier ?'); await clear('réponse', ['.top .ib', '.thread > *', '.ask']); await d.in((root, app) => { app.go('tax'); }); await d.settle(900); await clear('impôts', ['.top .ib', '.cols > *', '.ask']); await d.press('button', 'Il reste'); if (await d.in((root) => !!root.querySelector('.iv.wait'))) await clear('entretien qui charge', ['.ivq', '.iv .opt']); await p.waitForFunction(() => document.querySelector('kiwi-ai').shadowRoot.querySelector('.iv:not(.wait) .opt'), { timeout: 15000 }); await nap(500); await clear('entretien', ['.top .ib', '.ivq', '.iv .opt', '.ask']); await d.in((root, app) => { app.go('memory'); }); await d.settle(700); await clear('mémoire', ['.memory > *']);
  await d.in((root, app) => { app.view_('data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200"><rect width="900" height="1200" fill="#fff"/></svg>')); return root.querySelector('.viewer img').decode(); }); await nap(300); await clear('photo', ['.viewer > .ib', '.viewer img']); await d.in((root, app) => { app.view_(); }); clean(d); await d.close();
});

await run();
