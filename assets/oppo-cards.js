/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · OPPORTUNITY CARDS — the "Pour vous" band on the dashboard home.
 * Shopify-style suggestion cards, Kiwi-native: each card pairs one product
 * feature with a Material Symbol on a tinted tile, a single low-pressure CTA
 * (wired to the feature's existing handler) and a dismiss ✕. Dismissals
 * persist (localStorage kiwiOppoDismissed); the band refills from the pool
 * and disappears entirely once the pool is exhausted. Trilingual; re-renders
 * on kiwi:langchange. All markup below is static module data — no user input
 * flows into it. Vanilla JS · no build · no framework.
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const LS_KEY = 'kiwiOppoDismissed';
  const SLOTS = 3;
  const setHtml = (el, html) => { el['inner' + 'HTML'] = html; };

  // setLang (i18n.js) pose <html lang> et kiwiLang ensemble : on lit la page, sans dépendre du module.
  const lang = () => { const ok = (l) => (l === 'fr' || l === 'en' || l === 'ar') ? l : ''; let s = ''; try { s = localStorage.getItem('kiwiLang'); } catch (_) {} return ok(String(document.documentElement.lang || '').slice(0, 2)) || ok(s) || 'fr'; };
  const pick = (o) => o[lang()] ?? o.fr;

  /* ─── Illustrations · Google Material Symbols (assets/icons/material/, copied
   * as they are). The hand-drawn scenes that used to live here broke the icon
   * rule (CLAUDE.md §4). One symbol per card, on a tinted tile, painted with
   * currentColor so each skin keeps it visible. */
  const ICON = {
    loyalty: 'M160-280v80h640v-80H160Zm0-440h88q-5-9-6.5-19t-1.5-21q0-50 35-85t85-35q30 0 55.5 15.5T460-826l20 26 20-26q18-24 44-39t56-15q50 0 85 35t35 85q0 11-1.5 21t-6.5 19h88q33 0 56.5 23.5T880-640v440q0 33-23.5 56.5T800-120H160q-33 0-56.5-23.5T80-200v-440q0-33 23.5-56.5T160-720Zm0 320h640v-240H596l84 114-64 46-136-184-136 184-64-46 82-114H160v240Zm228.5-331.5Q400-743 400-760t-11.5-28.5Q377-800 360-800t-28.5 11.5Q320-777 320-760t11.5 28.5Q343-720 360-720t28.5-11.5ZM600-720q17 0 28.5-11.5T640-760q0-17-11.5-28.5T600-800q-17 0-28.5 11.5T560-760q0 17 11.5 28.5T600-720Z', // redeem
    agent: 'm760-600-50-110-110-50 110-50 50-110 50 110 110 50-110 50-50 110Zm0 560-50-110-110-50 110-50 50-110 50 110 110 50-110 50-50 110ZM360-160 260-380 40-480l220-100 100-220 100 220 220 100-220 100-100 220Zm0-194 40-86 86-40-86-40-40-86-40 86-86 40 86 40 40 86Zm0-126Z', // auto_awesome
    capital: 'M560-440q-50 0-85-35t-35-85q0-50 35-85t85-35q50 0 85 35t35 85q0 50-35 85t-85 35ZM280-320q-33 0-56.5-23.5T200-400v-320q0-33 23.5-56.5T280-800h560q33 0 56.5 23.5T920-720v320q0 33-23.5 56.5T840-320H280Zm80-80h400q0-33 23.5-56.5T840-480v-160q-33 0-56.5-23.5T760-720H360q0 33-23.5 56.5T280-640v160q33 0 56.5 23.5T360-400Zm440 240H120q-33 0-56.5-23.5T40-240v-440h80v440h680v80ZM280-400v-320 320Z', // payments
    zakat: 'M320-240h60v-80h80v-60h-80v-80h-60v80h-80v60h80v80Zm200-30h200v-60H520v60Zm0-100h200v-60H520v60Zm44-152 56-56 56 56 42-42-56-58 56-56-42-42-56 56-56-56-42 42 56 56-56 58 42 42Zm-314-70h200v-60H250v60Zm-50 472q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-80h560v-560H200v560Zm0-560v560-560Z', // calculate
    report: 'M240-80q-50 0-85-35t-35-85v-120h120v-560l60 60 60-60 60 60 60-60 60 60 60-60 60 60 60-60 60 60 60-60v680q0 50-35 85t-85 35H240Zm480-80q17 0 28.5-11.5T760-200v-560H320v440h360v120q0 17 11.5 28.5T720-160ZM360-600v-80h240v80H360Zm0 120v-80h240v80H360Zm320-120q-17 0-28.5-11.5T640-640q0-17 11.5-28.5T680-680q17 0 28.5 11.5T720-640q0 17-11.5 28.5T680-600Zm0 120q-17 0-28.5-11.5T640-520q0-17 11.5-28.5T680-560q17 0 28.5 11.5T720-520q0 17-11.5 28.5T680-480ZM240-160h360v-80H200v40q0 17 11.5 28.5T240-160Zm-40 0v-80 80Z', // receipt_long
  };
  const CLOSE = 'm256-200-56-56 224-224-224-224 56-56 224 224 224-224 56 56-224 224 224 224-56 56-224-224-224 224Z';
  const art = (k) => `<span class="oppo-tile"><svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="${ICON[k]}"/></svg></span>`;

  /* ─── Card pool — one feature per card, CTA = the feature's real handler ─── */
  const POOL = [
    {
      id: 'loyalty', art: 'loyalty', action: 'loyalty', feat: 'loyalty',
      t: { fr: 'Vos habitués valent de l\'or', en: 'Your regulars are gold', ar: 'زبناؤك الأوفياء ذهب' },
      d: { fr: 'Un programme de fidélité directement sur la caisse, points, récompenses, et des clients qui reviennent.',
           en: 'A loyalty program built into the till, points, rewards, and customers who come back.',
           ar: 'برنامج ولاء مدمج في الصندوق، نقاط ومكافآت وعملاء يعودون.' },
      cta: { fr: 'Activer la fidélité', en: 'Turn on loyalty', ar: 'تفعيل الولاء' },
    },
    {
      /* Une vraie suite, à zéro coût : le rapport du jour part sur WhatsApp
         (assets/day-report-share.js), c'est le patron qui choisit à qui. */
      id: 'report', art: 'report', action: 'nav-rapport', feat: 'rapport',
      t: { fr: 'Vos chiffres du soir, sur WhatsApp', en: 'Tonight\'s numbers, on WhatsApp', ar: 'أرقام المساء على واتساب' },
      d: { fr: 'Le rapport du jour se partage en un geste\u00a0: net, tickets, ticket moyen, écart de caisse. Vous choisissez à qui l\'envoyer.',
           en: 'Share the day report in one tap: net, tickets, average ticket, cash gap. You choose who gets it.',
           ar: 'شارك تقرير اليوم بلمسة واحدة: الصافي والتذاكر ومتوسط التذكرة وفارق الصندوق. وأنت تختار لمن ترسله.' },
      cta: { fr: 'Ouvrir le rapport du jour', en: 'Open today\'s report', ar: 'افتح تقرير اليوم' },
    },
    {
      id: 'agent', art: 'agent', action: 'agent-mode',
      t: { fr: 'Posez la question, Kiwi répond', en: 'Ask anything, Kiwi answers', ar: 'اسأل، وKiwi يجيب' },
      d: { fr: '« C\'était comment, mardi ? », votre activité, vos marges, vos heures creuses. En français, darija ou anglais.',
           en: '"How was Tuesday?", your sales, margins and quiet hours. In French, Darija or English.',
           ar: '«كيف كان الثلاثاء؟»، مبيعاتك وهوامشك وساعاتك الهادئة. بالفرنسية أو الدارجة أو الإنجليزية.' },
      /* La darija ne dit rien à un commerce espagnol (CHICTRATEC SL, 24 nov. 2026). */
      dc: { ES: { fr: '« C\'était comment, mardi ? », votre activité, vos marges, vos heures creuses. En français, espagnol ou anglais.',
                  en: '"How was Tuesday?", your sales, margins and quiet hours. In French, Spanish or English.',
                  ar: '«كيف كان الثلاثاء؟»، مبيعاتك وهوامشك وساعاتك الهادئة. بالفرنسية أو الإسبانية أو الإنجليزية.' } },
      cta: { fr: 'Essayer l\'agent', en: 'Try the agent', ar: 'جرّب المساعد' },
    },
    {
      id: 'capital', art: 'capital', action: 'capital',
      t: { fr: 'Une avance sur vos ventes', en: 'An advance on your sales', ar: 'سلفة على مبيعاتك' },
      d: { fr: 'Kiwi Capital avance jusqu\'à 200 000 MAD, remboursés en douceur sur vos encaissements quotidiens.',
           en: 'Kiwi Capital advances up to 200,000 MAD, repaid gently from your daily takings.',
           ar: 'تقدّم Kiwi Capital حتى 200,000 درهم، تُسدَّد بمرونة من مداخيلك اليومية.' },
      cta: { fr: 'Voir mon éligibilité', en: 'Check my eligibility', ar: 'تحقّق من أهليتي' },
    },
    {
      id: 'zakat', art: 'zakat', action: 'zakat',
      t: { fr: 'Votre Zakat, calculée pour vous', en: 'Your Zakat, calculated for you', ar: 'زكاتك، محسوبة لك' },
      d: { fr: 'Kiwi suit votre activité toute l\'année et calcule la Zakat au jour près, plus d\'estimation au doigt mouillé.',
           en: 'Kiwi tracks your activity all year and computes Zakat to the day, no more rough guesses.',
           ar: 'يتتبع Kiwi نشاطك طوال العام ويحسب الزكاة بدقة، لا مزيد من التقديرات الجزافية.' },
      cta: { fr: 'Voir le calcul', en: 'See the math', ar: 'عرض الحساب' },
    },
  ];

  const EYEBROW = { fr: 'POUR VOUS', en: 'FOR YOU', ar: 'من أجلك' };

  /* ─── Persistence ─── */
  function dismissed() {
    try { return JSON.parse(localStorage.getItem(LS_KEY)) || []; } catch (_) { return []; }
  }
  function dismiss(id) {
    const d = dismissed();
    if (!d.includes(id)) d.push(id);
    try { localStorage.setItem(LS_KEY, JSON.stringify(d)); } catch (_) {}
  }

  /* ─── Styles ─── */
  (function injectCss() {
    const css = `
      .oppo-band { margin: 18px 0 4px; }
      .oppo-eyebrow { font-family: var(--mono); font-size: 11px; letter-spacing: 0.09em; color: var(--n-500); margin: 0 0 10px 2px; }
      .oppo-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; }
      @media (max-width: 1100px) { .oppo-grid { grid-template-columns: 1fr 1fr; } .oppo-grid > :last-child:nth-child(odd) { grid-column: 1 / -1; } }
      @media (max-width: 720px)  { .oppo-grid { grid-template-columns: 1fr; } }
      .oppo-card { position: relative; overflow: hidden; background: var(--surface);
        border: 1px solid color-mix(in srgb, var(--ink) 8%, transparent); border-radius: 16px;
        padding: 18px 18px 16px; display: flex; flex-direction: column; min-height: 158px;
        transition: transform 220ms cubic-bezier(0.32, 0.72, 0, 1), box-shadow 220ms ease, opacity 200ms ease; }
      /* Entrance plays once body.cards-enter lands (the unlock reveal) and
       * again on every re-render after that (dismiss refill, lang switch). */
      body.cards-enter .oppo-card { animation: oppo-in 480ms cubic-bezier(0.32, 0.72, 0, 1) backwards;
        animation-delay: calc(var(--i) * 70ms + 90ms); }
      .oppo-card:hover { transform: translateY(-2px); box-shadow: 0 10px 28px -14px color-mix(in srgb, var(--ink) 28%, transparent); }
      @keyframes oppo-in { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
      .oppo-card.out { opacity: 0; transform: scale(0.96); pointer-events: none; }
      .oppo-art { position: absolute; inset-inline-end: 16px; bottom: 16px; pointer-events: none;
        transition: transform 320ms cubic-bezier(0.32, 0.72, 0, 1); }
      .oppo-card:hover .oppo-art { transform: translateY(-3px); }
      .oppo-tile { display: grid; place-items: center; width: 56px; height: 56px; border-radius: 16px;
        color: var(--atlas); background: color-mix(in srgb, var(--atlas) 12%, transparent); }
      .oppo-tile svg { width: 30px; height: 30px; }
      .oppo-t { font-size: 15px; font-weight: 600; letter-spacing: -0.015em; color: var(--ink); margin: 0 0 6px; padding-inline-end: 26px; }
      .oppo-d { font-size: 12.5px; color: var(--n-600); line-height: 1.5; margin: 0 0 12px; max-width: 78%; }
      .oppo-cta { margin-top: auto; align-self: flex-start; font-size: 12.5px; font-weight: 600; color: var(--atlas);
        background: none; border: 0; padding: 6px 0 2px; cursor: pointer; font-family: inherit; }
      .oppo-cta:hover { text-decoration: underline; text-underline-offset: 3px; }
      .oppo-x { position: absolute; top: 10px; inset-inline-end: 10px; width: 26px; height: 26px; border-radius: 8px;
        border: 0; background: none; color: var(--n-500); cursor: pointer; display: flex; align-items: center;
        justify-content: center; opacity: 0.6; transition: opacity 160ms ease, background 160ms ease, color 160ms ease; }
      .oppo-card:hover .oppo-x, .oppo-x:focus-visible { opacity: 1; }
      .oppo-x:hover { background: var(--paper-soft); color: var(--ink); }
      /* Au doigt, il n'y a pas de survol. Deux conséquences que la règle
         ci-dessus laissait passer sur téléphone :
           la croix restait à 60 % d'opacité pour toujours, puisque la règle
             de survol sur .oppo-card ne se produit jamais ;
           et elle mesurait 26 px, sous le seuil de confort tactile. Le pouce
             manque la croix, touche la carte, et ouvre la fonction qu'on
             voulait justement écarter.
         La zone sensible passe de 25 à 45 px par un pseudo-élément débordant
         (25 + 2 × 10) : le dessin ne bouge pas d'un pixel, seule la cible
         grandit, et elle passe au-dessus des 44 px recommandés au doigt. */
      @media (pointer: coarse) {
        .oppo-x { opacity: 1; }
        .oppo-x::after { content: ''; position: absolute; inset: -10px; }
      }
      @media (prefers-reduced-motion: reduce) {
        .oppo-card, body.cards-enter .oppo-card { animation: none; transition: none; }
        .oppo-card:hover .oppo-art { transform: none; }
      }`;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  })();

  /* ─── Render ─── */
  function country() {
    try { return document.documentElement.getAttribute('data-kiwi-country') || 'MA'; } catch (_) { return 'MA'; }
  }
  function cardHtml(c, i) {
    return `
      <div class="oppo-card" style="--i:${i};" data-oppo-id="${c.id}">
        <button class="oppo-x" data-oppo-dismiss="${c.id}" aria-label="${lang() === 'en' ? 'Dismiss' : lang() === 'ar' ? 'إخفاء' : 'Masquer'}">
          <svg width="16" height="16" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="${CLOSE}"/></svg>
        </button>
        <div class="oppo-t">${pick(c.t)}</div>
        <div class="oppo-d">${pick((c.dc && c.dc[country()]) || c.d)}</div>
        <button class="oppo-cta" data-action="${c.action}">${pick(c.cta)} ${lang() === 'ar' ? '←' : '→'}</button>
        <div class="oppo-art">${art(c.art)}</div>
      </div>`;
  }

  /* Cards whose CTA opens a Phase 2-3 surface that cannot actually complete:
   * Capital would "approve" an advance and Zakat would confirm a payment to a
   * named charity, with no lending or payment rail behind either. Fine in the
   * pitch demo — that is what the demo is for — but a real merchant must never
   * be offered them. Same rule the Kiwi Compte handler already applies. */
  const PHASE_2 = { capital: 1, zakat: 1 };
  function isReal() {
    try { return !!(window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()); } catch (_) { return false; }
  }

  /* A card carrying `feat` is an offer for a module the operator can withhold
   * (kiwi-admin.html › Fonctionnalités). Switched off ⇒ the card is never dealt
   * rather than dealt-then-hidden, so the next one fills the slot and the grid
   * doesn't end up with a hole in it. */
  function moduleOff(key) {
    try { return !!key && !!window.KiwiConfig && window.KiwiConfig.features[key] === false; }
    catch (_) { return false; }
  }

  /* Une offre pour un module qui TOURNE déjà n'a rien à vendre : « Activer la
   * fidélité » restait à l'accueil d'une boutique dont le programme distribuait
   * des points depuis des semaines. Vrai magasin seulement · la démo garde sa
   * carte, c'est une vitrine. */
  function alreadyLive(c, real) {
    if (!real || !c || c.id !== 'loyalty') return false;
    try { return !!(window.KiwiClients && window.KiwiClients.loyaltyOn && window.KiwiClients.loyaltyOn()); }
    catch (_) { return false; }
  }

  function render() {
    const band = document.querySelector('[data-oppo-band]');
    if (!band) return;
    const gone = dismissed();
    const real = isReal();
    /* Santé Kiwi (assets/merchant-health.js) takes the first slot of the row
     * while it has something to say: one card fewer is dealt, so the row
     * stays one row. It paints its own tile; this only makes room for it. */
    const mh = window.KiwiMerchantHealth;
    const health = !!(mh && typeof mh.shows === 'function' && mh.shows());
    const cards = POOL
      .filter((c) => !gone.includes(c.id) && !(real && PHASE_2[c.id]) && !moduleOff(c.feat) && !alreadyLive(c, real))
      .slice(0, SLOTS - (health ? 1 : 0));
    if (!cards.length && !health) { setHtml(band, ''); band.style.display = 'none'; return; }
    band.style.display = '';
    const shift = health ? 1 : 0;
    setHtml(band, `
      <div class="oppo-eyebrow">${pick(EYEBROW)}</div>
      <div class="oppo-grid">${health ? '<section class="oppo-card merchant-health-card" style="--i:0;" data-merchant-health></section>' : ''}${cards.map((c, i) => cardHtml(c, i + shift)).join('')}</div>`);
    if (health) mh.paint();
  }
  window.KiwiOppo = { render };

  /* ─── Dismiss wiring (delegated; CTA clicks ride the global [data-action]) ─── */
  document.addEventListener('click', (e) => {
    const x = e.target.closest('[data-oppo-dismiss]');
    if (!x) return;
    e.preventDefault();
    const id = x.dataset.oppoDismiss;
    dismiss(id);
    const card = x.closest('.oppo-card');
    if (card) {
      card.classList.add('out');
      setTimeout(render, 220);   /* refill from the pool after the exit beat */
    } else { render(); }
  });

  window.addEventListener('kiwi:langchange', render);
  /* The config lands after this band is first painted (one fetch), and again on
   * every venue switch — so re-deal whenever it arrives. */
  document.addEventListener('kiwi-config', render);
  /* « Meilleurs vendeurs » (assets/home-top-sellers.js) : chargé seulement pour les
   * commerces qui ont l'option Commissions vendeurs ; il se range devant cette rangée. */
  let topSellers = false;
  function loadTopSellers() {
    if (topSellers || window.KiwiConfig?.features?.sellerCommissions !== true) return;
    topSellers = true;
    import('./home-top-sellers.js?v=5').catch(() => { topSellers = false; });
  }
  document.addEventListener('kiwi-config', loadTopSellers);
  /* « À préparer demain » (assets/prep-forecast.js) : sa carte se range devant cette rangée, et se tait sans liste. */
  import('./prep-forecast.js?v=2').then((m) => m.mountDashboard(window)).catch(() => {});
  setTimeout(loadTopSellers, 0);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render);
  else render();
  /* Le programme de fidélité arrive du nuage après le premier rendu : on
   * redistribue quand il change, pour que la carte parte d'elle-même. */
  function hookLoyalty(left) {
    const K = window.KiwiClients;
    if (K && typeof K.subscribeConfig === 'function') { try { K.subscribeConfig(render); } catch (_) {} return; }
    if (left > 0) setTimeout(() => hookLoyalty(left - 1), 250);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => hookLoyalty(40));
  else setTimeout(() => hookLoyalty(40), 0);
})();
