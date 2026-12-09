/* Transactions › « Excel · par article » (item 536, assets/report.js).
 *   · une ligne par article vendu, les tickets sans lignes gardent une ligne ;
 *   · les nombres restent des nombres, le total du ticket n'est porté que sur
 *     sa première ligne (la somme de la colonne vaut le total du CSV) ;
 *   · le classeur est écrit par le lecteur/écrivain .xlsx du catalogue et se
 *     relit tel quel ; rien n'est envoyé ;
 *   · le bouton est dans le tiroir Transactions et son action est branchée,
 *     FR · EN · AR. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };

const handlers = {};
const win = { Kiwi: { handlers } };
win.window = win;
const ctx = vm.createContext({ window: win, document: { baseURI: 'https://kiwi.test/', createElement: () => ({}), head: { appendChild() {} }, body: { appendChild() {} } },
  localStorage: { getItem: () => null }, Date, Intl, Math, JSON, Number, String, Array, Object, Blob, URL, setTimeout: () => 1, console });
vm.runInContext(read('assets/report.js'), ctx, { filename: 'assets/report.js' });
const R = win.KiwiReport;
ok(typeof handlers['export-xlsx'] === 'function' && typeof R.downloadTransactionsXlsx === 'function', 'report.js wires the « export-xlsx » action');

const headers = ['Date', 'Heure', 'Type', 'Paiement', 'Référence', 'Libellé', 'Article', 'Quantité', 'Prix unitaire (MAD)', 'Total ligne (MAD)', 'Total ticket (MAD)'];
const t0 = Date.UTC(2026, 10, 30, 12, 5);
const snapshot = { lang: 'fr', copy: { xlsxHeaders: headers }, sourceRows: [
  { ts: t0 + 60000, amount: -20, kind: 'refund', method: 'cash', ref: 'R-2', lines: [{ name: 'Thé', qty: 1, price: 20, total: 20 }] },
  { ts: t0, amount: 95.5, method: 'card', ref: 'T-1', label: 'Table 4', lines: [{ name: 'Tajine', qty: 1, price: 70, total: 70 }, { name: 'Jus « orange »', qty: 3, price: 8.5 }] },
  { ts: t0 + 120000, amount: 12, method: 'cash', ref: 'T-3' },
] };
const rows = R._xlsxRows(snapshot);
ok(rows[0].join('|') === headers.join('|'), 'the first row is the header, in the owner language');
ok(rows.length === 1 + 2 + 1 + 1, 'one row per article; a ticket without lines keeps one row');
ok(rows[1][4] === 'T-1' && rows[1][6] === 'Tajine' && rows[2][6] === 'Jus « orange »', 'tickets in time order, articles in ticket order');
ok(rows[2][7] === 3 && rows[2][8] === 8.5 && rows[2][9] === 25.5, 'quantity, unit price and line total are numbers (a line without total is price × qty)');
ok(rows[1][10] === 95.5 && rows[2][10] === '', 'the ticket total sits on its first row only');
ok(rows[3][2] === 'Remboursement' && rows[3][10] === -20, 'a refund keeps its sign and says so');
ok(rows[4][6] === '' && rows[4][10] === 12, 'a ticket without lines: one row with its total');
const sum = rows.slice(1).reduce((s, r) => s + (typeof r[10] === 'number' ? r[10] : 0), 0);
ok(Math.abs(sum - (95.5 - 20 + 12)) < 1e-9, 'summing the ticket column gives the CSV total');

/* round trip through the catalogue's own writer and reader */
const x = { globalThis: {} };
vm.runInNewContext(read('assets/pages-pro/catalog-bulk/xlsx.js'), { globalThis: x.globalThis, TextEncoder, TextDecoder, DecompressionStream, Response, Uint8Array, DataView, Math, String, Number, Array, Object, Promise, Error, Set, Map, Blob, ReadableStream });
const X = x.globalThis.KiwiXlsx;
const back = await X.read(X.write(rows, { sheet: 'Ventes' }));
ok(back.rows.length === rows.length && back.rows[2][6] === 'Jus « orange »' && back.rows[2][9] === 25.5 && back.rows[3][10] === -20, 'the workbook reads back with the same cells, numbers as numbers');

const src = read('assets/report.js');
/* The button itself runs: an empty period, then a period with a sale. */
{
  const toasts = [], made = [];
  let lang = 'fr';
  win.Kiwi.toast = (title, opt) => toasts.push({ title, desc: opt && opt.desc, type: opt && opt.type });
  win.KiwiI18n = { getLang: () => lang };
  win.KiwiEnv = { isReal: () => true };
  win.KiwiDateRange = { getDateRange: () => 'semaine', bounds: () => [t0 - 3600000, t0 + 3600000] };
  win.KiwiSales = { list: () => [] };
  ctx.document.createElement = (tag) => { const el = { tag, clicked: 0, click() { this.clicked++; }, remove() {} }; made.push(el); return el; };
  const empty = {};
  for (const l of ['fr', 'en', 'ar']) {
    lang = l;
    const res = await R.downloadTransactionsXlsx();
    empty[l] = res === false && toasts.at(-1).type === 'info' ? toasts.at(-1).title : null;
  }
  ok(empty.fr === 'Aucune vente enregistrée sur la période, rien à exporter' && /^No recorded sales/.test(empty.en) && /[\u0600-\u06FF]/.test(empty.ar) && made.length === 0,
    'no sale in the period: it says so in the owner language, loads nothing and downloads no empty sheet');
  lang = 'fr';
  win.KiwiSales = { list: () => [{ ts: t0, amount: 95.5, method: 'card', ref: 'T-1', lines: [{ name: 'Tajine', qty: 1, price: 70, total: 70 }] }] };
  win.KiwiXlsx = X;
  await R.downloadTransactionsXlsx();
  const link = made.find((el) => el.tag === 'a');
  ok(link && link.clicked === 1 && /^kiwi-ventes-\d{4}-\d{2}-\d{2}\.xlsx$/.test(link.download) && toasts.at(-1).title === 'Fichier Excel téléchargé' && toasts.at(-1).desc === link.download,
    'with a sale it downloads kiwi-ventes-<date>.xlsx and names the file');
}
ok(/new URL\('assets\/pages-pro\/catalog-bulk\/xlsx\.js\?v=(\d+)'/.test(src) && read('assets/pages-pro.js').includes('catalog-bulk/xlsx.js?v=' + /xlsx\.js\?v=(\d+)/.exec(src)[1]), 'it loads the same xlsx.js stamp the catalogue uses');
ok(!/fetch\(|sendBeacon|XMLHttpRequest/.test(src.slice(src.indexOf('function txMeta'), src.indexOf('window.KiwiReport = {'))), 'nothing is sent');
const pages = read('assets/pages.js');
ok(/data-action="export-xlsx">\$\{T\.transactionsXlsx\}<\/button>/.test(pages) && (pages.match(/transactionsXlsx: "/g) || []).length === 3, 'the Transactions drawer has the button, FR · EN · AR');
ok(['fr', 'en', 'ar'].every((l) => /xlsxHeaders: \[/.test(src)) && (src.match(/xlsxHeaders: \[/g) || []).length === 3 && !/—/.test(src), 'headers in the three languages; no em dash');
console.log(`sales-xlsx-export: ${n} passed`);
