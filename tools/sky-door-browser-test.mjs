// The code screen of the living sky (assets/sky/door.js), in a real browser with its movement on:
//   · the whole keypad is on screen and pressable, in French on a computer and in Arabic on a phone;
//   · a key fills the next dot and nothing else, wherever the key is: the page never tells which digit;
//   · the real keyboard types too, erase takes one back, erase held takes all;
//   · a refusal shakes the dots, empties them and says why in the same place as the instruction;
//   · the way in leaves nothing behind: no copy of the screen, the page at full strength, the shop's name
//     written once, and somebody who asked for less movement goes straight in.
// The shipped lock decides everything; here its own classes and messages are played to the drawing.
import assert from 'node:assert/strict';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';

const h = await harness('sky-door');
const dots = (page) => page.$$eval('.kiwi-lock:not(.sk-out) .kp-dots b', (L) => L.map((e) => +e.classList.contains('on')).join(''));
const until = async (get, want, what) => { const end = Date.now() + 12000; let got; do { got = await get(); if (got === want) return; await sleep(40); } while (Date.now() < end); assert.equal(got, want, what); };
const ready = async (page) => { await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('.kiwi-lock .sk-pad button', { timeout: 20000 }); await page.waitForFunction(() => window.__kiwiLock && window.KiwiSkyHome && window.KiwiSkyHome.up && document.querySelector('.sk-pad').getAnimations().every((a) => a.playState === 'finished'), { timeout: 25000 }); };
/* any key but erase, with the mouse, where it really is */
const press = async (page, i) => { const [x, y] = await page.evaluate((i) => { const b = document.querySelectorAll('.kiwi-lock:not(.sk-out) .sk-pad button[data-k]:not([data-k=x])')[i].getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }, i); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.up(); };
const erase = async (page, hold) => { const b = await page.$('.kiwi-lock:not(.sk-out) .sk-pad [data-k=x]'), r = await b.boundingBox(); await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await page.mouse.down(); await sleep(hold); await page.mouse.up(); };
const inside = async (page, say) => {
  await page.waitForFunction(() => !document.querySelector('.kiwi-lock') && !document.documentElement.hasAttribute('data-door') && document.documentElement.classList.contains('sk-ready'), { timeout: 20000 });
  const r = await page.evaluate(() => ({ app: getComputedStyle(document.querySelector('.app')).opacity, left: document.querySelectorAll('.sk-out,.kp-drop,.kp-page').length, sky: document.documentElement.dataset.sky, name: (() => { const e = document.querySelector('.sidebar [data-loc-name]'); return e && e.getBoundingClientRect().width ? getComputedStyle(e).color : ''; })() }));
  assert.equal(r.app, '1', say + ': the page is at full strength'); assert.equal(r.left, 0, say + ': nothing of the door is left'); assert.equal(r.sky, 'home'); assert.ok(!/, 0\)$/.test(r.name), say + ': the shop’s name is written in the menu');
};
try {
  for (const [size, lang, still] of [['wide', 'fr', false], ['phone', 'ar', false], ['wide', 'fr', true]]) await h.S.run([size, lang, still ? 'less movement' : 'full movement'].join(' '), async (t) => {
    const { ctx, page } = await openStore(h, 'cafe', { size, lang, data: { storage: { kiwiSky: '1', kiwiLang: lang } } }); t.defer(() => ctx.close()); t.watch(page);
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: still ? 'reduce' : 'no-preference' }]); await ready(page);
    t.step('everything is on screen, and one line says what to do');
    const seen = await page.evaluate(() => { const hit = (e) => { const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2; return b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight && e.contains(document.elementFromPoint(x, y)); }; return { keys: [...document.querySelectorAll('.sk-pad button:not([data-k=x])')].filter(hit).length, name: hit(document.querySelector('.kiwi-lock-title')), say: document.querySelector('.kp-say').textContent, small: [...document.querySelectorAll('.sk-pad button')].filter((b) => b.offsetWidth < 44 || Math.abs(b.offsetWidth - b.offsetHeight) > 1).length }; });
    assert.equal(seen.keys, 10); assert.ok(seen.name); assert.match(seen.say, /4/); assert.equal(seen.small, 0, 'every key is round and large enough for a thumb');
    t.step('a key fills the next dot, whichever key it is'); let k = 1; for (const i of [8, 0, 5]) { await press(page, i); await until(() => dots(page), '1'.repeat(k) + '0'.repeat(4 - k), 'dot ' + k); k++; }
    t.step('erase takes one, held it takes all'); await erase(page, 40); await until(() => dots(page), '1100'); await erase(page, 620); await until(() => dots(page), '0000'); assert.equal(await page.$eval('.kiwi-lock .sk-pad [data-k=x]', (e) => getComputedStyle(e).visibility === 'hidden' || getComputedStyle(e).opacity < 1), true, 'nothing to erase, no erase key');
    t.step('the real keyboard types too'); await page.keyboard.press('Digit3'); await until(() => dots(page), '1000'); await page.keyboard.press('Backspace'); await until(() => dots(page), '0000');
    t.step('a refusal is said where the instruction was, and the dots empty');
    await page.evaluate(() => { const row = document.querySelector('[data-kiwi-pin]'), c = [...row.querySelectorAll('.kiwi-pin-cell')], e = document.querySelector('.kiwi-lock-help'); window.__help = e.innerHTML; c.forEach((x) => x.classList.add('is-filled')); setTimeout(() => { e.classList.add('is-error'); e.innerHTML = 'Refus <a href="#">ici</a>'; row.classList.add('is-wrong'); c.forEach((x) => x.classList.remove('is-filled')); }, 60); });
    await until(() => page.$eval('.kp-say', (e) => e.classList.contains('bad') + e.textContent), 'trueRefus ici'); assert.equal(await page.$$eval('.kp-say a', (L) => L.length), 1, 'a link in the message stays a link'); await until(() => dots(page), '0000');
    await page.evaluate(() => { const e = document.querySelector('.kiwi-lock-help'); document.querySelector('[data-kiwi-pin]').classList.remove('is-wrong'); e.classList.remove('is-error'); e.innerHTML = window.__help; }); await until(() => page.$eval('.kp-say', (e) => String(e.classList.contains('bad'))), 'false');
    t.step('four keys, and the door opens'); await page.evaluate(() => { window.__out = null; new MutationObserver((L, o) => { const e = document.querySelector('.sk-out'); if (!e) return; o.disconnect(); const c = getComputedStyle(e), i = getComputedStyle(e.querySelector('.kiwi-lock-inner')); window.__out = [c.backgroundImage, c.backgroundColor, i.opacity, i.animationName].join(' | '); }).observe(document.body, { childList: true }); });
    for (const i of [1, 4, 7, 2]) { await press(page, i); await sleep(70); } await inside(page, still ? 'still' : 'moving');
    /* what leaves is the screen that was there, over the moving sky: nothing stands between them (30 Dec: the refresh's still picture did) */
    const out = await page.evaluate(() => window.__out); if (!still) assert.equal(out, 'none | rgba(0, 0, 0, 0) | 1 | none');
  });
} finally { await h.close(); await h.S.finish(); }
