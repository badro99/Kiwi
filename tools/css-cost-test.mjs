/* Le navigateur ne doit pas essayer nos règles CSS sur chaque élément de la page.
 *
 * 23 déc. 2026 : toucher « Menu » coûtait 321 ms sur un téléphone moyen, dont 235 à comparer des
 * règles. Deux écritures en étaient la cause, et ce test refuse qu'elles reviennent :
 *   - un sujet en liste (`.page :is(.a, .b)`), que le navigateur ne sait pas ranger : il l'essaie
 *     partout. `node tools/css-cost.mjs --fix <feuille>` la déplie sans rien changer à l'écran ;
 *   - une règle qui lit l'attribut class lui-même au-dessus de sa cible (`[class*=" page-"] tr > *`) :
 *     le moindre changement de classe, où que ce soit, refait alors le style de tout ce qu'il contient.
 * Ce qui reste essayé partout (`*`, `.x > *`) est compté par feuille dans css-cost-baseline.json :
 * un compte ne fait que baisser (KIWI_UPDATE_CSS_COST=1 après un ménage), une feuille neuve en a 0. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compounds, everywhere, fix, indexed, rules, splitList, unroll } from './css-cost.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = /^(vendor|landing|articles|stamped|site|directory|wallet-landing|demo-banking)\//;
/* Les feuilles de Kiwi AI vivent dans son shadow root : le navigateur ne les essaie que sur ses propres éléments, jamais sur la page
 * (comme celles du kit, écrites dans ses .js). Les deux premières règles valent pour elles aussi, pas le compte. */
const SHADOW = /^kiwi-ai\/ui\//;
const files = fs.readdirSync(path.join(root, 'assets'), { recursive: true }).map((f) => f.split(path.sep).join('/')).filter((f) => !SKIP.test(f) && !/\.min\./.test(f)).sort();
const read = (f) => fs.readFileSync(path.join(root, 'assets', f), 'utf8');
const bare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').trim();

/** Les sélecteurs d'une feuille, ou ceux qu'un script écrit dans une chaîne. */
function selectors(file) {
  const src = read(file);
  if (file.endsWith('.css')) return rules(src).flatMap((r) => splitList(src.slice(r.from, r.to)).map(bare));
  return [...src.matchAll(/(?:^|[`'"}\n;])\s*([.#:\[a-zA-Z*][^`'"{};\n]*(?::(?:is|where)\(|\[class)[^`{};\n]*)\{/g)].flatMap((m) => cut(m[1]).map(bare));
}
/* un sélecteur coupé par un `${…}` au milieu d'un guillemet n'est pas lisible : on le laisse, comme `parsed` plus bas */
function cut(s) { try { return splitList(s); } catch (_) { return []; } }
const last = (sel) => { const c = compounds(sel); return c[c.length - 1].text; };
const parsed = (sel) => { try { compounds(sel); last(sel) && indexed(last(sel)); return true; } catch (_) { return false; } };

const lists = [], classReaders = [], counts = {};
for (const f of files) {
  if (!/\.(css|js)$/.test(f)) continue;
  for (const sel of selectors(f).filter((s) => s && !s.includes('&') && parsed(s))) {
    if (unroll(sel)) lists.push(`assets/${f} : ${sel.slice(0, 120)}`);
    const parts = compounds(sel);
    if (/\[class/.test(parts.slice(0, -1).map((p) => p.text).join(' ')) && !indexed(last(sel))) classReaders.push(`assets/${f} : ${sel.slice(0, 120)}`);
  }
  if (f.endsWith('.css') && !SHADOW.test(f)) { const n = everywhere(read(f)).length; if (n) counts['assets/' + f] = n; }
}
assert.deepEqual(lists, [], 'un sujet en liste est essayé sur chaque élément : node tools/css-cost.mjs --fix <feuille>\n' + lists.join('\n'));
/* Sur téléphone, cinq règles de caisse lisent encore la classe : elles ne valent que sous 900 px. */
const KNOWN = /^assets\/(caisse-phone|pos-mobile)\.css : /;
assert.deepEqual(classReaders.filter((s) => !KNOWN.test(s)), [], 'une règle qui lit l\'attribut class au-dessus d\'une cible sans nom refait tout le style à chaque changement de classe');
assert.ok(classReaders.length <= 5, classReaders.length + ' règles de caisse lisent la classe (5 au plus) :\n' + classReaders.join('\n'));

const pinFile = path.join(root, 'tools/css-cost-baseline.json');
const pins = JSON.parse(fs.readFileSync(pinFile, 'utf8')).everywhere;
const over = Object.entries(counts).filter(([f, n]) => n > (pins[f] || 0)).map(([f, n]) => `${f} : ${n} (au plus ${pins[f] || 0})\n    ` + everywhere(fs.readFileSync(path.join(root, f), 'utf8')).map((s) => s.slice(0, 110)).join('\n    '));
if (process.env.KIWI_UPDATE_CSS_COST === '1') {
  const next = Object.fromEntries(Object.entries(counts).map(([f, n]) => [f, Math.min(n, pins[f] ?? n)]).sort());
  fs.writeFileSync(pinFile, JSON.stringify({ about: 'Sélecteurs essayés sur chaque élément, par feuille (tools/css-cost-test.mjs). Un compte ne fait que baisser.', everywhere: next }, null, 1) + '\n');
} else assert.deepEqual(over, [], 'plus de règles essayées sur chaque élément qu\'avant :\n' + over.join('\n'));

/* La liste des pages de design-vexel-subpages.css remplace `[class*=" page-"]` : elle est complète. */
const shells = new Set(files.filter((f) => f.endsWith('.js')).flatMap((f) => [...read(f).matchAll(/pageShell\??\.?\('([a-z-]+)'\)/g)].map((m) => 'page-' + m[1])));
const listed = selectors('design-vexel-subpages.css').map((s) => /\[data-vexel-mode="dark"\]:is\(([^)]*\.page-[^)]*)\)/.exec(s)).filter(Boolean).map((m) => splitList(m[1]).map((x) => bare(x).slice(1)).sort());
assert.ok(shells.size >= 5 && listed.length >= 3, 'les pages du tableau de bord et leurs règles sombres sont trouvées');
for (const l of listed) assert.deepEqual(l, [...shells].sort(), 'chaque page ouverte par pageShell() est dans la liste des règles sombres');

console.log(`✓ aucune liste en sujet dans ${files.length} fichiers · ${Object.values(counts).reduce((a, b) => a + b, 0)} sélecteurs essayés partout, aucun de plus · ${shells.size} pages dans la liste sombre`);
