/* Kiwi AI · la fiscalité marocaine : chaque cas est refait à la main, le calcul est écrit à côté.
 * Les chiffres attendus viennent du texte de loi et d'une feuille, jamais du module lui-même. */
import assert from 'node:assert/strict';
import * as T from '../../assets/kiwi-ai/core/tax-ma.mjs';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('✓ ' + name); };
const dh = (x) => Math.round(x * 100);
const box = (r, code) => r.lines.find((l) => l.code === code) || {};

t('la table : chaque règle a une source, une date, et se lit au bon jour', () => {
  for (const r of T.TABLE) { assert.ok(T.SOURCES[r.src.ref], r.id); assert.match(r.from, /^20\d\d-\d\d-\d\d$/); assert.equal(r.sure, !r.check, r.id); }
  /* deux lignes d'une même règle ne se chevauchent jamais */
  for (const a of T.TABLE) for (const b of T.TABLE) if (a !== b && a.id === b.id) assert.ok((a.to && a.to < b.from) || (b.to && b.to < a.from), a.id);
  assert.equal(T.rule('ir.famille', '2026-12-31').value.each, dh(600));
  assert.equal(T.rule('ir.famille', '2027-01-01').value.each, dh(700));
  assert.throws(() => T.rule('carte.abattement', '2026-11-30'), /tax-rule/);
  assert.throws(() => T.rule('ir.bareme', '30/11/2026'), /tax-day/);
  assert.equal(T.sourceOf('cnss.jour', '2026-12-01').sure, false);
});

t('barème de l’impôt sur le revenu, 200 000 DH imposables, année par année', () => {
  /* 2026 : 0 + 2 000 + 4 000 + 6 000 + 27 200 + 7 400 = 46 600 · 2027 : 2 000 + 4 000 + 27 200 + 7 400 = 40 600
     2028 : 4 000 + 25 000 = 29 000 · 2029 : 7 000 + 14 000 = 21 000 · 2030 et 2031 : 9 000 + 10 000 = 19 000 */
  const want = { 2026: 46600, 2027: 40600, 2028: 29000, 2029: 21000, 2030: 19000, 2031: 19000, 2035: 19000 };
  for (const [y, v] of Object.entries(want)) assert.equal(T.irYear({ taxableCents: dh(200000), day: y + '-06-30' }).taxCents, dh(v), y);
  /* 2031 : la tranche à 20 % va jusqu'à 500 000 ; 600 000 = 9 000 + 70 000 + 30 000 */
  assert.equal(T.irYear({ taxableCents: dh(600000), day: '2031-06-30' }).taxCents, dh(109000));
  assert.equal(T.irYear({ taxableCents: dh(200000), dependents: 2, day: '2026-06-30' }).taxCents, dh(45400));
  assert.equal(T.irYear({ taxableCents: dh(200000), dependents: 9, day: '2026-06-30' }).taxCents, dh(43000), 'la réduction s’arrête à 3 600');
  assert.equal(T.irYear({ taxableCents: dh(39000), dependents: 3, day: '2026-06-30' }).taxCents, 0);
});

t('l’exemple publié par des experts-comptables (Upsilon, note LF 2027) : 120 000 brut, 6 000 de cotisations', () => {
  /* leur chiffre : 7 200 DH d'impôt en 2026, 1 900 en 2027 */
  const tax = (day, costs) => T.irYear({ taxableCents: dh(120000 - 6000 - costs), day }).taxCents;
  assert.equal(tax('2026-12-31', 30000), dh(7200)); assert.equal(tax('2027-12-31', 35000), dh(1900));
});

t('bulletin : 4 000 DH brut, novembre 2026', () => {
  /* CNSS 4,48 % = 179,20 · AMO 2,26 % = 90,40 · frais 35 % = 1 400 · imposable 2 330,40 (27 964,80 par an) : pas d'impôt */
  const p = T.payslip({ grossCents: dh(4000), day: '2026-11-30' });
  assert.deepEqual([p.cnssCents, p.amoCents, p.irCents, p.netCents], [17920, 9040, 0, 373040]);
  /* patron : 8,98 % = 359,20 · famille 6,40 % = 256 · AMO 4,11 % = 164,40 · formation 1,60 % = 64 → 843,60 */
  assert.deepEqual(p.employer, { cnss: 35920, famille: 25600, amo: 16440, formation: 6400 });
  assert.equal(p.employerCents, 84360);
  assert.equal(p.toCnssCents, 111320, '1 113,20 DH à verser à la CNSS');
});

