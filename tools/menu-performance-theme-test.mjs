import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const window = {}, sheets = [];
const read = f => fs.readFileSync(f, 'utf8');
vm.runInNewContext(read('assets/restaurant-menu/styles.js'), { window, document: { createElement: () => ({}), head: { appendChild: s => sheets.push(s.textContent) } } });
const parts = window.KiwiMenuWorkspaceParts.styles({ $: () => null });
parts.performanceStyle();
const css = sheets.join('');
const rule = selector => css.match(new RegExp(selector.replaceAll('.', '\\.') + '\\{([^}]+)\\}'))?.[1] || '';
/* The matrix is .rmw-mx since « Les plats qui comptent » (assets/restaurant-menu-workspace.js); its x axis is a number line, never mirrored. */
assert.match(rule('.rmw-mx-plot'), /background:var\(--surface\)/);
assert.match(rule('.rmw-mx-dot'), /background:var\(--q\)/);
for (const [kind, token] of [['star', 'atlas'], ['plow', 'warning'], ['puzzle', 'info'], ['dog', 'danger']]) {
  assert.equal(rule('.rmw-mx-dot.' + kind), `--q:var(--${token})`);
}
const plotCss = (css.match(/\.rmw-mx[^{}]*\{[^{}]*\}/g) || []).join('\n');
assert.doesNotMatch(plotCss, /#(?!fff\b)[\da-f]{3,8}\b|text-align:(?:left|right)/i);
const theme = read('assets/theme.css');
assert.match(theme, /html\[data-theme="dark"\]/);
for (const token of ['paper', 'danger', 'info']) {
  const value = source => source.match(new RegExp('--' + token + ':\\s*([^;]+)'))[1];
  assert.notEqual(value(theme), value(read('assets/tokens.css')), token + ' follows existing dark tokens');
}
console.log('PASS menu plot: real emitted CSS uses paper, existing quadrant tokens and logical placement; dark token overrides retained');
