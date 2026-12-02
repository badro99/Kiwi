#!/usr/bin/env node
/* pay-statement-history-test · the year of issued pay statements, by person,
 * with a yearly total per employee and a summary for the accountant
 * (scorecard 673).
 *
 * Before: the modal only listed the current period's statements; the archive
 * API paged the whole history but nothing showed it. Now yearHistory() keeps
 * the statements in force for a year (a corrected statement counts once,
 * through its correction), optionally for one person, sorted by period, and
 * totals gross, advances and net per employee; historyHtml() prints it.
 *
 * Runs the real module. */
import assert from 'node:assert/strict';
import { yearHistory, historyHtml } from '../assets/planning/pay-statement.js';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const st = (id, memberId, memberName, periodStart, gross, advance, extra = {}) => ({ id, number: 'RP-' + id, memberId, memberName, periodStart, periodEnd: periodStart, grossCents: gross, advanceCents: advance, netCents: gross - advance, rated: 1, ...extra });
const all = [
  st('1', 'a', 'Amina', '2026-01-05', 300000, 50000),
  st('2', 'a', 'Amina', '2026-02-02', 310000, 0, { replacedById: '3' }),   // corrected
  st('3', 'a', 'Amina', '2026-02-02', 320000, 20000, { replacesId: '2' }),
  st('4', 'b', 'Brahim', '2026-01-05', 250000, 0),
  st('5', 'b', 'Brahim', '2025-12-01', 240000, 0),                       // other year
];

const h = yearHistory(all, 2026);
ok(h.rows.map((s) => s.id).join() === '1,4,3', 'the 2026 statements in force, by period (got ' + h.rows.map((s) => s.id) + ')');
const amina = h.members.find((m) => m.memberId === 'a');
ok(amina.count === 2 && amina.gross === 620000 && amina.advance === 70000 && amina.net === 550000, 'Amina: the corrected February counts once, at its corrected amounts');
ok(h.members.find((m) => m.memberId === 'b').gross === 250000, 'Brahim: December 2025 is not in 2026');
ok(h.total.gross === 870000 && h.total.advance === 70000 && h.total.net === 800000, 'a total for the year across the team');
ok(h.members.map((m) => m.name).join() === 'Amina,Brahim', 'employees by name');

const one = yearHistory(all, 2026, 'b');
ok(one.rows.length === 1 && one.members.length === 1 && one.total.net === 250000, 'one person: only their statements and total');
ok(yearHistory(all, 2024).rows.length === 0 && yearHistory(all, 2024).total.net === 0, 'an empty year is empty, not an error');
ok(yearHistory(null, 2026).members.length === 0, 'no archive: nothing');

const core = { esc: (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])), trLang: () => 'fr', fmtPay: (n) => n.toFixed(2) };
const doc = historyHtml(core, { name: '<Riad>' }, 2026, h);
ok(doc.includes('&lt;Riad&gt;') && !doc.includes('<Riad>'), 'the venue name is escaped');
ok(/Récapitulatif des relevés de paie · 2026/.test(doc), 'titled with the year');
ok(doc.includes('RP-3') && !doc.includes('RP-2<') && doc.includes('5500.00'), 'the corrected number and the yearly net are printed, never the replaced one');
ok((doc.match(/data-pay-history-total/g) || []).length === 2, 'one total line per employee');
ok(/CNSS/.test(doc), 'the summary says it is not the official declaration');
ok(!/—/.test(doc), 'no em dash');
for (const lang of ['en', 'ar']) {
  const d = historyHtml({ ...core, trLang: () => lang }, { name: 'X' }, 2026, h);
  ok(d.includes(lang === 'ar' ? 'dir="rtl"' : 'dir="ltr"') && !/Récapitulatif/.test(d), lang + ': its own language and direction');
}

console.log('✓ pay statement history: ' + checks + ' checks');
