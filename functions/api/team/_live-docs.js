import { isTillFor } from '../../auth/_lib.js';
import { readDoc } from '../_doc-cas.js';

// The till paints members and recentAttendance. Neither ticks. A 204 only
// confirms those fields for an explicitly opted-in, verified till. Never
// validate the whole JSON response (now and open shifts change on their own).
export const PRESENCE = 'X-Kiwi-Presence';
const CORRECTIONS = 'attendance-corrections';

function revision(merchant, features, rows) {
  // Fixed slots distinguish missing rows, including a deleted fallback roster.
  const parts = features.map(feature => {
    const row = rows.find(r => r.feature === feature);
    return row ? [row.rev, row.updated_ts, row.bytes].join('.') : '-';
  });
  return ['p1', 'till', merchant, ...parts].join('/');
}

export async function liveDocs(env, request, merchant, features) {
  const known = request.headers.get(PRESENCE);
  const versions = [...features, CORRECTIONS];
  try {
    // entitledMerchant also admits accounts and operators. Only the paired
    // till may send or receive a presence revision, even on the same store.
    const till = known && /^[a-z0-9-]+$/.test(merchant) && await isTillFor(request, env, merchant);
    if (till && known.startsWith('p1/till/' + merchant + '/')) {
      const probe = await env.DB.prepare(
        'SELECT feature, rev, updated_ts, length(CAST(data AS BLOB)) AS bytes FROM store_docs WHERE merchant = ? AND feature IN (?,?,?,?,?)'
      ).bind(merchant, ...versions).all();
      if (probe.success && known === revision(merchant, versions, probe.results)) return { unchanged: true };
    }

    // Read the revision alongside the data that it describes. A write racing
    // a miss cannot label an old roster with a newer revision. correctionList
    // still reads the ledger separately with its original fail-closed rules.
    const result = till
      ? await env.DB.prepare(`SELECT feature, rev, updated_ts, length(CAST(data AS BLOB)) AS bytes,
          CASE WHEN feature <> ? THEN data END AS data FROM store_docs WHERE merchant = ? AND feature IN (?,?,?,?,?)`)
        .bind(CORRECTIONS, merchant, ...versions).all()
      : await env.DB.prepare('SELECT feature, data FROM store_docs WHERE merchant = ? AND feature IN (?,?,?,?)')
        .bind(merchant, ...features).all();
    if (result.success === false) throw new Error('team-read');
    const docs = features.map(feature => {
      const raw = result.results.find(r => r.feature === feature)?.data;
      const data = raw ? JSON.parse(raw) : {};
      return { data: data && typeof data === 'object' ? data : {} };
    });
    return { docs, revision: till ? revision(merchant, versions, result.results) : '' };
  } catch (_) {
    // A failed combined read must not lose the three documents still readable
    // when just one fails. Never validate the degraded answer.
    return { docs: await Promise.all(features.map(feature => readDoc(env, merchant, feature, {}))) };
  }
}
