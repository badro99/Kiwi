/* The real shared kit of the Stock and Menu pages (assets/catalog-workspace.js), for tests that run one part alone. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
/* bare: a fake root without a DOM; replace() then only sets its HTML. */
module.exports = function catalogKit(window = {}, { bare } = {}) {
  const inner = { KiwiI18n: window.KiwiI18n, KiwiNumber: window.KiwiNumber, Kiwi: window.Kiwi };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../assets/catalog-workspace.js'), 'utf8'), { window: inner, document: {}, requestAnimationFrame: () => 0 });
  return bare ? { ...inner.KiwiCatalogUI, replace: (root, html) => { root.innerHTML = html; }, settle() {} } : inner.KiwiCatalogUI;
};
/* What a page module finds in the browser before it draws: the kit above, and the shared page header
   (assets/ux.js) as plain markup. Call it on the fake window just before loading the module. */
module.exports.page = (window) => {
  window.Kiwi = window.Kiwi || {};
  window.Kiwi.pageHead = window.Kiwi.pageHead || ((o) => `<div data-zone="head"><h1>${o.title || ''}</h1><p>${o.subtitle || ''}</p>${o.actions || ''}</div>`);
  window.Kiwi.pageMore = window.Kiwi.pageMore || ((html) => html);
  window.KiwiCatalogUI = window.KiwiCatalogUI || module.exports(window, { bare: true });
};
