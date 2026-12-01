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
const ctx = vm.createContext({ LANG: 'fr', window: {} });
vm.runInContext(['const trLang = () => LANG;', grabConst('JOB_FN'), grabConst('JOB_DEPT'), grabConst('jobName'),
  'this.api = { JOB_FN, JOB_DEPT, jobName };'].join('\n'), ctx);
const { JOB_FN, JOB_DEPT, jobName } = ctx.api;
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
check(/optsWithCurrent\(cat\.departments, m\.department, 'dept'\)/.test(src), 'the department select reads departments');
check(/data-arg="\$\{esc\(d\)\}">\$\{esc\(jobName\(d, 'dept'\)\)\}<\/button>/.test(src), 'the department filter keeps its French argument and shows the read name');
check(!/\$\{esc\(m\.function\)\}/.test(src) && !/\$\{esc\(m\.department\)\}/.test(src), 'no member card, row or select prints a raw function or department');
check(/const rolePreview = \(T, fn, dept\) => \[jobName\(fn\), jobName\(dept, 'dept'\)\]/.test(src), 'the role preview reads');
check(/role: m\.function \? jobName\(m\.function\) : jobName\(m\.department \|\| '', 'dept'\),\n\s*avatar:/.test(src), 'the home « who is in today » roster reads');
check(/\$\{role===selected\?' selected':''\}>\$\{esc\(jobName\(role\)\)\}<\/option>/.test(src), 'the planning role filter reads');
check(/\$\{jobName\(m\.function\)\} \$\{jobName\(m\.department, 'dept'\)\}/.test(src), 'search finds a member by the read name too');
check(/function: data\.function,/.test(src) && /role: m\.function \|\| m\.department \|\| m\.role \|\| '',/.test(src), 'what is saved, and what reports and the assistant read, stays the French key');

/* Postes maison (30 nov. 2026) : le propriétaire donne l'anglais et l'arabe
 * d'un intitulé hors liste ; jobName le lit, l'enregistrement garde la clé. */
const JL = (await import('node:module')).createRequire(import.meta.url)('../assets/team/job-labels.js');
const shop = { boutique: [
  { id: 'a', function: 'Responsable vitrine', department: 'Vitrine', jobLabels: { function: { en: 'Window display lead', ar: 'مسؤول الواجهة', at: 5 }, department: { en: 'Window display', ar: 'الواجهة', at: 5 } } },
  { id: 'b', function: 'Responsable vitrine', department: 'Vitrine' },
  { id: 'c', function: 'Caissier', department: 'Caisse' },
] };
ctx.window.KiwiTeamJobLabels = { lookup: (v, k, l) => JL.lookup(v, k, l, shop.boutique ? shop : {}) };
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
check(/data-kt-joblabels-other hidden/.test(other) && /name="fnOther"[^>]*maxlength="60"/.test(other) && /name="fnOtherEN"[^>]*dir="ltr"/.test(other) && /name="fnOtherAR"[^>]*dir="rtl"/.test(other) && !/—/.test(other), 'its three fields (title, English, Arabic) wait hidden under the select, each in its own direction');
const typed = JL.resolve({ function: '__kt_other', fnOther: '  Chef de rang   terrasse ', fnOtherEN: 'Terrace head waiter', fnOtherAR: 'رئيس النُّدُل في التراس', fnLabelsFor: 'Ancien', fnEN: 'old' });
check(typed.function === 'Chef de rang terrasse' && typed.fnLabelsFor === 'Chef de rang terrasse' && typed.fnEN === 'Terrace head waiter' && typed.fnAR === 'رئيس النُّدُل في التراس', 'saving « Autre… » stores the typed title as the key and its two names with it');
const made = JL.fromForm(typed, null, 80);
check(made.function.en === 'Terrace head waiter' && made.function.ar === 'رئيس النُّدُل في التراس', 'and the names land on the member like any shop title');
check(JL.resolve({ function: '__kt_other', fnOther: '  ' }).function === '' && JL.resolve({ function: 'Caissier', fnOther: 'x' }).function === 'Caissier', 'an empty new title stays empty (the required check names it), a listed title is untouched');
check(JSON.stringify(JL.shopTitles(['Caissier', 'Vendeur'], [{ function: 'Chef de rang terrasse' }, { function: 'Caissier' }, { function: 'Chef de rang terrasse' }, { function: '' }, null])) === JSON.stringify(['Caissier', 'Vendeur', 'Chef de rang terrasse']), 'a title the shop created joins the list once, after the Kiwi ones');
console.log(`\nteam-job-names: ${checks} passed, 0 failed`);
