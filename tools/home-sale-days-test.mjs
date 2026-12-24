/* L'accueil demande le jour d'une journée, pas celui de chaque vente.
 *
 * 24 déc. 2026. « 30 jours » figeait un téléphone une seconde : pour ranger 10 000 ventes par
 * journée, dailyTotals puis openDays demandaient à chacune son jour, et chaque réponse relisait le
 * fuseau et l'heure de bascule du commerce (17 625 lectures). Ici, les vraies fonctions
 * (assets/daterange/, assets/day-report.js) rangent le même registre qu'un calcul naïf, vente par
 * vente, dans quatre fuseaux et à travers un changement d'heure, en ne lisant la bascule que
 * quelques dizaines de fois. Et l'état du lien avec la caisse, lu à chaque image, ne parcourt plus
 * la mémoire de l'appareil pour une file d'attente que personne ne demande.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import vm from 'node:vm';
import coreTestSource from './core-test-source.cjs';
const root = process.env.KIWI_ROOT || path.resolve(import.meta.dirname, '..');
const read = (file) => coreTestSource.readFileSync(path.join(root, file), 'utf8');
const HOME = read('assets/dateRange.js'), REPORT = read('assets/day-report.js'), LINK = read('assets/live-link.js');
const DAY = 864e5;

function declaration(source, name) {
  const start = source.indexOf('function ' + name + '('); assert.ok(start >= 0, name);
  for (let i = source.indexOf(') {', start) + 2, depth = 0; i < source.length; i++) {
    if (source[i] === '{') depth++; else if (source[i] === '}' && !--depth) return source.slice(start, i + 1);
  }
  throw new Error('accolades : ' + name);
}

/* La réponse de référence : un formateur neuf, dans le fuseau du commerce. */
function dayOf(ts, zone, cutoff, format) {
  const p = {}; format.formatToParts(new Date(ts)).forEach((x) => { p[x.type] = x.value; });
  const key = `${p.year}-${p.month}-${p.day}`;
  return +p.hour >= cutoff ? key : new Date(Date.parse(key + 'T00:00:00Z') - DAY).toISOString().slice(0, 10);
}

function home(zone, cutoff, now) {
  let hours = 0;
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } }
  const window = { addEventListener() {}, dispatchEvent() {}, KiwiConfig: { timezone: zone }, KiwiHours: { derivedCutoff() { hours++; return cutoff; } } };
  const ctx = vm.createContext({ window, document: { addEventListener() {}, querySelector: () => null }, location: { pathname: '/dashboard.html', search: '' }, console, CustomEvent: class {}, Intl, Date: Clock,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, activeMerchantSlug: () => 'boutique', rows: [] });
  vm.runInContext(REPORT, ctx);
  vm.runInContext(['addMerchantDays', 'merchantDayBounds', 'merchantDayKey', 'dailyTotals', 'openDays'].map((n) => declaration(HOME, n)).join('\n')
    + '\nfunction realSalesList() { return rows; } function closedBounds() { return range; } var range;', ctx);
  return { ctx, reads: () => hours, reset() { hours = 0; } };
}

/* 10 000 ventes sur 45 jours, dont des dizaines à la minute même de la bascule. */
function sales(end, edges, seed) {
  let s = seed; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const out = Array.from({ length: 10000 }, (_, i) => ({ ts: Math.floor(end - rnd() * 45 * DAY), amount: Math.round(rnd() * 30000) / 100, ref: 'T-' + i }));
  edges.forEach((at) => [-60000, -1, 0, 1, 60000].forEach((d) => out.push({ ts: at + d, amount: 7 })));
  return out;                       // dans le désordre : une vente saisie hors ligne arrive en retard
}

for (const [zone, cutoff, today] of [['Europe/Paris', 5, '2026-11-08'], ['America/New_York', 3, '2026-03-20'], ['Africa/Casablanca', 6, '2026-08-20'], ['UTC', 0, '2026-12-24']]) {
  const now = Date.parse(today + 'T20:15:00Z'), h = home(zone, cutoff, now), { ctx } = h;
  const format = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
  const first = new Date(Date.parse(today + 'T00:00:00Z') - 29 * DAY).toISOString().slice(0, 10);
  const edges = Array.from({ length: 31 }, (_, i) => ctx.merchantDayBounds(ctx.addMerchantDays(first, i), 'boutique').from);
  ctx.rows = sales(now, edges, 11); ctx.range = [edges[0], now + 1];
  const naive = new Array(30).fill(0), open = new Set();
  ctx.rows.forEach((e) => {
    const day = dayOf(e.ts, zone, cutoff, format), i = Math.round((Date.parse(day) - Date.parse(first)) / DAY);
    if (e.ts >= edges[0] && i >= 0 && i < 30) naive[i] += e.amount;
    if (e.ts >= edges[0] && e.ts < now + 1) open.add(day);
  });
  h.reset();
  const totals = Array.from(ctx.dailyTotals(ctx.rows, edges[0], 30));
  const forTotals = h.reads(); h.reset();
  assert.equal(ctx.openDays(), open.size, `${zone} : journées ouvertes`);
  const forDays = h.reads();
  naive.forEach((want, i) => assert.ok(Math.abs(totals[i] - want) < 1e-6, `${zone} · ${ctx.addMerchantDays(first, i)} : ${totals[i]} au lieu de ${want}`));
  assert.ok(forTotals <= 40, `${zone} : la bascule lue ${forTotals} fois pour ranger ${ctx.rows.length} ventes`);
  assert.ok(forDays < ctx.rows.length * 2, `${zone} : ${forDays} lectures pour compter les journées`);
  /* Dans l'ordre du registre (la caisse encaisse dans l'ordre), une question par journée. */
  ctx.rows = ctx.rows.slice().sort((a, b) => a.ts - b.ts); h.reset();
  assert.equal(ctx.openDays(), open.size);
  assert.ok(h.reads() <= 70, `${zone} : ${h.reads()} lectures pour ${open.size} journées dans l'ordre`);
  console.log(`  ✓ ${zone} : 30 journées justes au centime, bascule lue ${forTotals} fois au lieu de ${ctx.rows.length}`);
}

/* L'état du lien : la file de l'appareil n'est comptée que si on la demande. */
{
  let scans = 0;
  const ctx = vm.createContext({ on: () => true, merchant: () => 'boutique', lastSync: 7, lastFeedError: null, kept: null, feedSales: [1, 2], feedComplete: { boutique: true }, operatorSnapshot: null,
    queueStatus: () => { scans++; return { total: 3, sales: 2 }; } });
  const at = LINK.indexOf('status: function () {');
  assert.ok(at > 0);
  const s = vm.runInContext('(' + declaration(LINK.slice(at).replace('status: function ()', 'function status()'), 'status') + ')', ctx)();
  assert.equal(s.backfillComplete, true); assert.equal(s.bridged, 2);
  assert.equal(scans, 0, 'savoir si le livre est complet ne parcourt pas la mémoire de l\'appareil');
  assert.equal(s.queued, 3); assert.equal(s.queue.sales, 2);
  assert.equal(scans, 1, 'la file demandée deux fois est comptée une fois');
  console.log('  ✓ état du lien : la file d\'attente se compte à la demande');
}
console.log('✓ home-sale-days-test');
