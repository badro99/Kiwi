#!/usr/bin/env node
/* Facturation › « Importer » les factures enregistrées sur cet appareil
 * (assets/invoicing.js, actImportLegacy ; serveur functions/api/invoices/_legacy.js).
 *
 * Le serveur met de côté une facture qu'il ne peut pas reprendre telle quelle
 * (taux de TVA hors 0/7/10/14/20, trop de lignes, lignes invalides) et le dit
 * dans `skipped`. L'écran n'en tenait pas compte : il effaçait tout le lot de
 * l'appareil et annonçait seulement le nombre importé. Une facture refusée
 * disparaissait donc sans jamais arriver sur le compte (note Fable du 30 nov.
 * 2026, import historique 7/10). Tenu ici, sur la vraie fonction du fichier :
 *   - les factures importées et celles « déjà importées » quittent l'appareil ;
 *   - celles que le serveur a mises de côté y restent, même identifiant
 *     (normalisé comme le serveur : caractères de contrôle, espaces, 40 car.) ;
 *   - le lot suivant (au-delà de 500) reste aussi ;
 *   - le message dit combien sont restées sur l'appareil, en FR, EN et AR. */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync('assets/invoicing.js', 'utf8');
const a = src.indexOf('  async function actImportLegacy(only) {');
const b = src.indexOf('\n  }\n', a) + 4;
assert.ok(a > 0 && b > a, 'actImportLegacy is found');
const body = src.slice(a, b);
const dict = (lang) => {
  const i = src.indexOf(`legacyDone: '`, lang === 'fr' ? 0 : lang === 'en' ? src.indexOf("legacyDone: '{n} invoices") - 1 : src.indexOf("legacyDone: 'تم"));
  const line = src.slice(src.lastIndexOf('legacyBanner:', i), src.indexOf('\n', i)); // the three lines of the device-import strings
  return Object.fromEntries([...line.matchAll(/(\w+): '([^']*)'/g)].map((m) => [m[1], m[2]]));
};

async function run(lang, stored, reply, only) {
  let saved = JSON.stringify(stored), toasts = [];
  const deps = {
    T: () => dict(lang), legacyDocs: () => JSON.parse(saved || '[]'), venueId: () => 'v1',
    post: async () => reply, lsSet: (k, v) => { saved = v; }, lsDel: () => { saved = null; },
    toast: (m) => toasts.push(m), tpl: (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]),
    refreshAll: async () => {}, paintNotices: () => {}, errText: String, overlay: { querySelector: () => null },
  };
  const fn = new Function(...Object.keys(deps), body + '\nreturn actImportLegacy;')(...Object.values(deps));
  await fn(only);
  return { left: JSON.parse(saved || '[]'), toast: toasts[0] || '' };
}

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const docs = [{ id: 'A1', items: [] }, { id: ' B2\u0007 ', taxRate: 13 }, { id: 'C3', items: [] }, { id: 'D4' }];
const reply = { ok: true, importedCount: 1, imported: [{ legacyRef: '#A1' }],
  skipped: [{ legacyRef: '#B2', reason: 'unsupported-tax-rate' }, { legacyRef: '#C3', reason: 'invalid-lines' }, { legacyRef: '#D4', reason: 'already-imported' }] };

let r = await run('fr', docs, reply);
ok(r.left.map((d) => d.id).join('|') === ' B2\u0007 |C3', 'the two documents set aside stay on the device, the imported and the known ones leave');
ok(/1 factures importées/.test(r.toast) && /2/.test(r.toast.split('·')[1] || ''), 'the message counts the imported and the kept: ' + r.toast);

r = await run('fr', docs, { ok: true, importedCount: 3, imported: [], skipped: [{ legacyRef: '#D4', reason: 'already-imported' }] });
ok(r.left.length === 0, 'nothing set aside: the device copy is cleared as before');
ok(!r.toast.includes('·'), 'and the message is the plain count');

