/* Kiwi AI · la fiscalité marocaine, écrite une seule fois · assets/kiwi-ai/core/tax-ma.mjs
 * ---------------------------------------------------------------------------
 * Chaque taux, seuil et échéance vit dans TABLE : daté, avec le texte officiel
 * d'où il vient. Les calculs plus bas ne contiennent aucun chiffre de loi, ils
 * lisent la table au jour voulu. Une loi change : on ajoute une ligne datée, on
 * ne réécrit jamais l'ancienne (la TVA de novembre 2026 se calcule encore en 2029).
 *
 * `check` : pas lu dans un texte officiel, ou texte ambigu. L'écran et
 * l'assistant disent alors « à confirmer », jamais le chiffre tout seul.
 *
 * Pur : ni réseau, ni horloge, ni DOM. Montants en centimes entiers, taux en
 * points de base (10 % = 1000). Le même fichier sert le serveur
 * (functions/api/agent/), les écrans et le calculateur public.
 * Preuves : tools/kiwi-ai/tax-ma-test.mjs (cas refaits à la main). */

export const READ_ON = '2026-12-24', FIRST_DAY = '2026-01-01', LAST_LAW = 2027;   /* la dernière loi de finances lue : au-delà, les taux se vérifient */
export const SOURCES = {
  cgi: { title: 'Code général des impôts 2026 (DGI)', url: 'https://www.finances.gov.ma/Publication/dgi/2025/CGI-2026-FR.pdf' },
  lf27: { title: 'Loi de finances 2027, loi 60-26, BO 7568 bis du 11 décembre 2026', url: 'https://www.finances.gov.ma/Publication/db/2027/BO_7568-bis_Fr.pdf' },
  formTva: { title: 'Déclaration de TVA, imprimé ADC080B-26I (DGI)', url: 'https://www.tax.gov.ma/wps/wcm/connect/2aabc75b-959e-4753-a152-3441104acaf7/adc_080b_26i.pdf?MOD=AJPERES' },
  formDeduct: { title: 'Relevé de déductions de TVA, imprimé ADC082B-24I (DGI)', url: 'https://www.tax.gov.ma/wps/wcm/connect/16e0701f-2121-4ae5-8d3c-f22f5b120800/adc_082b_24i.pdf?MOD=AJPERES' },
  guideAe: { title: 'Guide fiscal de l’auto-entrepreneur 2026 (DGI)', url: 'https://www.tax.gov.ma/wps/wcm/connect/631b0232-3f9d-4d12-a8c9-053ccc921bce/Guide__AE+_FR+_2026.pdf?MOD=AJPERES' },
  cleiss: { title: 'Cotisations sociales au Maroc (CLEISS, organisme officiel)', url: 'https://www.cleiss.fr/docs/cotisations/maroc.html' },
  cnss: { title: 'Portail de la CNSS', url: 'https://www.cnss.ma' },
  bo7383: { title: 'Loi 02-24 sur la sécurité sociale, Bulletin officiel 7383 du 3 mars 2025', url: 'http://www.sgg.gov.ma/BO/AR/3111/2025/BO_7383_Ar.pdf' },
};

const S = (ref, art) => ({ ref, art });
const R = (id, from, to, value, src, check) => ({ id, from, to, value, src, sure: !check, check: check || '' });
const DH = 100;               /* un dirham, en centimes */
const M = 1000000 * DH;

/* Les tranches : [plafond du revenu annuel, taux]. Le dernier plafond est ouvert. */
const scale = (...rows) => rows.map(([top, rate]) => [top == null ? Infinity : top * DH, rate * 100]);
/* Coefficients de la contribution professionnelle unique (art. 40), et plafond de l'activité. */
const C = (coef, cap) => ({ coef: coef * 100, cap });