t('bulletin : 10 000 DH brut, deux personnes à charge, avant et après la loi 2027', () => {
  /* déc. 2026 : CNSS 268,80 (plafond 6 000) · AMO 226 · frais 25 % = 2 500 · imposable 7 005,20 → 84 062,40 l'an
     impôt 2 000 + 4 000 + 1 218,72 = 7 218,72 → 601,56 par mois, moins 100 = 501,56 · net 9 003,64
     (la base annuelle n'est pas arrondie à la dizaine : c'est une retenue mensuelle) */
  const a = T.payslip({ grossCents: dh(10000), dependents: 2, day: '2026-12-31' });
  assert.deepEqual([a.cnssCents, a.amoCents, a.costsCents, a.irCents, a.netCents], [26880, 22600, 250000, 50156, 900364]);
  /* janv. 2027 : frais 45 % plafonnés à 35 000 / 12 = 2 916,67 · imposable 6 588,53 → 79 062,36 · impôt 1 906,24 → 158,85, moins 116,67 = 42,19 */
  const b = T.payslip({ grossCents: dh(10000), dependents: 2, day: '2027-01-31' });
  assert.deepEqual([b.costsCents, b.irCents, b.netCents], [291667, 4219, 946301]);
});

t('du net au brut, et le mois de toute une équipe', () => {
  for (const net of [3000, 3500, 4000, 6200, 9500, 15000]) for (const day of ['2026-11-30', '2027-01-31']) {
    const g = T.grossFor({ netCents: dh(net), dependents: 1, day });
    assert.ok(T.payslip({ grossCents: g, dependents: 1, day }).netCents >= dh(net));
    assert.ok(T.payslip({ grossCents: g - 1, dependents: 1, day }).netCents < dh(net));
  }
  const m = T.payrollMonth({ day: '2026-11-30', people: [{ id: 'a', name: 'Salma', grossCents: dh(4000) }, { id: 'b', name: 'Karim', grossCents: dh(10000), dependents: 2 }, { id: 'c', name: 'Aya', grossCents: dh(3000) }] });
  /* Karim : salarié 494,80 ; patron 538,80 + 640 + 411 + 160 = 1 749,80 → 2 244,60. Aya : 202,20 + 632,70 = 834,90. Avec Salma : 4 192,70 */
  assert.equal(m.cnssCents, 419270);
  assert.equal(m.irCents, 50156);
  /* 17,92 × 191 h = 3 422,72 */
  assert.equal(m.smigCents, 342272); assert.deepEqual(m.underSmig, ['Aya']);
  assert.equal(T.payrollMonth({ day: '2027-01-31', people: [] }).smigCents, null, 'SMIG 2027 inconnu : on ne l’invente pas');
});

const NOV = { from: '2026-11-01', to: '2026-11-30' };
const bill = (o) => ({ id: o.ref || 'x', supplier: 'Metro', ice: '001512345000067', ref: 'F-1', paidOn: '2026-11-12', method: 'transfer', family: 'goods', ...o });

t('TVA de novembre d’un restaurant, case par case', () => {
  const r = T.tvaReturn({ period: NOV, creditCents: dh(350.4),
    sales: [{ kind: 'resto', rate: 1000, ttcCents: dh(186543.5) }],   /* HT 169 585 → base 169 590 → taxe 16 959 */
    bills: [bill({ ref: 'A1', ttcCents: dh(12000), vatCents: dh(2000) }), bill({ ref: 'A2', supplier: 'Coca', ice: '002233445566778', ttcCents: dh(5500), vatCents: dh(500) }),
      bill({ ref: 'A3', supplier: 'Kiwi', ice: '009988776655443', family: 'service', ttcCents: dh(600), vatCents: dh(100) })] });
  assert.equal(box(r, '089').baseCents, dh(169590)); assert.equal(box(r, '089').taxCents, dh(16959));
  assert.equal(box(r, '146').taxCents, dh(2000)); assert.equal(box(r, '150').taxCents, dh(500)); assert.equal(box(r, '140').taxCents, dh(100));
  assert.equal(box(r, '182').taxCents, dh(2600)); assert.equal(box(r, '190').taxCents, dh(2950.4));
  assert.equal(r.dueCents, dh(14009), '16 959 − 2 950,40 = 14 008,60, arrondi au dirham supérieur');
  assert.equal(box(r, '200').taxCents, dh(14009)); assert.equal(box(r, '201').code, undefined);
});

