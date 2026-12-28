#!/usr/bin/env node
/* « Où est passé l'argent des ventes » : ce que la carte promet au patron.
 * Le calcul est gardé par reports-money-test.mjs ; ici, la lecture : les parts
 * sur 100 s'additionnent, cinq familles au plus, aucun texte dans le dessin,
 * chaque manque se dit, et la feuille imprimée reçoit les styles de la carte. */
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import assert from 'node:assert/strict';
const ROOT = path.resolve(import.meta.dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('  ✓', name); };
const c = (x) => Math.round(x * 100);
function view(lang = 'fr') {
  const at = { fr: 0, en: 1, ar: 2 }[lang], on = {};
  const document = { getElementById: () => ({}), querySelector: (q) => (/data-nav/.test(q) ? { hidden: false } : null), addEventListener: (k, f) => { on[k] = f; }, head: { appendChild() {} }, createElement: () => ({}) };
  const window = { KiwiReportViews: { L: (...t) => t[at], esc: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'), pctTxt: (v) => Math.round(v) + ' %', mad0: (v) => Math.round(v / 100).toLocaleString('fr-FR') + ' MAD' } };
  vm.runInNewContext(read('assets/pages-pro/reports-money.js'), { window, document, getComputedStyle: () => ({ display: 'block' }) });
  return window.KiwiReportMoney;
}
function money({ sales, goods, staff = 0, fixed = 0, others = [], cap = null, stockBought = 0, unexplained = 0, stock = 0, owed = 0, opening = false, unpriced = 0, oneDay = false }) {
  const ot = others.reduce((t, x) => t + x, 0), cash = sales - goods - stockBought - unexplained - staff - fixed - ot + (cap ? cap.own + cap.loan - cap.draw - cap.repay : 0), value = opening ? cash + stock + owed : null;
  const cats = ['social', 'equipment', 'packaging', 'marketing', 'transport', 'taxes', 'repairs', 'other'];
  return { sales: c(sales), goodsSold: c(goods), staff: c(staff), fixed: c(fixed), others: others.map((x, i) => ({ cat: cats[i], cents: c(x) })), stockBought: c(stockBought), unexplained: c(unexplained), cash: c(cash), value: value == null ? null : c(value), basis: opening ? 'since-opening' : 'renewed', stock: { cents: c(stock), units: 10, unpriced }, owed: { cents: c(owed) }, oneDay, perDay: { days: 31 },
    capital: cap ? { own: c(cap.own), loan: c(cap.loan), draw: c(cap.draw), repay: c(cap.repay), debt: c(cap.loan - cap.repay) } : null, result: cap && value != null ? c(value - cap.own + cap.draw - cap.loan + cap.repay) : null };
}
const V = view(), html = (m, v = V) => v.render({ showCost: true, money: m });
const first = (h) => h.split('</section>')[0];
const rows = (h) => [...first(h).matchAll(/data-mn-row[^>]*>.*?<small>([^<]*)<\/small>/g)].map((x) => (/moins de 1/.test(x[1]) ? 0 : parseInt(x[1], 10)));
const add = (l) => l.reduce((t, x) => t + x, 0);
const MONTH = { sales: 182645, goods: 74607, staff: 13000, fixed: 12399, others: [3300, 1150, 940, 700, 620, 480] };

ok('les parts de n\'importe quel mois s\'additionnent à 100', () => {
  for (let i = 1; i < 400; i++) {
    const list = Array.from({ length: 1 + (i % 6) }, (_, k) => ({ cents: 1 + ((i * 7919 + k * 104729) % 99991) }));
    for (const T of [100, 131, 7]) assert.equal(add(V.parts(list, T)), T);
  }
  assert.equal(add(rows(html(money(MONTH)))), 100);
});
ok('la phrase dit la même part que la ligne « Ce qui vous reste »', () => {
  const h = html(money(MONTH)); assert.match(h, /Sur 100 MAD vendus, il vous en reste <b>41<\/b>/); assert.equal(rows(h).at(-1), 41);
});
ok('les parts du détail s\'additionnent à celle de leur famille', () => {
  const h = first(html(money({ ...MONTH, unexplained: 900, stockBought: 5000 })));
  const kids = [...h.matchAll(/class="mn-kids"[^>]*>(.*?)<\/div>/gs)].map((x) => [...x[1].matchAll(/<small>([^<]*)<\/small>/g)].map((y) => (/moins/.test(y[1]) ? 0 : parseInt(y[1], 10))));
  rows(h).forEach((share, i) => { if (kids[i].length) assert.equal(add(kids[i]), share); });
});
ok('quatorze destinations tiennent en cinq familles, aucune perdue', () => {
  const h = first(html(money({ ...MONTH, opening: true, stockBought: 9000, unexplained: 700, others: [1, 2, 3, 4, 5, 6, 7, 8], cap: { own: 50000, loan: 20000, draw: 4000, repay: 1000 } })));
  assert.equal((h.match(/data-mn-row/g) || []).length, 5); assert.equal((h.match(/<li>/g) || []).length, 3 + 2 + 8 + 2);
});
ok('aucun texte dans le dessin, et le dessin est caché aux lecteurs d\'écran', () => {
  const svg = html(money(MONTH)).match(/<svg class="mn-svg".*?<\/svg>/s)[0];
  assert.doesNotMatch(svg, /<text|<tspan/); assert.match(svg, /aria-hidden="true"/);
});
ok('un mois en perte : le manque en rouge, les coûts pour 100 vendus, pas de ligne « reste »', () => {
  const h = first(html(money({ sales: 22071, goods: 9784, staff: 11418, fixed: 5652, others: [2100] })));
  assert.match(h, /Il manque/); assert.match(h, /mn-n bad/); assert.match(h, /atteignent <b>131 MAD<\/b>/); assert.equal(add(rows(h)), 131); assert.doesNotMatch(h, /Ce qui vous reste/);
});
ok('l\'argent apporté change la phrase : « entrés dans le commerce », jamais « vendus »', () => {
  const h = first(html(money({ ...MONTH, cap: { own: 50000, loan: 0, draw: 0, repay: 0 } })));
  assert.match(h, /entrés dans le commerce/); assert.doesNotMatch(h, /100 MAD vendus/);
});
ok('aucune vente : pas de part sur 100, pas de division par zéro', () => {
  const h = html(money({ sales: 0, goods: 0, fixed: 819 })); assert.match(h, /Aucune vente sur cette période/); assert.doesNotMatch(h, /NaN|Infinity|sur 100/);
  assert.match(html(money({ sales: 0, goods: 0 })), /Aucune vente ni dépense/);
});
ok('une période de remboursements se dit, elle ne disparaît pas', () => {
  const h = html(money({ sales: -50, goods: 0 })); assert.match(h, /Remboursements, au-delà des ventes/); assert.doesNotMatch(h, /Aucune vente ni dépense|NaN/);
});
ok('des prix d\'achat incomplets : le reste est dit trop beau', () => {
  assert.match(V.render({ showCost: true, totals: { cur: { costCoverage: 62 } }, money: money(MONTH) }), /connus sur 62 % des ventes/);
  assert.doesNotMatch(V.render({ showCost: true, totals: { cur: { costCoverage: 100 } }, money: money(MONTH) }), /connus sur/);
});
ok('un chèque pas encaissé est une part de ce qui reste, jamais un ajout', () => {
  const m = money({ ...MONTH, opening: true, stock: 9000, owed: 0 }); m.owed = { cents: c(5000), inCash: c(5000) };
  const value = html(m).split('</section>')[1], n = [...value.matchAll(/mn-row".*?<bdi>([\d\s\u202f\u00a0]+)/gs)].map((x) => Number(x[1].replace(/\D/g, '')));
  assert.equal(add(n), m.value / 100); assert.match(first(html(m)), /En chèques pas encore encaissés/);
});
ok('Glovo : la vente est comptée, son argent a sa date (Browse, 28 déc.)', () => {
  const m = money({ ...MONTH, stock: 9000, owed: 0 }); m.owed = { cents: c(5214), inCash: c(5214), platforms: c(5214) };
  m.platforms = { waiting: [{ id: 'glovo', name: '', at: '2027-01-01', cents: c(5214), inPeriod: c(5214) }], paid: [{ id: 'pfx', name: 'Mon <Panier>', at: '2026-12-16', cents: c(800), inPeriod: 0 }] };
  const h = html(m); assert.match(h, /Chez Glovo, versement le 01\/01/); assert.match(h, /À recevoir, versement le 01\/01/); assert.match(h, /Mon &lt;Panier/); assert.match(h, /Versement du 16\/12/);
  assert.doesNotMatch(h, /chèques pas encore encaissés/); assert.match(V.render({ showCost: true, totals: { cur: {} }, money: { ...m, goodsSold: null } }), /Versement du 16\/12/, 'même sans prix d’achat');
});
ok('ce qui demande un geste reste visible, fiche fermée', () => {
  const h = html(money({ ...MONTH, unexplained: 7200, stock: 100, unpriced: 12 })); const shut = h.replace(/<div class="mn-kids".*?<\/div>\s*(?=<button|<\/div>)/gs, '');
  assert.match(shut, /de marchandise à vérifier/); assert.match(shut, /12 pièce\(s\) en stock sans prix d’achat/);
});
ok('sans prix d\'achat, la carte ne devine rien', () => {
  const h = V.render({ showCost: true, money: { sales: c(100), goodsSold: null } }); assert.match(h, /Combien vous reste-t-il/); assert.doesNotMatch(h, /mn-svg|mn-n/);
  assert.equal(V.render({ showCost: false, money: money(MONTH) }), '');
});
ok('valeur du commerce : le compte retombe sur le résultat du serveur', () => {
  const m = money({ ...MONTH, opening: true, stock: 9000, owed: 500, cap: { own: 50000, loan: 20000, draw: 4000, repay: 1000 } });
  assert.equal(m.value - c(46000) - c(19000), m.result); assert.match(html(m), /Gagné depuis l’ouverture/);
});
ok('anglais et arabe : aucune phrase française ne reste', () => {
  for (const lang of ['en', 'ar']) assert.doesNotMatch(html(money({ ...MONTH, unexplained: 10, oneDay: true, cap: { own: 1, loan: 1, draw: 1, repay: 1 }, opening: true, stock: 5 }), view(lang)), /Marchandise|Salaires|Ce qui|Voir |commerce/);
});
ok('« Voir depuis l\'ouverture » demande de la première vente à aujourd\'hui, deux vraies dates', () => {
  const m = money(MONTH); m.opened = '2026-10-19'; assert.match(html(m), /data-action="rp-since" data-arg="2026-10-19"/);
  m.opened = ''; assert.doesNotMatch(html(m), /rp-since/);
  const src = read('assets/pages-pro/reports-hub.js').match(/handlers\['rp-since'\] = (.*?);\n/s)[1], state = { data: { money: { today: 0.538 }, period: { today: '2026-12-20' } } }; let n2 = 0;
  vm.runInNewContext('(' + src + ')', { state, load: () => { n2++; } })(null, '2026-10-19');
  assert.deepEqual([state.preset, state.from, state.to, n2], ['personnalise', '2026-10-19', '2026-12-20', 1]);
});
ok('la feuille imprimée reçoit les styles de la carte, tout ouvert', () => {
  assert.match(read('assets/pages-pro/reports-views.js'), /KiwiReportMoney\?\.styles\?\.\(\)/); assert.match(V.styles(), /\.mn-kids\[hidden\]\{display:grid\}/);
});
console.log(`\n✓ rapport d'argent : ${n} vérifications`);
