const encoder = new TextEncoder();
const b64 = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function key(secret) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name:'HMAC', hash:'SHA-256' }, false, ['sign', 'verify']);
}
export async function exportToken(secret, merchant, roomId, feedId) {
  const payload = b64(encoder.encode(JSON.stringify([merchant, roomId, feedId])));
  const signature = await crypto.subtle.sign('HMAC', await key(secret), encoder.encode('kiwi-hotel-export-v1.' + payload));
  return payload + '.' + b64(new Uint8Array(signature));
}
export async function verifyExportToken(secret, token, merchant) {
  try {
    const parts = String(token).split('.');
    if (parts.length !== 2 || !parts.every((x) => /^[A-Za-z0-9_-]+$/.test(x))) return null;
    if (!(await crypto.subtle.verify('HMAC', await key(secret), unb64(parts[1]), encoder.encode('kiwi-hotel-export-v1.' + parts[0])))) return null;
    const value = JSON.parse(new TextDecoder().decode(unb64(parts[0])));
    if (!Array.isArray(value) || value.length !== 3 || !value.every((x) => typeof x === 'string' && x.length > 0 && x.length <= 64) || (merchant && value[0] !== merchant)) return null;
    return { merchant:value[0], roomId:value[1], feedId:value[2] };
  } catch (_) { return null; }
}
/* Un lien donné à une plateforme sans calendrier entrant : « for:booking:1 » à la place d'un numéro de connexion.
 * Le chiffre est la version tenue par le serveur : « Remplacer les liens » la monte, et ceux d'avant ne lisent plus rien.
 * Le document n'est pas dans les FEATURES de store.js : aucun appareil ne le lit ni ne l'écrit. */
export const PLATFORMS = ['booking', 'airbnb', 'expedia', 'agoda'];
const LINKS_FEATURE = 'hotel-calendar-links';
const parseFor = (feedId) => { const p = /^for:([a-z]+):([1-9]\d{0,8})$/.exec(feedId || ''); return p && PLATFORMS.includes(p[1]) ? { platform: p[1], version: +p[2] } : null; };
export const platformOf = (feedId) => parseFor(feedId)?.platform || '';
export async function linkVersion(env, merchant, platform) {
  const row = await env.DB.prepare('SELECT data FROM store_docs WHERE merchant=? AND feature=?').bind(merchant, LINKS_FEATURE).first();
  return Number(row ? JSON.parse(row.data)[platform] : 1) || 1;
}
export const linkAlive = async (env, scope) => { const p = parseFor(scope.feedId); return !!p && p.version === await linkVersion(env, scope.merchant, p.platform) && (await liveRooms(env, scope.merchant)).includes(scope.roomId); };
export const platformFeed = async (env, merchant, platform) => `for:${platform}:${await linkVersion(env, merchant, platform)}`;
/* Le lien d'un calendrier connecté : le numéro de la connexion, suivi de sa version dès qu'il a été remplacé. */
export const connectedFeed = (id, cfg) => (Number(cfg?.linkV) > 1 ? `${id}:${Number(cfg.linkV)}` : String(id));
export const connectedId = (feedId) => String(feedId).replace(/:\d+$/, '');
/* « Remplacer les liens » : tous ceux donnés à cette plateforme, qu'un calendrier y soit connecté ou non. */
export async function replaceLinks(env, merchant, platform) {
  if (!PLATFORMS.includes(platform)) return;
  await env.DB.prepare("UPDATE channel_links SET config=json_set(config, '$.linkV', COALESCE(json_extract(config, '$.linkV'), 1) + 1) WHERE merchant=? AND channel=?").bind(merchant, platform).run();
  await env.DB.prepare(`INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?1, ?2, json_object(?3, 2), 1, ?4)
    ON CONFLICT (merchant, feature) DO UPDATE SET data=json_set(store_docs.data, '$.' || ?3, COALESCE(json_extract(store_docs.data, '$.' || ?3), 1) + 1), rev=store_docs.rev+1, updated_ts=?4`).bind(merchant, LINKS_FEATURE, platform, Date.now()).run();
}
export async function liveRooms(env, merchant) {
  const row = await env.DB.prepare("SELECT data FROM store_docs WHERE merchant=? AND feature='rooms'").bind(merchant).first();
  let doc; try { doc = JSON.parse(row?.data || '{}'); } catch (_) { doc = {}; }
  return (Array.isArray(doc.rooms) ? doc.rooms : []).filter((x) => x && !x.deletedAt && x.id).map((x) => String(x.id));
}
export function foldLine(line) {
  const lines = []; let part = '', size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) { lines.push(part); part = ' '; size = 1; }
    part += char; size += bytes;
  }
  lines.push(part); return lines.join('\r\n');
}
const escapeText = (s) => String(s).replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
const date = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') ? s.replace(/-/g, '') : '';
export function buildCalendar(stays, roomId, feedId, from, until) {
  const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Kiwi//Hotel calendar//FR','CALSCALE:GREGORIAN'];
  const platform = platformOf(feedId);
  for (const stay of stays) {
    if (!['requested','confirmed','checked_in'].includes(stay.status) || stay.hotel?.feedId === feedId) continue;
    if (platform && stay.hotel?.feedId && stay.hotel.channel === platform) continue;   // ses propres séjours ne lui reviennent pas
    const segments = Array.isArray(stay.hotel?.roomSegments) && stay.hotel.roomSegments.length ? stay.hotel.roomSegments : [{roomId:stay.resourceId, fromDate:stay.hotel?.checkIn, toDate:stay.hotel?.checkOut}];
    for (const [index, segment] of segments.entries()) {
      const start = segment.fromDate, end = segment.toDate;
      if (String(segment.roomId) !== roomId || !date(start) || !date(end) || end <= start || end <= from || start >= until) continue;
      lines.push('BEGIN:VEVENT', 'UID:' + escapeText(`${stay.id}-${roomId}-${index}@kiwi`), 'DTSTAMP:19700101T000000Z', 'DTSTART;VALUE=DATE:' + date(start), 'DTEND;VALUE=DATE:' + date(end), 'SUMMARY:' + escapeText('Kiwi · Indisponible'), 'END:VEVENT');
    }
  }
  lines.push('END:VCALENDAR'); return lines.map(foldLine).join('\r\n') + '\r\n';
}
