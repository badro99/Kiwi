/* Reconstruit l’ordre lexical original depuis les corps de production. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const map = require('./fixtures/menu-workspace/split.json');
/* since(file, source) : le code livré par défaut ; la preuve de découpe passe `undo`
 * (tools/since-template.cjs) pour relire le code d'avant le gabarit de page. */
module.exports = function menuWorkspaceSource(since = (_file, source) => source) {
  const read = (file) => since(file, fs.readFileSync(path.join(root, file), 'utf8'));
  let source = read('assets/restaurant-menu-workspace.js');
  for (const segment of map.segments) {
    const part = read(segment.file);
    const start = '  /* menu-part:' + segment.name + ' */\n';
    const end = '  /* /menu-part:' + segment.name + ' */';
    /* Le relais d'aujourd'hui peut rendre moins de fonctions que celui de la découpe. */
    const relay = source.includes(segment.relay) ? segment.relay : new RegExp('  const \\{[^}]*\\} = window\\.KiwiMenuWorkspaceParts\\.' + segment.name + '\\(.*\\n');
    source = source.replace(relay, () => part.slice(part.indexOf(start) + start.length, part.indexOf(end)));
  }
  return source;
};
