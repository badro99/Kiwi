/* The real shared kit of the Stock and Menu pages (assets/catalog-workspace.js), for tests that run one part alone. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
/* bare: a fake root without a DOM; replace() then only sets its HTML. */
module.exports = function catalogKit(window = {}, { bare } = {}) {
  const inner = { KiwiI18n: window.KiwiI18n, KiwiNumber: window.KiwiNumber, Kiwi: window.Kiwi };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../assets/catalog-workspace.js'), 'utf8'), { window: inner, document: {}, requestAnimationFrame: () => 0 });
  return bare ? { ...inner.KiwiCatalogUI, replace: (root, html) => { root.innerHTML = html; } } : inner.KiwiCatalogUI;
};
