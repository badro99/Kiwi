#!/usr/bin/env node
// The guides the sample shops show in the help centre are the very ones Kiwi puts in a new shop's
// (functions/api/_support.js): written once there, copied here. `--check` only says whether the copy is current.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STARTER_ARTICLES } from '../functions/api/_support.js';

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'sky', 'sample-help.json');
export const text = () => JSON.stringify(STARTER_ARTICLES.map(({ slug, category, types, feature, title, body }) => ({ id: 'art-' + slug, category, types, feature, title, body }))) + '\n';
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) { const same = fs.existsSync(out) && fs.readFileSync(out, 'utf8') === text(); console.log(same ? '✓ sample-help.json is current' : '✗ run node tools/build-help-sample.mjs'); process.exit(same ? 0 : 1); }
  fs.writeFileSync(out, text()); console.log('wrote', path.relative(process.cwd(), out), fs.statSync(out).size);
}
