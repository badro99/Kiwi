import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readStylesheet } from './stylesheet-source.cjs';

const css = readStylesheet('assets/design-vexel.css');
const dashboard = fs.readFileSync(new URL('../dashboard.html', import.meta.url), 'utf8');
const sw = fs.readFileSync(new URL('../kiwi-sw.js', import.meta.url), 'utf8');

const baseline = css.match(/body\.design-vexel \.vexel-kpi-baseline\s*\{([^}]+)\}/)?.[1] || '';
const value = css.match(/body\.design-vexel \.vexel-kpi-baseline > \.v\s*\{([^}]+)\}/)?.[1] || '';
const delta = css.match(/body\.design-vexel \.vexel-kpi-delta\s*\{([^}]+)\}/)?.[1] || '';

assert.match(baseline, /display:\s*flex/);
assert.match(baseline, /flex-wrap:\s*wrap/, 'large comparisons must wrap instead of overlaying revenue');
assert.match(value, /flex:\s*0\s+0\s+auto/, 'the financial value must remain indivisible');
assert.match(value, /max-width:\s*100%/, 'the financial value stays bounded by its card');
/* 30 nov. 2026 : la variation se rangeait à côté de la valeur quand elle tenait
   (« 6   −80 % ») et dessous sinon, deux mises en page dans la même bande. Elle
   vit maintenant sur la ligne de légende, sous la valeur, sur chaque tuile. */
const row = css.match(/body\.design-vexel \.vexel-kpi-comparison\s*\{([^}]+)\}/)?.[1] || '';
const layout = fs.readFileSync(new URL('../assets/design-vexel-layout.js', import.meta.url), 'utf8');
assert.doesNotMatch(delta, /margin-inline-start:\s*auto/, 'the change never jumps beside the value when it happens to fit');
assert.match(row, /display:\s*flex/, 'the change and its caption share one line under the value');
assert.match(row, /min-height:/, 'a tile without comparison keeps that line, so the five tiles stay aligned');
assert.match(layout, /row\.appendChild\(source\);\s*row\.appendChild\(caption\);/, 'splitDelta puts the change on the caption line, not beside the value');
assert.match(delta, /white-space:\s*nowrap/, 'the sign, number and percentage unit stay together');
/* Des planchers, pas des épingles — voir sales-day-contrast-test.mjs. */
const skin = +(dashboard.match(/assets\/design-vexel\.css\?v=(\d+)/) || [])[1];
assert.ok(Number.isFinite(skin) && skin >= 2085, `the dashboard loads the corrected skin (v${skin} ≥ v2085)`);
const swCache = +(sw.match(/var CACHE = 'kiwi-app-v(\d+)'/) || [])[1];
assert.ok(Number.isFinite(swCache) && swCache >= 409, `the cache was invalidated (v${swCache} ≥ v409)`);

/* 20 déc. 2026 : on choisissait six indicateurs et la bande n'en montrait que
   cinq. Cinq partout, une ancienne sélection de six est convertie sans perdre une
   tuile visible, et une tuile choisie n'est jamais masquée par la feuille de style. */
const core = fs.readFileSync(new URL('../assets/dateRange.js', import.meta.url), 'utf8');
const picker = fs.readFileSync(new URL('../assets/kpi-picker.js', import.meta.url), 'utf8');
/* Ce que la sélection rend réellement se vérifie dans kpi-five-max-test.mjs, qui exécute le code. */
assert.match(core, /return fitKpiKeys\(\(window\.KiwiVenue\?\.getKpiSpec/, 'the trade defaults are cut to five too');
assert.match(picker, /opts\.max \|\| 5/);
assert.doesNotMatch(css, /\.kpi-m\[data-kpi="?(?:regulars|clients)"?\][^{}]*\{[^}]*display:\s*none/, 'no chosen tile is hidden');
assert.doesNotMatch(core, /(?:les|the) 6 indica|6 indicateurs|6 indicators|6 مؤشرات|الستة/, 'no text still promises six');

console.log('kpi-card-layout-test: 15 controls passed');
