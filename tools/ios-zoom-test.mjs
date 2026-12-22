#!/usr/bin/env node
/* iPhone et iPad : la page ne s'agrandit pas toute seule (Jon's Burgers, 17 déc. 2026).
 *   node tools/ios-zoom-test.mjs
 * · kiwi-env.js plafonne l'agrandissement sur iOS seulement, une seule fois ;
 * · la balise livrée reste sans plafond, donc Android garde le pincement ;
 * · la règle anti double appui touche chaque élément sans peser : Safari la
 *   perd dès qu'une zone défile si elle n'est posée que sur html. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const src = read('assets/kiwi-env.js'), head = src.slice(src.indexOf('(function () {'), src.indexOf('})();') + 5);
const CONTENT = 'width=device-width, initial-scale=1, viewport-fit=cover';
function boot(userAgent, maxTouchPoints, times = 1) {
  const meta = { content: CONTENT };
  for (let i = 0; i < times; i++) vm.runInNewContext(head, { navigator: { userAgent, maxTouchPoints }, document: { querySelector: () => meta } });
  return meta.content;
}
assert.equal(boot('Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)', 5), CONTENT + ', maximum-scale=1');
assert.equal(boot('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), CONTENT + ', maximum-scale=1', 'an iPad says it is a Mac');
assert.equal(boot('Mozilla/5.0 (iPhone)', 5, 2), CONTENT + ', maximum-scale=1', 'once');
assert.equal(boot('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0), CONTENT, 'a real Mac is untouched');
assert.equal(boot('Mozilla/5.0 (Linux; Android 15)', 5), CONTENT, 'Android keeps pinch zoom');
vm.runInNewContext(head, {});                                   // no navigator, no document: never throws
for (const f of ['dashboard.html', 'kiwi-caisse.html', 'kiwi-serveur.html', 'kiwi-cuisine.html']) {
  const html = read(f);
  assert.match(html, /assets\/kiwi-env\.js\?v=/, f); assert.doesNotMatch(html, /maximum-scale|user-scalable/, f);
  assert.ok(html.indexOf('name="viewport"') < html.indexOf('assets/kiwi-env.js'), f + ': the tag is there when the script runs');
}
assert.match(read('assets/platform-ops.css'), /html,:where\(\*\)\{touch-action:manipulation\}/);
assert.match(read('assets/kit/core.js'), /'\*,\*::before,\*::after\{box-sizing:border-box;touch-action:manipulation\}'/, 'the 2027 till: same rule inside its components');
assert.match(read('app/src/index.html'), /viewport-fit=cover, maximum-scale=1"/, 'the app login screen, which only the app opens');
assert.match(read('app/src/native-shell.css'), /^\* \{[^}]*touch-action: manipulation/m);
console.log('✓ ios zoom: iPhone and iPad pages keep their size, Android and Mac unchanged');