export const TABLE = [
  /* ── TVA ──────────────────────────────────────────────────────────── */
  R('tva.normal', '2026-01-01', null, 2000, S('cgi', '99-A')),
  R('tva.resto', '2026-01-01', null, 1000, S('cgi', '99-B-1°')),
  R('tva.seuil.commerce', '2026-01-01', null, 2 * M, S('cgi', '89-I-2°')),
  R('tva.seuil.service', '2026-01-01', null, 500000 * DH, S('cgi', '91-II-3°')),
  R('tva.mensuel.des', '2026-01-01', null, 1 * M, S('cgi', '108')),
  R('tva.deduction.delaiMois', '2026-01-01', null, 12, S('cgi', '101-3°')),
  R('tva.especes.jour', '2026-01-01', null, 5000 * DH, S('cgi', '106-II')),
  R('tva.especes.mois', '2026-01-01', null, 50000 * DH, S('cgi', '106-II')),
  /* ── Impôt sur le revenu ──────────────────────────────────────────── */
  R('ir.bareme', '2026-01-01', '2026-12-31', scale([40000, 0], [60000, 10], [80000, 20], [100000, 30], [180000, 34], [null, 37]), S('cgi', '73-I')),
  R('ir.bareme', '2027-01-01', '2027-12-31', scale([60000, 0], [80000, 10], [100000, 20], [180000, 34], [null, 37]), S('lf27', '247-XXXXVII')),
  R('ir.bareme', '2028-01-01', '2028-12-31', scale([60000, 0], [100000, 10], [200000, 25], [null, 37]), S('lf27', '247-XXXXVII')),
  R('ir.bareme', '2029-01-01', '2029-12-31', scale([60000, 0], [130000, 10], [200000, 20], [null, 35]), S('lf27', '247-XXXXVII')),
  R('ir.bareme', '2030-01-01', '2030-12-31', scale([60000, 0], [150000, 10], [200000, 20], [null, 30]), S('lf27', '247-XXXXVII')),
  R('ir.bareme', '2031-01-01', null, scale([60000, 0], [150000, 10], [500000, 20], [null, 30]), S('lf27', '73-I')),
  R('ir.famille', '2026-01-01', '2026-12-31', { each: 600 * DH, max: 3600 * DH }, S('cgi', '74')),
  R('ir.famille', '2027-01-01', null, { each: 700 * DH, max: 4200 * DH }, S('lf27', '74')),
  R('ir.frais', '2026-01-01', '2026-12-31', { low: 3500, lowUpTo: 78000 * DH, high: 2500, max: 35000 * DH }, S('cgi', '59-I-A')),
  R('ir.frais', '2027-01-01', null, { low: 4500, lowUpTo: Infinity, high: 4500, max: 35000 * DH }, S('lf27', '59-I-A')),
  /* ── CNSS et AMO ──────────────────────────────────────────────────── */
  R('cnss.salarie', '2024-01-01', null, 448, S('cleiss', '')),
  R('cnss.patron', '2024-01-01', null, 898, S('cleiss', '')),
  R('cnss.plafond', '2024-01-01', null, 6000 * DH, S('cleiss', '')),
  R('cnss.famille', '2024-01-01', null, 640, S('cleiss', '')),
  R('cnss.formation', '2024-01-01', null, 160, S('cleiss', '')),
  R('amo.salarie', '2024-01-01', null, 226, S('cleiss', '')),
  R('amo.patron', '2024-01-01', null, 411, S('cleiss', '')),
  R('cnss.jour', '2024-01-01', null, 10, S('cnss', ''), 'le 10 du mois suivant, dans toutes les sources ; texte officiel non relu'),
  R('smig.heure', '2026-01-01', '2026-12-31', 1792, S('cnss', ''), 'décret 2.25.983, lu dans la presse seulement'),
  R('smig.heuresMois', '2024-01-01', null, 191, S('cnss', ''), 'durée légale de 44 h par semaine'),
  /* ── Auto-entrepreneur ────────────────────────────────────────────── */
  R('ae.commerce', '2026-01-01', null, { rate: 50, cap: 500000 * DH }, S('cgi', '73-II-A, 42 bis')),
  R('ae.service', '2026-01-01', null, { rate: 100, cap: 200000 * DH }, S('cgi', '73-II-C, 42 bis')),
  R('ae.unClient', '2026-01-01', '2026-12-31', { over: 80000 * DH, rate: 3000 }, S('cgi', '73-II-G-8°')),
  R('ae.unClient', '2027-01-01', null, { over: 100000 * DH, rate: 2000 }, S('lf27', '73-II')),
  /* ── Contribution professionnelle unique ──────────────────────────── */
  R('cpu.taux', '2026-01-01', null, 1000, S('cgi', '73-II-B-6°')),
  R('cpu.plafond', '2026-01-01', null, { commerce: 2 * M, service: 500000 * DH }, S('cgi', '41')),
  R('cpu.activites', '2026-01-01', null, {
    alimentation: C(6, 'commerce'), autreAlimentaire: C(8, 'commerce'), materiaux: C(8, 'commerce'), chimie: C(10, 'commerce'),
    autreCommerce: C(12, 'commerce'), boulangerie: C(8, 'commerce'), boucherieGros: C(4, 'commerce'), tabac: C(3, 'commerce'), gaz: C(4.5, 'commerce'),
    farine: C(5, 'commerce'), poisson: C(7, 'commerce'), fabrication: C(10, 'commerce'),
    restaurationRapide: C(10, 'service'), restaurant: C(20, 'service'), transport: C(10, 'service'), nettoyage: C(15, 'service'),
    locationMobilier: C(20, 'service'), locationAutre: C(25, 'service'), coiffure: C(20, 'service'), reparation: C(30, 'service'),
    artisanat: C(12, 'service'), courtage: C(45, 'service'), autreService: C(20, 'service'),
  }, S('cgi', '40')),
  /* Droit complémentaire (couverture santé) : [impôt de l'année jusqu'à, par trimestre, par an]. */
  R('droit.sante', '2026-01-01', null, [[500, 300, 1200], [1000, 390, 1560], [2500, 570, 2280], [5000, 720, 2880], [10000, 1050, 4200],
    [25000, 1500, 6000], [50000, 2250, 9000], [Infinity, 3600, 14400]].map(([t, q, y]) => [t * DH, q * DH, y * DH]), S('cgi', '73-II-B-6°')),
  /* Moitié de la base en moins sur la part encaissée par paiement électronique. */
  R('carte.abattement', '2027-01-01', '2031-12-31', 5000, S('lf27', '247-XXXXIX')),
  /* ── Résultat net (simplifié ou réel) et société ──────────────────── */
  R('rns.plafond', '2026-01-01', null, { commerce: 2 * M, service: 500000 * DH }, S('cgi', '39')),
  R('cm.taux', '2026-01-01', null, 25, S('cgi', '144-I-D')),
  R('cm.min.ir', '2026-01-01', null, 1500 * DH, S('cgi', '144-I-D')),
  R('cm.min.is', '2026-01-01', null, 3000 * DH, S('cgi', '144-I-D')),
  R('cm.exonereMois', '2026-01-01', null, 36, S('cgi', '144-I-C')),
  R('is.taux', '2026-01-01', null, 2000, S('cgi', '19-I')),
  R('dividendes.taux', '2026-01-01', null, 1000, S('cgi', '19-IV-B, 73-II-B'), 'taux des bénéfices des exercices ouverts dès 2026 ; ceux d’avant gardent leur taux de transition (247-XXXVII)'),
  /* ── Débuter en règle ─────────────────────────────────────────────── */
  R('debut.doux', '2027-01-01', '2028-12-31', { cashRate: 500 }, S('lf27', '247-XVIII')),
  /* ── Retards (art. 184 et 208) ────────────────────────────────────── */
  R('retard.depot', '2026-01-01', null, { days: 30, early: 500, late: 1500, min: 500 * DH, minAe: 100 * DH }, S('cgi', '184')),
  R('retard.paiement', '2026-01-01', null, { days: 30, early: 500, late: 1000, lateTva: 2000, month1: 500, month: 50 }, S('cgi', '208')),
  /* La CNSS a son propre barème depuis avril 2025 ; la part AMO garde le sien (loi 65-00, art. 108, repris sur cnss.ma). */
  R('retard.cnss', '2025-04-01', null, { month1: 300, month: 50, amo: 100 }, S('bo7383', 'dahir 1-72-184, art. 26')),
  /* Jours fériés à date fixe. Les fêtes religieuses suivent la lune : jamais devinées ici. */
  R('feries', '2025-11-01', null, ['01-01', '01-11', '01-14', '05-01', '07-30', '08-14', '08-20', '08-21', '10-31', '11-06', '11-18'], S('cgi', '163-I'),
    'liste des fêtes nationales à date fixe ; les fêtes religieuses n’y sont pas'),
];

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export function rule(id, day) {
  if (!DAY.test(String(day || ''))) throw new Error('tax-day:' + id);
  const r = TABLE.find((x) => x.id === id && x.from <= day && (!x.to || day <= x.to));
  if (!r) throw new Error('tax-rule:' + id + '@' + day);
  return r;
}
const val = (id, day) => rule(id, day).value;
/* Le SMIG brut d'un mois entier. Il court jusqu'au décret suivant : quand l'année n'a pas encore le sien, c'est le dernier connu, et `year` dit de quand il est. */
export function smigMonth(day) {
  const L = TABLE.filter((x) => x.id === 'smig.heure').sort((a, b) => (a.from < b.from ? 1 : -1)), r = L.find((x) => x.from <= day) || L[L.length - 1];
  return { cents: r.value * val('smig.heuresMois', day), year: r.to && day > r.to ? +r.from.slice(0, 4) : null };
}
/* Ce qu'un écran affiche sous un chiffre : le texte, l'article, le lien, et le doute s'il y en a un. */
export function sourceOf(id, day) {
  const r = rule(id, day), s = SOURCES[r.src.ref];
  return { id, title: s.title, url: s.url, article: r.src.art, sure: r.sure, check: r.check, from: r.from, to: r.to };
}

