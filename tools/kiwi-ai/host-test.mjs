/* Kiwi AI dans le vrai tableau de bord : la porte (assets/kiwi-ai/host.js), sur le vrai serveur local et les commerces d'essai.
 *
 *   node tools/kiwi-ai/host-test.mjs [mot…]      KIWI_SHOTS=<dossier> garde les photos
 *
 * Il s'ouvre de partout où l'ancien s'ouvrait, il couvre ce qui flotte, la touche Retour recule au lieu de quitter, un prix
 * s'écrit par la carte et par le catalogue, chaque page s'ouvre, et l'ancien assistant revient quand le nouveau ne peut pas. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStage, ROOT } from './stage.mjs';

const stage = await openStage({}), nap = (ms) => new Promise((r) => setTimeout(r, ms)), SHOTS = process.env.KIWI_SHOTS && path.resolve(ROOT, process.env.KIWI_SHOTS); if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const jobs = [], test = (name, fn) => jobs.push([name, fn]); let n = 0, bad = 0;
/* Une page du tableau de bord, seconde vague passée, avec de quoi parler à Kiwi AI. */
async function dash(shop = 'atlas', view = 'phone', lang = 'fr', o = {}) {
  const d = await stage.dashboard(shop, view, lang, o), p = d.page; await p.waitForFunction(() => !document.documentElement.hasAttribute('data-kiwi-later'), { timeout: 40000 }); await nap(400);
  Object.assign(d, {
    up: () => p.waitForSelector('kiwi-ai', { timeout: 15000 }), down: () => p.waitForFunction(() => !document.querySelector('kiwi-ai'), { timeout: 5000 }), is: () => p.evaluate(() => !!document.querySelector('kiwi-ai')), old: () => p.evaluate(() => !!document.querySelector('.fa-inputwrap')),
    in: (fn, ...a) => p.evaluate(new Function('a', `const app = document.querySelector('kiwi-ai'), root = app.shadowRoot; return (${fn})(root, app, ...a)`), a),
    settle: async (ms = 500) => { await p.waitForFunction(() => { const k = document.querySelector('kiwi-ai'); return k && !k.shadowRoot.querySelector('.mark.work, .wait:not(.shot)'); }, { timeout: 20000 }); await nap(ms); },
    text: () => d.in((root) => root.querySelector('.view').innerText.replace(/[\u202f\u00a0]/g, ' ')),
    ask: async (t) => { await d.in((root, app, q) => { app.input.value = q; app.grow(); app.form.requestSubmit(); }, t); await d.settle(); },
    /* Un vrai doigt : un bouton de la bulle, à son endroit sur l'écran. */
    press: async (sel, word) => { const b = await d.in((root, app, s, w) => { const e = [...root.querySelectorAll(s)].find((x) => x.offsetWidth && (!w || new RegExp(w).test(x.innerText))); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel, word); assert.ok(b, 'bouton introuvable : ' + sel + ' ' + (word || '')); if (view === 'phone') await p.touchscreen.tap(b.x, b.y); else await p.mouse.click(b.x, b.y); await nap(350); },
    back: async () => { await p.evaluate(() => { history.back(); }); await nap(450); }, shot: async (name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + '.png') }); },
    /* Ce qu'un doigt toucherait à cet endroit. */
    under: (sel) => p.evaluate((s) => { const e = document.querySelector(s), r = e && e.getBoundingClientRect(); return !r || !r.width ? 'absent' : document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2).tagName.toLowerCase(); }, sel),
  }); return d;
}
/* La grande réserve de ventes d'essai ne tient pas dans le navigateur : ce refus-là n'est pas de Kiwi AI. */
const clean = (d) => assert.deepEqual(d.errors.filter((e) => !/kiwi-ledger-storage-refused/.test(e)), []);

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
  const { HOW } = await import('../../assets/kiwi-ai/core/how.mjs'), pages = [...new Set(Object.values(HOW).flatMap((h) => h[0].replace(/[{}]/g, '').split('|')).filter(Boolean))], want = { 'nav-equipe': ['equipe'], 'nav-expenses': ['expenses', 'depenses'], 'nav-menu': ['menu', 'inventory'], 'nav-reports': ['reports'], 'nav-stock': ['stock'], 'nav-tables': ['tables'], 'nav-transactions': ['transactions'], 'clients-directory': ['crm'], settings: ['settings'],
    /* Celles-là s'ouvrent par-dessus la page : une fenêtre ou un tiroir, avec ce que la réponse a promis. */
    'charges-open': 'Charges et commissions', loyalty: 'Votre carte de fidélité', 'settings-hours': 'Horaires d’ouverture', 'settings-receipt': 'Reçu de caisse', 'settings-accountant': 'Espace comptable' };
  assert.deepEqual(pages.filter((x) => !want[x]), [], 'une page que ce test ne connaît pas');
  for (const [shop, view] of [['atlas', 'phone'], ['nour', 'desktop']]) { const d = await dash(shop, view), p = d.page; for (const name of pages.filter((x) => shop === 'atlas' || x !== 'nav-tables')) { await p.evaluate(() => { document.querySelector('.ai-btn').click(); }); await d.up(); await d.settle(300); await d.in((root, app, x) => app.x.openPage(x), name); await d.down(); await p.waitForFunction((x) => (Array.isArray(x) ? x.includes(window.Kiwi.activePage) : [...document.querySelectorAll('.kiwi-modal, .kiwi-drawer')].some((m) => m.getClientRects().length && m.innerText.replace(/\s+/g, ' ').includes(x))), { timeout: 8000 }, want[name]).catch(async () => assert.fail(`${shop} ${name} → ` + await p.evaluate(() => window.Kiwi.activePage))); await nap(500); await p.evaluate(() => { document.querySelectorAll('.kiwi-modal, .kiwi-drawer').forEach((m) => (m.closest('.kiwi-backdrop, .kiwi-modal-backdrop, .kiwi-drawer-backdrop') || m).remove()); }); } clean(d); await d.close(); }
});
test('l’ancien assistant prend le relais quand le nouveau ne peut pas, avec la question', async () => {
  const d = await dash('atlas', 'desktop'), p = d.page, open = () => p.evaluate(() => { document.querySelector('.ai-btn').click(); }), shut = () => p.evaluate(() => { document.querySelectorAll('.kiwi-drawer-backdrop, .fa-drawer').forEach((n) => n.remove()); });
  const cases = { classic: [() => localStorage.setItem('kiwiAi', 'classic'), () => localStorage.removeItem('kiwiAi')], équipe: [() => { window.__r = window.__kiwiRole; window.__kiwiRole = 'serveur'; }, () => { window.__kiwiRole = window.__r; }], confidentiel: [() => document.documentElement.classList.add('kiwi-privacy-mode'), () => document.documentElement.classList.remove('kiwi-privacy-mode')] };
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

const only = process.argv.slice(2);
try {
  for (const [name, fn] of jobs) { if (only.length && !only.some((w) => name.includes(w))) continue; n++; const t0 = Date.now(); try { await fn(); console.log('✓', name, `(${((Date.now() - t0) / 1000).toFixed(1)} s)`); } catch (e) { bad++; console.error('✗', name, '\n ', String(e.stack || e).split('\n').filter((l, i) => i < 6 || /host-test/.test(l)).slice(0, 9).join('\n  ')); } }
} finally { await stage.stop(); }
console.log(bad ? `✗ ${bad} sur ${n}` : `✓ kiwi-ai host · ${n}`); process.exit(bad ? 1 : 0);