t('TVA : ce que la loi refuse, et ce qui se répare encore', () => {
  const r = T.tvaReturn({ period: NOV, sales: [{ kind: 'resto', rate: 1000, ttcCents: dh(110000) }], bills: [
    bill({ ref: 'B1', ice: '', ttcCents: dh(2400), vatCents: dh(400) }),                                       /* pas d'ICE : réparable */
    bill({ ref: 'B2', method: 'cash', ttcCents: dh(6000), vatCents: dh(1000) }),                                /* espèces > 5 000 : perdu */
    bill({ ref: 'B3', supplier: 'Souk', ice: '111111111111111', method: 'cash', paidOn: '2026-11-20', ttcCents: dh(3000), vatCents: dh(500) }),   /* même jour, */
    bill({ ref: 'B4', supplier: 'Souk', ice: '111111111111111', method: 'cash', paidOn: '2026-11-20', ttcCents: dh(2400), vatCents: dh(400) }),   /* 5 400 au total */
    bill({ ref: 'B5', supplier: 'Souk', ice: '111111111111111', method: 'cash', paidOn: '2026-11-21', ttcCents: dh(4800), vatCents: dh(800) }),   /* un autre jour : bon */
    bill({ ref: 'B6', paidOn: '2026-12-03', ttcCents: dh(1200), vatCents: dh(200) }),                           /* payée en décembre */
    bill({ ref: 'B7', kind: 'fuel', ttcCents: dh(600), vatCents: dh(100) }),                                    /* carburant */
    bill({ ref: 'B8', ttcCents: dh(1000), vatCents: dh(70) }),                                                  /* 7,5 % : aucun taux de la loi */
    bill({ ref: 'B9', paidOn: '2025-10-15', ttcCents: dh(1200), vatCents: dh(200) }),                           /* plus d'un an */
    bill({ ref: 'C1', ttcCents: dh(1200), vatCents: dh(200) }), bill({ ref: 'C1', ttcCents: dh(1200), vatCents: dh(200) }),  /* la même deux fois */
  ] });
  const why = Object.fromEntries(r.refused.map((b) => [b.ref + (b.why.includes('twice') ? '-2' : ''), b.why.join()]));
  assert.deepEqual(why, { B1: 'no-ice', B2: 'cash', B3: 'cash', B4: 'cash', B6: 'paid-later', B7: 'fuel', B8: 'odd-rate', B9: 'too-old', 'C1-2': 'twice' });
  assert.equal(r.deductibleCents, dh(1000), 'B5 (800) et C1 une seule fois (200)');
  assert.deepEqual(r.refused.filter((b) => b.fix).map((b) => b.ref), ['B1', 'B6', 'B8']);
  assert.equal(r.dueCents, dh(9000));
});

t('TVA : une boutique à 20 %, un crédit qui se reporte, des ventes exonérées', () => {
  /* 24 000 TTC → 20 000 HT → 4 000 ; achats 5 400 de TVA → crédit 1 400 */
  const r = T.tvaReturn({ period: NOV, sales: [{ kind: 'shop', rate: 2000, ttcCents: dh(24000) }], exemptCents: dh(1234), bills: [bill({ ttcCents: dh(32400), vatCents: dh(5400) })] });
  assert.equal(box(r, '080').taxCents, dh(4000)); assert.equal(r.dueCents, 0); assert.equal(r.creditOutCents, dh(1400)); assert.equal(box(r, '201').taxCents, dh(1400));
  assert.equal(box(r, '030').baseCents, dh(1240)); assert.equal(box(r, '010').baseCents, dh(21240));
  const empty = T.tvaReturn({ period: NOV });
  assert.equal(empty.dueCents, 0); assert.equal(empty.creditOutCents, 0);
});

