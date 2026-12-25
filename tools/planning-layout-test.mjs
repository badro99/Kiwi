import adminConsoleSource from './admin-console-test-source.cjs'; // kiwi-admin.html with its assets/admin/ code back in place
import dashboardDependencies from './dashboard-dependencies.cjs';
import teamTestSource from './team-test-source.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readStylesheet } from './stylesheet-source.cjs';
import pagesProSource from './pages-pro-test-source.cjs'; // pages-pro.js en quatre fichiers depuis le 22 octobre 2026

const team = teamTestSource();
const css = fs.readFileSync(new URL('../assets/planning-ui.css', import.meta.url), 'utf8');
const dashboard = dashboardDependencies(fs.readFileSync(new URL('../dashboard.html', import.meta.url), 'utf8')).replace(/<link rel="stylesheet" href="assets\/dashboard-shell\.css\?v=\d+"\s*\/?>(?:\s*<link rel="stylesheet" href="assets\/dashboard-shell-[a-z]+\.css\?v=\d+"\s*\/?>)*/, () => '<style>' + readStylesheet('assets/dashboard-shell.css') + '</style>');
const sw = fs.readFileSync(new URL('../kiwi-sw.js', import.meta.url), 'utf8');
const merchantConfig = fs.readFileSync(new URL('../assets/merchant-config.js', import.meta.url), 'utf8');
const i18n = fs.readFileSync(new URL('../assets/i18n.js', import.meta.url), 'utf8');
const pages = fs.readFileSync(new URL('../assets/pages.js', import.meta.url), 'utf8');
const pagesPro = pagesProSource();
const admin = adminConsoleSource();

