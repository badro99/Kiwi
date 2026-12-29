/* Kiwi Caisse · la caisse se verrouille toute seule (God mode › tillLock,
 * « Verrouillage automatique de la caisse »). Éteint par défaut, allumé par
 * défaut pour Browse et Sweet Browse ; un réglage écrit dans God mode
 * l'emporte toujours.
 *
 * Browse, 28 déc. 2026 : deux caissiers travaillent sur la même caisse. Elle
 * restait ouverte au nom du premier toute la journée, et toutes les ventes
 * partaient sous son nom. Allumé, après LOCK_MS sans un geste, le pavé couvre
 * l'écran : la personne qui tape son code est celle qui vend.
 *
 * C'est une COUVERTURE, pas une sortie : la commande en cours, la table
 * ouverte et le paiement affiché restent dessous, exactement où ils étaient.
 * La caisse continue de recevoir les commandes de la salle, de sonner et
 * d'imprimer les bons pendant qu'elle est couverte (le verrou d'avant,
 * lockoutKitchen, coupe cette réception : bon pour quelques secondes, pas pour
 * une heure creuse). « Changer de caissier » passe par ici aussi, pour que
 * deux personnes se relaient en deux touches et un code.
 *
 * On compare des HEURES, on ne compte pas des tics : un iPad en veille gèle les
 * minuteurs, donc le retour à l'écran juge aussi (comme assets/idle-lock.js).
 * Jamais sans pouvoir rouvrir : la caisse ne se couvre que si le code de la
 * personne en poste est connu de l'appareil, même quand tout a l'air en ligne.
 * Un Wi-Fi sans internet derrière se dit « en ligne » (Sweet Browse, 28 déc.
 * 2026) : la caisse se couvrait, puis aucun code ne passait. Code inconnu ici
 * (retiré de l'équipe, pas tapé depuis trois jours) : on demande d'abord au
 * serveur s'il répond VRAIMENT, et la caisse se couvre s'il répond.
 *
 * Script classique de la liste data-caisse-script (kiwi-caisse.html), lu par
 * till-frame.js après `typeof … === 'function'`. Le code est jugé par
 * caisse-pairing.js › verifyReply, donc par le serveur, comme à l'ouverture. */

    const TILL_LOCK_MS = 5 * 60 * 1000;
    const TILL_LOCK_TICK_MS = 5 * 1000;
    let tillLockCovered = false, tillLockLast = Date.now();

    function tillLockOn() {
      const f = (window.KiwiConfig && window.KiwiConfig.features) || {};
      if (f.tillLock === true || f.tillLock === false) return f.tillLock;
      let slug = '';
      try { slug = String(currentMerchantSlug() || '').trim().toLowerCase(); } catch (_) {}
      return slug === 'browse' || slug === 'sweet-browse';
    }

    /* La règle, sans DOM (tools/till-lock-test.mjs). */
    function tillLockDecide(s) {
      if (!s.on) return 'off';
      if (s.covered) return 'covered';
      if (!s.open) return 'not-open';          // pavé, ouverture du service ou écran cuisine à l'écran
      if (!s.staff) return 'nobody';           // magasin sans code, ou vue support
      if (!s.canReopen) return 'no-way-back';  // code inconnu ici : une coupure l'enfermerait
      return s.idleMs >= TILL_LOCK_MS ? 'lock' : 'recent';
    }

    function tillLockState() {
      const door = window.KiwiCaissePairing, body = document.body;
      const staff = window.KiwiStaff || null;
      const venue = door && door.pairedVenue ? door.pairedVenue() : null;
      let support = false, known = false;
      try { support = !!sessionStorage.getItem('kiwi:tillOperator:v1'); } catch (_) {}
      if (staff && door && door.offlineKnows) known = door.offlineKnows(staff.id);
      return {
        on: tillLockOn(), covered: tillLockCovered,
        open: !!(venue && venue.merchant && window.KiwiTillPin && window.KiwiTillPin.lock && body.classList.contains('is-unlocked')
          && !body.classList.contains('is-kitchen') && !body.classList.contains('is-pos') && !tillLockPadShown()),
        staff: !!(staff && !support), canReopen: known, idleMs: Date.now() - tillLockLast,
      };
    }
    function tillLockPadShown() {
      const pad = document.getElementById('cp-pin-screen');
      return !!(pad && pad.isConnected && getComputedStyle(pad).display !== 'none');
    }

    /* Au-dessus de tout, fenêtres et reçus compris : le pavé est à 500, une
       fenêtre de paiement va bien plus haut. Une boîte <dialog> modale vit sur
       une couche que z-index n'atteint pas : elle se ferme. */
    function tillLockCover() {
      const door = window.KiwiCaissePairing, venue = door.pairedVenue();
      tillLockCovered = true;
      document.querySelectorAll('dialog[open]').forEach((d) => { try { if (d.matches(':modal')) d.close(); } catch (_) {} });
      const active = document.activeElement;
      if (active && active.blur) active.blur();
      window.KiwiTillPin.lock(venue, {
        verify: (code) => door.verifyReply(code),
        row: (code) => door.offlineRow(code),
        accept: tillLockAccept,
        pair: () => { tillLockUncover(); door.showPad(true); },
      });
      const pad = document.getElementById('cp-pin-screen');
      if (pad) pad.style.zIndex = '2147483600';
    }
    function tillLockUncover() {
      tillLockCovered = false; tillLockLast = Date.now();
      const pad = document.getElementById('cp-pin-screen');
      if (pad) { pad.style.zIndex = ''; pad.style.display = 'none'; }
    }
    function tillLockAccept(who) {
      window.KiwiCaissePairing.setStaff(who);   // la caisse sait qui tape à partir de maintenant : kiwi-staff met le nom à jour partout
      tillLockUncover();
      try { renderCashierCard(); persistShift(); } catch (_) {}
    }

    /* « Changer de caissier » : tout de suite, sans attendre les cinq minutes. */
    function tillLockNow() {
      const why = tillLockDecide({ ...tillLockState(), idleMs: TILL_LOCK_MS });
      if (why !== 'lock') return false;
      tillLockCover();
      return true;
    }
    function tillLockCheck() {
      if (tillLockCovered && !tillLockPadShown()) { tillLockCover(); return 'covered'; }   // l'ouverture qui finissait en retard a caché le pavé
      const why = tillLockDecide(tillLockState());
      if (why === 'lock') tillLockCover();
      else if (why === 'no-way-back' && Date.now() - tillLockLast >= TILL_LOCK_MS) tillLockIfAnswered();
      return why;
    }
    /* Une question par minute au plus, 4 s pour répondre. Une réponse, même un
       refus, dit que le code pourra être jugé ; un silence ne couvre rien. */
    let tillLockAsked = 0;
    function tillLockIfAnswered() {
      if (Date.now() - tillLockAsked < 60000) return;
      tillLockAsked = Date.now();
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 4000);
      fetch('/api/config?merchant=' + encodeURIComponent(String(currentMerchantSlug() || '')), { cache: 'no-store', signal: stop.signal }).then((res) => {
        if (res.status < 500 && tillLockDecide({ ...tillLockState(), canReopen: true }) === 'lock') tillLockCover();
      }).catch(() => {}).finally(() => clearTimeout(timer));
    }

    ['pointerdown', 'touchstart', 'keydown', 'wheel', 'input'].forEach((ev) => {
      window.addEventListener(ev, () => {
        /* Le premier geste au retour de veille arrive avant le minuteur : il ne
           rouvre pas une caisse restée seule. */
        if (!tillLockCovered && Date.now() - tillLockLast >= TILL_LOCK_MS) tillLockCheck();
        tillLockLast = Date.now();
      }, { capture: true, passive: true });
    });
    /* Couverte, la caisse n'écoute plus ses raccourcis (F2 à F4, « / »). */
    window.addEventListener('keydown', (e) => {
      if (!tillLockCovered || /^(?:\d|Backspace|Enter|Tab|Escape| )$/.test(e.key)) return;
      e.preventDefault(); e.stopImmediatePropagation();
    }, true);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) tillLockCheck(); });
    window.addEventListener('pageshow', (e) => { if (e.persisted) tillLockCheck(); });
    /* Rechargée pour une mise à jour pendant qu'elle était couverte
       (till-auto-update.js › keepCashier) : elle revient couverte. */
    document.addEventListener('kiwi:till-cover', tillLockCover);
    setInterval(tillLockCheck, TILL_LOCK_TICK_MS);
