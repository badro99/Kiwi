#!/usr/bin/env node
/* Compter une boutique à la douchette, faire valider, lire l'historique.
 *
 *   node tools/count-scan-browser-test.mjs
 *
 * La promesse : « À l'inventaire, vous comptez, Kiwi montre les écarts et le propriétaire valide. » Le 25 décembre
 * 2026, à la douchette, elle ne tenait pas :
 *   · le premier scan ouvrait la fiche de l'article DERRIÈRE la fenêtre de comptage, les suivants étaient refusés ;
 *   · scanné pendant qu'une quantité avait le curseur, le code s'écrivait dans la quantité ;
 *   · après un code inconnu, le suivant se collait à lui et plus rien ne se comptait ;
 *   · un comptage fait seulement au scan n'était pas gardé : un rechargement perdait tout ;
 *   · chaque pièce redessinait toutes les cartes (1 400 tailles dans une vraie boutique) ;
 *   · le propriétaire lisait « écart net 0 » quand une pièce manquait et qu'une autre était en trop. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const flat = (t) => String(t || '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const scan = async (d, code) => { for (const c of code) await d.page.keyboard.press(c, { delay: 1 }); await d.page.keyboard.press('Enter'); await sleep(500); };
const opened = async (d) => { await d.hit('^Ouvrir la caisse$'); await d.keys('300'); await d.hit('.', { sel: '[data-w=commit]' }); await d.until(() => !document.querySelector('k-cash-count')); await sleep(700); };
const toCount = async (d) => { await d.hit('.', { sel: '[data-id=inventaire]' }); await sleep(600); await d.hit('^Inventaire physique$'); await d.until(() => !!document.querySelector('#sk-modal.is-open .kcnt-card')); await sleep(300); };
const UNKNOWN = '9999999999994';
/* ce que la fenêtre dit : les quantités non vides, la première carte, et si autre chose s'est ouvert derrière */
const state = (d) => d.page.evaluate(() => {
  const box = document.getElementById('sk-modal-box');
  return {
    counted: Object.fromEntries([...box.querySelectorAll('[data-cnt-input]')].filter((e) => e.value !== '').map((e) => [e.dataset.cntInput.slice(4), e.value])),
    first: (box.querySelector('.kcnt-card [data-cnt-input]') || { dataset: {} }).dataset.cntInput?.slice(4), foot: (box.querySelector('.kcnt-prog-l b') || {}).textContent,
    behind: [...document.querySelectorAll('.modal-veil.is-open')].filter((e) => e.id !== 'sk-modal').length,
  };
});
const codeOf = (shop, id) => shop.catalogue().variants.find((v) => v.id === id).barcodes[0].code;
const stockOf = (shop, id) => { const c = shop.catalogue(), v = c.variants.find((x) => x.id === id), at = v.baseAt || v.stockAt || 0; return (v.base ?? v.stock) + (c.moves || []).filter((m) => m.vid === id && m.at >= at).reduce((n, m) => n + m.d, 0); };
const quiet = (d) => d.errors.filter((e) => !/WebSocket/.test(e));

