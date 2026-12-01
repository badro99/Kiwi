/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · raccourcis clavier du tableau de bord
 *  « ? » ouvre la fenêtre des raccourcis ; G puis une lettre ouvre une section.
 *
 * Ce fichier portait aussi les gestes de l'époque landing (barre de
 * défilement, parallaxe, infobulles de carte, calculateur, onde au clic,
 * « il y a X secondes » compté depuis l'affichage, mots du titre découpés).
 * Retirés le 1er décembre 2026 : sur le tableau de bord ils se battaient avec
 * le mouvement du kit. tools/legacy-micro-interactions-retired-test.mjs
 * ─────────────────────────────────────────────────────────────────────────── */
(() => {
  'use strict';

  /* ─── Keyboard shortcuts overlay ─── */
  function initShortcutsOverlay() {
    function open() {
      if (document.querySelector('.kb-overlay-backdrop')) return;
      const isDash = /dashboard(?:\.html)?(?:$|\/)/.test(location.pathname);
      const back = document.createElement('div');
      back.className = 'kb-overlay-backdrop';
      back.innerHTML = `
        <div class="kb-overlay">
          <div class="kb-head">
            <h3>Raccourcis clavier</h3>
            <div class="hint">Appuyez sur <kbd>?</kbd> pour ouvrir</div>
          </div>
          <div class="kb-list">
            ${isDash ? `
              <div class="kb-section-head">Navigation</div>
              <div class="kb-row"><div class="kb-label">Ouvrir la recherche</div><div class="kb-keys"><kbd>⌘</kbd><kbd>K</kbd></div></div>
              <div class="kb-row"><div class="kb-label">Kiwi AI Agent</div><div class="kb-keys"><kbd>⌘</kbd><kbd>J</kbd></div></div>
              <div class="kb-row"><div class="kb-label">Nouvelle vente</div><div class="kb-keys"><kbd>N</kbd></div></div>
              <div class="kb-row"><div class="kb-label">Exporter</div><div class="kb-keys"><kbd>E</kbd></div></div>
              <div class="kb-section-head">Basculer</div>
              <div class="kb-row"><div class="kb-label">Mode Simple / Pro</div><div class="kb-keys"><kbd>⌘</kbd><kbd>⇧</kbd><kbd>M</kbd></div></div>
            ` : `
              <div class="kb-section-head">Navigation</div>
              <div class="kb-row"><div class="kb-label">Commencer l'inscription</div><div class="kb-keys"><kbd>⌘</kbd><kbd>K</kbd></div></div>
              <div class="kb-row"><div class="kb-label">Voir la démo</div><div class="kb-keys"><kbd>D</kbd></div></div>
            `}
            <div class="kb-section-head">Général</div>
            <div class="kb-row"><div class="kb-label">Fermer</div><div class="kb-keys"><kbd>Esc</kbd></div></div>
            <div class="kb-row"><div class="kb-label">Afficher cette aide</div><div class="kb-keys"><kbd>?</kbd></div></div>
          </div>
        </div>
      `;
      document.body.appendChild(back);
      requestAnimationFrame(() => back.classList.add('in'));
      const close = () => {
        back.classList.remove('in');
        setTimeout(() => back.remove(), 280);
        document.removeEventListener('keydown', esc);
      };
      const esc = (e) => { if (e.key === 'Escape') close(); };
      document.addEventListener('keydown', esc);
      back.addEventListener('click', (e) => { if (e.target === back) close(); });
    }
    /* La cible d'un événement clavier n'est pas toujours un élément. Le menu
     * mobile ferme les surfaces ouvertes en envoyant un Escape sur `document`
     * (mobile-nav.js), et `document` n'a pas de méthode .matches() : la ligne
     * plus bas s'exécute à CHAQUE touche sur le tableau de bord, donc chaque
     * fermeture depuis le téléphone jetait un TypeError non rattrapé. Même
     * garde que onboarding.js:679 et team.js:1961, qui la portent déjà. */
    const typing = (e) => {
      const t = e.target;
      return !!(t && typeof t.matches === 'function'
        && t.matches('input, textarea, [contenteditable]'));
    };

    document.addEventListener('keydown', (e) => {
      if (e.key === '?' && !typing(e)) {
        e.preventDefault();
        open();
      }
      // Single key shortcuts on dashboard
      if (!typing(e) && /dashboard(?:\.html)?(?:$|\/)/.test(location.pathname)) {
        if (e.key === 'n' && !e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          window.Kiwi?.handlers?.['new-sale']?.();
        }
        if (e.key === 'e' && !e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          window.Kiwi?.handlers?.export?.();
        }
      }
    });
    // Topbar shortcuts hint button removed per founder direction (2026-04-25).
    // The `?` keyboard shortcut still opens the overlay; only the visible button is gone.
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initShortcutsOverlay);
  else initShortcutsOverlay();
})();
