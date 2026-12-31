/* A move proof over production bodies, plus execution of the actual table factories. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import reconstructed from './pages-tables-test-source.cjs';
import sinceTemplate from './since-template.cjs';
const read = file => fs.readFileSync(file, 'utf8');
/* Le gabarit de page (18 déc. 2026) a réécrit le cadre du plan de salle : la preuve relit
 * le code d'avant, morceau par morceau (tools/fixtures/since-template.json). */
const was = file => sinceTemplate.undo(file, read(file));
const map = JSON.parse(read('tools/fixtures/pages/tables.json'));
const original = gunzipSync(fs.readFileSync('tools/fixtures/pages/original.js.gz')).toString();
assert.equal(createHash('sha256').update(original).digest('hex'), map.originalSha);
const boundary = original.indexOf('/* First-use sections.');
/* Deliberate changes since the move, put back before the byte comparison
 * (24 Nov, 90778caf5): a new table takes the lowest free number. tables-number
 * behaviour is held by the plan de salle suites. */
const SINCE_MOVE = [
  /* 10 Dec 2026, CodeRabbit #109: a staff id is escaped in the server picker's <option value>. */
  ['.map(s => `<option value="${pdsEsc(s.id)}" ${s.id===assigned[slot]', '.map(s => `<option value="${s.id}" ${s.id===assigned[slot]'],
  ['/* The lowest number nobody uses. Counting up from the highest one made an\n   owner who cleared the starter tables (1 to 17, spread over the salle and\n   the terrasse) start their own plan at 18; a hole a deleted table left is\n   filled first, and two tables never share a number. */',
   '/* The next number nobody uses yet: highest numeric + 1, skipping taken ones. */'],
  ['  let n = 1;\n', '  let n = state.tables.reduce((m, t) => Math.max(m, parseInt(t.num, 10) || 0), 0) + 1;\n'],
  /* 25 Nov (d667fb7c5 and the plan de salle passes that day): table number and chips stay upright when the table turns, the bill chip sits under the table, and from 1101 to 1600 px the plan takes the width. */
  ["  const numDisp = /^\\d$/.test(String(t.num)) ? '0' + t.num : t.num;\n  const upSide = Math.abs(Math.round((t.rot || 0) / 90)) % 2 === 1;   // à 90° ou 270°, la couche droite échange largeur et hauteur\n",
   "  const numDisp = /^\\d$/.test(String(t.num)) ? '0' + t.num : t.num;\n"],
  ["      </svg>\n      <div class=\"pds-tbl-up\" style=\"width:${upSide ? g.h + P*2 : g.w + P*2}px; height:${upSide ? g.w + P*2 : g.h + P*2}px; transform:translate(-50%, -50%) rotate(${-(t.rot || 0)}deg);\">\n",
   "      </svg>\n"],
  ["      ${billChip}\n      </div>\n",
   "      ${billChip}\n"],
  /* 6 Dec (r22 floor#B0): the wizard watches its save and says « Plan non enregistré » with « Réessayer » when the device refuses it. */
  ["          /* r22 floor#B0 · pdsWriteLocal (tables-drawing.js, held byte for byte\n             by the move proof) swallows a refused device write, and this call\n             site swallowed the rest: « Plan composé » was announced for a plan\n             that was not on this device. The save is watched, and a refused one\n             says so with « Réessayer » instead of the success. */\n          const saveNow = () => {\n            const S = typeof Storage !== 'undefined' && Storage.prototype, set = S && S.setItem;\n            let refused = false;\n            if (set) S.setItem = function () { try { return set.apply(this, arguments); } catch (e) { refused = true; throw e; } };\n            try { pdsSave(state); } catch (_) { refused = true; } finally { if (set) S.setItem = set; }\n            return !refused;\n          };\n          const unsaved = { fr: ['Plan non enregistré sur cet appareil', 'Le stockage a refusé l’écriture. Le plan reste à l’écran : réessayez avant de quitter.', 'Réessayer'], en: ['Plan not saved on this device', 'Storage refused the write. The plan stays on screen: try again before leaving.', 'Try again'], ar: ['لم يُحفظ المخطط على هذا الجهاز', 'رفض التخزين الحفظ. يبقى المخطط على الشاشة: أعد المحاولة قبل المغادرة.', 'أعد المحاولة'] };\n          const done = () => toast(T.wizDone(p.covers), {\n            type: 'success',\n            desc: p.shortfall ? T.wizShort(p.shortfall, p.requested) : T.wizDoneDesc(p.tableCount, p.aisle),\n          });\n          const refusedToast = () => {\n            const w = unsaved[trLang()] || unsaved.fr;\n            toast(w[0], { type: 'danger', desc: w[1], duration: 600000, force: true, action: { label: w[2], onClick: () => { if (saveNow()) done(); else refusedToast(); } } });\n          };\n          const saved = saveNow();\n",
   "          try { pdsSave(state); } catch (_) {}\n"],
  ["            if (saved) done(); else refusedToast();\n",
   "            toast(T.wizDone(p.covers), {\n              type: 'success',\n              desc: p.shortfall ? T.wizShort(p.shortfall, p.requested) : T.wizDoneDesc(p.tableCount, p.aisle),\n            });\n"],
  ];
