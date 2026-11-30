#!/usr/bin/env node
/* Équipe › fiche d'un membre › « Code personnel » (assets/team/profile-ui.js).
 *
 * « Afficher » laissait le code à l'écran jusqu'à ce qu'on rappuie, même si le
 * patron posait la tablette ou changeait d'application ; et la copie disait
 * « Code caisse copié » pour un code qui ouvre aussi l'app employé (note Fable
 * du 30 nov. 2026, 7/10). Tenu ici, sur la vraie fonction du fichier :
 *   - « Afficher » montre le code et passe à « Masquer » ;
 *   - le code se cache seul au bout de 20 s ;
 *   - « Masquer » avant les 20 s annule la minuterie ;
 *   - la fiche cache le code quand la fenêtre perd le focus ou que la page
 *     passe en arrière-plan, et oublie ces écouteurs une fois fermée ;
 *   - la copie dit « Code personnel copié » en FR, EN et AR. */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync('assets/team/profile-ui.js', 'utf8');
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };

const start = src.indexOf('    let pvTimer = 0;\n    const reveal = (on) => {');
ok(start > 0, 'the sheet keeps its reveal in one place, reveal(on)');
const body = src.slice(start, src.indexOf('\n    };\n', start) + 7);

/* A tiny DOM: a code cell and a button with its label. */
function sheet() {
  const attrs = { 'aria-pressed': 'false' };
  const label = { textContent: 'Afficher' };
  const btn = { getAttribute: (k) => attrs[k], setAttribute: (k, v) => { attrs[k] = String(v); }, querySelector: () => label };
  const out = { textContent: '••••' };
  const root = { querySelector: (s) => (s === '[data-kt-pv-reveal]' ? btn : s === '[data-kt-pv-code]' ? out : null) };
  return { root, btn, out, label, attrs };
}
const timers = new Map();
let nextId = 1;
const fakeSet = (fn, ms) => { const id = nextId++; timers.set(id, { fn, ms }); return id; };
const fakeClear = (id) => { timers.delete(id); };
/* The sheet's own block, run with the sheet, the code and the copy it closes over. */
const make = new Function('profileM', 'code', 'T', 'setTimeout', 'clearTimeout', body + '\nreturn reveal;');
const pvReveal = (root, code, T, on) => { root.__reveal = root.__reveal || make({ el: root }, code, T, fakeSet, fakeClear); root.__reveal(on); };
const T = { pvShow: 'Afficher', pvHide: 'Masquer' };

let s = sheet();
pvReveal(s.root, '4821', T, true);
ok(s.out.textContent === '4821', 'Afficher shows the code');
ok(s.label.textContent === 'Masquer' && s.attrs['aria-pressed'] === 'true', 'the button now says Masquer and is pressed');
ok(timers.size === 1 && [...timers.values()][0].ms === 20000, 'a single 20 s timer is armed');
[...timers.values()][0].fn();
ok(s.out.textContent === '••••' && s.label.textContent === 'Afficher' && s.attrs['aria-pressed'] === 'false', 'after 20 s the code hides itself');

timers.clear();
s = sheet();
pvReveal(s.root, '4821', T, true);
pvReveal(s.root, '4821', T, false);
ok(s.out.textContent === '••••', 'Masquer hides at once');
ok(timers.size === 0, 'hiding by hand cancels the timer');
pvReveal(s.root, '4821', T, true);
pvReveal(s.root, '4821', T, true);
ok(timers.size === 1, 'pressing twice never stacks two timers');

const view = src.slice(src.indexOf("  handlers['kt-view-profile']"), src.indexOf('  function profileSection('));
ok(/window\.addEventListener\('blur', \w+\)/.test(view), 'the sheet hides the code when the window loses focus');
ok(/document\.addEventListener\('visibilitychange', \w+\)/.test(view), 'and when the page goes to the background');
ok(/isConnected/.test(view) && /removeEventListener\('blur'/.test(view) && /removeEventListener\('visibilitychange'/.test(view), 'a closed sheet drops both listeners');

for (const [lang, word] of [['fr', 'Code personnel copié'], ['en', 'Personal code copied'], ['ar', 'تم نسخ الرمز الشخصي']]) {
  ok(src.includes(`tPwdCopied:'${word}'`), `${lang}: the copy toast says « ${word} »`);
}
ok(!src.includes('Code caisse copié'), 'the old « Code caisse copié » is gone');
console.log(`✓ team-code-reveal · ${checks} checks`);
