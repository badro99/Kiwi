/* Kiwi AI · les deux commerces fictifs sur lesquels l'assistant est noté.
 *
 * Café Atlas (restaurant, TVA mensuelle, six salariés) et Boutique Nour (vêtements,
 * auto-entrepreneur, trimestriel) : quatorze mois de tickets, fiches, factures, équipe et
 * stock, tirés d'un hasard à graine fixe. Le même jour (« aujourd'hui » = 24 décembre 2026,
 * 11 h 42) donne toujours les mêmes lignes, au centime.
 *
 * Des histoires y sont cachées exprès, celles qu'un bon associé remarquerait :
 *   Café Atlas · le samedi 19 décembre baisse (soirée vide, plus de tajine après 19 h, Youssef
 *   absent) ; le poulet passe de 42 à 51 MAD le kilo depuis septembre ; trois plats ne se
 *   vendent pas et margent mal ; quinze habitués ne viennent plus ; Imane annule trop de tickets
 *   en espèces ; trois factures de novembre empêchent de récupérer leur TVA.
 *   Boutique Nour · l'année approche le plafond auto-entrepreneur ; la taille M de l'abaya
 *   vedette manque ; quatre articles dorment ; quatre clientes doivent de l'argent.
 *
 * Rien ici n'est un vrai commerce. tools/kiwi-ai/truths.mjs recalcule les réponses avec un
 * autre code, à partir de ces seules lignes. */
import { businessBoundary, addBusinessDays, businessDate } from '../../functions/api/_business-day.js';

export const TODAY = '2026-12-24';
export const FIRST = '2025-11-01';
const H = 3600e3;
/* L'heure locale h (peut dépasser 24 : 25 = 1 h du matin, encore la même journée commerciale). */
export const at = (day, h) => Math.round(businessBoundary(day) + (h - 5) * H);
export const NOW = at(TODAY, 11.7);
export const days = (from, to) => { const out = []; for (let d = from; d <= to; d = addBusinessDays(d, 1)) out.push(d); return out; };
export const dow = (day) => new Date(day + 'T12:00:00Z').getUTCDay();   // 0 = dimanche

function rng(seed) {
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.int = (lo, hi) => lo + Math.floor(f() * (hi - lo + 1));
  f.pick = (list) => list[Math.floor(f() * list.length)];
  f.weighted = (pairs) => { let s = 0; for (const p of pairs) s += p[1]; let x = f() * s; for (const p of pairs) { x -= p[1]; if (x <= 0) return p[0]; } return pairs[pairs.length - 1][0]; };
  f.around = (n, spread) => n * (1 + (f() + f() - 1) * spread);
  return f;
}
const cents = (mad) => Math.round(mad * 100);
/* La semaine d'ouverture, dans la forme que range la page Heures d'ouverture. */
const week = (fn) => Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((k) => [k, { open: fn(k).length > 0, periods: fn(k).map(([from, to]) => ({ from, to })) }]));
/* Le tiroir de chaque jour : fond à l'ouverture, sorties et entrées, puis le compte du soir avec son écart. */
const cashIn = (x) => (x.payment_parts ? x.payment_parts.filter((p) => p.method === 'cash').reduce((t, p) => t + p.amountCents, 0) : x.method === 'cash' ? x.amount_cents : 0) + (x.method === 'cash' && !x.payment_parts ? x.tip_cents || 0 : 0);
function drawerOf(who, terminal, sales, list) {
  const out = []; for (const d of list) {
    const sid = `s-${terminal}-${d.day}`, open = at(d.day, d.open), end = d.close ? at(d.day, d.close) : NOW, base = { session_id: sid, terminal_id: terminal, actor_id: who, opened_ts: open }, moves = d.moves || [];
    out.push({ ...base, id: sid + '-o', event_type: 'open', expected_cents: d.float * 100, counted_cents: d.float * 100, gap_cents: 0, occurred_ts: open });
    moves.forEach((m, i) => out.push({ ...base, id: `${sid}-m${i}`, event_type: 'movement', movement_kind: m.kind, movement_amount_cents: m.mad * 100, movement_reason: m.why, occurred_ts: at(d.day, m.h) }));
    if (d.close) { const due = d.float * 100 + sales.filter((x) => !x.void_ts && x.ts >= open && x.ts <= end).reduce((t, x) => t + cashIn(x), 0) + moves.reduce((t, m) => t + (m.kind === 'in' ? 1 : -1) * m.mad * 100, 0); out.push({ ...base, id: sid + '-z', event_type: 'close', expected_cents: due, counted_cents: due + (d.gap || 0) * 100, gap_cents: (d.gap || 0) * 100, occurred_ts: end }); }
  }
  return out;
}
const phone = (r) => '06' + String(r.int(10000000, 99999999));
/* Un ICE inventé mais bien formé : quinze chiffres, les deux derniers sont la clé (le tout se divise par 97). */
const ice = (n) => { const b = ('00' + String(1523400000000 + n * 7919)).slice(0, 13); return b + String((97 - Number(BigInt(b + '00') % 97n)) % 97).padStart(2, '0'); };