/* The same day's tables-data.js changes (upright chips, bill chip under the table, 1101 to 1600 px layout). */
const DATA_SINCE_MOVE = [
  ["  }\n  /* Le numéro et les pastilles restent droits (25 nov. 2026, Browse 1er étage : 9 tables sur 11 à 270°, numéros couchés) : seuls la table et ses chaises tournent. */\n  .pds-tbl-up { position:absolute; left:50%; top:50%; pointer-events:none; }\n",
   "  }\n"],
  ["    background:var(--atlas); color:#F7F5F0; font:600 10px/1 var(--font-ui, 'Inter Tight'), system-ui; font-variant-numeric:tabular-nums; }\n  .pds-bill-chip { position:absolute; bottom:calc(var(--pad, 0px) - 24px); left:50%; transform:translateX(-50%); /* sous la table : en haut, « 26 min » le recouvrait */\n",
   "    background:var(--atlas); color:#F7F5F0; font:600 10px/1 var(--font-ui, 'Inter Tight'), system-ui; font-variant-numeric:tabular-nums; }\n  .pds-bill-chip { position:absolute; top:calc(var(--pad, 0px) - 24px); right:calc(var(--pad, 0px) - 6px);\n"],
  ["  @media (max-width: 1100px) { .pds-page .pds-stage-grid { grid-template-columns:220px minmax(0, 1fr); } }\n  /* Le plan d'abord (propriétaire, 25 nov. 2026, Browse : une salle de 20 m sur 610 px) : jusqu'à 1600 px, « En ce moment » et la sélection passent sous le plan, côte à côte, et le plan prend leur largeur. */\n  @media (min-width: 1101px) and (max-width: 1600px) { .pds-page .pds-stage-grid { grid-template-columns:232px minmax(0, 1fr); } .pds-page .pds-rail { grid-row:span 2; }\n    .pds-page .pds-inspector { grid-column:2; position:static; max-height:none; min-height:0; overflow:visible; padding-right:0; display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); align-items:start; } }\n",
   "  @media (max-width: 1100px) { .pds-page .pds-stage-grid { grid-template-columns:220px minmax(0, 1fr); } }\n"],
  ];
