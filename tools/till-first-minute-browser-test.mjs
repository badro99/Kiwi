#!/usr/bin/env node
/* La première minute d'une caisse, sur les deux métiers (24 déc. 2026) :
 *   · l'accueil dit le métier de la personne qui a tapé son code, en toutes
 *     lettres : la caisse restaurant appelait tout le monde « Caissier », et le
 *     menu du caissier affichait la clé du serveur (« owner ») ;
 *   · chaque ligne de ce menu a son dessin (« Écran client » avait un carré vide) ;
 *   · changer la langue change AUSSI l'addition vide ;
 *   · une caisse neuve qui retrouve ses imprimantes le dit une fois, pas deux.
 * Vraies pages, vraies fonctions, faux commerces (tools/shop-world.mjs). */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const flat = (s) => String(s || '').replace(/[\s  ]+/g, ' ').trim();
/* Tout ce qui est à l'écran, composants compris. */
const screen = (d) => d.page.evaluate(() => {
  const out = [];
  (function walk(node) {
    for (const e of node.childNodes) {
      if (e.nodeType === 3) { if (e.data.trim() && e.parentElement?.getClientRects().length !== 0) out.push(e.data.trim()); continue; }
      if (e.nodeType !== 1 || /^(SCRIPT|STYLE|TEMPLATE)$/.test(e.tagName)) continue;
      if (e.shadowRoot) walk(e.shadowRoot);
      walk(e);
    }
  })(document.body);
  return out.join(' | ');
}).then(flat);
/* Les dessins de la feuille ouverte : combien, et combien de vides. */
const drawings = (d) => d.page.evaluate(() => {
  const out = [];
  (function walk(node) {
    for (const e of node.querySelectorAll('*')) {
      if (e.shadowRoot) walk(e.shadowRoot);
      if (e.matches('svg[data-i]') && e.closest('.r')) { const u = e.querySelector('use'), b = (u || e).getBBox(); out.push([e.dataset.i, Math.round(b.width) > 0]); }
    }
  })(document.querySelector('k-popover[open]'));
  return out;
});

const JOBS = { owner: 'Propriétaire', manager: 'Manager', cashier: 'Caissier' };
for (const type of ['restaurant', 'boutique']) {
  const shop = await openShop({ type, name: 'accueil-' + type });
  await shop.S.run(`${type} · qui ouvre, son menu, sa langue`, async (t) => {
    for (const who of ['owner', 'manager', 'cashier']) {
      const d = await shop.till(t, who === 'cashier' ? 'phone' : 'tablet', { who }), name = { owner: 'Nadia Test', manager: 'Karim Test', cashier: 'Sara Test' }[who];
      const hello = await d.page.evaluate(() => [...document.querySelectorAll('.clockin-role, .clockin-date, .clockin-foot')].filter((e) => e.getClientRects().length).map((e) => e.textContent.trim()));
      assert.equal(hello[0].split(' · ')[0], JOBS[who], 'l’accueil dit le métier de la personne');
      assert.match(hello[1], /^[A-Z]/, 'la date commence par une capitale');
      assert.ok(!hello[2] || !hello[0].toLowerCase().includes(hello[2].toLowerCase()), 'le nom du commerce n’est pas écrit deux fois');
      assert.ok(((await screen(d)).match(/Imprimantes de la boutique retrouvées/g) || []).length <= 1, 'les imprimantes retrouvées s’annoncent une fois');
      await d.hit('^Ouvrir la caisse$'); await d.keys('500'); await d.hit('.', { sel: '[data-w=commit]' }); await sleep(700);
      if (who === 'cashier') { assert.deepEqual(d.errors.filter((e) => !/WebSocket/.test(e)), []); continue; }   // au téléphone, le menu du caissier est dans Plus
      await d.hit(name + '$'); await d.until(() => !!document.querySelector('k-popover[open]'));
      const menu = await d.page.evaluate(() => document.querySelector('k-popover[open]').textContent.replace(/\s+/g, ' '));
      assert.ok(menu.includes(JOBS[who]), `le menu dit « ${JOBS[who]} » : ${menu}`); assert.doesNotMatch(menu, /\b(owner|manager|cashier)\b/);
      const art = await drawings(d);
      assert.ok(art.length >= 2, 'le menu a ses dessins'); assert.deepEqual(art.filter(([, drawn]) => !drawn), [], 'aucun carré vide');
      if (type === 'restaurant') {
        assert.match(await screen(d), /Aucun article/);
        await d.hit('^EN$', { after: 900 });
        const now = await screen(d);
        assert.match(now, /No items yet/, 'l’addition vide change de langue avec le reste'); assert.doesNotMatch(now, /Aucun article/);
      }
      assert.deepEqual(d.errors.filter((e) => !/WebSocket/.test(e)), []);
    }
  });
  await shop.stop();
  await shop.S.finish({ exit: false });
}
process.exit(process.exitCode || 0);