/* ── Outils ─────────────────────────────────────────────────────────── */
const int = (n) => { const v = Math.round(Number(n)); return Number.isFinite(v) ? v : 0; };
export const share = (cents, points) => Math.round((int(cents) * points) / 10000);
/* Art. 167 : une base s'arrondit à la dizaine de dirhams supérieure, un versement au dirham supérieur. */
export const roundBase = (cents) => Math.ceil(int(cents) / 1000) * 1000;
export const roundPay = (cents) => Math.ceil(int(cents) / 100) * 100;
export function splitTtc(ttcCents, rate) {
  const ttc = int(ttcCents), ht = Math.round((ttc * 10000) / (10000 + rate));
  return { ttc, ht, vat: ttc - ht };
}
export function onScale(baseCents, brackets) {
  let tax = 0, floor = 0; const steps = [];
  for (const [top, rate] of brackets) {
    if (baseCents <= floor) break;
    const slice = Math.min(baseCents, top) - floor, t = (slice * rate) / 10000;
    if (rate) steps.push({ from: floor, to: Math.min(baseCents, top), rate, tax: Math.round(t) });
    tax += t; floor = top;
  }
  return { tax: Math.round(tax), steps };
}
const iso = (y, m, d) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
export const lastDay = (y, m) => iso(y, m + 1, 0);
const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const addMonths = (day, n) => { const y = +day.slice(0, 4), m = +day.slice(5, 7) + n; return iso(y, m, 1); };
export const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

/* ── TVA ────────────────────────────────────────────────────────────── */
/* Les cases de l'imprimé ADC080B-26I. Ventes : par nature et taux. Achats : par famille et taux. */
export const TVA_BOX = {
  sale: { shop: '080', service: '081', resto: '089', other20: '102', other10: '118' },
  buy: {
    'goods-2000': '146', 'goods-1000': '150', 'service-2000': '140', 'service-1000': '153', 'transport-2000': '141',
    'bank-1000': '142', 'asset-2000': '163', 'asset-1000': '160', 'import-2000': '145', 'import-1000': '149',
  },
};
export const LEGAL_RATES = [2000, 1000];
export const validIce = (s) => /^\d{15}$/.test(String(s || '').replace(/\s+/g, ''));
/* Les deux derniers chiffres d'un ICE sont une clé : le nombre entier se divise par 97 (neuf ICE publiés sur neuf, 25 déc. 2026).
 * Un chiffre mal lu ou mal tapé se voit donc tout de suite. */
