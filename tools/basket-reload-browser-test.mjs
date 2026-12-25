#!/usr/bin/env node
/* Le panier survit au rechargement de la caisse, le prix de gros reste avec son ticket.
 *
 *   node tools/basket-reload-browser-test.mjs
 *
 * « Garder ouvert » met la vente d'une cliente de côté le temps de servir la suivante ; « Ouvrir » la reprend.
 * Joué le 25 décembre 2026 sur une vraie caisse d'essai :
 *   · page rechargée (tablette vidée, PC qui redémarre) : tout le panier à rescanner ;
 *   · un article supprimé, ou une pièce « Sans étiquette » : « Ouvrir » ne faisait rien et le ticket était perdu ;
 *   · un ticket au prix de gros mis de côté ou vidé : la cliente suivante payait le gros.
 * Les règles sont dans open-ticket-draft-test.mjs ; ici, les vrais gestes, boutique puis maison. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';
import { waitCodePad, typeCode } from './till-code-pad.mjs';

const flat = (t) => String(t || '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const quiet = (d) => d.errors.filter((e) => !/WebSocket/.test(e));
const openDay = async (d) => { await d.hit('^Ouvrir la caisse$'); await d.keys('300'); await d.hit('.', { sel: '[data-w=commit]' }); await d.until(() => !document.querySelector('k-cash-count')); await sleep(700); };
const scan = async (d, code) => { for (const c of code) await d.page.keyboard.press(c, { delay: 1 }); await d.page.keyboard.press('Enter'); await sleep(500); };
const reload = async (d, sel) => { await d.page.reload({ waitUntil: 'domcontentloaded' }); await d.code(); await d.ready(); await d.until((s) => !!document.querySelector(s)?.getClientRects().length, sel); await sleep(900); };
/* le ticket tel qu'on le lit : ses lignes, son total, son tarif */
const ticket = (d, at = '#bq-ticket') => d.page.evaluate((s) => document.querySelector(s).innerText.replace(/[\s\u00a0\u202f]+/g, ' ').replace(/Vider |Remise |− 1 \+ |Encaisser.*$/g, '').trim(), at);
const EMPTY = /Aucun article Touchez un article\. Total 0 MAD$/;
const said = async (d) => flat(await d.text('#toast-stack'));
const copies = (d) => d.page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('kiwi:ticketDraft')).map((k) => JSON.parse(localStorage.getItem(k)).kept));
const openHeld = async (d, i) => { await d.hit('^Tickets ouverts'); await d.until(() => !!document.querySelector('.kotk-card')); await sleep(300); await d.hit('^Ouvrir$', { nth: i }); await sleep(2200); };

