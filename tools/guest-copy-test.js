#!/usr/bin/env node
const orderProTestSource = require('./orderpro-test-source.cjs');
/* Guest-page copy · design 2027, §9.6.
 *
 *   node tools/guest-copy-test.js
 *
 * The guest pages no longer vibrate (their navigator.vibrate calls were removed
 * at stage 1, §20.3), so no dictionary value or HTML default may promise a
 * vibration. Fails on "vibr" (vibrate, vibre, vibration, vibrer), the Darija
 * "يهز" and "تهز", and the Arabic word for vibration, "اهتز". It scans the
 * whole file, code comments included, so the promise cannot come back in a
 * string, a default or a comment. Also pins the three rewritten strings. */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
let failures = 0, passed = 0;
const ok = (cond, msg) => { if (cond) { passed++; console.log('  ✓ ' + msg); } else { failures++; console.log('  ✗ ' + msg); } };
const read = (f) => (f === 'OrderPro.html' ? orderProTestSource(ROOT) : fs.readFileSync(path.join(ROOT, f), 'utf8'));

/* kiwi-order.html is a redirect to OrderPro since stage 3c; one guest app. */
const GUEST_PAGES = ['OrderPro.html'];
const FORBIDDEN = [/vibr/i, /يهز/, /تهز/, /اهتز/];

for (const page of GUEST_PAGES) {
  const src = read(page);
  const bad = FORBIDDEN.filter((re) => re.test(src)).map(String);
  ok(!bad.length, `${page} promises no vibration${bad.length ? ' (' + bad.join(', ') + ')' : ''}`);
  ok(!/navigator\.vibrate/.test(src), `${page} calls no navigator.vibrate`);
  ok(/playChime\(\)/.test(src), `${page} keeps its chime`);
  /* No push behind the page: a phone would never show the notification it asked for. */
  ok(!/\bNotification\b|notif_ready|prep_perm/.test(src), `${page} offers no notification it cannot send`);
}

const PINS = [
  ['OrderPro.html', 'EN prep_note_post', ". Keep this page open: it chimes the moment it's ready."],
  ['OrderPro.html', 'FR prep_note_post', ". Gardez cette page ouverte : elle sonne dès que c'est prêt."],
  ['OrderPro.html', 'AR prep_note_post', '. خلّي هاد الصفحة محلولة: كتصوّت ملي يكون واجد.'],
];
for (const [page, label, text] of PINS) ok(read(page).includes(text), `${page} · ${label} is the §9.6 copy`);

/* The HTML default (FR) is the same sentence as the FR dictionary entry. */
ok(read('OrderPro.html').includes('data-i18n="prep_note_post">. Gardez cette page ouverte : elle sonne dès que c\'est prêt.</span>'), 'OrderPro.html · the HTML default matches the FR entry');
for (const page of GUEST_PAGES) ok(!/—/.test(PINS.filter((p) => p[0] === page).map((p) => p[2]).join('')), `${page} · the rewritten copy has no em dash`);

console.log('\n' + (failures ? `guest-copy-test: ${failures} FAILED, ${passed} passed` : `guest-copy-test: ${passed} controls passed`));
process.exit(failures ? 1 : 0);
