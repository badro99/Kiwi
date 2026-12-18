/* Read the actual moved bodies and rebuild the table closure for historical VM/source suites.
 * A moved body is found by its name, from its first line to the next one's, so a page that
 * was reworked since the split still reads; `undo` (tools/since-template.cjs) gives the move
 * proof the code as it was split. */
'use strict';
const fs = require('fs');
const path = require('path');
const asIs = (file, source) => source;
/* names in file order -> their bodies; the last one ends where the factory returns. */
function bodies(source, names, end) {
  const starts = names.map((name) => {
    const at = source.indexOf('\n' + name + (/^function /.test(name) ? '(' : ' ')) + 1;
    if (at < 1) throw new Error('Table body missing: ' + name);
    return at;
  });
  return starts.map((at, k) => {
    const last = k + 1 === starts.length, stop = last ? end : starts[k + 1];
    if (stop <= at) throw new Error('Table bodies reordered: ' + names[k]);
    return last ? source.slice(at, stop).trimEnd() : source.slice(at, stop - 2);   // joined by one empty line
  });
}
function tableOwnerSource(root = path.resolve(__dirname, '..'), undo = asIs) {
  const read = file => undo(file, fs.readFileSync(path.join(root, file), 'utf8'));
  const map = JSON.parse(fs.readFileSync(path.join(root, 'tools/fixtures/pages/tables-operations.json'), 'utf8'));
  const part = read('assets/pages/tables-operations.js');
  if (!part.startsWith(map.prefix) || !part.endsWith(map.suffix)) throw new Error('Table operations wrapper changed');
  let core = read('assets/pages/tables.js');
  if (!core.includes(map.bind + '\n' + map.anchor)) throw new Error('Table operations binding changed');
  core = core.replace(map.bind + '\n' + map.anchor, map.anchor);
  const moved = bodies(part, map.fragments.map(f => 'function ' + f.name), part.length - map.suffix.length);
  map.fragments.forEach((f, k) => {
    const body = moved[k];
    if (!body.startsWith(f.bodyPrefix) || !body.endsWith(f.bodySuffix)) throw new Error('Table action wrapper changed');
    if (!core.includes(f.replacement)) throw new Error('Table operations forwarding changed');
    core = core.replace(f.replacement, () => body.slice(f.bodyPrefix.length, f.bodySuffix ? -f.bodySuffix.length : undefined));
  });
  return core;
}
module.exports = function tablesSource(root = path.resolve(__dirname, '..'), undo = asIs) {
  const raw = file => fs.readFileSync(path.join(root, file), 'utf8');
  const map = JSON.parse(raw('tools/fixtures/pages/tables.json'));
  let table = tableOwnerSource(root, undo);
  /* The binding lists what the owner lends to its drawing factory: that list may move. */
  const bindingEnd = table.indexOf('\n  }));\n}\n') + '\n  }));\n}\n'.length;
  const opening = map.binding.slice(0, map.binding.indexOf('.drawing({'));
  if (!table.startsWith(map.prefix + opening) || !table.endsWith(map.suffix)) throw new Error('Table owner wrapper changed');
  table = table.slice(bindingEnd, -map.suffix.length);
  for (const [file, returns] of [
    ['assets/pages/tables-data.js', map.dataSuffix],
    ['assets/pages/tables-drawing.js', map.drawingSuffix],
  ]) {
    const source = undo(file, raw(file));
    if (!source.endsWith(returns)) throw new Error('Table part wrapper changed: ' + file);
    const own = map.fragments.filter(f => f.file === file);
    const names = own.map(f => f.replacement.match(/^(?:function|const) \w+/)[0]);
    bodies(source, names, source.length - returns.length).forEach((body, k) => {
      if (!table.includes(own[k].replacement)) throw new Error('Table forwarding binding changed');
      table = table.replace(own[k].replacement, () => body);
    });
  }
  const core = raw('assets/pages-pro.js');
  const start = core.indexOf(map.pre);
  if (start < 0) throw new Error('Table/menu common preamble changed');
  // Historical suites execute the table owner eagerly, so retain its handler rather than installing its lazy stub.
  return (core.slice(0, start) + map.pre + table + core.slice(start + map.pre.length))
    .replace(/^    \{ url: 'assets\/pages\/tables\.js\?v=\d+'[^\n]+\n/m, '');
};

module.exports.tableOwnerSource = tableOwnerSource;