const shop = await openShop({ type: 'boutique', name: 'panier-garde' });
try {
  const code = (id) => shop.catalogue().variants.find((v) => v.id === id).barcodes[0].code;
  const sales = () => shop.sql("SELECT ref, amount_cents AS cents, price_list_id AS list FROM sales WHERE merchant = ? AND amount_cents > 0 ORDER BY ts", shop.merchant);
  const asOwner = async (route, body) => { const r = await fetch(shop.base + route, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: shop.base, Cookie: shop.ownerCookie.name + '=' + shop.ownerCookie.value }, body: JSON.stringify(body) }); assert.equal(r.status, 200, route); return r.json(); };
  const gros = (await asOwner('/api/price-lists', { merchant: shop.merchant, action: 'create', name: 'Gros', channels: ['till'], base: 'main', pct: -50, step: 100 })).id;
  let till = null;

  await shop.S.run('boutique : la page se recharge, le panier est là, la vente ne compte qu’une fois', async (t) => {
    const d = till = await shop.till(null, 'tablet'); t.watch(d.page); await openDay(d);
    await scan(d, code('v_lina_bleu_40')); await scan(d, code('v_lina_bleu_38'));
    await d.hit('.', { sel: '#bq-sell-odd' }); for (const k of '75') await d.hit('.', { sel: `[data-odd-key="${k}"]`, after: 80 }); await d.hit('.', { sel: '#odd-add' }); await sleep(500);
    const before = await ticket(d); assert.match(before, /Robe Lina 40 .*Robe Lina 38 .*Article sans étiquette 75 MAD Total 915 MAD$/);
    await reload(d, '#bq-ticket');
    assert.equal(await ticket(d), before, 'les trois lignes, la pièce sans étiquette comprise');
    assert.match(await said(d), /Ticket en cours retrouvé 3 articles · 915 MAD/);

    t.step('le paiement ouvert, puis la page rechargée');
    await d.hit('^Encaisser'); await d.until(() => !!document.querySelector('[data-bq-m=especes]')); await sleep(600);
    const [was] = await copies(d); assert.match(was.num, /^\d+$/);
    await reload(d, '#bq-ticket');
    assert.deepEqual(await copies(d), [was], 'même numéro, même identifiant de vente');
    const leftover = await d.page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('kiwi:ticketDraft')); return localStorage.getItem(k); });
    await d.hit('^Encaisser'); await d.hit('.', { sel: '[data-bq-m=especes]' }); await sleep(700); await d.hit('.', { sel: '#bq-cash-ok' }); await sleep(1200);
    assert.match(await ticket(d), EMPTY); assert.equal((await copies(d)).length, 0);
    for (let i = 0; i < 40 && !sales().length; i++) await sleep(200);
    assert.deepEqual(sales().map((s) => [s.ref, s.cents]), [[was.num, 91500]], 'le serveur reconnaît une vente à son numéro : le même, donc jamais deux fois');

    t.step('la page tombe juste après la vente : le panier vendu ne revient pas');
    await d.page.evaluate((v, m) => localStorage.setItem('kiwi:ticketDraft:v1:boutique:' + m + ':perdu', v), leftover, shop.merchant);
    await reload(d, '#bq-ticket');
    assert.match(await ticket(d), EMPTY); assert.deepEqual([(await copies(d)).length, sales().length], [0, 1]);
  });

  await shop.S.run('boutique : le prix de gros reste avec son ticket', async (t) => {
    const d = till; t.watch(d.page);
    const pick = async (name) => { await d.hit('.', { sel: '[data-tpl-open]' }); await d.hit('^' + name, { sel: '.tpl-opt' }); await sleep(600); };
    await d.until(() => !!document.querySelector('[data-tpl-open]')); await pick('Gros');
    await scan(d, code('v_lina_bleu_40')); assert.match(await ticket(d), /^Tarif · Gros .*Total 210 MAD$/);

    t.step('mis de côté : la cliente suivante paie le prix affiché');
    await d.hit('^Garder ouvert$'); await sleep(500); await scan(d, code('v_lina_bleu_38'));
    assert.match(await ticket(d), /^Tarif · Prix principal .*Total 420 MAD$/);
    await d.hit('^Garder ouvert$'); await sleep(500); await d.hit('^Tickets ouverts'); await d.until(() => document.querySelectorAll('.kotk-card').length === 2);
    assert.deepEqual((await d.page.$$eval('.kotk-card .kotk-when', (l) => l.map((e) => e.textContent.replace(/^\d\d:\d\d/, 'heure')))), ['heure', 'heure · Tarif · Gros'], 'la carte dit lequel est au gros');
    await d.hit('^Ouvrir$', { nth: 1 }); await sleep(2200);
    assert.match(await ticket(d), /^Tarif · Gros · Nadia Test .*Total 210 MAD$/, 'rouvert, le gros revient avec l’accord, sans autre code');
    await reload(d, '#bq-ticket'); assert.match(await ticket(d), /^Tarif · Gros · Nadia Test .*Total 210 MAD$/, 'rechargé aussi');

    t.step('vidé : la suivante paie le prix affiché');
    await d.hit('^Vider$'); await sleep(600); await scan(d, code('v_lina_bleu_36'));
    assert.match(await ticket(d), /^Tarif · Prix principal .*Total 420 MAD$/);
    await d.hit('^Encaisser'); await d.hit('.', { sel: '[data-bq-m=especes]' }); await sleep(700); await d.hit('.', { sel: '#bq-cash-ok' }); await sleep(900);
    for (let i = 0; i < 40 && sales().length < 2; i++) await sleep(200);
    assert.deepEqual([sales()[1].cents, sales()[1].list], [42000, null]);
    assert.ok(gros);
  });

  await shop.S.run('boutique : un article supprimé ne fait plus perdre le ticket', async (t) => {
    const d = till; t.watch(d.page);
    const add = async (id) => { await d.hit('.', { sel: `[data-bq-item="${id}"]` }); await sleep(500); await d.hit('.', { sel: '#bq-sheet-add' }); await sleep(500); };
    const drop = (id) => d.page.evaluate((x) => window.KiwiBoutiqueCatalog.deleteProduct(x), id).then(() => sleep(900));
    await add('p_foulard'); await d.hit('^Garder ouvert$'); await sleep(500);
    await add('p_foulard'); await add('p_sac'); await d.hit('^Garder ouvert$'); await sleep(500);
    await drop('p_foulard');
    await openHeld(d, 0);
    assert.match(await ticket(d), /Sac cabas cuir .*Total 890 MAD$/); assert.ok(!/Foulard/.test(await ticket(d)));
    assert.match(await said(d), /Article retiré du catalogue Retiré du ticket : Foulard soie/);
    await d.hit('^Vider$'); await sleep(500);
    await openHeld(d, 0);
    assert.match(await said(d), /Les articles de ce ticket ne sont plus au catalogue Foulard soie/);
    assert.equal(await d.page.$$eval('.kotk-card', (l) => l.length), 2, 'rien de vendable dedans : il reste dans la liste, on décide');
    assert.deepEqual(quiet(d), []);
  });

  await shop.S.run('boutique : deux onglets, deux paniers', async (t) => {
    const d = till; t.watch(d.page); await d.page.keyboard.press('Escape'); await sleep(500);
    await scan(d, code('v_lina_bleu_38')); const mine = await ticket(d); assert.match(mine, /Total 420 MAD$/);
    const other = await d.ctx.newPage(); await other.setViewport({ width: 1180, height: 820 }); await other.setBypassServiceWorker(true);
    // coverage: surface=caisse-entry locale=fr viewport=tablet
    await other.goto(shop.base + '/kiwi-caisse.html', { waitUntil: 'domcontentloaded' });
    const pad = await waitCodePad(other, 45000); await sleep(800); await typeCode(other, pad, shop.codes.owner);
    await other.waitForSelector('#bq-ticket', { visible: true }); await sleep(1500);
    assert.match(await ticket({ page: other }), EMPTY, 'le second onglet part d’un ticket vide');
    await other.close(); assert.equal(await ticket(d), mine);
  });
} finally { await shop.stop(); }

