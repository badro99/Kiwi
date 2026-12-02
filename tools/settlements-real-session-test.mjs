#!/usr/bin/env node
/* Règlements (versements bancaires) : Kiwi ne règle pas d'argent en phase 1.
 *
 * La page de démonstration (assets/pages-pro-office.js : « Avril 2026 ·
 * versements vers Bank of Africa •• 3291 », prévision sur 30 jours) remplaçait
 * le gestionnaire de pages.js, qui montrait déjà un tiroir vide honnête aux
 * vraies sessions. Le remplaçant n'avait pas cette garde : un vrai commerçant
 * qui demandait « mes versements » à l'assistant voyait des virements inventés.
 * Tenu ici :
 *   · vraie session (KiwiEnv.isReal) ou commerce sur mesure : c'est le
 *     gestionnaire d'origine (tiroir vide) qui répond, jamais la démo ;
 *   · la démo garde sa page ;
 *   · l'assistant n'envoie plus « règlement / versement / settlement » vers cette page. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, 'assets/pages-pro-office.js'), 'utf8');
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };

function load({ real, custom }) {
  const calls = { shipped: 0, drawers: [] };
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, setAttribute() {}, addEventListener() {}, appendChild() {}, querySelector() { return null; }, querySelectorAll() { return []; } });
  const handlers = { 'nav-reglements': () => { calls.shipped++; }, 'nav-rapport': () => { calls.rapport = (calls.rapport || 0) + 1; } };
  const window = {
    Kiwi: { handlers, drawer: (o) => { calls.drawers.push(o); return el(); }, fullpage() {}, modal() {}, toast() {}, menu() {}, confetti() {} },
    KiwiEnv: { isReal: () => real }, KiwiVenue: { isCustom: () => custom }, KiwiDemoClock: { getSimState: () => (real || custom ? null : { revenue: 1 }) }, /* demoClock.js › simulationAllowed : même porte */ KiwiI18n: { getLang: () => 'fr' },
    addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
  };
  const document = { querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, createElement: el, documentElement: el(), body: el() };
  const ctx = vm.createContext({ window, document, console, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0, performance: { now: () => 0 }, Date, Math, Intl, localStorage: { getItem: () => null, setItem() {} } });
  vm.runInContext(src, ctx, { filename: 'pages-pro-office.js' });
  return { open: () => handlers['nav-reglements'](), calls };
}

/* Since 2 Dec 2026 the page is retired for everyone: Kiwi moves no money in phase 1, and the demo showed
 * Kiwi payouts to a bank. « Règlements » now opens the Rapport journalier (totals by payment method). */
for (const [real, custom, who] of [[true, false, 'a real session'], [false, true, 'a custom store'], [false, false, 'the demo']]) {
  const s = load({ real, custom }); s.open();
  ok(s.calls.rapport === 1 && !s.calls.drawers.length && s.calls.shipped === 0, who + ' opens the Rapport journalier, never invented payouts');
}
const pages = fs.readFileSync(path.join(ROOT, 'assets/pages.js'), 'utf8');
ok(!/Bank of Africa/.test(src) && !/handlers\['nav-reglements'\] = \(\) =>/.test(pages), 'no settlements demo page is left to resurrect');
const agent = fs.readFileSync(path.join(ROOT, 'assets/agent.js'), 'utf8');
ok(!/h:\s*'nav-reglements'/.test(agent), 'the assistant no longer routes « règlement / versement / settlement » to the settlements page');

console.log(`✓ settlements retired, « Règlements » opens the Rapport journalier · ${checks} checks`);
