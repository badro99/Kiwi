import { verifyExportToken, buildCalendar, connectedFeed, connectedId, linkAlive, platformOf } from './_ical-export.js';
import { hydrateReservation, hotelReservationsTableExists } from './_stay-events.js';

export async function onRequestGet({ request, env }) {
  const missing = () => new Response('Not found', { status:404, headers:{'Cache-Control':'no-store'} });
  if (!env.DB || !env.AUTH_SECRET) return missing();
  const scope = await verifyExportToken(env.AUTH_SECRET, new URL(request.url).searchParams.get('token'));
  if (!scope) return missing();
  if (platformOf(scope.feedId)) { if (!(await linkAlive(env, scope).catch(() => false))) return missing(); }
  else {
  const link = await env.DB.prepare("SELECT config FROM channel_links WHERE merchant=? AND id=? AND channel IN ('booking','airbnb','expedia','agoda')").bind(scope.merchant, connectedId(scope.feedId)).first();
  let config; try { config = JSON.parse(link?.config || '{}'); } catch (_) { return missing(); }
  if (config.roomId !== scope.roomId || connectedFeed(connectedId(scope.feedId), config) !== scope.feedId) return missing();
  scope.feedId = connectedId(scope.feedId);
  }
  const now = new Date(typeof env.HOTEL_NOW === 'function' ? env.HOTEL_NOW() : Date.now());
  const today = new Intl.DateTimeFormat('en-CA', { timeZone:'Africa/Casablanca', year:'numeric', month:'2-digit', day:'2-digit' }).format(now);
  const base = new Date(today + 'T00:00:00Z'), fromDate = new Date(base), endDate = new Date(base);
  fromDate.setUTCDate(fromDate.getUTCDate() - 1); endDate.setUTCMonth(endDate.getUTCMonth() + 18);
  const from = fromDate.toISOString().slice(0,10), until = endDate.toISOString().slice(0,10);
  let stays;
  if (await hotelReservationsTableExists(env)) {
    const result = await env.DB.prepare('SELECT * FROM hotel_reservations WHERE merchant=? AND check_out>? AND check_in<?').bind(scope.merchant, from, until).all();
    stays = (result.results || []).map(hydrateReservation);
  } else {
    const row = await env.DB.prepare("SELECT data FROM store_docs WHERE merchant=? AND feature='reservations'").bind(scope.merchant).first();
    let doc; try { doc = JSON.parse(row?.data || '{}'); } catch (_) { doc = {}; }
    stays = Array.isArray(doc.bookings) ? doc.bookings : [];
  }
  return new Response(buildCalendar(stays, scope.roomId, scope.feedId, from, until), { headers:{'Content-Type':'text/calendar; charset=utf-8','Cache-Control':'private, max-age=300','X-Content-Type-Options':'nosniff'} });
}
