#!/usr/bin/env node
/* Équipe · fonctions et services se lisent dans la langue de l'écran et
 * s'enregistrent en français. Exécute le vrai dictionnaire et le vrai jobName()
 * de assets/team.js, puis contrôle chaque point d'affichage.
 *
 * 2026-10-12. Sous l'anglais et l'arabe, la page Équipe, l'accueil (« qui est
 * là aujourd'hui ») et le planning disaient « Caissier », « Salle »,
 * « Propriétaire » : 128 intitulés, tous en français, sans traduction nulle part.
 */
import teamTestSource from './team-test-source.cjs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import serveurSource from './serveur-source.cjs';

const root = process.env.KIWI_ROOT || path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const src = teamTestSource();
let checks = 0;
const check = (yes, msg) => { assert.ok(yes, msg); checks++; console.log('  ✓ ' + msg); };

function grabConst(name) {
  const i = src.indexOf(`  const ${name} = `);
  assert.ok(i >= 0, name + ' found');
  const open = src.indexOf('{', i);
  let d = 0;
  for (let k = open; k < src.length; k++) {
    if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) return src.slice(i, src.indexOf(';', k) + 1);
  }
  throw new Error('unbalanced ' + name);
}
/* Les tables Kiwi vivent dans team/job-labels.js depuis le 1er déc. 2026 (le serveur les lit aussi). */
const JL = (await import('node:module')).createRequire(import.meta.url)('../assets/team/job-labels.js');
const { KIWI_FN: JOB_FN, KIWI_DEPT: JOB_DEPT } = JL;
const ctx = vm.createContext({ LANG: 'fr', window: { KiwiTeamJobLabels: JL } });
vm.runInContext(['const trLang = () => LANG;', grabConst('jobName'), 'this.api = { jobName };'].join('\n'), ctx);
const { jobName } = ctx.api;
/* Run it: jobName answers from the shared tables (team/job-labels.js), so no local copy can shadow them. */
check(vm.runInNewContext(['const trLang = () => "en";', grabConst('jobName'), 'jobName("Caissier")'].join('\n'),
  { window: { KiwiTeamJobLabels: { kiwiRow: () => ({ en: 'FROM-SHARED' }), lookup: () => '' } } }) === 'FROM-SHARED', 'profile-ui no longer carries its own copy of the Kiwi tables');
const read = (lang, v, kind) => { ctx.LANG = lang; return jobName(v, kind); };

/* Couverture : chaque intitulé que la page peut proposer a sa traduction. */
const q = (blob) => [...blob.matchAll(/'((?:[^'\\]|\\.)*)'|"([^"]*)"/g)].map((m) => (m[1] ?? m[2]).replace(/\\'/g, "'"));
const fns = new Set(), depts = new Set();
for (const m of src.matchAll(/functions:\s*\[([^\]]*)\]/g)) q(m[1]).forEach((x) => fns.add(x));
for (const m of src.matchAll(/departments:\s*\[([^\]]*)\]/g)) q(m[1]).forEach((x) => depts.add(x));
const onb = src.slice(src.indexOf('const ONB_ROLE_FN = {'), src.indexOf('};', src.indexOf('const ONB_ROLE_FN = {')));
for (const m of onb.matchAll(/fn:\s*'([^']*)',\s*dept:\s*'([^']*)'/g)) { fns.add(m[1]); depts.add(m[2]); }
const missFn = [...fns].filter((f) => !(JOB_FN[f] && JOB_FN[f].en && JOB_FN[f].ar));
const missDept = [...depts].filter((d) => !(JOB_DEPT[d] && JOB_DEPT[d].en && JOB_DEPT[d].ar));
check(fns.size > 70 && !missFn.length, `every function the page offers reads in EN and AR (${fns.size})` + (missFn.length ? ' · missing ' + missFn.join(', ') : ''));
check(depts.size > 40 && !missDept.length, `every department reads in EN and AR (${depts.size})` + (missDept.length ? ' · missing ' + missDept.join(', ') : ''));
check(Object.values(JOB_FN).concat(Object.values(JOB_DEPT)).every((r) => /[؀-ۿ]/.test(r.ar) && !/[—]/.test(r.en + r.ar)), 'every Arabic name is Arabic, and no name carries an em dash');

