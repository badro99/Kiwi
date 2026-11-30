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
  for (const stay of stays) {
    if (!['requested','confirmed','checked_in'].includes(stay.status) || stay.hotel?.feedId === feedId) continue;
    const segments = Array.isArray(stay.hotel?.roomSegments) && stay.hotel.roomSegments.length ? stay.hotel.roomSegments : [{roomId:stay.resourceId, fromDate:stay.hotel?.checkIn, toDate:stay.hotel?.checkOut}];
    for (const [index, segment] of segments.entries()) {
      const start = segment.fromDate, end = segment.toDate;
      if (String(segment.roomId) !== roomId || !date(start) || !date(end) || end <= start || end <= from || start >= until) continue;
      lines.push('BEGIN:VEVENT', 'UID:' + escapeText(`${stay.id}-${roomId}-${index}@kiwi`), 'DTSTAMP:19700101T000000Z', 'DTSTART;VALUE=DATE:' + date(start), 'DTEND;VALUE=DATE:' + date(end), 'SUMMARY:' + escapeText('Kiwi · Indisponible'), 'END:VEVENT');
    }
  }
  lines.push('END:VCALENDAR'); return lines.map(foldLine).join('\r\n') + '\r\n';
}