const undoData = src => DATA_SINCE_MOVE.reduce((acc, [now, then]) => { assert.equal(acc.split(now).length, 2, 'one deliberate data change: ' + now.slice(0, 40)); return acc.replace(now, () => then); }, src);
function asMovedSource(src, withData = true) {
  let out = (withData ? DATA_SINCE_MOVE : []).concat(SINCE_MOVE).reduce((acc, [now, then]) => { assert.equal(acc.split(now).length, 2, 'one deliberate change: ' + now.slice(0, 40)); return acc.replace(now, () => then); }, src);
  /* « Ajouter une table » (case 'add-table') took pdsNextNum too; the wizard already did, and its copy comes first. */
  const addNow = '      const num = pdsNextNum(state);\n      const newT = {', addThen = '      const num = String(state.tables.length + 1);\n      const newT = {';
  assert.equal(out.split(addNow).length, 3, 'the wizard and « Ajouter une table » both take pdsNextNum');
  const at = out.lastIndexOf(addNow);
  return out.slice(0, at) + addThen + out.slice(at + addNow.length);
}
const asMoved = asMovedSource(reconstructed(undefined, sinceTemplate.undo));
/* le numéro de version d'un fichier qu'on demande n'est pas du code : il monte chaque fois que ce fichier change */
const unstamped = (src) => src.replace(/(tag\.src = 'assets\/price-lists\.js\?v=)\d+'/, "$1N'");
assert.equal(unstamped(asMoved.slice(0, asMoved.indexOf('/* First-use sections.'))), unstamped(original.slice(0, boundary)), 'all original table/menu/KDS bodies rebuild byte for byte');
const tableBody = original.slice(map.begin + map.pre.length, map.end);
let expected = tableBody;
for (const f of [...map.fragments].sort((a,b) => b.start - a.start)) expected = expected.slice(0,f.start) + f.replacement + expected.slice(f.end);
assert.equal(asMovedSource(reconstructed.tableOwnerSource(undefined, sinceTemplate.undo), false), map.prefix + map.binding + expected + map.suffix);
for (const [file,prefix,suffix] of [
  ['assets/pages/tables-data.js',map.dataPrefix,map.dataSuffix],
  ['assets/pages/tables-drawing.js',map.drawingPrefix,map.drawingSuffix],
]) assert.equal(file === 'assets/pages/tables-data.js' ? undoData(was(file)) : was(file),prefix + map.fragments.filter(f => f.file === file).map(f => tableBody.slice(f.start,f.end)).join('\n\n') + suffix, file + ': exact original bodies');
// The extracted factory must never snapshot a reassignable owner binding.
const require = (await import('node:module')).createRequire(import.meta.url);
const ts = require('../app/node_modules/typescript');
const ast = ts.createSourceFile('tables.js', read('assets/pages/tables.js'), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
let owner;
function findOwner(n) { if (!owner && ts.isFunctionExpression(n)) owner = n.body; ts.forEachChild(n, findOwner); }
findOwner(ast);
const mutable = new Set();
for (const st of owner.statements) if (ts.isVariableStatement(st) && !(st.declarationList.flags & ts.NodeFlags.Const)) {
  for (const d of st.declarationList.declarations) if (ts.isIdentifier(d.name)) mutable.add(d.name.text);
}
const dependencies = read('assets/pages/tables-drawing.js').match(/const \{ ([^}]+) \} = scope/)[1].split(', ');
for (const name of dependencies) assert.ok(!mutable.has(name), name + ': no snapshot of mutable table state');
const operations = read('assets/pages/tables-operations.js');
const operationDependencies = operations.match(/const \{ ([^}]+) \} = scope/)[1].split(', ');
for (const name of operationDependencies) assert.ok(!mutable.has(name), name + ': no snapshot of mutable operations state');
for (const file of ['assets/pages/tables.js','assets/pages/tables-data.js','assets/pages/tables-drawing.js','assets/pages/tables-operations.js']) assert.ok(read(file).split('\n').length - 1 <= 3000, file + ': below 3000 lines');
for (const file of ['assets/pages/tables.js','assets/pages/tables-data.js','assets/pages/tables-drawing.js']) {
  assert.ok(require('./stamps.js').scan().get(file).sites.some(site => site.kind === 'lazy'), file + ': discoverable by stamp tooling');
}
const noop = () => {};
const window = { Kiwi: { handlers: {}, drawer:noop, fullpage:noop, modal:noop, toast:noop, menu:noop, confetti:noop }, addEventListener:noop };
const context = vm.createContext({ window, document: { documentElement:{dataset:{},lang:'fr'}, addEventListener:noop }, localStorage:{removeItem:noop,getItem:()=>null}, setTimeout:noop, setInterval:noop, clearInterval:noop, clearTimeout:noop, console });
for (const file of ['assets/pages/tables-data.js','assets/pages/tables-drawing.js','assets/pages/tables-operations.js','assets/pages/tables-undo.js','assets/pages/tables.js']) vm.runInContext(read(file),context,{filename:file});
assert.equal(typeof window.Kiwi.handlers['nav-tables'],'function','actual owner registers tables');
const drawing = window.__kiwiPagesTables.drawing(Object.fromEntries(dependencies.map(name => [name, undefined])));
const reworked = [];
for (const f of map.fragments.filter(f => f.file.endsWith('tables-drawing.js'))) {
  const name = f.replacement.match(/^function (\w+)/)[1];
  if (String(drawing[name]) !== tableBody.slice(f.start, f.end)) reworked.push(name);
}
// pdsWriteLocal, 24 Dec 2026: its name-to-slug rule called a function this page never had.
// pdsApplySnap, 31 Dec 2026: an undo keeps what the other screen did (tables-undo.js, floorplan-two-screens-test).
assert.deepEqual(reworked.sort(), ['pdsApplySnap', 'pdsPhoneBody', 'pdsRenderBody', 'pdsWriteLocal'], 'actual extracted function sources unchanged, the two frames of the page template, the slug rule and the undo aside');

