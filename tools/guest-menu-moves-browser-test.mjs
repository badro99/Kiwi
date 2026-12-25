#!/usr/bin/env node
/* La carte bouge pendant qu'un client est en train de choisir, sur un vrai téléphone :
 * un plat s'épuise, un prix monte, un supplément disparaît, la cuisine ferme.
 *
 *   node tools/guest-menu-moves-browser-test.mjs
 *
 * Les défauts du 25 décembre 2026 :
 *   · la page relue revenait sur « Tout », loin de ce que le client lisait ;
 *   · un plat épuisé restait au panier, et chaque envoi échouait avec le même message bref :
 *     la page le cherchait, pour l'enlever, dans une carte qui ne le contenait plus ;
 *   · un prix monté pendant le repas était facturé sans avoir jamais été montré ;
 *   · « Ajouter » grisé avalait l'appui : le choix manquant, plus haut dans la fiche, n'était pas dit ;
 *   · commander après la fermeture disait « fermé » en passant, le bouton restait vert ;
 *   · la confirmation écrivait « 1× Kefta · 1× Kefta », sans les choix ni le total. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const shop = await openShop({ type: 'restaurant', name: 'carte-qui-bouge' });
const flat = (t) => String(t || '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const orders = () => shop.sql('SELECT COUNT(*) n FROM orders')[0].n;
const lastTotal = () => shop.sql('SELECT total FROM orders ORDER BY created_ts DESC, number DESC LIMIT 1')[0].total;
/* Le patron publie une carte modifiée. */
const publish = (change) => {
  const row = shop.sql('SELECT data, updated_ts FROM menus WHERE merchant = ?', shop.merchant)[0], menu = JSON.parse(row.data);
  change(menu, (id) => menu.items.find((it) => it.id === id));
  shop.sql('UPDATE menus SET data = ?, updated_ts = ? WHERE merchant = ?', JSON.stringify(menu), Math.max(Date.now(), row.updated_ts + 1), shop.merchant);
};
const openPhone = async (t, query, follows = true) => {
  const d = await shop.device(t, 'phone', 'fr');
  /* La page relit la carte toutes les 15 s ; ici chaque seconde, ou jamais pour jouer l'envoi « juste avant ». */
  await d.page.evaluateOnNewDocument((ms) => { const every = window.setInterval; window.setInterval = (f, wait, ...a) => every(f, wait === 15000 ? ms : wait, ...a); }, follows ? 1000 : 9e6);
  // coverage: surface=orderpro locale=fr viewport=phone
  await d.page.goto(`${shop.base}/order?s=${shop.merchant}${query}`, { waitUntil: 'domcontentloaded' });
  await d.until(() => document.querySelector('#screen-menu.is-active [data-add]')); await sleep(3300);
  await d.page.evaluate(() => { window.__said = []; const box = document.querySelector('#toast-text'); new MutationObserver(() => window.__said.push(box.textContent)).observe(box, { childList: true, characterData: true, subtree: true }); });
  d.said = async () => flat((await d.page.evaluate(() => window.__said.splice(0))).join(' | '));
  d.grand = async () => flat(await d.text('#cart-grand'));
  d.add = async (id) => { await d.page.evaluate((i) => document.querySelector(`[data-add=${i}]`).scrollIntoView({ block: 'center' }), id); await sleep(350); await d.tap(`[data-add=${id}]`); await sleep(350); };
  d.pick = (...names) => d.page.evaluate((ns) => ns.forEach((n) => [...document.querySelectorAll('#custom-sheet .option-chip')].find((c) => c.innerText.includes(n)).click()), names);
  d.picked = () => d.page.evaluate(() => [...document.querySelectorAll('#custom-sheet.is-open .option-chip.is-active')].map((c) => c.innerText.split('+')[0].trim()));
  d.basket = async () => { await d.tap('#cart-pill'); await d.until(() => document.querySelector('#cart-sheet.is-open')); await sleep(400); };
  return d;
};

