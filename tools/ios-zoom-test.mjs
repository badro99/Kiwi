#!/usr/bin/env node
/* iPhone et iPad : la page ne s'agrandit pas toute seule (Jon's Burgers, 17 déc. 2026).
 *   node tools/ios-zoom-test.mjs
 * Chaque écran est rejoué dans l'ordre du navigateur : sa vraie balise viewport,
 * puis le vrai début de kiwi-env.js, qui ne voit que ce qui le précède.
 * · sur iOS le plafond est posé, une seule fois ;
 * · Android et Mac gardent la balise livrée, donc le pincement.
 * Le double appui (touch-action) se mesure au navigateur, élément par élément :
 * tools/ipad-touch-browser-test.mjs. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const file = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const env = file('assets/kiwi-env.js');
const head = env.slice(env.indexOf('(function () {'), env.indexOf('})();') + 5);
const IOS = { iphone: ['Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)', 5], ipad: ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5] };
const OTHER = { mac: ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0], android: ['Mozilla/5.0 (Linux; Android 15)', 5] };

/* The viewport the device ends up with. `times`: the script can run twice in one page. */
function boot(page, [userAgent, maxTouchPoints], times = 1) {
  const html = file(page);
  const tag = /<meta name="viewport" content="([^"]*)"/.exec(html), script = html.indexOf('assets/kiwi-env.js?v=');
  const meta = { content: tag ? tag[1] : '' };
  const document = { querySelector: (q) => (tag && q === 'meta[name="viewport"]' && tag.index < script ? meta : null) };
  for (let i = 0; script > 0 && i < times; i++) vm.runInNewContext(head, { navigator: { userAgent, maxTouchPoints }, document });
  return { shipped: tag ? tag[1] : '', now: meta.content };
}

for (const page of ['dashboard.html', 'kiwi-caisse.html', 'kiwi-serveur.html', 'kiwi-cuisine.html']) {
  for (const [device, id] of Object.entries(IOS)) {
    const v = boot(page, id);
    assert.equal(v.now, v.shipped + ', maximum-scale=1', `${page} on ${device}: the size is capped`);
    assert.equal(boot(page, id, 2).now, v.now, `${page} on ${device}: capped once`);
  }
  for (const [device, id] of Object.entries(OTHER)) {
    const v = boot(page, id);
    assert.equal(v.now, v.shipped, `${page} on ${device}: the shipped tag is untouched`);
    assert.equal(/maximum-scale|user-scalable/.test(boot(page, id).now), false, `${page} on ${device}: pinch zoom stays`);
  }
}
vm.runInNewContext(head, {});                                   // no navigator, no document: never throws
console.log('✓ ios zoom: iPhone and iPad pages keep their size, Android and Mac unchanged');
