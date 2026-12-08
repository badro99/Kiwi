/* The operator console as one text, for the suites that read its source.
 *
 * Until 9 Dec 2026 kiwi-admin.html carried its styles and its 2 800-line
 * script inline. They now live in assets/admin/ (console.css, console-crm.css,
 * console-kit.js, console.js), loaded by plain <link>/<script src> tags at the
 * same places. A suite that read the page to check the console's code would now
 * read only the markup, and its absence checks would pass for nothing.
 *
 * adminConsoleSource() gives back the page with each of those tags replaced by
 * the file it loads, inline, where the tag stands: the same text the suites
 * read before the move, so every check keeps its meaning. It throws when a tag
 * it expects is missing, so a later rename cannot quietly empty the source. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PARTS = ['assets/admin/console.css', 'assets/admin/console-crm.css', 'assets/admin/console-kit.js', 'assets/admin/console.js'];

function adminConsoleSource(root = ROOT) {
  const html = fs.readFileSync(path.join(root, 'kiwi-admin.html'), 'utf8');
  const seen = [];
  const read = (rel) => { seen.push(rel); return fs.readFileSync(path.join(root, rel), 'utf8'); };
  const out = html
    .replace(/<link rel="stylesheet" href="(assets\/admin\/[\w-]+\.css)\?v=\d+" \/>/g, (_, rel) => '<style>\n' + read(rel) + '</style>')
    .replace(/<script src="(assets\/admin\/[\w-]+\.js)\?v=\d+"><\/script>/g, (_, rel) => '<script>\n' + read(rel) + '</script>');
  for (const rel of PARTS) if (!seen.includes(rel)) throw new Error('kiwi-admin.html no longer loads ' + rel + ': update tools/admin-console-test-source.cjs');
  return out;
}

module.exports = adminConsoleSource;
module.exports.adminConsoleSource = adminConsoleSource;
module.exports.PARTS = PARTS;
