#!/usr/bin/env node
/* L'argent au comptoir, joué sur de vraies caisses : restaurant et boutique, sur tablette, dans un
 * navigateur qui n'est pas réglé en français (le cas d'une tablette achetée d'occasion).
 *
 *   node tools/till-money-browser-test.mjs
 *
 * Les défauts du 24 décembre 2026, vus en jouant une journée entière :
 *   · « 527,5 » tapé avec une virgule devenait 5275, et la clôture enregistrait un faux écart ;
 *   · la monnaie à rendre s'effaçait au bout de trois secondes ;
 *   · le reçu du restaurant taisait la remise (160 puis TOTAL 144) et arrondissait 72,50 à 73 ;
 *   · « Imprimer le rapport » ne sortait rien sur une caisse qui imprime par le relais de la boutique ;
 *   · une caisse neuve disait « aucune imprimante » pendant ses quatorze premières secondes ;
 *   · changer de taille un article payé −10 % redemandait la remise à la cliente, et l'échange au prix
 *     payé était refusé par le serveur sans un mot. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const CARD = '.kiwi-paid.has-change.is-in';
const [resto, boutique] = await Promise.all([openShop({ type: 'restaurant', name: 'till-money' }), openShop({ type: 'boutique', name: 'till-money-boutique' })]);
const open = async (d) => { await d.hit('^Ouvrir la caisse$'); await d.keys('500'); await d.hit('^Ouvrir la caisse$', { sel: '[data-w=commit]' }); await sleep(700); };
const flat = (t) => t.replace(/[\u00a0\u202f]/g, ' ');
const paper = async (P, n, re) => { for (let i = 0; i < 60; i++) { const p = P.all().slice(n).find((x) => re.test(x.text)); if (p) return flat(p.text); await sleep(200); } return ''; };
/* La monnaie reste sous les yeux, puis le prochain toucher la ferme. */
async function changeStays(d, amount) {
  assert.ok(await d.until((s) => !!document.querySelector(s), CARD, 6000), 'la monnaie à rendre s’affiche');
  assert.match(flat(await d.text(CARD)), new RegExp('Monnaie à rendre ' + amount));
  await sleep(4500);
  assert.match(flat(await d.text(CARD)), new RegExp(amount), 'elle est encore là quand on a fini de compter les pièces');
  await d.page.touchscreen.tap(590, 60);
  assert.equal(await d.until((s) => !document.querySelector(s), CARD, 3000), true, 'le toucher suivant la ferme');
}

