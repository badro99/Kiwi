#!/usr/bin/env node
/* La douchette au comptoir, jouée sur deux vraies caisses : une boutique, une maison.
 *
 *   node tools/till-scan-browser-test.mjs
 *
 * Les défauts du 25 décembre 2026 :
 *   · un code inconnu scanné pendant une vente emmenait la caisse dans l'inventaire ; une fois
 *     rattaché, l'article n'arrivait jamais sur le ticket et la cliente attendait ;
 *   · à la maison, la fenêtre proposait déjà le premier article du catalogue : un « Enregistrer »
 *     trop rapide posait le code du vase sur le plaid ;
 *   · « Scannez le bon » disait la fenêtre de paiement, et le scan était refusé avec une coche
 *     verte (« Terminez la fenêtre ouverte avant de scanner ») ;
 *   · depuis l'écran de vente, un bon d'avoir scanné passait pour un article inconnu ;
 *   · un mot de la caisse (« enregistré », « refusé ») se posait sur les boutons de la fenêtre ouverte. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const flat = (t) => String(t || '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
/* la douchette : le code très vite, puis Entrée */
const scan = async (d, code) => { for (const c of code) await d.page.keyboard.press(c, { delay: 1 }); await d.page.keyboard.press('Enter'); await sleep(900); };
const opened = async (d) => { await d.hit('^Ouvrir la caisse$'); await d.keys('300'); await d.hit('.', { sel: '[data-w=commit]' }); await d.until(() => !document.querySelector('k-cash-count')); await sleep(700); };
const total = (d) => d.page.evaluate(() => ((document.querySelector('#bq-validate, #mz-validate') || {}).innerText || '').replace(/[\s\u00a0\u202f]+/g, ' ').trim());
const said = async (d) => flat(await d.text('#toast-stack'));
/* une taille seule ou plusieurs : la fiche s'ouvre quand il faut choisir */
const add = async (d, p, id) => { await d.hit('.', { sel: `[data-${p}-item=${id}]` }); await sleep(400); if (await d.see(`#${p}-sheet-add`)) await d.hit('.', { sel: `#${p}-sheet-add` }); await sleep(400); };
const view = (d, p) => d.page.evaluate((x) => { const e = [...document.querySelectorAll(`[data-${x}-panel]`)].find((n) => n.getClientRects().length); return e ? e.getAttribute(`data-${x}-panel`) : ''; }, p);
const choose = (d, sel, word) => d.page.evaluate((s, w) => { const e = document.querySelector(s), o = [...e.options].find((x) => x.text.includes(w)); if (!o) throw new Error('« ' + w + ' » absent de ' + s); e.value = o.value; e.dispatchEvent(new Event('change', { bubbles: true })); }, sel, word);

const NEW_CODE = '6111234567890';

