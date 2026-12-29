#!/usr/bin/env node
/* Deux appareils clôturent le même tiroir avec un comptage différent :
 * day-report.js (mergeDaySnapshots) garde une version et note l'autre dans
 * snapshotConflicts, mais le rapport du tableau de bord ne le disait pas : le
 * patron lisait le comptage retenu sans savoir qu'un autre existait.
 * Ce test fabrique la contradiction avec le vrai module, puis rend le bloc dans
 * les trois langues. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

let passed = 0;
const ok = (cond, label) => { assert.ok(cond, label); passed += 1; console.log('  ✓ ' + label); };

const memory = new Map();
const storage = { getItem: (k) => memory.get(k) || null, setItem: (k, v) => memory.set(k, String(v)) };
const node = () => ({ dataset: {}, style: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, appendChild() {}, setAttribute() {}, querySelector() { return null; }, querySelectorAll() { return []; }, textContent: '', innerHTML: '' });
const document = { head: node(), body: node(), documentElement: node(), createElement: node, getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; } };
const ctx = { console, Date, Intl, localStorage: storage, setTimeout() {}, document,
  window: { localStorage: storage, KiwiEnv: { isReal: () => true }, addEventListener() {}, KiwiI18n: { getLang: () => 'fr' },
    KiwiVenue: { isCustom: () => true, getCurrentVenue: () => 'qa-conflict', getCurrentVenueData: () => ({ slug: 'qa-conflict', name: 'QA' }) } } };
vm.createContext(ctx);
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
vm.runInContext(read('assets/day-report.js'), ctx);
vm.runInContext(read('assets/day-report-conflicts.js'), ctx);
const R = ctx.window.KiwiDayReport, CF = ctx.window.KiwiDayReportConflicts;
ok(CF && typeof CF.html === 'function', 'le module de contradictions se charge');

const store = { slug: 'qa-conflict', name: 'QA' };
const day = '2026-09-10';
const ts = (h) => Date.parse('2026-09-10T' + h + ':00Z');
const closing = (counted, by) => R.build({ day, store, sales: [{ id: 'cloud-sale', amount: 85, ts: ts('14:05'), method: 'cash' }], session: {
  sessionId: 'same-session-key', terminalId: 'cloud-terminal', openedAt: ts('14:00'), closedAt: ts('14:10'), openingFloat: 500, countedCash: counted, closedBy: by } });
R.save(closing(585, 'Salma'), { by: 'Salma' });
const first = R.load(day, store.slug);
const other = closing(600, 'Youssef');
other.builtAt = Number(first.builtAt) + 200000;
const merged = R.mergeDaySnapshots(first, other);
ok(merged.snapshotConflicts.length === 1, 'la fusion note une contradiction');

/* ── le modèle : un seul côté est retenu, celui que le rapport affiche ── */
const [item] = CF.view(merged);
const keptSides = item.sides.filter((x) => x.kept);
ok(keptSides.length === 1, 'exactement une version est retenue');
const shown = R.drawerSessions(merged)[0].cash.counted;
ok(keptSides[0].side.counted === shown, `la version retenue est celle que le rapport affiche (${shown})`);
ok(item.sides.filter((x) => !x.kept)[0].side.counted !== shown, 'l\'autre version est marquée écartée');
ok(CF.view({}).length === 0 && CF.html({}, {}) === '', 'sans contradiction, le bloc ne rend rien');
ok(CF.html({ snapshotConflicts: [] }, {}) === '', 'une liste vide ne rend rien non plus');

/* ── le rendu, dans les trois langues ── */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ui = (lang) => ({ LANG: () => lang, esc, hm: (ms) => new Date(ms).toISOString().slice(11, 16), money: (n) => String(n), CUR: () => 'MAD',
  row: (l, v, mod) => '<div class="r ' + (mod || '') + '">' + esc(l) + ' ' + esc(v) + '</div>' });
const WORDS = { fr: ['Deux clôtures différentes', 'Retenue', 'Écartée', 'Attendu', 'Compté'], en: ['Two different closings', 'Kept', 'Set aside', 'Expected', 'Counted'], ar: ['إقفالان مختلفان', 'المعتمدة', 'المستبعدة', 'المتوقع', 'المعدود'] };
for (const lang of ['fr', 'en', 'ar']) {
  const html = CF.html(merged, ui(lang));
  ok(WORDS[lang].every((w) => html.includes(w)), `[${lang}] titre, retenue, écartée, attendu et compté sont écrits`);
  ok(html.includes('Salma') && html.includes('Youssef'), `[${lang}] les deux personnes qui ont clôturé sont nommées`);
  ok(html.includes('585') && html.includes('600'), `[${lang}] les deux comptages sont montrés`);
  ok(!/—/.test(html), `[${lang}] pas de tiret cadratin`);
}
ok(CF.html(merged, ui('fr')).includes('data-kdr-conflicts'), 'le bloc est repérable dans la page');

