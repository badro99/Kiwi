#!/usr/bin/env node
/* Regenerates the printed logo bitmaps in assets/receipt-social.js.
 *
 * The receipt prints Facebook / Instagram / TikTok marks next to the shop's
 * @handle (receipt-social.js). The thermal head gets them as ESC * 33 bands,
 * precomputed here once so printing needs no canvas and a node test can read
 * the exact bytes. The shapes are the Simple Icons paths (CC0) already stored
 * in receipt-social.js: this tool reads them from there, rasterises each at
 * SIZE x SIZE dots in Chrome (Path2D, even-odd as the SVG would), and rewrites
 * the block between the BITMAPS markers.
 *
 *   node tools/build-receipt-social-icons.mjs
 *
 * Needs app/node_modules (puppeteer-core) and a local Chrome. Then run
 * node tools/bump-stamp.js assets/receipt-social.js.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const FILE = path.join(ROOT, 'assets/receipt-social.js');
const SIZE = 48;
const require = createRequire(path.join(ROOT, 'app/package.json'));
const puppeteer = require('puppeteer-core');

const src = fs.readFileSync(FILE, 'utf8');
const paths = {};
for (const m of src.matchAll(/^\s*(facebook|instagram|tiktok): '(M[^']+)'/gm)) paths[m[1]] = m[2];
if (Object.keys(paths).length !== 3) { console.error('paths not found in receipt-social.js'); process.exit(1); }

const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
const out = await page.evaluate((paths, S) => {
  const res = {};
  for (const [k, d] of Object.entries(paths)) {
    const c = document.createElement('canvas'); c.width = S; c.height = S;
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, S, S);
    x.scale(S / 24, S / 24); x.fillStyle = '#000'; x.fill(new Path2D(d));
    const px = x.getImageData(0, 0, S, S).data;
    const bytes = [];
    for (let band = 0; band < S; band += 24) {
      for (let col = 0; col < S; col++) {
        for (let slice = 0; slice < 3; slice++) {
          let bits = 0;
          for (let bit = 0; bit < 8; bit++) {
            const y = band + slice * 8 + bit;
            if (y < S && px[(y * S + col) * 4] < 128) bits |= 0x80 >> bit;
          }
          bytes.push(bits);
        }
      }
    }
    res[k] = bytes.map(b => b.toString(16).padStart(2, '0')).join('');
  }
  return res;
}, paths, SIZE);
/* The same marks at 24 dots, for the one-line socials under the shop name (socialAt 'top'). */
const SSIZE = 24;
const sout = await page.evaluate((paths, S) => {
  const res = {};
  for (const [k, d] of Object.entries(paths)) {
    const c = document.createElement('canvas'); c.width = S; c.height = S;
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, S, S);
    x.scale(S / 24, S / 24); x.fillStyle = '#000'; x.fill(new Path2D(d));
    const px = x.getImageData(0, 0, S, S).data;
    const bytes = [];
    for (let col = 0; col < S; col++) {
      for (let slice = 0; slice < 3; slice++) {
        let bits = 0;
        for (let bit = 0; bit < 8; bit++) { const y = slice * 8 + bit; if (px[(y * S + col) * 4] < 128) bits |= 0x80 >> bit; }
        bytes.push(bits);
      }
    }
    res[k] = bytes.map(b => b.toString(16).padStart(2, '0')).join('');
  }
  return res;
}, paths, SSIZE);
/* The footer contact icons (WhatsApp, phone): one 24-dot band, each in its own viewBox. */
const contact = {};
for (const m of src.matchAll(/^\s*(whatsapp|phone): \{ box: '([^']+)', d: '(M[^']+)' \}/gm)) contact[m[1]] = { box: m[2].split(' ').map(Number), d: m[3] };
if (Object.keys(contact).length !== 2) { console.error('contact paths not found in receipt-social.js'); process.exit(1); }
const CSIZE = 24;
const cout = await page.evaluate((icons, S) => {
  const res = {};
  for (const [k, { box, d }] of Object.entries(icons)) {
    const c = document.createElement('canvas'); c.width = S; c.height = S;
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, S, S);
    x.scale(S / box[2], S / box[3]); x.translate(-box[0], -box[1]); x.fillStyle = '#000'; x.fill(new Path2D(d));
    const px = x.getImageData(0, 0, S, S).data;
    const bytes = [];
    for (let col = 0; col < S; col++) {
      for (let slice = 0; slice < 3; slice++) {
        let bits = 0;
        for (let bit = 0; bit < 8; bit++) { const y = slice * 8 + bit; if (px[(y * S + col) * 4] < 128) bits |= 0x80 >> bit; }
        bytes.push(bits);
      }
    }
    res[k] = bytes.map(b => b.toString(16).padStart(2, '0')).join('');
  }
  return res;
}, contact, CSIZE);
await browser.close();

const block = '  /* BITMAPS (tools/build-receipt-social-icons.mjs) */\n  var SIZE = ' + SIZE + ';\n  var BITS = {\n' +
  Object.keys(paths).map(k => "    " + k + ": '" + out[k] + "',").join('\n') + '\n  };\n  /* /BITMAPS */';
const next = src.replace(/  \/\* BITMAPS[\s\S]*?\/\* \/BITMAPS \*\//, block);
if (next === src && !src.includes(block)) { console.error('BITMAPS markers not found'); process.exit(1); }
const cblock = '  /* CONTACT_BITMAPS (tools/build-receipt-social-icons.mjs) */\n  var CSIZE = ' + CSIZE + ';\n  var CBITS = {\n' +
  Object.keys(contact).map(k => "    " + k + ": '" + cout[k] + "',").join('\n') + '\n  };\n  /* /CONTACT_BITMAPS */';
const final = next.replace(/  \/\* CONTACT_BITMAPS[\s\S]*?\/\* \/CONTACT_BITMAPS \*\//, cblock);
if (!final.includes(cblock)) { console.error('CONTACT_BITMAPS markers not found'); process.exit(1); }
const sblock = '  /* SMALL_BITMAPS (tools/build-receipt-social-icons.mjs) */\n  var SSIZE = ' + SSIZE + ';\n  var SBITS = {\n' +
  Object.keys(paths).map(k => "    " + k + ": '" + sout[k] + "',").join('\n') + '\n  };\n  /* /SMALL_BITMAPS */';
const withSmall = final.replace(/  \/\* SMALL_BITMAPS[\s\S]*?\/\* \/SMALL_BITMAPS \*\//, sblock);
if (!withSmall.includes(sblock)) { console.error('SMALL_BITMAPS markers not found'); process.exit(1); }
fs.writeFileSync(FILE, withSmall);
console.log('receipt-social.js: ' + Object.keys(out).join(', ') + ' at ' + SIZE + ' dots; ' + Object.keys(cout).join(', ') + ' at ' + CSIZE + ' dots');
