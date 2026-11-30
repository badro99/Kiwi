// Every picture inside a pass: icon (required by Apple), logo, and the live
// stamp strip, at 1x/2x/3x. The logo is decoded and fitted once per logo
// version and kept in the Cache API (and in memory for the isolate's life);
// strips are cheap and cached the same way by their count.
import { stampStrip, pointsBar, encodePng } from './_png.js';
import { decodePng, trim, fit, keyOut } from './_png-read.js';
import { logoBytes } from './_merchant.js';
import { kiwiArt } from './_kiwi-art.js';

const memo = new Map();
let decodes = 0;
export const _logoDecodes = () => decodes; /* tools/wallet-routes-test.mjs: one decode per logo version */

const hex = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s)))].slice(0, 10).map((x) => x.toString(16).padStart(2, '0')).join('');

async function cached(key, make) {
  if (memo.has(key)) return memo.get(key);
  const url = 'https://wallet-cache.kiwi-os.com/' + key;
  const store = typeof caches !== 'undefined' && caches.default;
  if (store) {
    try { const hit = await store.match(url); if (hit) { const b = new Uint8Array(await hit.arrayBuffer()); memo.set(key, b); return b; } } catch (_) {}
  }
  const bytes = await make();
  if (memo.size > 200) memo.clear();
  memo.set(key, bytes);
  if (store && bytes) {
    try { await store.put(url, new Response(bytes, { headers: { 'Cache-Control': 'public, max-age=31536000' } })); } catch (_) {}
  }
  return bytes;
}

/* The disc colour: the brand colour when it shows on the card, else the text colour. */
export function stripColors(merchant) {
  return { color: '#7df2b0', bg: '#031a13', key: '7df2b0-031a13' };
}

export function stripPng({ view, colors, scale }) {
  const k = `strip/${view.model === 'amount' ? 'g' : 'c'}${Math.min(view.balance, view.target)}-${view.target}-${colors.key}-k@${scale}`;   /* -k: signed with the Kiwi wordmark */
  return cached(k, () => view.model === 'amount'
    ? pointsBar({ value: view.balance, threshold: view.target, color: colors.color, bg: colors.bg, scale })
    : stampStrip({ filled: view.balance, target: view.target, color: colors.color, bg: colors.bg, scale }));
}

export async function passImages({ merchant, view }) {
  const colors = stripColors(merchant), images = {};
  const logos = [];
  for (const s of [1, 2, 3]) logos.push(await shopLogo(merchant, s));
  const logo = logos.every(Boolean);
  for (const [s, suffix] of /** @type {Array<[number, string]>} */ ([[1, ''], [2, '@2x'], [3, '@3x']])) {
    images['icon' + suffix + '.png'] = kiwiArt('icon' + suffix + '.png');
    if (logo) images['logo' + suffix + '.png'] = logos[s - 1];   /* no logo: Apple prints the shop's name (logoText) alone */
    images['strip' + suffix + '.png'] = await stripPng({ view, colors, scale: s });
  }
  /* not a file: tells the pass to drop its logo text, the image already names the shop */
  Object.defineProperty(images, 'lockup', { value: logo });
  return images;
}

/* The pass logo when the shop has one: its mark alone, in paper white, as large
   as Apple's 160 × 50 pt logo box allows (Kiwi signs the strip, bottom right). */
async function shopLogo(merchant, s) {
  const markPng = await shopTile(merchant);
  if (!markPng) return null;
  return cached(`shoplogo/${await hex(merchant.logoUrl)}@${s}`, async () => {
    const mark = await decodePng(markPng);
    if (!mark) return null;
    const k = Math.min(50 * s / mark.h, 160 * s / mark.w);
    const mw = Math.max(1, Math.round(mark.w * k)), mh = Math.max(1, Math.round(mark.h * k)), f = fit(mark, mw, mh);
    return encodePng(f.w, f.h, f.rgba);
  });
}

export async function programLogo() { return kiwiArt('icon@3x.png'); }

/* The shop's mark for the web card's « Kiwi × shop » lockup, drawn like the
   Kiwi wordmark beside it: its silhouette in paper white on transparency, in a
   wide box (logos are rarely square). Decoded once per logo version; null when
   the shop has none or it cannot be read. */
export async function shopTile(merchant) {
  const bytes = logoBytes(merchant.logoUrl);
  if (!bytes) return null;
  const out = await cached(`mark/${await hex(merchant.logoUrl)}`, async () => {
    decodes++;
    const d = await decodePng(bytes);
    if (!d) return new Uint8Array(0);
    const k = keyOut(trim(d)), px = k.rgba;
    for (let q = 0; q < px.length; q += 4) { px[q] = 247; px[q + 1] = 245; px[q + 2] = 240; }
    const s = Math.min(1, 480 / k.w, 160 / k.h), f = fit(k, Math.max(1, Math.round(k.w * s)), Math.max(1, Math.round(k.h * s)));
    return encodePng(f.w, f.h, f.rgba);
  });
  return out.length ? out : null;
}
