#!/usr/bin/env node
/* La caisse suit le réglage clair/sombre de la tablette (kiwi-caisse.html, script de tête).
 *
 * Avant, la caisse naissait claire, et seul le bouton « Mode nuit » la passait
 * en sombre. Tenu ici, sur le vrai script de la page :
 *   · sans choix posé sur cet appareil, la caisse prend le réglage de la tablette ;
 *   · elle le suit en direct (la tablette passe en sombre le soir) et le dit
 *     par kiwi:caisse-theme ;
 *   · un choix posé au bouton tient, même si la tablette change ;
 *   · un choix égal au réglage de la tablette rend la main à la tablette
 *     (on ne reste pas coincé sur un choix qu'on n'a jamais voulu figer). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(ROOT, 'kiwi-caisse.html'), 'utf8');
const SRC = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes("var KEY = 'kiwiCaisseTheme'"));
assert.ok(SRC, 'the theme bootstrap is inline in the page head');
let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };

function boot({ stored = null, dark = false }) {
  const attrs = {}, store = stored == null ? {} : { kiwiCaisseTheme: stored }, events = [];
  const mq = { matches: dark, fns: [], addEventListener(t, fn) { this.fns.push(fn); } };
  const document = {
    documentElement: { setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; }, getAttribute: (k) => attrs[k] ?? null },
    addEventListener() {}, dispatchEvent: (e) => events.push(e), getElementById: () => null, head: { appendChild() {} }, createElement: () => ({}),
  };
  const window = { matchMedia: () => mq };
  const localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  class CustomEvent { constructor(type, init) { this.type = type; this.detail = init && init.detail; } }
  vm.runInNewContext(SRC, { window, document, localStorage, CustomEvent, location: { search: '' }, getComputedStyle: () => ({}), requestAnimationFrame() {}, Date });
  return {
    theme: () => attrs['data-caisse-theme'] || 'light',
    store, events, api: window.KiwiCaisseTheme,
    flip: (to) => { mq.matches = to; mq.fns.forEach((fn) => fn()); },
  };
}

eq(boot({ dark: true }).theme(), 'dark', 'a dark tablet opens a dark till');
eq(boot({ dark: false }).theme(), 'light', 'a light tablet opens a light till');
eq(boot({ stored: 'light', dark: true }).theme(), 'light', 'a choice made on this device holds');
eq(boot({ stored: 'dark', dark: false }).theme(), 'dark', 'either way');
eq(boot({ stored: 'auto', dark: true }).theme(), 'dark', 'auto follows the tablet');
{
  const p = boot({ dark: false });
  p.flip(true);
  eq(p.theme(), 'dark', 'the tablet goes dark at night: the till follows live');
  eq(p.events.at(-1) && p.events.at(-1).type, 'kiwi:caisse-theme', 'and says so to the screens that repaint');
  p.flip(false);
  eq(p.theme(), 'light', 'and back');
}
{
  const p = boot({ dark: true });
  p.api.set('light');
  eq([p.theme(), p.store.kiwiCaisseTheme], ['light', 'light'], 'Mode jour on a dark tablet is kept');
  p.flip(false); p.flip(true);
  eq(p.theme(), 'light', 'and the tablet no longer overrides it');
  p.api.toggle();
  eq([p.theme(), p.store.kiwiCaisseTheme], ['dark', 'auto'], 'choosing what the tablet already says hands control back to the tablet');
  p.flip(false);
  eq(p.theme(), 'light', 'following it again');
}

console.log(`✓ till theme follows the tablet · ${checks} checks`);
