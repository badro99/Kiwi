#!/usr/bin/env node
// The hour on paper is the shop's. Chrome 109, the last one for Windows 7, still
// believes Morocco is at UTC+1: on 1 January 2027 a shop in Guelmim sold at 08:39
// and its receipt said 09:39. Every device zone must print the same hour.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const SALE = Date.parse('2027-01-01T08:39:00Z'), NIGHT = Date.parse('2027-01-01T23:30:00Z');
let checks = 0;
const same = (got, want, label) => { assert.equal(got, want, label); checks++; };

// An engine whose zone table predates the reform: Casablanca is always UTC+1.
const oldIntl = { ...Intl, DateTimeFormat: function (locale, o) {
  return new Intl.DateTimeFormat(locale, o && /^Africa\/(Casablanca|El_Aaiun)$/.test(o.timeZone) ? { ...o, timeZone: 'Etc/GMT-1' } : o);
} };
function till(timezone, intl) {
  const store = new Map();
  const w = vm.createContext({ Date, Intl: intl, console, setTimeout, clearTimeout, URL, navigator: { language: 'fr' },
    location: { pathname: '/kiwi-caisse.html', search: '', hostname: 'x.test' },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    document: { addEventListener() {}, documentElement: { lang: 'fr' }, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
    CustomEvent: class { constructor(t, o) { this.type = t; Object.assign(this, o); } },
    KiwiConfig: { timezone } });
  w.window = w; w.addEventListener = () => {}; w.dispatchEvent = () => true;
  for (const p of ['assets/kit/haptics.js', 'assets/day-report.js', 'assets/receipt.js']) vm.runInContext(read(p), w, { filename: p });
  return w;
}
const before = process.env.TZ;
try {
  for (const device of ['Etc/GMT-1', 'Europe/Paris', 'UTC', 'America/New_York']) {
    process.env.TZ = device;
    for (const intl of [Intl, oldIntl]) {
      const w = till('Africa/Casablanca', intl);
      const doc = w.KiwiReceipt.build({ ref: '1008', ts: SALE, lines: [{ name: 'Article', qty: 1, total: 23 }], total: 23, method: 'cash' });
      same(doc.meta.time, '08:39', `${device}: the receipt says the shop's hour`);
      same(doc.meta.date, '01/01/2027', `${device}: and its date`);
      same(doc.meta.ts, SALE, `${device}: the recorded instant does not move`);
      const late = w.KiwiReceipt.build({ ref: '9', ts: NIGHT, lines: [], total: 1 });
      same(late.meta.date + ' ' + late.meta.time, '01/01/2027 23:30', `${device}: no jump to the next day`);
      const z = w.KiwiReceipt.buildSummary([{ ts: NIGHT, total: 1 }, { ts: SALE, total: 23 }], {});
      same(z.meta.time, '08:39 · 23:30', `${device}: the sales summary too`);
      same(String(w.KiwiDayReport.wall(new Date(NaN))), 'Invalid Date', `${device}: a broken date stays one`);
    }
    const paris = till('Europe/Paris', Intl).KiwiReceipt.build({ ref: '1', ts: SALE, lines: [], total: 1 });
    same(paris.meta.time, '09:39', `${device}: a shop declared in Paris prints Paris time`);
  }
  // The retail till and the printed Z use the same hour.
  for (const kind of ['boutique', 'maison']) {
    const src = read(`assets/pos-${kind}/sales.js`);
    const at = src.indexOf('  const DAYS '), end = src.indexOf('\n', src.indexOf('  const fmtHM '));
    process.env.TZ = 'Etc/GMT-1';
    const w = till('Africa/Casablanca', oldIntl);
    const f = vm.runInContext(`(() => { ${src.slice(at, end)}\n return { fmtHM, fmtDT }; })()`, w);
    same(f.fmtHM(new Date(SALE)), '08:39', `${kind}: the sale's hour on the till`);
    assert.match(f.fmtDT(new Date(SALE)), /1 janv\. · 08:39$/); checks++;
  }
} finally { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; }
console.log(`receipt-shop-hour-test: ${checks} checks OK`);