export const iceKey = (s) => validIce(s) && [...String(s).replace(/\s+/g, '')].reduce((r, d) => (r * 10 + +d) % 97, 0) === 0;

/* Une facture à plusieurs taux : [{ rate, vatCents }]. Chaque taux est légal, la taxe fait le compte, et ce qu'elle suppose d'achats tient dans le total. */
export const ratesFit = (rates, ttc, vat) => Array.isArray(rates) && rates.length > 0 && rates.every((r) => LEGAL_RATES.includes(r.rate) && r.vatCents > 0) && Math.abs(rates.reduce((t, r) => t + r.vatCents, 0) - vat) <= 100 && rates.reduce((t, r) => t + r.vatCents + Math.round(r.vatCents * 10000 / r.rate), 0) <= ttc + Math.max(100, Math.round(ttc / 500));
/* Une facture peut-elle être déduite ce mois-ci ? `why` : ce qui l'empêche, `fix` : ce que le patron peut encore réparer. */
export function checkBill(bill, period) {
  const why = [], b = bill || {}, vat = int(b.vatCents), ttc = int(b.ttcCents), day = period.to;
  if (b.personal) why.push('personal');
  if (b.kind === 'car') why.push('car');
  if (b.kind === 'fuel') why.push('fuel');
  if (b.kind === 'gift' || b.kind === 'reception') why.push(b.kind);
  if (vat <= 0) why.push('no-vat');
  else {
    /* Le taux lu sur la facture doit être un taux de la loi, à un dirham près sur la taxe. */
    const rate = LEGAL_RATES.find((r) => Math.abs(splitTtc(ttc, r).vat - vat) <= Math.max(100, Math.round(ttc / 500)));
    if (!rate && !ratesFit(b.rates, ttc, vat)) why.push('odd-rate');
  }
  /* Un ticket de caisse ne vaut facture que pour un particulier (art. 145-III) : il faut une facture au nom du commerce (art. 146, 106-I-9°). */
  if (b.receipt) why.push('receipt'); else if (!String(b.ref || '').trim()) why.push('no-ref');
  if (!String(b.supplier || '').trim()) why.push('no-supplier');
  if (!validIce(b.ice)) why.push('no-ice');
  if (!b.paidOn) why.push('not-paid');
  else if (b.paidOn > day) why.push('paid-later');
  else if (addMonths(b.paidOn, val('tva.deduction.delaiMois', day)) < addMonths(period.from, 0)) why.push('too-old');
  const refused = ['personal', 'car', 'fuel', 'gift', 'reception', 'too-old'];
  return { ok: !why.length, why, fix: why.length > 0 && !why.some((w) => refused.includes(w)) };
}
export const rateOfBill = (b) => LEGAL_RATES.find((r) => Math.abs(splitTtc(int(b.ttcCents), r).vat - int(b.vatCents)) <= Math.max(100, Math.round(int(b.ttcCents) / 500))) || 2000;

/* La déclaration d'une période.
   sales : [{ kind:'resto'|'shop'|'service'…, rate, ttcCents }] · exemptCents : ventes exonérées (art. 91), sans taxe
   known : les factures déjà dans une déclaration d'avant ; elles ne servent qu'aux doublons et à la limite des espèces
   bills : [{ id, date, paidOn, supplier, ice, ifiscal, ref, label, ttcCents, vatCents, method, family:'goods'|'service'|'asset'…, kind }]
   creditCents : le crédit de la période d'avant · withheldCents : TVA retenue par des clients */
