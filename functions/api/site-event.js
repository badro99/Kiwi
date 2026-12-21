/* POST /api/site-event { e, p } · un mot par visite et par bouton du site public.
 *
 * Le propriétaire doit savoir quelle page amène des commerçants : sans ce
 * compte, WhatsApp et l'essai gratuit sont des boutons dont personne ne connaît
 * l'effet (audit du 21 déc. 2026, point 15). Ce qui est écrit : le jour, la
 * page, le bouton, et un total. Ni adresse IP, ni cookie, ni identifiant, ni
 * navigateur, ni heure : deux visites ne peuvent pas être reliées.
 *
 * Route publique, donc bornée : six boutons, les pages du sitemap (les autres
 * tombent dans « autre »), même site seulement, et un plafond par minute et par
 * instance pour qu'une boucle n'écrive pas sans fin. Toujours 204 : le visiteur
 * n'attend rien, et un compteur en panne ne se voit pas chez lui.
 * Lecture : functions/api/admin/site-counts.js. Test : tools/site-event-test.mjs. */
import { SITE_PAGES } from './_site-pages.js';

export const SITE_EVENTS = ['view', 'whatsapp', 'trial', 'demo', 'demo-sent', 'try', 'app', 'call'];
const PER_MINUTE = 240;
const none = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
let minute = 0, seen = 0;

export function sitePage(raw) {
  let p = String(raw || '');
  try { p = decodeURI(p); } catch (_) { return 'autre'; }
  if (p === '/' || p === '/index.html') return '/fr/';
  p = p.replace(/index\.html$/, '').replace(/\/?$/, '/');
  if (p === '/demo/') return p;
  return SITE_PAGES.has(p) ? p : 'autre';
}

export async function onRequestPost({ request, env, waitUntil }) {
  const origin = request.headers.get('Origin');
  if (!origin || origin !== new URL(request.url).origin) return none();
  const raw = await request.text().catch(() => '');
  if (!raw || raw.length > 600) return none();
  let b;
  try { b = JSON.parse(raw); } catch (_) { return none(); }
  if (!b || !SITE_EVENTS.includes(b.e) || !env || !env.DB) return none();
  const now = Date.now(), m = Math.floor(now / 60000);
  if (m !== minute) { minute = m; seen = 0; }
  if (++seen > PER_MINUTE) return none();
  const write = env.DB.prepare(
    `INSERT INTO site_counts (day, page, event, n) VALUES (?, ?, ?, 1)
     ON CONFLICT (day, page, event) DO UPDATE SET n = n + 1`
  ).bind(new Date(now).toISOString().slice(0, 10), sitePage(b.p), b.e).run().catch(() => {});
  if (waitUntil) waitUntil(write); else await write;
  return none();
}
