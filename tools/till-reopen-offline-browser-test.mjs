#!/usr/bin/env node
/* Une panne d'internet, et la caisse se rouvre quand même (Sweet Browse, 28 et 29 décembre 2026).
 *
 *   node tools/till-reopen-offline-browser-test.mjs
 *
 * « Le off line ne fonctionne pas. Il y a une coupure d'internet, c'était le KO. » Une caisse déjà ouverte vendait ;
 * une caisse ROUVERTE pendant la panne ne s'ouvrait pas :
 *   · sans aucun réseau, « Ce site est inaccessible » : Cloudflare répond 308 à /kiwi-caisse.html, la copie gardait la
 *     marque « redirigée », et un navigateur refuse d'ouvrir une page avec ;
 *   · Wi-Fi allumé et internet mort, un écran blanc sans fin : la page attendait le réseau, puis sept fichiers absents de
 *     la copie ;
 *   · la caisse pouvait se verrouiller toute seule alors qu'aucun code ne la rouvrait sans serveur ;
 *   · et le pavé du code revenait sur une vente en cours, douze secondes après l'ouverture : la liste des codes,
 *     demandée au serveur, échouait (ou arrivait) après la personne.
 * Rejoué avec le vrai service worker, un serveur qui répond 308 comme le vrai, et la base relue. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT, openShop, sleep } from './shop-world.mjs';

/* 1 · Tout ce qu'une page du service charge est dans sa copie hors ligne, à la même version. */
{
  const ctx = vm.createContext({ self: { addEventListener() {}, location: { origin: 'https://kiwi-os.com' } }, setTimeout, URL, Promise });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'kiwi-sw.js'), 'utf8'), ctx);
  const shell = new Set(JSON.parse(vm.runInContext('JSON.stringify(SHELL)', ctx)));
  for (const page of ['kiwi-caisse.html', 'kiwi-cuisine.html', 'kiwi-serveur.html']) {
    const html = fs.readFileSync(path.join(ROOT, page), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    const tags = [...html.matchAll(/<script\b[^>]*?\bsrc=["']([^"']+)["']|<link\b(?=[^>]*\brel=["']stylesheet["'])[^>]*?\bhref=["']([^"']+)["']/g)].map((m) => m[1] || m[2]).filter((u) => !/^(https?:|data:)/.test(u));
    assert.ok(tags.length > 10, page + ' : ses fichiers se lisent');
    assert.deepEqual(tags.map((u) => '/' + u.replace(/^\.?\//, '')).filter((u) => !shell.has(u)), [], page + ' : des fichiers manquent à la copie hors ligne (node tools/bump-stamp.js --precache <fichier>)');
  }
  console.log('  ✓ la caisse, la cuisine et la page serveur ont tous leurs fichiers dans la copie hors ligne');
}

const shop = await openShop({ type: 'restaurant', name: 'till-reopen-offline', internet: true });
const count = () => shop.sql('SELECT count(*) n FROM sales WHERE merchant = ?', shop.merchant)[0].n;
const features = JSON.parse(shop.sql('SELECT features f FROM merchant_config WHERE merchant = ?', shop.merchant)[0].f || '{}');
shop.db.prepare('UPDATE merchant_config SET features = ? WHERE merchant = ?').run(JSON.stringify({ ...features, tillLock: true }), shop.merchant);
const sell = async (d) => {
  await d.hit('^À emporter'); await sleep(300); if (await d.see('#vrap-new-order')) await d.tap('#vrap-new-order');
  await d.hit('^Tajine poulet'); await d.hit('^Encaisser'); await d.hit('.', { sel: '[data-method=cash]' }); await d.hit('^Exact$'); await d.hit('.', { sel: '[data-w=confirm]', after: 1200 });
};
/* Comme juste après une mise à jour de Kiwi : seule la copie faite à l'installation existe. */
const onlyInstalledCopy = (d) => d.page.evaluate(async () => { for (const k of await caches.keys()) { const c = await caches.open(k); for (const r of await c.keys()) { const u = new URL(r.url); if (/^\/kiwi-[a-z]+$/.test(u.pathname) && u.pathname !== '/kiwi-serveur' || u.search.includes('pair=')) await c.delete(r); } } });
const open = async (d, url) => { const t0 = Date.now(); await d.page.goto(shop.base + url, { waitUntil: 'domcontentloaded', timeout: 15000 }); return Date.now() - t0; };

try {
  await shop.S.run('la caisse rouverte pendant une panne s’ouvre, vend, et la vente part au retour', async (t) => {
    const d = await shop.till(t, 'tablet', { who: 'cashier', offlineCopy: true });
    await d.hit('^Ouvrir la caisse$'); await d.keys('500'); await d.hit('.', { sel: '[data-w=commit]', after: 1200 });
    assert.ok(await d.until(async () => !!navigator.serviceWorker.controller && (await navigator.serviceWorker.ready).active.state === 'activated' && !!(await caches.match('/kiwi-caisse.html')), null, 45000), 'la copie hors ligne est prête');
    assert.equal(await d.page.evaluate(async () => (await caches.match('/kiwi-caisse.html')).redirected), false, 'une copie redirigée ne s’ouvre pas');
    for (const [mode, name] of [['cut', 'aucun réseau'], ['hang', 'Wi-Fi sans internet']]) {
      t.step(name); const before = count();
      await onlyInstalledCopy(d); shop.internet.set(mode);
      const t0 = Date.now(), ms = await open(d, '/kiwi-caisse.html'); assert.ok(ms < 9000, `${name} : la caisse s’affiche en ${ms} ms`);
      await d.code(); assert.ok(await d.ready(), name + ' : le code du caissier ouvre la caisse');
      if (mode === 'hang') { await sleep(Math.max(0, 14000 - (Date.now() - t0))); assert.equal(await d.see('#cp-pin-screen'), false, 'le pavé ne revient pas quand la liste des codes échoue enfin'); }
      await sell(d); assert.equal(count(), before, name + ' : la vente attend sur la tablette');
      shop.internet.set('ok'); await d.page.evaluate(() => dispatchEvent(new Event('online')));
      for (let i = 0; i < 100 && count() === before; i++) await sleep(200); assert.equal(count(), before + 1, name + ' : la vente est au serveur, une seule fois');
    }

    t.step('serveur en panne (503) : la caisse s’affiche sur sa copie, le code attend le serveur');
    await onlyInstalledCopy(d); shop.internet.set('down');
    const late = await open(d, '/kiwi-caisse.html'); assert.ok(late < 9000, `serveur en panne : la caisse s’affiche en ${late} ms`);
    assert.ok(await d.until(() => !!document.querySelector('#cp-pin-screen k-pin-pad')), 'le pavé de la caisse est là, pas une page d’erreur');
    shop.internet.set('ok'); await d.code(); assert.ok(await d.ready(), 'le serveur revenu, le code ouvre la caisse'); await sleep(800);

    t.step('internet lent : la liste des codes arrive après la personne');
    shop.internet.slow = [/^\/api\/config\?/, 5000]; await open(d, '/kiwi-caisse.html'); await d.code(); assert.ok(await d.ready(), 'le code ouvre la caisse');
    await sleep(6000); assert.equal(await d.see('#cp-pin-screen'), false, 'le pavé ne revient pas sur une caisse ouverte'); shop.internet.slow = null;

    t.step('la caisse ne se verrouille pas seule quand son code n’est pas connu ici');
    assert.ok(await d.until(() => window.KiwiConfig && window.KiwiConfig.features && window.KiwiConfig.features.tillLock === true, null, 20000), 'les réglages, demandés pendant la lenteur, sont arrivés');
    const idle = () => d.page.evaluate(() => { tillLockLast -= 6 * 60000; return tillLockCheck(); });
    await d.page.evaluate(() => { window.__pins = Object.entries(localStorage).filter(([k]) => k.startsWith('kiwi:caisse:offline-pins')); window.__pins.forEach(([k]) => localStorage.removeItem(k)); });
    shop.internet.set('hang'); assert.equal(await idle(), 'no-way-back'); await sleep(4800);
    assert.equal(await d.see('#cp-pin-screen'), false, 'le serveur se tait : la caisse reste ouverte'); shop.internet.set('ok');
    await d.page.evaluate(() => { tillLockAsked = 0; tillLockLast -= 6 * 60000; tillLockCheck(); });
    assert.ok(await d.until(() => tillLockCovered, null, 6000), 'le serveur répond : la caisse se verrouille, même sans code connu ici'); await d.code(); assert.ok(await d.until(() => !tillLockCovered, null, 12000), 'et le code la rouvre');
    await d.page.evaluate(() => window.__pins.forEach(([k, v]) => localStorage.setItem(k, v)));
    assert.equal(await idle(), 'lock');

    t.step('la cuisine et la page serveur s’affichent aussi');
    await onlyInstalledCopy(d); shop.internet.set('hang');
    for (const [url, title] of [['/kiwi-cuisine.html', /cuisine/i], ['/kiwi-serveur', /kiwi/i]]) { const ms = await open(d, url); assert.ok(ms < 9000, `${url} en ${ms} ms`); assert.match(await d.page.title(), title); assert.ok(await d.page.evaluate(() => document.body.children.length > 3), url); }
  });
} finally { shop.internet.set('cut'); await shop.stop(); }
shop.S.finish();
