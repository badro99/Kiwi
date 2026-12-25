#!/usr/bin/env node
/* Ajouter une taille à un article, et la retrouver partout.
 *
 *   node tools/boutique-own-sizes-browser-test.mjs
 *
 * La promesse : « Tailles et couleurs : chaque déclinaison a son stock et son code. » Le 25 décembre 2026 :
 *   · la fiche d'une robe en 36 à 42 commençait par sept lignes vides, XXS à XXL ;
 *   · rien n'ajoutait un 44, un 3XL ou un « 6 ans » à un article qui existe ;
 *   · après « Enregistrer », l'historique du tableau de bord restait celui d'avant ;
 *   · une vente faite ailleurs refermait le champ où l'on tapait la taille.
 * Les règles d'ordre sont dans boutique-own-sizes-test.mjs. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const flat = (t) => String(t || '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const scan = async (d, code) => { for (const c of code) await d.page.keyboard.press(c, { delay: 1 }); await d.page.keyboard.press('Enter'); await d.until(() => !!document.querySelector('.kbs-row, .kbm')); await sleep(300); };
/* la fenêtre : ses tailles, « ? » quand elle n'existe pas encore, « +n » quand une quantité est tapée, « * » quand la ligne est marquée */
const rows = (d) => d.page.evaluate(() => [...document.querySelectorAll('.kbs-row')].map((r) => {
  const size = r.querySelector('.kbs-size'), colour = size.querySelector('small'), field = r.querySelector('.kbs-in');
  return size.childNodes[0].textContent.trim() + (colour ? '·' + colour.textContent : '') + (r.querySelector('.kbs-have') ? '' : '?') + (field && field.value ? '+' + field.value : '') + (r.classList.contains('is-at') ? '*' : '');
}).join(' '));
const addSize = async (d, text) => { await d.tap('[data-kbs-more]'); await d.page.keyboard.type(text, { delay: 30 }); await d.page.keyboard.press('Enter'); await sleep(300); };
const cursor = (d) => d.page.evaluate(() => document.activeElement.getAttribute('data-kbs-in'));
const variants = (shop, pid) => shop.catalogue().variants.filter((v) => v.productId === pid);
const saved = async (shop, pid, size) => { let v; for (let i = 0; i < 60 && !(v = variants(shop, pid).find((x) => x.size === size)); i++) await sleep(200); return v; };
const quiet = (d) => d.errors.filter((e) => !/WebSocket/.test(e));