const shop = await openShop({ type: 'boutique', name: 'comptage-douchette' });
try {
  let till = null, ref = '';
  const L38 = codeOf(shop, 'v_lina_bleu_38'), NOUR = codeOf(shop, 'v_nour_noir_S');

  await shop.S.run('au comptoir : chaque scan compte une pièce, où que soit le curseur', async (t) => {
    const d = till = await shop.till(null, 'tablet', { who: 'cashier' }); t.watch(d.page); await opened(d);
    /* Une taille à zéro, vendue « quand même » : le stock passe à −1. */
    await d.hit('.', { sel: '[data-bq-item=p_lina]' }); await d.hit('.', { sel: '[data-bq-size="42"]' }); await d.hit('.', { sel: '#bq-sheet-add' }); await d.hit('.', { sel: '#bq-sheet-add' }); await sleep(400);
    await d.hit('^Encaisser'); await d.hit('.', { sel: '[data-bq-m=especes]' }); await d.hit('.', { sel: '#bq-cash-ok' });
    for (let i = 0; i < 50 && stockOf(shop, 'v_lina_bleu_42') !== -1; i++) await sleep(200);
    assert.equal(stockOf(shop, 'v_lina_bleu_42'), -1); await sleep(900);

    await toCount(d);
    t.step('rien n’a le curseur');
    await scan(d, L38);
    let s = await state(d);
    assert.deepEqual([s.counted, s.first, s.behind], [{ lina_bleu_38: '1' }, 'lina_bleu_38', 0], 'une pièce comptée, sa carte en tête, aucune fiche ouverte derrière');

    t.step('une quantité a le curseur');
    await d.page.evaluate(() => document.querySelector('[data-cnt-input="v_v_lina_bleu_42"]').focus()); await d.page.keyboard.type('5', { delay: 120 }); await sleep(300);
    await scan(d, L38); s = await state(d);
    assert.deepEqual(s.counted, { lina_bleu_38: '2', lina_bleu_42: '5' }, 'la quantité garde son 5, le code n’y entre pas');

    t.step('un code inconnu');
    await scan(d, UNKNOWN); assert.match(flat(await d.text('#toast-stack')), /Code inconnu : 9999999999994/);
    await d.tap('#pos-cnt-search-input'); await scan(d, UNKNOWN); await scan(d, L38); s = await state(d);
    assert.deepEqual([s.counted, s.behind], [{ lina_bleu_38: '3', lina_bleu_42: '5' }, 0], 'le scan d’après compte, même depuis la recherche');

    t.step('la même chose tapée à la main, sans douchette');
    await d.tap('#pos-cnt-search-input'); await d.page.keyboard.type(UNKNOWN, { delay: 90 }); await d.page.keyboard.press('Enter'); await sleep(300);
    await d.page.keyboard.type(NOUR, { delay: 90 }); await d.page.keyboard.press('Enter'); await sleep(500); s = await state(d);
    assert.equal(s.counted.nour_noir_S, '1', 'le code tapé ensuite remplace l’inconnu au lieu de s’y coller');
    assert.equal(await d.page.evaluate(() => document.activeElement.id), 'pos-cnt-search-input', 'et le curseur reste dans la recherche');

    t.step('toucher + ne redessine que sa carte');
    await d.page.evaluate(() => { document.querySelectorAll('.kcnt-card').forEach((c) => { c.dataset.mine = '1'; }); });
    for (let i = 0; i < 2; i++) await d.tap('[data-cnt-step="v_v_nour_noir_S"][data-step="1"]', { nth: 1 });
    s = await state(d);
    assert.equal(s.counted.nour_noir_S, '3'); assert.equal(s.foot, '3 / 15 comptés');
    assert.equal(await d.page.evaluate(() => document.querySelectorAll('.kcnt-card:not([data-mine])').length), 0, 'aucune carte refaite');

    t.step('la page se recharge : un comptage au scan est gardé');
    await scan(d, L38); await d.page.reload({ waitUntil: 'domcontentloaded' }); await d.code('cashier'); await d.ready(); await sleep(600);
    await toCount(d); s = await state(d);
    assert.deepEqual(s.counted, { nour_noir_S: '3', lina_bleu_38: '4', lina_bleu_42: '5' });
  });

  await shop.S.run('le récapitulatif montre les écarts d’abord, et la caisse donne une référence courte', async (t) => {
    const d = till; t.watch(d.page);
    await d.tap('#pos-cnt-review-btn'); await sleep(300);
    assert.deepEqual(await d.page.$$eval('.kcnt-rv', (l) => l.map((e) => [e.querySelector('.kcnt-chip').textContent, e.querySelector('.kcnt-qty').textContent.replace(/\s/g, ''), e.classList.contains('has-gap')].join(' '))),
      ['Bleu · 38 4pièces true', 'Bleu · 42 5pièces true', 'Noir · S 3pièces false']);
    await scan(d, L38); assert.match(flat(await d.text('#toast-stack')), /Revenez au comptage/, 'un scan ici ne change rien, et le dit');
    await d.page.select('[data-cnt-reason="v_v_lina_bleu_38"]', 'vol');
    await d.tap('#pos-cnt-submit-btn'); await d.until(() => !!document.querySelector('.kcnt-done')); const done = flat(await d.text('#sk-modal-box'));
    ref = (/référence ([0-9A-Z]{6})\b/.exec(done) || [])[1]; assert.ok(ref, done); assert.ok(!/count:/.test(done), 'jamais l’identifiant brut');
    assert.ok(shop.sql('SELECT id FROM inventory_counts')[0].id.toUpperCase().endsWith(ref));
    await d.tap('#pos-cnt-finish-btn'); await sleep(400);
    await scan(d, L38); assert.ok(await d.see('#bq-inv-veil.is-open'), 'la fenêtre fermée, la douchette ouvre de nouveau la fiche de l’article'); await d.hit('^Fermer$');
    assert.equal(stockOf(shop, 'v_lina_bleu_38'), 6, 'rien n’a bougé avant l’accord du propriétaire'); assert.deepEqual(quiet(d), []);
  });

  await shop.S.run('le propriétaire lit ce qui manque et ce qui est en trop, valide, et la ligne dit qui', async (t) => {
    const d = await shop.dashboard(t, 'desktop', { nav: 'inventory' });
    await d.until(() => /inventaire/i.test((document.getElementById('bqx-counts') || {}).innerText || ''));
    assert.match(flat(await d.text('#bqx-counts')), /Sara Test .*3 articles comptés · il manque 2 pièces · 6 pièces en trop · à valider/);
    await d.hit('^Examiner$'); await d.until(() => !!document.getElementById('st-cnt-approve-btn'));
    const seen = flat(await d.page.evaluate(() => document.getElementById('st-cnt-approve-btn').closest('[role=dialog], .modal, .modal-backdrop').innerText));
    assert.match(seen, /Inventaire du \d\d\/\d\d\/\d{4}/); assert.ok(seen.includes(`Réf. ${ref}`), 'la référence que la caisse a donnée'); assert.ok(!/count:/.test(seen));
    assert.match(seen, /Bleu · 38 .*6 pièces 4 pièces -?−?2 pièces/); assert.match(seen, /Volé/);
    await d.tap('#st-cnt-approve-btn');
    for (let i = 0; i < 60 && stockOf(shop, 'v_lina_bleu_42') !== 5; i++) await sleep(200);
    assert.deepEqual(['v_lina_bleu_38', 'v_lina_bleu_42', 'v_nour_noir_S'].map((id) => stockOf(shop, id)), [4, 5, 3], 'le stock est exactement ce qui a été compté');
    await d.page.evaluate(() => window.Kiwi.handlers['nav-stock-movements']()); await d.until(() => /Comptage/.test(document.body.innerText)); await sleep(600);
    const lines = flat(await d.page.evaluate(() => document.body.innerText)); t.step('lignes : ' + (lines.match(/.{0,60}Comptage.{0,120}/g) || []).slice(0, 4).join(' ¶ '));
    assert.match(lines, /Sara Test/); assert.deepEqual(quiet(d), []);
  });

  await shop.S.run('des pièces reçues au comptoir : une ligne datée, avec son auteur, sur les deux écrans', async (t) => {
    const d = till; t.watch(d.page);
    await d.hit('^Reprendre le stock$'); await sleep(600); await scan(d, L38); await d.write('#bqx-rqty', '2'); await d.hit('^Ajouter au stock$'); await sleep(500); await d.hit('^Terminer la reprise$');
    for (let i = 0; i < 60 && stockOf(shop, 'v_lina_bleu_38') !== 6; i++) await sleep(200);
    assert.equal(stockOf(shop, 'v_lina_bleu_38'), 6);
    await d.hit('^Mouvements de stock$'); await sleep(500); await d.hit('^Historique'); await sleep(900);
    const here = flat(await d.page.evaluate(() => document.body.innerText)); t.step('caisse : ' + here.slice(-600));
    assert.match(here, /Sara Test/); assert.deepEqual(quiet(d), []);
  });
} finally { await shop.stop(); }

const home = await openShop({ type: 'maison', name: 'comptage-douchette-maison' });
try {
  await home.S.run('à la maison : même fenêtre, même douchette', async (t) => {
    const d = await home.till(t, 'tablet'); await opened(d); await toCount(d);
    await scan(d, codeOf(home, 'v_lina_bleu_38')); await scan(d, codeOf(home, 'v_lina_bleu_38')); const s = await state(d);
    assert.deepEqual([s.counted, s.behind], [{ lina_bleu_38: '2' }, 0]); assert.deepEqual(quiet(d), []);
  });
} finally { await home.stop(); }
const ends = [await shop.S.finish({ exit: false }), await home.S.finish({ exit: false })];
process.exit(ends.includes(1) ? 1 : Math.max(...ends));
