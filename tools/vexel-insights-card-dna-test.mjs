#!/usr/bin/env node
/* Garde : la carte Kiwi Insights (.vexel-insights-row) partage l'ADN de carte
 * Vexel (Layer G) avec ses voisines — même coquille, même survol, même marge,
 * même en-tête. Elle était la seule carte de l'accueil hors de ces listes, en
 * clair comme en sombre (2026-08-21). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readStylesheet } from './stylesheet-source.cjs';
import { blocks as rulesOf } from './css-cost.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const css = readStylesheet('assets/design-vexel.css');

/* Les listes de Layer G se reconnaissent à la présence conjointe du mix et des
 * cartes oppo ; on isole le bloc qui déclare la coquille et celui du survol. */
const SKIN = 'body.design-vexel[data-vexel-mode] ';
const rules = rulesOf(css).filter((b) => b.list.every((s) => s.startsWith(SKIN))).map((b) => ({ all: b.list, list: b.list.join(', '), body: b.body }));
const blocks = rules.filter((b) => /\.vexel-bottom-row > \[data-mix-block\]/.test(b.list) && /\.oppo-card/.test(b.list))
  .map((b) => ({ ...b, hover: b.all.every((s) => s.endsWith(':hover')) })).filter((b) => b.hover || !b.all.some((s) => s.endsWith(':hover')));
const shells = blocks.filter((b) => !b.hover && /var\(--vx-card-shadow\)/.test(b.body));
const hovers = blocks.filter((b) => b.hover && /var\(--vx-card-shadow-hover\)/.test(b.body));
assert.ok(shells.length >= 2, 'les recettes de coquille de carte sont trouvées (' + shells.length + ')');
assert.ok(hovers.length >= 1, 'la liste de survol est trouvée');
shells.forEach((b, i) => assert.ok(/\.vexel-insights-row/.test(b.list), 'Insights est dans la coquille n°' + (i + 1) + ' (surface, bord, rayon, ombre)'));
hovers.forEach((b, i) => assert.ok(/\.vexel-insights-row/.test(b.list), 'Insights est dans la liste de survol n°' + (i + 1)));
assert.ok(/body\.design-vexel\[data-vexel-mode\] \.vexel-insights-row \{[^}]*padding: 18px 20px;/.test(css), 'Insights prend la marge de la paire compacte (18px 20px)');
assert.ok(/\[data-vexel-mode\] \.vexel-bottom-row > \[data-mix-block\] \{[^}]*padding: 18px 20px;/.test(css), 'la paire compacte est bien à 18px 20px (sinon réaligner Insights)');
assert.ok(/\[data-vexel-mode\] \.vexel-insights-row \.hai-title \{[^}]*font-size: 17px;[^}]*font-weight: 600;/.test(css), 'titre Insights au gabarit des titres de carte (17/600)');
assert.ok(/\[data-vexel-mode\] \.vexel-insights-row \.hai-eyebrow \{[^}]*color: var\(--n-500\);[^}]*text-transform: uppercase;/.test(css), 'étiquette Insights en petites capitales neutres comme les cartes du rail');
/* Les deux moitiés de l'ADN (clair ET sombre) doivent définir les jetons que la coquille consomme. */
for (const mode of ['light', 'dark']) {
  const m = css.match(new RegExp('body\\.design-vexel\\[data-vexel-mode="' + mode + '"\\] \\{([\\s\\S]*?)\\}'));
  assert.ok(m && /--vx-card-bg:/.test(m[1]) && /--vx-card-shadow:/.test(m[1]) && /--vx-card-pad:/.test(m[1]), 'jetons de carte définis en mode ' + mode);
}
/* Lumière de bord (Tier 1) : les trois règles du halo suivi par le curseur
 * (position/isolation, sprite ::after, :hover::after) et la liste CARDS de
 * vexel-neon.js qui écrit --vx-x/--vx-y doivent toutes nommer la carte — les
 * voisines s'allument en vert au survol, Insights doit faire pareil. */
const glowLists = rules.filter((b) => b.all.every((s) => s.startsWith(SKIN + '.dash-standard ')))
  .map((b) => ['', b.list, (/(:hover)?(::after)?$/.exec(b.all[0]) || [''])[0]])
  .filter((m) => /\.vexel-goals-card/.test(m[1]) && /\.vexel-rail-card/.test(m[1]) && /\.vexel-bottom-row \.block/.test(m[1]));
assert.equal(glowLists.length, 3, 'les trois listes Tier 1 du halo sont trouvées (' + glowLists.length + ')');
glowLists.forEach((m) => assert.ok(/\.vexel-insights-row/.test(m[1]), 'Insights est dans la liste Tier 1 « ' + (m[2] || 'base') + ' »'));
const neon = readFileSync(path.join(ROOT, 'assets/vexel-neon.js'), 'utf8');
const cards = (neon.match(/var CARDS = \[([\s\S]*?)\]\.join/) || [])[1] || '';
assert.ok(/'\.vexel-insights-row'/.test(cards), 'vexel-neon.js suit le curseur sur la carte Insights');
console.log('vexel-insights-card-dna-test: ' + (12 + shells.length + hovers.length) + ' contrôles OK');