try {
  await shop.S.run('un plat s’épuise : le client reste sur son onglet, le plat sort du panier et le panier dit lequel', async (t) => {
    const d = await openPhone(t, '&t=5');
    await d.page.evaluate(() => [...document.querySelectorAll('.menu-tab')].find((x) => /Boissons/.test(x.innerText)).click()); await sleep(400);
    await d.add('b_eau'); await d.add('b_the'); assert.equal(await d.grand(), '25 MAD');
    publish((m, it) => { it('b_eau').avail = false; });
    assert.ok(await d.until(() => !document.querySelector('[data-add=b_eau]')), 'le plat quitte la carte ouverte');
    assert.match(flat(await d.text('.menu-tab.is-active')), /Boissons/, 'on ne renvoie pas le client sur « Tout »');
    await d.basket();
    assert.match(flat(await d.text('#cart-items')), /^Thé menthe/); assert.equal(await d.grand(), '15 MAD');
    assert.equal(flat(await d.text('#cart-lost')), 'Plus disponible : Eau minérale', 'écrit dans le panier, pas seulement en passant');
    const n = orders(); await d.tap('#send-btn');
    assert.ok(await d.until(() => document.querySelector('#screen-success.is-active')), 'et l’envoi passe du premier coup');
    assert.equal(orders(), n + 1); assert.equal(await d.see('#cart-lost'), false, 'la phrase part avec la commande');
    assert.match(flat(await d.text('#success-items')), /^1× Thé menthe Total 15 MAD$/);
    publish((m, it) => { it('b_eau').avail = true; });
  });

  await shop.S.run('le choix manquant est montré ; un supplément retiré rouvre la fiche avec le reste gardé', async (t) => {
    publish((m, it) => {
      m.opts = [{ id: 'og_cuisson', name: 'Cuisson', kind: 'one', required: true, choices: [{ id: 'cu_1', name: 'Saignante', price: 0 }, { id: 'cu_2', name: 'À point', price: 0 }] },
        { id: 'og_sup', name: 'Suppléments', kind: 'many', required: false, choices: [{ id: 'su_1', name: 'Fromage', price: 10 }, { id: 'su_2', name: 'Œuf', price: 5 }] }];
      it('p_kefta').opts = ['og_cuisson', 'og_sup'];
    });
    const d = await openPhone(t, '&t=6', false);
    await d.add('p_kefta'); await d.tap('#custom-add-btn'); await sleep(300);
    assert.match(await d.said(), /Choisissez une option pour « Cuisson »/, 'le bouton gris répond');
    assert.ok(await d.see('#custom-sheet .option-group.is-invalid')); assert.equal(await d.grand(), '0 MAD');
    await d.pick('À point', 'Fromage'); await d.tap('#custom-add-btn'); await sleep(400); await d.basket(); assert.equal(await d.grand(), '78 MAD');
    publish((m) => { m.opts[1].choices.shift(); });
    const n = orders(); await d.tap('#send-btn');
    assert.ok(await d.until(() => document.querySelector('#custom-sheet.is-open')), 'la fiche se rouvre'); await sleep(300);
    assert.equal(orders(), n, 'rien n’est parti'); assert.deepEqual(await d.picked(), ['À point'], 'ce qui existe encore reste choisi');
    assert.match(await d.said(), /Options à rechoisir pour Kefta grillée/);
    await d.pick('Œuf'); await d.tap('#custom-add-btn'); await sleep(400); assert.equal(await d.grand(), '73 MAD');
    await d.tap('#send-btn'); assert.ok(await d.until(() => document.querySelector('#screen-success.is-active')));
    assert.match(flat(await d.text('#success-items')), /^1× Kefta grillée À point · œuf Total 73 MAD$/i, 'la confirmation dit les choix et le total');
    assert.equal(lastTotal(), 73);
  });

  await shop.S.run('un prix monte : la page ouverte le dit ; à la dernière seconde, rien n’est facturé avant d’être lu', async (t) => {
    const d = await openPhone(t, '&t=7'), late = await openPhone(t, '&t=8', false);
    for (const p of [d, late]) { await p.add('p_tajine'); await p.basket(); assert.equal(await p.grand(), '72,50 MAD'); await p.said(); }
    publish((m, it) => { it('p_tajine').price = 80; });
    assert.ok(await d.until(() => /80/.test(document.querySelector('#cart-grand').textContent)), 'le panier ouvert prend le nouveau prix');
    assert.match(await d.said(), /Nouveau prix : Tajine poulet · 80 MAD/);
    const n = orders(); await late.tap('#send-btn');
    assert.ok(await late.until(() => /80/.test(document.querySelector('#cart-grand').textContent)));
    assert.match(await late.said(), /le total est maintenant de 80 MAD/); assert.equal(orders(), n, 'rien n’est parti au nouveau prix sans accord');
    await sleep(300); await late.tap('#send-btn'); assert.ok(await late.until(() => document.querySelector('#screen-success.is-active')), 'le même geste, une fois le prix lu, envoie');
    assert.deepEqual([orders(), lastTotal()], [n + 1, 80]);
  });

  await shop.S.run('la cuisine ferme pendant que le client choisit : la page le dit, et quand elle rouvre', async (t) => {
    const d = await openPhone(t, '&t=9', false);
    await d.add('b_the'); await d.basket();
    const week = {}; for (const day of ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']) week[day] = { open: false, periods: [] };
    const day = new Date(Date.now() + 36 * 36e5).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }).toLowerCase(); week[day] = { open: true, periods: [{ from: '12:00', to: '15:00' }] };
    publish((m) => { m.hours = { v: 1, week, exceptions: [], overrides: [], updatedAt: Date.now() }; });
    const n = orders(); await d.tap('#send-btn');
    assert.ok(await d.until(() => document.querySelector('#send-btn').disabled && document.querySelector('#kh-closed-cart')), 'le bouton se grise au refus');
    assert.match(flat(await d.text('#kh-closed-cart')), /Fermé .*12:00/, 'et dit quand la cuisine rouvre'); assert.equal(orders(), n);
  });
} finally { await shop.stop(); }
shop.S.finish();
