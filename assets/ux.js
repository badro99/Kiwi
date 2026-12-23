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

/* ═══════════════════════════════════════════════════════════════════════════
 * Gabarit de page · the two pieces of the page template a stylesheet cannot
 * give (docs/specs/page-template.md):
 *   Kiwi.pageHead({ title, subtitle, actions })  the header, for the pages that
 *     draw their own shell instead of going through Kiwi.appPage;
 *   Kiwi.pageActions(html)  the header's buttons, folded by themselves on a phone;
 *   Kiwi.pageMore(buttonsHtml)  the « Plus » menu. The folded buttons stay in
 *     the page, hidden, and are clicked through: no function is lost or rewired.
 * ═══════════════════════════════════════════════════════════════════════════ */
(() => {
  'use strict';
  const K = window.Kiwi;
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lang = () => document.documentElement.lang || 'fr';
  const MORE = { fr: 'Plus d’actions', en: 'More actions', ar: 'إجراءات أخرى' };
  /* Material Symbols · more_horiz */
  const ICON = '<svg viewBox="0 -960 960 960" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M240-400q-33 0-56.5-23.5T160-480q0-33 23.5-56.5T240-560q33 0 56.5 23.5T320-480q0 33-23.5 56.5T240-400Zm240 0q-33 0-56.5-23.5T400-480q0-33 23.5-56.5T480-560q33 0 56.5 23.5T560-480q0 33-23.5 56.5T480-400Zm240 0q-33 0-56.5-23.5T640-480q0-33 23.5-56.5T720-560q33 0 56.5 23.5T800-480q0 33-23.5 56.5T720-400Z"/></svg>';

  const moreButton = () => '<button type="button" class="kb kb-icon" data-action="page-more" aria-haspopup="menu" aria-label="'
    + esc(MORE[lang()] || MORE.fr) + '">' + ICON + '</button>';

  /* On a phone the header shows the last action and « Plus »; the others fold
   * into it. Done here, once, so no page has to think about it. */
  K.pageActions = (html) => {
    const t = document.createElement('template');
    t.innerHTML = '<div class="kpg-actions">' + html + '</div>';
    const box = t.content.firstChild, kids = [...box.children];
    if (kids.length > 2) {
      const more = box.querySelector('.kpg-more');
      kids.slice(0, -1).forEach((k) => { if (k !== more) k.classList.add('kpg-fold'); });
      if (!more) box.lastElementChild.insertAdjacentHTML('beforebegin', '<span class="kpg-more auto">' + moreButton() + '</span>');
    }
    return box.outerHTML;
  };
  K.pageHead = ({ title, subtitle, actions }) => {
    const segs = String(subtitle || '').split(' · ').filter(Boolean);
    return '<div class="genpage-head" data-zone="head"><h1 tabindex="-1">' + esc(title) + '</h1>'
      + (segs.length ? '<p>' + segs.map((s) => '<span class="seg">' + esc(s) + '</span>').join('<i class="dot" aria-hidden="true"></i>') + '</p>' : '')
      + (actions ? K.pageActions(actions) : '') + '</div>';
  };
  K.pageMore = (buttons) => '<span class="kpg-more">' + moreButton() + '<span class="kpg-more-items" hidden>' + buttons + '</span></span>';

  K.handlers = K.handlers || {};
  K.handlers['page-more'] = (el) => {
    const bar = el.closest('.kpg-actions') || el.parentElement;
    const folded = [...bar.querySelectorAll('.kpg-fold')].filter((b) => getComputedStyle(b).display === 'none');
    const items = [...folded, ...bar.querySelectorAll('.kpg-more-items > *')].filter((b) => !b.disabled && !b.hidden)
      .map((b) => ({ label: b.textContent.trim(), onClick: () => b.click() }));
    if (items.length) K.menu(el, items);
  };
  /* A tap that came before its page did (assets/pages/dashboard-startup.js) says so. */
  document.addEventListener('kiwi:dashboard-wait', (e) => K.toast(e.detail, { type: 'info' }));
})();
