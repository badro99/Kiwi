/* The kitchen screen as one text, for the suites that read its source:
 * kiwi-cuisine.html with assets/cuisine/ back in place (tools/page-test-source.cjs). */
'use strict';
const pageSource = require('./page-test-source.cjs');

function cuisineSource(root) { return pageSource('kiwi-cuisine.html', root); }

module.exports = cuisineSource;
module.exports.cuisineSource = cuisineSource;
module.exports.PARTS = pageSource.PAGES['kiwi-cuisine.html'];
