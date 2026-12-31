/* Espèces reçues : le montant proposé s'efface au premier chiffre tapé.
 *
 * Chaque caisse ouvre « Espèces reçues » avec le compte juste déjà écrit. Taper 100
 * par-dessus « 150 » donnait 150100, un rendu de 149 950 MAD et un bouton Confirmer
 * actif (épicerie, 28 décembre 2026). Le compte juste reste la réponse d'un seul
 * geste ; dès qu'on tape, c'est ce qu'on tape qui compte. Il en va de même d'un
 * montant posé par un bouton (« +50 », « moitié »).
 *
 * Deux moyens, parce qu'aucun ne suffit seul : le contenu est sélectionné à l'arrivée
 * dans le champ (le clavier d'une tablette remplace la sélection), et le premier
 * caractère tapé vide un montant que personne n'a tapé (le toucher suivant perd la
 * sélection). Effacer un chiffre garde le reste : on corrige un montant comme avant.
 *
 * Chargé par assets/pos-dispatch.js avec la caisse du métier, pour tous les métiers :
 * ils partagent la classe « cash-input ». */
(function () {
  const doc = document, typed = new WeakMap();
  const field = (e) => {
    const el = e.target;
    return el && el.matches && el.matches('input.cash-input') && !el.readOnly && !el.disabled ? el : null;
  };
  const proposed = (el) => !!el.value && typed.get(el) !== el.value;
  doc.addEventListener('input', (e) => { const el = field(e); if (el) typed.set(el, el.value); }, true);
  doc.addEventListener('beforeinput', (e) => {
    const el = field(e);
    if (el && /^insert/.test(e.inputType || '') && proposed(el)) el.value = '';
  }, true);
  doc.addEventListener('focusin', (e) => {
    const el = field(e);
    if (el && proposed(el)) requestAnimationFrame(() => { if (doc.activeElement === el && proposed(el)) try { el.select(); } catch (_) {} });
  });
})();
