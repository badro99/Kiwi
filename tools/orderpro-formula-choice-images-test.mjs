#!/usr/bin/env node
import menuCatalogSource from './menu-catalog-test-source.cjs';
import menuWorkspaceSource from './menu-workspace-test-source.cjs';
import assert from 'node:assert/strict';
import { sanitizeMenu } from '../functions/api/menu.js';

const sanitized = sanitizeMenu({
  items: [
    { id: 'formula', name: 'Choisissez vos pâtes', formula: { slots: [{ id: 'pasta', label: 'Pâtes', min: 1, max: 1, choices: [{ itemId: 'rigatoni' }, { itemId: 'penne' }] }] } },
    { id: 'rigatoni', name: 'Rigatoni', formulaOnly: true, photo: 'https://kiwi.test/api/media/rigatoni.jpg', showPhotoInFormulas: true },
    { id: 'penne', name: 'Penne', formulaOnly: true, photo: 'https://kiwi.test/api/media/penne.jpg', showPhotoInFormulas: false },
    { id: 'legacy', name: 'Legacy', formulaOnly: true, photo: 'https://kiwi.test/api/media/legacy.jpg' },
  ],
});

assert.equal(sanitized.items.find((item) => item.id === 'rigatoni').showPhotoInFormulas, true,
  'the public menu sanitizer preserves an explicit formula-photo opt-in');
assert.equal(sanitized.items.find((item) => item.id === 'penne').showPhotoInFormulas, false,
  'an explicit opt-out remains off');
assert.equal(sanitized.items.find((item) => item.id === 'legacy').showPhotoInFormulas, false,
  'existing menu items default to text-only formula choices');

const catalog = menuCatalogSource();
const workspace = menuWorkspaceSource();

for (const [surface, source] of [['menu catalogue', catalog], ['restaurant workspace', workspace]]) {
  assert.match(source, /showPhotoInFormulas/, `${surface} persists the item setting`);
  assert.match(source, /Afficher la photo dans les formules/, `${surface} exposes the French checkbox label`);
}

/* What the guest sees of those photos (the opt-in, the photo cards, lazy loading,
   the phone grid) and the order they lead to are proven on the real page and the
   real routes by tools/orderpro-formula-choice-browser-test.mjs (r22, orderpro#B2). */

console.log('OrderPro formula choice images: 7 checks passed.');
