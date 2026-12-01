#!/usr/bin/env node
/* Tableau de bord · les micro-interactions de l'époque landing sont retirées
 * (Fable, 1er décembre 2026 : « elles se battent avec le langage de
 * mouvement du kit »).
 *
 * Tenu ici : dashboard.html ne charge plus assets/polish.js (boutons
 * magnétiques, cartes qui pivotent, apparitions au défilement, horloge de
 * l'appareil dans le badge LIVE) ; assets/ux.js ne garde que la fenêtre des
 * raccourcis clavier (« ? », G puis une lettre) : plus d'onde au clic, de
 * barre de défilement, de parallaxe, ni de « il y a X secondes » compté
 * depuis l'affichage plutôt que depuis la donnée. brand.html et wallet.html,
 * pages vitrine, gardent polish.js. Le badge LIVE n'affiche plus d'heure
 * écrite en dur. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const dash = read('dashboard.html');
ok(!/<script[^>]+assets\/polish\.js/.test(dash), 'dashboard.html no longer loads polish.js');
ok(/<script[^>]+assets\/ux\.js\?v=\d+/.test(dash), 'dashboard.html still loads ux.js (shortcuts)');
for (const p of ['brand.html', 'wallet.html']) ok(/<script[^>]+assets\/polish\.js/.test(read(p)), `${p} keeps polish.js`);
const badge = (dash.match(/<span class="live-badge">.*?LIVE[^<]*<\/span>/) || [''])[0];
ok(!!badge, 'LIVE badge markup found');
ok(!/\d{1,2}:\d{2}/.test(badge), 'the LIVE badge carries no hard-coded time: ' + badge);

const ux = read('assets/ux.js');
ok(/function initShortcutsOverlay\(/.test(ux), 'ux.js keeps the shortcuts overlay');
for (const gone of ['initRipple', 'initScrollProgress', 'initHeroParallax', 'initMapTooltips', 'initCalculator', 'initSimpleUpdatedLive', 'wrapHeroWords', 'KiwiUX'])
  ok(!ux.includes(gone), `ux.js no longer has ${gone}`);
ok(!/className = 'ripple'/.test(ux), 'no click ripple');

console.log(`✓ legacy-micro-interactions-retired · ${n} checks`);
