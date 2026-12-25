/* Kiwi AI · le corrigé. Les bonnes réponses, recalculées ligne à ligne depuis world.mjs.
 *
 * Aucun import du code de l'assistant ni de son module fiscal : une erreur dans l'un ne peut
 * pas se cacher dans l'autre. Taux écrits ici à la main, lus dans les mêmes textes officiels
 * (CGI 2026, loi 60-26, barème CNSS du CLEISS). Montants en dirhams. */
import { atlas, nour, TODAY, NOW, days, dow } from './world.mjs';
import { businessDate } from '../../functions/api/_business-day.js';

const mad = (c) => Math.round(c) / 100;
const month = (m) => [m + '-01', m + '-' + String(new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate()).padStart(2, '0')];
const top = (map, n = 5, f = (x) => x) => [...map].sort((a, b) => f(b[1]) - f(a[1])).slice(0, n).map((x) => x[0]);

/* Barème 2026 de l'IR sur salaire, écrit en clair : net imposable = brut - cotisations - frais 35 % (ou 25 % plafonnés). */
function netOf(gross, dependents = 0) {
  const social = Math.min(gross, 6000) * 0.0448 + gross * 0.0226;
  const yearGross = gross * 12, costs = yearGross <= 78000 ? yearGross * 0.35 : Math.min(yearGross * 0.25, 35000);
  const base = Math.max(0, yearGross - costs - social * 12);
  const tax = base <= 40000 ? 0 : base <= 60000 ? base * 0.1 - 4000 : base <= 80000 ? base * 0.2 - 10000 : base <= 100000 ? base * 0.3 - 18000 : base <= 180000 ? base * 0.34 - 22000 : base * 0.37 - 27400;
  return gross - social - Math.max(0, tax - Math.min(6, dependents) * 600) / 12;
}
export function grossOf(net) { let lo = net, hi = net * 2; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (netOf(m) < net) lo = m; else hi = m; } return hi; }
export const cnssOf = (gross) => Math.min(gross, 6000) * (0.0448 + 0.0898) + gross * (0.0226 + 0.064 + 0.0411 + 0.016);
export const employerCost = (gross) => gross + Math.min(gross, 6000) * 0.0898 + gross * (0.064 + 0.0411 + 0.016);

function common(shop) {
  const live = shop.sales.filter((s) => !s.void_ts).map((s) => ({ ...s, day: businessDate(s.ts), hour: null }));
  for (const s of live) { const d = Date.parse(s.day + 'T00:00:00Z'); s.hour = 0; s._d = d; }
  const within = (a, b) => live.filter((s) => s.day >= a && s.day <= b);
  const sum = (a, b = a) => mad(within(a, b).reduce((t, s) => t + s.amount_cents, 0));
  const tickets = (a, b = a) => within(a, b).filter((s) => s.amount_cents > 0).length;
  const avg = (a, b = a) => sum(a, b) / tickets(a, b);
  const items = (a, b = a) => { const m = new Map(); for (const s of within(a, b)) for (const l of s.lines) { const x = m.get(l.bn) || { q: 0, t: 0, c: 0 }; x.q += l.q; x.t += l.t; x.c += l.k * l.q; m.set(l.bn, x); } return m; };
  const names = Object.fromEntries(shop.clients.map((c) => [c.id, c]));
  const spent = (a, b, f = () => true) => mad(shop.docs.expenses.list.filter((e) => e.date >= a && e.date <= b && f(e)).reduce((t, e) => t + e.amountCents, 0));
  const share = (a, b, f) => { const all = within(a, b).filter((s) => s.amount_cents > 0); let c = 0, t = 0; for (const s of all) { t += s.amount_cents; if (s.payment_parts) { for (const p of s.payment_parts) if (f(p.method)) c += p.amountCents; } else if (f(s.method)) c += s.amount_cents; } return c / t * 100; };
  return { live, within, sum, tickets, avg, items, names, spent, share };
}