const many = Array.from({ length: 502 }, (_, i) => ({ id: 'X' + i }));
r = await run('fr', many, { ok: true, importedCount: 499, skipped: [{ legacyRef: '#X7', reason: 'too-many-lines' }] });
ok(r.left.map((d) => d.id).join('|') === 'X7|X500|X501', 'the kept one and the next batch stay');

for (const lang of ['en', 'ar']) {
  r = await run(lang, docs, reply);
  ok(r.toast.includes('·') && !/factures|appareil/.test(r.toast), `${lang}: the kept count is said in ${lang}: ${r.toast}`);
}
// Chaque facture restée dit pourquoi (note Fable : « aucune raison par document »).
r = await run('fr', docs, reply);
ok(r.left[0].importSkip === 'unsupported-tax-rate' && r.left[1].importSkip === 'invalid-lines', 'each kept document carries the reason the server gave');
const history = await import('../assets/invoicing/history.js');
const paint = (lang, legacy) => {
  const box = { innerHTML: '' };
  history.paintNotices({ T: () => dict(lang), authBlocked: false, offline: false, esc: (v) => String(v).replace(/[&<>"]/g, (c) => '&#' + c.charCodeAt(0) + ';'),
    legacyDocs: () => legacy, overlay: { querySelector: () => box }, tpl: (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]) }, null, []);
  return box.innerHTML;
};
const held = [{ id: 'F-12', customer: 'Atlas SARL', taxRate: 13, items: [{}], importSkip: 'unsupported-tax-rate' }, { id: 'F-13', items: [{}], importSkip: 'too-many-lines' },
  { id: 'F-14', items: [{}], importSkip: 'invalid-lines' }, { id: 'F-15', items: [], importSkip: 'no-lines' }, { id: 'F-16', items: [{}], importSkip: 'missing-id' }];
for (const lang of ['fr', 'en', 'ar']) {
  const t = dict(lang), html = paint(lang, held);
  ok(/data-inv-legacy-why/.test(html) && (html.match(/<li data-held=/g) || []).length === 5, `${lang}: one line per document set aside`);
  ok(/<li data-held="F-12"><span class="inv-legacy-ref">F-12<\/span><span class="inv-legacy-who">Atlas SARL<\/span>/.test(html) && html.includes('13') && html.includes(t.whyRate.split('{r}')[0].trim()), `${lang}: the VAT line names the invoice, the customer and the rate refused`);
  for (const k of ['whyMany', 'whyLines', 'whyEmpty', 'whyOther', 'legacyFix']) ok(t[k] && html.includes(t[k].replace(/&/g, '&#38;')), `${lang}: ${k} is said`);
  /* Re-notation Fable du 30 nov. : every reason the server gives depends only on the document
     (functions/api/invoices/_legacy.js), so sending the same ones again can only fail again. */
  ok(!html.includes(t.legacyHint) && !/data-inv-act="import-legacy"/.test(html) && html.includes(t.legacyHeld.replace('{n}', '5')), `${lang}: when every document is held, the hint says to redo them, and no retry button promises otherwise`);
}
const mixed = paint('fr', [held[0], { id: 'F-20', items: [{}] }]);
ok(mixed.includes(dict('fr').legacyHint) && mixed.includes(dict('fr').legacyImport) && /inv-btn small primary/.test(mixed) && (mixed.match(/<li data-held=/g) || []).length === 1, 'fr: a fresh document keeps the import hint, and only the held one is listed');
ok(!/data-inv-legacy-why/.test(paint('fr', [{ id: 'F-20', items: [{}] }])), 'fr: nothing held, no list');

/* Re-notation Fable du 30 nov. (7,8 → 10) : chaque facture retenue a sa sortie.
 * Le serveur nomme la ligne illisible ; l'écran la dit, et la ligne propose
 * « Refaire » (composer prérempli), un taux accepté pour une TVA refusée, la
 * suppression de l'appareil après confirmation, et l'export de la liste. */
r = await run('fr', [{ id: 'G1', customer: 'Dar Lina', items: [{ description: 'Tapis', qty: 1, price: 10 }, { description: 'Coussin', qty: 2, price: 'abc' }] }, { id: 'G2', items: [{ description: 'x', qty: 1, price: 1 }] }],
  { ok: true, importedCount: 1, imported: [{ legacyRef: '#G2' }], skipped: [{ legacyRef: '#G1', reason: 'invalid-lines', line: 2, field: 'price' }] });
ok(r.left.length === 1 && r.left[0].importLine === 2 && r.left[0].importField === 'price', 'the line the server names is kept with the document');
for (const lang of ['fr', 'en', 'ar']) {
  const t = dict(lang), html = paint(lang, r.left), want = t.whyLineAt.replace('{n}', '2').replace('{d}', 'Coussin').replace('{f}', t.fieldPrice);
  ok(html.includes(want.replace(/"/g, '&#34;')), `${lang}: the reason names the line, its label and what is unreadable: ${want}`);
}
const old = paint('fr', [{ id: 'G3', items: [{ description: 'Tapis', qty: 1, price: 10 }, { description: 'Natte', qty: 'deux', price: 5 }], importSkip: 'invalid-lines' }]);
ok(old.includes('ligne 2 « Natte » : quantité illisible'), 'a document held before the server named lines is still named, from its own lines');
const rows = paint('fr', held);
ok((rows.match(/data-inv-act="held-redo"/g) || []).length === 5 && (rows.match(/data-inv-act="held-del"/g) || []).length === 5, 'every held row can be redone and deleted');
ok((rows.match(/data-inv-held-rate/g) || []).length === 1 && (rows.match(/data-inv-act="held-rate"/g) || []).length === 1 && /<option value="14">14 %<\/option>/.test(rows), 'only the refused VAT rate offers the accepted rates (20, 14, 10, 7, 0)');
ok(/data-inv-act="held-csv"/.test(rows), 'the held list can be exported');

/* heldAct on a small DOM double: the real module, the real arguments. */
function harness(lang, docs) {
  let saved = JSON.stringify(docs);
  const calls = { composer: [], imports: [], toasts: [], painted: 0, dropped: false };
  const deps = { T: () => dict(lang), esc: (v) => String(v), tpl: (x, o) => x.replace(/\{(\w+)\}/g, (_, k) => o[k]), toast: (m) => calls.toasts.push(m), today: () => '2026-11-30',
    overlay: null, legacyDocs: () => JSON.parse(saved || '[]'), lsSet: (k, v) => { saved = v; }, lsDel: () => { saved = null; calls.dropped = true; }, venueId: () => 'v1',
    paintNotices: () => { calls.painted++; }, renderComposer: (doc, type) => calls.composer.push({ doc, type }), actImportLegacy: async (only) => { calls.imports.push(only); }, csvMoney: (c) => (c / 100).toFixed(2).replace('.', ',') };
  const el = (ref, extra = {}) => { const acts = { innerHTML: '', querySelector: () => ({ focus() {} }) }; const row = { dataset: { held: ref }, querySelector: (q) => q === '.inv-legacy-acts' ? acts : q === '[data-inv-held-rate]' ? { value: extra.rate } : null };
    return { closest: () => row, disabled: false, setAttribute() {}, removeAttribute() {}, acts }; };
  return { deps, calls, el, stored: () => JSON.parse(saved || '[]') };
}
const heldDocs = [{ id: 'F-12', customer: 'Atlas SARL', contact: 'compta@atlas.ma', taxRate: 13, items: [{ description: 'Tapis', qty: 2, price: 450 }], importSkip: 'unsupported-tax-rate' },
  { id: 'F-14', customer: '=HYPERLINK("x")', items: [{ description: 'Tapis', qty: 1, price: 10 }, { description: 'Coussin', qty: 2, price: 'abc' }], importSkip: 'invalid-lines', importLine: 2, importField: 'price' }];
let h = harness('fr', heldDocs);
await history.heldAct(h.deps, h.el('F-14'), ['held-redo']);
const c = h.calls.composer[0];
ok(c && c.type === 'invoice' && c.doc.held === 'F-14' && c.doc.customer.name === '=HYPERLINK("x")' && c.doc.lines.length === 2 && c.doc.lines[0].unitHT === 1000 && c.doc.lines[1].unitHT === 0 && c.doc.lines[1].qty === 2, '« Refaire » opens a new invoice with the customer and both lines, the unreadable price left at 0 to type');
ok(/F-14 reprise/.test(h.calls.toasts[0]) && /ligne 2/.test(h.calls.toasts[0]), 'and says which line to fix: ' + h.calls.toasts[0]);
h = harness('fr', heldDocs);
await history.heldAct(h.deps, h.el('F-12'), ['held-redo']);
ok(h.calls.composer[0].doc.lines[0].vatRate === 20 && h.calls.composer[0].doc.lines[0].unitHT === 45000 && h.calls.composer[0].doc.customer.email === 'compta@atlas.ma', 'a refused rate is not carried into the composer (20 % until the owner picks), the e-mail contact is');
h = harness('fr', heldDocs);
await history.heldAct(h.deps, h.el('F-12', { rate: '14' }), ['held-rate']);
ok(h.calls.imports.length === 1 && h.calls.imports[0].length === 1 && h.calls.imports[0][0].id === 'F-12' && h.calls.imports[0][0].taxRate === 14 && !h.calls.imports[0][0].importSkip, '« Importer à ce taux » sends that one invoice again at the chosen accepted rate');
h = harness('fr', heldDocs);
await history.heldAct(h.deps, h.el('F-12', { rate: '13' }), ['held-rate']);
ok(h.calls.imports.length === 0, 'a rate that is not accepted is never sent');
h = harness('fr', heldDocs);
const e = h.el('F-12');
await history.heldAct(h.deps, e, ['held-del']);
ok(e.acts.innerHTML.includes('Supprimer F-12 de cet appareil') && /held-del-yes/.test(e.acts.innerHTML) && h.stored().length === 2, '« Supprimer » asks first, nothing is removed yet');
await history.heldAct(h.deps, e, ['held-del-yes']);
ok(h.stored().map((d) => d.id).join('|') === 'F-14' && /F-12 supprimée/.test(h.calls.toasts[0]) && h.calls.painted === 1, 'confirmed: only that invoice leaves the device');
await history.heldAct(h.deps, h.el('F-14'), ['held-del-yes']);
ok(h.calls.dropped && h.stored().length === 0, 'the last one clears the device key');
globalThis.document = { createElement: () => ({ click() { globalThis.downloaded = this.download; } }) }; URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => {};
h = harness('fr', heldDocs.concat([{ id: 'F-30', items: [] }]));
const csv = await history.heldAct(h.deps, h.el(null), ['held-csv']), lines = csv.replace(/^﻿/, '').split('\r\n');
ok(lines.length === 3 && /Raison/.test(lines[0]) && lines[1].startsWith('"F-12";"Atlas SARL";') && lines[1].endsWith('"900,00"') && /"'=HYPERLINK/.test(lines[2]) && /ligne 2/.test(lines[2]) && globalThis.downloaded === 'kiwi-factures-a-refaire-2026-11-30.csv', 'the export lists the held invoices only, with reason and total, a formula-like name defused');
ok(history.heldDrop({ legacyDocs: () => heldDocs, lsSet: () => {}, lsDel: () => {}, venueId: () => 'v' }, null, ['F-12']).map((d) => d.id).join() === 'F-14', 'heldDrop removes one invoice by its server key');
/* actImportLegacy(only): sending one held invoice keeps every other one on the device. */
r = await run('fr', [{ id: 'K1', items: [], importSkip: 'unsupported-tax-rate', taxRate: 13 }, { id: 'K2', items: [] }], { ok: true, importedCount: 1, imported: [{ legacyRef: '#K1' }], skipped: [] }, [{ id: 'K1', items: [], taxRate: 14 }]);
ok(r.left.map((d) => d.id).join() === 'K2', 'importing one held invoice at a new rate leaves the others in place');
console.log(`✓ invoice-legacy-kept · ${checks} checks`);
