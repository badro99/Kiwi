/* Reassemble only live fragments before the older core offset proof runs. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
function metadata() { return JSON.parse(read('tools/fixtures/home-split/split.json')); }
function source() {
  const map = metadata(), fragments = new Map();
  for (const part of map.parts) {
    const text = read(part.file);
    if (!text.startsWith(part.prefix) || !text.endsWith(part.suffix)) throw new Error('Home wrapper changed: ' + part.name);
    for (const [i, f] of part.fragments.entries()) {
      const anchor = name => { const fn = text.indexOf('function ' + name + '('); return fn < 0 ? text.indexOf('const ' + name + ' =') : fn; };
      const start = anchor(f.name), end = i + 1 < part.fragments.length ? anchor(part.fragments[i + 1].name) : text.length - part.suffix.length;
      if (start < 0 || end < start) throw Error('Missing home fragment: ' + f.name);
      fragments.set(f.name, text.slice(start, end));
    }
  }
  return map.head + map.order.map(name => fragments.get(name)).join('') + map.tail;
}
function live() { return metadata().parts.map(p => read(p.file)).join('\n') + '\n' + read('assets/daterange/renderers.js'); }
/* 24 déc. 2026 · le jour de chaque vente, sans relire le fuseau et l'heure de bascule à chacune
 * (home-sale-days-test.mjs) : [maintenant, à la découpe]. */
const SINCE = [
  [`    /* Les bornes des journées, lues une fois. Demander son jour à chaque vente relisait le fuseau et
       l'heure de bascule 10 000 fois : 0,4 s figée sur un téléphone à chaque « 30 jours ». */
    const out = new Array(days).fill(0), slug = __state.activeMerchantSlug(), startDay = merchantDayKey(start, slug);
    const edge = Array.from({ length: days + 1 }, (_, i) => __state.merchantDayBounds(__state.addMerchantDays(startDay, i), slug).from);
    list.forEach(e => {
      const ts = +e.ts || 0;
      if (ts < start || ts >= edge[days]) return;
      let i = Math.min(days - 1, Math.max(0, Math.floor((ts - edge[0]) / 864e5)));
      while (i > 0 && ts < edge[i]) i--;
      while (i < days - 1 && ts >= edge[i + 1]) i++;
      out[i] += (+e.amount || 0);
    });
`,
   `    const out = new Array(days).fill(0);
    const startDay = merchantDayKey(start, __state.activeMerchantSlug());
    list.forEach(e => {
      const ts = +e.ts || 0;
      if (ts >= start) {
        const day = merchantDayKey(ts, __state.activeMerchantSlug());
        const idx = Math.round((Date.parse(day + 'T00:00:00Z') - Date.parse(startDay + 'T00:00:00Z')) / 864e5);
        if (idx >= 0 && idx < days) out[idx] += (+e.amount || 0);
      }
    });
`],
  [`    let open = { from: 0, to: 0 };   // la journée de la vente précédente : son jour n'est redemandé qu'en la quittant
    __state.realSalesList().forEach((e) => {
      const ts = +e.ts || 0;
      if (ts < from || ts >= to || (ts >= open.from && ts < open.to)) return;
      const day = merchantDayKey(ts, slug);
      days.add(day); open = __state.merchantDayBounds(day, slug);
    });
`,
   `    __state.realSalesList().forEach((e) => {
      const ts = +e.ts || 0;
      if (ts >= from && ts < to) days.add(merchantDayKey(ts, slug));
    });
`],
];
function normalize(text) {
  /* Le fichier d'avant la découpe n'avait pas __state (core-split-test.mjs) : les deux écritures. */
  const plain = (code) => code.replaceAll('__state.', '');
  for (const [now, then] of SINCE) text = text.replace(now, () => then).replace(plain(now), () => plain(then));
  return text.replace(/try \{ return c \? c\.derive\(data, ctx\) : \(data\[k\] \|\| null\); \}\n      catch \(_\) \{ return \{text: '·', unit: '', delta: null\}; \}/g, 'return c ? c.derive(data, ctx) : (data[k] || null);')
    .replaceAll(".catch(() => { e.data = null; e.error = 'unavailable'; e.changed = true; })", ".catch(() => { if (!e.data) { e.error = 'unavailable'; e.changed = true; } })")
    /* 23 déc. 2026 · un seul compte à la fois sur un chiffre (dark-startup-browser-test.mjs). */
    .replace(/ *\/\* Un seul compte à la fois[\s\S]*?const run = el\.__kiwiNumRun = \(el\.__kiwiNumRun \|\| 0\) \+ 1;\n/, '')
    .replace('      if (el.__kiwiNumRun !== run || el.isConnected === false) return;\n', '')
    .replace(/( *)((?:__state\.)?)animateNumber\(vEl, (?:__state\.)?parseAmountFromEl\(vEl\), val, \{ duration: animate \? 720 : 0, format: fmtV \}\);\n/,
      "$1if (animate) $2animateNumber(vEl, $2parseAmountFromEl(vEl), val, { duration: 720, format: fmtV });\n$1else vEl['inner' + 'HTML'] = fmtV(val);\n");
}
module.exports = { source, live, metadata, normalize };
