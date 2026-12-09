/* Legacy function-extraction tests consume the actual split bodies in their
 * original closure order. The module VM and browser parity suites run ESM. */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
/* The register day of each retail till (pos-<till>/register.js, split out on
 * 2026-12-09) is a factory: the till builds it with `const REG =
 * xxRegister({ getters })` and keeps one wrapper per exported function.
 * inlineRegister() puts the factory body back where that block stands, with
 * `ctx.X` read as `X` again and its relative import() paths taken from the
 * till's folder, which gives the till's text as it was before the split, so
 * a test that lifts a declaration by name or reads the clôture screen keeps
 * reading the code that runs. */
const REGISTER_BLOCK = /\n\n  \/\* the register day [^\n]*\*\/\n  const REG = (mzRegister|bqRegister)\(\{\n[\s\S]*?\n  \}\);(?:\n  function \w+\(\.\.\.a\) \{ return REG\.\w+\(\.\.\.a\); \})+/;
function registerBody(factory) {
  const file = factory === 'mzRegister' ? 'assets/pos-maison/register.js' : 'assets/pos-boutique/register.js';
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  const open = 'export function ' + factory + '(ctx) {';
  const a = text.indexOf(open), b = text.lastIndexOf('\n\n  return {');
  if (a < 0 || b < a) throw new Error(file + ': factory ' + factory + ' not found');
  return text.slice(a + open.length, b)
    .replace(/\b([A-Za-z_$][\w$]*): ctx\.\1\b/g, '$1')
    .replace(/(?<=^|[^\w$.]|\.\.\.)ctx\./g, '')
    .replace(/import\('\.\.\//g, "import('./");
}
function inlineRegister(source) {
  if (typeof source !== 'string') return source;
  return source.replace(REGISTER_BLOCK, (_, factory) => registerBody(factory));
}
module.exports = function retailSource(source) {
  if (typeof source !== 'string') return source;
  return inlineRegister(splitSource(source));
};
module.exports.inlineRegister = inlineRegister;
function splitSource(source) {
  const vertical = source.match(/^import .* from '\.\/pos-(maison|boutique)\//)?.[1];
  if (!vertical) return source;
  const map = JSON.parse(fs.readFileSync(path.join(root, `tools/fixtures/pos-${vertical}/split.json`), 'utf8'));
  const parts = [], bodies = [];
  let exact = true;
  for (const chunk of map.chunks) {
    const text = chunk.file === `assets/pos-${vertical}.js` ? source : fs.readFileSync(path.join(root, chunk.file), 'utf8');
    const body = text.replace(/^(?:import .*;\n)+/, '').replace(/\nexport \{[^\n]+\};\n$/, '');
    bodies.push(body);
    let offset = 0;
    for (const f of chunk.fragments) { const length = f.end - f.start; parts.push({ start: f.start, text: body.slice(offset, offset + length) }); offset += length; }
    if (offset !== body.length) exact = false;
  }
  const loyalty = vertical === 'maison' ? fs.readFileSync(path.join(root, 'assets/loyalty-rules.js'), 'utf8').replace(/export const rewardDiscount[^\n]+\n/, 'const loyaltyRewardDiscount = KiwiLoyaltyRules.rewardDiscount;\n') : '';
  return map.prefix + loyalty + (exact ? parts.sort((a,b) => a.start - b.start).map(p => p.text).join('') : bodies.join('\n')) + map.suffix;
}
