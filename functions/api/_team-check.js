// « Votre équipe est à vérifier » : un mot de Kiwi à UN commerce dont les fiches
// ont perdu des informations (Jon's, 20 déc. 2026 : une mauvaise sauvegarde,
// corrigée dans _team-fields.js, et rien dans l'historique pour les rendre).
//
// Le document `team-check` de store_docs porte { at } : posé par l'opérateur, il
// n'est pas dans FEATURES (store.js), aucun écran ne l'écrit. La ligne de la cloche
// compte les fiches encore incomplètes ; elle finit quand il n'y en a plus, ou
// quand le patron appuie sur « C'est vérifié ». Un nombre seulement : ni nom ni code.
import { teamRemovedIds } from '../auth/_lib.js';

const FEATURE = 'team-check';
const parse = (raw) => { try { return (typeof raw === 'string' ? JSON.parse(raw) : raw) || {}; } catch (_) { return {}; } };

/* pure : une fiche enregistrée par l'éditeur porte toujours ces trois clés, même vides. */
export function incompleteCards(rawTeam) {
  const doc = parse(rawTeam), removed = teamRemovedIds(doc);
  return (Array.isArray(doc.members) ? doc.members : [])
    .filter((m) => m && m.id && !m.deleted && !removed.has(String(m.id)) && !('baseSalary' in m) && !('email' in m) && !('contract' in m)).length;
}

export async function teamCheckItem(db, merchant, rawTeam) {
  let flag = {};
  try { flag = parse((await db.prepare('SELECT data FROM store_docs WHERE merchant = ? AND feature = ?').bind(merchant, FEATURE).first() || {}).data); } catch (_) { return null; }
  const at = Number(flag.at) || 0;
  if (!at || Number(flag.done) >= at) return null;
  const n = incompleteCards(rawTeam);
  return n ? { id: 'team-check:' + at, kind: 'team-check', severity: 'action', n, at, nav: { action: 'nav-equipe' } } : null;
}

export async function teamChecked(db, merchant, by, now = Date.now()) {
  await db.prepare(`UPDATE store_docs SET data = json_set(data, '$.done', ?, '$.by', ?), rev = rev + 1, updated_ts = ? WHERE merchant = ? AND feature = ?`)
    .bind(now, by === 'operator' ? 'operator' : 'owner', now, merchant, FEATURE).run();
  return { ok: true };
}