const shop = await openShop({ type: 'boutique', name: 'tailles-a-soi' });
try {
  shop.sql("UPDATE merchant_config SET features = json_set(COALESCE(features, '{}'), '$.caisseInventoryAdmin', json('true')) WHERE merchant = ?", shop.merchant);
  const code = (id) => shop.catalogue().variants.find((v) => v.id === id).barcodes[0].code;
  let till = null;

  await shop.S.run('à la caisse : la robe en 36 à 42 reçoit un 44', async (t) => {
    const d = till = await shop.till(null, 'tablet'); t.watch(d.page);
    await d.hit('^Ouvrir la caisse$'); await d.keys('300'); await d.hit('.', { sel: '[data-w=commit]' }); await d.until(() => !document.querySelector('k-cash-count')); await sleep(700);
    await d.hit('.', { sel: '[data-id=inventaire]' }); await d.until(() => !!document.querySelector('#bqi-new')); await sleep(300);

    await scan(d, code('v_lina_bleu_40'));
    assert.equal(await rows(d), '36 38 40* 42', 'ses tailles à elle, celle qu’on vient de scanner marquée');

    t.step('scanner l’article suivant sans fermer');
    const title = () => d.page.evaluate(() => document.querySelector('.bqi-modh h3').textContent);
    await scan(d, code('v_nour_beige_M')); assert.deepEqual([await title(), /M·Beige\*/.test(await rows(d))], ['Abaya Nour', true]);
    await scan(d, code('v_lina_bleu_40')); assert.deepEqual([await title(), await rows(d)], ['Robe Lina', '36 38 40* 42']);

    t.step('deux tailles d’un coup, en minuscules');
    await addSize(d, '44, 3xl');
    assert.deepEqual([await rows(d), await cursor(d)], ['3XL? 36 38 40 42 44?', 'new:44'], 'chacune à sa place, le curseur dans la première');
    await d.page.keyboard.type('3', { delay: 40 }); await sleep(150);

    t.step('une quantité tapée : le scan ne l’emporte pas');
    await d.page.evaluate(() => document.activeElement.blur()); await scan(d, code('v_nour_beige_M'));
    assert.deepEqual([await title(), /Terminez la fenêtre ouverte avant de scanner/.test(flat(await d.text('#toast-stack')))], ['Robe Lina', true]);

    t.step('fermer et rouvrir : la saisie est là');
    await d.hit('^Fermer$'); await sleep(500); await scan(d, code('v_lina_bleu_40'));
    assert.equal(await rows(d), '3XL? 36 38 40* 42 44?+3');

    t.step('une taille déjà là ne se double pas');
    await addSize(d, ' 38 ');
    assert.deepEqual([await rows(d), await cursor(d)], ['3XL? 36 38 40* 42 44?+3', 'v_lina_bleu_38'], 'le curseur va dans sa case');

    t.step('enregistrer');
    await d.tap('[data-kbs-save]'); await sleep(500);
    assert.match(flat(await d.text('#toast-stack')), /Stock enregistré 3 pièces · 1 nouveau code-barres/);
    assert.equal(await rows(d), '36 38 40 42 44', 'le 3XL laissé vide n’est pas créé');
    const v = await saved(shop, 'p_lina', '44');
    assert.deepEqual([v.stock, v.colorId, v.barcodes.length], [3, 'bleu', 1], 'trois pièces, la couleur de la robe, un code');
    await addSize(d, '38'); await d.page.keyboard.type('2', { delay: 40 }); await d.tap('[data-kbs-save]'); await sleep(500);
    assert.match(flat(await d.text('#toast-stack')), /2 pièces(?! · \d)/, 'une réception sur une taille connue ne parle pas de code');

    t.step('à la vente');
    await d.hit('^Fermer$'); await sleep(500); await d.hit('^Vente$'); await sleep(500); await d.hit('.', { sel: '[data-bq-item=p_lina]' }); await sleep(500);
    assert.deepEqual(await d.page.$$eval('[data-bq-size]', (l) => l.map((e) => e.dataset.bqSize)), ['36', '38', '40', '42', '44']);
    await d.page.keyboard.press('Escape'); await sleep(400);
  });

  await shop.S.run('à la caisse : une taille de plus dans chaque couleur', async (t) => {
    const d = till; t.watch(d.page);
    await d.hit('.', { sel: '[data-id=inventaire]' }); await sleep(600); await scan(d, code('v_nour_beige_M'));
    assert.equal(await rows(d), 'S·Noir S·Beige M·Noir M·Beige* L·Noir');
    await addSize(d, 'xs');
    assert.equal(await rows(d), 'XS·Noir? XS·Beige? S·Noir S·Beige M·Noir M·Beige L·Noir');
    await d.page.focus('[data-kbs-in="new:beige:XS"]'); await d.page.keyboard.type('4', { delay: 40 }); await d.tap('[data-kbs-save]');
    const v = await saved(shop, 'p_nour', 'XS');
    assert.deepEqual([variants(shop, 'p_nour').filter((x) => x.size === 'XS').length, v.colorId, v.colorLabel, v.stock], [1, 'beige', 'Beige', 4]);
    await sleep(400); await d.hit('^Fermer$'); await sleep(500); await d.hit('^Vente$'); await sleep(500); await d.hit('.', { sel: '[data-bq-item=p_nour]' }); await sleep(500);
    assert.deepEqual(await d.page.$$eval('[data-bq-size]', (l) => l.map((e) => e.dataset.bqSize)), ['XS', 'S', 'M', 'L'], 'le XS passe devant');
    await d.page.keyboard.press('Escape');
    assert.deepEqual(quiet(d), []);
  });

  await shop.S.run('à la création : ce qui est déjà réparti reste quand on ajoute une taille', async (t) => {
    const d = till; t.watch(d.page);
    await d.hit('.', { sel: '[data-id=inventaire]' }); await sleep(600); await d.tap('#bqi-new');
    for (const [sel, value] of [['[data-bqx-name]', 'TEST KIWI Robe lin'], ['[data-bqi-price]', '450'], ['[data-bqi-cost]', '100'], ['[data-kbs-total]', '5']]) { await d.tap(sel); await d.page.keyboard.type(value, { delay: 20 }); }
    await d.tap('#bqi-n-save'); await d.until(() => !!document.querySelector('.kbs-row')); await sleep(300);
    assert.equal(await rows(d), 'XXS? XS? S? M? L? XL? XXL?', 'un article neuf propose les lettres');
    await d.page.evaluate(() => document.querySelector('[data-kbs-in="new:S"]').focus()); await d.page.keyboard.type('2', { delay: 40 });
    await addSize(d, '3xl');
    assert.deepEqual([await rows(d), await cursor(d)], ['XXS? XS? S?+2 M? L? XL? XXL? 3XL?', 'new:3XL']);
    await addSize(d, '38, 40');
    assert.equal(await rows(d), 'XXS? XS? S?+2 M? L? XL? XXL? 3XL? 38? 40?', 'les deux pièces en S sont toujours là');
    await d.page.keyboard.type('3', { delay: 40 }); await d.tap('[data-kbs-save]');
    const pid = () => (shop.catalogue().products.find((p) => p.name === 'TEST KIWI Robe lin') || {}).id;
    for (let i = 0; i < 60 && !(pid() && variants(shop, pid()).length); i++) await sleep(200);
    assert.deepEqual(variants(shop, pid()).map((v) => [v.size, v.stock]).sort(), [['38', 3], ['S', 2]], 'cinq pièces, deux tailles, rien d’autre');
    await d.hit('^Fermer$'); await sleep(400);
    assert.deepEqual(quiet(d), []);
  });

  await shop.S.run('au tableau de bord : l’historique suit, et une vente ailleurs ne coupe pas la saisie', async (t) => {
    const d = await shop.dashboard(t, 'desktop', { nav: 'inventory' }); await sleep(1500);
    await d.page.evaluate(() => window.Kiwi.handlers['bqx-open'](null, 'p_lina')); await d.until(() => !!document.querySelector('.bqx-pf-modal .kbs-row')); await sleep(400);
    assert.equal(await rows(d), '36 38 40 42 44');
    const history = () => d.page.evaluate(() => [...document.querySelectorAll('.bqx-pf-modal .mzs-hist tbody tr')].map((r) => r.innerText.replace(/\s+/g, ' ').trim()));
    const before = await history();
    assert.ok(before.some((l) => /^44 · Bleu .*\+3 0 → 3/.test(l)), 'la ligne faite à la caisse : ' + before[0]);
    await d.page.focus('[data-kbs-in="v_lina_bleu_36"]'); await d.page.keyboard.type('5', { delay: 40 }); await d.tap('[data-kbs-save]'); await sleep(700);
    const after = await history();
    assert.deepEqual([after.length, /^36 · Bleu .*\+5 2 → 7/.test(after[0])], [before.length + 1, true], 'sans rouvrir la fiche : ' + after[0]);

    t.step('le nom d’une taille en cours de frappe survit à une vente');
    await d.tap('[data-kbs-more]'); await d.page.keyboard.type('6 an', { delay: 30 });
    await d.page.evaluate(() => window.KiwiBoutiqueCatalog.adjustStock('v_lina_bleu_38', -1, 'ajust')); await sleep(600);
    assert.equal(await d.page.evaluate(() => document.activeElement.value), '6 an');
    await d.page.keyboard.type('s', { delay: 30 }); await d.page.keyboard.press('Enter'); await sleep(300);
    assert.equal(await rows(d), '36 38 40 42 44 6 ans?');
    assert.deepEqual(quiet(d), []);
  });
} finally { await shop.stop(); }
shop.S.finish();