for (const action of ['fair', 'optimize', 'template-save', 'template-apply', 'coverage', 'open', 'publish']) {
  assert.equal((team.match(new RegExp(`data-action="kt-plan-${action}"`, 'g')) || []).length, 1, `${action} stays wired exactly once`);
}
assert.match(team, /pending\.length\+opportunityClaims \? `<button[^`]*kt-plan-requests/, 'requests action only appears when work exists');
assert.match(team, /<details class="kt-plan-tools"\$\{document\.querySelector/, 'secondary controls live in a collapsed, labelled tools area');
assert.match(team, /data-action="kt-plan-clear"[\s\S]*data-action="kt-plan-apply"/, 'period maintenance remains available but is demoted');
assert.match(team, /handlers\['kt-plan-clear'\][\s\S]{0,1400}duration: 10000, action: removed\.length \? \{ label: undoLabel, onClick/, 'clearing a period offers « Annuler » for ten seconds');
assert.match(fs.readFileSync(new URL('../assets/planning/clear-undo.js', import.meta.url), 'utf8'), /if \(row\[d\] === undefined\) \{ row\[d\] = v;/, 'undo never overwrites a shift typed since (tools/planning-clear-undo-test.mjs runs it)');
assert.match(team, /KiwiHours\.periodsOn|KH\.periodsOn/, 'fair scheduler reads shared venue opening hours');
assert.match(team, /KiwiMoroccoCalendar/, 'planning reads the shared Morocco holiday calendar');
assert.match(team, /kt-notice[\s\S]{0,400}calendarCopy\.missing|calendarTool/, 'planning exposes opening hours and special days in one notice, then one tool');
assert.match(team, /data-action="kt-period-nav" data-arg="prev"/, 'every planning period exposes previous navigation');
assert.match(team, /data-action="kt-period-nav" data-arg="next"/, 'every planning period exposes next navigation');
assert.match(team, /handlers\['kt-period-nav'\]/, 'period navigation changes the actual planning range');
assert.match(team, /periodOffsets\[kind\] = 0/, 'switching view returns to the current week, fortnight or month');
/* Le verrou d'une période est écrit au moment où on la valide (setPeriodLock,
 * persisté et synchronisé dans le document équipe), puis relu à chaque
 * navigation : plus de mémoire vive à « se rappeler » en partant. */
assert.match(team, /handlers\['kt-validate-period'\][\s\S]{0,600}setPeriodLock\(root, [^)]*true\)/, 'validating a period persists its lock');
assert.match(team, /handlers\['kt-period-nav'\][\s\S]{0,400}restorePeriodLock\(root, kind, period\)/, 'moving between periods preserves each period lock independently');
assert.match(team, /locks: cleanLocks\(src\.locks\)/, 'period locks travel in the synced team document');
assert.match(team, /class="kpg-step"[\s\S]{0,420}data-action="kt-period-nav" data-arg="prev"/, 'period navigation is the shared compact stepper');
assert.match(team, /suggestedShifts=Math\.max\(1,Math\.min\(2,suggested\)\)/, 'fair scheduling never starts with more shifts than available people');
assert.match(team, /coverageSummary\?\.\(\{planning,shifts,days:period\.days,members,periodsByDay:hoursConfigured\?periodsByDay:null\}\)/, 'coverage intelligence ignores closed hours and days');
assert.match(team, /'public-holiday'/, 'public-holiday shifts raise a compensation review warning');
/* Le sondage d'équipe tourne toutes les secondes et render() commence par
 * closeShiftPop() : sans ce garde-fou, l'éditeur de service se referme sous les
 * doigts du gérant dès qu'un employé est pointé (pointedHours est un temps
 * écoulé, donc la signature du serveur change toute seule). */
assert.doesNotMatch(team, /liveTeamSignature = signature;\s*if \(pageActive\) render\(\);/, 'the live poll never repaints straight from the network callback');
/* L'éditeur vit dans team-hours.js depuis le 22 octobre : team.js le
 * demande par le pont, et team-hours.js répond avec son propre shiftPop. */
assert.match(team, /function teamIsBeingEdited\(\)[\s\S]{0,200}if \(teamHours\.isShiftPopOpen && teamHours\.isShiftPopOpen\(\)\) return true;/, 'an open shift editor counts as editing');
assert.match(team, /isShiftPopOpen: \(\) => !!shiftPop,/, 'team-hours.js answers with the open shift editor');
/* Chaque nom que team-hours.js prend dans Kiwi.__teamCore y est bien posé :
 * un oubli ne casserait rien au chargement, seulement au premier clic. */
{
  const names = (s) => s.split(',').map((x) => x.trim().split(':')[0].trim()).filter(Boolean);
  const offered = new Set(names(team.match(/Kiwi\.__teamCore = \{([\s\S]*?)\};/)[1]));
  const taken = names(team.match(/const \{\n([^}]*)\} = core;/)[1]);
  assert.ok(taken.length > 40, 'team-hours.js reads team.js through Kiwi.__teamCore');
  taken.forEach((n) => assert.ok(offered.has(n), `Kiwi.__teamCore offers ${n} to team-hours.js`));
}
assert.match(team, /function applyLiveTeam\(\)\s*\{\s*if \(teamIsBeingEdited\(\)\) \{ liveTeamPendingRender = true; return; \}/, 'a live update lands only once the merchant has stopped typing');
assert.match(team, /if \(live\.liveTeamPendingRender\) applyLiveTeam\(\);/,'the deferred repaint is flushed when the editor closes');
assert.match(team, /if \(touched\) persistTeams\(\);/, 'unchanged pointed hours do not write to localStorage every second');
assert.match(team, /<div class="kpg-toolbar" data-zone="toolbar">\$\{periodPillsHtml\(T\)\}\$\{periodNavigatorHtml\(T, period\)\}<\/div>/, 'the period controls sit in the one page toolbar, which wraps by itself');
assert.match(team, /<details class="kt-plan-tools"\$\{document\.querySelector/, 'advanced tools stay folded under one summary');
assert.match(team, /<div class="kx-kpi-strip" data-zone="figures">/, 'the planning figures are the shared strip, which folds by itself on a phone');
assert.match(team, /data-kpg-exempt tabindex="0" role="region"/, 'only the week grid is exempt from the template, as a labelled scroll region');
/* Ce contrôle porte sur la cohérence, pas sur un numéro. Épingler `?v=8`
 * faisait échouer le test à chaque incrément légitime — c'est-à-dire à
 * chaque fois qu'on livrait le fichier qu'il est censé protéger. Le vrai
 * défaut à attraper, c'est un tampon avancé dans dashboard.html mais oublié
 * dans le précache du service worker : le navigateur télécharge alors la
 * nouvelle version pendant que le SW ressert l'ancienne. */
['assets/hours-ui.js', 'assets/planning-ui.css', 'assets/planning-core.js', 'assets/team.js', 'assets/merchant-config.js'].forEach((asset) => {
  const stamp = new RegExp(`${asset.replace(/[./]/g, '\\$&')}\\?v=(\\d+)`);
  const inDashboard = dashboard.match(stamp);
  const inSw = sw.match(stamp);
  assert.ok(inDashboard, `${asset} est chargé avec un tampon de version dans dashboard.html`);
  assert.ok(inSw, `${asset} est précaché avec un tampon de version dans kiwi-sw.js`);
  assert.equal(inSw[1], inDashboard[1], `${asset} : le précache du service worker suit le tampon du dashboard`);
});
assert.doesNotMatch(dashboard, /body\.role-manager \.sidebar a\[data-nav="payroll"\]/, 'manager keeps the planning doorway');
assert.match(dashboard, /body\.role-staff \.sidebar a\[data-nav="payroll"\]/, 'staff still cannot enter planning or payroll');
assert.match(team, /return role === 'staff' \? 'none' : role === 'manager' \|\| !payrollEnabled \? 'planning' : 'full'/, 'role access separates planning from payroll');
assert.match(team, /renderPlanningPane\(T, venue, venueType, members, \{ showCosts: false \}\)/, 'manager planning omits labour cost at the renderer');
assert.match(team, /if \(access === 'none'\)[\s\S]{0,220}return;/, 'staff access is blocked in the owned handler');
assert.match(merchantConfig, /if \(key === 'payroll'\) return false;/, 'legacy feature flags cannot remove core planning');
assert.doesNotMatch(merchantConfig, /key === 'reservations'[^\n]*return false;/, 'God mode reservations:false is obeyed');
assert.match(team, /payrollEnabled = window\.KiwiConfig\?\.features\?\.payroll !== false/, 'payroll flag controls financial rendering instead');
assert.match(dashboard, /data-i18n="dash\.sidebar\.payroll">Planning<\/span>/, 'the shared sidebar calls the feature Planning');
assert.match(i18n, /'dash\.sidebar\.payroll': 'Planning'/, 'the English sidebar translation says Planning');
assert.match(i18n, /'dash\.sidebar\.payroll': 'التخطيط'/, 'the Arabic sidebar translation says Planning');
assert.equal((team.match(/payTitle: 'Planning'/g) || []).length, 2, 'owner page titles say Planning in French and English');
assert.match(team, /payTitle: 'التخطيط'/, 'the owner page title says Planning in Arabic');
assert.match(team, /\? \{ title: 'Planning', sub: 'shifts, availability and coverage' \}/, 'manager page title says Planning');
assert.match(pages, /payrollTitle: "Planning"/, 'the fallback page title says Planning');
assert.match(pagesPro, /payroll:\s+\{ t: 'Planning'/, 'the starter card says Planning');
assert.match(admin, /key:'payroll',\s+label:'Planning'/, 'the admin module list says Planning');

console.log('planning-layout-test: 52 controls passed');
