#!/usr/bin/env node
/* Kiwi Pro · une déconnexion qui échoue (réseau absent) parle dans la feuille
 * Kiwi, comme la question qui l'a précédée (rating 22, app#B0). Avant, la
 * boîte système window.alert prenait le relais même quand l'hôte natif offrait
 * sa feuille. Sans l'hôte, la boîte système reste le dernier recours.
 * app/src/native-account.js est exécuté tel quel dans un contexte vm.
 *   node tools/native-signout-failure-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('../app/src/native-account.js', import.meta.url), 'utf8');
let n = 0;
const ok = (c, l) => { assert.ok(c, l); n++; console.log('  ✓ ' + l); };
const tick = () => new Promise((r) => setTimeout(r, 10));

function run({ lang = 'fr', sheet = true } = {}) {
  const sheets = [], alerts = [], replaced = [];
  const N = {
    root: { lang }, socket: {}, call: () => Promise.resolve(),
    nativeSheetAvailable: () => sheet,
    nativeSheet: (o) => { sheets.push(o); return Promise.resolve('ok'); },
  };
  const ctx = {
    Promise, console, setTimeout,
    __kiwiNativeRuntime: N,
    fetch: () => Promise.reject(new TypeError('Failed to fetch')),
    localStorage: { removeItem() {} },
    location: { replace: (u) => replaced.push(u) },
    alert: (m) => alerts.push(m),
    document: { querySelector: () => null, addEventListener() {} },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  new vm.Script(src, { filename: 'native-account.js' }).runInContext(ctx);
  return { N, sheets, alerts, replaced };
}

{
  const w = run({ lang: 'fr' });
  ok(w.N.nativeWorkspaceAction({ action: 'sign-out' }) === true, 'sign-out is handled');
  await tick();
  ok(w.alerts.length === 0, 'with the Kiwi host, no system alert box');
  ok(w.sheets.length === 1 && /Déconnexion impossible/.test(w.sheets[0].title), 'the failure opens the Kiwi sheet: ' + (w.sheets[0] && w.sheets[0].title));
  ok(w.sheets[0].actions.length === 1 && w.sheets[0].actions[0].style === 'primary', 'one primary OK action, nothing destructive');
  ok(w.replaced.length === 0, 'the device stays signed in');
}
{
  const w = run({ lang: 'ar' });
  w.N.nativeWorkspaceAction({ action: 'sign-out' });
  await tick();
  ok(w.sheets.length === 1 && /تسجيل الخروج/.test(w.sheets[0].title), 'the sheet speaks Arabic on an Arabic device');
}
{
  const w = run({ lang: 'en', sheet: false });
  w.N.nativeWorkspaceAction({ action: 'sign-out' });
  await tick();
  ok(w.sheets.length === 0 && w.alerts.length === 1 && /sign out/i.test(w.alerts[0]), 'without the host, the system box is the fallback');
}
console.log(`\n${n} checks passed · native-signout-failure-test`);
