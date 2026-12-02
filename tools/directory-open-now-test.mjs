#!/usr/bin/env node
/* Annuaire · « Ouvert maintenant » (scorecard 830, 2 Dec 2026).
 * A Kiwi client's listing says whether the shop is open right now, from the
 * hours its till publishes, on the shop's clock (zone law: Morocco is UTC
 * since 20 Sept 2026, whatever the runtime's tzdata says). Closed, it says
 * when it opens. A listing with hours is cached one minute, not five, so the
 * word cannot stay wrong for long.
 *   node tools/directory-open-now-test.mjs */
import assert from 'node:assert/strict';
import { openStatus } from '../functions/api/_directory.js';
import { directoryPage, BASE } from '../functions/api/_directory-page.js';
import { STR } from '../functions/api/_directory-strings.js';
import { directoryDb } from './directory-fixture.mjs';

let n = 0; const eq = (a, b, m) => { n++; assert.deepEqual(a, b, m); };
const at = (iso) => Date.parse(iso);
const day = (periods) => ({ periods });
const CAFE = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'].map((d) => ({ day: d, periods: [{ from: '07:30', to: '22:00' }] })).concat([{ day: 'sun', periods: [{ from: '09:00', to: '14:00' }] }]);
const CASA = 'Africa/Casablanca';
assert.equal(new Date(at('2026-12-02T12:00:00Z')).getUTCDay(), 3, '2 Dec 2026 is a Wednesday'); n++;

eq(openStatus(CAFE, at('2026-12-02T12:00:00Z'), CASA), { open: true, until: '22:00' }, 'Wednesday noon: open until 22:00');
eq(openStatus(CAFE, at('2026-12-02T23:00:00Z'), CASA), { open: false, day: 'thu', from: '07:30', inDays: 1 }, 'Wednesday 23:00: opens tomorrow 07:30');
eq(openStatus(CAFE, at('2026-12-02T06:00:00Z'), CASA), { open: false, day: 'wed', from: '07:30', inDays: 0 }, 'Wednesday 06:00: opens today');
eq(openStatus(CAFE, at('2026-12-05T23:00:00Z'), CASA), { open: false, day: 'sun', from: '09:00', inDays: 1 }, 'Saturday night: Sunday 09:00');
eq(openStatus(CAFE, at('2026-12-06T15:00:00Z'), CASA), { open: false, day: 'mon', from: '07:30', inDays: 1 }, 'Sunday afternoon: Monday');
eq(openStatus(CAFE, at('2026-12-02T22:00:00Z'), CASA), { open: false, day: 'thu', from: '07:30', inDays: 1 }, 'closing time is closed');
eq(openStatus(CAFE, at('2026-12-02T07:30:00Z'), CASA), { open: true, until: '22:00' }, 'opening time is open');

const BAR = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => ({ day: d, periods: d === 'fri' ? [{ from: '18:00', to: '02:00' }] : [] }));
eq(openStatus(BAR, at('2026-12-04T20:00:00Z'), CASA), { open: true, until: '02:00' }, 'overnight: Friday 20:00');
eq(openStatus(BAR, at('2026-12-05T01:00:00Z'), CASA), { open: true, until: '02:00' }, 'overnight: Saturday 01:00 is still Friday night');
eq(openStatus(BAR, at('2026-12-05T03:00:00Z'), CASA), { open: false, day: 'fri', from: '18:00', inDays: 6 }, 'after the night: next Friday');

eq(openStatus(CAFE, at('2026-12-02T21:30:00Z'), 'Europe/Paris'), { open: false, day: 'thu', from: '07:30', inDays: 1 }, 'the shop clock, not UTC (Paris 22:30)');
eq(openStatus(null, at('2026-12-02T12:00:00Z'), CASA), null, 'no hours, nothing said');
eq(openStatus(CAFE.map((d) => ({ ...d, periods: [] })), at('2026-12-02T12:00:00Z'), CASA), null, 'no open day, nothing said');

for (const lang of ['fr', 'en', 'ar']) {
  for (const k of ['openNow', 'openUntil', 'closedNow', 'opensToday', 'opensTomorrow', 'opensDay']) { n++; assert.ok(typeof STR[lang][k] === 'string' && STR[lang][k], lang + '.' + k); }
}

/* The listing page */
const { DB } = directoryDb();
const realNow = Date.now;
const page = async (lang, iso) => {
  Date.now = () => at(iso);
  try {
    const r = await directoryPage({ env: { DB }, request: new Request('https://kiwi-os.com' + BASE[lang] + 'cafe-atlas-casablanca/') }, lang);
    return { html: await r.text(), cache: r.headers.get('Cache-Control') || '' };
  } finally { Date.now = realNow; }
};
let p = await page('fr', '2026-12-02T12:00:00Z');
n++; assert.match(p.html, /class="dir-open is-open"[^>]*>[^<]*<i[^>]*><\/i>Ouvert · jusqu’à 22:00</, 'open, until 22:00');
n++; assert.match(p.cache, /max-age=60\b/, 'a listing with hours is cached one minute: ' + p.cache);
p = await page('fr', '2026-12-02T23:00:00Z');
n++; assert.match(p.html, /class="dir-open is-closed"[^>]*>[^<]*<i[^>]*><\/i>Fermé · ouvre demain à 07:30</, 'closed, opens tomorrow');
p = await page('en', '2026-12-06T15:00:00Z');
n++; assert.match(p.html, /Closed · opens tomorrow at 07:30/, 'English');
p = await page('ar', '2026-12-02T12:00:00Z');
n++; assert.match(p.html, /class="dir-open is-open"/, 'Arabic');
const pub = await directoryPage({ env: { DB }, request: new Request('https://kiwi-os.com/fr/annuaire/epicerie-al-baraka-casablanca/') }, 'fr');
const pubHtml = await pub.text();
n++; assert.ok(!/dir-open/.test(pubHtml), 'a listing without hours says nothing');
n++; assert.match(pub.headers.get('Cache-Control') || '', /max-age=300\b/, 'and keeps its five minutes');
console.log('✓ directory-open-now: ' + n + ' checks');
