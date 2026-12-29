#!/usr/bin/env node
/* « Encaisser » poussé sous le bord de la tablette (photo d'un client sur Android, 29 décembre 2026).
 *
 *   node tools/till-pay-in-view-browser-test.mjs
 *
 * La page de la caisse valait 100dvh et refusait de rétrécir. Sur Android, quand la barre d'adresse
 * prend 56 px, Chrome peut garder l'ancienne valeur : le bas de l'addition sortait de l'écran, et
 * « Encaisser » est tout en bas. Dans l'app, la barre d'état produisait le même débordement. On
 * mesure le bouton et la page contre la hauteur vraiment visible, sur une vraie addition longue. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openShop, sleep } from './shop-world.mjs';

const shop = await openShop({ type: 'restaurant', name: 'till-pay-in-view' });
const nativeCss = fs.readFileSync(new URL('../app/src/native-runtime.css', import.meta.url), 'utf8');
const SIZES = [[1180, 820], [1280, 800], [1024, 768], [1333, 800], [1024, 600]];
/* clientHeight du document : la hauteur garantie visible, barre d'adresse comprise (100svh). */
const measure = (d) => d.page.evaluate(() => {
  const box = (e) => { const b = e.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), h: Math.round(b.height) }; };
  const pay = document.querySelector('k-bill').shadowRoot.querySelector('.ft button[data-w=pay]');
  return { seen: document.documentElement.clientHeight, shell: box(document.querySelector('.shell')), pay: pay && box(pay), rail: box(document.querySelector('#kit-rail') || document.querySelector('.sidebar')) };
});
try {
  await shop.S.run('table · « Encaisser » reste entier à l’écran, quelle que soit la barre du navigateur ou de la tablette', async (t) => {
    const d = await shop.till(t, 'tablet'), cdp = await d.page.createCDPSession();
    await d.hit('^Ouvrir la caisse$'); await d.keys('500'); await d.hit('^Ouvrir la caisse$', { sel: '[data-w=commit]' });
    await sleep(1200); await d.hit('^Salle$'); await sleep(400);
    await d.until(() => [...document.querySelectorAll('[data-table]')].some((x) => x.getBoundingClientRect().width > 30), null, 6000);
    const spot = await d.page.evaluate(() => { const e = [...document.querySelectorAll('[data-table]')].find((x) => x.getBoundingClientRect().width > 30), r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    await d.page.touchscreen.tap(...spot); await d.hit('^Ouvrir la table');
    const names = await d.page.evaluate(() => [...document.querySelector('k-menu-grid').shadowRoot.querySelectorAll('[data-id],[data-item]')].map((e) => e.innerText.split('\n')[0]).slice(0, 7));
    for (const n of names) await d.hit('^' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), { after: 120 }).catch(() => {});
    await d.hit('^Envoyer en cuisine', { after: 1200 });
    const wrong = [];
    const check = async (what, bottom = 0) => {
      for (const [width, height] of SIZES) {
        await d.page.setViewport({ width, height, deviceScaleFactor: 1, hasTouch: true }); await sleep(250);
        const m = await measure(d), edge = m.seen - bottom, at = `${what} ${width}×${height} : `;
        if (!m.pay || m.pay.h < 40) wrong.push(at + 'pas de bouton « Encaisser » ' + JSON.stringify(m.pay));
        else if (m.pay.bottom > edge - 8) wrong.push(at + `« Encaisser » finit à ${m.pay.bottom}, l’écran à ${edge}`);
        if (m.shell.bottom > m.seen) wrong.push(at + `la page finit à ${m.shell.bottom}, l’écran à ${m.seen}`);
        if (m.shell.bottom < edge - 1) wrong.push(at + `vide de ${edge - m.shell.bottom} px sous la page`);
      }
    };
    await check('navigateur');
    await cdp.send('Emulation.setSmallViewportHeightDifferenceOverride', { difference: 56 });
    await check('barre d’adresse Android');
    await cdp.send('Emulation.setSmallViewportHeightDifferenceOverride', { difference: 0 });
    /* Une bande posée au-dessus de la caisse prend sa place dans la page au lieu de la pousser dehors. */
    await d.page.evaluate(() => { const b = document.createElement('div'); b.id = 'test-band'; b.style.cssText = 'flex:none;height:60px'; document.body.prepend(b); });
    await check('bande de 60 px au-dessus');
    await d.page.evaluate(() => document.getElementById('test-band').remove());
    /* L'app : barre d'état 24, boutons Android 48 (valeurs publiées par MainActivity et KiwiNativeShell). */
    await d.page.addStyleTag({ content: nativeCss });
    await d.page.evaluate(() => { document.documentElement.classList.add('kiwi-native'); document.body.classList.add('kiwi-native-till'); const s = document.documentElement.style; s.setProperty('--kiwi-host-safe-top', '24px'); s.setProperty('--kiwi-host-safe-bottom', '48px'); });
    await check('app, barres 24 + 48', 48);
    assert.equal(wrong.join('\n'), '');
  });
  await shop.S.run('serveur · le bas de la page du téléphone reste au-dessus du bord avec la barre d’adresse Android', async (t) => {
    const d = await shop.till(t, 'phone'), cdp = await d.page.createCDPSession();
    await d.page.goto(new URL('/kiwi-serveur.html', d.page.url()).href, { waitUntil: 'domcontentloaded' });
    await d.page.waitForSelector('.app');
    for (const difference of [0, 56]) {
      await cdp.send('Emulation.setSmallViewportHeightDifferenceOverride', { difference }); await sleep(250);
      const m = await d.page.evaluate(() => ({ seen: document.documentElement.clientHeight, app: Math.round(document.querySelector('.app').getBoundingClientRect().bottom) }));
      assert.equal(m.app, m.seen, `barre de ${difference} px : la page finit au bord visible`);
    }
  });
} finally { await shop.stop(); }
process.exitCode = await shop.S.finish({ exit: false });
process.exit();