t('le seuil de TVA d’un commerce : où il en est, quand il le passerait', () => {
  /* 1 500 000 au 30 sept. (273 jours sur 365) → rythme 2 005 494,5 ; reste 500 000 à 5 494,5 par jour = 91 jours → 30 décembre */
  const s = T.tvaThreshold({ family: 'commerce', yearCents: dh(1500000), day: '2026-09-30' });
  assert.equal(s.paceCents, 200549451); assert.equal(s.willCross, true); assert.equal(s.crossDay, '2026-12-30');
  assert.equal(T.tvaThreshold({ family: 'commerce', yearCents: dh(900000), day: '2026-09-30' }).crossDay, null);
});

t('auto-entrepreneur : 4e trimestre 2026, commerce', () => {
  /* 96 430 encaissés × 0,5 % = 482,15 · impôt des trois premiers trimestres 1 400 → année 1 882,15 → tranche 1 001 à 2 500 : 570 par trimestre
     482,15 + 570 = 1 052,15 → 1 053 */
  const r = T.aeReturn({ period: { from: '2026-10-01', to: '2026-12-31' }, goodsCents: dh(96430), goodsCardCents: dh(50000), beforeTaxCents: dh(1400) });
  assert.deepEqual([r.taxCents, r.dutyCents, r.dueCents, r.savedCents], [48215, 57000, 105300, 0], 'pas d’avantage carte avant 2027');
});

t('auto-entrepreneur : 1er trimestre 2027, la part par carte compte pour moitié', () => {
  /* 100 000 dont 40 000 par carte → base 80 000 → 400 au lieu de 500 · année projetée 1 600 → 570 · total 970 */
  const r = T.aeReturn({ period: { from: '2027-01-01', to: '2027-03-31' }, goodsCents: dh(100000), goodsCardCents: dh(40000) });
  assert.deepEqual([r.goodsBaseCents, r.taxCents, r.savedCents, r.dutyCents, r.dueCents], [dh(80000), 40000, 10000, 57000, 97000]);
  /* services : 1 % ; 30 000 → 300 → année 1 200 → 570 */
  const s = T.aeReturn({ period: { from: '2027-01-01', to: '2027-03-31' }, servicesCents: dh(30000) });
  assert.deepEqual([s.taxCents, s.dueCents, s.capCents], [30000, 87000, dh(200000)]);
});

t('droit complémentaire : les bords de chaque tranche', () => {
  const q = (x) => T.healthDuty(dh(x), '2026-06-30').quarterCents / 100;
  assert.deepEqual([0, 499.99, 500, 1000, 1001, 2500, 5000, 10000, 25000, 50000, 50001].map(q), [300, 300, 390, 390, 570, 570, 720, 1050, 1500, 2250, 3600]);
});

t('contribution professionnelle unique d’un café, 2026 puis 2027 avec la carte', () => {
  /* 480 000 × 20 % = 96 000 → 9 600 ; droit 4 200 → 13 800 */
  const a = T.cpuYear({ day: '2026-12-31', items: [{ activity: 'restaurant', turnoverCents: dh(480000), cardCents: dh(240000) }] });
  assert.deepEqual([a.taxCents, a.dutyCents, a.dueCents, a.over], [dh(9600), dh(4200), dh(13800), false]);
  /* 2027, la moitié par carte : base 360 000 × 20 % = 72 000 → 7 200 ; droit 4 200 → 11 400, soit 2 400 de moins */
  const b = T.cpuYear({ day: '2027-12-31', items: [{ activity: 'restaurant', turnoverCents: dh(480000), cardCents: dh(240000) }] });
  assert.deepEqual([b.taxCents, b.dueCents, b.savedCents], [dh(7200), dh(11400), dh(2400)]);
  assert.equal(T.cpuYear({ day: '2026-12-31', items: [{ activity: 'restaurant', turnoverCents: dh(520000) }] }).over, true, 'un café est un service : 500 000');
});

t('société et résultat réel : l’impôt, ou le minimum quand il est plus haut', () => {
  const is = (profit) => T.profitYear({ day: '2026-12-31', company: true, turnoverCents: dh(1800000), profitCents: dh(profit) });
  assert.equal(is(150000).dueCents, dh(30000)); assert.equal(is(-20000).dueCents, dh(4500), '0,25 % de 1 800 000'); assert.equal(is(-20000).onMinimum, true);
  assert.equal(T.profitYear({ day: '2026-12-31', company: true, turnoverCents: dh(400000), profitCents: 0 }).dueCents, dh(3000), 'jamais moins de 3 000');
  assert.equal(T.profitYear({ day: '2026-12-31', company: true, turnoverCents: dh(400000), profitCents: 0, monthsOpen: 20 }).dueCents, 0, 'les 36 premiers mois');
  assert.equal(T.profitYear({ day: '2026-12-31', turnoverCents: dh(400000), profitCents: 0 }).dueCents, dh(1500));
});

