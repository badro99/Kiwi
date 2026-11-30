/* Planning › « Vider la période » et son « Annuler » de dix secondes
 * (assets/team-hours.js › handlers['kt-plan-clear']).
 *
 * Pur : aucun DOM, aucun stockage. Le rattrapage est lié à l'endroit où l'on
 * a vidé : le même compte, le même établissement, la même équipe en mémoire.
 * Si l'un d'eux a changé avant le toucher (autre compte, autre établissement
 * du même type, équipe rechargée), il est refusé et rien n'est écrit : sinon
 * le planning d'un commerce atterrirait dans un autre (audit GPT, 30 nov.
 * 2026). tools/planning-clear-undo-test.mjs le tient. */

/* Retire de `shifts` (membre → jour → service) les jours de la période ;
 * rend ce qui a été retiré, [membre, jour, service]. */
export function clearPeriod(shifts, days) {
  const removed = [];
  Object.keys(shifts || {}).forEach((mid) => {
    (days || []).forEach((d) => {
      if (shifts[mid][d] !== undefined) { removed.push([mid, d, shifts[mid][d]]); delete shifts[mid][d]; }
    });
  });
  return removed;
}

/* L'endroit d'un planning : compte, équipe en mémoire, clé et identité de
 * l'établissement. */
export function scopeOf({ account, root, venueKey, venueId }) {
  return { account: String(account || ''), root: root || null, venueKey: String(venueKey || ''), venueId: String(venueId || '') };
}

const same = (a, b) => !!a && !!b && a.root !== null && a.root === b.root
  && a.account === b.account && a.venueKey === b.venueKey && a.venueId === b.venueId;

/* Remet les services retirés, jamais par-dessus un service tapé depuis.
 * `shiftsOf()` n'est lu que si l'endroit n'a pas changé. */
export function restoreCleared({ removed, scope, now, shiftsOf }) {
  if (!same(scope, now)) return { restored: 0, refused: true };
  const back = shiftsOf();
  let restored = 0;
  (removed || []).forEach(([mid, d, v]) => {
    const row = back[mid] || (back[mid] = {});
    if (row[d] === undefined) { row[d] = v; restored++; }
  });
  return { restored, refused: false };
}

/* Ce que dit le toast quand l'endroit a changé (FR, EN, AR) : la copie vit
 * ici, pas tapée dans team-hours.js (garde i18n dynamique). */
const REFUSED = {
  fr: 'Planning d’un autre établissement ouvert, rien n’a été remis.',
  en: 'Another establishment is open, nothing was put back.',
  ar: 'مؤسسة أخرى مفتوحة، لم يُسترجع شيء.',
};
export function refusedText(lang) {
  return REFUSED[lang] || REFUSED.fr;
}
