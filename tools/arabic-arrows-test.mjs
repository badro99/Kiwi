#!/usr/bin/env node
/* En arabe on lit vers la gauche : « suivant » s'écrit « ← », et une plage « 11:00 ← 19:00 ».
 *
 *   node tools/arabic-arrows-test.mjs
 *
 * Une flèche n'est pas retournée par la page (dir="rtl" ne touche pas un caractère) : « 11:00 → 19:00 » se
 * lisait « 19:00 → 11:00 ». Relevé le 25 décembre 2026 sur 49 textes et une douzaine de plages d'heures ou
 * de dates. « → » ne reste en arabe que pour un retour (« → رجوع »).
 * Hors du relevé : hôtel et pressing (pas encore de clients), l'assistant et la comptabilité (autre chantier). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const root = path.resolve(import.meta.dirname, '..');
const OUT = /(?:^|\/)(?:vendor|agent|comptable)\/|\.min\.js$|hotel|pressing|economat|\/agent[^/]*\.js$|\/accounting\.js$/;
/* Kiwi AI est servi en un fichier assemblé et réduit, où cette lecture par guillemets se décale : on lit ses sources. */
const AI = /^assets\/kiwi-ai\/.*\.mjs$/, PACKED = /^assets\/kiwi-ai\/kiwi-ai(?:-files)?\.js$/;
const AR = /[\u0600-\u06ff]/, BACK = /^\s*→ ?(?:رجوع|العودة|عودة|ارجع)/;

/* Les textes entre guillemets d'une ligne ; un gabarit perd ses `${…}` (chacun porte ses propres langues). */
function strings(line) {
  const out = [];
  for (let i = 0; i < line.length; i++) {
    const q = line[i];
    if (q !== "'" && q !== '"' && q !== '`') continue;
    let j = i + 1, text = '', depth = 0;
    for (; j < line.length; j++) {
      const c = line[j];
      if (c === '\\') { if (!depth) text += line[j + 1] || ''; j++; continue; }
      if (q === '`' && c === '$' && line[j + 1] === '{') { depth++; j++; continue; }
      if (depth) { if (c === '{') depth++; else if (c === '}') depth--; continue; }
      if (c === q) break;
      text += c;
    }
    if (j >= line.length) continue;
    out.push(text);
    if (q === '`') { out.push(...strings(line.slice(i + 1, j))); }
    i = j;
  }
  return out;
}

const files = [], walk = (dir) => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).forEach((e) => {
  const rel = dir + '/' + e.name;
  if (e.isDirectory()) { if (!OUT.test(rel + '/')) walk(rel); } else if ((rel.endsWith('.js') || AI.test(rel)) && !OUT.test(rel) && !PACKED.test(rel)) files.push(rel);
});
walk('assets');
assert.ok(files.length > 500, files.length + ' fichiers lus');
assert.deepEqual(strings("a('x → y', 'عرض ←'); `${l === 'ar' ? 'فتح ←' : 'Open →'} ok`").filter((s) => AR.test(s)), ['عرض ←', 'فتح ←'], 'un texte à la fois, sans mélanger les langues');

const wrong = [];
let seen = 0;
for (const file of files) {
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  if (!text.includes('→') && !text.includes('←')) continue;
  text.split('\n').forEach((line, i) => {
    if (!/[→←]/.test(line) || !AR.test(line)) return;
    for (const s of strings(line)) {
      if (!AR.test(s) || !/[→←]/.test(s)) continue;
      seen++;
      if (s.includes('→') && !s.includes('←') && !BACK.test(s)) wrong.push(`${file}:${i + 1} « ${s.slice(0, 80)} »`);
      if (/^\s*← ?(?:رجوع|العودة|عودة)/.test(s)) wrong.push(`${file}:${i + 1} un retour va vers la droite : « ${s.slice(0, 80)} »`);
    }
  });
}
assert.ok(seen > 60, seen + ' textes arabes à flèche relus');
assert.deepEqual(wrong, [], 'en arabe, « suivant » s’écrit ←');

/* La caisse retourne elle-même celles que le code pose entre deux valeurs. */
const vm = createRequire(import.meta.url)('node:vm');
const doc = { readyState: 'loading', addEventListener() {}, documentElement: { setAttribute() {}, lang: 'ar' }, body: { classList: { toggle() {} } }, querySelectorAll: () => [], createElement: () => ({ setAttribute() {} }), head: { appendChild() {} } };
const till = (lang) => {
  const w = { document: doc, localStorage: { getItem: () => lang, setItem() {} }, setTimeout: () => 0, clearTimeout() {}, console };
  w.window = w;
  vm.runInNewContext(fs.readFileSync(path.join(root, 'assets/caisse-lang.js'), 'utf8'), w);
  return (s) => w.KiwiCaisseLang.bidi(s).replace(/[\u2066\u2069]/g, '');
};
const ar = till('ar'), fr = till('fr');
assert.equal(ar('11:00 → 19:00'), '11:00 ← 19:00', 'une plage d’heures');
assert.equal(ar('Table 3 → Rania'), 'Table 3 ← Rania', 'une table qui change de serveur');
assert.equal(ar(' → '), ' ← ', 'seule dans son nœud, elle relie ses deux voisins (« Addition 200 » → « 180 »)');
assert.equal(ar('→ رجوع'), '→ رجوع', 'un retour garde son sens');
assert.equal(ar('قبل ← بعد'), 'قبل ← بعد', 'un texte déjà juste ne bouge pas');
assert.equal(ar(ar('11:00 → 19:00')), '11:00 ← 19:00', 'relue deux fois, elle ne se retourne pas deux fois');
assert.equal(fr('11:00 → 19:00'), '11:00 → 19:00', 'en français, rien ne change');

/* Les pages qui posent la flèche elles-mêmes la choisissent par langue. */
for (const [file, re] of [
  ['assets/hours-ui.js', /e\.from \+ \(document\.dir === 'rtl' \? ' ← ' : ' → '\) \+ e\.to/],
  ['assets/serveur/team.js', /\$\{s\.in\} \$\{employeeLanguage === 'ar' \? '←' : '→'\} \$\{s\.out\}/],
  ['assets/serveur/app.js', /\$\{s\.in\} \$\{employeeLanguage === 'ar' \? '←' : '→'\} \$\{s\.out\}/],
  ['assets/employee-planning.js', /\$\{request\.startDate\} \$\{lang === 'ar' \? '←' : '→'\} \$\{request\.endDate\}/],
  ['assets/team-hours.js', /to = document\.dir === 'rtl' \? '←' : '→'/],
  ['assets/oppo-cards.js', /\$\{pick\(c\.cta\)\} \$\{lang\(\) === 'ar' \? '←' : '→'\}/],
]) assert.match(fs.readFileSync(path.join(root, file), 'utf8'), re, file + ' choisit sa flèche');
console.log(`✓ arabic-arrows-test · ${seen} textes arabes relus dans ${files.length} fichiers`);