export function tvaReturn(/** @type {any} */ { period, sales = [], exemptCents = 0, outCents = 0, bills = [], known = [], creditCents = 0, withheldCents = 0, prorata = 10000 }) {
  const day = period.to, box = new Map();
  const put = (code, base, tax) => { const x = box.get(code) || { code, baseCents: 0, taxCents: 0 }; x.baseCents += base; x.taxCents += tax; box.set(code, x); };
  const byLine = new Map();
  for (const s of sales) {
    const rate = int(s.rate); if (!rate || !int(s.ttcCents)) continue;
    const code = TVA_BOX.sale[s.kind] || (rate === val('tva.resto', day) ? TVA_BOX.sale.other10 : TVA_BOX.sale.other20);
    const k = code + '|' + rate, x = byLine.get(k) || { code, rate, ttc: 0 }; x.ttc += int(s.ttcCents); byLine.set(k, x);
  }
  let taxable = 0, collected = 0;
  for (const x of byLine.values()) {
    const base = roundBase(Math.max(0, splitTtc(x.ttc, x.rate).ht)), tax = share(base, x.rate);
    put(x.code, base, tax); taxable += base; collected += tax;
  }
  const exempt = roundBase(exemptCents), out = roundBase(outCents);

  /* Paiements en espèces par fournisseur : au-delà de 5 000 DH le même jour (ou 50 000 DH le même mois), la TVA est perdue. */
  const cashDay = new Map(), cashMonth = new Map(), add = (m, k, n) => m.set(k, (m.get(k) || 0) + n);
  const who = (b) => (validIce(b.ice) ? String(b.ice).replace(/\s+/g, '') : String(b.supplier || '').trim().toLowerCase());
  for (const b of [...known, ...bills]) if (b.method === 'cash' && b.paidOn && !b.rawFarm) { add(cashDay, who(b) + b.paidOn, int(b.ttcCents)); add(cashMonth, who(b) + b.paidOn.slice(0, 7), int(b.ttcCents)); }
  const kept = [], refused = [];
  let deductible = 0, lost = 0, fixable = 0;
  /* La même facture deux fois : même maison, même numéro, même total. Un acompte et son solde portent le même numéro : ce sont deux paiements. */
  const twinOf = (b) => (String(b.ref || '').trim() && !b.part ? who(b) + '|' + String(b.ref).trim().toLowerCase() + '|' + int(b.ttcCents) : ''), seen = new Set(known.map(twinOf).filter(Boolean));
  for (const b of bills) {
    const c = checkBill(b, period), why = c.why.slice();
    if (b.method === 'cash' && b.paidOn && !b.rawFarm
      && (cashDay.get(who(b) + b.paidOn) > val('tva.especes.jour', day) || cashMonth.get(who(b) + b.paidOn.slice(0, 7)) > val('tva.especes.mois', day))) why.push('cash');
    const twin = twinOf(b); if (twin) { if (seen.has(twin)) why.push('twice'); seen.add(twin); }
    const vat = int(b.vatCents);
    if (why.length) {
      /* Réparable : il manque une pièce que le fournisseur peut encore donner. Payé en espèces ou compté deux fois : non. */
      const canFix = c.fix && !why.includes('cash') && !why.includes('twice');
      refused.push({ ...b, why, fix: canFix }); lost += vat; if (canFix) fixable += vat; continue;
    }
    /* Une ligne par taux, comme le relevé des déductions les demande ; la part sans taxe n'y figure pas. */
    const parts = ratesFit(b.rates, int(b.ttcCents), vat) ? b.rates.map((r) => ({ rate: r.rate, vatCents: r.vatCents, htCents: Math.round(r.vatCents * 10000 / r.rate) })) : [{ rate: rateOfBill(b), vatCents: vat, htCents: int(b.ttcCents) - vat }];
    for (const l of parts) {
      const after = share(l.vatCents, prorata); kept.push({ ...b, ...l, ...(parts.length > 1 || b.rates ? { ttcCents: l.htCents + l.vatCents } : {}), afterCents: after });
      put(TVA_BOX.buy[(b.family || 'goods') + '-' + l.rate] || (l.rate === 1000 ? '150' : '146'), l.htCents, after); deductible += after;
    }
  }
  const exigible = Math.max(0, collected - int(withheldCents));
  const total = deductible + int(creditCents), raw = exigible - total, credit = Math.max(0, total - exigible);
  const lines = [
    { code: '010', baseCents: taxable + exempt + out }, { code: '020', baseCents: out }, { code: '030', baseCents: exempt }, { code: '060', baseCents: taxable },
    ...[...box.values()].sort((a, b) => a.code.localeCompare(b.code)),
    { code: '130', taxCents: collected }, { code: '131', taxCents: int(withheldCents) }, { code: '132', taxCents: exigible },
    { code: '170', taxCents: int(creditCents) }, { code: '182', taxCents: deductible }, { code: '190', taxCents: total },
    raw > 0 ? { code: '200', taxCents: roundPay(raw) } : { code: '201', taxCents: credit },
  ].filter((l) => l.baseCents || l.taxCents || ['010', '060', '130', '190'].includes(l.code));
  return { period, lines, collectedCents: collected, deductibleCents: deductible, creditInCents: int(creditCents),
    dueCents: raw > 0 ? roundPay(raw) : 0, creditOutCents: credit, taxableCents: taxable, exemptCents: exempt,
    bills: kept, refused, lostCents: lost, fixableCents: fixable, form: 'ADC080B-26I' };
}

/* Le seuil de TVA : où en est la boutique, et quand le franchirait-elle au rythme actuel ? */
export function tvaThreshold({ family, yearCents, day }) {
  const cap = val(family === 'service' ? 'tva.seuil.service' : 'tva.seuil.commerce', day);
  const y = +day.slice(0, 4), gone = daysBetween(iso(y, 1, 1), day) + 1, len = daysBetween(iso(y, 1, 1), iso(y + 1, 1, 1));
  const pace = Math.round((int(yearCents) * len) / gone);
  const left = cap - int(yearCents), perDay = int(yearCents) / gone;
  const hit = left <= 0 ? day : perDay > 0 ? addDays(day, Math.ceil(left / perDay)) : null;
  return { capCents: cap, yearCents: int(yearCents), leftCents: Math.max(0, left), paceCents: pace, over: left <= 0, willCross: pace > cap, crossDay: hit && hit.slice(0, 4) === String(y) ? hit : null };
}

/* ── Impôt sur le revenu ────────────────────────────────────────────── */
export function irYear({ taxableCents, dependents = 0, day }) {
  const base = roundBase(Math.max(0, taxableCents)), { tax, steps } = onScale(base, val('ir.bareme', day)), f = val('ir.famille', day);
  const relief = Math.min(tax, f.max, Math.max(0, Math.floor(dependents)) * f.each);
  return { baseCents: base, grossCents: tax, reliefCents: relief, taxCents: tax - relief, steps };
}