try {
  await Promise.all([
    resto.S.run('restaurant · remise, monnaie, reçu, clôture', async (t) => {
      const d = await resto.till(t, 'tablet'), P = await resto.printers(); await open(d);
      let n = P.all().length;
      await d.hit('^Tajine poulet'); await d.hit('^Tajine poulet'); await d.hit('^Harira');
      await d.hit('^Remise$'); await d.hit('^10 %$'); await d.hit('^Geste commercial$'); await d.hit('^Appliquer');
      await d.hit('^Encaisser'); await d.hit('^Espèces'); await d.hit('^200,00 MAD$'); await d.hit('^Valider en espèces');
      await changeStays(d, '47,00 MAD');
      const receipt = await paper(P, n, /TOTAL/);
      assert.match(receipt, /72,50/, 'le prix d’un article garde ses centimes');
      assert.match(receipt, /Sous-total\s+170,00/); assert.match(receipt, /Remise\s+[-−] ?17,00/); assert.match(receipt, /TOTAL\s+153,00[^]*Reçu\s+200,00[^]*Rendu\s+47,00/);
      const [sale] = resto.sql("SELECT amount_cents, gross_amount_cents, discount_amount_cents FROM sales WHERE merchant = ? ORDER BY ts DESC LIMIT 1", resto.merchant);
      assert.deepEqual([sale.amount_cents, sale.gross_amount_cents, sale.discount_amount_cents], [15300, 17000, 1700], 'le reçu dit ce que disent les livres');
      await d.hit('^Plus$'); await d.hit('Fin de service'); await sleep(500);
      for (const [note, count] of [[200, 3], [50, 1], [2, 1], [1, 1]]) { await d.hit('', { sel: `[data-denom="${note}"]`, after: 120 }); await d.keys(count); }
      await d.hit('Clôturer la caisse', { sel: '[data-w=commit]' });
      await d.hit('Clôturer la caisse', { sel: '[data-w=commit]' });   // aucune vente par carte : le total du terminal est déjà à 0
      n = P.all().length; await d.hit('^Imprimer le rapport Z$');
      const z = await P.after(n);
      assert.equal(z.length, 1, 'un seul papier, à l’imprimante du comptoir'); assert.match(flat(z[0].text), /TOTAL ENCAISSÉ\s+153 MAD[^]*ÉCART\s+0 MAD[^]*RAPPROCHÉ/, 'et il porte la vente du jour, sans écart');
      assert.deepEqual(d.errors.filter((e) => !/WebSocket/.test(e)), []);
    }),
    boutique.S.run('boutique · virgule, monnaie, échange de taille, clôture', async (t) => {
      const sizes = () => boutique.catalogue().variants.filter((v) => v.productId === 'p_lina').map((v) => v.stock).join(' ');
      const reaches = async (want) => { for (let i = 0; i < 40 && sizes() !== want; i++) await sleep(200); return sizes(); };
      const sold = () => boutique.sql('SELECT count(*) AS n, sum(amount_cents) AS s FROM sales WHERE merchant = ?', boutique.merchant)[0];
      const d = await boutique.till(t, 'tablet'), P = await boutique.printers(); await open(d);
      await d.hit('^Robe Lina'); await d.hit('^38 '); await d.hit('^−10 %$'); await d.hit('^Ajouter au ticket');
      await d.hit('^Encaisser'); await d.hit('^Espèces'); await d.write('#bq-cash-in', '400,5'); await d.hit('^Confirmer$');
      await changeStays(d, '22,50 MAD');
      assert.match(await paper(P, 0, /TOTAL/), /TOTAL\s+378,00 MAD[^]*Reçu\s+400,50 MAD[^]*Rendu\s+22,50 MAD/, 'la première vente d’une caisse neuve a déjà son reçu');
      assert.equal(await reaches('2 5 4 0'), '2 5 4 0');
      /* 378 payés pour 420 : la 40 coûte ce qu'elle a déjà payé. */
      await d.hit('^Échanges & avoirs$'); await d.hit('^Robe Lina 38'); await d.hit('^Taille$'); await d.hit('^Échanger la pièce');
      await d.hit('^40 '); await d.hit('^Choisir cet article');
      assert.match(flat(await d.text('#bq-exchm')), /Aucun écart/, 'rien à redemander à la cliente');
      await d.hit('^Confirmer l.échange$');
      assert.equal(await reaches('2 6 3 0'), '2 6 3 0', 'la 38 revient, la 40 sort');
      assert.deepEqual([sold().n, sold().s], [1, 37800], 'aucun argent de plus dans les livres');
      const n = P.all().length;
      await d.hit('^Plus$'); await d.hit('Fin de service|Clôture|Fermer la caisse'); await sleep(500);
      await d.write('#bqclo-count', '878'); await d.hit('^Fermer la caisse$'); await sleep(900);
      await d.tap('#bqzs-print');
      const z = (await P.after(n)).map((p) => flat(p.text)).join('\n');
      assert.match(z, /TOTAL ENCAISSÉ\s+378 MAD/, 'le rapport du jour sort à l’imprimante de la boutique'); assert.match(z, /LIVRAISONS/, 'et celui des livraisons avec lui');
      assert.deepEqual(d.errors.filter((e) => !/WebSocket/.test(e)), []);
    }),
  ]);
} finally { await Promise.all([resto.stop(), boutique.stop()]); }
process.exitCode = Math.max(await resto.S.finish({ exit: false }), await boutique.S.finish({ exit: false }));
process.exit();
