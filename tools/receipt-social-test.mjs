#!/usr/bin/env node
// The receipt's « réseaux » line (Réglages › Reçu) that carries an @account
// prints as a small block: a dotted rule, « Suivez-nous · Instagram & TikTok »,
// the account in double size, a dotted rule. Mabs Outfitters asked for
// @mabs.outfitters « very cutely » on 28 Nov 2026. A line without @ stays the
// free line it always was.
// With assets/receipt-social.js loaded (both shells), the networks named on
// the line print as their logos (Simple Icons, ESC * 33 bands) between
// « Suivez-nous » and the account; without it the names stay as text.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

function realm(withLogos) {
  const storage = new Map();
  const document = { readyState: 'loading', addEventListener() {}, getElementById() { return null; }, createElement() { return {}; } };
  const window = { document };
  const context = vm.createContext({
    window, document, console,
    localStorage: { getItem(k) { return storage.get(k) || null; }, setItem(k, v) { storage.set(k, String(v)); }, removeItem(k) { storage.delete(k); } },
    sessionStorage: { getItem() { return null; }, setItem() {} },
    setTimeout() { return 0; }, clearTimeout() {}, Uint8Array, Uint8ClampedArray, Promise, Date,
  });
  vm.runInContext(read('assets/escpos.js'), context);
  vm.runInContext(read('assets/barcode.js'), context);
  vm.runInContext(read('assets/qrcode.js'), context);
  vm.runInContext(read('assets/receipt.js'), context);
  if (withLogos) vm.runInContext(read('assets/receipt-social.js'), context);
  return window.KiwiReceipt;
}

const R = realm();
const SALE = { ref: '2055', ts: Date.UTC(2026, 10, 27, 22, 11), cashier: 'Touaiba',
  lines: [{ qty: 1, name: 'ESP/0014 TU · Transparent', total: 282 }], subtotal: 282, total: 282,
  pay: [{ label: 'Carte bancaire', amount: 282 }] };
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };
const docWith = (social) => { const d = R.build(SALE, { ticketCode: true }); d.foot.social = social; return d; };
const latin = (bytes) => Buffer.from(bytes).toString('latin1');
const at = (bytes, text) => latin(bytes).indexOf(text);

ok('printed: label, then the account in double width and height, between two dotted rules', () => {
  const bytes = Array.from(R.escpos(docWith('Instagram & TikTok @mabs.outfitters')));
  const s = latin(bytes);
  const label = s.indexOf('Suivez-nous · Instagram & TikTok'), handle = s.indexOf('@mabs.outfitters');
  assert.ok(label > 0 && handle > label, 'label before the account');
  const before = bytes.slice(Math.max(0, handle - 12), handle);
  assert.ok(before.some((b, i) => b === 0x1D && before[i + 1] === 0x21 && before[i + 2] === 0x11), 'GS ! 0x11: double width and height just before the account');
  assert.equal((s.match(/· · · · · · · ·/g) || []).length, 2, 'two dotted rules');
  assert.ok(handle < s.indexOf('Powered by kiwi-os.com'), 'above the Kiwi credit');
});

ok('the account alone gets « Suivez-nous » and no stray separators', () => {
  const s = latin(Array.from(R.escpos(docWith('@mabs.outfitters'))));
  assert.ok(s.includes('Suivez-nous\n') || s.includes('Suivez-nous\r\n') || /Suivez-nous[^·]/.test(s), 'plain Suivez-nous');
  assert.ok(!s.includes('Suivez-nous · ·') && !s.includes('Suivez-nous ·  '));
});

ok('the on-screen ticket shows the same block', () => {
  const html = R.html(docWith('Instagram · TikTok : @mabs.outfitters'));
  assert.ok(/kr-social[^>]*>Suivez-nous · Instagram · TikTok</.test(html), html.match(/kr-social[^<]*<?[^<]*/)?.[0]);
  assert.ok(/kr-handle[^>]*>@mabs\.outfitters</.test(html));
});

