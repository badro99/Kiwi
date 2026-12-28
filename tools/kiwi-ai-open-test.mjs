/* Kiwi AI s'ouvre, se ferme et se rouvre : le bouton touché devient le grand vert et y retourne, une place vide ne porte jamais un
 * chiffre, les chiffres se posent dans la page sans la refaire, et rouvrir montre la journée aussitôt.
 *
 *   node tools/kiwi-ai-open-test.mjs [mot…] */
import assert from 'node:assert/strict';
import { openPreview } from './kiwi-ai/preview.mjs';

const P = await openPreview(), only = process.argv.slice(2), nap = (ms) => new Promise((r) => setTimeout(r, ms)), PHONE = { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, WIDE = { width: 1440, height: 900 };
const tests = [], test = (name, fn) => tests.push([name, fn]), M = P.L.shops.atlas.merchant, NOUR = P.L.shops.nour.merchant;
/* Une page avec un vrai bouton ; le serveur répond quand on le lui dit. */
async function page({ view = PHONE, box = [232, 60, 90, 44], calm = false } = {}) {
  const ctx = await P.chrome.createBrowserContext(), p = await ctx.newPage(), errors = []; p.on('pageerror', (e) => errors.push(String(e))); await p.setViewport(view); if (calm) await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]); await p.goto(P.base, { waitUntil: 'load' });
  let wait = 0, busy = 0; const asked = [], tool = (r) => /agent\/tool/.test(r.url()); p.on('requestfinished', (r) => { if (tool(r)) busy--; }); p.on('requestfailed', (r) => { if (tool(r)) busy--; }); p.on('request', (r) => { if (tool(r)) busy++; }); await p.setRequestInterception(true); p.on('request', (r) => { if (/agent\/tool/.test(r.url())) asked.push(...JSON.parse(r.postData()).calls.map((c) => c.name)); if (/agent\/tool/.test(r.url()) && wait) setTimeout(() => r.continue().catch(() => {}), wait); else r.continue(); });
  await p.evaluate(([x, y, w, h]) => { document.body.insertAdjacentHTML('beforeend', `<button id="door" style="position:fixed;left:${x}px;top:${y}px;width:${w}px;height:${h}px">Kiwi AI</button>`);
    window.go = (o = {}) => { const b = document.querySelector('#door'); b.focus(); window.KiwiAI.open({ lang: 'fr', dark: false, who: 'Youssef', account: 'a', person: 'p', host: null, view: 'home', from: () => b.getBoundingClientRect(), ...o }); return null; }; }, box);
  const R = (fn, ...a) => p.evaluate(new Function('a', `const app = document.querySelector('kiwi-ai'), root = app && app.shadowRoot; return (${fn})(root, app, ...a)`), a);
  return { p, R, errors, asked, busy: () => busy > 0, slow: (ms) => { wait = ms; }, open: (o = {}) => p.evaluate((x) => window.go(x), { merchant: M, ...o }), close: () => p.evaluate(() => { document.querySelector('kiwi-ai').close(); }), here: () => p.evaluate(() => !!document.querySelector('kiwi-ai')),
    ready: () => p.waitForFunction(() => { const k = document.querySelector('kiwi-ai'); return k && !k.shadowRoot.querySelector('.wait') && !k.shadowRoot.querySelector('.k.bloom, .leaving'); }, { timeout: 40000, polling: 60 }), gone: () => p.waitForFunction(() => !document.querySelector('kiwi-ai'), { timeout: 40000, polling: 60 }), done: async () => { assert.deepEqual(errors, []); await ctx.close(); } };
}
/* La place du bloc à l'écran, ses six morceaux réunis. */
const WINDOW = (root) => { const R = [...root.querySelectorAll('.block i')].map((e) => e.getBoundingClientRect()); if (R.length !== 6) return null; const x = Math.min(...R.map((r) => r.left)), y = Math.min(...R.map((r) => r.top)); return [x, y, Math.max(...R.map((r) => r.right)) - x, Math.max(...R.map((r) => r.bottom)) - y].map(Math.round); };
const text = (root) => root.querySelector('.view').innerText.replace(/[\u202f\u00a0]/g, ' ');

