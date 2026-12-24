// node tools/css-dead-rules.mjs [--write] <css files...>     (SHOW=1 lists each removal)
//
// Removes style rules, or single selectors of a list, that need a class no
// tracked non-CSS file can produce: the same proof PurgeCSS makes. A stylesheet
// cannot add a class to an element, so a selector naming a class that appears in
// no script, page, JSON, Swift file or tool can never match.
//
// Deliberately generous about what counts as "produced":
//   · any substring hit in any tracked text file outside docs/ (tools/ included,
//     so a rule a test pins stays);
//   · a prefix followed by a concatenation (`foo-${x}`, 'foo-' + x, 'foo-',)
//     keeps every class that starts with it.
// Classes inside functional pseudos (:is, :where, :not, :has) and attribute
// values are never required. Rules inside @keyframes, @font-face, @page and
// nested rules are not touched. A conditional at-rule (@media, @supports,
// @container) left empty is removed.
//
// Dry run by default. After --write: run tools/css-equivalence.mjs and the
// snapshot suite, bump the stamps, lower the pins.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const write = process.argv.includes('--write');
const files = process.argv.slice(2).filter((a) => !a.startsWith('--'));

const srcFiles = execFileSync('git', ['ls-files', '*.js', '*.mjs', '*.cjs', '*.html', '*.json', '*.ts', '*.tsx', '*.swift', '*.md', '*.txt', '*.xml', '*.svg'], { encoding: 'utf8', maxBuffer: 1 << 26 })
  .split('\n').filter(Boolean)
  .filter((f) => !f.startsWith('docs/') && !/asset-stamps|baseline|stylesheet-parts|__screenshots__/.test(f) && fs.existsSync(f));
const corpus = srcFiles.map((f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } }).join('\n');
const memo = new Map();
function produced(cls) {
  if (memo.has(cls)) return memo.get(cls);
  let ok = corpus.includes(cls);
  if (!ok) {
    const cuts = [...cls.matchAll(/[-_]/g)].map((m) => cls.slice(0, m.index + 1));
    /* deux signes suffisent : 'c-' + colonne, 'p-' + forfait, 't-' + ton (console), perdus une nuit le 23 déc. 2026 */
    ok = cuts.some((p) => p.length >= 2 && ['${', "' +", '" +', "'+", '"+', "',", '",', '`+', '` +', "']", '"]', "' ", '" '].some((t) => corpus.includes(p + t)));
  }
  memo.set(cls, ok);
  return ok;
}

