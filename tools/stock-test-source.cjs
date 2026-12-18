/* Source des tests historiques : reconstruction depuis les parties LIVRÉES,
 * jamais depuis la référence figée. Les corps restent dans leur ordre initial. */
'use strict';
const fs = require('fs');
const path = require('path');
const map = require('./fixtures/stock/split.json');
const root = path.resolve(__dirname, '..');
function functions(base = root, frozen = false) {
  const parts = Object.fromEntries(map.groups.map(g => [g, require('./stock-controller-test-source.cjs')(`assets/stock/${g}.js`, base, frozen)]));
  return map.moved.map(m => {
    /* Retirée par le gabarit de page : plus rien à remettre dans la page livrée. */
    if (!frozen && !new RegExp(`function ${m.name}\\(`).test(parts[m.group])) return null;
    // Les limites nommées survivent aux modifications ultérieures du corps.
    const source = parts[m.group];
    const siblings = map.moved.filter(x => x.group === m.group && (frozen || new RegExp(`function ${x.name}\\(`).test(source)));
    const next = siblings[siblings.indexOf(m) + 1];
    const declaration = new RegExp(`(?:async )?function ${m.name}\\(`).exec(source);
    if (!declaration) throw new Error('Fonction stock absente : ' + m.name);
    const end = next ? source.lastIndexOf('\n\n  ', source.indexOf(`function ${next.name}(`)) : source.lastIndexOf('\n\n  return {');
    let body = source.slice(declaration.index, end);
    // Seules les références aux let du noyau ont été qualifiées.
    const mutable = new Set(m.edits.map(e => e.before));
    for (const name of mutable) {
      body = body.replaceAll(`${name}: S.${name}`, name).replaceAll(`S.${name}`, name);
    }
    return { ...m, body };
  }).filter(Boolean);
}
/* frozen : la page telle qu'avant le gabarit de page (tools/since-template.cjs), pour les preuves à l'octet. */
function stockSource(base = root, frozen = false) {
  let core = require('./stock-controller-test-source.cjs')('assets/stock.js', base, frozen);
  /* Second stage: the FR/EN/AR string pack lives in assets/stock/strings.js. */
  const stage2 = require('./fixtures/stock-strings/split.json');
  for (const seg of stage2.segments) {
    const live = fs.readFileSync(path.join(base, seg.file), 'utf8'), part = frozen ? require('./since-template.cjs').undo(seg.file, live) : live;
    const a = '  /* stock-part:' + seg.name + ' */\n', b = '  /* /stock-part:' + seg.name + ' */';
    if (!core.includes(seg.relay)) throw new Error('Relais stock absent : ' + seg.name);
    core = core.replace(seg.relay, () => part.slice(part.indexOf(a) + a.length, part.indexOf(b)));
  }
  /* The loader block names each part with its ?v= stamp; a stamp bump must not
     break the reconstruction, so match the block with any stamp numbers. */
  const loose = (text) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\?v=\d+/g, '\\?v=\\d+'));
  core = core.replace(loose(map.glue + '\n'), '').replace(loose(map.handlerGlue), '');
  for (const m of functions(base, frozen)) {
    const stub = `function ${m.name}(...args) { return stockParts.${m.group}.${m.name}.apply(this, args); }`;
    if (core.includes(stub)) { core = core.replace(stub, m.body); continue; }
    /* A relay that grew into a wrapper (renderSuppliers, 29 Nov 2026: the ledger
       paints in Stock › Fournisseurs, the part only when the module is off) keeps
       calling the part by `stockParts.<group>.<name>`: inline the part's body under
       its own name and point those calls at it. */
    const ref = `stockParts.${m.group}.${m.name}`, own = `__stockPart_${m.name}`;
    if (!core.includes(ref)) throw new Error('Relais stock absent : ' + m.name);
    const at = core.indexOf(`function ${m.name}(`);
    if (at < 0) throw new Error('Relais stock absent : ' + m.name);
    core = (core.slice(0, at) + m.body.replace(`function ${m.name}(`, `function ${own}(`) + '\n\n  ' + core.slice(at)).replaceAll(ref, own);
  }
  return core;
}
module.exports = stockSource;
module.exports.functions = functions;
