/* Kiwi Caisse · le comptage à l'aveugle (God mode › blindCount, « Comptage à
 * l'aveugle »), pour les restaurants de centre commercial seulement (God mode ›
 * mallRestaurant). Éteint par défaut, allumé par défaut pour Jon's Burgers.
 *
 * Jon's Burgers, 29 déc. 2026 : la caisse disait « Attendu 5 000 » avant de
 * demander le compte. Avec 5 200 dans le tiroir, il suffisait d'écrire 5 000 et
 * de garder 200. Allumé, la personne en caisse compte et écrit ce qu'elle a
 * trouvé, rien d'autre : ni l'attendu, ni l'écart, ni un total qui permet de le
 * retrouver (total des ventes moins total carte = espèces). Le PROPRIÉTAIRE en
 * poste avec son code voit tout, comme avant (staff-perms-till.js › ownerGate).
 *
 * Rien n'est perdu : la clôture part avec l'attendu, le compté et l'écart
 * (cash_session_events), le rapport journalier les garde, et le patron reçoit
 * chaque résultat, zéro compris (functions/api/_close-gap-alert.js).
 *
 * Dans le doute on cache : personne en poste, rôle inconnu ou vue support, c'est
 * le comptage à l'aveugle. Hors ligne au démarrage, le dernier réglage connu de
 * ce commerce vaut. Script classique de la liste data-caisse-script. */

    const BLIND_COUNT_SHOPS = ['jon-s-burgers-blue-tacos'];

    /* La règle, sans DOM (tools/blind-count-browser-test.mjs). */
    function blindCountRule(slug, features, loaded, remembered) {
      const f = features || {}, listed = BLIND_COUNT_SHOPS.indexOf(slug) !== -1;
      if (!loaded) return remembered == null ? listed : remembered;
      if (f.mallRestaurant !== true) return false;
      return typeof f.blindCount === 'boolean' ? f.blindCount : listed;
    }
    function blindCountShop() {
      const c = window.KiwiConfig || {};
      let slug = '', kept = null;
      try { slug = String(currentMerchantSlug() || '').trim().toLowerCase(); } catch (_) {}
      const key = 'kiwiBlindCount@' + slug;
      try { const v = localStorage.getItem(key); kept = v == null ? null : v === '1'; } catch (_) {}
      const on = blindCountRule(slug, c.features, !!c.loaded, kept);
      if (c.loaded && slug && kept !== on) { try { localStorage.setItem(key, on ? '1' : '0'); } catch (_) {} }
      return on;
    }
    function blindCountOn() {
      if (!blindCountShop()) return false;
      const door = window.KiwiCaissePairing, gate = door && door.ownerGate ? door.ownerGate() : null;
      return !(gate && gate.noShift === false);
    }

    /* Les écrans livrés gardent leur calcul ; ce qui donne la réponse n'est pas
       montré. Les fenêtres 2027 (kit/till.js, kit/till-z.js) ne l'écrivent pas. */
    const BLIND_COUNT_HIDES = [
      '#clo-rows', '#clo-drawer-lines', '#clo-ecart-line', '#clo-highlight', '#clo-print', '#clo-card-ecart-line', '#clo-card-box .clo-drawer-line',
      '#ho-recon', '#ho-ecart', '#ho-card .ho-recon', '#ho-card-ecart', '.is-blind-hidden',
      '#stat-txns-delta', '[data-blind="avg"]', '#jr-summary',
      '#rp-tabs [data-rp-tab="resume"]', '[data-rp-act="print-report"]', '[data-rp-act="print-items"]', '.rp-it-t', '.rp-cat-v', '.rp-h em',
    ];
    function blindCountSync() {
      const body = document.body;
      if (!body) return false;
      const on = blindCountOn();
      if (on && !document.getElementById('blind-count-css')) {
        const css = document.createElement('style');
        css.id = 'blind-count-css';
        css.textContent = BLIND_COUNT_HIDES.map((s) => 'body.is-blind-count ' + s).join(',') + '{display:none!important}';
        document.head.appendChild(css);
        const now = document.getElementById('cm-current'), recon = document.getElementById('ho-recon'), avg = document.getElementById('stat-avg');
        const label = recon && recon.previousElementSibling, line = now && now.closest('p'), card = avg && avg.closest('.stat-card');
        if (line) line.classList.add('is-blind-hidden');
        if (label && label.classList.contains('rm-section-label')) label.classList.add('is-blind-hidden');
        if (card) card.setAttribute('data-blind', 'avg');
      }
      body.classList.toggle('is-blind-count', on);
      return on;
    }

    ['kiwi-staff', 'kiwi-config', 'kiwi-paired', 'kiwi:till-handover'].forEach((ev) => document.addEventListener(ev, () => setTimeout(blindCountSync, 0)));
    /* Le poste peut changer de main sans un de ces évènements (code de poste
       expiré, reprise après une mise à jour) : chaque geste rejuge. */
    ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, blindCountSync, { capture: true, passive: true }));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) blindCountSync(); });
    setTimeout(blindCountSync, 0);