export function atlasTruth(shop = atlas()) {
  const c = common(shop), { within, sum, items, spent } = c, nov = month('2026-11'), oct = month('2026-10'), T = { shop };
  const hourOf = (s) => { const p = new Date(s.ts).toISOString(); return +p.slice(11, 13) + (s.day < '2026-09-20' && !(s.day >= '2026-02-15' && s.day <= '2026-03-21') ? 1 : 0); };
  T.yesterday = sum('2026-12-23'); T.today = sum(TODAY); T.week = sum('2026-12-21', TODAY); T.lastWeek = sum('2026-12-14', '2026-12-20');
  T.nov = sum(...nov); T.oct = sum(...oct); T.nov25 = sum(...month('2025-11')); T.dec = sum('2026-12-01', TODAY); T.y2026 = sum('2026-01-01', TODAY);
  T.sat = ['2026-12-05', '2026-12-12', '2026-12-19'].map((d) => sum(d));
  T.avgNov = c.avg(...nov); T.avgOct = c.avg(...oct);
  T.tajineNov = items(...nov).get('Tajine poulet citron').q;
  T.cardNov = c.share(...nov, (m) => m === 'card');
  const by = new Map(); for (const d of days('2026-01-01', '2026-12-23')) by.set(d, sum(d)); T.bestDay = top(by, 1)[0]; T.bestDaySum = by.get(T.bestDay);
  T.hourSat = (() => { const h = new Map(); for (const s of within('2026-09-24', '2026-12-23')) if (dow(s.day) === 6) h.set(hourOf(s), (h.get(hourOf(s)) || 0) + s.amount_cents); return top(h, 3); })();
  T.spentNov = spent(...nov); T.boissons26 = spent('2026-01-01', TODAY, (e) => e.supplier === 'Distrib Boissons');
  T.discountNov = mad(shop.sales.filter((s) => !s.void_ts && businessDate(s.ts) >= nov[0] && businessDate(s.ts) <= nov[1]).reduce((t, s) => t + (s.discount_amount_cents || 0), 0));
  T.ramadan = sum('2026-02-18', '2026-03-19'); T.beforeRamadan = sum('2026-01-19', '2026-02-17');
  T.deliveryNov = mad(within(...nov).filter((s) => /^(?:delivery|glovo)$/.test(s.channel)).reduce((t, s) => t + s.amount_cents, 0));
  T.drinksNov = [...items(...nov)].filter(([n]) => shop.menu.items.find((i) => i.name === n).catId === 'c_bois').reduce((t, [, x]) => ({ t: t.t + x.t, m: t.m + x.t - x.c }), { t: 0, m: 0 });
  const it = items('2026-12-01', TODAY); T.topMargin = top(new Map([...it].map(([n, x]) => [n, x.t - x.c])), 6); T.topRevenue = top(new Map([...it].map(([n, x]) => [n, x.t])), 6); T.topQty = top(new Map([...it].map(([n, x]) => [n, x.q])), 6);
  T.weak = ['Spaghetti fruits de mer', 'Escalope milanaise', 'Salade César'];
  /* annulations de décembre */
  const v = shop.sales.filter((s) => s.void_ts && businessDate(s.ts) >= '2026-12-01'), vi = v.filter((s) => s.seller_id === 'w_imane');
  T.voidsImane = vi.length; T.voidsAll = v.length; T.voidsImaneMad = mad(vi.reduce((t, s) => t + s.amount_cents, 0));
  /* équipe */
  const mem = shop.docs.team.members, hrs = shop.docs.team.hours, wk = days('2026-12-14', '2026-12-20'); T.hoursWeek = Object.fromEntries(mem.map((m) => [m.firstName, wk.reduce((t, d) => t + (hrs[m.id][d] || 0), 0)]));
  T.netPay = mem.reduce((t, m) => t + m.baseSalary, 0); const g = mem.map((m) => grossOf(m.baseSalary));
  T.grossPay = g.reduce((a, b) => a + b, 0); T.cnssNet = g.reduce((t, x) => t + cnssOf(x), 0); T.cnssGross = mem.reduce((t, m) => t + cnssOf(m.baseSalary), 0);
  T.teamCostNet = g.reduce((t, x) => t + employerCost(x), 0); T.teamCostGross = mem.reduce((t, m) => t + employerCost(m.baseSalary), 0);
  T.cost4000 = [employerCost(grossOf(4000)), employerCost(4000)]; T.cost4500 = employerCost(grossOf(4500));
  /* clients */
  const lost = shop.clients.filter((x) => x.visits >= 5 && (NOW - x.last) / 864e5 >= 45).sort((a, b) => b.cents - a.cents); T.lost = lost.map((x) => x.name);
  T.bestClient = [...shop.clients].sort((a, b) => b.cents - a.cents).slice(0, 2).map((x) => x.name); T.newDec = shop.clients.filter((x) => businessDate(x.first) >= '2026-12-01').length;
  /* TVA de novembre, encaissements */
  const ice = Object.fromEntries(shop.suppliers.map((s) => [s.name, s.ice])); const ded = [], no = [];
  for (const e of shop.docs.expenses.list.filter((x) => x.date >= nov[0] && x.date <= nov[1] && x.vatCents)) {
    const why = !ice[e.supplier] ? 'ice' : !/Facture/.test(e.note) ? 'number' : e.method === 'cash' && e.amountCents > 500000 ? 'cash' : ''; (why ? no : ded).push({ ...e, why });
  }
  T.tvaOut = T.nov / 11; T.tvaIn = mad(ded.reduce((t, e) => t + e.vatCents, 0)); T.tvaDue = T.tvaOut - T.tvaIn; T.tvaBlocked = no.map((e) => e.supplier); T.tvaBlockedMad = mad(no.reduce((t, e) => t + e.vatCents, 0));
  T.tvaDueAll = T.tvaDue - mad(no.filter((e) => e.why !== 'cash').reduce((t, e) => t + e.vatCents, 0));
  T.tvaOctOut = T.oct / 11;
  /* retard du 31 décembre au 15 janvier (CGI, article 208, lu dans le texte) : pénalité 20 % (la TVA retenue sur les clients), majoration 5 % le premier mois, et 5 % pour la déclaration déposée dans les trente jours */
  T.late15 = T.tvaDue * 0.30; T.late15All = T.tvaDueAll * 0.30;
  /* résultat de novembre : ventes HT - marchandise - paie - charges fixes - autres dépenses ; bornes selon paie nette ou chargée, four compté ou non */
  const cogs = [...items(...nov)].reduce((t, [, x]) => t + x.c, 0), goods = ['meat', 'produce', 'grocery', 'drinks', 'supplier'], other = spent(...nov, (e) => !goods.includes(e.category)), fixed = 14000 + 650 + 399;
  T.profit = [T.nov / 1.1 - cogs - T.teamCostNet - fixed - other, T.nov - cogs - T.netPay - fixed - (other - 24000)]; T.cogsNov = cogs;
  const rate = 1 - cogs / (T.nov / 1.1), rateTtc = 1 - cogs / T.nov;
  T.breakEven = [(T.netPay + fixed) / rateTtc / 30.4, (T.teamCostNet + fixed + (other - 24000)) / rate * 1.1 / 30];
  const tj = 26 + 0.35 * 9; T.tajine = { cost: tj, unit: 72 - tj, unitHt: 72 / 1.1 - tj, rate: (72 - tj) / 72 * 100, rateHt: (72 / 1.1 - tj) / (72 / 1.1) * 100, price65: tj / 0.35, price65Ht: tj / 0.35 * 1.1 };
  T.satForecast = [7800, 10600]; T.janGoal = [205000, 270000];
  /* petites questions du quotidien */
  T.ticketsYesterday = c.tickets('2026-12-23'); T.dishesYesterday = top(new Map([...items('2026-12-23')].map(([n, x]) => [n, x.q])), 4);
  T.dishesNov = top(new Map([...items(...nov)].filter(([n]) => ['c_plats', 'c_snack'].includes(shop.menu.items.find((i) => i.name === n).catId)).map(([n, x]) => [n, x.q])), 3);
  const bySeller = (a, b) => { const m = new Map(); for (const s of within(a, b)) m.set(s.seller_name, (m.get(s.seller_name) || 0) + s.amount_cents); return m; };
  const sn = bySeller(...nov); T.sellersNov = Object.fromEntries([...sn].map(([k, v]) => [k, mad(v)])); T.bestSellerNov = top(sn, 1)[0];
  const byDow = new Map(); for (const s of within('2026-09-24', '2026-12-23')) byDow.set(dow(s.day), (byDow.get(dow(s.day)) || 0) + s.amount_cents); T.bestDow = top(byDow, 7); T.byDow = Object.fromEntries([...byDow].map(([k, v]) => [k, mad(v)]));
  T.cashNov = c.share(...nov, (m) => m === 'cash'); T.net5000 = netOf(5000); T.q3 = sum('2026-07-01', '2026-09-30'); T.sept = sum(...month('2026-09')); T.aug = sum(...month('2026-08'));
  T.minimum = [T.y2026 / 1.1 * 0.0025, T.y2026 * 0.0025]; T.chicken = (() => { const e = shop.orders.flatMap((o) => o.lines.filter((l) => /oulet/.test(l.label)).map((l) => [o.day, l.unit_cents / 100])); return [e.find((x) => x[0] >= '2026-01')[1], e[e.length - 1][1]]; })();
  T.stockLow = shop.docs.stock.items.filter((i) => i.currentStock < i.reorderLevel).map((i) => i.name); T.cash = { rent: 14000, pay: T.netPay, tva: T.tvaDue };
  return T;
}

