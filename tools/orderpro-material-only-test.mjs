#!/usr/bin/env node
/* Kiwi · la commande en ligne (OrderPro.html) dessine ses icônes par KiwiIcon,
 * la bibliothèque Material de Kiwi, sans passer par la compatibilité Lucide
 * (rating 22, orderpro#A1). L'écran d'attente (bootState) est exécuté pour de
 * vrai, avec le vrai sous-ensemble assets/material-icons.ordering.js et sans
 * global window.lucide : chaque état dessine son glyphe Material, et aucun des
 * fichiers que charge la page client ne nomme plus Lucide. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
let n = 0;
const ok = (c, l) => { assert.ok(c, l); n++; console.log('  ✓ ' + l); };

/* 1 · le sous-ensemble, chargé seul, puis la compatibilité retirée */
const ctx = {
  console, Object, JSON, String, Number, Array, Math, RegExp,
  queueMicrotask, setTimeout, clearTimeout,
  MutationObserver: function () { this.observe = () => {}; },
  document: { currentScript: null, querySelector: () => null, querySelectorAll: () => [], createElementNS: () => ({ setAttribute() {}, appendChild() {} }), head: { appendChild() {} }, createElement: () => ({ setAttribute() {} }) },
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(read('assets/material-icons.ordering.js'), ctx, { filename: 'material-icons.ordering.js' });
delete ctx.lucide;
ok(ctx.KiwiIcon && typeof ctx.KiwiIcon.svg === 'function', 'KiwiIcon is the icon runtime');

/* 2 · bootState, tranché dans orderpro-page.js */
const page = read('assets/orderpro-page.js');
const a = page.indexOf('    function bootState(kind, opts) {');
const b = page.indexOf('\n    async function reloadMenu', a);
assert.ok(a > 0 && b > a, 'bootState slice');
const els = {};
const $ = (sel) => (els[sel] ||= { hidden: false, innerHTML: '', textContent: '', setAttribute() {} });
vm.runInContext(page.slice(a, b) + '\nthis.bootState = bootState;', Object.assign(ctx, {
  $, t: (k) => k, clearBootRetry() {}, scheduleBootRetry() {},
}));
const calls = [...page.matchAll(/bootState\('(\w+)', \{ icon: '([^']+)'/g)].map((m) => [m[1], m[2]]);
ok(calls.length >= 5, 'every boot state names its glyph (' + calls.length + ')');
for (const [kind, name] of calls) {
  ctx.bootState(kind, { icon: name });
  const html = els['#boot-icon'].innerHTML;
  ok(/<svg[^>]*class="material-symbol/.test(html) && /<path d="M/.test(html), `« ${kind} » draws the Material glyph ${name}`);
  ok(ctx.KiwiIcon.has(name), `${name} ships in the ordering subset (no full-runtime download)`);
}

/* 3 · aucun fichier de la page client ne nomme plus Lucide */
const html = read('OrderPro.html');
const scripts = [...html.matchAll(/<script[^>]+src="(assets\/orderpro[^"?]+)/g)].map((m) => m[1]);
const parts = [...page.matchAll(/"(assets\/orderpro\/[a-z-]+\.js)\?v=\d+"/g)].map((m) => m[1]);
const files = [...new Set([...scripts, ...parts, 'assets/orderpro-guest.js', 'assets/orderpro-boutique.js', 'assets/orderpro-page.js'])];
const naming = files.filter((f) => /\blucide\b/i.test(read(f).replace(/\/\*[\s\S]*?\*\//g, '')));
ok(scripts.length >= 3 && parts.length >= 6 && naming.length === 0, `the ${files.length} files of the client page (${scripts.length} scripts, ${parts.length} parts) call KiwiIcon, never Lucide` + (naming.length ? ': ' + naming.join(', ') : ''));
console.log(`\n${n} checks passed · orderpro-material-only-test`);
