/* Kiwi · LE JOURNAL DES PERTES POSSIBLES (api/store.js, après une écriture acceptée)
 * ---------------------------------------------------------------------------
 * Le 20 déc. 2026, une page qui n'avait lu que 3 fiches techniques sur 20 a pu
 * enregistrer ses 3 fiches : réponse 200, 17 perdues, et rien nulle part pour le
 * dire. Ici on COMPARE et on NOTE, rien d'autre : l'enregistrement passe toujours,
 * tel quel. La trace va dans `client_errors` (kiwi-admin › erreurs), une ligne par
 * boutique et par document sur sept jours : le nom du document, des nombres, les
 * révisions. Jamais un contenu, un nom, un identifiant ni un montant.
 *
 * Ce qui n'est PAS une perte :
 *   · une ligne dont le document porte la pierre tombale (`removed`, `deletedAt`…) ;
 *   · une liste qui tourne : autant de lignes neuves que d'anciennes sorties, ou
 *     une liste à son plafond (500 par tableau de métier) ;
 *   · un champ vidé par une modification datée après la version du serveur.
 * Seuls les documents de MARKED datent leurs suppressions : une seule ligne absente
 * y est anormale. Ailleurs (fournisseurs, promotions…), retirer une ligne ne laisse
 * aucune marque : on n'y note qu'une disparition en masse. */

/* document → ses listes ou tables de lignes. `costs.charges` n'y est pas : une charge
 * fixe s'y retire sans marque. */
const MARKED = {
  recipes: ['items'], expenses: ['list'], team: ['members'], costs: ['items', 'recipes'],
  charges: ['lines'], workspaces: ['records'],
};
/* Files d'attente et historiques courts : leurs lignes partent d'elles-mêmes. */
const PASSING = new Set(['opentickets', 'waitlist', 'kds', 'printhub', 'printstations', 'agentactions', 'briefing', 'pressing-orders', 'verticalops']);
const CAP = 500, MASS = 10;
const TOMBS = ['removed', 'deleted', 'tombstones', 'gone'];

const isObject = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const dead = (r) => !!(r.deleted || r.deletedAt || r.removedAt || r.removed === true);
const clock = (r) => Math.max(Number(r.updatedAt) || 0, Number(r.at) || 0);
const filled = (v) => v != null && v !== '' && v !== false && !(typeof v === 'object' && !Object.keys(v).length);

/* Les lignes d'une liste ou d'une table d'objets, par identifiant ; null sinon. */
function rowsOf(box) {
  const out = new Map();
  if (Array.isArray(box)) box.forEach((r) => { if (isObject(r) && r.id != null) out.set(String(r.id), r); });
  else if (isObject(box)) Object.keys(box).forEach((k) => { if (isObject(box[k])) out.set(k, box[k]); });
  return out;
}
function tombsOf(doc) {
  const out = new Set();
  const take = (box, depth) => {
    if (Array.isArray(box)) box.forEach((r) => out.add(String(isObject(r) ? r.id : r)));
    else if (isObject(box)) Object.keys(box).forEach((k) => { out.add(k); if (depth && typeof box[k] === 'object') take(box[k], depth - 1); });
  };
  TOMBS.forEach((k) => take(doc[k], 1));
  return out;
}

/* Pur : { before, rows, fields }, ou null quand rien d'anormal ne manque. */
export function lossOf(feature, before, after) {
  if (!isObject(before) || !isObject(after)) return null;
  const marked = Object.hasOwn(MARKED, feature);
  if (!marked && PASSING.has(feature)) return null;
  const tombs = tombsOf(after), sum = { before: 0, rows: 0, fields: 0 };
  const boxes = [];
  (marked ? MARKED[feature] : Object.keys(before).filter((k) => !TOMBS.includes(k))).forEach((k) => {
    if (feature === 'workspaces') Object.keys(before[k] || {}).forEach((nav) => boxes.push([before[k][nav], after[k] && after[k][nav]]));
    else boxes.push([before[k], after[k]]);
  });
  boxes.forEach(([was, now]) => {
    const old = rowsOf(was), next = rowsOf(now);
    if (!old.size) return;
    let lost = 0, live = 0, fields = 0, kept = 0;
    old.forEach((row, id) => {
      const here = next.get(id);
      if (here) kept++;
      if (dead(row)) return;
      live++;
      if (!here) { if (!tombs.has(id)) lost++; return; }
      if (!marked || dead(here) || clock(here) > clock(row)) return;
      Object.keys(row).forEach((f) => { if (filled(row[f]) && (feature === 'team' ? !(f in here) : !filled(here[f]))) fields++; });
    });
    const turning = next.size >= CAP || (next.size >= 50 && next.size - kept >= lost);
    if (turning || (!marked && (lost < MASS || lost * 2 < live))) lost = 0;
    sum.before += live; sum.rows += lost; sum.fields += fields;
  });
  return sum.rows || sum.fields ? sum : null;
}

/* Au plus une ligne par boutique et par document sur sept jours ; les dix dernières
 * occurrences dans `stack`. Une trace ratée ne gêne jamais l'enregistrement. */
export async function logSaveLoss(env, merchant, feature, before, after, fromRev, toRev) {
  try {
    const loss = lossOf(feature, before, after);
    if (!loss) return;
    const now = Date.now(), file = 'functions/api/store.js', message = `Perte possible à l'enregistrement du document « ${feature} »`;
    const line = `${new Date(now).toISOString()} · rev ${fromRev}>${toRev} · lignes ${loss.rows}/${loss.before} · champs ${loss.fields}`;
    const seen = await env.DB.prepare('SELECT id, stack FROM client_errors WHERE merchant = ? AND file = ? AND line = 0 AND message = ? AND last_seen_ts > ? LIMIT 1')
      .bind(merchant, file, message, now - 7 * 86400000).first();
    if (seen && seen.id) {
      await env.DB.prepare('UPDATE client_errors SET count = count + 1, last_seen_ts = ?, stack = ? WHERE id = ?')
        .bind(now, [line, ...String(seen.stack || '').split('\n')].slice(0, 10).join('\n'), seen.id).run();
      return;
    }
    await env.DB.prepare(`INSERT INTO client_errors (id, merchant, message, file, line, col, stack, url, version, user_agent, count, first_seen_ts, last_seen_ts)
      VALUES (?, ?, ?, ?, 0, 0, ?, '/api/store', '', '', 1, ?, ?)`).bind('loss_' + crypto.randomUUID(), merchant, message, file, line, now, now).run();
  } catch (_) {}
}
