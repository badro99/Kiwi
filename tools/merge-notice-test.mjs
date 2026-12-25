#!/usr/bin/env node
/* Kiwi · merge-notice-test — « saved for review » promised a screen that does
 * not exist, and came back at every opening for old conflicts (24 Dec 2026).
 *
 *   node tools/merge-notice-test.mjs
 *
 * The real assets/field-merge.js in a vm, one page at a time. */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source = fs.readFileSync(new URL('../assets/field-merge.js', import.meta.url), 'utf8');
function page(lang) {
  const toasts = [];
  const root = { Kiwi: { toast: (m) => toasts.push(String(m)) }, localStorage: { getItem: () => lang } };
  vm.runInNewContext(source, root);   // the file takes globalThis as its root
  return { M: root.KiwiFieldMerge, toasts };
}
/* Two screens edit the same seat count from the same base. */
function conflict(M) {
  const base = M.stamp({ tables: [{ id: 't1', seats: 2 }] }, {}, 1000);
  const here = M.stamp({ ...base, tables: [{ id: 't1', seats: 4 }] }, base, 2000);
  const there = M.stamp({ ...base, tables: [{ id: 't1', seats: 6 }] }, base, 3000);
  return M.merge(here, there);
}

const names = { fr: 'Plan de salle', en: 'Floor plan', ar: 'مخطط القاعة' };
for (const lang of ['fr', 'en', 'ar']) {
  const { M, toasts } = page(lang);
  const merged = conflict(M);
  assert.ok(merged.fieldEdits.conflicts.length, 'the conflict is stored');
  M.notice(merged, 'floor');
  M.notice(merged, 'floor');
  M.notice(M.merge(merged, merged), 'floor');
  assert.equal(toasts.length, 1, lang + ': said once');
  assert.ok(toasts[0].startsWith(names[lang]), lang + ': names the document: ' + toasts[0]);
  assert.doesNotMatch(toasts[0], /review|vérification|للمراجعة|—/, lang + ': no promise of a review');

  /* Next opening: the same stored conflict, a new page. */
  const next = page(lang);
  const stored = JSON.parse(JSON.stringify(merged));
  next.M.notice(stored, 'floor');
  next.M.notice(next.M.merge(stored, stored), 'floor');
  assert.equal(next.toasts.length, 0, lang + ': an old conflict stays silent');
  assert.ok(next.M.merge(stored, stored).fieldEdits.conflicts.length, 'and stays stored');
}
console.log('merge-notice-test: ok');