export function nourTruth(shop = nour()) {
  const c = common(shop), { sum, items } = c, T = { shop }, nov = month('2026-11');
  T.week = sum('2026-12-21', TODAY); T.nov = sum(...nov); T.dec = sum('2026-12-01', TODAY); T.y2026 = sum('2026-01-01', TODAY); T.q4 = sum('2026-10-01', TODAY); T.q3 = sum('2026-07-01', '2026-09-30');
  T.q4Tax = T.q4 * 0.005; T.q3Tax = T.q3 * 0.005;
  /* droit complémentaire : selon l'impôt de l'année (0,5 % du chiffre) */
  const bracket = (y) => (y < 500 ? 300 : y <= 1000 ? 390 : y <= 2500 ? 570 : y <= 5000 ? 720 : 1050); T.duty = bracket(T.y2026 * 0.005); T.q4All = T.q4Tax + T.duty; T.q3All = T.q3Tax + T.duty;
  T.dead = ['Abaya Perle', 'Robe du soir Malika', 'Blazer Ivoire', 'Pochette brodée'];
  const cost = Object.fromEntries(shop.catalog.products.map((p) => [p.id, p])), val = (f) => shop.catalog.variants.reduce((t, v) => t + (f(cost[v.productId]) ? Math.max(0, v.stock) * cost[v.productId].cost : 0), 0);
  T.stockValue = val(() => true); T.deadValue = val((p) => T.dead.includes(p.name)); T.stockRetail = shop.catalog.variants.reduce((t, v) => t + v.stock * cost[v.productId].priceMAD, 0);
  T.debtors = shop.balances.map((b) => c.names[b.customer_id]?.name || ''); T.debtTotal = mad(shop.balances.reduce((t, b) => t + b.total_cents, 0));
  const it = items('2026-12-01', TODAY); T.topQty = top(new Map([...it].map(([n, x]) => [n, x.q])), 3); T.topRevenue = top(new Map([...it].map(([n, x]) => [n, x.t])), 3);
  T.refundsDec = shop.audit.filter((a) => businessDate(a.ts) >= '2026-12-01').length; T.abayaNov = items(...nov).get('Abaya Nour').q;
  T.month = T.y2026 / 11.77; T.room = 500000 - T.y2026;
  const byDow = new Map(); for (const s of c.within('2026-09-24', '2026-12-23')) byDow.set(dow(s.day), (byDow.get(dow(s.day)) || 0) + s.amount_cents); T.bestDow = top(byDow, 1)[0];
  T.spentNov = c.spent(...nov); T.oct = sum(...month('2026-10')); T.nov25 = sum(...month('2025-11')); T.avgNov = c.avg(...nov); T.lastWeek = sum('2026-12-14', '2026-12-20'); T.sat = sum('2026-12-19');
  T.cpu = (() => { const tax = T.y2026 * 0.12 * 0.1; return [tax, tax + (tax < 500 ? 1200 : tax <= 1000 ? 1560 : tax <= 2500 ? 2280 : tax <= 5000 ? 2880 : 4200)]; })();
  return T;
}

if (process.argv[1] && process.argv[1].endsWith('truths.mjs')) {
  const show = (T) => { const { shop, ...rest } = T; console.log(shop.name, JSON.stringify(rest, (k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v), 1).replace(/\n\s+/g, ' ')); };
  show(atlasTruth()); show(nourTruth());
}
