#!/usr/bin/env node
/* Caisse épicerie · les vignettes produit sont des Material Symbols vendorisés
 * (CLAUDE.md §4), plus des dessins au trait faits main.
 *
 * Tenu ici : pos-epicerie.js ne trace plus aucun <path> ni la grille 64×64 de
 * l'ancien dessin ; chaque clé d'art du catalogue et chaque clé que artFor()
 * peut rendre pour un vrai catalogue a son icône dans ICON ; chaque icône
 * nommée existe dans assets/icons/material/ ; la caisse charge le
 * runtime Material qui remplace les <i data-icon>. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, 'assets/pos-epicerie.js'), 'utf8');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

for (const m of src.matchAll(/<svg\b[^>]*>/g)) if (!/viewBox="[^"]*\$\{/.test(m[0])) ok(/viewBox="0 -960 960 960"/.test(m[0]), 'every inline svg is a Material glyph: ' + m[0].slice(0, 60));
ok(!/<path class="(fill|soft|thin)"/.test(src), 'no hand-drawn line-art paths left');
ok(!/viewBox="0 0 64 64"/.test(src), 'the 64×64 line-art grid is gone');

const block = (src.match(/const ICON = \{([\s\S]*?)\};/) || [])[1];
/* No ICON map: block.matchAll below throws, so the suite stops red. */
const ICON = {};
for (const m of block.matchAll(/(\w+)\s*:\s*'([a-z0-9_]+)'/g)) ICON[m[1]] = m[2];

const used = new Set([...src.matchAll(/\bart:\s*'(\w+)'/g)].map((m) => m[1]));
const artFor = (src.match(/const artFor = [\s\S]*?\n  \};/) || [''])[0];
for (const m of artFor.matchAll(/'(\w+)'/g)) used.add(m[1]);
ok(used.size >= 20, `found the art keys (${used.size})`);
for (const k of used) {
  ok(!!ICON[k], `art key "${k}" has a Material icon`);
  ok(fs.existsSync(path.join(ROOT, 'assets/icons/material', ICON[k] + '.svg')), `${ICON[k]}.svg is vendored`);
}

/* Rendu : un placeholder <i data-icon> que le runtime Material remplace. */
const fn = (src.match(/const artSvg = [\s\S]*?;\n/) || [''])[0];
/* No artSvg helper: the runs below fail. */
const artSvg = new Function('ICON', fn + 'return artSvg;')(ICON);
ok(/^<i data-icon="water_drop" class="ep-art"/.test(artSvg('eau')), 'eau → water_drop placeholder');
ok(/data-icon="shopping_basket"/.test(artSvg('inconnu')), 'an unknown key gets the basket');
const html = fs.readFileSync(path.join(ROOT, 'kiwi-caisse.html'), 'utf8');
ok(/<script src="assets\/material-icons\.js\?v=\d+"/.test(html), 'the caisse loads the Material runtime that renders them');

const css = fs.readFileSync(path.join(ROOT, 'assets/pos-epicerie.css'), 'utf8');
ok(!/\.ep-art\s*\{[^}]*stroke-width/.test(css), 'the stroke styling of the old line-art is gone');
ok(/\.ep-art\s*\{[^}]*fill:\s*currentColor/.test(css), '.ep-art is filled with currentColor');

console.log(`✓ epicerie-material-icons · ${n} checks`);