/* ── Café Atlas ─────────────────────────────────────────────────────────── */
const CATS = [['c_matin', 'Petit-déjeuner'], ['c_plats', 'Plats'], ['c_snack', 'Snacks'], ['c_bois', 'Boissons'], ['c_dess', 'Desserts']];
/* id, nom, catégorie, prix, coût, poids au matin / midi / après-midi / soir, kilos de poulet */
const DISHES = [
  ['p_beldi', 'Petit-déjeuner beldi', 'c_matin', 45, 14, 26, 0, 1, 0, 0],
  ['p_conti', 'Petit-déjeuner continental', 'c_matin', 38, 11, 18, 0, 1, 0, 0],
  ['p_msemen', 'Msemen au miel', 'c_matin', 12, 3, 22, 1, 16, 2, 0],
  ['p_omelette', 'Omelette fromage', 'c_matin', 28, 9, 16, 5, 4, 3, 0],
  ['p_tajine', 'Tajine poulet citron', 'c_plats', 72, 26, 0, 24, 1, 34, 0.35],
  ['p_boeuf', 'Tajine bœuf pruneaux', 'c_plats', 88, 41, 0, 9, 0, 11, 0],
  ['p_couscous', 'Couscous du vendredi', 'c_plats', 70, 24, 0, 70, 2, 6, 0.2],
  ['p_brochettes', 'Brochettes de poulet', 'c_plats', 65, 25, 0, 15, 1, 20, 0.3],
  ['p_kefta', 'Kefta grillée', 'c_plats', 60, 22, 0, 14, 2, 15, 0],
  ['p_pastilla', 'Pastilla au poisson', 'c_plats', 95, 47, 0, 3.4, 0, 5, 0],
  ['p_burger', 'Burger Atlas', 'c_snack', 58, 21, 0, 12, 7, 17, 0],
  ['p_panini', 'Panini poulet', 'c_snack', 36, 13, 1, 15, 14, 11, 0.12],
  ['p_harira', 'Harira', 'c_plats', 18, 5, 0, 8, 6, 15, 0],
  ['p_salmar', 'Salade marocaine', 'c_plats', 28, 7, 0, 14, 1, 10, 0],
  ['p_cesar', 'Salade César', 'c_plats', 48, 33, 0, 1.2, 0.2, 0.9, 0.15],
  ['p_escalope', 'Escalope milanaise', 'c_plats', 62, 47, 0, 0.8, 0, 0.8, 0.25],
  ['p_spag', 'Spaghetti fruits de mer', 'c_plats', 78, 61, 0, 0.45, 0, 0.55, 0],
  ['b_the', 'Thé à la menthe', 'c_bois', 14, 2.2, 34, 16, 34, 18, 0],
  ['b_cafe', 'Café noir', 'c_bois', 13, 3, 40, 14, 26, 8, 0],
  ['b_nous', 'Nous-nous', 'c_bois', 15, 3.8, 34, 9, 26, 7, 0],
  ['b_orange', "Jus d'orange", 'c_bois', 20, 6.5, 22, 16, 14, 14, 0],
  ['b_avocat', "Jus d'avocat", 'c_bois', 28, 11, 3, 7, 16, 12, 0],
  ['b_eau', 'Eau minérale 50 cl', 'c_bois', 8, 2.5, 10, 26, 8, 26, 0],
  ['b_soda', 'Soda', 'c_bois', 15, 5, 1, 20, 9, 24, 0],
  ['d_cheese', 'Cheesecake', 'c_dess', 35, 12, 1, 5, 12, 9, 0],
  ['d_creme', 'Crème caramel', 'c_dess', 22, 5, 0, 5, 4, 8, 0],
  ['d_corne', 'Cornes de gazelle', 'c_dess', 25, 9, 1, 3, 10, 7, 0],
];
const CATNAME = Object.fromEntries(CATS);
/* Le poulet, prix payé au kilo par mois. */
export const CHICKEN = (day) => (day < '2026-09-01' ? 42 : day < '2026-10-01' ? 44 : day < '2026-11-01' ? 46 : day < '2026-12-01' ? 49 : 51);
const costOf = (d, day) => Math.round((d[4] + d[9] * (CHICKEN(day) - 42)) * 100) / 100;
export const RAMADAN = ['2026-02-18', '2026-03-19'];
const FIRSTN = ['Karim', 'Leïla', 'Mehdi', 'Sanae', 'Rachid', 'Khadija', 'Anas', 'Meryem', 'Hamza', 'Zineb', 'Soufiane', 'Asmae', 'Tarik', 'Ghita', 'Adil', 'Houda', 'Bilal', 'Kenza', 'Nabil', 'Loubna', 'Reda', 'Hanane', 'Walid', 'Samira', 'Ismail', 'Btissam', 'Younes', 'Siham', 'Othmane', 'Ikram'];
const LASTN = ['Bennani', 'Alaoui', 'Tazi', 'El Fassi', 'Berrada', 'Chraibi', 'Lahlou', 'Idrissi', 'Benjelloun', 'Kettani', 'Naciri', 'Sebti', 'Amrani', 'Filali', 'Ouazzani'];

function people(r, n, prefix) {
  const out = [], seen = new Set();
  while (out.length < n) { const name = r.pick(FIRSTN) + ' ' + r.pick(LASTN); if (seen.has(name)) continue; seen.add(name); out.push({ id: prefix + String(out.length + 1).padStart(3, '0'), name, phone: phone(r), first: 0, last: 0, visits: 0, cents: 0 }); }
  return out;
}

