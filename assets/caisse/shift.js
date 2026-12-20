/* Owner: caisse operator login and shift initialization helpers.
 * Exposes the classic global function declarations below.
 * Requires caisse-app.js shared lexical state and the accounting/floor/kitchen
 * declarations. No startup effects; load before caisse-app.js initializers.
 */

    function tillKitOpenFloat() {
      if (!tillKitOn() || !customElements.get('k-cash-count') || !customElements.get('k-sheet')) return false;
      if (tillKitFloat) tillKitFloat.sheet.remove();
      const sheet = document.createElement('k-sheet');
      sheet.setAttribute('size', 'count');
      const cc = document.createElement('k-cash-count');
      cc.setAttribute('mode', 'open');
      sheet.appendChild(cc);
      document.body.appendChild(sheet);
      const done = () => { try { cc.committed(); } catch (_) {} sheet.removeAttribute('open'); setTimeout(() => sheet.remove(), 400); tillKitFloat = null; };
      tillKitFloat = { sheet, cc, done };
      sheet.addEventListener('kiwi:action', (e) => {
        const d = e.detail || {};
        if (d.action === 'k.sheet.close') { sheet.removeAttribute('open'); return; }
        /* « Saisir le total » : les puces livrées et leur montant libre. */
        if (d.action === 'k.cash-count.enter-total') {
          sheet.removeAttribute('open');
          const box = $('.clockin-float');
          if (box) box.classList.add('k-shown');
          const other = $('#ci-float-chips [data-float="custom"]');
          if (other) other.click();
          return;
        }
        if (d.action !== 'k.cash-count.open') return;
        const v = d.value || {};
        openingFloat = Math.max(0, Number(v.counted) || 0);
        floatChosen = true;
        rememberFloat(openingFloat);
        openService();
      });
      let last = NaN;
      try { last = parseFloat(localStorage.getItem(floatMemKey())); } catch (_) {}
      cc.count = { lastFloat: Number.isFinite(last) && last > 0 ? last : null };
      sheet.setAttribute('open', '');
      return true;
    }

    

    function renderPinDots() {
      $$('#pin-dots .pin-dot').forEach((d, i) => {
        d.classList.toggle('is-filled', i < pinBuffer.length);
      });
    }

    /* Support access skips a staff PIN only after pairing proves the named
       operator. It is NOT permission to open a new merchant service on load,
       overwrite its provisional Z, or resume a local cashier's journal. */
    function operatorCaisseRequested() {
      try {
        return new URLSearchParams(location.search || '').get('op') === '1';
      } catch (_) { return false; }
    }

    function unlockApp() {
      /* PIN accepted · cross-fade the PIN into the clock-in screen
       * (ouverture de caisse). The greeting flash + shell dive-in now
       * run from openService(), once the cashier opens the register. */
      const clockinEl = document.getElementById('clockin-screen');

      /* God Mode prouvé par /api/me pour CE magasin (caisse-pairing.js pose
         kiwi:tillOperator:v1) entre sans écran de fond d'ouverture, comme la
         boutique (f41e75a4) : il regarde la caisse, n'ouvre ni ne reprend aucun
         service, rien n'est écrit chez le commerçant (owner, 2 nov. 2026). */
      let proven = false;
      try { proven = operatorCaisseRequested() && sessionStorage.getItem('kiwi:tillOperator:v1') === currentMerchantSlug(); } catch (_) {}
      if (proven) { enterShellDirectly(); return; }

      /* Service déjà ouvert : « Changer de caissier » a reverrouillé la caisse.
         Le code rend la caisse au nouveau caissier, sans rouvrir le service ;
         l'écran d'ouverture est caché pour de bon depuis l'ouverture
         (Jon's Burgers, 25 nov. 2026 : écran vide, touches sur le menu caché). */
      if (shiftOpenedAt) {
        $$('#pin-dots .pin-dot').forEach((d, i) => setTimeout(() => d.classList.add('is-success'), i * 70));
        setTimeout(() => { pinScreen.classList.add('is-leaving'); enterShellDirectly(); }, 460);
        return;
      }

      if (operatorCaisseRequested()) {
        const notice = document.getElementById('operator-service-notice');
        if (notice) notice.hidden = false;
        const link = document.getElementById('operator-dashboard-link');
        if (link) link.href = '/dashboard?op=1&merchant=' + encodeURIComponent(currentMerchantSlug());
      }

      // t=0..210: success pop on the 4 dots, staggered left → right.
      $$('#pin-dots .pin-dot').forEach((d, i) => {
        setTimeout(() => d.classList.add('is-success'), i * 70);
      });

      // t=460: cross-fade · PIN out, clock-in screen in.
      setTimeout(() => {
        pinScreen.classList.add('is-leaving');
        if (clockinEl) {
          clockinEl.classList.add('is-visible');
          /* La page sous l'ouverture prend son fond (caisse-shell-payment.css). Un
             attribut, pas un :has() sur <html> : celui-ci faisait recalculer toute
             la page à chaque changement, 107 ms par geste avec 3 000 articles. */
          const page = document.documentElement; page.setAttribute('data-clockin', '');
          new MutationObserver((_, o) => { if (clockinEl.classList.contains('is-leaving') || !clockinEl.classList.contains('is-visible')) { page.removeAttribute('data-clockin'); o.disconnect(); } }).observe(clockinEl, { attributes: true, attributeFilter: ['class'] });
          clockinEl.setAttribute('aria-hidden', 'false');
        }
        /* Ce que la dernière clôture a laissé à vérifier (écart, Z) : dit ici,
           à l'ouverture, au lieu d'avoir bloqué la clôture (22 nov. 2026). */
        document.dispatchEvent(new CustomEvent('kiwi:till-opening', { detail: { slug: currentMerchantSlug() } }));
      }, 460);

      // t=940: PIN gone.
      setTimeout(() => { pinScreen.style.display = 'none'; }, 940);
    }

    