/* ── Paie ───────────────────────────────────────────────────────────── */
export function payslip({ grossCents, dependents = 0, day }) {
  const g = Math.max(0, int(grossCents)), cap = Math.min(g, val('cnss.plafond', day));
  const cnss = share(cap, val('cnss.salarie', day)), amo = share(g, val('amo.salarie', day));
  const f = val('ir.frais', day), costs = Math.min(share(g, g * 12 <= f.lowUpTo ? f.low : f.high), Math.round(f.max / 12));
  const taxable = Math.max(0, g - cnss - amo - costs);
  const { tax } = onScale(taxable * 12, val('ir.bareme', day)), fam = val('ir.famille', day);
  const relief = Math.min(fam.max, Math.max(0, Math.floor(dependents)) * fam.each) / 12;
  const ir = Math.max(0, Math.round(tax / 12 - relief));
  const emp = { cnss: share(cap, val('cnss.patron', day)), famille: share(g, val('cnss.famille', day)), amo: share(g, val('amo.patron', day)), formation: share(g, val('cnss.formation', day)) };
  const employer = emp.cnss + emp.famille + emp.amo + emp.formation;
  return { grossCents: g, cnssCents: cnss, amoCents: amo, costsCents: costs, taxableCents: taxable, irCents: ir, netCents: g - cnss - amo - ir,
    employer: emp, employerCents: employer, toCnssCents: cnss + amo + employer, totalCostCents: g + employer };
}
/* « Je lui donne 4 000 net » : le brut qui laisse ce net, au centime près (le net monte toujours avec le brut). */
export function grossFor({ netCents, dependents = 0, day }) {
  let lo = int(netCents), hi = int(netCents) * 2 + 100000;
  while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (payslip({ grossCents: mid, dependents, day }).netCents >= netCents) hi = mid; else lo = mid + 1; }
  return lo;
}
/* Le bordereau du mois : ce que l'employeur verse à la CNSS et l'IR retenu à la DGI. */
export function payrollMonth({ people, day }) {
  const slips = people.map((p) => ({ id: p.id, name: p.name, ...payslip({ grossCents: p.grossCents, dependents: p.dependents, day }) }));
  const sum = (k) => slips.reduce((n, s) => n + s[k], 0);
  const month = val('smig.heuresMois', day);
  let floor = null; try { floor = val('smig.heure', day) * month; } catch (_) { /* SMIG de l'année pas encore connu */ }
  return { slips, count: slips.length, grossCents: sum('grossCents'), netCents: sum('netCents'), employeeCents: sum('cnssCents') + sum('amoCents'),
    employerCents: sum('employerCents'), cnssCents: sum('toCnssCents'), irCents: sum('irCents'), costCents: sum('totalCostCents'),
    smigCents: floor, underSmig: floor == null ? [] : slips.filter((s, i) => people[i].fullTime !== false && s.grossCents < floor).map((s) => s.name) };
}

/* ── Auto-entrepreneur et CPU ───────────────────────────────────────── */
/* Le droit complémentaire se lit sur l'impôt de l'année entière. */
export function healthDuty(yearTaxCents, day) {
  const row = val('droit.sante', day).find(([top], i) => (i === 0 ? yearTaxCents < top : yearTaxCents <= top));
  return { quarterCents: row[1], yearCents: row[2] };
}
/* La moitié de la base en moins sur la part payée par voie électronique (chiffre d'affaires de 2027 à 2031). */
function afterCard(totalCents, cardCents, day) {
  let off = 0; try { off = val('carte.abattement', day); } catch (_) { off = 0; }
  const card = Math.min(Math.max(0, int(cardCents)), Math.max(0, int(totalCents)));
  return { base: Math.max(0, int(totalCents)) - share(card, off), off: share(card, off) };
}
/* Un trimestre (ou un mois) d'auto-entrepreneur. `beforeTaxCents` : l'impôt déjà calculé pour les trimestres d'avant de la même année. */
export function aeReturn({ period, goodsCents = 0, servicesCents = 0, goodsCardCents = 0, servicesCardCents = 0, beforeTaxCents = 0, monthly = false }) {
  const day = period.to, g = val('ae.commerce', day), s = val('ae.service', day);
  const bg = afterCard(goodsCents, goodsCardCents, day), bs = afterCard(servicesCents, servicesCardCents, day);
  const goodsBase = roundBase(bg.base), servicesBase = roundBase(bs.base);
  const tax = share(goodsBase, g.rate) + share(servicesBase, s.rate);
  const parts = monthly ? 12 : 4, n = monthly ? +day.slice(5, 7) : Math.ceil(+day.slice(5, 7) / 3);
  const yearTax = Math.round(((int(beforeTaxCents) + tax) * parts) / n);
  const q = healthDuty(yearTax, day).quarterCents, duty = monthly ? Math.round(q / 3) : q;
  return { period, goodsBaseCents: goodsBase, servicesBaseCents: servicesBase, savedCents: share(bg.off, g.rate) + share(bs.off, s.rate), taxCents: tax, dutyCents: duty,
    dueCents: roundPay(tax + duty), yearTaxCents: yearTax, dutyCheck: 'tranche lue sur l’impôt de l’année, projeté depuis le trimestre : à confirmer',
    capCents: goodsCents >= servicesCents ? g.cap : s.cap, payTo: 'Barid Al-Maghrib' };
}
/* Un an de contribution professionnelle unique. items : [{ activity, turnoverCents, cardCents }] */
export function cpuYear({ day, items }) {
  const act = val('cpu.activites', day), rate = val('cpu.taux', day), caps = val('cpu.plafond', day);
  let base = 0, off = 0; const rows = [];
  for (const it of items) {
    const a = act[it.activity] || act.autreCommerce, c = afterCard(it.turnoverCents, it.cardCents, day);
    const b = share(c.base, a.coef); base += b; off += share(c.off, a.coef);
    rows.push({ activity: it.activity, coef: a.coef, turnoverCents: int(it.turnoverCents), baseCents: b, capCents: caps[a.cap] });
  }
  const b10 = roundBase(base), tax = share(b10, rate), duty = healthDuty(tax, day).yearCents;
  return { baseCents: b10, taxCents: tax, dutyCents: duty, dueCents: roundPay(tax + duty), savedCents: share(off, rate), rows,
    over: rows.some((r) => r.turnoverCents > r.capCents) };
}