for (const [name, view, box] of [['l’application', PHONE, [232, 60, 90, 44]], ['le site sur téléphone', PHONE, [225, 773, 56, 46]], ['un ordinateur', WIDE, [977, 16, 149, 40]]]) test('le bouton devient le grand vert : ' + name, async () => {
  const d = await page({ view, box }); d.slow(1500);
  const at = await d.p.evaluate((o) => { window.go(o); const root = document.querySelector('kiwi-ai').shadowRoot; return [WIN(root), root.querySelector('.k').className]; function WIN(r) { return (0, eval)('(' + o.fn + ')')(r); } }, { merchant: M, fn: WINDOW.toString() });
  assert.ok(at[0].every((v, i) => Math.abs(v - box[i]) <= 2), `à la première image, il a la place du bouton : ${at[0]} ≠ ${box}`); assert.match(at[1], /bloom/);
  await d.p.waitForFunction(() => !document.querySelector('kiwi-ai').shadowRoot.querySelector('.k.bloom'), { timeout: 40000, polling: 60 }); assert.deepEqual(await d.R((root) => [root.querySelector('.hero').getAttribute('style') || '', root.querySelectorAll('.block, .ground').length, root.querySelector('.view').getAnimations({ subtree: true }).filter((a) => !('animationName' in a)).length]), ['', 0, 0], 'posé, il ne reste rien du voyage'); await d.done();
});
test('une place vide ne porte jamais un chiffre ; le bonjour et les titres se lisent déjà', async () => {
  const d = await page(); d.slow(2500); await d.open(); await nap(900); const t = await d.R(text); assert.match(t, /^Bon(jour|soir) Youssef/); assert.match(t, /Vos ventes aujourd’hui/); assert.match(t, /À regarder aujourd’hui/); assert.ok(!/\d/.test(t), t); assert.equal(await d.R((root) => root.querySelector('.home').getAttribute('aria-busy')), 'true');
  await d.R((root) => { window.__hero = root.querySelector('.hero'); window.__col = root.querySelector('.colA'); }); await d.ready(); assert.match(await d.R(text), /1 188/); assert.deepEqual(await d.R((root) => [root.querySelector('.hero') === window.__hero, root.querySelector('.colA') === window.__col, root.querySelectorAll('.ph').length, root.querySelector('.home').getAttribute('aria-busy')]), [true, true, 0, null], 'les chiffres se posent dans la même page');
  await d.open({ view: 'tax' }); await d.done();
});
test('les impôts aussi attendent dans leur vraie forme', async () => {
  const d = await page(); d.slow(1500); await d.open({ view: 'tax' }); await nap(700); const t = await d.R(text); assert.match(t, /Impôts/); assert.ok(!/\d/.test(t), t); await d.ready(); assert.match(await d.R(text), /14 720/); await d.done();
});
test('pendant l’attente non plus, rien ne dépasse, sur le plus petit téléphone comme sur un ordinateur', async () => {
  for (const view of [{ width: 320, height: 640, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, { width: 834, height: 1112, deviceScaleFactor: 1 }, { width: 1280, height: 800, deviceScaleFactor: 1 }]) {
    const d = await page({ view, calm: true }); d.slow(9000); const over = (what) => d.R((root, app, w) => { const W = root.querySelector('.stage').getBoundingClientRect(), E = [...root.querySelectorAll('.view *')].filter((e) => !e.closest('.glow, svg') && e.offsetWidth); return [w, E.length > 20, E.filter((e) => { const r = e.getBoundingClientRect(); return r.right > W.right + 1 || r.left < W.left - 1; }).slice(0, 4).map((e) => e.className)]; }, what);
    await d.open(); assert.deepEqual(await over('accueil'), ['accueil', true, []], 'à ' + view.width); await d.R((root, app) => app.go('tax')); assert.deepEqual(await over('impôts'), ['impôts', true, []], 'à ' + view.width); await d.R((root, app) => { app.tax.load({ ask: 'regime' }); }); const [, , out] = await over('entretien'); assert.deepEqual(out, [], 'entretien à ' + view.width); assert.ok(await d.R((root) => !!root.querySelector('.iv.wait .opt'))); await d.done();
  }
});
/* Un commerce qui n'a pas encore dit comment il est déclaré a sa première question à la place de ses impôts. */
const answers = (m, t) => { const get = P.L.db.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'kiwiai'").get(m), d = JSON.parse(get.data), was = d.tax; d.tax = t; P.L.db.prepare("UPDATE store_docs SET data = ? WHERE merchant = ? AND feature = 'kiwiai'").run(JSON.stringify(d), m); return was; };
for (const [name, view, bare] of [['un ordinateur', WIDE, false], ['un téléphone', PHONE, false], ['un commerce sans statut fiscal', WIDE, true]]) test('d’une page à l’autre, jamais une page vide, jamais des places vides, rien de redemandé : ' + name, async () => {
  const was = bare ? answers(M, {}) : null; try {
    const d = await page({ view }); d.slow(350); await d.open(); await d.ready(); for (let k = 0, calm = 0; calm < 6; k++) { assert.ok(k < 300, 'les autres pages ne se préparent pas'); await nap(100); calm = d.asked.includes('memory') && d.asked.includes('taxes') && !d.busy() ? calm + 1 : 0; } const n = d.asked.length;
    for (const [v, want] of [['tax', bare ? /est-il déclaré/ : /14 720/], ['memory', /Vos notes/], ['home', /1 188/], ['tax', bare ? /est-il déclaré/ : /14 720/], ['home', /1 188/]]) {
      const seen = await d.p.evaluate((v) => new Promise((ok) => { const app = document.querySelector('kiwi-ai'), V = app.shadowRoot.querySelector('.view'), out = [], t0 = performance.now(); const was = V.firstElementChild, at = (e) => [...e.querySelectorAll('.title, .hero, .card, .mt')].slice(0, 4).map((c) => Math.round(c.getBoundingClientRect().top)).join(), then = at(was); app.go(v); const f = () => { const now = [...V.children].filter((e) => !e.classList.contains('passing')); out.push([now.length, V.querySelectorAll('.ph, .wait').length, now[0] ? now[0].innerText.replace(/[\u202f\u00a0]/g, ' ') : '', !was.classList.contains('passing') || at(was) === then]); if (performance.now() - t0 < 320) requestAnimationFrame(f); else ok(out); }; requestAnimationFrame(f); }), v); /* ce qui se dessine, dès la première image */
      assert.ok(seen.every(([k]) => k === 1), v + ' : une seule page à la fois'); assert.ok(seen.every(([, w]) => w === 0), v + ' : aucune place vide'); assert.ok(seen.every(([, , t]) => want.test(t)), v + ' : entière dès la première image'); assert.ok(seen.every(([, , , still]) => still), v + ' : celle qui part ne bouge pas'); assert.equal(await d.R((root) => root.querySelector('.view').children.length), 1, v + ' : l’ancienne est partie');
    }
    assert.deepEqual(d.asked.slice(n).filter((k) => k !== 'home'), [], 'rien n’est redemandé au serveur'); await d.done();
  } finally { if (bare) answers(M, was); }
});
test('fermer rend la main tout de suite ; rouvrir montre la journée aussitôt, sans la conversation d’avant', async () => {
  const d = await page(); await d.open(); await d.ready(); await d.R((root, app) => { app.mem.talk = null; app.go('talk'); app.go('home'); }); await d.close(); assert.equal(await d.p.evaluate(() => document.activeElement.id), 'door', 'le bouton retrouve le clavier avant la fin du mouvement'); assert.equal(await d.p.evaluate(() => document.documentElement.classList.contains('kiwi-ai-open')), false); await d.gone();
  d.slow(3000); await d.open(); const tall = await d.R((root) => root.querySelector('.hero').offsetHeight), now = await d.R((root, app) => [root.querySelectorAll('.wait').length, root.querySelector('.view').innerText.replace(/[\u202f\u00a0]/g, ' ').includes('1 188'), app.mem.talk]); assert.deepEqual(now, [0, true, null]); await d.ready(); assert.equal(await d.R((root) => root.querySelector('.hero').offsetHeight), tall, 'posé, le vert garde sa hauteur : rien ne saute'); await d.close(); await d.gone();
  /* Une autre boutique ne voit rien de la précédente. */
  await d.open({ merchant: NOUR }); const t = await d.R(text); assert.ok(!/\d/.test(t), 'rien de la boutique d’avant : ' + t.slice(0, 200)); await d.close(); await d.gone(); await d.open({ person: 'q' }); assert.ok(!/\d/.test(await d.R(text)), 'ni pour une autre personne'); await d.done();
});
test('fermer pendant l’ouverture, rouvrir pendant la fermeture : rien ne reste coincé', async () => {
  const d = await page(); await d.open(); await nap(120); await d.close(); await d.gone(); await d.open(); await d.ready(); await d.close(); await nap(60); await d.open(); await d.ready(); await nap(900); assert.equal(await d.here(), true, 'la fermeture d’avant ne l’emporte pas');
  assert.deepEqual(await d.R((root, app) => [root.querySelector('.k').className, app.inert, root.querySelector('.hero').getAttribute('style') || '', getComputedStyle(root.querySelector('.cols')).opacity]), ['k', false, '', '1']); assert.match(await d.R(text), /1 188/); await d.done();
});
test('déjà poussé dehors par le doigt, il s’en va sans rejouer ; sans animation, il s’ouvre et se ferme net', async () => {
  const d = await page(); await d.open(); await d.ready(); assert.equal(await d.p.evaluate(() => { const k = document.querySelector('kiwi-ai'); k.style.transform = 'translate3d(390px,0,0)'; k.close(); return !!document.querySelector('kiwi-ai'); }), false); await d.open(); assert.equal(await d.p.evaluate(() => document.querySelector('kiwi-ai').style.transform), '', 'et revient à sa place'); await d.done();
  const e = await page({ calm: true }); await e.open(); assert.equal(await e.R((root) => /bloom/.test(root.querySelector('.k').className)), false); await e.ready(); await e.close(); assert.equal(await e.here(), false); await e.done();
});

let bad = 0; for (const [name, fn] of tests.filter(([n]) => !only.length || only.some((w) => n.includes(w)))) { try { await fn(); console.log('✓ ' + name); } catch (e) { bad++; console.log('✗ ' + name + '\n  ' + String(e.message || e).split('\n').slice(0, 6).join('\n  ')); } }
await P.stop(); process.exit(bad ? 1 : 0);
