/* Réglages › « Réduire la transparence » (Fable, 1er déc. 2026 : le choix
 * Clair / Standard / Givré / Opaque du verre iOS 27 était un gadget, 3/10).
 * Le calque iOS 27 est allumé par défaut ; quatre niveaux de verre devenaient un
 * seul interrupteur, comme « Réduire la transparence » d'Apple : activé =
 * opaque (le réglage par défaut), désactivé = verre standard.
 *   - le vrai gestionnaire (assets/interactive/handlers.js) bascule opaque ↔ standard,
 *     écrit l'état dans la ligne et l'annonce, en français, anglais et arabe ;
 *   - un ancien niveau « clair » ou « givré » se lit « désactivé » et repasse à opaque ;
 *   - plus de menu à quatre niveaux dans les réglages. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

let passed = 0;
const ok = (c, m) => { assert.ok(c, m); passed += 1; console.log('  ✓ ' + m); };
const source = fs.readFileSync('assets/interactive/handlers.js', 'utf8');
const start = source.indexOf("    'glass-level': (el) => {");
const end = source.indexOf('\n    },\n', start) + '\n    },'.length;
assert.ok(start > 0 && end > start, 'the glass-level handler is in handlers.js');
const handler = source.slice(start, end);

const words = { fr: ['Réduire la transparence', 'Activé', 'Désactivé'], en: ['Reduce transparency', 'On', 'Off'], ar: ['تقليل الشفافية', 'مفعّل', 'غير مفعّل'] };
for (const lang of ['fr', 'en', 'ar']) {
  let level = 'opaque';
  const D = { getGlass: () => level, setGlass: (l) => { level = ['clear', 'standard', 'frosted', 'opaque'].includes(l) ? l : 'standard'; return level; } };
  const val = { textContent: '' };
  const el = { querySelector: (s) => (s === '.kset-val' ? val : null) };
  const toasts = [], menus = [];
  const run = () => vm.runInNewContext('({' + handler + "})['glass-level'](el)", { el, window: { KiwiDesignIOS27: D }, tr: (c) => c[lang], toast: (m) => toasts.push(m), menu: (...a) => menus.push(a) });
  run();
  ok(level === 'standard' && val.textContent === words[lang][2] && toasts.at(-1) === words[lang][0] + ' · ' + words[lang][2], `[${lang}] a tap turns « ${words[lang][0]} » off: standard glass`);
  run();
  ok(level === 'opaque' && val.textContent === words[lang][1], `[${lang}] a second tap turns it back on: opaque`);
  level = 'frosted'; run();
  ok(level === 'opaque' && menus.length === 0, `[${lang}] an old « frosted » level reads off and comes back to opaque, no four-level menu`);
}
const row = source.split('\n').find((l) => l.includes("action: 'glass-level'"));
ok(row && row.includes("fr: 'Réduire la transparence'") && /getGlass\(\) === 'opaque'/.test(row) && !/Givré|frosted/.test(row), 'the settings row is the switch, with its state');
ok(!/fr: 'Givré'/.test(source), 'the four-level glass menu is gone from the settings');

console.log(`\nglass-switch: ${passed} passed`);
