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
/* Run the real counters and filter on a small book: each tile's list length equals its figure. */
const counters = src.slice(src.indexOf('function withEmail()'), src.indexOf("/* Un client jamais vu"));
const book = [
  { name: 'Amal', phone: '0600000001', email: 'a@x.ma', consent: true },
  { name: 'Brahim', phone: '0600000002' },
  { name: 'Chama', email: 'c@x.ma' },
  { name: 'Driss' },
];
const run = (has, q = '') => new Function('all', 'state', 'segMatch', 'searchMatch', 'SEG_LBL', 'T', 'hotel', 'window',
  counters + '; return { list: filtered().map(function (c) { return c.name; }), phone: withPhone(), email: withEmail(), ok: contactable() };')(
  book, { seg: 'all', has, q }, () => true, (c, needle) => c.name.includes(needle), () => '', {}, false, {});
const counts = run('');
ok(run('phone').list.length === counts.phone && run('email').list.length === counts.email && run('ok').list.length === counts.ok
  && run('phone').list.join() === 'Amal,Brahim' && run('ok').list.join() === 'Amal', 'run: each tile keeps exactly the fiches its figure counts');
ok(run('').list.length === book.length && run('phone', 'Bra').list.join() === 'Brahim', 'run: no tile keeps every fiche; a tile and the search combine');
ok(run('email').list.join() === 'Amal,Chama', 'run: « avec email » keeps the two fiches with an address');
ok(run('ok').list.join() === 'Amal' && counts.ok === 1, 'run: « contactables » keeps only the fiche that gave consent');
ok(counts.phone === 2 && counts.email === 2, 'run: the tile figures count phones and e-mails');
ok(run('', 'Dri').list.join() === 'Driss' && run('ok', 'Dri').list.length === 0, 'run: the search alone, and a tile that excludes the match, give the honest list');
ok(new Function('all', 'state', 'segMatch', 'searchMatch', 'SEG_LBL', 'T', 'hotel', 'window', counters + '; return filtered().length;')(
  book, { seg: 'vip', has: '', q: '' }, () => false, () => true, () => '', {}, false, {}) === 0, 'run: a segment no fiche belongs to leaves the list empty');
ok(/state\.has = kid === 'total' \|\| state\.has === kid \? '' : kid; rerenderStats\(\); rerenderTable\(\);/.test(src), 'a tile toggles its filter; « clients » or a second tap clears it; the tiles and the table repaint');
ok(/\[data-cd-clear\]'\)\) \{ state\.seg = 'all'; state\.q = ''; state\.has = '';/.test(src), '« effacer » clears the tile filter with the search and the segment');
ok(/csvExport\(filtered\(\), T\)/.test(src), 'the CSV export follows the active filter');
ok(/role="button" tabindex="0" aria-pressed="' \+ on \+ '"/.test(src) && /\(e\.key === 'Enter' \|\| e\.key === ' '\) && e\.target\.closest && e\.target\.closest\('\[data-cd-kpi\]'\)/.test(src), 'each tile is a keyboard button with aria-pressed');
const sel = /body \.cd \.cd-kpis \.cd-kpi\.cd-stat\.on\{([^}]*)\}/.exec(src);
ok(sel && /outline:2px solid var\(--atlas\)/.test(sel[1]) && !/!important/.test(sel[1]), 'the chosen tile is outlined in atlas, outranking Vexel by cascade, no !important');
ok(/function lastCell\(d\) \{ return d == null \? '<span title="' \+ esc\(T\.never\) \+ '" aria-label="' \+ esc\(T\.never\) \+ '">·<\/span>' : T\.ago\(d\); \}/.test(src) && (src.match(/lastCell\(c\.last\)/g) || []).length === 2, 'a client never seen at the till: the dot says « jamais venu » on hover and to a screen reader, in both table layouts');
ok(/never: 'Jamais venu à la caisse'/.test(src) && /never: 'Never seen at the till'/.test(src) && /never: 'لم يأتِ إلى الصندوق بعد'/.test(src), 'FR, EN and AR words for it');
console.log(`clients-kpi-filter: ${n} passed`);