check(read('en', 'Caissier') === 'Cashier' && read('ar', 'Caissier') === 'أمين الصندوق' && read('fr', 'Caissier') === 'Caissier', 'a function reads per language, and French reads as stored');
check(read('en', 'Commercial') === 'Sales representative' && read('en', 'Commercial', 'dept') === 'Business development', 'the same French word reads as a function or as a department by context');
check(read('en', 'Propriétaire') === 'Owner' && read('ar', 'Direction', 'dept') === 'الإدارة العامة', 'the onboarding owner role reads too');
check(read('ar', 'Chef pâtissier maison') === 'Chef pâtissier maison' && read('en', '') === '', 'a title typed by hand stays as written');

/* Points d'affichage : le texte se lit, la valeur reste la clé. */
check(/<option value="\$\{esc\(v\)\}"\$\{current === v \? ' selected' : ''\}>\$\{esc\(jobName\(v, kind\)\)\}<\/option>/.test(src), 'editor selects keep the French key as the value and show the read name');
check(/optsWithCurrent\(JL \? JL\.shopTitles\(cat\.departments, getMembers\(venueType\), 'department'\) : cat\.departments, m\.department, 'dept'\)/.test(src), 'the department select reads departments, the shop\'s own included');
check(/opt\('kt-filter-dept', d, activeFilters\.dept === d, jobName\(d, 'dept'\)\)/.test(src) && /const opt = \(action, arg, on, label\) => [^\n]*data-arg="' \+ esc\(arg\) \+ '">' \+ esc\(label\) \+/.test(src), 'the department filter keeps its French argument and shows the read name');
check(!/\$\{esc\(m\.function\)\}/.test(src) && !/\$\{esc\(m\.department\)\}/.test(src), 'no member card, row or select prints a raw function or department');
check(/const rolePreview = \(T, fn, dept\) => \[jobName\(fn\), jobName\(dept, 'dept'\)\]/.test(src), 'the role preview reads');
check(/role: m\.function \? jobName\(m\.function\) : jobName\(m\.department \|\| '', 'dept'\),\n\s*avatar:/.test(src), 'the home « who is in today » roster reads');
check(/\$\{role===selected\?' selected':''\}>\$\{esc\(jobName\(role\)\)\}<\/option>/.test(src), 'the planning role filter reads');
check(/\$\{jobName\(m\.function\)\} \$\{jobName\(m\.department, 'dept'\)\}/.test(src), 'search finds a member by the read name too');
check(/function: data\.function,/.test(src) && /role: m\.function \|\| m\.department \|\| m\.role \|\| '',/.test(src), 'what is saved, and what reports and the assistant read, stays the French key');

/* Postes maison (30 nov. 2026) : le propriétaire donne l'anglais et l'arabe
 * d'un intitulé hors liste ; jobName le lit, l'enregistrement garde la clé. */
const shop = { boutique: [
  { id: 'a', function: 'Responsable vitrine', department: 'Vitrine', jobLabels: { function: { en: 'Window display lead', ar: 'مسؤول الواجهة', at: 5 }, department: { en: 'Window display', ar: 'الواجهة', at: 5 } } },
  { id: 'b', function: 'Responsable vitrine', department: 'Vitrine' },
  { id: 'c', function: 'Caissier', department: 'Caisse' },
] };
ctx.window.KiwiTeamJobLabels = { ...JL, lookup: (v, k, l) => JL.lookup(v, k, l, shop.boutique ? shop : {}) };
check(read('en', 'Responsable vitrine') === 'Window display lead' && read('ar', 'Responsable vitrine') === 'مسؤول الواجهة' && read('fr', 'Responsable vitrine') === 'Responsable vitrine', 'a title of the shop\'s own reads in the name the owner gave it, for every member who holds it, and French stays as stored');
check(read('ar', 'Vitrine', 'dept') === 'الواجهة' && read('en', 'Caissier') === 'Cashier', 'its department reads too, and a Kiwi title still reads from the Kiwi list');
check(read('ar', 'Chef pâtissier maison') === 'Chef pâtissier maison', 'a title nobody named stays as written');
const newer = { boutique: shop.boutique.concat([{ id: 'd', function: 'Responsable vitrine', jobLabels: { function: { en: 'Visual merchandiser', at: 9 } } }]) };
check(JL.lookup('Responsable vitrine', '', 'en', newer) === 'Visual merchandiser' && JL.lookup('Responsable vitrine', '', 'ar', newer) === 'مسؤول الواجهة', 'the latest name wins, language by language');
const form = { function: 'Responsable vitrine', department: 'Vitrine', fnLabelsFor: 'Responsable vitrine', fnEN: '  Window   lead ', fnAR: 'مسؤول الواجهة', deptLabelsFor: 'Vitrine', deptEN: '', deptAR: '' };
const built = JL.fromForm(form, null, 42);
check(built.function.en === 'Window lead' && built.function.ar === 'مسؤول الواجهة' && built.function.at === 42 && !built.department, 'the form saves the two names trimmed, stamps them, and an empty pair saves nothing');
const prev = { function: 'Responsable vitrine', jobLabels: { function: { en: 'Window lead', at: 7 } } };
check(JL.fromForm({ function: 'Responsable vitrine' }, prev).function.at === 7 && JL.fromForm({ function: 'Caissier' }, prev) === null, 'a form without the fields keeps the names while the title is unchanged, and drops them when the title changes');
check(JL.fromForm({ ...form, fnLabelsFor: 'Ancien poste' }, null) === null && JSON.stringify(JL.member({ function: 'Caissier' }, null)) === '{}', 'names typed for a title the select then moved away from are not pinned on the new one, and a plain member keeps its shape');
/* Fable, 1 déc. 2026 : vider le nom sur une fiche le vidait pour rien, la copie
 * d'un autre membre revenait aussitôt. Un champ montré puis vidé s'enregistre
 * vide et daté, et la lecture le prend comme la réponse la plus récente. */
const showing = { boutique: [shop.boutique[0], { id: 'b', function: 'Responsable vitrine' }] };
const cleared = JL.fromForm({ function: 'Responsable vitrine', fnLabelsFor: 'Responsable vitrine', fnEN: '', fnAR: 'مسؤول الواجهة' }, showing.boutique[1], 50, showing);
check(cleared && cleared.function.en === '' && cleared.function.ar === 'مسؤول الواجهة' && cleared.function.at === 50, 'an English name the editor showed (another member\'s copy) and the owner emptied is saved empty and dated');
showing.boutique[1] = { ...showing.boutique[1], jobLabels: cleared };
check(JL.lookup('Responsable vitrine', '', 'en', showing) === '' && JL.lookup('Responsable vitrine', '', 'ar', showing) === 'مسؤول الواجهة', 'once emptied, the older copy on another member no longer comes back; the Arabic kept is still read');
check(JL.fromForm({ function: 'Poste neuf', fnLabelsFor: 'Poste neuf', fnEN: '', fnAR: '' }, null, 60, showing) === null, 'two empty fields that showed nothing save nothing (no empty stamp on every new title)');
const later = { boutique: showing.boutique.concat([{ id: 'e', function: 'Responsable vitrine', jobLabels: { function: { en: 'Display lead', at: 70 } } }]) };
check(JL.lookup('Responsable vitrine', '', 'en', later) === 'Display lead', 'a name typed again later wins over the emptied one');
const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const html = JL.fields({ m: shop.boutique[0], lang: 'ar', esc, labels: { function: 'الوظيفة', department: 'القسم' }, known: (v) => !!JOB_FN[v] });
check(/name="fnEN"[^>]*dir="ltr"[^>]*value="Window display lead"/.test(html) && /name="fnAR"[^>]*dir="rtl"/.test(html) && /name="fnLabelsFor" value="Responsable vitrine"/.test(html) && /⁨Responsable vitrine⁩/.test(html), 'the editor offers both names for a shop title, each input in its own direction, the French title isolated inside Arabic');
check(JL.fields({ m: shop.boutique[2], lang: 'fr', esc, labels: {}, known: (v) => !!(JOB_FN[v] || JOB_DEPT[v]) }) === '', 'a Kiwi title gets no extra fields');

/* « Autre… » (Fable, 1 déc. 2026) : le propriétaire crée un poste depuis la
 * fiche, avec ses noms anglais et arabe, au lieu d'une liste fermée. */
check(/<option value="__kt_other">Autre…<\/option>/.test(JL.otherOption('fr')) && /Other…/.test(JL.otherOption('en')) && /أخرى…/.test(JL.otherOption('ar')), 'the Fonction list ends with « Autre… » in each language');
const other = JL.otherFields({ lang: 'ar', esc });
check(/data-kt-joblabels-other="function" hidden/.test(other) && /name="fnOther"[^>]*maxlength="60"/.test(other) && /name="fnOtherEN"[^>]*dir="ltr"/.test(other) && /name="fnOtherAR"[^>]*dir="rtl"/.test(other) && !/—/.test(other), 'its three fields (title, English, Arabic) wait hidden under the select, each in its own direction');
const typed = JL.resolve({ function: '__kt_other', fnOther: '  Chef de rang   terrasse ', fnOtherEN: 'Terrace head waiter', fnOtherAR: 'رئيس النُّدُل في التراس', fnLabelsFor: 'Ancien', fnEN: 'old' });
check(typed.function === 'Chef de rang terrasse' && typed.fnLabelsFor === 'Chef de rang terrasse' && typed.fnEN === 'Terrace head waiter' && typed.fnAR === 'رئيس النُّدُل في التراس', 'saving « Autre… » stores the typed title as the key and its two names with it');
const made = JL.fromForm(typed, null, 80);
check(made.function.en === 'Terrace head waiter' && made.function.ar === 'رئيس النُّدُل في التراس', 'and the names land on the member like any shop title');
check(JSON.stringify(JL.emptyOther({ department: '__kt_other', deptOther: '  ' }, 'fr')) === JSON.stringify(['deptOther', 'Écrivez le nom du service, ou choisissez-en un dans la liste.']) && JL.emptyOther({ department: '__kt_other', deptOther: 'Terrasse' }, 'fr') === null && JL.emptyOther({ department: 'Salle' }, 'ar') === null && /القسم/.test(JL.emptyOther({ department: '__kt_other' }, 'ar')[1]), 'Département « Autre… » left empty is an error on its own field, never a silent blank');
check(JL.resolve({ function: '__kt_other', fnOther: '  ' }).function === '' && JL.resolve({ function: 'Caissier', fnOther: 'x' }).function === 'Caissier', 'an empty new title stays empty (the required check names it), a listed title is untouched');
check(JSON.stringify(JL.shopTitles(['Caissier', 'Vendeur'], [{ function: 'Chef de rang terrasse' }, { function: 'Caissier' }, { function: 'Chef de rang terrasse' }, { function: '' }, null])) === JSON.stringify(['Caissier', 'Vendeur', 'Chef de rang terrasse']), 'a title the shop created joins the list once, after the Kiwi ones');

/* Intitulés maison lus côté serveur (30 nov. 2026) : /api/employee et
 * /api/team/live envoient le nom anglais et arabe du poste, pas la fiche.
 * Les écrans choisissent la langue ; un membre sans nom ne reçoit aucun champ. */
/* Tour 3 (Fable) : un intitulé tapé sous « Autre… » qui existe déjà reprend la clé existante ;
 * un intitulé Kiwi n'emporte pas de nom maison ; Département a son « Autre… ». */
const kiwiTyped = JL.resolve({ function: '__kt_other', fnOther: '  caissier ', fnOtherEN: 'Till person', fnOtherAR: 'x' }, []);
check(kiwiTyped.function === 'Caissier' && !('fnLabelsFor' in kiwiTyped) && !('fnEN' in kiwiTyped) && JL.fromForm(kiwiTyped, null, 1) === null, '« caissier » typed under « Autre… » is the Kiwi « Caissier », with no house name stored over its translation');
check(JL.resolve({ function: '__kt_other', fnOther: 'chef de RANG', fnOtherEN: 'Head waiter' }, [{ function: 'Chef de rang' }]).function === 'Chef de rang' && JL.resolve({ function: '__kt_other', fnOther: 'Réceptionniste' }, []).function === JL.canonical('receptionniste', 'function', []), 'a title the shop already has is matched without case or accents');
const deptTyped = JL.resolve({ department: '__kt_other', deptOther: ' Terrasse  couverte', deptOtherEN: 'Covered terrace', deptOtherAR: 'التراس المسقوف' }, []);
check(deptTyped.department === 'Terrasse couverte' && deptTyped.deptLabelsFor === 'Terrasse couverte' && deptTyped.deptEN === 'Covered terrace' && JL.fromForm(deptTyped, null, 9).department.ar === 'التراس المسقوف', 'Département has its own « Autre… »: the typed service and its two names land on the member');
check(JL.resolve({ department: '__kt_other', deptOther: 'salle' }, []).department === 'Salle', 'a Kiwi department typed by hand is the Kiwi one');
check(JSON.stringify(JL.shopTitles(['Caissier'], [{ function: 'caissier' }, { function: 'Chef' }, { function: 'chef ' }])) === JSON.stringify(['Caissier', 'Chef']) && JSON.stringify(JL.shopTitles(['Salle'], [{ department: 'Terrasse' }, { department: 'terrasse' }, { function: 'X' }], 'department')) === JSON.stringify(['Salle', 'Terrasse']), 'the lists hold each title once, whatever its case, departments included');
check(/data-kt-joblabels-other="department" hidden/.test(JL.otherFields({ lang: 'fr', esc, kind: 'department' })) && /name="deptOther"/.test(JL.otherFields({ lang: 'fr', esc, kind: 'department' })) && /Nouveau service/.test(JL.otherFields({ lang: 'fr', esc, kind: 'department' })) && /قسم جديد/.test(JL.otherFields({ lang: 'ar', esc, kind: 'department' })), 'the department block has its own fields and words');
const { jobNamer } = await import(new URL('../functions/api/_job-names.js', import.meta.url).href);
const SHOP = [
  { id: 'a', function: 'Responsable vitrine', department: 'Vitrine', jobLabels: { function: { en: 'Window display lead', ar: 'مسؤول الواجهة', at: 5 }, department: { en: 'Window display', ar: 'الواجهة', at: 5 } } },
  { id: 'b', function: 'Responsable vitrine', department: 'Vitrine' },
  { id: 'c', function: 'Caissier', department: 'Caisse' },
  { id: 'd', function: 'Responsable vitrine', jobLabels: { function: { en: 'Visual merchandiser', at: 9 } } },
];
const namer = jobNamer(SHOP);
check(JSON.stringify(namer('Responsable vitrine', '')) === JSON.stringify({ en: 'Visual merchandiser', ar: 'مسؤول الواجهة' }), 'a custom title gives its names, the latest English name winning and the Arabic one kept');
check(JSON.stringify(namer('Vitrine', 'dept')) === JSON.stringify({ en: 'Display', ar: 'الواجهة' }), 'a Kiwi department reads from the Kiwi list first, like jobName on the dashboard');
check(JSON.stringify(jobNamer([{ id: 'x', department: 'Atelier vitrine', jobLabels: { department: { en: 'Window workshop', ar: 'ورشة الواجهة', at: 3 } } }])('Atelier vitrine', 'dept')) === JSON.stringify({ en: 'Window workshop', ar: 'ورشة الواجهة' }), 'a shop department gives its own names through the dept kind');
check(namer('Nobody holds this', '') === null && namer('', '') === null && namer(undefined, '') === null, 'a title nobody named gives null, and so does an empty value');
check(JSON.stringify(namer('Caissier', '')) === JSON.stringify({ en: 'Cashier', ar: 'أمين الصندوق' }) && JSON.stringify(namer('Salle', 'dept')) === JSON.stringify({ en: 'Dining room', ar: JL.KIWI_DEPT.Salle.ar }), 'a Kiwi title gives its Kiwi names, so the Arabic till and employee app no longer say « Caissier » (Fable, round 3)');

/* Route réelle /api/team/live et /api/employee sur une base SQLite en mémoire. */
const { DatabaseSync } = await import('node:sqlite');
const fsMod = await import('node:fs');
const { pathToFileURL } = await import('node:url');
const ROOT = new URL('..', import.meta.url);
async function harness() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(fsMod.readFileSync(new URL('schema.sql', ROOT), 'utf8'));
  const DB = {
    prepare(sql) {
      let args = [];
      return {
        bind(...v) { args = v; return this; },
        async first() { return sqlite.prepare(sql).get(...args) || null; },
        async all() { return { results: sqlite.prepare(sql).all(...args) }; },
        async run() { const r = sqlite.prepare(sql).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; },
      };
    },
    async batch(statements) { return Promise.all(statements.map((st) => st.run())); },
  };
  const env = { DB, AUTH_SECRET: 'job-names-' + Math.random().toString(36).slice(2) + Date.now() };
  const now = Date.now();
  sqlite.prepare('INSERT INTO merchant_config (merchant,features,plan,type,status,name,updated_ts) VALUES (?,?,?,?,?,?,?)')
    .run('boutique-test', '{}', 'pro', 'boutique', 'active', 'Boutique test', now);
  const team = { members: [
    { id: 'mem-sara', firstName: 'Sara', lastName: 'Vitrine', email: 'sara@boutique.test', function: 'Responsable vitrine', department: 'Vitrine', pinCode: '2468',
      jobLabels: { function: { en: 'Window display lead', ar: 'مسؤول الواجهة', at: 5 } } },
    { id: 'mem-nora', firstName: 'Nora', lastName: 'Caisse', email: 'nora@boutique.test', function: 'Caissier', department: 'Caisse', pinCode: '1357' },
  ], shifts: {}, hours: {} };
  sqlite.prepare('INSERT INTO store_docs (merchant,feature,data,rev,updated_ts) VALUES (?,?,?,?,?)').run('boutique-test', 'team', JSON.stringify(team), 1, now);
  return { env, sqlite };
}
const { env: jenv } = await harness();
const LIVE = await import(pathToFileURL(new URL('../functions/api/team/live.js', import.meta.url).pathname).href);
const EMP = await import(pathToFileURL(new URL('../functions/api/employee.js', import.meta.url).pathname).href);
const AUTH = await import(pathToFileURL(new URL('../functions/auth/_lib.js', import.meta.url).pathname).href);
const tillCookie = `kiwi_till=${await AUTH.tillToken(jenv.AUTH_SECRET, 'boutique-test')}`;
const liveRes = await LIVE.onRequestGet({ env: jenv, request: new Request('https://kiwi.test/api/team/live?merchant=boutique-test', { headers: { Cookie: tillCookie } }) });
const liveBody = await liveRes.json();
const sara = liveBody.members.find((m) => m.id === 'mem-sara');
const nora = liveBody.members.find((m) => m.id === 'mem-nora');
check(liveRes.status === 200 && sara && nora, '/api/team/live answers the roster');
check(sara.roleNames && sara.roleNames.ar === 'مسؤول الواجهة' && sara.roleNames.en === 'Window display lead', '/api/team/live sends the owner Arabic name of a custom title as roleNames');
check(JSON.stringify(nora.roleNames) === JSON.stringify({ en: 'Cashier', ar: 'أمين الصندوق' }) && JSON.stringify(nora.departmentNames) === JSON.stringify({ en: 'Till', ar: 'الصندوق' }), '/api/team/live sends the Kiwi names of a Kiwi title and department too (Fable, round 3)');
const liveText = JSON.stringify(liveBody);
check(!/pinCode|"password"|jobLabels|2468|1357/.test(liveText), '/api/team/live carries no PIN, password or raw jobLabels');