const shop = await openShop({ type: 'boutique', name: 'douchette' });
try {
  let till = null;
  await shop.S.run('un code inconnu scanné pendant une vente : rattaché, l’article part sur le ticket', async (t) => {
    const d = till = await shop.till(null, 'tablet', { printer: true }); t.watch(d.page); await opened(d);
    await add(d, 'bq', 'p_ceinture'); assert.match(await total(d), /120/);
    await scan(d, NEW_CODE);
    assert.ok(await d.see('#bqi-or-save'), 'la fenêtre « Code existant » s’ouvre'); assert.equal(await view(d, 'bq'), 'vente', 'la caisse reste sur la vente');
    assert.equal(await d.page.evaluate(() => document.querySelector('#bqi-or-prod').value), '', 'aucun article choisi d’avance');
    await choose(d, '#bqi-or-prod', 'Foulard'); await sleep(200); await choose(d, '#bqi-or-var', 'TU'); await d.tap('#bqi-or-save'); await sleep(900);
    assert.match(await total(d), /269[,.]50/, 'le foulard est sur le ticket');
    await scan(d, NEW_CODE); assert.match(await total(d), /419/, 'le même code, sans question cette fois');
    await d.hit('^Encaisser'); await d.hit('.', { sel: '[data-bq-m=especes]' }); await d.hit('.', { sel: '#bq-cash-ok' }); await sleep(1800);
    assert.equal(shop.sql('SELECT amount_cents c FROM sales')[0].c, 41900);
  });

  await shop.S.run('le bon d’avoir se scanne : dans la fenêtre de paiement, puis depuis la vente', async (t) => {
    const d = till; t.watch(d.page);
    /* un avoir de 690, donné comme en vrai : une abaya rendue par une cliente de passage */
    await add(d, 'bq', 'p_nour'); await d.hit('^Encaisser'); await d.hit('.', { sel: '[data-bq-m=especes]' }); await d.hit('.', { sel: '#bq-cash-ok' }); await sleep(1800);
    const ref = shop.sql('SELECT ref FROM sales WHERE amount_cents = 69000')[0].ref;
    await d.hit('^Échanges'); await sleep(700); await d.hit('.', { sel: `[data-bq-pick="${ref}:0"]` }); await sleep(500); await d.hit('^Taille$'); await sleep(300); await d.hit('^Émettre un avoir'); await sleep(1200);
    await d.page.focus('#bq-cl-q'); await d.type('0612345678'); await sleep(600); await d.hit('^Nouvelle cliente'); await sleep(500);
    await d.page.focus('#bq-cl-name'); await d.type('Cliente TEST'); await d.hit('^Créer la fiche$');
    const left = () => shop.sql('SELECT code, balance_cents b FROM store_credits')[0];
    for (let i = 0; i < 40 && !left(); i++) await sleep(200);
    assert.equal(left().b, 69000); const code = left().code;
    await d.page.evaluate(() => document.querySelector('#bq-avoir-veil.is-open [data-bq-close]')?.click()); await sleep(600); await d.hit('^Vente$'); await sleep(500);

    /* 1. la fenêtre dit « Scannez le bon », sans toucher le champ */
    await add(d, 'bq', 'p_ceinture'); await d.hit('^Encaisser'); await d.hit('.', { sel: '[data-bq-m=avoir]' }); await sleep(500);
    await d.page.evaluate(() => document.activeElement && document.activeElement.blur());
    await scan(d, code); for (let i = 0; i < 30 && left().b !== 57000; i++) await sleep(200);
    assert.equal(left().b, 57000, '120 pris sur le bon'); await sleep(1200);
    assert.ok(!(await d.see('#bq-pay-veil.is-open')), 'la vente est finie, rien d’autre à toucher');

    /* 2. depuis la vente : le paiement s'ouvre, le bon déjà déduit */
    await add(d, 'bq', 'p_nour'); await scan(d, code); await sleep(1200);
    assert.ok(await d.see('#bq-pay-veil.is-open'), 'l’encaissement s’ouvre'); const pay = flat(await d.text('#bq-pay-veil'));
    assert.match(pay, /570 MAD/, 'le reste du bon est déduit'); assert.match(pay, /Espèces .*120 MAD/, 'il reste 120 à payer');
    await d.hit('.', { sel: '[data-bq-m=especes]' }); await d.hit('.', { sel: '#bq-cash-ok' }); await sleep(2000);
    assert.equal(left().b, 0); assert.deepEqual(d.errors.filter((e) => !/WebSocket/.test(e)), []);

    /* 3. une autre fenêtre est ouverte : refusé, et dit comme un refus */
    await d.hit('.', { sel: '[data-bq-item=p_nour]' }); await sleep(400); await scan(d, code);
    assert.match(await said(d), /Terminez la fenêtre ouverte/);
    assert.ok(await d.page.evaluate(() => { const y = (s) => document.querySelector(s).getBoundingClientRect(); return y('#toast-stack .toast').bottom < y('#bq-sheet-add').top; }), 'le mot passe au-dessus : il ne cache pas le bouton de la fenêtre');
  });
} finally { await shop.stop(); }

const home = await openShop({ type: 'maison', name: 'douchette-maison' });
try {
  await home.S.run('à la maison : rien n’est choisi d’avance, et l’article rattaché part sur le ticket', async (t) => {
    const d = await home.till(t, 'tablet'); await opened(d);
    await scan(d, NEW_CODE); assert.ok(await d.see('#mzi-or-save')); assert.equal(await view(d, 'mz'), 'vente');
    const state = () => d.page.evaluate(() => ({ prod: document.querySelector('#mzi-or-prod').value, v: document.querySelector('#mzi-or-var').value, off: document.querySelector('#mzi-or-var').disabled }));
    assert.deepEqual(await state(), { prod: '', v: '', off: true }, 'ni article ni variante');
    await d.tap('#mzi-or-save'); await sleep(500); assert.ok(await d.see('#mzi-or-save'), 'enregistrer sans choisir ne fait rien'); assert.equal(home.catalogue().variants.filter((v) => (v.barcodes || []).some((b) => b.code === NEW_CODE)).length, 0);
    await choose(d, '#mzi-or-prod', 'Sac cabas'); await sleep(200); assert.equal((await state()).v, '', 'la variante reste à choisir');
    await choose(d, '#mzi-or-var', 'Noir'); await d.tap('#mzi-or-save'); await sleep(900);
    assert.match(await total(d), /890/, 'le sac est sur le ticket'); assert.equal(await view(d, 'mz'), 'vente');
    assert.deepEqual(d.errors.filter((e) => !/WebSocket/.test(e)), []);
  });
} finally { await home.stop(); }
const ends = [await shop.S.finish({ exit: false }), await home.S.finish({ exit: false })];
process.exit(ends.includes(1) ? 1 : Math.max(...ends));
