# Product photos: up to 5 for the online shop, the first one for the till

Founder decision, 14 Dec 2026, for Kiwi Commerce:

> Most people on the internet cannot sell with one picture. They need 4 or 5.
> If there's no online boutique, only a normal till, only one picture: the
> first one is taken and put into the till, the dashboard, whatever they use.

And, after seeing the first gallery the same day:

> A small image editor, like Shopify, allowing you to resize or select what to
> show and select aspect ratio. All of this for the online shop, not the till.
> The till, we don't change a thing.

## The rule (PHOTO_RULE)

| Field         | Holds                         | Who reads it                                  |
|---------------|-------------------------------|-----------------------------------------------|
| `photo`       | photo 1, the main photo       | everyone: till, inventory, dashboard, website |
| `extraPhotos` | photos 2 to 5 (at most 4)     | the online shop only (`GET /api/shop/catalog` → `photos`) |

- `photo` stays a string. More than twenty screens read `p.photo`; it never
  becomes an array.
- `extraPhotos` is absent when empty, so big catalogues don't grow.
- Never more than 5 photos in total, never twice the same one.
- Never extras without a main photo: when the main photo goes, the next one
  moves up.
- Extras travel with `photo` under the same `mediaAt` clock, in the browser
  merge, the server merge and the server sanitize.

The rule's single source is `functions/api/_rules-photos.js`, copied into the
till bundle by `tools/build-shared-rules.mjs`. The guard is
`tools/product-photos-test.mjs`, wired into `tools/check.js`.

## Where it shows

- **Kiwi Commerce on** (`features.commerce === true`, the same key as
  `functions/api/shop/_lib.js › commerceEnabled`): the dashboard product sheet
  gets a « Photos de la boutique en ligne » section
  (`assets/pages-pro/product-media.js`). Big main tile plus thumbnails, drag
  (or arrow keys) to reorder, a star to make one the main photo, drop files from
  the computer, and the editor.
- **The editor** (`assets/pages-pro/photo-editor.js`): format (Original, 1:1,
  4:5, 3:4, 16:9, the last one chosen is remembered), drag to choose what shows,
  zoom (slider, wheel, pinch), quarter-turn rotation, reset. It writes a new JPEG
  (at most 2048 px, transparent areas on white) that is uploaded like any photo
  and takes the place of the one edited. The website receives ready images.
- **Kiwi Commerce off**: one photo, the sheet as before. `extraPhotos` is never
  sent from the sheet, so photos already set stay.
- **The till**: unchanged. The « À la caisse » block replaces the main photo
  only and keeps the others. No editor on the till.

## The website

The storefront API returns `photos` (main first) next to `photo`. A shop site
shows the gallery only once it reads `photos`; a site that reads `photo` alone
keeps working with the main photo.
