/* Page template (docs/specs/page-template.md, 18 Dec 2026): the Stock, Menu and floor plan pages were rewritten on
 * the shared parts after their files had been split. The split proofs compare with frozen originals, which never move:
 * tools/fixtures/since-template.json records, per file, the [now, then] hunks the conversion changed.
 *   undo(file, source)       puts those hunks back: for the byte-for-byte proofs only;
 *   liveIndex(file, live, i) says where an index of the undone text sits in the code as it ships. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const pairs = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/since-template.json'), 'utf8'));
function hunks(file, source) {
  let from = 0;
  return (pairs[file] || []).map(([recorded, then]) => {
    /* A version stamp inside a hunk moves on every bump: it is not a change of the hunk. */
    const hit = /\?v=\d+/.test(recorded) && new RegExp(recorded.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/v=\d+/g, 'v=\\d+')).exec(source);
    const now = hit ? hit[0] : recorded, at = source.indexOf(now, from);
    if (at < 0 || source.indexOf(now, at + 1) >= 0) throw new Error(file + ': a template hunk changed, record it again: ' + now.slice(0, 80));
    from = at + now.length;
    return { at, now, then };
  });
}
function undo(file, source) {
  let out = '', from = 0;
  for (const h of hunks(file, source)) { out += source.slice(from, h.at) + h.then; from = h.at + h.now.length; }
  return out + source.slice(from);
}
function liveIndex(file, live, index) {
  let shift = 0;
  for (const h of hunks(file, live)) {
    const then = h.at + shift;
    if (index <= then) break;
    if (index < then + h.then.length) return h.at + h.now.length;
    shift += h.then.length - h.now.length;
  }
  return index - shift;
}
module.exports = { undo, liveIndex, files: Object.keys(pairs) };
