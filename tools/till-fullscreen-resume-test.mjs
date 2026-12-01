/* Caisse › le plein écran revient au premier appui après un rechargement
 * (item 8, assets/till-fullscreen-resume.js, chargé par assets/caisse-pwa.js).
 *   · le choix est retenu à chaque entrée/sortie (Échap compris) ;
 *   · après un rechargement avec le choix « oui », le premier appui demande le
 *     plein écran, une seule fois ; un appui sur le bouton lui-même est laissé
 *     au bouton (sinon il entrerait puis sortirait aussitôt) ;
 *   · choix « non », bouton masqué (app native, app installée, iPhone) : rien ;
 *   · la coquille ne gagne aucune balise <script> : c'est caisse-pwa.js qui le
 *     charge, et le service worker le garde hors ligne. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const SRC = read('assets/till-fullscreen-resume.js');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };

function boot({ stored = null, hidden = false, inFs = false } = {}) {
  const store = new Map(stored == null ? [] : [['kiwiTillFullscreen', stored]]);
  const ev = {}, calls = { request: 0 };
  const doc = {
    readyState: 'complete', fullscreenElement: inFs ? {} : null,
    getElementById: (id) => (id === 'fs-toggle' ? { hidden } : null),
    addEventListener: (k, fn, cap) => { (ev[k] = ev[k] || []).push(fn); },
    removeEventListener: (k, fn) => { ev[k] = (ev[k] || []).filter((f) => f !== fn); },
  };
  doc.documentElement = { requestFullscreen() { calls.request++; doc.fullscreenElement = {}; return Promise.resolve(); } };
  const win = { addEventListener() {} };
  vm.runInNewContext(SRC, { document: doc, window: win, localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) }, Promise });
  const fire = (k, e) => (ev[k] || []).slice().forEach((fn) => fn(e));
  return { doc, ev, calls, store, fire };
}
const tap = (target) => ({ target: { closest: (s) => (target === 'toggle' && s === '#fs-toggle' ? {} : null) } });

let t = boot({ stored: '1' });
t.fire('pointerdown', tap('tile'));
ok(t.calls.request === 1, 'full screen was on before the reload: the first tap puts it back');
t.fire('pointerdown', tap('tile'));
ok(t.calls.request === 1, 'only once: later taps are left alone');

t = boot({ stored: '1' });
t.fire('pointerdown', tap('toggle'));
ok(t.calls.request === 0 && (t.ev.pointerdown || []).length === 0, 'a first tap on the button itself is left to the button (no enter-then-exit)');

t = boot({ stored: '0' });
t.fire('pointerdown', tap('tile'));
ok(t.calls.request === 0, 'full screen was off: nothing happens');

t = boot({ stored: '1', hidden: true });
t.fire('pointerdown', tap('tile'));
ok(t.calls.request === 0 && !(t.ev.fullscreenchange || []).length, 'button hidden by the shell (native app, installed app, iPhone): nothing is armed');

t = boot();
t.doc.fullscreenElement = {}; t.fire('fullscreenchange');
ok(t.store.get('kiwiTillFullscreen') === '1', 'entering full screen is remembered');
t.doc.fullscreenElement = null; t.fire('fullscreenchange');
ok(t.store.get('kiwiTillFullscreen') === '0', 'leaving it (Esc or the button) is remembered too');

const pwa = read('assets/caisse-pwa.js'), sw = read('kiwi-sw.js'), shell = read('kiwi-caisse.html');
const stamp = /'\/assets\/till-fullscreen-resume\.js\?v=(\d+)'/.exec(pwa);
ok(stamp && sw.includes(`'/assets/till-fullscreen-resume.js?v=${stamp[1]}'`), 'caisse-pwa.js loads it and the service worker precaches the same stamp');
ok(!shell.includes('till-fullscreen-resume'), 'the till shell gains no <script> tag');
ok(!/—/.test(SRC), 'no em dash');
console.log(`till-fullscreen-resume: ${n} passed`);
