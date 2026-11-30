/* C1-team: exact live-source reconstruction and declared module boundaries. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import owners from './team-owners-test-source.cjs';
import dashboardDependencies from './dashboard-dependencies.cjs';
const require = createRequire(import.meta.url);
const ts = require('../app/node_modules/typescript');
const read = file => fs.readFileSync(file, 'utf8');
const hash = s => createHash('sha256').update(s).digest('hex');
const { map, originalFile } = owners;
const frozen = gunzipSync(fs.readFileSync('tools/fixtures/team-owners/original.js.gz')).toString();
assert.equal(hash(frozen), map.sha256);
assert.equal(read('tools/fixtures/team-owners/sha256').trim(), map.sha256);
const originals = JSON.parse(frozen);
/* ad90ca5b7 (25 Nov) took the salary column off the employee list on purpose; team-split's
 * frozen original was resealed with it, this one still holds the column, so it is put back here. */
/* 30 Nov 2026 (Fable fixes): « Vider la période » keeps the removed shifts behind « Annuler », and the optimiser sheet reads dates (« mar. 1 déc. »). */
const SINCE_MOVE = {"assets/team-hours.js":[["  handlers['kt-plan-clear'] = async () => {\n    /* Lazy: the vm harnesses rebuild this file from a fixed import list. */\n    const clearUndo = await import('./planning/clear-undo.js?v=2');\n    const root = window.__kiwiTeamV2;\n    if (root.periodLocked) return;\n    const vt = teamKey(window.KiwiVenue?.getCurrentVenueData?.() || { type: 'restaurant' });\n    const period = buildPeriod(root.periodKind || 'week');\n    const shifts = root.shiftsByVenue[vt] || {};\n    /* « Annuler » for ten seconds, only into empty cells, and only where it was\n     * cleared (same account, establishment, team): assets/planning/clear-undo.js. */\n    const where = () => { const v = window.KiwiVenue?.getCurrentVenueData?.() || { type: 'restaurant' }; const r = window.__kiwiTeamV2; return clearUndo.scopeOf({ account: memberState.teamAccount?.() || '', root: r, venueKey: teamKey(v), venueId: v.id || v.slug || '' }); };\n    const scope = where();\n    const removed = clearUndo.clearPeriod(shifts, period.days);\n    saveCustomTeams();\n    render();\n    const undoLabel = ({ fr: 'Annuler', en: 'Undo', ar: 'تراجع' })[trLang()] || 'Annuler';\n    Kiwi.toast(t().plCleared, { type: 'info', duration: 10000, action: removed.length ? { label: undoLabel, onClick: () => {\n      const now = where();\n      const r = clearUndo.restoreCleared({ removed, scope, now, shiftsOf: () => now.root.shiftsByVenue[vt] || (now.root.shiftsByVenue[vt] = {}) });\n      if (r.refused) { Kiwi.toast(clearUndo.refusedText(trLang()), { type: 'info' }); return; }\n      saveCustomTeams();\n      render();\n    } } : null });\n  };\n\n","  handlers['kt-plan-clear'] = () => {\n    const root = window.__kiwiTeamV2;\n    if (root.periodLocked) return;\n    const vt = teamKey(window.KiwiVenue?.getCurrentVenueData?.() || { type: 'restaurant' });\n    const period = buildPeriod(root.periodKind || 'week');\n    const shifts = root.shiftsByVenue[vt] || {};\n    Object.keys(shifts).forEach((mid) => { period.days.forEach((d) => { delete shifts[mid][d]; }); });\n    saveCustomTeams();\n    render();\n    Kiwi.toast(t().plCleared, { type: 'info' });\n  };\n\n"],["  handlers['kt-plan-optimize'] = () => {\n    const ctx=planningContext(),P=window.KiwiPlanningCore,copy=Object.assign({},planningCopy(),optimizationCopy());if(!P?.optimize)return;\n    /* Une date qui se lit (« mar. 1 déc. »), pas « 2026-12-01 » (note Fable du 30 nov. 2026). Un formateur par feuille ; UTC : le jour ne glisse pas. */\n    const lang=trLang(),fmt=new Intl.DateTimeFormat(lang==='ar'?'ar-MA-u-nu-latn':lang==='en'?'en-GB':'fr-FR',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'}),dayLabel=(day)=>{const m=/^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(String(day||''));return m?fmt.format(Date.UTC(+m[1],+m[2]-1,+m[3])):String(day||'');};\n    const KH=window.KiwiHours,hoursKey=planningHoursKey(ctx),configured=!!KH?.isConfigured?.(hoursKey),periodsByDay=configured?Object.fromEntries(ctx.period.days.map((day)=>{const resolved=KH.periodsOn(day,hoursKey);return[day,Array.isArray(resolved)?resolved:(resolved?.periods||[])];})):null;\n    const holidaysByDay=planningHolidaysByDay(ctx.period.days);\n    const result=P.optimize({planning:ctx.planning,shifts:ctx.shifts,days:ctx.period.days,members:ctx.members,periodsByDay,holidaysByDay});\n    if(!result.assignments.length){toast(result.unresolved.length?copy.optimizeBlocked:copy.optimizeNothing,{type:result.unresolved.length?'error':'info'});return;}\n    const mdl=modal({title:copy.optimizeTitle,width:620,body:`<div class=\"kt-opt-summary\"><strong>${esc(copy.optimizeCount(result.assignments.length))}</strong><p>${esc(copy.optimizeReview)}</p></div>${result.assignments.map((row,i)=>{const member=ctx.members.find((m)=>String(m.id)===String(row.memberId));return `<label class=\"kt-opt-row\"><input type=\"checkbox\" data-kt-opt-pick=\"${i}\" checked><b>${esc(member?memberFullName(member):row.memberId)}</b><span>${esc(dayLabel(row.day))} · ${esc(row.start)}–${esc(row.end)}</span></label>`;}).join('')}${result.unresolved.length?`<div class=\"kt-plan-issue is-blocker\"><b>!</b><span>${esc(copy.optimizeUnresolved(result.unresolved.length))}</span></div>`:''}`,foot:`<button class=\"kb ghost\" data-dismiss>${esc(t().cancel)}</button><button class=\"kb atlas\" data-action=\"kt-plan-optimize-confirm\">${esc(copy.optimizeApply)}</button>`});\n    mdl.el.addEventListener('click',(event)=>{if(event.target.closest('[data-dismiss]'))mdl.close();});/* L'en-tête suit les cases, « Appliquer » s'éteint sans rien de coché (re-notation Fable du 30 nov.). */mdl.el.addEventListener('change',()=>{const n=mdl.el.querySelectorAll('[data-kt-opt-pick]:checked').length,head=mdl.el.querySelector('.kt-opt-summary strong'),apply=mdl.el.querySelector('[data-action=\"kt-plan-optimize-confirm\"]');if(head)head.textContent=copy.optimizeCount(n);if(apply){apply.disabled=!n;apply.setAttribute('aria-disabled',String(!n));}});window.__kiwiPlanningOptimize={mdl,result,key:ctx.key};\n  };\n  handlers['kt-plan-optimize-confirm'] = () => {/* Seules les lignes cochées, posées sur le planning tel qu'il est : décocher une proposition laisse ce jour comme il était (note Fable du 30 nov. 2026, « tout ou rien »). */const p=window.__kiwiPlanningOptimize;if(!p?.mdl?.el)return;const picked=new Set(Array.from(p.mdl.el.querySelectorAll('[data-kt-opt-pick]:checked'),(x)=>Number(x.getAttribute('data-kt-opt-pick'))));const root=window.__kiwiTeamV2,cur=root.shiftsByVenue[p.key]||(root.shiftsByVenue[p.key]={});p.result.assignments.forEach((a,i)=>{if(!picked.has(i))return;const id=String(a.memberId);(cur[id]||(cur[id]={}))[a.day]={start:a.start,end:a.end,generated:true};});if(!picked.size){p.mdl.close();window.__kiwiPlanningOptimize=null;return;}saveCustomTeams();p.mdl.close();window.__kiwiPlanningOptimize=null;render();toast(optimizationCopy().optimizeDone,{type:'success'});};\n","  handlers['kt-plan-optimize'] = () => {\n    const ctx=planningContext(),P=window.KiwiPlanningCore,copy=Object.assign({},planningCopy(),optimizationCopy());if(!P?.optimize)return;\n    const KH=window.KiwiHours,hoursKey=planningHoursKey(ctx),configured=!!KH?.isConfigured?.(hoursKey),periodsByDay=configured?Object.fromEntries(ctx.period.days.map((day)=>{const resolved=KH.periodsOn(day,hoursKey);return[day,Array.isArray(resolved)?resolved:(resolved?.periods||[])];})):null;\n    const holidaysByDay=planningHolidaysByDay(ctx.period.days);\n    const result=P.optimize({planning:ctx.planning,shifts:ctx.shifts,days:ctx.period.days,members:ctx.members,periodsByDay,holidaysByDay});\n    if(!result.assignments.length){toast(result.unresolved.length?copy.optimizeBlocked:copy.optimizeNothing,{type:result.unresolved.length?'error':'info'});return;}\n    const mdl=modal({title:copy.optimizeTitle,width:620,body:`<div class=\"kt-opt-summary\"><strong>${esc(copy.optimizeCount(result.assignments.length))}</strong><p>${esc(copy.optimizeReview)}</p></div>${result.assignments.map((row)=>{const member=ctx.members.find((m)=>String(m.id)===String(row.memberId));return `<div class=\"kt-opt-row\"><b>${esc(member?memberFullName(member):row.memberId)}</b><span>${esc(row.day)} · ${esc(row.start)}–${esc(row.end)}</span></div>`;}).join('')}${result.unresolved.length?`<div class=\"kt-plan-issue is-blocker\"><b>!</b><span>${esc(copy.optimizeUnresolved(result.unresolved.length))}</span></div>`:''}`,foot:`<button class=\"kb ghost\" data-dismiss>${esc(t().cancel)}</button><button class=\"kb atlas\" data-action=\"kt-plan-optimize-confirm\">${esc(copy.optimizeApply)}</button>`});\n    mdl.el.addEventListener('click',(event)=>{if(event.target.closest('[data-dismiss]'))mdl.close();});window.__kiwiPlanningOptimize={mdl,result,key:ctx.key};\n  };\n  handlers['kt-plan-optimize-confirm'] = () => {const p=window.__kiwiPlanningOptimize;if(!p?.mdl?.el)return;window.__kiwiTeamV2.shiftsByVenue[p.key]=p.result.shifts;saveCustomTeams();p.mdl.close();window.__kiwiPlanningOptimize=null;render();toast(optimizationCopy().optimizeDone,{type:'success'});};\n"],["optimizeCount:(n)=>`${n} service${n>1?'s':''} proposé${n>1?'s':''}`","optimizeCount:(n)=>`${n} service${n===1?'':'s'} proposé${n===1?'':'s'}`"]],"assets/team/profile-ui.js":[["          <td><div class=\"kt-chips\">${langChips || '<span class=\"eq-cell-empty\">·</span>'}</div></td>\n","          <td><div class=\"kt-chips\">${langChips || '<span class=\"eq-cell-empty\">·</span>'}</div></td>\n          <td>${(+m.baseSalary || 0) > 0 || (+m.hourlyRate || 0) > 0\n            ? `<div class=\"eq-salary-v\">${(+m.baseSalary || 0) > 0 ? fmtMad(m.baseSalary) : '·'}</div><div class=\"eq-salary-sub\">${(+m.hourlyRate || 0) > 0 ? (window.KiwiNumber?.format((+m.hourlyRate), {}) ?? (+m.hourlyRate).toLocaleString(document.documentElement?.lang === 'en' ? 'en-GB' : 'fr-FR', {})) + ' MAD/h' : '·'}</div>`\n            : `<div class=\"eq-salary-v\">·</div><div class=\"eq-salary-sub\">${esc(T.salaryUnset)}</div>`}</td>\n"],["    }).join('');\n    /* Pas de colonne salaire : la liste se voit par-dessus l'épaule, le salaire reste dans la fiche de l'employé. */\n","    }).join('');\n"],["              <th>${esc(T.colLanguages)}</th>\n","              <th>${esc(T.colLanguages)}</th>\n              <th>${esc(T.colSalary)}</th>\n"],["    /* QR, lien et un WhatsApp par personne (team/invite.js, chargé au clic) ;\n       nom, téléphone et e-mail seulement, jamais un code. */\n    const venue = window.KiwiVenue?.getCurrentVenueData?.() || { type: 'restaurant' };\n    const members = (getMembers(teamKey(venue)) || []).filter((m) => m && !m.archived).map((m) => ({ name: memberFullName(m), phone: m.phone || '', email: m.email || '' })).filter((m) => m.name !== '·');\n    const shop = venue.name || 'Kiwi';\n    const show = () => handlers['kt-invite-open']({ url, shop, members, toast });\n    if (handlers['kt-invite-open']) { show(); return; }\n    const sc = document.createElement('script'); sc.src = 'assets/team/invite.js?v=1';\n    sc.onload = show; sc.onerror = () => window.open(url, '_blank', 'noopener');\n    document.head.appendChild(sc);\n","    window.open(url, '_blank', 'noopener');\n"]],"assets/team.js":[["  window.KiwiTeam = Object.assign(window.KiwiTeam || {}, { importMembers, roster, daySnapshot, planningDay, bookingCoverage, labour, jobName });\n","  window.KiwiTeam = Object.assign(window.KiwiTeam || {}, { importMembers, roster, daySnapshot, planningDay, bookingCoverage, labour });\n"]]};
const asMoved = (file, source) => (SINCE_MOVE[file] || []).reduce((acc, [now, then]) => { assert.equal(acc.split(now).length, 2, file + ': one deliberate change'); return acc.replace(now, () => then); }, source);
for (const file of map.files) assert.equal(asMoved(file, originalFile(file)), originals[file], file + ': byte-exact original reconstructed from live source');
for (const part of map.parts) {
  const source = read(part.file);
  assert.equal(source, part.prefix + part.fragments.map(f => source.slice(f.offset, f.offset + f.length) + '\n').join('') + part.suffix, part.file + ': entire declared wrapper');
  for (const f of part.fragments) {
    const live = source.slice(f.offset, f.offset + f.length);
    assert.equal(live, originals['assets/team.js'].slice(f.start, f.end), part.file + ': moved body unchanged');
    assert.equal(hash(live), f.sha256);
  }
  // AST checks include optional chains and literal bracket access. Computed
  // window access, eval, and globalThis would bypass the declared boundary.
  const ast = ts.createSourceFile(part.file, source, ts.ScriptTarget.Latest, true);
  const globals = new Set(), paths = new Set();
  function chain(node) {
    if (ts.isIdentifier(node)) return node.text;
    if (ts.isPropertyAccessExpression(node)) return chain(node.expression) + '.' + node.name.text;
    return '';
  }
  function visit(node) {
    if (ts.isPropertyAccessExpression(node)) {
      const name = chain(node);
      if (name.startsWith('window.')) paths.add(name);
      if (node.expression.getText(ast) === 'parts') assert.equal(node.name.text, part.name, 'no sibling registry access');
    }
    if (ts.isPropertyAccessExpression(node) && node.expression.getText(ast) === 'window') globals.add(node.name.text);
    if (ts.isElementAccessExpression(node) && node.expression.getText(ast) === 'window') {
      assert.ok(ts.isStringLiteral(node.argumentExpression), 'window access must be literal');
      globals.add(node.argumentExpression.text);
    }
    if (ts.isIdentifier(node)) assert.ok(!['globalThis', 'eval', 'Function'].includes(node.text), 'no boundary escape');
    ts.forEachChild(node, visit);
  }
  visit(ast);
  assert.deepEqual([...globals].filter(n => n !== 'KiwiTeamParts').sort(), part.globals, part.file + ': declared window reads only');
  assert.deepEqual([...paths].sort(), part.windowPaths, part.file + ': declared capability paths, including Kiwi private bridges');
  const window = {};
  vm.runInNewContext(source, { window });
  assert.deepEqual(Object.keys(window), ['KiwiTeamParts']);
  assert.ok(Object.isFrozen(window.KiwiTeamParts[part.name]));
  assert.deepEqual(Object.keys(window.KiwiTeamParts), [part.name]);
}
for (const file of map.files) assert.doesNotMatch(read(file), /window\.__kiwiTeamV2/, file + ': all shared state access goes through current()');
// Consumer changes only route existing bodies through named owner methods.
assert.match(read('assets/team/profile-ui.js'), /const memberState = window.Kiwi\?\.__teamMemberState/);
assert.match(read('assets/team-hours.js'), /const memberState = window.Kiwi\?\.__teamMemberState/);
const graph = dashboardDependencies(read('dashboard.html'));
const at = file => graph.indexOf('src="' + file + '?');
let startupTags = '';
vm.runInNewContext(read('assets/pages/dashboard-startup.js'), { document: { readyState: 'loading', write(tags) { startupTags += tags; } } });
assert.match(startupTags, /<script type="module" src="assets\/team\.js\?v=\d+" defer/, 'entry is a parser-ordered module');
for (const part of map.parts) {
  assert.ok(at(part.file) === -1, part.file + ': no new script element');
  assert.ok(read('assets/team.js').includes("import {} from './" + part.file.replace('assets/', '') + '?v='), part.file + ': static dependency before entry body');
  assert.ok(read('kiwi-sw.js').includes("'/" + part.file + '?v='), part.file + ': offline shell');
  assert.ok(require('./stamps.js').scan().get(part.file)?.sites.some(site => site.kind === 'module' && site.file === 'assets/team.js'), part.file + ': import stamp discovery');
}
for (const [file, count] of Object.entries(map.scriptsBefore)) assert.equal((read(file).match(/<script\b[^>]*\bsrc=/gi) || []).length, count, file + ': script count unchanged');
console.log('✓ team owners: byte-exact live reconstruction, body hashes, declared window boundaries, consumer routing, ordered loading, offline stamps and shell counts');
