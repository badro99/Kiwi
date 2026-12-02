// L'app native et le design 2027 (owner, 2026-11-18 ; seule caisse depuis le 2026-12-01).
// Sur le web, functions/_middleware.js pose <html data-store-skin="2027"> quand le
// commerce a features.skin2027 ; l'app sert ses pages depuis le bundle, sans ce
// middleware, et ne recevait donc jamais la marque. assets/api-base.js (premier
// script de chaque page du bundle, jamais chargé sur le web) retient l'interrupteur
// du commerce à chaque `kiwi-config` et repose la même marque en tête de page.
// Tenu ici : seule l'app écrit et lit, seules la caisse, la cuisine et l'équipe
// bougent (le tableau de bord reste tel quel, owner 2026-10-27), le changement
// s'applique au démarrage par un seul rechargement, plus tard au prochain lancement.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const SRC = fs.readFileSync(new URL('../assets/api-base.js', import.meta.url), 'utf8');
const KEY = 'kiwiAppStoreSkin2027';
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };

function boot({ native = true, path = '/kiwi-caisse.html', stored = null, uptime = 2000, reloaded = false } = {}) {
  const store = new Map(stored == null ? [] : [[KEY, stored]]);
  const session = new Map(reloaded ? [[KEY + ':reloaded', '1']] : []);
  const listeners = {};
  const attrs = {};
  let reloads = 0;
  const storage = (m) => ({ getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) });
  const document = {
    documentElement: { setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: (k) => attrs[k] ?? null, removeAttribute: (k) => { delete attrs[k]; } },
    querySelectorAll: () => [],
    addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
  };
  const window = {
    document,
    localStorage: storage(store),
    sessionStorage: storage(session),
    location: { pathname: path, reload: () => { reloads++; } },
    performance: { now: () => uptime },
  };
  if (native) window.Capacitor = { isNativePlatform: () => true };
  vm.runInNewContext(SRC, { window, document, URL, Request });
  const config = (features) => (listeners['kiwi-config'] || []).forEach((fn) => fn({ detail: { features, loaded: true } }));
  return { attrs, store, session, config, reloads: () => reloads, listeners };
}

ok('un appareil de l’app ouvre toujours la caisse, la cuisine et l’équipe en 2027 (owner, 1er déc. 2026)', () => {
  for (const path of ['/kiwi-caisse.html', '/kiwi-cuisine.html', '/kiwi-serveur.html', '/kiwi-caisse']) {
    assert.equal(boot({ path }).attrs['data-store-skin'], '2027', path);
    assert.equal(boot({ stored: '0', path }).attrs['data-store-skin'], '2027', path + ' : un ancien refus retenu ne ramène plus l’ancienne caisse');
  }
});

ok('l’ancien refus retenu par l’appareil est effacé au passage', () => {
  assert.equal(boot({ stored: '0' }).store.has(KEY), false);
});

ok('le tableau de bord de l’app ne bouge pas', () => {
  assert.equal(boot({ path: '/dashboard.html' }).attrs['data-store-skin'], undefined);
  assert.equal(boot({ path: '/index.html' }).attrs['data-store-skin'], undefined);
});

ok('aucun réglage reçu ne recharge ni ne change le design', () => {
  const h = boot();
  h.config({ skin2027: false });
  h.config({});
  assert.equal(h.reloads(), 0);
  assert.equal(h.store.has(KEY), false);
  assert.equal(h.attrs['data-store-skin'], '2027');
  assert.equal((h.listeners['kiwi-config'] || []).length, 0, 'nobody listens for a switch that no longer exists');
});

ok('sur le web, rien n’est lu ni écrit : le serveur pose la marque', () => {
  const h = boot({ native: false, stored: '0' });
  assert.equal(h.attrs['data-store-skin'], undefined);
  assert.equal(h.store.get(KEY), '0', 'storage untouched on the web');
});

console.log(`app-store-skin: ${n} checks ok`);