const login = await EMP.onRequestPost({ env: jenv, request: new Request('https://kiwi.test/api/employee', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'login', email: 'sara@boutique.test', pin: '2468' }) }) });
const empCookie = String(login.headers.get('set-cookie') || '').split(';')[0];
const empRes = await EMP.onRequestGet({ env: jenv, request: new Request('https://kiwi.test/api/employee', { headers: { Cookie: empCookie } }) });
const emp = await empRes.json();
check(login.status === 200 && empRes.status === 200, '/api/employee answers the signed-in employee');
check(emp.employee.roleNames && emp.employee.roleNames.ar === 'مسؤول الواجهة', '/api/employee sends roleNames on the signed-in employee');
const colleagueNora = emp.colleagues.find((c) => c.id === 'mem-nora');
check(colleagueNora && colleagueNora.roleNames && colleagueNora.roleNames.ar === 'أمين الصندوق', '/api/employee sends the Kiwi names of a colleague\'s Kiwi title');
const empText = JSON.stringify(emp);
check(!/pinCode|"password"|jobLabels|2468|1357/.test(empText), '/api/employee carries no PIN, password or raw jobLabels');

/* Client : l'écran employé lit la langue de la page, sans nouvelle globale. */
const shellSrc = fsMod.readFileSync(new URL('../assets/employee-trade-shell.js', import.meta.url), 'utf8');
const vm2 = (await import('node:vm')).default;
const fakeEl = () => { const el = { innerHTML: '', style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, setAttribute() {}, appendChild() {}, insertBefore() {}, addEventListener() {}, querySelectorAll() { return []; }, querySelector() { return null; }, removeAttribute() {}, get firstChild() { return null; } }; return el; };
function renderShell(lang, data) {
  const document = { documentElement: { lang }, body: fakeEl(), createElement: () => fakeEl(), getElementById: () => null, querySelectorAll: () => [], addEventListener() {} };
  const tab = fakeEl();
  const root = fakeEl();
  document.querySelector = (sel) => (sel === '.tab-tables' ? tab : fakeEl());
  document.getElementById = (id) => (id === 'employee-trade-home' ? root : null);
  const window = { addEventListener() {} };
  vm2.runInNewContext(shellSrc, { window, document, Date, Intl, String, Object, Array, Number, Math, JSON, setTimeout() {}, setInterval() {}, console });
  window.KiwiEmployeeTradeShell.mount(data);
  return String(root.innerHTML || '');
}
const baseData = (employee) => ({ store: { name: 'Boutique test', type: 'boutique', timezone: 'Africa/Casablanca' }, employee, floor: { tables: [] }, attendance: {}, schedule: [], colleagues: [], messages: [], requests: [] });
const withNames = baseData({ firstName: 'Sara', name: 'Sara Vitrine', role: 'Responsable vitrine', department: 'Vitrine', roleNames: { en: 'Window display lead', ar: 'مسؤول الواجهة' } });
const htmlAr = renderShell('ar', withNames);
const htmlFr = renderShell('fr', withNames);
const htmlEn = renderShell('en', withNames);
const htmlRaw = renderShell('ar', baseData({ firstName: 'Sara', name: 'Sara Vitrine', role: 'Chef de rang terrasse' }));
check(htmlAr.includes('مسؤول الواجهة') && !htmlAr.includes('Responsable vitrine'), 'the employee hero shows the Arabic custom title on an Arabic page');
check(htmlFr.includes('Responsable vitrine') && !htmlFr.includes('مسؤول الواجهة'), 'the employee hero keeps the French title on a French page');
check(htmlEn.includes('Window display lead'), 'the employee hero shows the English custom title on an English page');
check(htmlRaw.includes('Chef de rang terrasse'), 'a title with no name shows as written');

