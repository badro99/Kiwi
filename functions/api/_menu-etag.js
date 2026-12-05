// ETag of the public GET /api/menu answer (docs/ops/CPU.md, "Menu revalidation").
/* Every till polls the published carte (assets/caisse/catalogue.js, every 6 s)
 * and the answer barely moves. Reading, parsing, sanitising and re-encoding a
 * 100-200 KB carte cost 7-10 ms of Workers CPU per poll in production
 * (5 Dec 2026: the largest single line of the bill). A poll that sends back
 * the tag of what it already holds now gets a 304 when nothing moved.
 *
 * The answer depends on, and the tag carries:
 *   · the `menus` row: updated_ts (every writer moves it) and the byte length,
 *     plus name and type;
 *   · the store's switches: Order Pro, menu languages, nutrition, its zone;
 *   · the code that projects the row (MENU_ETAG_SEAL, generated from the
 *     source files by tools/menu-revalidation-test.mjs --seal);
 *   · the clock, through one field only: an unavailable dish with a return
 *     time (availUntil). The tag names the next instant the answer changes
 *     on its own; past it, the tag is stale and the full answer comes back.
 * Weak, so an edge that recompresses the body may keep it. Public data: a
 * forged tag only fools the browser that sent it. */
import { MENU_ETAG_SEAL } from './_menu-etag-seal.js';

const AVAIL_UNTIL_MAX = 7 * 24 * 3600 * 1000; // same bound as availUntilOf (functions/api/menu.js)
const MENU_TAG = /^W\/"m1\.([a-z0-9]{1,16})\.([a-z0-9-]{1,80})\.(\d{1,15})\.(\d{1,15})\.([a-z0-9]{1,8})\.(\d{1,15})"$/;

/* FNV-1a 32: a short fingerprint of the small fields, not a security hash. */
function fnv(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

export function menuSignature({ name, type, orderpro, menuLangs, menuNutrition, zone }) {
  return fnv([name || '', type || '', orderpro ? 1 : 0, menuLangs ? 1 : 0, menuNutrition ? 1 : 0, zone || ''].join('\u0000'));
}

/* The next instant at which sanitizeMenu(raw, t) stops answering what it
 * answers at `now`: a timed dish entering the seven-day window (it then
 * carries availUntil) or reaching its return time. 0 = never. Considers at
 * least every item sanitizeMenu keeps, so it can only be early, never late. */
export function menuNextChange(raw, now) {
  const items = raw && Array.isArray(raw.items) ? raw.items.slice(0, 1000) : [];
  let next = 0;
  for (const it of items) {
    if (!(it && it.avail === false)) continue;
    const until = Math.floor(Number(it.availUntil));
    if (!Number.isFinite(until) || until <= 0 || until <= now) continue;
    const at = until - now > AVAIL_UNTIL_MAX ? until - AVAIL_UNTIL_MAX : until;
    if (!next || at < next) next = at;
  }
  return next;
}

export function menuEtag(merchant, row, signature, nextChange) {
  const m = String(merchant || '');
  if (!/^[a-z0-9-]{1,80}$/.test(m)) return null;
  const updated = Number(row && row.updated_ts) || 0, bytes = Number(row && row.bytes) || 0, next = Number(nextChange) || 0;
  if (![updated, bytes, next].every(n => Number.isSafeInteger(n) && n >= 0)) return null;
  if (!/^[a-z0-9]{1,8}$/.test(String(signature || ''))) return null;
  return `W/"m1.${MENU_ETAG_SEAL}.${m}.${updated}.${bytes}.${signature}.${next}"`;
}

export function menuTag(header) {
  /* One validator only, of this code's seal: anything else gets a full answer. */
  const m = MENU_TAG.exec(String(header || '').trim().replace(/^"/, 'W/"'));
  if (!m || m[1] !== MENU_ETAG_SEAL) return null;
  return { merchant: m[2], updated: Number(m[3]), bytes: Number(m[4]), signature: m[5], next: Number(m[6]) };
}

/* Does the validator the browser sent still describe what we would answer? */
export function menuTagFresh(known, merchant, row, signature, now) {
  return !!known && known.merchant === merchant
    && known.updated === Number(row && row.updated_ts) && known.bytes === Number(row && row.bytes)
    && known.signature === signature && (known.next === 0 || now < known.next);
}
