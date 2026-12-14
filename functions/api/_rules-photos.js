/* ═════════════════════════════════════════════════════════════════════════════
 * ⚠⚠ PHOTO_RULE · UP TO 5 PHOTOS PER PRODUCT, THE FIRST ONE GOES TO THE TILL
 *    (founder's decision, 14 Dec 2026, for Kiwi Commerce. Do not weaken it.)
 * ---------------------------------------------------------------------------
 * Kiwi Commerce promises the merchant: create the product in your Kiwi
 * inventory and it appears on your website by itself. Nobody sells online
 * with one picture; a product page needs 4 or 5. So a product carries:
 *
 *   · `photo`        the FIRST photo, the cover. It is the ONLY one the till,
 *                    the inventory, the dashboard, Order Pro and every other
 *                    surface read. A merchant with no online shop has this one
 *                    photo and nothing else changes for them.
 *   · `extraPhotos`  photos 2 to 5 (4 at most), in the order the shopper sees
 *                    them. Read by the ONLINE SHOP ONLY: /api/shop/catalog
 *                    sends `photos` = [photo, ...extraPhotos]. Absent when
 *                    empty, so a 3,000-item catalogue carries no extra bytes.
 *
 * Invariants:
 *   1. never more than 5 photos in all, never the same URL twice;
 *   2. never photos 2 to 5 without a cover: when `photo` empties (the till
 *      removes the picture), the next one moves up and becomes the till photo;
 *   3. they travel WITH `photo`, under the same `mediaAt` clock, through both
 *      merges (functions/api/_rules-catalog.js and its copy in
 *      assets/boutique-catalog-parts.js) and the server clean-up
 *      (functions/api/catalog.js › sanitize). Miss one of those and the photos
 *      vanish on the first round trip with nobody noticing;
 *   4. NEVER turn `photo` into an array: twenty screens read `p.photo`.
 *
 * Who writes: the dashboard product sheet offers 5 slots only when the store
 * has Kiwi Commerce on (features.commerce), one photo otherwise
 * (assets/pages-pro-boutique.js › _bqxShopOn). Guarded by
 * tools/product-photos-test.mjs, wired into tools/check.js. Spec:
 * docs/specs/product-photos.md.
 *
 * This module is pure. tools/build-shared-rules.mjs copies it into
 * assets/boutique-catalog-shelf.js (so into the till bundle
 * boutique-catalog-till.js), where assets/boutique-catalog.js uses it.
 * ═════════════════════════════════════════════════════════════════════════════ */

export const MAX_PHOTOS = 5;

/* The cover and the extras as one clean list: trimmed, no blanks, no
   duplicates, 5 at most, cover first. */
export function photoList(cover, extra) {
  return [cover].concat(Array.isArray(extra) ? extra.slice(0, 20) : [])
    .map((u) => String(u == null ? '' : u).trim())
    .filter((u, i, all) => u && all.indexOf(u) === i)
    .slice(0, MAX_PHOTOS);
}

/* Every photo of a product, the cover first. What the online shop shows. */
export function photosOf(p) {
  return p ? photoList(p.photo, p.extraPhotos) : [];
}

/* Writes the rule onto a product record: `photo` = the first, `extraPhotos` =
   the rest, or no `extraPhotos` key at all when there is none. */
export function setPhotos(p, cover, extra) {
  const list = photoList(cover, extra);
  p.photo = list[0] || '';
  if (list.length > 1) p.extraPhotos = list.slice(1);
  else delete p.extraPhotos;
  return p;
}
