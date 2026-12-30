#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════════════════
 * ÉQUIPE · CE QUE LA PAGE AFFIRME
 *
 * 1. Le département suit le poste.
 * La fiche d'un membre proposait le poste et le département côte à côte sans
 * les relier : choisir « Serveur » laissait le membre en « Cuisine », et le
 * planning comme la masse salariale par département le comptaient en cuisine.
 * Ce fichier exécute le vrai CATALOG / FN_DEPT / deptForFunction de team.js.
 *
 * 2. Un salaire vide n'est pas « 0 MAD », et « En service » dit d'où il
 *    tient son chiffre (pointage en direct, ou heures saisies).
 * 3. Paie & planning : un salaire MENSUEL se ramène aux jours de la période,
 *    la saisie ne totalise que la période, une semaine vide n'est pas un
 *    « conflit ».
 * 4. Salaire et taux horaire : le taux ne paie que les heures au-delà du
 *    contrat (44 h par semaine si rien n'est saisi).
 *
 *   node tools/team-truth-test.mjs
 * ═══════════════════════════════════════════════════════════════════════════ */
import teamTestSource from './team-test-source.cjs';
import { dashboard } from './payroll-harness.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = teamTestSource();

function grabBlock(start, source = SRC) {
  const i = source.indexOf(start);
  assert.ok(i >= 0, start + ' found');
  let d = 0;
  for (let k = source.indexOf('{', i); k < source.length; k++) {
    if (source[k] === '{') d++; else if (source[k] === '}' && --d === 0) return source.slice(i, k + 1);
  }
  throw new Error('unbalanced ' + start);
}

const ctx = vm.createContext({});
vm.runInContext([
  grabBlock('const CATALOG = {') + ';',
  grabBlock('const FN_DEPT = {') + ';',
  grabBlock('function deptForFunction('),
  'this.CATALOG = CATALOG; this.deptForFunction = deptForFunction;',
].join('\n'), ctx);
const { CATALOG, deptForFunction } = ctx;

let passed = 0, failed = 0;
function ok(label, fn) {
  try { fn(); passed++; console.log(`  ✓ ${label}`); }
  catch (e) { failed++; console.log(`  ✗ ${label}\n      ${String(e.message).split('\n')[0]}`); }
}

ok('restaurant : Serveur → Salle, Barman → Bar, Plongeur → Plonge', () => {
  const d = CATALOG.restaurant.departments;
  assert.equal(deptForFunction('Serveur', d), 'Salle');
  assert.equal(deptForFunction('Barman', d), 'Bar');
  assert.equal(deptForFunction('Plongeur', d), 'Plonge');
  assert.equal(deptForFunction('Chef de cuisine', d), 'Cuisine');
});
ok('le même poste suit le métier : Maître d’hôtel chez un traiteur → Service, Plongeur en fast-food → Cuisine', () => {
  assert.equal(deptForFunction("Maître d'hôtel", CATALOG.traiteur.departments), 'Service');
  assert.equal(deptForFunction('Plongeur', CATALOG.fastfood.departments), 'Cuisine');
  assert.equal(deptForFunction('Vendeur conseil', CATALOG.pharmacie.departments), 'Comptoir');
  assert.equal(deptForFunction('Vendeur conseil', CATALOG.boutique.departments), 'Vente');
});
ok('chaque poste de chaque métier trouve un département de ce métier', () => {
  const missing = [];
  for (const [trade, c] of Object.entries(CATALOG)) {
    for (const fn of c.functions) {
      const d = deptForFunction(fn, c.departments);
      if (!d || c.departments.indexOf(d) < 0) missing.push(trade + ' · ' + fn);
    }
  }
  assert.deepEqual(missing, []);
});
ok('un poste inconnu ne touche pas au département', () => {
  assert.equal(deptForFunction('Propriétaire', CATALOG.restaurant.departments), '');
});
ok('le formulaire est branché : nouveau membre cohérent, et changement de poste écouté', () => {
  /* 2026-10-12 · a new member no longer starts as the catalogue's first post:
     role and department stay empty until someone picks them, and picking a
     role still fills in its department (team-member-editor-test). */
  assert.ok(/function: '',\n\s+department: '',/.test(SRC), 'nothing chosen on the new member\'s behalf');
  assert.ok(/<select class="kt-ed-in" name="function" required data-kt-function data-depts=/.test(SRC), 'select tagged');
  assert.ok(/e\.target\.matches\('\[data-kt-function\]'\)[\s\S]{0,400}deptForFunction\(e\.target\.value, depts\)[\s\S]{0,600}sel\.dispatchEvent\(new Event\('change'/.test(SRC), 'listener notifies the custom select');
});

ok('real roster keeps salaries out of the list and honest attendance provenance in FR/EN/AR', () => {
  for (const locale of ['fr', 'en', 'ar']) {
    let api, state;
    const core = { handlers: {}, trLang: () => locale, onState: fn => { state = fn; }, install: value => { api = value; }, leaving: { tag: () => '' },
      catalogFor: () => ({ departments: [] }), tradeKey: () => 'restaurant', CONTRACT_TYPES: [],
      AVATAR_COLORS: { a: '' }, initials: () => 'AB', esc: value => String(value ?? ''),
      memberFullName: m => m.firstName, getHours: () => ({ a: { '2026-10-06': 8 } }),
      toISO: () => '2026-10-06', fmtMad: n => String(n) + ' MAD', fmtHours: String, svgIcon: () => '', IC: {},
      activeFilters: {}, memberMatchesFilters: () => true, memberDutyStatus: () => 'off-duty',
      isCustomVenue: () => true, teamSlug: () => 'shop', buildPeriod: () => ({ days: ['2026-10-06'] }) };
    const window = { Kiwi: { __teamProfileCore: core, __teamMemberState: { current: () => ({}) } } };
    vm.runInNewContext(readFileSync(path.join(ROOT, 'assets/team/profile-ui.js'), 'utf8'),
      { window, document: { addEventListener() {}, documentElement: { lang: locale } } });
    const T = api.t(), members = [{ id: 'a', firstName: 'Fixture', languages: [] }];
    state(true, { merchant: '', members: [] });
    let html = api.renderProfilesPane(T, { name: 'Shop' }, 'restaurant', members);
    assert.ok(!html.includes(T.salaryUnset) && !html.includes(T.colSalary), locale + ': no salary column in the list, it lives on the employee card');
    assert.ok(html.includes(T.statPayrollNone), locale + ': missing payroll is explained');
    assert.ok(html.includes(T.statPresentHoursSub), locale + ': saved hours are not called live attendance');
    assert.ok(!html.includes('0 MAD/h') && !html.includes('>0 MAD<'));
    state(true, { merchant: 'shop', members: [{ id: 'a', status: 'on-duty' }] });
    html = api.renderProfilesPane(T, { name: 'Shop' }, 'restaurant', members);
    assert.ok(html.includes(T.statPresentSub), locale + ': actual live attendance is labelled live');
    members[0].baseSalary = 3100;
    html = api.renderProfilesPane(T, { name: 'Shop' }, 'restaurant', members);
    assert.equal(html.split('3100<span class="u">MAD</span>').length - 1, 1, locale + ': the salary shows once, in the payroll total, never on the row');
    assert.ok(!html.includes(T.salaryUnset) && !html.includes(T.statPayrollNone));
  }
});

// Actual poll completion, including persistence and publication, rather than
// the former three source-pattern assertions about where applyLiveTeam sits.
{
  const hours = { hoursByVenue: {}, removedByVenue: {} };
  let reply = { ok: true, merchant: 'shop', members: [{ id: 'a' }], pointedHours: { a: { '2026-10-06': 8 } } };
  let renders = 0, writes = 0, clocked = null;
  const c = vm.createContext({ document: { hidden: false }, window: { Kiwi: { __teamMerge: { clock: (venue, rows) => { clocked = [venue, rows]; } } } }, liveTeamBusy: false,
    isCustomVenue: () => true, teamSlug: () => 'shop', teamVenueKey: () => 'v',
    liveTeamSignature: '', liveTeamRoster: '', liveTeamHoursOnly: false, liveTeamDelay: 1000, LIVE_TEAM_FAST_MS: 1000,
    fetchDeadline: async () => ({ ok: true, json: async () => reply }),
    memberState: { resetReadFailure() {}, current: () => hours }, noteProfileState() {},
    persistTeams: () => { writes++; }, applyLiveTeam: () => { renders++; }, teamReadTimedOut() {},
  });
  vm.runInContext(grabBlock('function pollLiveTeam(', readFileSync(path.join(ROOT, 'assets/team.js'), 'utf8')), c);
  await c.pollLiveTeam();
  assert.equal(renders, 1, 'a changed roster publishes to the visible team');
  assert.deepEqual(JSON.parse(JSON.stringify(clocked)), ['v', reply.pointedHours], 'hours read from the time clock are named as such, never stamped as typed');
  assert.equal(writes, 1, 'new pointed hours persist once');
  assert.equal(hours.hoursByVenue.v.a['2026-10-06'], 8);
  await c.pollLiveTeam();
  assert.equal(renders, 1, 'identical poll preserves current DOM');
  assert.equal(writes, 1, 'identical hours do not rewrite storage');
  assert.equal(c.liveTeamDelay, 2000);
  reply = { ...reply, members: [{ id: 'a', present: true }] };
  await c.pollLiveTeam();
  assert.equal(renders, 2, 'later presence change publishes again');
  assert.equal(c.liveTeamDelay, 1000);
  /* Un service en cours finit « maintenant » : ses heures avancent à chaque seconde. Rien à redessiner. */
  reply = { ...reply, pointedHours: { a: { '2026-10-06': 8 + 20 / 3600 } } };
  await c.pollLiveTeam();
  assert.equal(renders, 2, 'seconds nobody sees do not repaint (Jon\'s Burgers, 26 nov.)');
  /* Une minute de plus : la grille bouge, mais l'équipe est la même, les autres écrans ne sont pas prévenus. */
  reply = { ...reply, pointedHours: { a: { '2026-10-06': 8 + 61 / 3600 } } };
  await c.pollLiveTeam();
  assert.equal(renders, 3, 'a new minute repaints the hours grid');
  assert.equal(c.liveTeamHoursOnly, true, 'and tells applyLiveTeam it is hours only');
  reply = { ...reply, members: [{ id: 'a', present: true }, { id: 'b' }] };
  await c.pollLiveTeam();
  assert.equal(c.liveTeamHoursOnly, false, 'a roster change is announced to the other screens');
  reply = { ...reply, merchant: 'other' };
  await c.pollLiveTeam();
  assert.equal(renders, 4, 'foreign merchant response cannot publish');
  assert.equal(c.liveTeamBusy, false, 'poll lock is released');
  passed++; console.log('  ✓ live team poll executes persistence, deduplication and publication');
}
/* Les vrais écrans : une personne au salaire avec un taux (44 h par semaine), une au salaire seul, une à l'heure. */
const WEEK_HOURS = 5 * 10;
function screens() {
  const p = dashboard('fr', '2026-10-07T12:00:00Z'), { core, key, state } = p, days = core.buildPeriod('week').days;
  assert.equal(days[0], '2026-10-05', 'the bench clock holds');
  const fill = (n, v) => Object.fromEntries(days.slice(0, n).map((d) => [d, v]));
  state.byVenue[key] = [{ id: 'a', firstName: 'Aya', baseSalary: 3100, hourlyRate: 20 }, { id: 'b', firstName: 'Badr', baseSalary: 3000 }, { id: 'c', firstName: 'Chama', hourlyRate: 15 }];
  state.hoursByVenue[key] = { a: fill(5, 10), b: fill(1, 8), c: fill(1, 8) };
  state.shiftsByVenue[key] = { a: fill(5, { start: '08:00', end: '18:00' }), b: fill(1, { start: '08:00', end: '16:00' }), c: fill(1, { start: '08:00', end: '16:00' }) };
  const cells = (html, cls) => [...html.matchAll(new RegExp('<td class="' + cls + ' mono"[^>]*>([\\s\\S]*?)</td>', 'g'))].map((m) => m[1].replace(/<span>Total partiel[\s\S]*/, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  const show = (html) => ({ rows: cells(html, 'kt-h-pay'), foot: cells(html, 'kt-h-foot-tot').at(-1) });
  return { ...p, grid: () => show(core.hours.renderHoursPane(core.t(), p.venue, key, core.getMembers(key))), plan: () => show(core.hours.renderPayrollBody(core.t(), p.venue, key, core.getMembers(key))) };
}
ok('« Salaire calculé » et le coût prévu sans taux horaire : « · », pas « 0 MAD »', () => {
  const s = screens();
  assert.equal(s.grid().rows[1], '·'); assert.equal(s.plan().rows[1], '·');
  s.state.byVenue[s.key] = [s.state.byVenue[s.key][1]];
  assert.equal(s.grid().foot, '·', 'personne au taux : pas de total non plus'); assert.equal(s.plan().foot, '·');
});

/* La règle est dans assets/team/pay-rule.js ; team.js y ajoute les heures du magasin. */
function payCtx(hours) {
  const c = vm.createContext({ getHours: () => hours });
  c.window = c;
  vm.runInContext(readFileSync(path.join(ROOT, 'assets/team/pay-rule.js'), 'utf8') + '\n' + grabBlock('function payrollFigures(')
    + '\nthis.f = payrollFigures; this.share = KiwiPayRule.periodMonthShare; this.pay = KiwiPayRule.hourlyPayFor;', c);
  return c;
}
const WEEK = ['2026-10-05','2026-10-06','2026-10-07','2026-10-08','2026-10-09','2026-10-10','2026-10-11'];
ok('une semaine ne doit pas un mois de salaire de base : 7/31 du mensuel', () => {
  const c = payCtx({ a: { '2026-10-06': 8 } });
  const f = c.f([{ id: 'a', baseSalary: 3100, hourlyRate: 0 }], 'x', { days: WEEK });
  assert.equal(Math.round(f.baseDue), 700);
  assert.equal(f.baseMass, 3100);
  assert.equal(f.variablePay, 0);
  assert.equal(f.rated, 0);
});
ok('un mois entier vaut exactement 1, une semaine à cheval reste juste', () => {
  const c = payCtx({});
  const oct = Array.from({ length: 31 }, (_, i) => '2026-10-' + String(i + 1).padStart(2, '0'));
  assert.equal(Math.round(c.share(oct) * 1e9) / 1e9, 1);
  const across = ['2026-09-28','2026-09-29','2026-09-30','2026-10-01','2026-10-02','2026-10-03','2026-10-04'];
  assert.equal(Math.round(c.share(across) * 1e6), Math.round((3 / 30 + 4 / 31) * 1e6));
});
ok('heures × taux : seuls les membres avec un taux comptent', () => {
  const c = payCtx({ a: { '2026-10-06': 8 }, b: { '2026-10-06': 5 } });
  const f = c.f([{ id: 'a', hourlyRate: 20 }, { id: 'b' }], 'x', { days: WEEK });
  assert.equal(f.variablePay, 160);
  assert.equal(f.rated, 1);
  assert.equal(f.totalHours, 13);
});
/* 4. Salaire ET taux horaire : le taux ne paie que les heures au-delà du
 *    contrat (propriétaire, 20 octobre). Avant, « À payer » ajoutait toutes
 *    les heures × taux au salaire, et payait deux fois les heures du contrat. */
ok('salarié avec taux : 50 h sur une semaine de 44 h, seules 6 h passent au taux', () => {
  const c = payCtx({ a: { '2026-10-05': 10, '2026-10-06': 10, '2026-10-07': 10, '2026-10-08': 10, '2026-10-09': 10 } });
  const f = c.f([{ id: 'a', baseSalary: 3100, hourlyRate: 20 }], 'x', { days: WEEK });
  assert.equal(f.variablePay, 120);
  assert.equal(Math.round(f.baseDue), 700);
  assert.equal(f.totalHours, 50);
});
ok('salarié avec taux sous son contrat : rien au taux, le salaire seul', () => {
  const c = payCtx({ a: { '2026-10-06': 8, '2026-10-07': 8 } });
  const f = c.f([{ id: 'a', baseSalary: 3100, hourlyRate: 20 }], 'x', { days: WEEK });
  assert.equal(f.variablePay, 0);
  assert.equal(f.rated, 1);
});
ok('heures du contrat saisies : un 24 h qui en fait 30 touche 6 h au taux', () => {
  const c = payCtx({});
  assert.equal(c.pay({ baseSalary: 2000, hourlyRate: 25, contractHours: 24 }, 30, WEEK), 150);
});
ok('sur un mois, le contrat compte en semaines : 44 h × 31/7', () => {
  const c = payCtx({});
  const oct = Array.from({ length: 31 }, (_, i) => '2026-10-' + String(i + 1).padStart(2, '0'));
  const pay = c.pay({ baseSalary: 4000, hourlyRate: 30 }, 200, oct);
  assert.equal(Math.round(pay * 100) / 100, Math.round((200 - 44 * 31 / 7) * 30 * 100) / 100);
});
ok('sans salaire, toutes les heures restent au taux', () => {
  const c = payCtx({});
  assert.equal(c.pay({ hourlyRate: 20 }, 50, WEEK), 1000);
  assert.equal(c.pay({ baseSalary: 3000 }, 50, WEEK), 0);
});
ok('Paie et le planning : le taux ne paie que les heures au-delà du contrat, et le total est la somme des lignes', () => {
  const s = screens();
  assert.deepEqual(s.grid(), { rows: ['120 MAD', '·', '120 MAD'], foot: '240 MAD' }, `${WEEK_HOURS} h, contrat 44 h : 6 h à 20 ; et 8 h à 15`);
  assert.deepEqual(s.plan(), { rows: ['120 MAD', '·', '120 MAD'], foot: '240 MAD' });
  /* La saisie en direct : salary-history-browser-test ; l'export CSV : salary-history-screens-test. */
});
ok('la fiche garde les heures du contrat, 80 au plus', () => {
  assert.ok(/contractHours: Math\.min\(80, Math\.max\(0, parseFloat\(data\.contractHours\) \|\| 0\)\)/.test(SRC), 'editor saves the contract hours');
});
ok('la saisie en direct redessine les mêmes tuiles que la page', () => {
  assert.ok(/const pt = payTiles\(t\(\), payrollFigures\(members, vt, period\), period, members\.length, members\);/.test(SRC), 'live tiles share the render (and its period commission, pay-tile-commission-test)');
});
ok('une semaine vide se dit « Rien de planifié », pas « 1 conflit à résoudre »', () => {
  assert.ok(/const emptyPlan=blockers\.length===1&&blockers\[0\]\.code==='empty-schedule';/.test(SRC));
  assert.ok(/emptyPlan:'Rien de planifié pour l’instant'/.test(SRC));
  assert.ok(/issue\.code === 'empty-schedule' \? '' : planIssueDay\(issue\.day\)/.test(SRC));
});

console.log(`\nteam-truth: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