const home = await openShop({ type: 'maison', name: 'panier-garde-maison' });
try {
  await home.S.run('maison : la page se recharge, le panier et son numéro sont là', async (t) => {
    const d = await home.till(t, 'tablet'); await openDay(d);
    await d.hit('.', { sel: '[data-mz-item="p_nour"]' }); await sleep(500); await d.hit('.', { sel: '#mz-sheet-add' }); await sleep(500);
    const before = await ticket(d, '#mz-ticket'), [was] = await copies(d);
    assert.match(before, /Abaya Nour .*Total 690 MAD$/); assert.match(was.num, /^\d+$/);
    /* la maison tire un numéro dès l'ouverture ; ici il arrive après le panier retrouvé, et ne remplace pas le sien */
    await d.page.evaluateOnNewDocument(() => { const real = navigator.locks.request.bind(navigator.locks);
      navigator.locks.request = (name, ...rest) => (/^kiwi-ticket:/.test(name) ? new Promise((go) => (window.__held = window.__held || []).push(go)).then(() => real(name, ...rest)) : real(name, ...rest)); });
    await reload(d, '#mz-ticket'); assert.match(await said(d), /Ticket en cours retrouvé 1 article · 690 MAD/); assert.ok(await d.page.evaluate(() => window.__held.splice(0).map((go) => go()).length)); await sleep(900);
    assert.deepEqual([await ticket(d, '#mz-ticket'), await copies(d)], [before, [was]]);
    await d.hit('^Garder ouvert$'); await sleep(500);
    await d.page.evaluate(() => window.KiwiBoutiqueCatalog.deleteProduct('p_nour')); await sleep(900); await openHeld(d, 0);
    assert.match(await said(d), /Les articles de ce ticket ne sont plus au catalogue Abaya Nour/);
    assert.deepEqual(quiet(d), []);
  });
  /* Une assiette prise dans un service ouvre un set : les cinq autres deviennent du dépareillé, compté sur la tablette dès
     l'ajout. Le panier retrouvé ne doit pas les reprendre une seconde fois, et le set ouvert reste ouvert. */
  await home.S.run('maison : une pièce vendue au détail, page rechargée deux fois, le dépareillé ne bouge pas', async (t) => {
    const d = await home.till(t, 'tablet'); await openDay(d);
    await d.page.evaluate(() => window.KiwiBoutiqueCatalog.updateProduct('p_ceinture', { format: 'service', servicePieces: 6 })); await sleep(900);
    const loose = () => d.page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('kiwi:mzLoose')); return Object.values(JSON.parse((k && localStorage.getItem(k)) || '{}')); });
    const sheet = async () => { await d.hit('.', { sel: '[data-mz-item="p_ceinture"]' }); await sleep(500); await d.hit('À la pièce'); await sleep(300); return flat(await d.page.evaluate(() => document.querySelector('#mz-sheet-veil').innerText)); };
    await sheet(); await d.hit('.', { sel: '#mz-sheet-add' }); await sleep(500);
    const before = await ticket(d, '#mz-ticket'); assert.match(before, /Ceinture tressée .*À la pièce/); assert.deepEqual(await loose(), [5]);
    const told = await sheet(); await d.page.keyboard.press('Escape'); await sleep(400);
    for (const turn of ['première', 'seconde']) {
      await reload(d, '#mz-ticket');
      assert.equal(await ticket(d, '#mz-ticket'), before, turn + ' fois : le panier');
      assert.deepEqual(await loose(), [5], turn + ' fois : cinq pièces libres, pas quatre');
      assert.equal(await sheet(), told, turn + ' fois : la fiche dit la même réserve'); await d.page.keyboard.press('Escape'); await sleep(400);
    }
    assert.deepEqual(quiet(d), []);
  });
} finally { await home.stop(); }
const ends = [await shop.S.finish({ exit: false }), await home.S.finish({ exit: false })];
process.exit(Math.max(...ends));
