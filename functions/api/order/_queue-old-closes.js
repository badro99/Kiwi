/* Les fermetures que la caisse a déjà lues ne vident plus l'addition suivante
 * (Browse, table 6, 18 déc. 2026).
 *
 * La file renvoie à chaque sondage les visites fermées des douze dernières
 * heures, et la caisse retire de l'addition en cours les lignes envoyées sous
 * une visite close (assets/caisse/paid-stay.js · dropClosedVisitLines). Les
 * applications installées avant ce jour redonnent les numéros ln1, ln2… après
 * un rechargement : la note de 10 h 46 portait ceux de la note payée à 9 h 11,
 * et 156 MAD disparaissaient. L'application iPad embarque son code : elle ne
 * change qu'avec l'App Store, la file, elle, change tout de suite.
 *
 * Quand une caisse a envoyé un bon pour la visite EN COURS plus de dix minutes
 * après la fermeture d'une visite d'avant sur la même table, elle a déjà lu et
 * appliqué cette fermeture. Elle reste dans la liste (les téléphones et la boîte
 * de commandes s'en servent par son identifiant), avec le motif « empty », le
 * seul que dropClosedVisitLines laisse passer sans toucher aux lignes. Rien
 * n'est écrit en base. Une erreur de lecture rend la liste telle quelle. */
import { normTable } from './_guest-tables.js';

const READ_MS = 10 * 60000;

export async function quietOldCloses(env, merchant, sessions, closedSessions) {
  const open = new Map();
  sessions.forEach((s) => { if (s.mode === 'table' && s.table) open.set(normTable(s.table), s.id); });
  const behind = closedSessions.filter((c) => c.mode === 'table' && open.has(normTable(c.table)) && open.get(normTable(c.table)) !== c.id);
  if (!behind.length) return closedSessions;
  const ids = [...new Set(behind.map((c) => open.get(normTable(c.table))))].slice(0, 80);
  try {
    const rows = await env.DB.prepare(
      `SELECT session_id, MAX(created_ts) AS ts FROM orders
        WHERE session_id IN (${ids.map(() => '?').join(',')}) AND merchant = ? AND channel = 'caisse' GROUP BY session_id`
    ).bind(...ids, merchant).all();
    const sent = new Map((rows.results || []).map((r) => [r.session_id, Number(r.ts) || 0]));
    const quiet = new Set(behind.filter((c) => (sent.get(open.get(normTable(c.table))) || 0) > Number(c.closed_ts) + READ_MS));
    return closedSessions.map((c) => (quiet.has(c) ? { ...c, closed_by: 'empty' } : c));
  } catch (_) { return closedSessions; }
}
