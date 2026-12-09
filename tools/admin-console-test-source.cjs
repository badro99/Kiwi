/* The operator console as one text, for the suites that read its source:
 * kiwi-admin.html with assets/admin/ back in place (tools/page-test-source.cjs). */
'use strict';
const pageSource = require('./page-test-source.cjs');

function adminConsoleSource(root) { return pageSource('kiwi-admin.html', root); }

module.exports = adminConsoleSource;
module.exports.adminConsoleSource = adminConsoleSource;
module.exports.PARTS = pageSource.PAGES['kiwi-admin.html'];