/* Caisse de service (pos-workspaces) : le nom maison suit la langue de la caisse,
 * relu à chaque affichage, et la valeur reste le français. */
{
  const posSrc = fsMod.readFileSync(new URL('../assets/pos-workspaces.js', import.meta.url), 'utf8');
  const LANG = { v: 'ar' };
  const el = () => ({ addEventListener() {}, style: {}, classList: { add() {}, remove() {} } });
  const posWindow = { KiwiPlatform: { pairedVenue: () => ({ merchant: 'boutique-test' }), isPaired: () => true }, KiwiCaisseLang: { get: () => LANG.v }, addEventListener() {} };
  /* Ce que le serveur envoie vraiment (/api/team/live ci-dessus), pas une copie à la main. */
  const posMembers = JSON.parse(JSON.stringify(liveBody.members));
  vm2.runInNewContext(posSrc, {
    window: posWindow,
    document: { documentElement: { lang: 'ar' }, addEventListener() {}, visibilityState: 'visible', querySelector: () => null, getElementById: () => null, createElement: () => el() },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    fetch: async () => ({ ok: true, json: async () => ({ members: posMembers }) }),
    setInterval: () => 0, setTimeout: () => 0, clearInterval() {}, console, JSON, Date, Math, Object, Array, String, Number,
  }, { filename: 'pos-workspaces.js' });
  const POS = posWindow.KiwiPosWorkspaces;
  POS.watch();
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  const arStaff = POS.staff('boutique');
  check(arStaff.find((x) => x.id === 'mem-sara').role === 'مسؤول الواجهة', 'the till shows a custom title in Arabic on an Arabic till');
  check(arStaff.find((x) => x.id === 'mem-nora').role === 'أمين الصندوق', 'a Kiwi title reads in Arabic on an Arabic till too, from what the server sends');
  LANG.v = 'fr';
  check(POS.staff('boutique').find((x) => x.id === 'mem-sara').role === 'Responsable vitrine', 'the same till in French shows the French title, re-read at display time');
}