ok('a line without @ prints as before', () => {
  const s = latin(Array.from(R.escpos(docWith('facebook.com/mabs'))));
  assert.ok(s.includes('facebook.com/mabs') && !s.includes('Suivez-nous'));
});

ok('a long account that cannot fit twice as wide keeps the height only', () => {
  const bytes = Array.from(R.escpos(docWith('@' + 'a'.repeat(28))));
  const i = at(bytes, '@aaaa');
  const before = bytes.slice(Math.max(0, i - 12), i);
  assert.ok(before.some((b, k) => b === 0x1D && before[k + 1] === 0x21 && before[k + 2] === 0x01), 'GS ! 0x01: double height only');
});

// — the logos (receipt-social.js) —
const L = realm(true);
const docL = (social) => { const d = L.build(SALE, { ticketCode: true }); d.foot.social = social; return d; };
const bands = (bytes) => { const out = []; for (let i = 0; i < bytes.length - 4; i++) if (bytes[i] === 0x1B && bytes[i + 1] === 0x2A && bytes[i + 2] === 33) out.push({ i, w: bytes[i + 3] | (bytes[i + 4] << 8) }); return out; };

ok('logos: three networks print as one row of ESC * 33 bands between « Suivez-nous » and the account', () => {
  const bytes = Array.from(L.escpos(docL('Facebook, Instagram & TikTok @mabs.outfitters')));
  const s = latin(bytes);
  const label = s.indexOf('Suivez-nous'), handle = s.indexOf('@mabs.outfitters');
  assert.ok(label > 0 && handle > label);
  assert.ok(!s.includes('Suivez-nous · Facebook'), 'the names are not printed as text once they are logos');
  const b = bands(bytes).filter((x) => x.i > label && x.i < handle);
  assert.equal(b.length, 1, 'one 24-dot band (24-dot logos, Mabs 7 Dec 2026: 48 was too big)');
  assert.ok(b.every((x) => x.w === 3 * 24 + 2 * 16), 'three logos and two gaps wide');
  const ink = bytes.slice(b[0].i + 5, b[0].i + 5 + b[0].w * 3).filter(Boolean).length;
  assert.ok(ink > 100, 'the band carries ink');
  assert.ok(s.indexOf('\x1B2', b[0].i) > 0 && s.indexOf('\x1B2', b[0].i) < handle, 'ESC 2 restores line spacing before the account');
});

ok('logos: only the networks named, in the order written, short names understood', () => {
  const one = bands(Array.from(L.escpos(docL('insta @mabs.outfitters'))));
  assert.equal(one.length, 1); assert.equal(one[0].w, 24);
  const two = L.html(docL('tik tok et FB @mabs.outfitters'));
  const labels = [...two.slice(two.indexOf('kr-icons'), two.indexOf('kr-handle')).matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(labels, ['TikTok', 'Facebook']);
});

ok('logos: other words stay in the label, a line with no network prints no row', () => {
  const s = latin(Array.from(L.escpos(docL('Retrouvez-nous sur Instagram @mabs.outfitters'))));
  assert.ok(s.includes('Suivez-nous · Retrouvez-nous sur'));
  const none = Array.from(L.escpos(docL('@mabs.outfitters')));
  assert.equal(bands(none).length, 0);
});

ok('logos: the on-screen ticket shows the three marks as SVG between label and account', () => {
  const html = L.html(docL('Facebook, Instagram & TikTok @mabs.outfitters'));
  const i = html.indexOf('kr-icons'), lab = html.indexOf('kr-social'), h = html.indexOf('kr-handle');
  assert.ok(lab < i && i < h, 'label, logos, account');
  assert.equal((html.slice(i, h).match(/<svg /g) || []).length, 3);
  assert.ok(/kr-social[^>]*>Suivez-nous</.test(html));
});

// — the logos chosen in the editor (Réglages › Reçu › « Logos sur le ticket », 29 Nov 2026) —
const docI = (social, icons) => { const d = L.build(SALE, { ticketCode: true }); d.foot.social = social; d.foot.icons = icons; return d; };
const iconLabels = (html) => [...html.slice(html.indexOf('kr-icons'), html.indexOf('kr-handle')).matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]);

