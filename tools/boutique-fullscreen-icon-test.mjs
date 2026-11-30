#!/usr/bin/env node
/* Caisse boutique · bouton « Plein écran » du rail (assets/pos-boutique.js).
 * Ses deux icônes étaient des tracés dessinés à la main (traits Lucide), hors
 * de la règle « Material Symbols et rien d'autre » (note Fable du 30 nov.
 * 2026). Tenu ici : chaque icône est le tracé vendu tel quel dans
 * assets/icons/material, rempli en currentColor, et l'app native, déjà plein
 * écran, ne montre pas le bouton. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, 'assets/pos-boutique.js'), 'utf8');
const vendored = (name) => fs.readFileSync(path.join(ROOT, 'assets/icons/material', name + '.svg'), 'utf8').match(/ d="([^"]+)"/)[1];
for (const [mode, name] of [['enter', 'fullscreen'], ['exit', 'fullscreen_exit']]) {
  const svg = (src.match(new RegExp(`<svg data-fs="${mode}"[^>]*>[\\s\\S]*?</svg>`)) || [])[0];
  assert.ok(svg, `the ${mode} icon is there`);
  assert.match(svg, /viewBox="0 -960 960 960"/, `${mode}: Material viewBox`);
  assert.match(svg, /fill="currentColor"/, `${mode}: filled, never stroked`);
  assert.doesNotMatch(svg, /stroke=/, `${mode}: no stroke`);
  const d = [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(d, [vendored(name)], `${mode}: the vendored ${name} path, unedited`);
}
assert.match(src, /function setupFullscreenBtn\(\) \{[\s\S]{0,400}kiwi-native[\s\S]{0,500}b\.hidden = true;[^\n]*return;/, 'the native app hides the button (installed app and iPhone too: till-fullscreen-availability-browser-test)');
console.log('✓ boutique fullscreen icon holds');
