#!/usr/bin/env node
/* clock-dates · play chosen suites on the nights of the year when dates go wrong.
 *
 *   node tools/clock-dates.mjs                                 # the dated suites below, every night below
 *   node tools/clock-dates.mjs tools/a-test.mjs tools/b.mjs    # these suites
 *   node tools/clock-dates.mjs --at 2027-12-31T23:30 …         # one moment (UTC), may be repeated
 *
 * tools/clock-sweep.mjs moves the HOUR of today under the whole fast tier; this one moves the DATE, under named suites,
 * and reaches the real browser through tools/shop-world.mjs. A suite that reads « 2026 » off the wall is red here months
 * before its New Year's night: on 1 January 2027 one of ours had to wait for the day itself.
 * A suite that is also red today (the « now » line) is not about the date. Not part of check.js. */
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..'), PIN = path.join(ROOT, 'tools/clock-pin.mjs'), args = process.argv.slice(2), at = [], suites = [];
for (let i = 0; i < args.length; i++) { if (args[i] === '--at') at.push(args[++i]); else suites.push(args[i]); }
/* Each one is a boundary some rule of Kiwi turns on. */
const NIGHTS = {
  '2027-01-31T23:30': 'the end of a month of 31 days', '2027-03-01T01:00': 'the day after 28 February, before 5 am', '2027-03-28T01:30': 'Europe moves to summer time, Morocco does not',
  '2027-12-31T23:30': 'the last evening of the year', '2028-01-01T00:30': 'the new year, still the old working day', '2028-01-01T06:00': 'the first morning of the year', '2028-02-29T12:00': 'the 29th of February',
};
const DATED = ['accountant-portal', 'books-money-properties', 'business-day-timezone', 'credit-schedule', 'day-report-vat', 'invoice-ubl', 'invoice-vat-properties', 'invoices-v2', 'payroll-properties', 'recent-money-properties', 'receivables-properties', 'sale-invoice', 'sales-summary', 'zone-law'].map((n) => `tools/${n}-test.mjs`);
const moments = [null, ...(at.length ? at : Object.keys(NIGHTS))], files = suites.length ? suites : DATED, jobs = moments.flatMap((m) => files.map((f) => ({ m, f }))), red = new Map();
for (const m of moments) if (m && !Number.isFinite(Date.parse(m + 'Z'))) { console.error('not a moment: ' + m); process.exit(2); }
const run = ({ m, f }) => new Promise((done) => {
  const env = { ...process.env, ...(m ? { KIWI_PIN_AT: String(Date.parse(m + 'Z')), NODE_OPTIONS: `${process.env.NODE_OPTIONS || ''} --import ${PIN}`.trim() } : {}) }; delete env.KIWI_PIN_SHIFT;
  const p = spawn(process.execPath, [path.resolve(ROOT, f)], { cwd: ROOT, env }); let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  p.on('close', (code) => { if (code) red.set(m + f, out.split('\n').filter((l) => /✗|Error|!==/.test(l)).slice(0, 3).map((l) => l.trim().slice(0, 170))); done(); });
});
/* Two browsers at most; the light suites by four. */
const lanes = files.some((f) => /browser/.test(f)) ? 2 : Math.min(4, Math.max(1, os.cpus().length >> 1)); let next = 0;
await Promise.all(Array.from({ length: lanes }, async () => { while (next < jobs.length) await run(jobs[next++]); }));
let dated = 0;
for (const m of moments) { const bad = files.filter((f) => red.has(m + f)); console.log(`${bad.length ? '✗' : '✓'} ${m ? m + 'Z · ' + (NIGHTS[m] || 'chosen') : 'now'} · ${files.length - bad.length}/${files.length}`);
  for (const f of bad) { const always = red.has(null + f); if (m && !always) dated++; console.log(`    ${path.basename(f)}${m && always ? ' (red today too)' : ''}`); if (!m || !always) red.get(m + f).forEach((l) => console.log('      ' + l)); } }
console.log(`\nclock-dates: ${dated} suite(s) red because of the date`); process.exit(dated || files.some((f) => red.has(null + f)) ? 1 : 0);
