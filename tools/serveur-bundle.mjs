#!/usr/bin/env node
/* Refait les paquets de l'app serveur depuis leurs fichiers (rework, étape 3).
 *
 *   node tools/serveur-bundle.mjs
 *
 * La page charge assets/serveur/app.js et assets/serveur/service.js, chacun la
 * concaténation exacte de ses fichiers (tools/fixtures/serveur/split.json ›
 * bundles). Après une modification d'un fichier par sujet, lancer ceci, puis
 * node tools/bump-stamp.js sur le paquet changé ; serveur-split-test rougit si
 * un paquet ne suit pas ses fichiers. */
import fs from 'node:fs';
const map = JSON.parse(fs.readFileSync('tools/fixtures/serveur/split.json', 'utf8'));
for (const [bundle, files] of Object.entries(map.bundles)) {
  const next = files.map((f) => fs.readFileSync(f, 'utf8')).join('');
  const changed = !fs.existsSync(bundle) || fs.readFileSync(bundle, 'utf8') !== next;
  if (changed) fs.writeFileSync(bundle, next);
  console.log((changed ? '✓ refait  ' : '  inchangé ') + bundle);
}
