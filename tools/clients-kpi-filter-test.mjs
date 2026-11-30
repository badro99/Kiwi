/* Carnet clients › les quatre tuiles filtrent la liste (assets/clients-directory.js).
 *   · « avec téléphone », « avec email », « contactables » ne gardent que ces
 *     fiches ; « clients » remet tout ; un second appui sur la tuile active
 *     l'enlève ; « effacer » l'enlève aussi ;
 *   · l'export CSV suit le filtre (il lit filtered()) : exporter les seules
 *     fiches qui ont donné leur accord tient en un geste ;
 *   · chaque tuile est un bouton (role, aria-pressed, Entrée et Espace) ;
 *   · l'état choisi se voit sous le skin Vexel, qui force bordure, fond et ombre
 *     en !important : un contour, gagné par la cascade, sans !important. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(root, 'assets/clients-directory.js'), 'utf8');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };

const filtered = src.slice(src.indexOf('function filtered()'), src.indexOf('function initials('));
ok(/state\.has === 'phone' && !c\.phone/.test(filtered) && /state\.has === 'email' && !c\.email/.test(filtered) && /state\.has === 'ok' && !c\.consent/.test(filtered), 'filtered() keeps only the fiches the chosen tile counts (phone, email, consent)');
ok(/withPhone\(\) \{ return all\.filter\(function \(c\) \{ return c\.phone;/.test(src) && /contactable\(\) \{ return all\.filter\(function \(c\) \{ return c\.consent;/.test(src), 'the filter uses the same test as the tile count, so the list length equals the figure');
ok(/state\.has = kid === 'total' \|\| state\.has === kid \? '' : kid; rerenderStats\(\); rerenderTable\(\);/.test(src), 'a tile toggles its filter; « clients » or a second tap clears it; the tiles and the table repaint');
ok(/\[data-cd-clear\]'\)\) \{ state\.seg = 'all'; state\.q = ''; state\.has = '';/.test(src), '« effacer » clears the tile filter with the search and the segment');
ok(/csvExport\(filtered\(\), T\)/.test(src), 'the CSV export follows the active filter');
ok(/role="button" tabindex="0" aria-pressed="' \+ on \+ '"/.test(src) && /\(e\.key === 'Enter' \|\| e\.key === ' '\) && e\.target\.closest && e\.target\.closest\('\[data-cd-kpi\]'\)/.test(src), 'each tile is a keyboard button with aria-pressed');
const sel = /body \.cd \.cd-kpis \.cd-kpi\.cd-stat\.on\{([^}]*)\}/.exec(src);
ok(sel && /outline:2px solid var\(--atlas\)/.test(sel[1]) && !/!important/.test(sel[1]), 'the chosen tile is outlined in atlas, outranking Vexel by cascade, no !important');
ok(/function lastCell\(d\) \{ return d == null \? '<span title="' \+ esc\(T\.never\) \+ '" aria-label="' \+ esc\(T\.never\) \+ '">·<\/span>' : T\.ago\(d\); \}/.test(src) && (src.match(/lastCell\(c\.last\)/g) || []).length === 2, 'a client never seen at the till: the dot says « jamais venu » on hover and to a screen reader, in both table layouts');
ok(/never: 'Jamais venu à la caisse'/.test(src) && /never: 'Never seen at the till'/.test(src) && /never: 'لم يأتِ إلى الصندوق بعد'/.test(src), 'FR, EN and AR words for it');
console.log(`clients-kpi-filter: ${n} passed`);
