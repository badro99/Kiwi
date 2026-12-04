/* Accueil › « Pour vous » (assets/oppo-cards.js).
 *   · chaque carte porte un symbole Material vendu, copié tel quel ; plus aucun
 *     dessin à la main (rect, circle, ellipse, path maison) ;
 *   · la carte « Vos chiffres du soir, sur WhatsApp » ouvre le rapport du jour
 *     (nav-rapport) et se retire quand l'option rapport est coupée ;
 *   · Capital et Zakat restent hors d'une vraie boutique (Phase 2) ;
 *   · chaque carte parle FR, EN et AR. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(root, 'assets/oppo-cards.js'), 'utf8');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };
const d = (name) => /\sd="([^"]+)"/.exec(fs.readFileSync(path.join(root, 'assets/icons/material', name + '.svg'), 'utf8'))[1];

const icons = [...src.matchAll(/^\s{4}(\w+): '([^']+)', \/\/ (\w+)$/mg)];
ok(icons.length === 5 && icons.every(([, , p, name]) => p === d(name)), 'five card symbols, each the vendored Material path of the icon it names');
ok(src.includes("const CLOSE = '" + d('close') + "'"), 'the dismiss cross is Material « close »');
ok(!/<(rect|circle|ellipse)\b/.test(src) && !/stroke-width=/.test(src), 'no hand-drawn shapes left');

/* run the module against a tiny DOM and read the dealt cards */
function deal({ real, features = {} }) {
  const band = { innerHTML: '', style: {} };
  const doc = {
    readyState: 'complete', documentElement: { lang: 'fr', getAttribute: () => 'MA' },
    head: { appendChild() {} }, createElement: () => ({}),
    querySelector: (s) => (s === '[data-oppo-band]' ? band : null), addEventListener() {},
  };
  const win = { KiwiEnv: { isReal: () => real }, KiwiConfig: { features }, addEventListener() {} };
  const ctx = { window: win, document: doc, localStorage: { getItem: () => null, setItem() {} }, setTimeout: () => 0, console };
  vm.runInNewContext(src.replace(/import\('\.\/home-top-sellers\.js\?v=\d+'\)/, 'Promise.resolve()'), ctx);
  const ids = [...band.innerHTML.matchAll(/data-oppo-id="(\w+)"/g)].map((m) => m[1]);
  ids.html = band.innerHTML;
  return ids;
}
ok(deal({ real: true }).join() === 'loyalty,report,agent', 'a real shop is dealt loyalty, the evening report, the agent');
ok(!deal({ real: true }).some((id) => id === 'capital' || id === 'zakat') && deal({ real: false }).join() === 'loyalty,report,agent', 'Capital and Zakat never reach a real shop');
ok(!deal({ real: true, features: { rapport: false } }).includes('report'), 'report switched off: the card is not dealt');
const dealt = deal({ real: true }).html;
const reportCard = dealt.slice(dealt.indexOf('data-oppo-id="report"'), dealt.indexOf('data-oppo-id="agent"'));
ok(reportCard.includes('data-action="nav-rapport"'), 'the report card opens the day report');
const pool = src.slice(src.indexOf('const POOL = ['), src.indexOf('const EYEBROW'));
ok(['t', 'd', 'cta'].every((k) => (pool.match(new RegExp(`\\b${k}: \\{ fr: `, 'g')) || []).length === 5) && (pool.match(/\ben: '/g) || []).length >= 15 && (pool.match(/\bar: '/g) || []).length >= 15, 'every card speaks FR, EN and AR');
console.log(`oppo-cards: ${n} passed`);
