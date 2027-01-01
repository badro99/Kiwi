#!/usr/bin/env node
/* La journée d'un restaurant tenue sur deux caisses, jouée sur deux vraies caisses d'un vrai faux magasin.
 *
 *   node tools/two-tills-day-browser-test.mjs
 *
 * Le défaut du 24 décembre 2026, relevé chez de vrais restaurants (3 jours sur les 4 où deux caisses
 * ont vendu) : la caisse ouverte la dernière réécrivait la journée archivée avec ce qu'ELLE avait vu,
 * et les ventes d'avant son ouverture disparaissaient du rapport. Le calcul lui-même est rejoué sur
 * des centaines de journées par two-tills-day-report-test.mjs ; ici, les écrans et le serveur. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const shop = await openShop({ type: 'restaurant', name: 'deux-caisses' });
const flat = (t) => String(t || '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const real = (d) => d.errors.filter((e) => !/WebSocket/.test(e));
const kitCount = () => document.querySelector('k-sheet[open] k-cash-count')?.count;

const open = async (d, float) => { await d.hit('^Ouvrir la caisse$'); await d.until(() => document.querySelector('k-cash-count')); await sleep(500); await d.keys(String(float)); await d.hit('.', { sel: '[data-w=commit]' }); await d.until(() => !document.querySelector('k-cash-count')); await sleep(1600); };
/* une vente à emporter, payée au comptoir ; le serveur l'a quand l'appel rend la main */
let sold = 0;
const sell = async (d, ids, how) => {
  await d.hit('^À emporter'); await sleep(500); await d.hit('Nouvelle commande', { wait: 1200 }).catch(() => {}); await sleep(400);
  for (const id of ids) { await d.hit('.', { sel: `[data-item=${id}]` }); await sleep(200); }
  await d.hit('^Encaisser'); await d.hit('.', { sel: `[data-method=${how}]` }); await sleep(500);
  if (how === 'cash') { await d.hit('^Exact$'); await sleep(200); }
  await d.hit('.', { sel: '[data-w=confirm]' }); sold++;
  for (let i = 0; i < 80 && shop.sql('SELECT count(*) n FROM sales')[0].n < sold; i++) await sleep(150);
  assert.equal(shop.sql('SELECT count(*) n FROM sales')[0].n, sold, 'la vente est arrivée au serveur');
  await sleep(900); await d.page.mouse.click(590, 60); await sleep(600);
};
const close = async (d, counted, card) => {
  await d.hit('^Plus$'); await sleep(500);
  await d.until(() => { const all = []; (function walk(r) { for (const e of r.querySelectorAll('*')) { if (e.matches('[data-id="m:close"]')) all.push(e); if (e.shadowRoot) walk(e.shadowRoot); } })(document); if (all[0]) all[0].scrollIntoView({ block: 'center' }); return !!all[0]; });
  await sleep(300); await d.hit('.', { sel: '[data-id="m:close"]' });
  assert.ok(await d.until(kitCount), 'la feuille de comptage s’ouvre'); await sleep(500);
  const count = await d.page.evaluate(kitCount);
  await d.hit('.', { sel: '[data-w=enter-total]' }); await sleep(300); await d.keys(String(counted)); await d.hit('.', { sel: '[data-w=commit]' }); await sleep(900);
  if (card) await d.keys(String(card));   // sans vente par carte, le zéro est déjà la réponse
  await d.hit('.', { sel: '[data-w=commit]' });
  assert.ok(await d.until(() => document.querySelector('k-sheet[open] .k-z')), 'le rapport Z s’affiche'); await sleep(300);
  const z = flat(await d.text('.k-z')); await d.hit('^Terminé$'); await sleep(1200);
  return { count, z };
};
/* la journée archivée, une fois la n-ième clôture arrivée au serveur */
const day = async (n) => { let r; for (let i = 0; i < 100; i++) { [r] = shop.sql('SELECT data, closed_count n FROM day_reports ORDER BY updated_ts DESC LIMIT 1'); if (r && r.n >= n) break; await sleep(150); }
  const k = JSON.parse(r.data); return { net: k.net, tickets: k.txns, especes: k.methods.cash, cartes: k.methods.card, plats: k.items, fermetures: r.n }; };

try {
  await shop.S.run('deux caisses, un restaurant · la journée garde tout, chaque tiroir compte le sien', async (t) => {
    const a = await shop.till(t, 'tablet', { printer: true }); await open(a, 500);
    await sell(a, ['p_tajine'], 'card'); await sell(a, ['p_tajine', 'e_harira'], 'cash');
    const b = await shop.till(t, 'small', { printer: true }); await open(b, 200);
    await sell(b, ['e_harira'], 'cash');

    const first = await close(a, '597,5', '72,5');
    assert.deepEqual([first.count.opening, first.count.cashSales], [500, 97.5], 'la première caisse n’attend que ce qu’elle a pris');
    /* depuis le 30 décembre une caisse ne dit que ses propres ventes : celle de l'autre n'est ni comptée, ni citée */
    assert.match(first.z, /Total 170,00 MAD/, first.z); assert.doesNotMatch(first.z, /hors de ce service|195,00/, first.z);
    await sell(b, ['p_tajine'], 'cash');
    const last = await close(b, '297,5');
    assert.deepEqual([last.count.opening, last.count.cashSales], [200, 97.5], 'la seconde non plus');
    assert.match(last.z, /Écart 0,00 MAD/, last.z);
    assert.deepEqual(await day(2), { net: 267.5, tickets: 4, especes: 195, cartes: 72.5, plats: 5, fermetures: 2 }, 'fermée la dernière, elle n’efface pas ce qui a été vendu avant son ouverture');

    /* la première rouvre pour le soir : son service s'ajoute à la journée, son tiroir repart de son fond */
    await a.code('owner'); await open(a, 300); await sell(a, ['e_harira'], 'cash');
    const evening = await close(a, '325');
    assert.deepEqual([evening.count.opening, evening.count.cashSales], [300, 25]);
    assert.deepEqual(await day(3), { net: 292.5, tickets: 5, especes: 220, cartes: 72.5, plats: 6, fermetures: 3 }, 'trois services, une seule journée');

    const closings = shop.sql("SELECT expected_cents e, counted_cents c, gap_cents g FROM cash_session_events WHERE event_type = 'close' ORDER BY occurred_ts").map((x) => ({ ...x }));
    assert.deepEqual(closings, [{ e: 59750, c: 59750, g: 0 }, { e: 29750, c: 29750, g: 0 }, { e: 32500, c: 32500, g: 0 }]);
    assert.deepEqual([...real(a), ...real(b)], []);
  });
} finally { await shop.stop(); }
await shop.S.finish();
