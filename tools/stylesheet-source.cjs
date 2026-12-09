/* Kiwi · stylesheet-source.cjs · read a stylesheet that was split, whole.
 *
 * The big stylesheets were cut at top-level seams into a first file that
 * keeps its name and continuation files linked right after it, in order
 * (tools/stylesheet-parts.json; tools/stylesheet-parts-test.mjs holds the
 * links). A source test that looks for a rule in « design-vexel.css » means
 * the stylesheet, not the first file of it: it reads it here.
 *
 *   const { readStylesheet } = require('./stylesheet-source.cjs');
 *   import { readStylesheet } from './stylesheet-source.cjs';   // ESM
 *   readStylesheet('assets/design-vexel.css')   // the file, then its parts
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const PARTS = JSON.parse(fs.readFileSync(path.join(__dirname, 'stylesheet-parts.json'), 'utf8')).parts;

const partsOf = (rel) => [rel, ...(PARTS[rel] || [])];
const readStylesheet = (rel, root = ROOT) => partsOf(rel).map((r) => fs.readFileSync(path.join(root, r), 'utf8')).join('\n');

module.exports = { readStylesheet, partsOf, PARTS };
