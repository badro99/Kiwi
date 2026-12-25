/* L'équipe d'un autre établissement travaille aussi ici (Sweet Browse, 25 déc. 2026).
 *
 * Browse et Sweet Browse : un patron, les mêmes personnes. Recopier les fiches
 * casserait trois choses : l'app employé refuse une adresse et un code présents
 * dans deux magasins, les salaires compteraient deux fois, et une personne partie
 * de Browse garderait un code à Sweet Browse. Rien n'est donc recopié : chaque
 * personne garde UNE fiche, dans son magasin, et la caisse d'ici reconnaît son code.
 *
 * Contrat.
 *   · Seulement quand God mode a allumé `features.sharedTeam` sur CE magasin.
 *     Éteint, absent, illisible ou base muette : personne de plus n'entre.
 *   · Seulement entre magasins du MÊME compte (merchant_config.account_id).
 *   · La caisse seulement. Un caissier reste caissier : il n'approuve rien de plus.
 *   · Aucun code n'est lu, comparé ni rendu ici : verifyStaffPin (_lib.js) fait la
 *     comparaison et passe les personnes déjà reconnues ; la liste porte id, nom, rôle.
 */
import Catalog from '../../assets/permissions-catalog.js';
import { endedStaff } from './_staff-codes.js';

const nameKey = (v) => Catalog.normRole(v);
const shares = (raw) => { try { return (JSON.parse(raw || '{}') || {}).sharedTeam === true; } catch (_) { return false; } };

export async function teamIsShared(env, merchant) {
  try {
    const row = await env.DB.prepare('SELECT features FROM merchant_config WHERE merchant = ? LIMIT 1').bind(merchant).first();
    return shares(row && row.features);
  } catch (_) { return false; }
}

/* `candidates` : les lignes des AUTRES magasins du compte dont le code vient d'être
 * reconnu, déjà réduites aux rôles de caisse. Deux personnes différentes avec les
 * mêmes quatre chiffres, dans deux magasins : on ne devine pas laquelle, refus. */
export async function guestOf(env, merchant, candidates) {
  if (!candidates.length || !(await teamIsShared(env, merchant))) return null;
  return new Set(candidates.map((c) => nameKey(c.name))).size === 1 ? candidates[0] : null;
}

/* La liste de la caisse (passation, qui a vendu) : l'équipe d'ici d'abord, puis celle
 * des autres magasins du compte. Un nom déjà présent ici n'est pas répété. */
export async function withGuests(env, merchant, own, opensTill) {
  if (!(await teamIsShared(env, merchant))) return own;
  try {
    const rows = (await env.DB.prepare(`SELECT p.id, p.name, p.role, p.merchant FROM merchant_config here
      JOIN merchant_config c ON c.account_id = here.account_id AND c.merchant <> here.merchant
      JOIN staff_pins p ON p.merchant = c.merchant
      WHERE here.merchant = ? AND COALESCE(here.account_id, '') <> '' ORDER BY p.created_ts`).bind(merchant).all()).results || [];
    const gone = new Map();
    for (const home of new Set(rows.map((r) => r.merchant))) gone.set(home, await endedStaff(env, home));
    const seen = new Set(own.map((r) => nameKey(r.name)));
    const guests = [];
    for (const { id, name, role, merchant: home } of rows) {
      const key = nameKey(name);
      if (!key || seen.has(key) || !opensTill(role) || gone.get(home).has(String(id))) continue;
      seen.add(key);
      guests.push({ id, name, role });
    }
    return own.concat(guests);
  } catch (_) { return own; }
}

/* Les magasins qui montrent l'équipe de celui-ci : leurs caisses relisent la liste
 * quand elle change (_config-moved.js). */
export async function hostsOf(env, merchant) {
  try {
    const rows = (await env.DB.prepare(`SELECT c.merchant, c.features FROM merchant_config here
      JOIN merchant_config c ON c.account_id = here.account_id AND c.merchant <> here.merchant
      WHERE here.merchant = ? AND COALESCE(here.account_id, '') <> ''`).bind(merchant).all()).results || [];
    return rows.filter((r) => shares(r.features)).map((r) => String(r.merchant));
  } catch (_) { return []; }
}
