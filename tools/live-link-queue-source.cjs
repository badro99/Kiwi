/* Reconstruction des corps réels pour les tests historiques d'extraction. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
/* kept-ledger.js est un vrai module ES : ici, son corps prend la place de l'import. */
function keptLedger(text) {
  const body = fs.readFileSync(path.join(root, 'assets/live-link/kept-ledger.js'), 'utf8').replace('export const keptLedger', 'const keptLedger');
  return text.replace(/^import \{ keptLedger \} from '\.\/live-link\/kept-ledger\.js(?:\?v=\d+)?';\n/m, () => 'var keptLedger = (function () {\n' + body + '\nreturn keptLedger;\n})();\n');
}
function source(file) {
  const part = fs.readFileSync(path.join(root, 'assets/live-link/queue-store.js'), 'utf8');
  const bodies = new Map([...part.matchAll(/\/\* <<queue:([^>]+)>> \*\/\n([\s\S]*?)\n\/\* <<\/queue:\1>> \*\//g)].map(m => [m[1], m[2].replace(/\bctx\.(\w+)/g, '$1').replace('ack(row.id, row.leaseToken)', 'O.acknowledge(row.id, row.leaseToken)')]));
  let core = fs.readFileSync(file, 'utf8').replace(/^import \{\} from '\.\/live-link\/queue-store\.js(?:\?v=\d+)?';\n/m, '');
  core = fs.readFileSync(path.join(root, 'assets/live-link/sale-identity.js'), 'utf8') + '\n' + core.replace(/^import \{\} from '\.\/live-link\/sale-identity\.js(?:\?v=\d+)?';(?: import \{\} from '\.\/live-link\/recovery-loader\.js(?:\?v=\d+)?';)?\n/m, '');
  core = keptLedger(core).replace(/  \/\* <<queue-owner>> \*\/[\s\S]*?  \/\* <<\/queue-owner>> \*\//, () => bodies.get('state:0'));
  core = core.replace(/\/\* <<queue:([^>]+)>> \*\//g, (_, tag) => bodies.get(tag));
  core = core.replace(/function (\w+)\(\.\.\.args\) \{ return saleQueue\.\w+\(\.\.\.args\); \}/g, (_, name) => bodies.get(name));
  return core.replace('pending: function () { return saleQueue.count(); },', 'pending: function () { return queueStatus().total; },');
}
module.exports = { source, keptLedger };
