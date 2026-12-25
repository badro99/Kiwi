#!/usr/bin/env node
/* La langue de la caisse, changée d'un doigt, sans recharger : une boutique, une maison.
 *
 *   node tools/till-language-switch-browser-test.mjs
 *
 * Les défauts du 25 décembre 2026, après « ع » dans le menu du caissier :
 *   · Clients, Remise et Encaisser restaient en français jusqu'à la vente suivante (des pièces
 *     du kit, que le balayage des textes ne voit pas) ;
 *   · la page se retournait, pas le repère du rayon choisi : une pastille vide à l'autre bout ;
 *   · les pièces du kit gardaient l'ancien sens (flèches du clavier, interrupteurs). */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const ARABIC = /[\u0600-\u06ff]/, ends = [];
for (const [type, p] of [['boutique', 'bq'], ['maison', 'mz']]) {
  const shop = await openShop({ type, name: 'langue-' + type });
  try {
    await shop.S.run(`${type} : « ع » d’un doigt, tout l’écran suit, et le français revient`, async (t) => {
      const d = await shop.till(t, 'tablet');
      await d.hit('^Ouvrir la caisse$'); await d.keys('300'); await d.hit('.', { sel: '[data-w=commit]' }); await d.until(() => !document.querySelector('k-cash-count')); await sleep(700);
      const look = () => d.page.evaluate((x) => {
        const on = document.querySelector(`.${x}-cat.on`), track = on && on.closest('[data-kw-lens]'), lens = track && track.querySelector('.kw-lens');
        const at = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right)]; };
        return { dir: document.documentElement.dir, foot: [...document.querySelectorAll(`[data-${x}-tk-act]`)].map((b) => b.getAttribute('label')), rtl: document.querySelector('k-rail').hasAttribute('data-k-rtl'), on: on && at(on), lens: lens && at(lens) };
      }, p);
      const close = (a, b) => a && b && Math.abs(a[0] - b[0]) <= 3 && Math.abs(a[1] - b[1]) <= 3;
      const fr = await look();
      assert.ok(fr.foot.length >= 3 && fr.foot.some((l) => /^Encaisser/.test(l)), JSON.stringify(fr)); assert.ok(close(fr.lens, fr.on), 'le repère est sous le rayon choisi ' + JSON.stringify(fr));
      await d.hit('.', { sel: '[data-r=cashier]' }); await sleep(500); await d.hit('^ع$'); await sleep(1200);
      const ar = await look();
      assert.equal(ar.dir, 'rtl'); assert.ok(ar.rtl, 'le kit sait que la page est retournée');
      assert.ok(ar.foot.length === fr.foot.length && ar.foot.every((l) => ARABIC.test(l) && !/Encaisser|Remise|Client/.test(l)), 'tous les boutons du ticket en arabe : ' + JSON.stringify(ar.foot));
      assert.ok(close(ar.lens, ar.on), 'le repère a suivi le rayon choisi ' + JSON.stringify(ar));
      await d.hit('^FR$'); await sleep(1200); const back = await look();
      assert.deepEqual({ dir: back.dir, foot: back.foot, rtl: back.rtl }, { dir: 'ltr', foot: fr.foot, rtl: false }); assert.ok(close(back.lens, back.on), JSON.stringify(back));
      assert.deepEqual(d.errors.filter((e) => !/WebSocket/.test(e)), []);
    });
  } finally { await shop.stop(); }
  ends.push(await shop.S.finish({ exit: false }));
}
process.exit(ends.includes(1) ? 1 : Math.max(...ends));