/* ── Résultat net et société ────────────────────────────────────────── */
export function minimumTax({ turnoverCents, company, monthsOpen, day }) {
  if (monthsOpen != null && monthsOpen < val('cm.exonereMois', day)) return 0;
  return Math.max(share(roundBase(turnoverCents), val('cm.taux', day)), val(company ? 'cm.min.is' : 'cm.min.ir', day));
}
export function profitYear({ day, company = false, turnoverCents, profitCents, dependents = 0, monthsOpen = null, cardCents = 0, simplified = false }) {
  const min = minimumTax({ turnoverCents, company, monthsOpen, day });
  /* La loi 2027 enlève la moitié de la base de la part payée par voie électronique aussi au régime simplifié. */
  const part = turnoverCents > 0 ? Math.min(1, int(cardCents) / turnoverCents) : 0;
  let off = 0; if (simplified && !company) { try { off = val('carte.abattement', day) / 10000; } catch (_) { off = 0; } }
  const taxableProfit = Math.round(Math.max(0, int(profitCents)) * (1 - part * off));
  const tax = company ? share(roundBase(taxableProfit), val('is.taux', day)) : irYear({ taxableCents: taxableProfit, dependents, day }).taxCents;
  return { taxCents: tax, minimumCents: min, dueCents: roundPay(Math.max(tax, min)), onMinimum: min > tax };
}

/* Quel régime coûte le moins cher pour CETTE boutique ? Chiffre d'affaires, marge, carte, personnes à charge.
   Ne remplace pas un comptable : il compare l'impôt, pas les obligations (chacun porte les siennes dans `needs`). */
export function compareRegimes({ day, family, activity, turnoverCents, grossCents, cardCents = 0, profitCents, dependents = 0, monthsOpen = null }) {
  const out = [], service = family === 'service', t = int(turnoverCents);
  /* L'auto-entrepreneur et le forfait ne facturent pas la TVA : aux mêmes prix, tout ce qui entre est leur chiffre d'affaires. */
  const g = grossCents == null ? t : int(grossCents), gc = t ? Math.round(int(cardCents) * g / t) : 0;
  const ae = val(service ? 'ae.service' : 'ae.commerce', day), cpuCap = val('cpu.plafond', day)[service ? 'service' : 'commerce'];
  const base = roundBase(afterCard(g, gc, day).base), aeTax = share(base, ae.rate);
  out.push({ id: 'ae', open: g <= ae.cap, capCents: ae.cap, dueCents: roundPay(aeTax + healthDuty(aeTax, day).yearCents) });
  const cpu = cpuYear({ day, items: [{ activity, turnoverCents: g, cardCents: gc }] });
  out.push({ id: 'cpu', open: g <= cpuCap, capCents: cpuCap, dueCents: cpu.dueCents });
  const rnsCap = val('rns.plafond', day)[service ? 'service' : 'commerce'];
  out.push({ id: 'rns', open: t <= rnsCap, capCents: rnsCap, dueCents: profitYear({ day, turnoverCents: t, profitCents, dependents, monthsOpen, cardCents, simplified: true }).dueCents });
  out.push({ id: 'rnr', open: true, capCents: null, dueCents: profitYear({ day, turnoverCents: t, profitCents, dependents, monthsOpen }).dueCents });
  const is = profitYear({ day, company: true, turnoverCents: t, profitCents, monthsOpen }).dueCents;
  /* Une société : l'impôt, puis la retenue sur ce que le patron sort en dividendes. C'est ce total qui se compare. */
  out.push({ id: 'is', open: true, capCents: null, dueCents: is, allOutCents: is + share(Math.max(0, int(profitCents) - is), val('dividendes.taux', day)) });
  const whole = (r) => r.allOutCents ?? r.dueCents, open = out.filter((r) => r.open).sort((a, b) => whole(a) - whole(b));
  return { list: out, best: open[0] ? open[0].id : null };
}

/* ── Échéances ──────────────────────────────────────────────────────── */
const weekday = (day) => new Date(day + 'T12:00:00Z').getUTCDay();
/* Art. 163 : un délai qui tombe un jour férié ou chômé passe au premier jour ouvrable. Le samedi n'est pas écrit dans la loi :
   on garde la date de la loi et on le dit. */
