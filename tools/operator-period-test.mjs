// Le portefeuille de la console par période (19 déc. 2026) : hier, semaine, mois, année, dates.
// Tient les bornes (journée de 5 h, lundi, mois précédent, année), l'accord avec une somme
// refaite à la main, et le refus d'une période inconnue ou mal écrite.
import assert from 'node:assert/strict';
import { fixture } from './server-money-fixture.mjs';
import { rosterPeriod } from '../functions/api/admin/_period.js';
import { businessBoundary, businessDate } from '../functions/api/_business-day.js';
import { operatorToken, operatorIdToken } from '../functions/auth/_lib.js';
import { onRequestGet as clients } from '../functions/api/admin/clients.js';

const at = (text) => Date.parse(text);
const days = (key, now, extra = '') => { const p = rosterPeriod(new URLSearchParams('period=' + key + extra), at(now)); return p && [p.from, p.to]; };
const SAT = '2026-12-19T10:00:00Z';
assert.deepEqual(days('today', SAT), ['2026-12-19', '2026-12-19']);
assert.deepEqual(days('yesterday', SAT), ['2026-12-18', '2026-12-18']);
assert.deepEqual(days('week', SAT), ['2026-12-14', '2026-12-19'], 'la semaine commence lundi');
assert.deepEqual(days('week', '2026-12-20T10:00:00Z'), ['2026-12-14', '2026-12-20'], 'dimanche reste dans la semaine');
assert.deepEqual(days('week', '2026-12-21T10:00:00Z'), ['2026-12-21', '2026-12-21'], 'lundi en ouvre une autre');
assert.deepEqual(days('month', SAT), ['2026-12-01', '2026-12-19']);
assert.deepEqual(days('lastmonth', SAT), ['2026-11-01', '2026-11-30']);
assert.deepEqual(days('lastmonth', '2027-01-05T10:00:00Z'), ['2026-12-01', '2026-12-31'], 'janvier remonte à décembre');
assert.deepEqual(days('year', SAT), ['2026-01-01', '2026-12-19']);
assert.deepEqual(days('yesterday', '2027-01-01T02:00:00Z'), ['2026-12-30', '2026-12-30'], 'à 2 h du matin, la journée en cours est encore celle du 31');
for (const bad of ['&from=2026-12-10&to=2026-12-01', '&from=2026-02-30&to=2026-03-02', '&from=hier&to=2026-12-01', '']) assert.equal(days('custom', SAT, bad), null, 'dates refusées : ' + bad);
assert.equal(days('siècle', SAT), null);

const f = await fixture(new URL('..', import.meta.url).pathname);
const now = Date.now(), DAY = 86400000, shop = f.merchant, other = 'server-other-shop', book = [];
const put = (merchant, ts, cents, voided = null) => {
  f.sql.prepare("INSERT INTO sales(merchant,id,ts,amount,amount_cents,void_ts,method) VALUES(?,?,?,?,?,?,'cash')").run(merchant, 's' + book.length, ts, Math.round(cents / 100), cents, voided);
  book.push({ merchant, ts, cents, voided });
};
for (let i = 0; i < 420; i++) put(i % 3 ? shop : other, now - Math.round(i * DAY * .97), i % 11 === 5 ? -1250 : 1005 + i, i % 13 === 4 ? now : null);
const opening = businessBoundary(businessDate(now));
put(shop, opening - 1, 7777); put(shop, opening, 3333);   // la bascule de 5 h, à une milliseconde près
const Cookie = 'kiwi_op=' + await operatorToken(f.env.AUTH_SECRET) + '; kiwi_op_id=' + await operatorIdToken(f.env.AUTH_SECRET, 'money-operator');
const get = async (query) => {
  const r = await clients({ env: f.env, request: new Request('https://kiwi.test/api/admin/clients' + query, { headers: { Cookie } }) });
  return { status: r.status, body: await r.json() };
};
const first = businessDate(now - 40 * DAY), last = businessDate(now - 9 * DAY);
for (const query of ['', '?period=yesterday', '?period=week', '?period=month', '?period=lastmonth', '?period=year', `?period=custom&from=${first}&to=${last}`]) {
  const { status, body } = await get(query); assert.equal(status, 200);
  const inside = (s) => { const d = businessDate(s.ts); return !s.voided && d >= body.period.from && d <= body.period.to; };
  for (const merchant of [shop, other]) {
    const rows = book.filter((s) => s.merchant === merchant && inside(s)), got = body.clients.find((c) => c.merchant === merchant);
    assert.equal(Math.round(got.period_amount * 100), rows.reduce((s, x) => s + x.cents, 0), `${query || 'aujourd’hui'} · ${merchant} · montant`);
    assert.equal(got.period_count, rows.filter((x) => x.cents > 0).length, `${query || 'aujourd’hui'} · ${merchant} · ventes`);
    if (!query) assert.deepEqual([got.period_amount, got.period_count], [got.today_amount, got.today_count]);
  }
}
assert.equal((await get('?period=siecle')).status, 400);
assert.equal((await clients({ env: f.env, request: new Request('https://kiwi.test/api/admin/clients?period=year') })).status, 403);
console.log('✓ operator-period : bornes, sommes et refus');
