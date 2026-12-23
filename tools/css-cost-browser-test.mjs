/* La réécriture de tools/css-cost.mjs, jugée par le navigateur : mêmes éléments, même poids.
 *
 * Pour chaque règle de l'échantillon : `querySelectorAll` de l'ancienne et de la nouvelle doivent
 * rendre les mêmes éléments d'un arbre bâti pour elles, et chaque nouveau sélecteur doit perdre et
 * gagner contre une règle témoin du poids de l'ancien, exactement là où l'ancien perdait et gagnait. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
import { fix, rules, splitList, weight, unroll } from './css-cost.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const SAMPLE = [
  'body.skin :is(.a, .b, .c)',
  'body.skin[data-mode] :is(.a, .b:not(.quiet), .wrap > .c, .wrap [data-x] > .d > .e)',
  'body.skin :is(input, select, .field, .line input)',
  '.page :is(.a, .b):not(.quiet):not([hidden])',
  '.page :is(.a, .b)::after',
  '.page > :is(.a, .wrap .b)',
  ':where(.page) :where(b, strong, .a)',
  ':is(.a, .b, #one)',
  'body.skin :is(.wrap, .page) :is(h1, b):not(.quiet *, button *)',
  '.page :is(.a:has(> b), .b)',
  '.page :is(.a, .b) > :is(b, .c, i.d)',
  'html:not(.native) body :is(.page.page, .a:is(.b, .c))',
  '.page td:is(.a, .b)',
  '.page :is([data-x], [data-x] > [data-y="content"], .b)',
];
/** Un arbre qui contient, pour chaque sélecteur, un élément fait pour lui, et des voisins qui ne le sont pas. */
const BODY = `<main class="page" data-x><div class="wrap" data-x><div data-x><div class="d" data-x><p class="e">e</p><b class="c">c</b></div></div><p class="c">c</p><p class="b">b</p></div>
<div class="a quiet"><b class="c">x</b><i class="d">y</i><i>z</i></div><div class="a b"><b>b</b></div><div class="a c" hidden></div><div class="b quiet"><strong>s</strong><i class="c"></i></div>
<div class="line"><input class="a"><select></select><input></div><input class="field"><span class="field"></span><div class="page"><h1>t</h1><button><b>q</b></button><b class="quiet"><b>w</b></b></div>
<table><tbody><tr><td class="a">1</td><td>2</td><td class="b c">3</td></tr></tbody></table><section data-x><em data-y="content"></em><em data-y="other"></em></section><p id="one" class="b"></p></main><p class="a">hors page</p>`;

const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const S = suite('css-cost', { browser });
/** Les mêmes éléments ; et, pour chacun, le poids de chaque sélecteur mesuré contre une règle témoin. */
export async function compare(page, pairs) {
  return page.evaluate((pairs) => {
    const out = [], sheet = document.head.appendChild(document.createElement('style'));
    const plain = (s) => s.replace(/::?(before|after)\s*$/, ''), side = (s) => (/::?(before|after)\s*$/.exec(s) || [''])[0].trim() || null;
    const wins = (a, b, el, pseudo) => { sheet.textContent = `${a}{--p:a}${b}{--p:b}`; return getComputedStyle(el, pseudo).getPropertyValue('--p').trim(); };
    for (const { old, list, witness } of pairs) {
      const was = new Set(document.querySelectorAll(plain(old))), now = new Set(list.flatMap((s) => [...document.querySelectorAll(plain(s))]));
      const same = was.size === now.size && [...was].every((x) => now.has(x));
      const off = [];
      for (const s of [old, ...list]) {
        const el = document.querySelector(plain(s)); if (!el) continue;
        const ref = '*' + witness + (side(s) || '');
        if (wins(s, ref, el, side(s)) !== 'b' || wins(ref, s, el, side(s)) !== 'b') off.push(s);
      }
      out.push({ old, found: was.size, same, off, unseen: list.filter((s) => !document.querySelector(plain(s))) });
    }
    sheet.remove();
    return out;
  }, pairs);
}
const pairs = SAMPLE.map((old) => { const w = weight(old); return { old, list: (unrolled(old) || [old]), witness: ':not(#_)'.repeat(w[0]) + ':not(._)'.repeat(w[1]) + ':not(_)'.repeat(w[2] - (/::/.test(old) ? 1 : 0)) }; });
function unrolled(sel) { const { css, count } = fix(sel + '{}'); return count ? splitList(css.slice(0, css.lastIndexOf('{'))).map((x) => x.trim()) : null; }

await S.run('an unrolled rule keeps its elements and its weight', async (t) => {
  const page = t.watch(await browser.newPage());
  await page.setContent(`<!doctype html><html><head></head><body class="skin" data-mode="dark">${BODY}</body></html>`);
  const seen = await compare(page, pairs);
  for (const r of seen) {
    assert.ok(r.found > 0, r.old + ' : l\'arbre ne la met pas à l\'épreuve');
    assert.equal(r.same, true, r.old + ' : d\'autres éléments');
    assert.deepEqual(r.off, [], r.old + ' : un autre poids');
  }
  console.log(`  ✓ ${seen.length} règles, ${pairs.reduce((n, p) => n + p.list.length, 0)} sélecteurs dépliés, ${seen.reduce((n, r) => n + r.found, 0)} éléments`);
});

await S.run('what is left alone stays byte for byte', async () => {
  for (const css of ['.a:is(.b, .c){}', 'td:is(.b,.c) {}', '.x > *{}', '.a :is(.b){}', '@keyframes k{0%{top:0}50%, 60%{top:1px}}', '/* :is(.a,.b){ */ .c{content:":is(.a,.b){"}']) assert.equal(fix(css).css, css);
  const kept = fix('@media (min-width:1px){\n  body :is(\n    .a, .b,\n    .c\n  ) { color: red; }\n}\n.z{}');
  assert.equal(kept.css, '@media (min-width:1px){\n  body .a, body .b,\n  body .c { color: red; }\n}\n.z{}');
  assert.equal(rules(kept.css).length, 2);
  assert.equal(unroll('body :is(.a, .b) *'), null, 'a universal subject has nothing to be filed under');
  console.log('  ✓ the rest of the sheet is untouched');
});
await S.finish();
