#!/usr/bin/env node
/* console-board-test · « Le dernier ticket » (assets/admin/console-board.js): where a ticket stands for the age of
   the last sale, what a row says, and the copier that updates the page without rebuilding it.
   What this does not prove: the pixels, seen in the console browser suites. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const B = createRequire(import.meta.url)('../assets/admin/console-board.js');
const MIN = 60000, H = 60 * MIN, D = 24 * H;

/* A ticket only ever moves back with time, through the guides the axis names. */
let before = 2;
for (const age of [0, 5 * MIN, 15 * MIN, 40 * MIN, H, 3 * H, 6 * H, 20 * H, D, 3 * D, 13 * D, 40 * D]) {
  const x = B.place(age); assert.ok(x <= before && x >= 0 && x <= 1, 'age ' + age + ' → ' + x); before = x;
}
[[0, 1], [15 * MIN, .8], [H, .6], [6 * H, .4], [D, .2], [14 * D, 0]].forEach(([age, x]) => assert.ok(Math.abs(B.place(age) - x) < 1e-9, 'guide at ' + age));
assert.equal(B.place(NaN), 0, 'a shop that never sold stands at the far end');
assert.equal(B.place(-5 * MIN), 1, 'a till clock ahead of ours reads as now, never off the board');
assert.deepEqual([1, 20 * MIN, 2 * H, 9 * H, 2 * D, NaN].map(B.tone), ['now', 'hour', 'day', 'old', 'cold', 'never']);

const now = 1e12, words = { title: 'T', hint: 'H', count: '2', axis: ['a', 'b', 'c', 'd', 'n'], amount: 'A', all: 'Tous' };
const row = (o) => ({ merchant: 'm', name: 'N', level: 'good', last: now - MIN, age: '1 min', amount: '10', tab: 'summary', tip: [], bad: 0, label: 'L', ...o });
const out = B.html([row({ merchant: 'x"><b>', name: '<img src=x>', level: 'bad', tip: ['raison', 'fait'], bad: 1, sold: true }), row({ last: 0, age: 'jamais' })], now, words);
assert.ok(!out.includes('<img') && !out.includes('"><b>'), 'shop names and keys are escaped');
assert.match(out, /lt-ic error/); assert.match(out, /class="bad">raison/); assert.match(out, /l-bad[^"]*sold/); assert.match(out, /t-never/);
assert.equal((out.match(/data-op="merchant"/g) || []).length, 2, 'each row opens its shop');
assert.ok(!out.includes('all-tickets') && B.html(Array.from({ length: 7 }, () => row({})), now, words).includes('data-op="all-tickets"'), 'the phone button appears past six shops');
console.log('✓ console-board-test');
