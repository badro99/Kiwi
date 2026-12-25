#!/usr/bin/env node
/* La fiche d'une vente, jouée entre une vraie caisse et un vrai tableau de bord.
 *
 *   node tools/sale-sheet-browser-test.mjs
 *
 * Les défauts du 25 décembre 2026 :
 *   · toucher une vente de boutique montrait la fiche de la démo (table, couverts, cuisine) et son
 *     « Annuler » ne changeait que l'écran : la vente restait dans les livres ;
 *   · annuler ou rembourser une vente payée par avoir ou carte cadeau gardait l'argent du client :
 *     la caisse note l'avoir sous le numéro de SA vente, le serveur le cherchait sous le sien ;
 *   · la caisse gardait l'ancien solde d'une carte rendue depuis le tableau de bord. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const flat = (t) => String(t || '').replace(/[\u2066\u2069]/g, '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const scan = async (d, code) => { for (const c of code) await d.page.keyboard.press(c, { delay: 1 }); await d.page.keyboard.press('Enter'); await sleep(900); };
const opened = async (d) => { await d.hit('^Ouvrir la caisse$'); await d.keys('300'); await d.hit('.', { sel: '[data-w=commit]' }); await d.until(() => !document.querySelector('k-cash-count')); await sleep(700); };
const add = async (d, id) => { await d.hit('.', { sel: `[data-bq-item=${id}]` }); await sleep(400); if (await d.see('#bq-sheet-add')) await d.hit('.', { sel: '#bq-sheet-add' }); await sleep(400); };
const cash = async (d, id) => { await add(d, id); await d.hit('^Encaisser'); await d.hit('.', { sel: '[data-bq-m=especes]' }); await d.hit('.', { sel: '#bq-cash-ok' }); await sleep(1800); };
const byCard = async (d, id, code) => { await add(d, id); await d.hit('^Encaisser'); await d.hit('.', { sel: '[data-bq-m=avoir]' }); await sleep(500); await scan(d, code); await sleep(2000); };
const until = async (read, want, ms = 12000) => { let v; for (let i = 0; i < ms / 200; i++) { v = read(); if (v === want) return v; await sleep(200); } return v; };
const sheet = async (d) => flat(await d.text('.kiwi-drawer'));

const shop = await openShop({ type: 'boutique', name: 'fiche-vente' });
const balance = () => shop.sql('SELECT balance_cents b FROM store_credits')[0]?.b;
const live = () => ({ ...shop.sql('SELECT count(*) n, COALESCE(sum(amount_cents),0) c FROM sales WHERE void_ts IS NULL')[0] });
const errors = (d) => d.errors.filter((e) => !/WebSocket/.test(e));
try {
  let till = null, code = '';

  await shop.S.run('annuler une vente depuis l’accueil : deux touchers, elle sort des livres', async (t) => {
    const d = till = await shop.till(null, 'tablet', { printer: true }); t.watch(d.page); await opened(d);
    await cash(d, 'p_foulard'); await cash(d, 'p_ceinture');
    const o = await shop.dashboard(t, 'desktop', { nav: 'accueil' }); await sleep(2500);
    const boxes = []; o.page.on('dialog', (x) => { boxes.push(x.message()); x.accept().catch(() => {}); });
    await o.hit('Foulard soie', { sel: '.feed-row' }); await sleep(900);
    const said = await sheet(o);
    assert.match(said, /149,50 ?MAD.*Encaissée.*Encaissé par.*Foulard soie.*Espèces 149,50 MAD/i);
    assert.doesNotMatch(said, /couverts|cuisine|Table/i, 'rien d’inventé');
    await o.hit('.', { sel: '[data-ksh-cancel]' }); await sleep(300);
    assert.match(await sheet(o), /Annuler cette vente \?.*Rendez la somme en espèces/); assert.equal(live().n, 2, 'un seul toucher n’annule rien');
    await o.hit('.', { sel: '[data-ksh-yes]' }); await sleep(1800);
    assert.deepEqual(live(), { n: 1, c: 12000 }, 'il ne reste que la ceinture');
    assert.doesNotMatch(flat(await o.text('.feed-list, .feed')), /Foulard soie/, 'la rangée est partie');
    assert.deepEqual(boxes, [], 'aucune boîte du navigateur'); assert.deepEqual(errors(o), []);
  });

  await shop.S.run('une vente payée par carte cadeau, annulée : la carte retrouve son argent, la caisse le voit', async (t) => {
    const d = till; t.watch(d.page);
    await d.hit('^Plus$'); await sleep(900); await d.hit('^Carte cadeau$'); await sleep(900); await d.hit('^200 MAD$'); await sleep(300); await d.hit('.', { sel: '[data-gc-method=cash]' }); await sleep(300);
    await d.hit('^Vendre la carte'); await sleep(2500); await d.hit('^Terminé$'); await sleep(700);
    code = shop.sql('SELECT code FROM store_credits')[0].code; assert.equal(balance(), 20000);
    await d.hit('^Vente$').catch(() => {}); await sleep(500);
    await byCard(d, 'p_foulard', code); assert.equal(await until(balance, 5050), 5050, '149,50 pris sur la carte');

    const o = await shop.dashboard(t, 'desktop', { nav: 'accueil' }); await sleep(2500);
    await o.hit('Carte cadeau CC-', { sel: '.feed-row' }); await sleep(900); await o.hit('.', { sel: '[data-ksh-cancel]' }); await sleep(300); await o.hit('.', { sel: '[data-ksh-yes]' }); await sleep(1500);
    assert.match(await sheet(o), /Cette carte cadeau a déjà servi/, 'la vente d’une carte entamée ne s’annule pas'); assert.ok(!(await o.see('[data-ksh-cancel]')), 'et ne se repropose pas');
    await o.hit('^Fermer$'); await sleep(700);

    await o.hit('Foulard soie', { sel: '.feed-row' }); await sleep(900); await o.hit('.', { sel: '[data-ksh-cancel]' }); await sleep(300);
    assert.match(await sheet(o), /L’avoir revient au client/); await o.hit('.', { sel: '[data-ksh-yes]' });
    assert.equal(await until(balance, 20000), 20000, 'la carte retrouve ses 200 MAD');
    await byCard(d, 'p_ceinture', code);
    assert.equal(await until(balance, 8000), 8000, 'aussitôt réutilisée à la caisse, avec le bon solde : 200 − 120');
    assert.ok(!(await d.see('#bq-pay-veil.is-open')), 'la vente est finie, rien d’autre à payer'); assert.deepEqual(errors(d), []);
  });

  await shop.S.run('depuis Ventes, au clavier : Entrée ouvre la fiche, Échap la ferme', async (t) => {
    const o = await shop.dashboard(t, 'desktop', { nav: 'transactions' }); await sleep(2500);
    const row = '.rtx-products[data-sale]';
    assert.equal(await o.page.evaluate((s) => { const r = document.querySelector(s); r.focus(); return document.activeElement === r; }, row), true, 'la rangée prend le focus');
    await o.page.keyboard.press('Enter'); await sleep(900); assert.match(await sheet(o), /Annuler la vente.*Envoyer le reçu.*Fermer/);
    await o.page.keyboard.press('Escape'); await sleep(700); assert.ok(!(await o.see('[data-sale-sheet]')), 'fermée'); assert.deepEqual(errors(o), []);
  });

  await shop.S.run('au téléphone : tout tient dans l’écran, les boutons se touchent', async (t) => {
    const o = await shop.dashboard(t, 'phone', { nav: 'accueil' }); await sleep(2500);
    await o.hit('Ceinture', { sel: '.feed-row' }); await sleep(1000); await o.hit('.', { sel: '[data-ksh-cancel]' }); await sleep(400);
    const m = await o.page.evaluate(() => { const box = document.querySelector('.kiwi-drawer'), r = box.getBoundingClientRect(); return { left: r.left, right: r.right - innerWidth, bottom: r.bottom - innerHeight, wide: box.scrollWidth - box.clientWidth, small: [...box.querySelectorAll('.kiwi-drawer-foot button')].filter((b) => b.getBoundingClientRect().height < 44).length }; });
    assert.ok(m.left >= 0 && m.right <= 0.5 && m.bottom <= 0.5 && m.wide <= 0, JSON.stringify(m)); assert.equal(m.small, 0, 'des boutons d’au moins 44 px');
    await o.hit('.', { sel: '[data-ksh-keep]' }); assert.ok(await o.see('[data-ksh-cancel]')); assert.deepEqual(errors(o), []);
  });
} finally { await shop.stop(); }
await shop.S.finish();