/* Strip comments/strings-aware helpers. */
function maskParens(sel) {
  // remove the arguments of every (...) group (functional pseudos, attribute values are in [...])
  let out = '', depth = 0, q = null;
  for (let i = 0; i < sel.length; i++) {
    const c = sel[i];
    if (q) { if (c === q && sel[i - 1] !== '\\') q = null; if (!depth) out += ' '; continue; }
    if (c === '"' || c === "'") { q = c; if (!depth) out += ' '; continue; }
    if (c === '[') { // attribute selector: drop its content entirely
      let j = i, bq = null; for (; j < sel.length; j++) { const d = sel[j]; if (bq) { if (d === bq) bq = null; continue; } if (d === '"' || d === "'") bq = d; else if (d === ']') break; }
      out += ' '; i = j; continue;
    }
    if (c === '(') { depth++; continue; }
    if (c === ')') { depth--; continue; }
    if (!depth) out += c;
  }
  return out;
}
function deadSelector(sel) {
  const s = maskParens(sel.replace(/\/\*[\s\S]*?\*\//g, ''));
  for (const m of s.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) if (!produced(m[1])) return m[1];
  return null;
}
function splitTop(prelude) {
  const parts = []; let depth = 0, q = null, start = 0;
  for (let i = 0; i < prelude.length; i++) {
    const c = prelude[i];
    if (q) { if (c === q && prelude[i - 1] !== '\\') q = null; continue; }
    if (c === '"' || c === "'") q = c;
    else if (c === '/' && prelude[i + 1] === '*') { const e = prelude.indexOf('*/', i + 2); i = e < 0 ? prelude.length : e + 1; }
    else if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (c === ',' && !depth) { parts.push([start, i]); start = i + 1; }
  }
  parts.push([start, prelude.length]);
  return parts;
}

const CONDITIONAL = /^@(media|supports|layer|container|document|scope)\b/i;

function process1(text) {
  // Walk the stylesheet; collect edits [start, end, replacement].
  const edits = []; let removedRules = 0, trimmedSelectors = 0, removedImportant = 0;
  const stack = []; // {kind:'cond'|'other'|'rule', start, bodyStart}
  let i = 0, preludeStart = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (c === '/' && text[i + 1] === '*') { const e = text.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
    if (c === '"' || c === "'") { let j = i + 1; while (j < n && text[j] !== c) { if (text[j] === '\\') j++; j++; } i = j + 1; continue; }
    if (c === '{') {
      const prelude = text.slice(preludeStart, i);
      const trimmed = prelude.replace(/\/\*[\s\S]*?\*\//g, '').trim();
      const inOther = stack.some((f) => f.kind === 'other' || f.kind === 'rule');
      let kind;
      if (trimmed.startsWith('@')) kind = CONDITIONAL.test(trimmed) ? 'cond' : 'other';
      else kind = inOther ? 'other' : 'rule';
      stack.push({ kind, preludeStart, bodyStart: i + 1, prelude });
      preludeStart = i + 1; i++; continue;
    }
    if (c === '}') {
      const f = stack.pop();
      if (f && f.kind === 'rule') {
        const body = text.slice(f.bodyStart, i);
        if (!/[{}]/.test(body)) { // plain style rule (no nesting)
          const pre = f.prelude;
          // leading whitespace/comments belong to the gap, keep them
          const lead = pre.match(/^(\s*(?:\/\*[\s\S]*?\*\/\s*)*)/)[0];
          const selText = pre.slice(lead.length);
          const parts = splitTop(selText).map(([a, b]) => selText.slice(a, b));
          const dead = parts.map((p) => deadSelector(p));
          if (dead.every(Boolean)) {
            // remove from the start of the selector line to the closing brace (+ rest of line if empty)
            let s = f.preludeStart + lead.length;
            const lineStart = text.lastIndexOf('\n', s - 1) + 1;
            if (/^[ \t]*$/.test(text.slice(lineStart, s))) s = lineStart;
            let e = i + 1;
            const nl = text.indexOf('\n', e);
            if (nl >= 0 && /^[ \t]*$/.test(text.slice(e, nl))) e = nl + 1;
            else if (s !== lineStart) { /* rule shares its line: keep layout */ }
            edits.push([s, e, '', 'rule']);
            if (process.env.SHOW) console.log('   - ' + selText.trim().replace(/\s+/g, ' ').slice(0, 110) + '   [' + dead.find(Boolean) + ']');
            removedRules++; removedImportant += (body.match(/!\s*important/g) || []).length;
          } else if (dead.some(Boolean)) {
            const live = parts.filter((p, k) => !dead[k]);
            // keep each live selector's own leading layout; the first loses its leading space
            const trailWs = selText.match(/\s*$/)[0];
            let joined = live.map((p, k) => (k ? p : p.replace(/^\s+/, '')).replace(/\s+$/, '')).join(',');
            const s = f.preludeStart + lead.length;
            edits.push([s, i - body.length - 1, joined + trailWs, 'sel']);
            trimmedSelectors += parts.length - live.length;
            if (process.env.SHOW) parts.forEach((p, k) => dead[k] && console.log('   ~ ' + p.trim().replace(/\s+/g, ' ').slice(0, 110) + '   [' + dead[k] + ']'));
          }
        }
      }
      preludeStart = i + 1; i++; continue;
    }
    if (c === ';' && (!stack.length || stack[stack.length - 1].kind === 'cond')) { preludeStart = i + 1; }
    i++;
  }
  // apply edits from the end
  edits.sort((a, b) => b[0] - a[0]);
  let out = text;
  for (const [s, e, r] of edits) out = out.slice(0, s) + r + out.slice(e);
  // drop conditional at-rules left empty (only whitespace/comments inside)
  let prev;
  do {
    prev = out;
    out = out.replace(/(^|\n)([ \t]*)@(media|supports|container)\b[^{};]*\{\s*\}[ \t]*(?=\n|$)/g, '$1').replace(/\n{3,}/g, '\n\n');
  } while (out !== prev);
  return { out, removedRules, trimmedSelectors, removedImportant };
}

let T = { r: 0, s: 0, imp: 0, lines: 0 };
for (const f of files) {
  const text = fs.readFileSync(f, 'utf8');
  const { out, removedRules, trimmedSelectors, removedImportant } = process1(text);
  const dl = text.split('\n').length - out.split('\n').length;
  if (removedRules || trimmedSelectors) console.log(`${f}: ${removedRules} rules, ${trimmedSelectors} selectors, ${removedImportant} !important, ${dl} lines`);
  T.r += removedRules; T.s += trimmedSelectors; T.imp += removedImportant; T.lines += dl;
  if (write && out !== text) fs.writeFileSync(f, out);
}
console.log(`total: ${T.r} rules, ${T.s} selectors, ${T.imp} !important, ${T.lines} lines${write ? ' (written)' : ' (dry run)'}`);
