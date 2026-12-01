#!/usr/bin/env node
/* Réfraction « Liquid Glass » (assets/liquid-glass.js) : le filtre SVG de
 * déplacement coûte du GPU à chaque image, sous la barre latérale, la barre du
 * haut et chaque fenêtre. Tenu ici :
 *   · coupé sur un appareil modeste (≤ 4 Go, ≤ 4 cœurs, économie de données,
 *     ou « réduire la transparence » demandé par le système) ;
 *   · coupé tant que le tableau de bord est opaque (body.glass-opaque, le
 *     défaut) : rien ne transparaît, le filtre tournait pour rien ;
 *   · revient quand le patron désactive « Réduire la transparence », repart
 *     quand il la réactive ;
 *   · KiwiGlass.enable() reste un choix explicite (page liquid.html). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = fs.readFileSync(path.join(ROOT, 'assets/liquid-glass.js'), 'utf8');
let checks = 0;
const eq = (a, b, m) => { assert.equal(a, b, m); checks++; };

function boot({ nav = {}, media = {}, bodyClass = [] } = {}) {
  const attrs = {};
  const observers = [];
  const cls = new Set(bodyClass);
  let built = 0;
  const el = () => (built++, { style: {}, setAttribute() {}, appendChild() {}, querySelector: () => null, remove() {} });
  const body = {
    classList: { contains: (c) => cls.has(c), add: (c) => cls.add(c), remove: (c) => cls.delete(c) },
    appendChild() {},
  };
  const document = {
    readyState: 'complete', body,
    documentElement: { setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: (k) => attrs[k] ?? null },
    createElementNS: el, getElementById: () => null, addEventListener() {},
  };
  class MutationObserver { constructor(fn) { this.fn = fn; observers.push(this); } observe() {} }
  const window = {
    document,
    navigator: { deviceMemory: 8, hardwareConcurrency: 8, ...nav },
    matchMedia: (q) => ({ matches: !!media[q] }),
  };
  const CSS = { supports: () => true };
  vm.runInNewContext(SRC, { window, document, navigator: window.navigator, CSS, MutationObserver, matchMedia: window.matchMedia });
  return {
    glass: () => attrs['data-kiwi-glass'],
    built: () => built,
    api: window.KiwiGlass,
    setBody: (add, rm) => { if (rm) cls.delete(rm); if (add) cls.add(add); observers.forEach((o) => o.fn([])); },
  };
}

eq(boot().glass(), 'on', 'a capable device with see-through panels gets refraction');
eq(boot({ nav: { deviceMemory: 4 } }).glass(), 'off', '4 GB of memory: off');
eq(boot({ nav: { hardwareConcurrency: 4 } }).glass(), 'off', '4 cores: off');
eq(boot({ nav: { connection: { saveData: true } } }).glass(), 'off', 'data saver: off');
eq(boot({ media: { '(prefers-reduced-transparency: reduce)': true } }).glass(), 'off', 'system asks for less transparency: off');
eq(boot({ nav: { deviceMemory: undefined, hardwareConcurrency: undefined } }).glass(), 'on', 'a browser that hides its hardware is not assumed weak');

{
  const p = boot({ bodyClass: ['glass-opaque'] });
  eq(p.glass(), 'off', 'opaque dashboard (the default): nothing shows through, filter off');
  p.setBody(null, 'glass-opaque');
  eq(p.glass(), 'on', 'owner turns « Réduire la transparence » off: refraction comes back');
  p.setBody('glass-opaque');
  eq(p.glass(), 'off', 'and leaves again when it is turned back on');
}
{
  const p = boot();
  const n = p.built();
  p.setBody('page-equipe'); p.setBody('page-stock', 'page-equipe');
  eq(p.built(), n, 'a page switch (body class) does not rebuild the filter');
  eq(p.glass(), 'on');
}
{
  const p = boot({ nav: { deviceMemory: 2 } });
  p.setBody(null, 'glass-opaque');
  eq(p.glass(), 'off', 'a weak tablet stays off even with transparency on');
  eq(p.api.enable(), true, 'enable() is still an explicit choice');
  eq(p.glass(), 'on');
}

console.log(`✓ liquid-glass power · ${checks} checks`);
