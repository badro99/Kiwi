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
const a = src.indexOf('  async function actImportLegacy() {');
const b = src.indexOf('\n  }\n', a) + 4;
assert.ok(a > 0 && b > a, 'actImportLegacy is found');
const body = src.slice(a, b);
const dict = (lang) => {
  const i = src.indexOf(`legacyDone: '`, lang === 'fr' ? 0 : lang === 'en' ? src.indexOf("legacyDone: '{n} invoices") - 1 : src.indexOf("legacyDone: 'تم"));
  const line = src.slice(src.lastIndexOf('legacyBanner:', i), src.indexOf('\n', i)); // the three lines of the device-import strings
  return Object.fromEntries([...line.matchAll(/(\w+): '([^']*)'/g)].map((m) => [m[1], m[2]]));
};

async function run(lang, stored, reply) {
  let saved = JSON.stringify(stored), toasts = [];
  const deps = {
    T: () => dict(lang), legacyDocs: () => JSON.parse(saved || '[]'), venueId: () => 'v1',
    post: async () => reply, lsSet: (k, v) => { saved = v; }, lsDel: () => { saved = null; },
    toast: (m) => toasts.push(m), tpl: (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]),
    refreshAll: async () => {}, paintNotices: () => {}, errText: String, overlay: { querySelector: () => null },
  };
  const fn = new Function(...Object.keys(deps), body + '\nreturn actImportLegacy;')(...Object.values(deps));
  await fn();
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
  ok(/data-inv-legacy-why/.test(html) && (html.match(/<li>/g) || []).length === 5, `${lang}: one line per document set aside`);
  ok(/<li><span class="inv-legacy-ref">F-12<\/span><span class="inv-legacy-who">Atlas SARL<\/span>/.test(html) && html.includes('13') && html.includes(t.whyRate.split('{r}')[0].trim()), `${lang}: the VAT line names the invoice, the customer and the rate refused`);
  for (const k of ['whyMany', 'whyLines', 'whyEmpty', 'whyOther', 'legacyFix']) ok(t[k] && html.includes(t[k].replace(/&/g, '&#38;')), `${lang}: ${k} is said`);
  /* Re-notation Fable du 30 nov. : every reason the server gives depends only on the document
     (functions/api/invoices/_legacy.js), so sending the same ones again can only fail again. */
  ok(!html.includes(t.legacyHint) && !/data-inv-act="import-legacy"/.test(html) && html.includes(t.legacyHeld.replace('{n}', '5')), `${lang}: when every document is held, the hint says to redo them, and no retry button promises otherwise`);
}
const mixed = paint('fr', [held[0], { id: 'F-20', items: [{}] }]);
ok(mixed.includes(dict('fr').legacyHint) && mixed.includes(dict('fr').legacyImport) && /inv-btn small primary/.test(mixed) && (mixed.match(/<li>/g) || []).length === 1, 'fr: a fresh document keeps the import hint, and only the held one is listed');
ok(!/data-inv-legacy-why/.test(paint('fr', [{ id: 'F-20', items: [{}] }])), 'fr: nothing held, no list');
console.log(`✓ invoice-legacy-kept · ${checks} checks`);