export function atlas() {
  const r = rng(20261224), sales = [], audit = [], clients = people(r, 160, 'cl_');
  const byId = Object.fromEntries(DISHES.map((d) => [d[0], d]));
  /* 45 habitués ; les 15 premiers ont cessé de venir entre le 25 août et le 5 novembre. */
  const regular = clients.slice(0, 45), stop = new Map(regular.slice(0, 15).map((c, i) => [c.id, addBusinessDays('2026-08-25', Math.round(i * 5.1))]));
  const late = new Set(clients.slice(120).map((c) => c.id));   // 40 nouvelles têtes, seulement depuis novembre 2026
  const WAIT = { w_salma: 'Salma Idrissi', w_youssef: 'Youssef Amrani', w_imane: 'Imane Tazi' };
  let n = 0;
  for (const day of days(FIRST, TODAY)) {
    const wd = dow(day), month = day.slice(5, 7), ram = day >= RAMADAN[0] && day <= RAMADAN[1];
    const age = (Date.parse(day) - Date.parse(FIRST)) / 864e5;
    let base = [80, 50, 55, 58, 61, 72, 92][wd] * (1 + age * 0.00035) * (month === '08' ? 0.86 : 1) * (month === '12' ? 1.04 : 1);
    if (ram) base *= 0.62;
    if (day === '2026-07-14') base *= 0.35;                       // climatisation en panne
    let count = Math.round(r.around(base, 0.09));
    if (day === '2026-12-05') count = 97; if (day === '2026-12-12') count = 101; if (day === '2026-12-19') count = 74;
    if (day === TODAY) count = 21;
    /* part du soir : plus forte le samedi ; le 19 décembre, la soirée s'effondre */
    let split = ram ? [0, 0, 0.06, 0.94] : wd === 6 ? [0.2, 0.28, 0.12, 0.4] : wd === 5 ? [0.18, 0.44, 0.12, 0.26] : [0.27, 0.34, 0.13, 0.26];
    if (day === '2026-12-19') split = [0.27, 0.38, 0.16, 0.19];
    if (day === TODAY) split = [0.95, 0.05, 0, 0];
    for (let k = 0; k < count; k++) {
      const part = r.weighted([[0, split[0]], [1, split[1]], [2, split[2]], [3, split[3]]]);
      const hour = ram ? (part === 2 ? 17 + r() : 18.3 + r() * 6.2) : part === 0 ? 8 + r() * 3.6 : part === 1 ? 12 + r() * 3 : part === 2 ? 15 + r() * 3 : 18.6 + r() * 4.2;
      const ts = at(day, day === TODAY ? Math.min(hour, 11.6) : hour);
      const noTajine = day === '2026-12-19' && hour >= 19;
      const choices = DISHES.map((d) => [d, d[0] === 'p_couscous' && wd !== 5 ? 0 : d[0] === 'p_tajine' && noTajine ? 0 : ram && d[0] === 'p_harira' ? 60 : ram && d[2] === 'c_matin' ? 0 : d[5 + part]]);
      const drinks = choices.filter((c) => c[0][2] === 'c_bois'), food = choices.filter((c) => c[0][2] !== 'c_bois');
      const guests = r.weighted(part === 0 ? [[1, 5], [2, 4], [3, 1]] : part === 2 ? [[1, 5], [2, 5], [3, 1]] : [[1, 3], [2, 5], [3, 2], [4, 1.6]]);
      const got = new Map(), add = (d, q = 1) => got.set(d[0], (got.get(d[0]) || 0) + q);
      for (let g = 0; g < guests; g++) { if (r() < (part === 2 ? 0.45 : 0.86)) add(r.weighted(food)); if (r() < 0.82) add(r.weighted(drinks)); }
      if (!got.size) add(r.weighted(drinks));
      const lines = [...got].map(([id, q]) => { const d = byId[id]; return { i: id, n: d[1], bn: d[1], c: CATNAME[d[2]], q, t: d[3] * q, k: costOf(d, day) }; });
      const gross = lines.reduce((s, l) => s + cents(l.t), 0), disc = r() < 0.025 ? Math.round(gross * 0.1) : 0, total = gross - disc;
      const who = day === '2026-12-19' ? (hour < 16 ? 'w_salma' : 'w_imane') : hour < 16 ? (r() < 0.75 ? 'w_salma' : 'w_imane') : (r() < 0.62 ? 'w_youssef' : 'w_imane');
      const card = 0.3 + age * 0.00038, m = r();
      const method = m < card ? 'card' : m < card + 0.03 ? 'split' : 'cash';
      let client = null;
      if (r() < 0.2) {
        const pool = r() < 0.62 ? regular : clients.slice(45);
        client = r.pick(pool);
        if (stop.has(client.id) && day > stop.get(client.id)) client = null;
        if (client && late.has(client.id) && day < '2026-11-02') client = null;
      }
      const id = 'at-' + String(++n).padStart(6, '0');
      const row = { id, ts, amount_cents: total, gross_amount_cents: gross, discount_amount_cents: disc, method, lines, tip_cents: r() < 0.12 ? r.pick([500, 1000, 2000]) : 0, seller_id: who, seller_name: WAIT[who], client_id: client ? client.id : null, channel: r() < 0.09 ? (n % 3 ? 'glovo' : 'delivery') : n % 5 < 2 ? 'takeaway' : 'dining' };
      if (method === 'split') { const c = Math.round(total / 2 / 100) * 100; row.payment_parts = [{ method: 'cash', amountCents: c }, { method: 'card', amountCents: total - c }]; }
      /* tickets annulés : Imane, en décembre, surtout en espèces */
      const odd = who === 'w_imane' && day >= '2026-12-01' && method === 'cash' && r() < 0.075;
      if (odd || r() < 0.004) { row.void_ts = ts + r.int(4, 25) * 60e3; row.void_reason = 'error'; row.void_actor = WAIT[who]; row.void_actor_id = who; }
      sales.push(row);
      if (!row.void_ts && client) { client.first = client.first || ts; client.last = ts; client.visits++; client.cents += total; }
      if (!row.void_ts && r() < 0.0035) {
        const rid = 'at-r' + String(n).padStart(6, '0');
        sales.push({ id: rid, ts: ts + 20 * 60e3, amount_cents: -total, method: method === 'split' ? 'cash' : method, lines: [], seller_id: who, seller_name: WAIT[who], client_id: null, channel: 'refund' });
        audit.push({ sale_id: id, action: 'refund', reason: 'quality', note: rid, actor: WAIT[who], actor_id: who, amount_cents: total, method, sale_ts: ts, ts: ts + 20 * 60e3 });
      }
    }
  }
  /* « il y a N jours » se lit depuis le 24 décembre : le ticket de l'avenir n'existe pas. */
  const kept = sales.filter((s) => s.ts <= NOW);

  const suppliers = [
    ['s_volaille', 'Volailles Chaouia', ice(1), 0], ['s_legumes', 'Marché de gros Ouled', '', 0], ['s_boucher', 'Boucherie El Amal', ice(2), 0], ['s_cafe', 'Torréfaction Médina', ice(3), 15],
    ['s_boisson', 'Distrib Boissons', ice(4), 30], ['s_emball', 'Emballages Plus', ice(5), 0], ['s_compta', 'Fiduciaire Rahal', ice(6), 0], ['s_elec', 'SRM Casablanca-Settat', ice(7), 0],
    ['s_net', 'Maroc Connect', ice(8), 0], ['s_froid', 'Froid Service Maroc', ice(9), 0], ['s_cuisine', 'Cuisine Pro Équipement', ice(10), 0], ['s_print', 'Print Express', '', 0],
  ].map(([id, name, i, terms]) => ({ id, name, ice: i, terms_days: terms }));
  const expenses = [], orders = [];
  const spend = (date, supplier, category, ttc, rate, method, note) => expenses.push({ id: 'ex-' + (expenses.length + 1), date, amountCents: cents(ttc), category, method, supplier, note, vatCents: rate ? Math.round(cents(ttc) * rate / (100 + rate)) : 0, source: 'manual', createdAt: at(date, 17), updatedAt: at(date, 17) });
  let po = 0;
  for (const day of days(FIRST, '2026-12-23')) {
    const wd = dow(day), dd = day.slice(8), mm = day.slice(0, 7), f = 'F-' + mm.slice(2).replace('-', '');
    if (wd === 1 || wd === 4) {
      const kg = Math.round(r.around(34, 0.12)), price = CHICKEN(day);
      spend(day, 'Volailles Chaouia', 'meat', kg * price, 0, 'cash', `${kg} kg de poulet`);
      orders.push({ n: ++po, day, supplier: 'Volailles Chaouia', supplier_id: 's_volaille', lines: [{ item_id: 'i_poulet', label: 'Poulet fermier', unit: 'kg', qty: kg, unit_cents: cents(price) }] });
    }
    if (wd === 2 || wd === 5) spend(day, 'Marché de gros Ouled', 'produce', Math.round(r.around(520, 0.2)), 0, 'cash', 'Légumes et fruits');
    if (wd === 3) spend(day, 'Boucherie El Amal', 'meat', Math.round(r.around(1750, 0.15)), 0, 'cash', 'Bœuf et kefta');
    if (dd === '06' || dd === '20') spend(day, 'Torréfaction Médina', 'grocery', Math.round(r.around(1440, 0.08)), 20, 'transfer', `Facture ${f}-T${dd} café en grains`);
    if (dd === '08' || dd === '22') spend(day, 'Distrib Boissons', 'drinks', Math.round(r.around(1920, 0.1)), 20, 'cheque', day === '2026-11-22' ? 'Boissons (livraison du 22)' : `Facture ${f}-B${dd} boissons`);
    if (dd === '10') spend(day, 'SRM Casablanca-Settat', 'energy', Math.round(r.around(month2(day) >= 6 && month2(day) <= 9 ? 3900 : 2850, 0.06)), 20, 'transfer', `Facture ${f}-E électricité`);
    if (dd === '12') spend(day, 'Maroc Connect', 'other', 499, 20, 'card', `Facture ${f}-N internet`);
    if (dd === '15') spend(day, 'Emballages Plus', 'packaging', Math.round(r.around(1150, 0.1)), 20, 'card', `Facture ${f}-P boîtes et serviettes`);
    if (dd === '28') spend(day, 'Fiduciaire Rahal', 'other', 1200, 20, 'transfer', `Facture ${f}-C honoraires`);
  }
  spend('2026-11-17', 'Froid Service Maroc', 'repairs', 8400, 20, 'cash', 'Facture FS-2217 réparation chambre froide');
  spend('2026-11-24', 'Cuisine Pro Équipement', 'equipment', 24000, 20, 'transfer', 'Facture CP-0981 four professionnel');
  spend('2026-11-13', 'Print Express', 'marketing', 960, 20, 'card', 'Facture PE-4410 impression des cartes');
  spend('2026-06-19', 'Froid Service Maroc', 'repairs', 2400, 20, 'transfer', 'Facture FS-1875 entretien climatisation');
  /* Ce que le café doit encore (page Fournisseurs) : une livraison en retard de dix jours moins des caisses rendues, une qui tombe dans
   * trois jours, une dans onze, une sans délai convenu ; et Emballages Plus, qui lui doit 150 MAD. Total dû : 13 120 MAD. */
  const ledger = [
    ['s_boisson', '2026-11-14', 3240, 'in', 'purchase', 'BC-9001'], ['s_boisson', '2026-12-02', 240, 'out', 'return', 'BC-9001'], ['s_boisson', '2026-12-05', 4860, 'in', 'purchase', 'BC-9004'], ['s_cafe', '2026-12-12', 2880, 'in', 'purchase', 'BC-9006'],
    ['s_volaille', '2026-12-21', 2380, 'in', 'purchase', 'BC-9009'], ['s_emball', '2026-12-16', 150, 'out', 'return', ''], ['s_cafe', '2026-12-10', 4200, 'in', 'purchase', 'BC-9005'], ['s_cafe', '2026-12-10', 4200, 'out', 'payment', '4471208', 'cheque'],
  ].map(([party, date, dh, direction, kind, ref, method = 'other'], i) => ({ n: i + 1, party, date, cents: cents(dh), direction, kind, ref, method }));
  /* Des chèques en route : un donné, à débiter le 29 ; un effet pour le 20 janvier ; un d'un client, à encaisser le 30 ; un revenu impayé. */
  const cheques = [
    ['issued', 'cheque', 4200, '4471208', 's_cafe', 'Torréfaction Médina', '2026-12-10', '2026-12-29', 'issued'], ['issued', 'lcn', 2500, 'LCN-338', '', 'Froid Service Maroc', '2026-12-11', '2027-01-20', 'issued'],
    ['received', 'cheque', 3600, '0091845', '', 'Hôtel Al Boustane', '2026-12-19', '2026-12-30', 'received'], ['received', 'cheque', 900, '7710032', '', 'Karim Lahlou', '2026-12-08', '2026-12-09', 'rejected'],
  ].map(([direction, kind, dh, number, party, name, date, due, status], i) => ({ n: i + 1, direction, kind, cents: cents(dh), number, party, name, date, due, status }));

  const staff = [
    ['w_nadia', 'Nadia', 'Berrada', 'gérante', 7500, '2024-03-01'], ['w_salma', 'Salma', 'Idrissi', 'serveuse', 3600, '2024-09-02'], ['w_youssef', 'Youssef', 'Amrani', 'serveur', 3600, '2025-02-10'],
    ['w_imane', 'Imane', 'Tazi', 'serveuse', 3500, '2025-10-06'], ['w_hicham', 'Hicham', 'Ouazzani', 'cuisinier', 6200, '2023-11-13'], ['w_fatima', 'Fatima', 'Naciri', 'aide cuisine', 3500, '2024-06-03'],
  ];
  const members = staff.map(([id, firstName, lastName, fn, baseSalary, startDate]) => ({ id, firstName, lastName, function: fn, department: /cuisin/.test(fn) ? 'cuisine' : 'salle', contract: 'CDI', baseSalary, contractHours: 44, startDate, phone: phone(r) }));
  /* pointage : sept heures vingt par jour, un jour de repos ; Hicham fait trop d'heures du 14 au 20 décembre ; Youssef absent le 19. */
  const entries = [], off = { w_nadia: 0, w_salma: 1, w_youssef: 2, w_imane: 3, w_hicham: 1, w_fatima: 4 };
  const start = { w_nadia: 9, w_salma: 7.75, w_youssef: 15.5, w_imane: 14, w_hicham: 10, w_fatima: 9 };
  for (const day of days('2026-10-01', '2026-12-23')) for (const m of members) {
    const push = day >= '2026-12-14' && day <= '2026-12-20' && m.id === 'w_hicham';
    if (dow(day) === off[m.id] && !push) continue;
    if (m.id === 'w_youssef' && day === '2026-12-19') continue;
    if (m.id === 'w_salma' && (day === '2026-12-03' || day === '2026-12-17')) continue;
    const lateMin = m.id === 'w_imane' && r() < 0.4 ? r.int(18, 45) : r.int(-6, 7), inTs = at(day, start[m.id]) + lateMin * 60e3;
    entries.push({ id: 'at' + (entries.length + 1), staffId: m.id, name: m.firstName + ' ' + m.lastName, role: m.function, inTs, outTs: Math.round(inTs + (push ? 9.1 : r.around(7.33, 0.03)) * H) });
  }

  /* Le planning des trois dernières semaines : chacun à son heure, son jour de repos en moins ; aujourd'hui, trois personnes seulement. */
  const clock = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round(h % 1 * 60)).padStart(2, '0')}`, shifts = {};
  for (const m of members) { shifts[m.id] = {}; for (const day of days('2026-12-03', '2026-12-23')) if (dow(day) !== off[m.id]) shifts[m.id][day] = { start: clock(start[m.id]), end: clock(start[m.id] + 7.5) }; }
  Object.assign(shifts.w_nadia, { [TODAY]: { start: '09:00', end: '17:00' } }); Object.assign(shifts.w_youssef, { [TODAY]: { start: '15:30', end: '23:00' } }); Object.assign(shifts.w_salma, { [TODAY]: { start: '07:45', end: '15:15' } });
  const ing = (id, name, category, unit, currentStock, costPerUnit, parLevel, reorderLevel) => ({ id, name, category, unit, currentStock, costPerUnit, parLevel, reorderLevel });
  const stock = { schemaVersion: 2, items: [
    ing('i_poulet', 'Poulet fermier', 'Viandes', 'kg', 9, 51, 40, 15), ing('i_boeuf', 'Bœuf', 'Viandes', 'kg', 11, 98, 16, 6), ing('i_kefta', 'Viande hachée', 'Viandes', 'kg', 4, 95, 12, 5),
    ing('i_semoule', 'Semoule', 'Épicerie', 'kg', 5, 11, 25, 10), ing('i_legumes', 'Légumes couscous', 'Légumes', 'kg', 6, 8, 30, 12), ing('i_tomate', 'Tomates', 'Légumes', 'kg', 19, 9, 24, 10),
    ing('i_menthe', 'Menthe fraîche', 'Légumes', 'botte', 12, 2.5, 40, 15), ing('i_orange', 'Oranges à jus', 'Légumes', 'kg', 48, 6, 60, 25), ing('i_avocat', 'Avocats', 'Légumes', 'kg', 7, 26, 12, 5),
    ing('i_cafe', 'Café en grains', 'Épicerie', 'kg', 8, 92, 10, 4), ing('i_lait', 'Lait entier', 'Frais', 'L', 31, 7.2, 40, 20), ing('i_oeuf', 'Œufs', 'Frais', 'pièce', 140, 1.3, 240, 120),
    ing('i_fromage', 'Fromage', 'Frais', 'kg', 3.5, 74, 6, 3), ing('i_huile', 'Huile de table', 'Épicerie', 'L', 22, 17, 30, 10),
  ], itemOv: {}, delItems: [], sups: [], supOv: {}, delSups: [], cats: [], categories: [], catOv: {}, delCats: [], stockOv: {} };
  const rec = (lines) => ({ status: 'complete', yield: 1, lines: lines.map(([i, qty]) => ({ ing: i, qty })) });
  const recipes = { p_tajine: rec([['i_poulet', 0.35], ['i_legumes', 0.12]]), p_couscous: rec([['i_poulet', 0.2], ['i_semoule', 0.18], ['i_legumes', 0.3]]), p_brochettes: rec([['i_poulet', 0.3]]), p_panini: rec([['i_poulet', 0.12], ['i_fromage', 0.03]]),
    p_boeuf: rec([['i_boeuf', 0.28]]), p_kefta: rec([['i_kefta', 0.2]]), p_burger: rec([['i_kefta', 0.15], ['i_fromage', 0.03]]), p_omelette: rec([['i_oeuf', 3], ['i_fromage', 0.04]]), p_salmar: rec([['i_tomate', 0.2]]),
    b_the: rec([['i_menthe', 0.1]]), b_orange: rec([['i_orange', 0.45]]), b_avocat: rec([['i_avocat', 0.18], ['i_lait', 0.15]]), b_cafe: rec([['i_cafe', 0.008]]), b_nous: rec([['i_cafe', 0.008], ['i_lait', 0.1]]) };

  return {
    key: 'atlas', merchant: 'cafe-atlas', name: 'Café Atlas', type: 'restaurant', city: 'Casablanca', plan: 'pro',
    menu: { cats: CATS.map(([id, name]) => ({ id, name })), items: DISHES.map((d) => ({ id: d[0], name: d[1], price: d[3], catId: d[2], avail: true })) },
    catalog: null, sales: kept, audit, clients: clients.filter((c) => c.visits), suppliers, orders, ledger, cheques, balances: [],
    drawer: drawerOf('w_nadia', 'till-atlas', kept, [...days('2026-12-18', '2026-12-23').map((day) => ({ day, open: 7.8, close: 23.4, float: 500, gap: { '2026-12-19': -20, '2026-12-22': 10 }[day] || 0 })), { day: TODAY, open: 7.8, float: 500, moves: [{ kind: 'out', mad: 120, why: 'Pain', h: 9.6 }, { kind: 'in', mad: 200, why: 'Monnaie', h: 10.5 }] }]),
    docs: {
      expenses: { list: expenses },
      charges: { lines: [['loyer', 'Loyer du local', 'rent', 14000], ['assurance', 'Assurance', 'insurance', 650], ['logiciel', 'Kiwi Pro', 'software', 399]].map(([id, label, cat, amount]) => ({ id, label, cat, freq: 'month', versions: [{ from: '2025-10', amount }], until: '' })) },
      team: { members, hours: hoursFrom(entries), shifts },
      attendance: { entries: [...entries, ...[['w_salma', 7.77], ['w_fatima', 8.95], ['w_nadia', 9.03], ['w_hicham', 9.97]].map(([id, t], i) => { const x = members.find((y) => y.id === id); return { id: 'now' + i, staffId: id, name: `${x.firstName} ${x.lastName}`, role: x.function, inTs: at(TODAY, t), outTs: null, ...(id === 'w_fatima' ? { breaks: [{ inTs: at(TODAY, 11.5) }] } : {}) }; })] }, stock,
      costs: { recipes, items: Object.fromEntries(DISHES.map((d) => [d[0], { cost: costOf(d, TODAY) }])) },
      receipt: { vat: { mode: 'rate', rate: 10, included: true } },
      hours: { v: 1, week: week((k) => (k === 'fri' ? [['08:00', '12:30'], ['14:30', '23:30']] : k === 'sat' ? [['08:00', '23:30']] : [['08:00', '23:00']])), exceptions: [{ id: 'reveillon', kind: 'hours', label: 'Réveillon', from: '2026-12-31', to: '2026-12-31', periods: [{ from: '08:00', to: '24:00' }] }], overrides: [] },
    },
    tax: { regime: 'reel', company: false, activity: 'restaurant', family: 'services', tvaMonthly: true, salaryKind: 'net', dependents: 2, startedOn: '2023-11-01' },
  };
}
const month2 = (day) => Number(day.slice(5, 7));
function hoursFrom(entries) { const h = {}; for (const e of entries) if (e.outTs) { const d = businessDate(e.inTs); (h[e.staffId] = h[e.staffId] || {})[d] = Math.round(((h[e.staffId][d] || 0) + (e.outTs - e.inTs) / H) * 100) / 100; } return h; }

/* ── Boutique Nour ──────────────────────────────────────────────────────── */
const SHELVES = [['c_abaya', 'Abayas'], ['c_robe', 'Robes'], ['c_haut', 'Hauts'], ['c_acc', 'Accessoires']];
/* id, nom, rayon, prix, coût, poids, tailles, stock par taille, dernier jour vendu ('' = se vend) */
const PRODUCTS = [
  ['a_nour', 'Abaya Nour', 'c_abaya', 390, 165, 20, ['S', 'M', 'L', 'XL'], [6, 0, 5, 3], ''], ['a_yasmine', 'Abaya Yasmine', 'c_abaya', 450, 210, 9, ['S', 'M', 'L', 'XL'], [4, 3, 4, 2], ''],
  ['a_perle', 'Abaya Perle', 'c_abaya', 520, 260, 0, ['S', 'M', 'L'], [5, 6, 5], '2026-07-11'], ['r_lina', 'Robe Lina', 'c_robe', 280, 120, 13, ['36', '38', '40', '42'], [3, 5, 4, 2], ''],
  ['r_sofia', 'Robe Sofia', 'c_robe', 320, 150, 7, ['36', '38', '40', '42'], [2, 2, 3, 3], ''], ['r_soir', 'Robe du soir Malika', 'c_robe', 690, 380, 0, ['38', '40'], [4, 5], '2026-06-02'],
  ['h_kimono', 'Kimono Safran', 'c_haut', 240, 105, 10, ['TU'], [11], ''], ['h_chemise', 'Chemise Rita', 'c_haut', 180, 78, 14, ['S', 'M', 'L'], [7, 6, 4], ''], ['h_pull', 'Pull Atlas', 'c_haut', 210, 95, 11, ['S', 'M', 'L'], [5, 2, 6], ''],
  ['h_blazer', 'Blazer Ivoire', 'c_haut', 420, 240, 0, ['38', '40', '42'], [4, 4, 3], '2026-08-20'], ['x_foulard', 'Foulard soie', 'c_acc', 90, 32, 30, ['TU'], [44], ''], ['x_hijab', 'Hijab mousseline', 'c_acc', 60, 18, 44, ['TU'], [71], ''],
  ['x_ceinture', 'Ceinture tressée', 'c_acc', 120, 48, 8, ['TU'], [15], ''], ['x_sac', 'Sac cabas', 'c_acc', 260, 130, 6, ['TU'], [6], ''], ['x_pochette', 'Pochette brodée', 'c_acc', 150, 82, 0, ['TU'], [19], '2026-08-03'],
];
const SHADES = { a_yasmine: 'Bordeaux', a_perle: 'Gris perle', r_lina: 'Vert olive', r_sofia: 'Bleu nuit', h_kimono: 'Safran', h_chemise: 'Blanc', h_pull: 'Camel', h_blazer: 'Ivoire', x_foulard: 'Rose', x_hijab: 'Beige', x_ceinture: 'Marron', x_pochette: 'Doré' };
export function nour() {
  const r = rng(77001), sales = [], audit = [], clients = people(r, 90, 'cn_');
  const variants = PRODUCTS.flatMap((p) => p[6].map((size, i) => ({ id: `v_${p[0]}_${size}`, productId: p[0], colorId: 'c', colorFamily: '', colorLabel: SHADES[p[0]] || 'Noir', colorHex: '#111111', size, stock: p[7][i], base: p[7][i], baseAt: at(FIRST, 9), barcodes: [] })));
  let n = 0;
  for (const day of days(FIRST, TODAY)) {
    const wd = dow(day); if (wd === 0) continue;                 // fermé le dimanche
    const month = day.slice(5, 7), ram = day >= '2026-03-05' && day <= '2026-03-20';
    let base = [0, 4, 4.3, 4.6, 5, 4.8, 8.2][wd] * (month === '08' ? 0.7 : 1) * (month === '12' ? 1.12 : 1) * (ram ? 2.1 : 1);
    let count = Math.max(1, Math.round(r.around(base, 0.3))); if (day === TODAY) count = 2;
    for (let k = 0; k < count; k++) {
      const ts = at(day, day === TODAY ? 10.2 + k * 0.8 : 10 + r() * 9.8);
      const lines = [], items = r.weighted([[1, 6], [2, 3], [3, 1]]);
      for (let i = 0; i < items; i++) {
        const p = r.weighted(PRODUCTS.map((x) => [x, x[8] ? (day <= x[8] ? 2 : 0) : x[5]]));
        let size = r.weighted(p[6].map((s) => [s, s === 'M' || s === '38' ? 4 : 2]));
        if (p[0] === 'a_nour' && size === 'M' && day >= '2026-12-08') size = 'L';   // la taille M est finie depuis le 8
        lines.push({ i: p[0], v: `v_${p[0]}_${size}`, n: p[6].length > 1 ? `${p[1]} · ${size}` : p[1], bn: p[1], c: Object.fromEntries(SHELVES)[p[2]], q: 1, t: p[3], k: p[4] });
      }
      const gross = lines.reduce((s, l) => s + cents(l.t), 0), disc = r() < 0.1 ? Math.round(gross * 0.1 / 100) * 100 : 0, total = gross - disc;
      const m = r(), method = m < 0.34 ? 'card' : m < 0.4 ? 'transfer' : 'cash', client = r() < 0.38 ? r.pick(clients) : null, id = 'bn-' + String(++n).padStart(5, '0');
      sales.push({ id, ts, amount_cents: total, gross_amount_cents: gross, discount_amount_cents: disc, method, lines, tip_cents: 0, seller_id: 'n_nour', seller_name: 'Nour', client_id: client ? client.id : null, channel: '' });
      if (client) { client.first = client.first || ts; client.last = ts; client.visits++; client.cents += total; }
      if (r() < 0.018 && day !== TODAY) {
        const rid = 'bn-r' + String(n).padStart(5, '0');
        sales.push({ id: rid, ts: at(addBusinessDays(day, 1), 11), amount_cents: -total, method, lines: [], seller_id: 'n_nour', seller_name: 'Nour', client_id: null, channel: 'refund' });
        audit.push({ sale_id: id, action: 'refund', reason: 'size', note: rid, actor: 'Nour', actor_id: 'n_nour', amount_cents: total, method, sale_ts: ts, ts: at(addBusinessDays(day, 1), 11) });
      }
    }
  }
  const suppliers = [['s_derb', 'Textile Derb Omar', ice(21)], ['s_garage', 'Garage Allal Gros', ''], ['s_pack', 'Emballages Plus', ice(5)], ['s_bail', 'Agence Al Manar', ice(23)]].map(([id, name, i]) => ({ id, name, ice: i, terms_days: 0 }));
  const expenses = [], spend = (date, supplier, category, ttc, rate, method, note) => expenses.push({ id: 'en-' + (expenses.length + 1), date, amountCents: cents(ttc), category, method, supplier, note, vatCents: rate ? Math.round(cents(ttc) * rate / (100 + rate)) : 0, source: 'manual', createdAt: at(date, 17), updatedAt: at(date, 17) });
  for (const day of days(FIRST, '2026-12-23')) {
    const dd = day.slice(8);
    if (dd === '03') spend(day, 'Textile Derb Omar', 'supplier', Math.round(r.around(9200, 0.15)), 20, 'transfer', 'Facture TD-' + day.slice(2, 7).replace('-', ''));
    if (dd === '18') spend(day, 'Garage Allal Gros', 'supplier', Math.round(r.around(3600, 0.2)), 0, 'cash', 'Accessoires');
    if (dd === '09') spend(day, 'Emballages Plus', 'packaging', Math.round(r.around(420, 0.1)), 20, 'card', 'Sacs et papier');
    if (dd === '14') spend(day, 'Agence Al Manar', 'marketing', 600, 20, 'card', 'Publicité Instagram');
  }
  const debt = (i, day, mad, ref) => ({ id: 'bal-' + i, customer_id: clients[i].id, ticket_ref: ref, total_cents: cents(mad), created_ts: at(day, 16) });
  return {
    key: 'nour', merchant: 'boutique-nour', name: 'Boutique Nour', type: 'boutique', city: 'Rabat', plan: 'plus', menu: null,
    catalog: { v: 1, categories: SHELVES.map(([id, name], order) => ({ id, name, order, color: '#0B6E4F', metaAt: at(FIRST, 9) })), seq: 100, removed: {}, moves: [], variants,
      products: PRODUCTS.map((p) => ({ id: p[0], name: p[1], categoryId: p[2], priceMAD: p[3], cost: p[4], kind: p[6].length > 1 ? 'taille' : 'unique', format: 'piece', createdAt: at(FIRST, 9), metaAt: at(FIRST, 9), reorderLevel: 2, parLevel: 8 })) },
    sales: sales.filter((s) => s.ts <= NOW), audit, clients: clients.filter((c) => c.visits), suppliers, orders: [],
    balances: [debt(3, '2026-10-23', 780, 'T-1841'), debt(8, '2026-11-19', 450, 'T-1990'), debt(15, '2026-12-05', 390, 'T-2077'), debt(21, '2026-12-18', 210, 'T-2144')],
    drawer: drawerOf('nour', 'till-nour', sales, days('2026-12-18', '2026-12-23').filter((d) => dow(d)).map((day) => ({ day, open: 9.9, close: 20.6, float: 300, gap: day === '2026-12-23' ? -30 : 0 }))),
    docs: {
      hours: { v: 1, week: week((k) => (k === 'sun' ? [] : k === 'fri' ? [['10:00', '12:30'], ['15:00', '20:30']] : [['10:00', '13:30'], ['15:00', '20:30']])), exceptions: [], overrides: [] },
      expenses: { list: expenses },
      charges: { lines: [{ id: 'loyer', label: 'Loyer de la boutique', cat: 'rent', freq: 'month', versions: [{ from: '2025-10', amount: 4500 }], until: '' }] },
      team: { members: [] }, attendance: { entries: [] },
    },
    tax: { regime: 'ae', activity: 'clothes', family: 'commerce', aeMonthly: false, dependents: 1, startedOn: '2024-05-01' },
  };
}

/* ── dans la base locale ────────────────────────────────────────────────── */
export function seed(db, shop, accountId, now = NOW) {
  const m = shop.merchant, tx = (fn) => { db.exec('BEGIN'); try { fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } };
  tx(() => {
    db.prepare("INSERT OR REPLACE INTO merchant_config(merchant,account_id,features,name,type,status,plan,city,till_epoch,updated_ts) VALUES(?,?,?,?,?,'active',?,?,0,?)").run(m, accountId, '{}', shop.name, shop.type, shop.plan, shop.city, now);
    if (shop.menu) db.prepare('INSERT OR REPLACE INTO menus(merchant,name,type,data,updated_ts) VALUES(?,?,?,?,?)').run(m, shop.name, shop.type, JSON.stringify(shop.menu), now);
    if (shop.catalog) db.prepare('INSERT OR REPLACE INTO catalogs(merchant,data,rev,updated_ts) VALUES(?,?,1,?)').run(m, JSON.stringify(shop.catalog), now);
    const doc = db.prepare('INSERT OR REPLACE INTO store_docs(merchant,feature,data,rev,updated_ts) VALUES(?,?,?,1,?)');
    for (const [f, data] of Object.entries(shop.docs)) doc.run(m, f, JSON.stringify(data), now);
    /* les réponses à l'entretien fiscal, là où le nouvel assistant les range */
    if (shop.tax) doc.run(m, 'kiwiai', JSON.stringify({ tax: shop.tax }), now);
    const s = db.prepare('INSERT INTO sales(id,merchant,ts,received_ts,amount,amount_cents,gross_amount_cents,discount_amount_cents,method,lines,payment_parts,channel,client_id,seller_id,seller_name,tip_cents,void_ts,void_reason,void_actor,void_actor_id,label) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
    for (const x of shop.sales) s.run(x.id, m, x.ts, x.ts, Math.round(x.amount_cents / 100), x.amount_cents, x.gross_amount_cents ?? null, x.discount_amount_cents || null, x.method, JSON.stringify(x.lines), x.payment_parts ? JSON.stringify(x.payment_parts) : null, x.channel || null, x.client_id, x.seller_id, x.seller_name, x.tip_cents || 0, x.void_ts || null, x.void_reason || null, x.void_actor || null, x.void_actor_id || null, '');
    const a = db.prepare('INSERT INTO sale_audit(merchant,sale_id,action,reason,note,actor,actor_id,amount,amount_cents,method,sale_ts,ts) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)');
    for (const x of shop.audit) a.run(m, x.sale_id, x.action, x.reason, x.note, x.actor, x.actor_id, Math.round(x.amount_cents / 100), x.amount_cents, x.method, x.sale_ts, x.ts);
    const c = db.prepare('INSERT INTO clients(merchant,id,name,phone,visits,spend,spend_cents,first_seen,last_seen,consent,updated_ts,srv_ts) VALUES(?,?,?,?,?,?,?,?,?,1,?,?)');
    for (const x of shop.clients) c.run(m, x.id, x.name, x.phone, x.visits, Math.round(x.cents / 100), x.cents, x.first, x.last, x.last, x.last);
    const u = db.prepare("INSERT INTO suppliers(merchant,id,name,ice,terms_days,source,created_ts,updated_ts) VALUES(?,?,?,?,?,'test',?,?)");
    for (const x of shop.suppliers) u.run(m, x.id, x.name, x.ice, x.terms_days, now, now);
    const p = db.prepare("INSERT INTO purchase_orders(id,merchant,seq,number,supplier,supplier_id,status,total_cents,created_ts,updated_ts) VALUES(?,?,?,?,?,?,'received',?,?,?)");
    const l = db.prepare('INSERT INTO purchase_order_lines(id,merchant,number,line_no,sku,label,item_id,unit,qty,unit_cents,received_qty,created_ts) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)');
    for (const o of shop.orders) { const num = 'BC-' + String(o.n).padStart(4, '0'), ts = at(o.day, 9); p.run(m + '-po-' + o.n, m, o.n, num, o.supplier, o.supplier_id, o.lines.reduce((t, x) => t + x.qty * x.unit_cents, 0), ts, ts); o.lines.forEach((x, i) => l.run(`${m}-pol-${o.n}-${i}`, m, num, i + 1, x.item_id, x.label, x.item_id, x.unit, x.qty, x.unit_cents, x.qty, ts)); }
    const g = db.prepare("INSERT INTO money_ledger(id,merchant,idem_key,entry_date,amount_cents,direction,party_type,party_id,kind,method,ref,created_by,created_at) VALUES(?,?,?,?,?,?,'supplier',?,?,?,?,'Propriétaire',?)");
    for (const x of shop.ledger || []) g.run(`ml_${m}_${x.n}`, m, `test:${m}:${x.n}`, x.date, x.cents, x.direction, x.party, x.kind, x.method, x.ref, at(x.date, 11));
    const q = db.prepare("INSERT INTO cheques(merchant,id,idem_key,kind,direction,amount_cents,number,drawer_name,reception_date,due_date,status,party_type,party_id,party_name,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    for (const x of shop.cheques || []) q.run(m, 'chq_' + String(x.n).padStart(18, '0'), `test:${m}:chq:${x.n}`, x.kind, x.direction, x.cents, x.number, x.direction === 'received' ? x.name : '', x.date, x.due, x.status, x.party ? 'supplier' : '', x.party, x.name, at(x.date, 11), at(x.date, 11));
    const z = db.prepare('INSERT INTO cash_session_events(id,merchant,session_id,terminal_id,event_type,expected_cents,counted_cents,gap_cents,movement_kind,movement_amount_cents,movement_reason,actor_id,opened_ts,occurred_ts) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
    for (const x of shop.drawer || []) z.run(`${m}-${x.id}`, m, x.session_id, x.terminal_id, x.event_type, x.expected_cents ?? null, x.counted_cents ?? null, x.gap_cents ?? null, x.movement_kind ?? null, x.movement_amount_cents ?? null, x.movement_reason ?? null, x.actor_id, x.opened_ts, x.occurred_ts);
    const b = db.prepare('INSERT INTO retail_balances(merchant,id,customer_id,ticket_ref,total_cents,created_ts) VALUES(?,?,?,?,?,?)');
    for (const x of shop.balances) b.run(m, x.id, x.customer_id, x.ticket_ref, x.total_cents, x.created_ts);
  });
}
