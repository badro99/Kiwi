#!/usr/bin/env node
/* Kiwi · supermarket-hardware-browser-test · la douchette, l'imprimante et le tiroir
 * d'un supermarché, octet par octet, devant une imprimante d'essai (audit du 30 décembre 2026).
 *
 *   · l'article suivant scanné pendant « Nouvel article » ou une pesée ne touche ni
 *     au prix, ni au nom, ni au poids, et ne vend rien ;
 *   · le remboursement ouvre le tiroir et imprime UN papier qui dit REMBOURSEMENT,
 *     le ticket d'origine et le motif ; sans imprimante, aucune boîte système ;
 *   · une sortie de caisse et une carte cadeau payée en espèces ouvrent le tiroir ;
 *   · l'étiquette de rayon porte 21,50, une par article, sans « Taille unique ».
 *   · une boutique (vêtements) garde ses gestes : le mouvement n'ouvre pas le tiroir.
 *   node tools/supermarket-hardware-browser-test.mjs [boutique]
 */
import { openShop, sleep } from './shop-world.mjs';
import { scannerBurst } from './scanner-burst.mjs';

const SHOT = process.env.SHOT || '', type = process.argv[2] === 'boutique' ? 'boutique' : 'epicerie', market = type === 'epicerie';
let n = 0, bad = 0;
const ok = (cond, msg, detail) => { if (cond) { n++; console.log('  ✓ ' + msg); } else { bad++; console.log('  ✗ ' + msg + (detail === undefined ? '' : ' · ' + JSON.stringify(detail))); } };
const ean = (b) => { let s = 0; for (let i = 0; i < 12; i++) s += +b[i] * (i % 2 ? 3 : 1); return b + ((10 - (s % 10)) % 10); };
const OIL = ean('611100000001'), flat = (s) => String(s || '').split(/\s+/).join(' ');
const shop = await openShop({ type, plan: 'ultra', name: 'hardware' });
try {
  const t = await shop.till(null, 'tablet', { who: 'owner', printer: true });
  const shot = (x) => (SHOT ? t.page.screenshot({ path: SHOT + '/hw-' + x + '.png' }) : null);
  await t.page.evaluate(() => { window.__opened = 0; const o = window.open; window.open = (...a) => { window.__opened++; return o ? null : a; }; window.print = () => { window.__opened++; }; });
  /* Ce que l'imprimante a reçu depuis la dernière fois : le texte, et les impulsions du tiroir (1B 70). */
  let read = 0;
  const paper = async () => {
    const all = await t.page.evaluate(() => window.__printer.sent.map((x) => x.b64)), fresh = all.slice(read), texts = (await t.papers()).slice(read); read = all.length;
    const kick = fresh.filter((b) => Buffer.from(b, 'base64').includes(Buffer.from([0x1b, 0x70]))).length;
    return { kick, texts: texts.map((x) => flat(x.text)).filter(Boolean) };
  };
  const text = async (sel) => flat(await t.page.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.offsetParent !== null).map((e) => e.innerText).join(' | '), sel));
  const val = (sel) => t.page.$eval(sel, (e) => e.value);
  const pad = async (code) => { for (const k of code) {
    const at = await t.until((x) => { for (const p of document.querySelectorAll('k-pin-pad')) { const b = p.shadowRoot && p.shadowRoot.querySelector('[data-key="' + x + '"]'), r = b && b.getBoundingClientRect(); if (r && r.width) return [r.x + r.width / 2, r.y + r.height / 2]; } return null; }, k, 2500).catch(() => null);
    if (!at) return;   // le propriétaire est au poste : aucun code demandé
    await t.page.mouse.click(at[0], at[1]); await sleep(120); } };
  const menu = async (id) => { await t.page.keyboard.press('Escape'); await sleep(200);
    const there = () => t.page.evaluate((x) => { let h = null; (function w(r) { for (const e of r.querySelectorAll('*')) { if (e.shadowRoot) w(e.shadowRoot); if (e.dataset && e.dataset.id === x && e.getBoundingClientRect().width > 2) h = e; } })(document); if (h) h.scrollIntoView({ block: 'center' }); return !!h; }, id);
    if (!(await there())) { await t.hit('^Plus$'); await sleep(500); await there(); }
    await t.hit('.', { sel: '[data-id="' + id + '"]' }); await sleep(800); };

  await t.hit('^Ouvrir la caisse$'); await t.keys('200'); await t.hit('.', { sel: '[data-w=commit]' }); await sleep(1500);
  await t.page.evaluate((oil, kg) => { const C = window.KiwiBoutiqueCatalog; C.batch(() => { const cat = C.addCategory('Épicerie');
    const add = (o, stock, code) => { const p = C.addProduct({ kind: 'tu', categoryId: cat.id, ...o }), v = C.ensureVariant({ productId: p.id, colorId: 'unique', size: 'TU', stock }).variant; if (code) C.attachBarcode(v.id, code); };
    add({ name: 'Huile de table 1 L', priceMAD: 21.5, cost: 18 }, 12, oil); if (kg) add({ name: 'Tomates', priceMAD: 8, cost: 5, soldBy: 'kg' }, 20); }); }, OIL, market);
  await sleep(2000);
  const inTicket = () => text('#bq-tk-lines [data-bq-line]');

  if (market) {
    await t.hit('Tomates', { sel: '[data-bq-item]' }); await sleep(400);
    for (const k of ['7', '5', '0']) await t.hit('.', { sel: '[data-mk-key="' + k + '"]' });
    await sleep(200); await scannerBurst(t.page, OIL); await sleep(500); await shot('1-weigh');
    ok(/0,750 kg · 6 MAD/.test(await text('#mk-eq')) && !(await inTicket()), 'a scan during a weighing changes nothing', [await text('#mk-eq'), await inTicket()]);
    await t.page.keyboard.type('5'); await sleep(200);
    ok(/7,505 kg/.test(await text('#mk-eq')), 'the keyboard still types after it', await text('#mk-eq'));
    await t.hit('.', { sel: '#bq-approvem [data-bq-close]' }); await sleep(300);

    await scannerBurst(t.page, ean('611100000099')); await sleep(700);
    await t.page.click('#mk-name'); await t.type('Pain'); await sleep(200); await scannerBurst(t.page, OIL); await sleep(300);
    ok(await val('#mk-name') === 'Pain', 'a scan never lands in the name', await val('#mk-name'));
    await t.page.click('#mk-price'); await t.type('2'); await sleep(200); await scannerBurst(t.page, OIL); await sleep(500); await shot('2-new');
    ok(await val('#mk-price') === '2' && !(await inTicket()), 'nor in the price, and nothing is sold', [await val('#mk-price'), await inTicket()]);
    await t.page.$eval('#mk-price', (e) => { e.value = '26111000000014'; e.dispatchEvent(new Event('input', { bubbles: true })); });
    ok(await t.page.$eval('#mk-save', (e) => e.disabled), 'a barcode typed as a price is refused');
    await t.page.$eval('#mk-price', (e) => { e.value = '2'; e.dispatchEvent(new Event('input', { bubbles: true })); });
    await t.hit('.', { sel: '#mk-save' }); await sleep(700); await scannerBurst(t.page, OIL); await sleep(500);
    ok(/Pain.*2 MAD/.test(await inTicket()) && /Huile.*21,50/.test(await inTicket()), 'then the bread sells at 2 and scanning works again', await inTicket());
    /* La même chose dans les fenêtres qui ne sont pas celles du supermarché (pos-boutique/scan-guard.js). */
    const had = await inTicket();
    await t.hit('Sans étiquette'); await sleep(500);
    for (const k of ['7', ',', '5']) await t.hit('.', { sel: '[data-odd-key="' + k + '"]' });
    await sleep(200); await scannerBurst(t.page, OIL); await sleep(400);
    ok(await text('#odd-val') === '7,50' && await inTicket() === had, 'a scan during « Sans étiquette » leaves 7,50 and sells nothing', [await text('#odd-val'), await inTicket()]);
    await t.page.click('#odd-name'); await t.type('Menthe'); await sleep(200); await scannerBurst(t.page, OIL); await sleep(400);
    ok(await val('#odd-name') === 'Menthe' && await inTicket() === had, 'nor does it land in its name', [await val('#odd-name'), await inTicket()]);
    await t.hit('.', { sel: '#bq-approvem [data-bq-close]' }); await sleep(300);
    await t.hit('Encaisser'); await sleep(500); await t.hit('Espèces'); await sleep(400);
    await t.page.click('#bq-cash-in'); const due = await val('#bq-cash-in'); await sleep(200); await scannerBurst(t.page, OIL); await sleep(500); await shot('3-cash');
    ok(await val('#bq-cash-in') === due && !shop.sql('SELECT ref FROM sales').length, 'a scan in « Espèces reçues » keeps the amount and confirms nothing', [due, await val('#bq-cash-in')]);
    await t.page.keyboard.type('5'); await sleep(200); ok(await val('#bq-cash-in') !== due, 'the keyboard still types there');
    await t.page.keyboard.press('Escape'); await sleep(300); await t.hit('.', { sel: '.modal-veil.is-open [data-bq-close]' }).catch(() => {}); await sleep(400);
  } else { await scannerBurst(t.page, OIL); await sleep(500); }

  await t.hit('Encaisser'); await sleep(500); await t.hit('Espèces'); await sleep(400); await t.hit('.', { sel: '#bq-cash-ok' }); await sleep(3500);
  let p = await paper(); ok(p.kick >= 1 && p.texts.filter((x) => /Huile/.test(x)).length === 1, 'a cash sale opens the drawer and prints one receipt', p);
  await t.page.keyboard.press('Escape'); await t.hit('Nouvelle vente|Terminé|Nouveau ticket', { wait: 1200 }).catch(() => {});
  const ref = shop.sql('SELECT ref FROM sales ORDER BY rowid DESC LIMIT 1')[0].ref;

  if (market) {
    const refund = async (name) => { await menu('echanges');
      const key = await t.page.evaluate((r, x) => { const b = [...document.querySelectorAll('[data-bq-pick^="' + r + ':"]')].find((e) => e.innerText.includes(x)); return b && b.dataset.bqPick; }, ref, name);
      await t.hit('.', { sel: '[data-bq-pick="' + key + '"]' }); await sleep(500); await t.hit('Abîmé', { sel: '[data-bq-motif]' }); await sleep(300); await t.hit('.', { sel: '[data-mk-refund]' }); await sleep(900); await pad(shop.codes.manager); await sleep(4000); };
    await refund('Huile'); p = await paper(); const slip = p.texts.join(' ');
    if (SHOT) console.log(slip);
    ok(p.kick >= 1 && p.texts.length === 1 && /REMBOURSEMENT/.test(slip) && slip.includes(ref) && /Abîmé/.test(slip) && /21,50/.test(slip), 'a refund opens the drawer and prints one slip that says so, with the ticket and the reason', p);
    ok(await t.page.evaluate(() => window.__opened) === 0, 'no system window opens');
  }

  let tiles = '';
  const move = async () => { await menu('act:3'); tiles = (await t.page.$$eval('#mz-cash-move-sheet [data-till-cat]', (l) => l.map((x) => x.dataset.tillCat))).join(); await shot('5-cash'); await t.page.click('#mzcm-amount'); await t.type('20'); await sleep(200); await t.page.evaluate(() => { const b = document.querySelector('.cm-reasons button'); if (b) b.click(); }); await sleep(300); await t.page.click('[data-mzcm-confirm]'); await sleep(900); await pad(shop.codes.owner); await sleep(2500); };
  await move(); p = await paper();
  ok(shop.sql("SELECT COUNT(*) AS n FROM cash_session_events WHERE event_type = 'movement'")[0].n === 1, 'the cash movement is saved');
  ok(market ? /^supplier,produce,meat,grocery,drinks,/.test(tiles) && !/social|marketing/.test(tiles) && tiles.split(',').length === 16 : !/meat|produce/.test(tiles) && /social/.test(tiles), market ? 'a supermarket is asked which goods it paid for' : 'a boutique keeps its own payment types', tiles);
  if (market) { await menu('act:3'); await t.page.type('#mzcm-amount', '35'); await t.hit('.', { sel: '#mz-cash-move-sheet [data-till-cat=produce]' }); await t.page.click('[data-mzcm-confirm]'); await sleep(900); await pad(shop.codes.owner); await sleep(2500); await paper();
    const last = shop.sql("SELECT movement_category AS c, movement_amount_cents AS a FROM cash_session_events WHERE event_type = 'movement' ORDER BY occurred_ts DESC")[0];
    ok(last.c === 'produce' && last.a === 3500, 'vegetables paid in cash reach the server as vegetables', last); await move(); p = await paper(); }
  ok(market ? p.kick >= 1 : p.kick === 0, market ? 'taking cash out opens the drawer' : 'a boutique keeps its habit: the movement does not open the drawer', p);
  await menu('act:4'); await t.hit('.', { sel: '[data-gc-preset="100"]' }); await t.hit('.', { sel: '[data-gc-method=cash]' }); await t.hit('.', { sel: '[data-gc-sell]' }); await sleep(1000); await pad(shop.codes.manager); await sleep(3500);
  p = await paper(); ok(market ? p.kick >= 1 : p.kick === 0, market ? 'a gift card paid in cash opens it too' : 'nor does the gift card', p);
  await t.page.evaluate(() => { const b = document.querySelector('#bq-gift-card-sheet [data-gc-cancel]'); if (b) b.click(); }); await sleep(500);

  /* Vente en gros : son fichier est lu dès l'ouverture (sinon une mise en ligne recharge la caisse au moment de vendre),
     le total suit la frappe, et une épicerie propose de vraies remises d'épicerie. */
  const net = await t.page.createCDPSession(); await net.send('Network.enable'); await net.send('Network.setBlockedURLs', { urls: ['*wholesale.js*'] });
  await t.page.keyboard.press('Escape'); await sleep(300); await t.hit('^Plus$'); await sleep(500); await t.hit('^Vente en gros$'); await sleep(900); await scannerBurst(t.page, OIL); await sleep(700);
  const cuts = await t.page.$$eval('[data-bsm-cut]', (l) => l.map((x) => x.dataset.bsmCut).join()), line = await text('.bsm-line.is-gros small');
  ok(cuts === (market ? '0,5,10,15,20' : '0,20,30,40,50') && (!market || /^En stock/.test(line)), 'the wholesale window speaks this trade', [cuts, line]); await shot('4-scan');
  await t.hit('.', { sel: '[data-bsm-each="6"]' }).catch(() => {}); await sleep(300); await t.page.click('[data-bsm-unit]'); await sleep(150); await t.type('20'); await sleep(300); await shot('4-gros');
  const each = await t.page.$eval('.bsm-step input', (x) => +x.value), sum = await text('#bsm-sum');
  ok(sum.includes(String(each * 20) + ' MAD'), 'the total follows what is typed', [each, sum, await val('[data-bsm-unit]')]);
  await scannerBurst(t.page, OIL); await sleep(700);
  const scanned = [await t.page.$eval('.bsm-step input', (x) => +x.value), await val('[data-bsm-unit]')];
  ok(scanned[0] === each + 1 && scanned[1] === '20', 'a scan while the price is being typed adds a piece and leaves the price', scanned);
  await t.page.click('[data-bsm-dec]'); await sleep(300);
  await t.hit('.', { sel: '#bsm-save' }); await sleep(900);
  ok((await text('.bq-ticket, #bq-ticket')).includes('Encaisser · ' + each * 20 + ' MAD') && !(await t.page.$('.modal-veil.is-open .bsm-line')), 'the wholesale lines land on the ticket, with nothing left to fetch', each);
  await net.send('Network.setBlockedURLs', { urls: [] });
  await t.hit('^Vider$').catch(() => {}); await sleep(500);

  await menu(market ? 'inventaire' : 'inventaire'); await t.hit('Huile', { sel: market ? '.mki-row' : '[data-inv-open]' }); await sleep(900);
  await t.hit('.', { sel: '[data-kbs-print]' }); await sleep(1500); await shot('3-label');
  const go = await text('[data-blp-go]');
  ok(market ? /Imprimer 1 étiquette/.test(go) : /1[12]/.test(go), market ? 'one label is offered, not the whole stock' : 'a boutique is still offered its stock', go);
  await t.hit('.', { sel: '[data-blp-go]' }); await sleep(3000); p = await paper();
  const lab = p.texts.join(' '); if (SHOT) console.log(lab);
  ok(/21,50 MAD/.test(lab) && !/\b22 MAD/.test(lab) && (!market || !/Taille unique/.test(lab)), 'the shelf label carries 21,50', lab.slice(0, 300));
  ok(!t.errors.length, 'no error on the page', t.errors);
} finally { await shop.stop(); }
console.log(bad ? '\n' + bad + ' échec(s), ' + n + ' ok' : '\n' + n + ' vérifications, tout est bon');
process.exit(bad ? 1 : 0);