export function movedDay(day) {
  const fixed = val('feries', day < '2025-11-01' ? '2025-11-01' : day), off = (d) => weekday(d) === 0 || fixed.includes(d.slice(5));
  if (!off(day)) return { day, moved: false, saturday: weekday(day) === 6 };
  let d = day; while (off(d) || weekday(d) === 6) d = addDays(d, 1);
  return { day: d, moved: true, saturday: false };
}
/* profile : { regime:'ae'|'cpu'|'rns'|'rnr'|'is', vat:'month'|'quarter'|'none', staff, aeMonthly, cpuQuarterly }
   Rend les échéances entre deux jours, la plus proche d'abord. */
export function dueDates(profile, fromDay, toDay) {
  const p = profile || {}, out = [];
  const add = (kind, id, due, period, src, check) => {
    /* Une date reportée au lundi compte encore ce lundi-là. */
    const m = movedDay(due); if (m.day < fromDay || due > toDay) return;
    out.push({ id: kind + ':' + id, kind, due, until: m.day, moved: m.moved, saturday: m.saturday, period, src, sure: !check, check: check || '' });
  };
  const y0 = +fromDay.slice(0, 4) - 1, y1 = +toDay.slice(0, 4);
  for (let y = y0; y <= y1; y++) {
    for (let m = 1; m <= 12; m++) {
      const from = iso(y, m, 1), to = lastDay(y, m), nextEnd = lastDay(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1), tag = to.slice(0, 7);
      if (p.vat === 'month') add('tva', tag, nextEnd, { from, to }, 'cgi 110, 155');
      if (p.staff) {
        add('cnss', tag, iso(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, rule('cnss.jour', to).value), { from, to }, 'cnss', rule('cnss.jour', to).check);
        add('ir-salaires', tag, nextEnd, { from, to }, 'cgi 174');
      }
      if (p.regime === 'ae' && p.aeMonthly) add('ae', tag, nextEnd, { from, to }, 'cgi 82 bis');
      if (m % 3 === 0) {
        const q = { from: iso(y, m - 2, 1), to }, qt = y + '-T' + m / 3;
        if (p.vat === 'quarter') add('tva', qt, nextEnd, q, 'cgi 111, 155');
        if (p.regime === 'ae' && !p.aeMonthly) add('ae', qt, nextEnd, q, 'cgi 82 bis');
        if (p.regime === 'is') add('is-acompte', qt, to, { from: iso(y, 1, 1), to: iso(y, 12, 31) }, 'cgi 170');
        if (p.regime === 'cpu' && p.cpuQuarterly) add('cpu', qt, to, { from: iso(y - 1, 1, 1), to: iso(y - 1, 12, 31) }, 'cgi 173-I');
      }
    }
    const last = { from: iso(y - 1, 1, 1), to: iso(y - 1, 12, 31) }, tag = String(y - 1);
    if (p.staff) add('etat-salaires', tag, lastDay(y, 2), last, 'cgi 79');
    if (p.regime === 'cpu') add(p.cpuQuarterly ? 'cpu-declaration' : 'cpu', tag, iso(y, 3, 31), last, 'cgi 82 quater');
    if (p.regime === 'rns' || p.regime === 'rnr') { add('cm', tag, iso(y, 1, 31), last, 'cgi 173'); add('ir', tag, iso(y, 4, 30), last, 'cgi 82'); }
    if (p.regime === 'is') add('is', tag, iso(y, 3, 31), last, 'cgi 20');
  }
  return out.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.kind.localeCompare(b.kind)));
}
/* « Par mois ou partie de mois » : du 10 novembre au 24 décembre, deux mois ; du 31 décembre au 31 janvier, un seul. */
const monthsLate = (due, paid) => Math.max(1, (+paid.slice(0, 4) - +due.slice(0, 4)) * 12 + (+paid.slice(5, 7) - +due.slice(5, 7)) + (paid.slice(8) > due.slice(8) ? 1 : 0));
/* Ce que coûte un retard, pour le dire avant qu'il arrive (art. 184 et 208). */
export function lateCost({ dueCents, daysLate, kind = '', day }) {
  if (daysLate <= 0 || dueCents < 0) return { totalCents: 0, filingCents: 0, paymentCents: 0 };
  const f = val('retard.depot', day), p = val('retard.paiement', day), tva = kind === 'tva' || kind === 'ir-salaires';
  const filing = Math.max(share(dueCents, daysLate <= f.days ? f.early : f.late), kind === 'ae' ? f.minAe : f.min);
  const months = monthsLate(day, addDays(day, daysLate));
  const payment = share(dueCents, tva ? p.lateTva : daysLate <= p.days ? p.early : p.late) + share(dueCents, p.month1) + share(dueCents, p.month * (months - 1));
  return { totalCents: filing + payment, filingCents: filing, paymentCents: payment };
}
/* Le même retard, à la CNSS : 3 % puis 0,5 % par mois sur les cotisations, 1 % par mois sur la part AMO. L'amende d'une déclaration en retard n'y est pas. */
export function lateCnss({ cnssCents, amoCents = 0, daysLate, day }) {
  if (daysLate <= 0 || !(cnssCents > 0)) return { totalCents: 0 };
  const r = val('retard.cnss', day), months = monthsLate(day, addDays(day, daysLate));
  return { totalCents: share(Math.max(0, cnssCents - amoCents), r.month1 + r.month * (months - 1)) + share(amoCents, r.amo * months), months };
}
