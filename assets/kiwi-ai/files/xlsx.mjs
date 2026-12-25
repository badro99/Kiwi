/* Kiwi AI · le classeur Excel d'un document : un résumé, puis une feuille par tableau. De vrais nombres, de vraies
 * dates, un filtre sur chaque colonne ; le total du bas suit le filtre. Un ICE ou un téléphone reste du texte. */
import { zip } from './zip.mjs';
import { say } from './words.mjs';

/* Un caractère de contrôle dans le nom d'un article suffit à faire refuser tout le fichier : il part. */
const X = (s) => String(s == null ? '' : s).slice(0, 32000).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export function colName(i) { let s = '', n = i + 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
/* Un jour en nombre Excel : le 30 décembre 1899 vaut zéro. */
const serial = (iso) => Math.round((Date.parse(iso + 'T00:00:00Z') - Date.UTC(1899, 11, 30)) / 864e5), DAY = /^\d{4}-\d{2}-\d{2}$/;

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PKG = 'http://schemas.openxmlformats.org/package/2006';
/* [format, police, fond, bordure, alignement] ; l'ordre est le numéro du style. */
const S = { text: 0, head: 1, int: 2, mad: 3, date: 4, pct: 5, pct2: 6, code: 7, tText: 8, tInt: 9, tMad: 10, title: 11, muted: 12, bold: 13, wrap: 14, dec: 15, bMad: 16, bInt: 17 }, STRONG = { 0: 13, 2: 17, 3: 16, 7: 13 };
const XF = [[0, 0, 0, 0], [0, 2, 2, 0, '<alignment vertical="center" wrapText="1"/>'], [3, 0, 0, 0], [4, 0, 0, 0], [164, 0, 0, 0], [9, 0, 0, 0], [10, 0, 0, 0], [49, 0, 0, 0], [0, 1, 0, 1], [3, 1, 0, 1], [4, 1, 0, 1], [0, 3, 0, 0], [0, 4, 0, 0], [0, 1, 0, 0], [0, 0, 0, 0, '<alignment vertical="top" wrapText="1"/>'], [165, 0, 0, 0], [4, 1, 0, 0], [3, 1, 0, 0]];
const STYLES = HEAD + `<styleSheet xmlns="${NS}"><numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="#,##0.0##"/></numFmts>`
  + '<fonts count="5">' + [[0, 10], [1, 10], [1, 10, 'FFFFFFFF'], [1, 16, 'FF053B2C'], [0, 9, 'FF5D6260']].map(([b, sz, c]) => `<font>${b ? '<b/>' : ''}<sz val="${sz}"/>${c ? `<color rgb="${c}"/>` : ''}<name val="Arial"/><family val="2"/></font>`).join('') + '</fonts>' // Arial : la seule police présente à la fois sur Windows, Mac, iPhone et Android
  + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0B6E4F"/><bgColor indexed="64"/></patternFill></fill></fills>'
  + '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FF0B6E4F"/></top><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
  + `<cellXfs count="${XF.length}">` + XF.map(([n, f, l, b, a]) => `<xf numFmtId="${n}" fontId="${f}" fillId="${l}" borderId="${b}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"${a ? ' applyAlignment="1">' + a + '</xf>' : '/>'}`).join('') + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

const cell = (ref, v, s = 0) => (v == null || v === '' ? (s ? `<c r="${ref}" s="${s}"/>` : '') : typeof v === 'number' ? (Number.isFinite(v) ? `<c r="${ref}" s="${s}"><v>${v}</v></c>` : '') : `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${X(v)}</t></is></c>`);
/* La valeur d'une case et son style, d'après ce que porte la colonne. */
function typed(kind, v) {
  if (v == null || v === '') return [null, 0];
  if (kind === 'date') return DAY.test(v) ? [serial(v), S.date] : [String(v), S.text]; if (kind === 'code') return [String(v), S.code]; if (typeof v !== 'number') return [String(v), S.text];
  return kind === 'mad' ? [v, S.mad] : kind === 'pct' ? [Math.round(v * 100) / 10000, v % 1 ? S.pct2 : S.pct] : [v, v % 1 ? S.dec : S.int];
}
const wide = (n) => Math.min(60, Math.max(9, n + 2)), view = (rtl, frozen) => `<sheetViews><sheetView${rtl ? ' rightToLeft="1"' : ''}${frozen ? '' : ' showGridLines="0"'} workbookViewId="0">${frozen ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ''}</sheetView></sheetViews>`;
const PAGE = '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="ORIENT" fitToWidth="1" fitToHeight="0"/>', page = (land) => PAGE.replace('ORIENT', land ? 'landscape' : 'portrait'), open = `<worksheet xmlns="${NS}" xmlns:r="${REL}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>`;

function tableSheet(t, rtl, w) {
  const C = t.columns, last = t.rows.length + 1, end = colName(C.length - 1), widths = C.map((c, i) => wide(Math.max(c.kind === 'date' ? 10 : Math.min(18, c.label.length), ...t.rows.slice(0, 400).map((r) => (r[i] == null ? 0 : typeof r[i] === 'number' ? r[i].toFixed(2).length + 2 : c.kind === 'date' ? 10 : String(r[i]).length)))));
  let out = `<row r="1" ht="32" customHeight="1">${C.map((c, i) => cell(colName(i) + '1', c.label, S.head)).join('')}</row>`;
  t.rows.forEach((r, n) => { const bold = t.strong && t.strong.includes(String(r[0])); out += `<row r="${n + 2}">${C.map((c, i) => { const [v, s] = typed(c.kind, r[i]); return cell(colName(i) + (n + 2), v, bold ? STRONG[s] ?? s : s); }).join('')}</row>`; });
  /* SOUS.TOTAL : on filtre sur un fournisseur, le total du bas devient le sien. */
  if (t.rows.length > 1 && C.some((c) => c.sum)) out += `<row r="${last + 1}">${C.map((c, i) => { const ref = colName(i) + (last + 1); if (!c.sum) return cell(ref, i ? null : w('total'), S.tText); const a = colName(i), sum = Math.round(t.rows.reduce((x, r) => x + (Number(r[i]) || 0), 0) * 100) / 100; return `<c r="${ref}" s="${c.kind === 'mad' ? S.tMad : S.tInt}"><f>SUBTOTAL(9,${a}2:${a}${last})</f><v>${sum}</v></c>`; }).join('')}</row>`;
  const codes = C.map((c, i) => (c.kind === 'code' && t.rows.length ? `${colName(i)}2:${colName(i)}${last}` : '')).filter(Boolean);
  return HEAD + open + view(rtl, true) + `<cols>${widths.map((x, i) => `<col min="${i + 1}" max="${i + 1}" width="${x}" customWidth="1"/>`).join('')}</cols><sheetData>${out}</sheetData>${t.rows.length ? `<autoFilter ref="A1:${end}${last}"/>` : ''}${page(t.wide || C.length > 6)}${codes.length ? `<ignoredErrors><ignoredError sqref="${codes.join(' ')}" numberStoredAsText="1"/></ignoredErrors>` : ''}</worksheet>`;
}
const NUM = { count: [S.int, S.bInt], '': [S.mad, S.bMad] };
function summary(doc, rtl, w, day) {
  const L = [], put = (a, sa, b, sb) => { const n = L.length + 1; L.push(`<row r="${n}"${sa === S.wrap ? ` ht="${15 * Math.ceil(String(a).length / 82)}" customHeight="1"` : ''}>${cell('A' + n, a, sa)}${b != null ? cell('B' + n, b, sb) : ''}</row>`); }, gap = () => L.push(`<row r="${L.length + 1}" ht="12" customHeight="1"/>`), long = [];
  const me = doc.shop, ids = [['ICE', me.ice], ['IF', me.if], ['RC', me.rc], ['CNSS', me.cnss]].filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(' · ');
  put(me.name, S.title); for (const x of [me.legalName !== me.name ? me.legalName : '', me.address, ids].filter(Boolean)) put(x, S.muted); gap(); put(`${doc.title} · ${doc.period}`, S.bold); if (doc.hero && doc.hero.note) put(doc.hero.note, S.text); gap();
  for (const [k, v, how] of doc.figures) { const [s, b] = NUM[how === 'count' ? 'count' : ''], strong = how === 'total'; put(k, strong ? S.tText : S.text, v, strong ? S.tMad : s === S.int ? s : S.mad); void b; }
  const block = (title, list) => { if (!list.length) return; gap(); put(title, S.bold); for (const t of list) { put(t, S.wrap); long.push(L.length); } }; block(w('check'), doc.alerts || []); block(w('good'), doc.notes || []); gap(); put(w('made', { d: day }), S.muted);
  return HEAD + open + view(rtl, false) + `<cols><col min="1" max="1" width="62" customWidth="1"/><col min="2" max="2" width="20" customWidth="1"/></cols><sheetData>${L.join('')}</sheetData>${long.length ? `<mergeCells count="${long.length}">${long.map((n) => `<mergeCell ref="A${n}:B${n}"/>`).join('')}</mergeCells>` : ''}${page(false)}</worksheet>`;
}

/* day : la date du jour, écrite pour être lue. */
export async function xlsx(doc, day) {
  const w = say(doc.lang), rtl = doc.lang === 'ar', used = new Set(), name = (s) => { const base = String(s).replace(/[\\/?*[\]:']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Feuille'; let n = base, k = 2; while (used.has(n.toLowerCase())) n = base.slice(0, 28) + ' ' + k++; used.add(n.toLowerCase()); return n; };
  const sheets = [{ name: name(w('resume')), xml: summary(doc, rtl, w, day) }, ...doc.tables.map((t) => ({ name: name(t.tab || t.title), xml: tableSheet(t, rtl, w), table: t }))];
  const titles = sheets.map((s, i) => (s.table ? `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${X(s.name)}'!$1:$1</definedName>` : '')).join('');
  return zip([
    { name: '[Content_Types].xml', data: HEAD + `<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>` },
    { name: '_rels/.rels', data: HEAD + `<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="${PKG}/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>` },
    { name: 'docProps/core.xml', data: HEAD + `<cp:coreProperties xmlns:cp="${PKG}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${X(doc.title + ' · ' + doc.period)}</dc:title><dc:creator>${X(doc.shop.name)}</dc:creator><dc:description>Kiwi</dc:description></cp:coreProperties>` },
    { name: 'xl/workbook.xml', data: HEAD + `<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${X(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${titles ? `<definedNames>${titles}</definedNames>` : ''}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: HEAD + `<Relationships xmlns="${PKG}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: STYLES }, ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: s.xml })),
  ]);
}
