#!/usr/bin/env node
/* till-tap-cost-test · ce qu'un toucher de plat coûte à la caisse 2027.
 *
 * Jon's Burgers, 4 déc. 2026 : « l'app est très lente sur un vieil iPad, au
 * comptoir À emporter ». Mesuré dans Chromium (CPU ralenti 6×) sur leur vraie
 * carte publique : chaque ajout repeignait les boutons du ticket, et chaque
 * bouton relisait getComputedStyle(<html>) au milieu du rendu (un recalcul de
 * style complet par bouton) ; chaque tuile recherchait sa photo en parcourant
 * tout le dictionnaire des plats ; et la feuille d'options, ouverte à presque
 * chaque tacos, floutait tout l'écran en animant le rayon du flou.
 *
 *   node tools/till-tap-cost-test.mjs
 *
 * Ce qui est tenu :
 *   · le bouton du kit lit --type-scale dans le style en ligne de <html> (là où
 *     KiwiDynamicType le pose) sans getComputedStyle, et voit toujours un
 *     texte agrandi ;
 *   · la recherche de photo d'un plat est gardée par nom : le même nom ne
 *     reparcourt pas le dictionnaire, et la réponse ne change pas ;
 *   · le voile de la feuille d'options n'a plus de flou d'arrière-plan, ni au
 *     repos ni dans son entrée. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let passed = 0;
const check = (ok, label) => { assert.ok(ok, label); passed++; console.log('✓ ' + label); };

/* ── 1 · le bouton du kit ──────────────────────────────────────────────── */
{
  const src = read('assets/kit/controls/button.js');
  const body = (src.match(/function bigType\(\)\s*\{([\s\S]*?)\n\s*\}/) || [])[1] || '';
  check(body && !/getComputedStyle/.test(body), 'bigType() reads no computed style (no forced style recalc per button)');
  check(/documentElement\.style\.getPropertyValue\(\s*'--type-scale'\s*\)/.test(body), 'bigType() reads --type-scale from the inline style KiwiDynamicType sets');
  /* Functional: the same function, run against a stub <html>. */
  const fn = new Function('root', body.replace(/^\s*/, '') + '');
  const mk = (v) => ({ document: { documentElement: { style: { getPropertyValue: (k) => (k === '--type-scale' ? v : '') } } }, getComputedStyle() { throw new Error('getComputedStyle called'); } });
  check(fn(mk('1.3')) === true && fn(mk('1')) === false && fn(mk('')) === false, 'a scale above 1 still drops the icon (k-big), 1 or none does not');
  const native = read('app/src/native-chrome.js') + read('app/src/native-shell.js');
  check(/documentElement\.style\.setProperty\('--type-scale'|root\.style\.setProperty\('--type-scale'/.test(native) && !/\.css.*--type-scale\s*:/.test(native), 'the native app still sets --type-scale as an inline style on <html>');
}

/* ── 2 · la photo d'un plat ────────────────────────────────────────────── */
{
  const src = read('assets/caisse/catalogue.js');
  check(/const dishMatchMemo = new Map\(\)/.test(src) && /dishMatchMemo\.get\(/.test(src), 'dishMatch keeps its answer per name');
  /* Behaviour: lift the memo wrapper and count how often the scan runs. */
  const wrap = src.match(/const dishMatchMemo = new Map\(\);[^\n]*\n\s*const dishMatch = \(name\) => \{[^\n]*\};/);
  check(!!wrap, 'the memo wrapper is a plain function around dishMatchScan');
  let scans = 0;
  const ctx = { dishMatchScan: (n) => { scans++; return /tacos/i.test(n) ? { key: 'tacos', tier: 2 } : null; } };
  vm.createContext(ctx);
  vm.runInContext(wrap[0].replace('const dishMatch =', 'globalThis.dishMatch =').replace('const dishMatchMemo', 'globalThis.dishMatchMemo'), ctx);
  const a = ctx.dishMatch('Tacos Indien'), b = ctx.dishMatch('Tacos Indien'), c = ctx.dishMatch('Eau'), d = ctx.dishMatch('Eau');
  check(scans === 2, `each name is scanned once (${scans} scans for 4 calls)`);
  check(a === b && a.key === 'tacos' && c === null && d === null, 'the answer is the same, a miss included');
  ctx.dishMatch(undefined); ctx.dishMatch(null);
  check(scans === 3, 'undefined and null share the empty-name answer');
}

/* ── 3 · la feuille d'options ──────────────────────────────────────────── */
{
  const css = read('assets/caisse-options-2027.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const blur = css.match(/backdrop-filter\s*:\s*(?!none)[^;}]+/gi) || [];
  check(blur.length === 0, `the options veil blurs nothing behind it (${blur.join(' | ') || 'none'})`);
  check(/html\[data-skin-2027="till"\] \.opt-veil \{[^}]*background-color:\s*var\(--k-scrim/.test(css), 'it keeps its dim scrim');
}

console.log(`till-tap-cost-test: ${passed} passed`);
