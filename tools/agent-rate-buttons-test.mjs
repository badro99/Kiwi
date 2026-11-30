#!/usr/bin/env node
/* Assistant · « Utile / Pas utile » sous une réponse (assets/agent/ui.js).
 * Les deux boutons portaient des aria-label en français seulement, des noms
 * d'icônes Lucide (thumbs-up) qui ne se dessinent plus, et répondaient par un
 * emoji (note Fable du 30 nov. 2026). Tenu ici : libellés en FR / EN / AR,
 * tracés thumb_up / thumb_down tels que vendus dans assets/icons/material, et
 * un remerciement écrit dans la langue de la page. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, 'assets/agent/ui.js'), 'utf8');
const d = (name) => fs.readFileSync(path.join(ROOT, 'assets/icons/material', name + '.svg'), 'utf8').match(/ d="([^"]+)"/)[1];
assert.doesNotMatch(src, /data-lucide="thumbs-(up|down)"/, 'no Lucide names left');
assert.ok(src.includes("ico('" + d('thumb_up') + "')"), 'thumb_up is the vendored path');
assert.ok(src.includes("ico('" + d('thumb_down') + "')"), 'thumb_down is the vendored path');
assert.match(src, /en: \['Helpful', 'Not helpful'\], ar: \['مفيد', 'غير مفيد'\]/, 'labels in the three languages');
assert.doesNotMatch(src, /'👍' : '👎'/, 'the answer to a tap is words, not an emoji');
console.log('✓ agent rate buttons hold');

/* Same pass: the till's « Installer la caisse » button (assets/caisse-pwa.js)
 * was French only with a hand-drawn stroked icon. */
const pwa = fs.readFileSync(path.join(ROOT, 'assets/caisse-pwa.js'), 'utf8');
assert.match(pwa, /en: \['Install the till', 'Install the till on this device'\], ar: \['تثبيت الصندوق'/, 'install button in three languages');
assert.ok(pwa.includes('<path d="' + d('download') + '"/>'), 'install button uses the vendored download icon');
assert.doesNotMatch(pwa, /<polyline points="7 10 12 15 17 10"\/>/, 'no hand-drawn icon left');
console.log('✓ till install button holds');
