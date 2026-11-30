#!/usr/bin/env node
/* Tableau de bord › carte « Vos heures creuses » sous la carte de chaleur
 * (assets/daterange/hero.js, renderHeatmapAi).
 *
 * Pour un vrai commerçant, la ligne calculée n'a pas d'action (cta: '') ; le
 * lien restait pourtant affiché, vide : un lien sans nom que le clavier et le
 * lecteur d'écran atteignent, qui menait au toast « Combo Glovo · bientôt
 * disponible » (note Fable du 30 nov. 2026, 6/10). Tenu ici, sur la vraie
 * fonction du fichier :
 *   - ligne sans action : le lien est caché, texte vide ;
 *   - ligne avec action : le lien est montré avec son texte ;
 *   - pas de ligne : le message d'attente, lien caché (inchangé). */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync('assets/daterange/hero.js', 'utf8');
const a = src.indexOf('function renderHeatmapAi() {');
const b = src.indexOf('function renderGoal()', a);
assert.ok(a > 0 && b > a, 'renderHeatmapAi is found');
const body = src.slice(a, b);

const el = () => ({ textContent: 'old', hidden: false, style: { display: '' }, dataset: {} });
function run(rec) {
  const dom = { '.hh-ai-title': el(), '.hh-ai-obs': el(), '.hh-ai-cta': el() };
  const __state = { ownData: () => true, buildRealHeatmapRec: () => rec, getLang: () => 'fr' };
  const document = { querySelector: (s) => dom[s] || null };
  new Function('__state', 'document', 'window', body + '\nrenderHeatmapAi();')(__state, document, {});
  return dom['.hh-ai-cta'];
}
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };

let cta = run({ title: 'Votre pic : 13h', obs: '1 200 MAD à 13h', cta: '' });
ok(cta.hidden === true && cta.style.display === 'none', 'a computed line with no action hides the link');
ok(cta.textContent === '', 'and leaves it without text');

cta = run({ title: 'Creux à 16h', obs: '…', cta: '→ Lancer la campagne WhatsApp' });
ok(cta.hidden === false && cta.style.display === '', 'a line with an action shows the link');
ok(cta.textContent === '→ Lancer la campagne WhatsApp', 'with its text');

cta = run(null);
ok(cta.hidden === true && cta.textContent === '', 'no line at all: the waiting message, link hidden');
console.log(`✓ heatmap-hint-cta · ${checks} checks`);