ok('chosen logos: the settings keep a clean list, « none » and auto', () => {
  assert.equal(L.normalizeConfig({ msg: { icons: 'Instagram,TikTok<script>' } }).msg.icons, 'instagram,tiktokscript');
  assert.equal(L.normalizeConfig({ msg: { icons: 'none' } }).msg.icons, 'none');
  assert.equal(L.normalizeConfig({ msg: {} }).msg.icons, '', 'an older fiche stays on auto');
  const d = L.build(SALE, { config: { msg: { social: '@amira', icons: 'facebook' } } });
  assert.equal(d.foot.icons, 'facebook', 'the choice rides on the receipt document');
});

ok('chosen logos win over the names typed on the line, in the editor order', () => {
  assert.deepEqual(iconLabels(L.html(docI('@mabs.outfitters', 'instagram,tiktok'))), ['Instagram', 'TikTok']);
  const b = bands(Array.from(L.escpos(docI('Facebook @mabs.outfitters', 'tiktok'))));
  assert.equal(b.length, 1); assert.equal(b[0].w, 24, 'one logo, the chosen one');
});

ok('« none » prints no logo and keeps the typed names as words', () => {
  const bytes = Array.from(L.escpos(docI('Instagram & TikTok @mabs.outfitters', 'none')));
  assert.equal(bands(bytes).length, 0);
  assert.ok(latin(bytes).includes('Suivez-nous · Instagram & TikTok'));
});

ok('chosen logos without an @account: « Suivez-nous », the logos, no empty big line', () => {
  const bytes = Array.from(L.escpos(docI('', 'instagram')));
  const s = latin(bytes);
  assert.ok(s.includes('Suivez-nous') && bands(bytes).length === 1);
  const i = s.indexOf('\x1D!\x11') >= 0 ? s.indexOf('\x1D!\x11') : s.indexOf('\x1D!\x01');
  assert.equal(s.slice(i + 3, i + 4), '\x1D', 'the double-size switch is followed straight by the reset, nothing printed');
  assert.ok(!L.html(docI('', '')).includes('Suivez-nous'), 'no line, no choice: nothing');
});

ok('a reprint keeps the choice, including « none »', () => {
  const d = L.build(SALE, { config: { msg: { social: 'Instagram @amira', icons: 'none' } } });
  const back = L.fromSnapshot(L.snapshot(d));
  assert.equal(back.foot.icons, 'none');
  assert.equal(bands(Array.from(L.escpos(back))).filter((x) => x.w === 24).length, 0);
});

ok('the editor offers a chip per network, with its logo, and stores the choice', () => {
  const ui = read('assets/receipt-ui.js');
  assert.ok(ui.includes('data-net=') && ui.includes("'none'") && ui.includes('S.icon(k)'));
  assert.ok(/cfg\.msg\.icons = cur\.length \?/.test(ui));
  const S = L.ext.social;
  assert.deepEqual([...S.keys()], ['facebook', 'instagram', 'tiktok']);
  assert.ok(S.icon('instagram').startsWith('<svg') && S.icon('nope') === '');
});

// — WhatsApp and phone (Mabs, 29 Nov 2026): each number on its own line, its icon in front —
const docC = (foot) => { const d = L.build(SALE, { ticketCode: true }); Object.assign(d.foot, foot); return d; };

ok('contact: the settings keep the phone beside WhatsApp', () => {
  const cfg = L.normalizeConfig({ msg: { whatsapp: '06 06 53 78 88', phone: '05 39 93 20 82' } });
  assert.equal(cfg.msg.phone, '05 39 93 20 82');
  assert.equal(cfg.msg.whatsapp, '06 06 53 78 88');
});

