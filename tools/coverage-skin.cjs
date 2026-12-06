/* Coverage skin witness · a till cell counts for a design only when the page
 * itself painted that design (r22, skins#A2 + gate#A1).
 *
 * A `// coverage:` annotation is reached before the page loads, so it proves the
 * suite opened the surface, not which design answered: a classic run and a
 * Design 2027 run of the same till reach the same cell. Since 26 Nov 2026 every
 * client runs 2027 (CLAUDE.md §4), so a required till cell must also prove the
 * 2027 branch ran. After the till is open a suite calls
 *   await witnessSkin(page, 'caisse-restaurant|fr|desktop')
 * which reads, from the page and without side effects, whether the 2027 kit
 * holds the till (its frame flag `tillKit` and a painted <k-bill>), records
 * `skin:<cell>|2027` or `skin:<cell>|classic` in the coverage ledger
 * (tools/coverage-probe.mjs), and returns the skin so the suite can assert it.
 * tools/coverage-required.json lists the cells under `skins`; requiredKeys()
 * is what the full gate (tools/check.js) demands. */
'use strict';

const skinKey = (cell, skin) => `skin:${cell}|${skin}`;

/* Read in the page: no call into tillKitOn(), which would mount the kit. */
function readSkin() {
  const frame = typeof tillKit !== 'undefined' && !!tillKit; // eslint-disable-line no-undef
  const bill = document.querySelector('k-bill');
  const painted = !!bill && !bill.hidden && !!customElements.get('k-bill') && bill.getClientRects().length > 0;
  return frame && painted ? '2027' : 'classic';
}

async function witnessSkin(page, cell) {
  const skin = await page.evaluate(readSkin);
  if (typeof globalThis.__kiwiCoverageCell === 'function') globalThis.__kiwiCoverageCell(skinKey(cell, skin));
  return skin;
}

/* Every key the full gate requires: the French cells, then each cell's skins. */
function requiredKeys(required) {
  const need = [];
  for (const row of required.required || []) for (const v of row.viewports) need.push(`${row.surface}|${row.locale}|${v}`);
  for (const s of required.skins || []) need.push(skinKey(s.cell, s.skin));
  return need;
}

module.exports = { skinKey, readSkin, witnessSkin, requiredKeys };
