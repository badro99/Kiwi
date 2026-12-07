/* L'ASSISTANT RELANCÉ SUR UNE BOUTIQUE QUI EXISTE (Mabs Outfitters, 7 déc. 2026).
 * registerNewStore (assets/merchant-config.js) n'envoie que le code du patron ;
 * publishStaffCredentials remplace la liste entière, et les codes de caisse de
 * toute l'équipe disparaissaient (le 2004 d'Ikram refusé à la caisse). La route
 * ajoute donc à la liste l'équipe enregistrée, comme la page Équipe la publierait
 * (assets/team/member-state.js › publishPins) : hors patron, hors pierres
 * tombales. Seul le code du patron change. null = équipe illisible : la route
 * refuse plutôt que d'effacer. Aucun code ne sort d'ici vers le client. */
import Catalog from '../../assets/permissions-catalog.js';
import { codeDocument } from '../auth/_staff-codes.js';
import { teamRemovedIds } from '../auth/_lib.js';

const isCode = (v) => /^\d{4}$/.test(String(v == null ? '' : v).trim());
const memberCode = (m) => (isCode(m.pinCode) ? String(m.pinCode).trim() : (isCode(m.password) ? String(m.password).trim() : ''));

export async function withExistingTeam(env, merchant, pins) {
  let doc = null;
  try {
    const row = await env.DB.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'team'").bind(merchant).first();
    if (row && row.data) doc = await codeDocument(env, merchant, 'team', JSON.parse(row.data));
  } catch (_) { return null; }
  if (!doc || !Array.isArray(doc.members)) return pins;
  const gone = teamRemovedIds(doc);
  const listed = new Set(pins.map((p) => String((p && p.memberId) || '')).filter(Boolean));
  const kept = [];
  for (const m of doc.members) {
    const id = String((m && m.id) || '');
    if (!m || Catalog.ownerTitle(m.function) || gone.has(id) || listed.has(id)) continue;
    if (m.venueSlug && m.venueSlug !== merchant) continue;
    if (m.codeUnreadable) return null;
    const code = memberCode(m);
    if (!code) continue;
    kept.push({ memberId: id, code, name: `${m.firstName || ''} ${m.lastName || ''}`.trim(),
      firstName: m.firstName || '', lastName: m.lastName || '', email: m.email || '',
      role: m.function || m.department || 'staff', department: m.department || '', venueSlug: m.venueSlug || '' });
  }
  return pins.concat(kept);
}