assert.equal(window.__kiwiPagesTables.createData({PDS_CANVAS_W:880,PDS_CANVAS_H:540}).PDS_STR.fr.title,'Plan de salle');
const registry = read('assets/pages-pro.js').slice(read('assets/pages-pro.js').indexOf('/* First-use sections.'));
const tags=[],hints=[],handlers={},toasts=[]; // hints: files asked for ahead of their turn, tags: files run
const document={baseURI:'https://kiwi.test/dashboard.html',currentScript:null,createElement:()=>({remove:noop}),head:{appendChild:s=>(s.rel?hints:tags).push(s)}};
vm.runInNewContext(registry,{window:{Kiwi:{handlers,toast:(...a)=>toasts.push(a)}},document,URL});
const stub=handlers['nav-tables'];
const first=stub(),concurrent=stub();
await Promise.resolve(); await Promise.resolve();
assert.equal(tags.length,1,'one prerequisite request for concurrent opens');
assert.match(tags[0].src,/tables-data.js/);
assert.deepEqual(hints.map(h=>h.href.replace(/.*\/|\?.*/g,'')),['tables-drawing.js','tables-operations.js','tables-undo.js','tables.js'],'the other files are asked for at once');
tags[0].onerror(); await Promise.all([first,concurrent]);
assert.equal(toasts.length,2,'each failed open receives the existing error toast');
const self={},args=[{},'arg'];let calls=0;
handlers['nav-tables']=function(){return stub.apply(this,arguments);};
const wrapped=handlers['nav-tables'];
const retry=wrapped.apply(self,args);
await Promise.resolve(); await Promise.resolve();
tags[1].onload();
for(let i=0;i<8 && tags.length<3;i++)await Promise.resolve();
assert.match(tags[2].src,/tables-drawing.js/); tags[2].onload();
for(let i=0;i<8 && tags.length<4;i++)await Promise.resolve();
assert.match(tags[3].src,/tables-operations.js/); tags[3].onload();
for(let i=0;i<8 && tags.length<5;i++)await Promise.resolve();
assert.match(tags[4].src,/tables-undo.js/); tags[4].onload();
for(let i=0;i<8 && tags.length<6;i++)await Promise.resolve();
assert.match(tags[5].src,/tables.js/);
document.currentScript={src:new URL(tags[5].src,document.baseURI).href};
handlers['nav-tables']=function(...received){calls++;assert.equal(this,self);assert.deepEqual(received,args);return 'real';};
document.currentScript=null;
assert.equal(handlers['nav-tables'],wrapped,'late registration retains role/production guards');
tags[5].onload();assert.equal(await retry,'real');assert.equal(calls,1);
assert.equal(wrapped.apply(self,args),'real');assert.equal(tags.length,6,'loaded section reused');
console.log('✓ pages workflow split: exact bodies, actual owner boot, ordered prerequisites, concurrent opens, retry and captured guard parity');