ok('contact: printed as icon + bold number on one line each, WhatsApp first, under the networks', () => {
  const bytes = Array.from(L.escpos(docC({ social: 'Instagram, TikTok & Facebook @mabs.outfitters', whatsapp: '06 06 53 78 88', phone: '05 39 93 20 82' })));
  const s = latin(bytes);
  const wa = s.indexOf('06 06 53 78 88'), tel = s.indexOf('05 39 93 20 82'), handle = s.indexOf('@mabs.outfitters');
  assert.ok(handle > 0 && wa > handle && tel > wa, 'account, then WhatsApp, then phone');
  assert.ok(tel < s.indexOf('Powered by kiwi-os.com'), 'above the Kiwi credit');
  assert.ok(!s.includes('WhatsApp 06'), 'no « WhatsApp » word once it is an icon');
  for (const at of [wa, tel]) {
    const lineStart = s.lastIndexOf('\n', at);
    const icon = bands(bytes).filter((x) => x.i > lineStart && x.i < at);
    assert.equal(icon.length, 1, 'one ESC * 33 icon on the same line as the number');
    assert.equal(icon[0].w, 24, 'a 24-dot icon');
    assert.ok(bytes.slice(icon[0].i + 5, icon[0].i + 5 + 72).filter(Boolean).length > 10, 'the icon carries ink');
    assert.equal(s.slice(at - 3, at), '\x1BE\x01', 'the number is bold');
  }
  assert.ok(s.indexOf('\x1B2', tel) > tel, 'ESC 2 restores line spacing after the rows');
});

ok('contact: the on-screen ticket shows the WhatsApp mark and the phone icon before each number', () => {
  const html = L.html(docC({ whatsapp: '06 06 53 78 88', phone: '05 39 93 20 82' }));
  const rows = [...html.matchAll(/kr-contact[^>]*>(<svg[^>]*aria-label="([^"]+)"[\s\S]*?<\/svg>)<span>([^<]+)<\/span>/g)].map((m) => [m[2], m[3]]);
  assert.deepEqual(rows, [['WhatsApp', '06 06 53 78 88'], ['Téléphone', '05 39 93 20 82']]);
});

ok('contact: one number alone prints alone; without receipt-social.js the words come back as text', () => {
  const only = latin(Array.from(L.escpos(docC({ phone: '05 39 93 20 82' }))));
  assert.ok(only.includes('05 39 93 20 82') && !only.includes('06 06'));
  const plain = R.build(SALE, {}); Object.assign(plain.foot, { whatsapp: '06 06 53 78 88', phone: '05 39 93 20 82' });
  const t = latin(Array.from(R.escpos(plain)));
  assert.ok(t.includes('WhatsApp 06 06 53 78 88') && t.includes('Tel 05 39 93 20 82'));
});

ok('contact: a local WhatsApp number still makes a working wa.me QR (212, no leading 0)', () => {
  const src = read('assets/receipt.js');
  const line = src.split('\n').find((l) => l.includes("cfg.msg.qr === 'whatsapp'"));
  const fn = new Function('cfg', line.trim().replace(/^if \(/, 'if (') + "\nreturn null;");
  assert.equal(fn({ msg: { qr: 'whatsapp', whatsapp: '06 06 53 78 88' } }), 'https://wa.me/212606537888');
  assert.equal(fn({ msg: { qr: 'whatsapp', whatsapp: '+212 606-537888' } }), 'https://wa.me/212606537888');
});

ok('receipt.js loads receipt-social.js itself, at the stamp the service worker precaches', () => {
  const inReceipt = read('assets/receipt.js').match(/assets\/receipt-social\.js\?v=(\d+)/);
  const inSw = read('kiwi-sw.js').match(/\/assets\/receipt-social\.js\?v=(\d+)/);
  assert.ok(inReceipt && inSw, 'both references exist');
  assert.equal(inReceipt[1], inSw[1], 'receipt.js and kiwi-sw.js agree on the stamp (node tools/bump-stamp.js moves both)');
});

console.log(`✓ receipt-social-test · ${n} checks`);