t('comparer les régimes d’une épicerie : 450 000 DH, 60 000 de bénéfice', () => {
  /* AE : 2 250 + droit 2 280 = 4 530 · CPU : 27 000 → 2 700 + 2 880 = 5 580 · réel 2026 : 60 000 → 2 000 · IS : 12 000 */
  const c = T.compareRegimes({ day: '2026-12-31', family: 'commerce', activity: 'alimentation', turnoverCents: dh(450000), profitCents: dh(60000) });
  assert.deepEqual(Object.fromEntries(c.list.map((r) => [r.id, r.dueCents / 100])), { ae: 4530, cpu: 5580, rns: 2000, rnr: 2000, is: 12000 });
  const big = T.compareRegimes({ day: '2026-12-31', family: 'commerce', activity: 'autreCommerce', turnoverCents: dh(2500000), profitCents: dh(300000) });
  assert.deepEqual(big.list.filter((r) => r.open).map((r) => r.id), ['rnr', 'is']);
});

t('échéances de janvier 2027 : la paie, la TVA, et le dimanche 31 reporté au lundi', () => {
  const d = T.dueDates({ regime: 'is', vat: 'month', staff: true }, '2026-12-25', '2027-01-31').map((x) => [x.kind, x.due, x.until, x.sure]);
  assert.deepEqual(d, [['ir-salaires', '2026-12-31', '2026-12-31', true], ['is-acompte', '2026-12-31', '2026-12-31', true], ['tva', '2026-12-31', '2026-12-31', true],
    ['cnss', '2027-01-10', '2027-01-12', false], ['ir-salaires', '2027-01-31', '2027-02-01', true], ['tva', '2027-01-31', '2027-02-01', true]]);
  /* le 10 janvier 2027 est un dimanche, le 11 est férié : mardi 12 */
  assert.deepEqual(T.movedDay('2026-10-31'), { day: '2026-11-02', moved: true, saturday: false });
  assert.deepEqual(T.movedDay('2027-02-27'), { day: '2027-02-27', moved: false, saturday: true });
});

t('échéances : auto-entrepreneur, forfait et trimestre de TVA sur un an', () => {
  const ids = (p, a, b) => T.dueDates(p, a, b).map((x) => x.id + ' ' + x.due);
  assert.deepEqual(ids({ regime: 'ae' }, '2027-01-01', '2027-12-31'), ['ae:2026-T4 2027-01-31', 'ae:2027-T1 2027-04-30', 'ae:2027-T2 2027-07-31', 'ae:2027-T3 2027-10-31']);
  assert.deepEqual(ids({ regime: 'cpu' }, '2027-01-01', '2027-12-31'), ['cpu:2026 2027-03-31']);
  assert.deepEqual(ids({ regime: 'rns', vat: 'quarter' }, '2027-01-01', '2027-06-30'), ['cm:2026 2027-01-31', 'tva:2026-T4 2027-01-31', 'ir:2026 2027-04-30', 'tva:2027-T1 2027-04-30']);
});

t('le prix d’un retard de TVA', () => {
  /* 10 000 dus, 10 jours : dépôt 5 % = 500, paiement 20 % + 5 % = 2 500 → 3 000. 45 jours : 1 500 + 2 000 + 500 + 50 = 4 050 */
  assert.equal(T.lateCost({ dueCents: dh(10000), daysLate: 10, kind: 'tva', day: '2027-01-31' }).totalCents, dh(3000));
  assert.equal(T.lateCost({ dueCents: dh(10000), daysLate: 45, kind: 'tva', day: '2027-01-31' }).totalCents, dh(4050));
  assert.equal(T.lateCost({ dueCents: dh(500), daysLate: 5, kind: 'ae', day: '2027-01-31' }).totalCents, dh(150), 'auto-entrepreneur : minimum 100, plus 5 % et 5 %');
  assert.equal(T.lateCost({ dueCents: dh(500), daysLate: 0, kind: 'ae', day: '2027-01-31' }).totalCents, 0);
});

console.log(`tax-ma: ${n} groupes, tout est juste`);
