#!/usr/bin/env node
/* Une carte cadeau vendue sur une caisse, scannée sur l'autre (25 déc. 2026).
 *
 *   node tools/gift-card-two-tills-browser-test.mjs
 *
 * La douchette perd souvent le tiret du code (« CC2KD… » pour « CC-2KD… »), ou écrit « 6 » à sa place sur un
 * clavier AZERTY. Sur la caisse qui avait vendu la carte, tout allait bien : elle la connaît. Sur l'autre, la
 * question partait telle quelle et le registre répondait qu'aucune carte n'a ce code. Et sans réseau, la caisse
 * disait la même chose, alors que personne n'avait pu vérifier. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const scan = async (d, code) => { for (const c of code) await d.page.keyboard.press(c, { delay: 1 }); await d.page.keyboard.press('Enter'); await sleep(900); };
const opened = async (d, float) => { await d.hit('^Ouvrir la caisse$'); await d.keys(String(float)); await d.hit('.', { sel: '[data-w=commit]' }); await d.until(() => !document.querySelector('k-cash-count')); await sleep(700); };
const toCard = async (d, id) => {
  await d.hit('.', { sel: `[data-bq-item=${id}]` }); await sleep(400); if (await d.see('#bq-sheet-add')) await d.hit('.', { sel: '#bq-sheet-add' }); await sleep(400);
  await d.hit('^Encaisser'); await d.hit('.', { sel: '[data-bq-m=avoir]' }); await sleep(500);
};
const until = async (read, want, ms = 12000) => { let v; for (let i = 0; i < ms / 200; i++) { v = read(); if (v === want) return v; await sleep(200); } return v; };

const shop = await openShop({ type: 'boutique', name: 'deux-caisses-carte' });
const cards = () => shop.sql('SELECT code, balance_cents b FROM store_credits ORDER BY rowid').map((r) => ({ ...r }));
const left = (code) => () => cards().find((c) => c.code === code)?.b;
try {
  let a = null, b = null;
  const sold = async (n) => {
    await a.hit('^Plus$'); await sleep(800); await a.hit('^Carte cadeau$'); await sleep(800); await a.hit(`^${n} MAD$`); await sleep(300); await a.hit('.', { sel: '[data-gc-method=cash]' }); await sleep(300);
    await a.hit('^Vendre la carte'); await sleep(2200); await a.hit('^Terminé$'); await sleep(600); return cards().at(-1).code;
  };

  await shop.S.run('vendue sur la première caisse, elle paie sur la seconde : tiret perdu, puis « 6 » d’un clavier AZERTY', async (t) => {
    a = await shop.till(null, 'tablet'); b = await shop.till(null, 'tablet'); t.watch(a.page); t.watch(b.page);
    await opened(a, 300); await opened(b, 200);
    const one = await sold(300), two = await sold(200);
    assert.match(one, /^CC-[0-9A-Z]{12}$/);
    await toCard(b, 'p_foulard'); await scan(b, one.replace('-', '').toLowerCase());
    assert.equal(await until(left(one), 15050), 15050, 'sans son tiret : 149,50 pris sur les 300');
    await b.until(() => !document.querySelector('#bq-pay-veil.is-open')); await b.page.keyboard.press('Escape'); await sleep(500);
    await toCard(b, 'p_ceinture'); await scan(b, two.replace('CC-', 'cc6').toLowerCase());
    assert.equal(await until(left(two), 8000), 8000, 'un « 6 » à la place du tiret : 120 pris sur les 200');
    assert.equal(left(one)(), 15050, 'et l’autre carte n’a pas bougé');
  });

  await shop.S.run('sans réseau : la caisse dit qu’elle n’a pas pu vérifier, pas que la carte n’existe pas', async (t) => {
    t.watch(a.page); t.watch(b.page);
    const code = await sold(100); await b.page.bringToFront(); await b.page.keyboard.press('Escape'); await sleep(400);
    await toCard(b, 'p_sac'); await b.page.setOfflineMode(true); await sleep(300); await scan(b, code); await sleep(1500);
    const why = await b.text('#bq-av-err');
    assert.match(why, /Pas de réponse du réseau/); assert.doesNotMatch(why, /Aucune carte|Aucun avoir/);
    assert.equal(left(code)(), 10000, 'rien n’est pris');
    await b.page.setOfflineMode(false); await sleep(1500); await scan(b, code);
    await sleep(1500); assert.match(await b.text('#bq-pay-veil'), /790\s?MAD/, 'le réseau revenu, la même carte est acceptée : restent 790 MAD sur le sac à 890');
    assert.equal(left(code)(), 10000, 'tant que la vente n’est pas finie, la carte garde son argent');
    await b.hit('.', { sel: '[data-bq-m=especes]' }); await b.hit('.', { sel: '#bq-cash-ok' });
    assert.equal(await until(left(code), 0), 0, 'la vente finie, les 100 MAD de la carte sont pris');
  });
} finally { await shop.stop(); await shop.S.finish(); }
