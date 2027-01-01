/* Who works the floor, from the team sheet's job title (else department).
 * « Commis » is a helper whose post is its department: a commis of the Bar or
 * the Salle serves tables, a kitchen commis does not (Browse, 22 Nov 2026).
 * Mirror: assets/staff-roles.js › isService, held by tools/commis-floor-test.mjs.
 * Own module (like _reception.js) so _lib.js stays under its entry-point pin
 * (tools/controller-interfaces.json). */
const FLOOR_ROLES = new Set([
  'serveur', 'chef de rang', "maitre d'hotel", 'sommelier', 'barman',
  "hote d'accueil", 'salle', 'service', 'manager', 'proprietaire',
  // Un caissier prend déjà les commandes à la caisse (Browse, 6 déc. 2026).
  'caissier', 'caissiere', 'caisse', 'cashier',
]);
/* Même normalisation que _lib.js › normEmployeeRole ; recopiée pour ne pas
 * importer _lib.js en retour. */
const norm = (value) => {
  let s = String(value || '').trim().toLowerCase();
  try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (_) {}
  return s.replace(/[’`´]/g, "'").replace(/\s+/g, ' ');
};
export function employeeWorksFloor(fn, department) {
  const role = norm(fn || department);
  if (role === 'commis') return ['bar', 'salle', 'service', 'barman', 'serveur'].includes(norm(department));
  return FLOOR_ROLES.has(role);
}

/* « Tables et menu : direction seulement » (God mode › floorLeaders). Jon's Burgers, 1 Jan 2027: nobody waits tables
 * there, so the team app gives tables and menu to the Management and Direction departments only; everybody else has
 * Notifications and Profile. Off everywhere else. The server decides: the app reads `employee.floorAccess`
 * (functions/api/employee.js) and the order routes refuse the same people (activeServiceEmployee). */
export const FLOOR_LEADERS_SHOPS = ['jon-s-burgers-blue-tacos'];
export function floorLeadersOnly(features, merchant) {
  let f = features;
  if (typeof f === 'string') { try { f = JSON.parse(f); } catch (_) { f = null; } }
  return f && typeof f.floorLeaders === 'boolean' ? f.floorLeaders : FLOOR_LEADERS_SHOPS.includes(String(merchant || ''));
}
const LEADERS = new Set(['management', 'manager', 'direction', 'directeur', 'directrice', 'proprietaire', 'owner', 'gerant', 'gerante', 'responsable', 'admin']);
export const leadsTheShop = (fn, department) => LEADERS.has(norm(department)) || LEADERS.has(norm(fn));
export const floorClosedTo = (features, merchant, fn, department) => floorLeadersOnly(features, merchant) && !leadsTheShop(fn, department);
