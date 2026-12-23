#!/usr/bin/env node
/* Les guides par métier (content/site/topics/guides.mjs) : chaque exemple est
 * recalculé ici à partir de ses données de départ, puis cherché tel quel dans
 * les trois langues. Un commerçant refait ces calculs avec ses chiffres : une
 * erreur dans l'exemple devient une erreur dans ses prix. */
import assert from 'node:assert/strict';
import G from '../content/site/topics/guides.mjs';
import PRICE, { SURVEY, SUMS, BASIC, DRAWER_HALF, TABLET_FROM, READ_ON } from '../content/site/topics/price.mjs';
import PRICING from '../content/site/topics/pricing.mjs';
import { prices } from './landing-pricing.mjs';
import { TOPICS } from '../content/site/topics/manifest.mjs';

let n = 0;
const flat = (v) => JSON.stringify(v).replace(/\u00a0/g, ' ');
const show = (locale, value, digits = 0) => value.toLocaleString(locale === 'en' ? 'en-US' : 'fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace(/[\u202f\u00a0]/g, ' ');
const pct = (locale, value, digits = 0) => show(locale, value * 100, digits) + (locale === 'fr' ? ' %' : '%');
/* Chaque nombre attendu est dans la page, entier (« 12 » n'est pas trouvé dans « 120 »). */
function has(guide, expected) {
  for (const locale of ['fr', 'en', 'ar']) {
    const text = flat(G[guide][locale]);
    for (const [label, make] of Object.entries(expected)) {
      const want = make(locale).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      assert.ok(new RegExp(`(?<![\\d.,])${want}(?![\\d]|[.,]\\d)`).test(text), `${guide} ${locale} · ${label} : ${make(locale)} attendu`);
      n++;
    }
  }
}
const rowsOf = (guide) => G[guide].en.sections.find((s) => s.kind === 'table').rows;
const num = (v) => Number(String(v).replace(/[^\d.]/g, ''));

{ // Boutique : une robe achetée 140, vendue 320
  const rows = rowsOf('gBoutique').map((r) => [r[0], ...r.slice(1).map(num)]);
  let got = 0, sold = 0;
  for (const [size, received, out, rate, left] of rows) {
    assert.equal(received - out, left, `${size} : le reste`); assert.equal(Math.round(out / received * 100), rate, `${size} : l'écoulement`);
    got += received; sold += out; n += 2;
  }
  assert.equal(3 + 12 + 7 + 2, got, 'la prochaine commande fait le même nombre de pièces');
  const left = got - sold, off = 320 * 0.7;
  has('gBoutique', { 'écoulement total': (l) => pct(l, sold / got), 'argent immobilisé': (l) => show(l, left * 140), 'marge': (l) => show(l, 320 - 140), 'prix remisé': (l) => show(l, off), 'marge remisée': (l) => show(l, off - 140), 'part de marge perdue': (l) => pct(l, 1 - (off - 140) / (320 - 140)), 'rentrée d’argent': (l) => show(l, left * off) });
}
{ // Épicerie
  let sales = 0, gain = 0, oil = 0;
  for (const r of rowsOf('gEpicerie')) {
    const [cost, price, margin, sold, earned] = r.slice(1).map(num);
    assert.equal(Math.round((price - cost) * sold), earned, `${r[0]} : le gain`);
    assert.ok(Math.abs((price - cost) / price * 100 - margin) < 0.06, `${r[0]} : la marge`);
    sales += price * sold; gain += earned; if (/Oil/.test(r[0])) oil = price * sold; n += 2;
  }
  has('gEpicerie', { 'ventes': (l) => show(l, sales), 'ventes d’huile': (l) => show(l, oil), 'gain': (l) => show(l, gain), 'marge totale': (l) => pct(l, gain / sales, 1), 'prix à +20 % de l’achat': (l) => show(l, 8 * 1.2, 2), 'marge réelle': (l) => pct(l, (9.6 - 8) / 9.6, 1), 'yaourts': (l) => show(l, 94 * 2.5 - 200), 'part du gain perdue': (l) => pct(l, 1 - (94 * 2.5 - 200) / 50) });
  assert.equal(8 / 0.8, 10); n++;
}
{ // Décoration : 40 vases à 60, transport 480, 3 cassés
  const cost = Math.round((40 * 60 + 480) / 37 * 100) / 100, ht = cost / 0.5, tag = 189 / 1.2, off = tag * 0.9;
  has('gMaison', { 'coût': (l) => show(l, cost, 2), 'prix HT': (l) => show(l, ht, 2), 'prix TTC': (l) => show(l, ht * 1.2, 2), 'prix faux': (l) => show(l, 60 / 0.5 * 1.2), 'marge fausse': (l) => pct(l, (120 - cost) / 120), 'marge à l’étiquette': (l) => pct(l, (tag - cost) / tag, 1), 'marge remisée': (l) => pct(l, (off - cost) / off, 1) });
}
{ // Hôtel : 8 chambres, 30 nuits, 150 vendues, 120 000 MAD
  const nights = 8 * 30, adr = 120000 / 150, fee = 90 * adr * 0.15;
  has('gHotel', { 'nuits': (l) => show(l, nights), 'occupation': (l) => pct(l, 150 / nights, 1), 'prix moyen': (l) => show(l, adr), 'RevPAR': (l) => show(l, 120000 / nights), 'commission': (l) => show(l, fee), 'net': (l) => show(l, 120000 - fee), 'RevPAR net': (l) => show(l, (120000 - fee) / nights), 'RevPAR plus cher': (l) => show(l, Math.floor(880 * 0.58)), 'nuit en direct': (l) => show(l, adr * 0.15), 'dix nuits': (l) => show(l, adr * 0.15 * 10) });
}
{ // Pressing : 18 000 de charges, 1 500 pièces, 3 par pièce, 22 l'une
  const fixed = 5000 + 10000 + 2500 + 500, cost = fixed / 1500 + 3, need = Math.ceil(fixed / (22 - 3));
  has('gPressing', { 'charges': (l) => show(l, fixed), 'par pièce': (l) => show(l, fixed / 1500, 2), 'coût': (l) => show(l, cost, 2), 'marge': (l) => pct(l, (22 - cost) / 22, 1), 'seuil': (l) => show(l, need), 'par jour': (l) => show(l, Math.ceil(need / 26)) });
  assert.equal(fixed / 1500 / 3, 4, 'les charges fixes pèsent quatre fois les produits'); n++;
}
{ // « Combien coûte une caisse » : le relevé, le calcul sur deux ans, et les mêmes nombres partout
  assert.deepEqual([BASIC.month, BASIC.year], [prices[0].monthly, prices[0].total], 'les prix de Basic sont ceux des tarifs publiés');
  assert.match(PRICING.fr.faq.find(([q]) => /annuel/.test(q))[1].replace(/\s/g, ' '), new RegExp(`${show('fr', BASIC.year)} MAD pour Basic`), 'le prix annuel de Basic est celui de la page Tarifs');
  const { printer, drawer, scanner, screen, pack } = SURVEY;
  for (const [name, [low, high, mid, count]] of Object.entries(SURVEY)) { assert.ok(low <= mid && mid <= high && count > 0, `${name} : le milieu est entre les extrêmes`); n++; }
  assert.ok(drawer[0] <= DRAWER_HALF[0] && DRAWER_HALF[0] <= drawer[2] && drawer[2] <= DRAWER_HALF[1] && DRAWER_HALF[1] <= drawer[1]);
  const small = 699 + 499 + 599, two = 1188 * 2;
  assert.deepEqual([small, two, small + two, 6099 + two], [printer[2] + drawer[2] + scanner[2], SUMS.software, SUMS.own, SUMS.pack]);
  assert.ok(Math.abs(SUMS.about - small) <= 50, 'le total annoncé en haut est l’arrondi du tableau'); assert.equal(SUMS.fee, 4800); assert.equal(SUMS.tax, 1200); n += 5;
  const all = [...printer, ...drawer, ...scanner, ...screen, ...pack, ...DRAWER_HALF, TABLET_FROM, SUMS.about, small, two, SUMS.own, SUMS.pack, SUMS.fee, SUMS.tax, BASIC.month, BASIC.year];
  for (const locale of ['fr', 'en', 'ar']) {
    const text = flat(PRICE[locale]);
    for (const value of all) { assert.ok(new RegExp(`(?<![\\d.,])${show(locale, value)}(?!\\d|[.,]\\d)`).test(text), `prix ${locale} : ${show(locale, value)} attendu`); n++; }
    assert.ok(text.includes(String(+READ_ON.slice(8))) && text.includes(READ_ON.slice(0, 4)), `prix ${locale} : la date du relevé est écrite`); n++;
    assert.ok(flat(PRICING[locale]).includes(show(locale, SUMS.about)), `tarifs ${locale} : le même total que la page des prix`); n++;
  }
}
/* Les trois langues portent le même tableau. */
for (const id of TOPICS.filter((t) => t.guide).map((t) => t.id)) {
  const table = (l) => G[id][l].sections.find((s) => s.kind === 'table');
  const digits = (l) => flat([...table(l).rows, table(l).foot].map((r) => r.slice(1))).replace(/[^\d×÷+\]]/g, '');
  for (const l of ['en', 'ar']) { assert.equal(digits(l), digits('fr'), `${id} ${l} : les mêmes chiffres qu’en français`); n++; }
}
console.log(`site-guides-math-test: ${n} vérifications tenues`);