/* ── Jon's Burgers, 27 décembre 2026 : 19 alertes sur 19 en décembre étaient la
 * photo du service en cours, prise par un autre écran avant la clôture. ── */
const live = R.build({ day, store, sales: [{ id: 'cloud-sale', amount: 85, ts: ts('14:05'), method: 'cash' }], session: {
  sessionId: 'same-session-key', terminalId: 'cloud-terminal', openedAt: ts('14:00'), openingFloat: 420 } });
for (const [a, b] of [[live, first], [first, live]]) ok(!(R.mergeDaySnapshots(a, b).snapshotConflicts || []).length, 'service en cours puis clôture : aucune contradiction');
const stale = { snapshotConflicts: [{ key: 'k', left: { closedAt: 0, closedBy: '', expected: 10154, counted: null, ecart: null }, right: { closedAt: ts('14:10'), closedBy: 'Salma', expected: 3927.7, counted: 3988.5, ecart: 60.8 } }] };
ok(CF.html(stale, ui('fr')) === '', 'une fausse alerte déjà enregistrée ne s\'affiche plus');

/* ── le tiroir s'additionne : l'écart compté à la passation a sa ligne ── */
const jon = R.build({ day, store, sales: [{ id: 'j1', amount: 6134.4, ts: ts('14:05'), method: 'cash' }], session: {
  sessionId: 'jon', terminalId: 't', openedAt: ts('12:05'), closedAt: ts('23:00'), openingFloat: 7377.5, countedCash: 3988.5, closedBy: 'B',
  handovers: [{ time: new Date(ts('16:10')), fromName: 'A', toName: 'B', ecart: -31.7 }],
  cashMovements: [590, 6025, 2200, 560, 177.5].map((amount, i) => ({ ts: ts('17:3' + i), type: 'out', amount, reason: 'Fournisseur' })) } });
ok(jon.cash.expected === 3927.7 && jon.cash.ecart === 60.8, 'l\'attendu et l\'écart ne changent pas : 3 927,70 et + 60,80');
ok(R.drawerGap(jon.cash) === -31.7, 'la ligne manquante vaut − 31,70');
const listed = jon.cash.opening + jon.cash.sales + jon.cash.tips - jon.cash.movements.reduce((n, m) => n + m.amount, 0) + R.drawerGap(jon.cash);
ok(Math.round(listed * 100) === Math.round(jon.cash.expected * 100), 'les lignes affichées font l\'attendu, au centime');
ok(R.drawerGap(first.cash) === 0 && R.drawerGap(null) === 0 && R.drawerGap({}) === 0, 'sans passation, pas de ligne');
const paper = { window: {}, TextEncoder, Uint8Array, Intl, console, Date };
vm.runInNewContext(read('assets/escpos.js'), paper);
const slip = (r) => Buffer.from(paper.window.KiwiEscPos.dayReport({ report: r, paper: '80', title: 'Z', methodLabels: {}, fmt: (n) => n.toFixed(2) })).toString('latin1');
for (const c of [jon.cash, first.cash, null, {}, { expected: 100.01, opening: 50, sales: 50 }, { expected: 0.3, opening: 0.1, sales: 0.2 }, { expected: 90, opening: 100, movesOut: 20, movesIn: 5.55, tips: 1.1 }]) ok(paper.window.KiwiEscPos.drawerGap(c) === R.drawerGap(c), 'le ticket et le rapport calculent la même ligne');
ok(/cart . la passation\s+- 31\.70/.test(slip(jon)), 'le Z imprimé porte la ligne');
ok(!/la passation/.test(slip(first)), 'le Z sans passation reste celui d\'avant');
for (const [f, n] of [['assets/day-report-dash.js', 2], ['assets/printer-bridge.js', 1], ['assets/day-report-export.js', 1]]) ok(read(f).split('drawerGap(cash)').length - 1 === n, f + ' écrit la ligne');
ok(read('assets/day-report-export.js').split('handGap(cash),').length === 3, 'les deux exports la portent');

/* ── le câblage : le rapport passe la liste et affiche le bloc ── */
const dash = read('assets/day-report-dash.js');
ok(/built\.snapshotConflicts\s*=\s*snap\.snapshotConflicts/.test(dash), 'le rapport recalculé garde les contradictions de l\'instantané');
ok(/KiwiDayReportConflicts\.html\(r,/.test(dash), 'le rapport affiche le bloc sous le tiroir');
const startup = read('assets/pages/dashboard-startup.js');
ok(/day-report-conflicts\.js\?v=\d+/.test(startup) && startup.indexOf('day-report-conflicts.js') < startup.indexOf('day-report-dash.js'), 'le module se charge avant le rapport');
const sw = read('kiwi-sw.js');
ok(/\/assets\/day-report-conflicts\.js\?v=\d+/.test(sw), 'le module est dans le cache hors ligne');

console.log(`\nday-report-conflicts: ${passed} contrôles`);