/* Serveur (restaurant) : employeeRoleName reprend le nom maison, sans ligne de plus. */
const serveur = serveurSource();
const body = (serveur.match(/function employeeRoleName\(role\) \{([\s\S]*?)\n    \}/) || [])[1] || '';
/* The body runs below; the file's size is pinned by file-size-ratchet-test (serveur-app.js). */
/* Le vrai corps, exécuté : la langue de l'app, la session employé, la liste Kiwi d'abord. */
const roleName = (lang, state, role) => vm.runInNewContext(`(function employeeRoleName(role) {${body}\n})(ROLE)`, { employeeLanguage: lang, liveEmployeeState: state, ROLE: role });
const session = { employee: { role: 'Responsable vitrine', roleNames: { en: 'Window display lead', ar: 'مسؤول الواجهة' } } };
check(roleName('ar', session, 'Responsable vitrine') === 'مسؤول الواجهة' && roleName('en', session, 'Responsable vitrine') === 'Window display lead' && roleName('fr', session, 'Responsable vitrine') === 'Responsable vitrine', 'the restaurant app names the custom title in Arabic and English, French as stored');
check(roleName('ar', session, 'Serveur') === 'مقدّم خدمة' && roleName('ar', null, 'Responsable vitrine') === 'Responsable vitrine' && roleName('ar', { employee: { role: 'Autre poste', roleNames: { ar: 'x' } } }, 'Responsable vitrine') === 'Responsable vitrine', 'a Kiwi role keeps its own name; no session, or another title, reads as written');

console.log(`\nteam-job-names: ${checks} passed, 0 failed`);
