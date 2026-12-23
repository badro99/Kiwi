/* GET /api/admin/site-counts?days=7|30|90 · ce que chaque page du site amène.
 * Opérateurs seulement. Des totaux par page et par bouton, rien d'autre n'est
 * enregistré (functions/api/site-event.js). `ready: false` tant que la
 * migration 0048 n'est pas passée : jamais un zéro trompeur. */
import { json } from '../../auth/_lib.js';
import { guard } from './_workspace.js';
import { isMissingTable } from '../print/_relay.js';

export async function onRequestGet(context) {
  const bad = await guard(context);
  if (bad) return bad;
  const asked = Number(new URL(context.request.url).searchParams.get('days'));
  const days = [7, 30, 90].includes(asked) ? asked : 30;
  const from = new Date(Date.now() - (days - 1) * 864e5).toISOString().slice(0, 10);
  try {
    const r = await context.env.DB.prepare('SELECT page, event, SUM(n) AS n FROM site_counts WHERE day >= ? GROUP BY page, event').bind(from).all();
    const first = await context.env.DB.prepare('SELECT MIN(day) AS day FROM site_counts').first();
    const pages = {};
    for (const row of r.results || []) (pages[row.page] ||= {})[row.event] = Number(row.n) || 0;
    return json({ ready: true, days, since: (first && first.day) || null, pages });
  } catch (e) {
    return isMissingTable(e) ? json({ ready: false, days, since: null, pages: {} }) : json({ error: 'unavailable' }, 503);
  }
}
