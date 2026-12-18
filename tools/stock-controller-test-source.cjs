/* Reconstruct the pre-C1 files from live production bodies, never the archive. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const map = require('./fixtures/stock-controller/split.json');
const template = require('./since-template.cjs');
/* frozen: the page-template hunks are put back first (byte-for-byte proofs). Without it, the code as it ships:
 * a relay or a recorded edit that the template rewrote has nothing left to put back, it is skipped. */
module.exports = function stockControllerSource(file = 'assets/stock.js', base = path.resolve(__dirname, '..'), frozen = false) {
  const raw = f => fs.readFileSync(path.join(base, f), 'utf8');
  const read = f => frozen ? template.undo(f, raw(f)) : raw(f);
  const converted = !frozen && template.files.length > 0;
  let source = read(file);
  /* Later edits to a moved file are recorded as { before, after } pairs: map.edits for
   * stock.js, map.fileEdits[file] for the others (the BL photo scan, 20 Nov 2026). */
  const edits = file === 'assets/stock.js' ? map.edits : ((map.fileEdits && map.fileEdits[file]) || []);
  for (const edit of [...edits].reverse()) {
    if (converted && edit.after.includes('rsVol')) continue;   // the converted loss journal keeps its « Vol » reason: strings and filter go together
    // Asset stamps are metadata, independent of the byte proof.
    const loose = value => value.replace(/\?v=\d+/g, '?v=N');
    if (source.includes(edit.after)) source = source.replace(edit.after, () => edit.before);
    else {
      const normalized = loose(source), needle = loose(edit.after), at = normalized.indexOf(needle);
      if (at < 0 && converted) continue;
      if (at < 0) throw new Error('Stock bridge changed: ' + edit.after);
      const pattern = new RegExp(edit.after.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/v=\d+/g, 'v=\\d+'));
      source = source.replace(pattern, () => edit.before);
    }
  }
  for (const part of map.parts) {
    const live = read(part.file);
    const index = (i, name) => {
      const at = name ? live.search(new RegExp(`(?:async )?function ${name}\\(`)) : -1;   // a signature the template changed
      return !converted ? i : at >= 0 ? at : template.liveIndex(part.file, live, i);
    };
    for (const fragment of [...part.fragments.map(f => ({ ...f, file: part.from || 'assets/stock.js' })), ...(part.extra || [])]) {
      if (fragment.file !== file) continue;
      if (!source.includes(fragment.replacement) && converted) continue;
      if (!source.includes(fragment.replacement)) throw new Error('Stock relay changed: ' + fragment.name);
      source = source.replace(fragment.replacement, () => live.slice(index(fragment.offset, fragment.name), index(fragment.offset + fragment.length)));
    }
  }
  for (const stamp of map.files[file]?.stamps || []) {
    const asset = stamp.split('?')[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    source = source.replace(new RegExp(asset + '\\?v=\\d+', 'g'), stamp);
  }
  return source;
};
