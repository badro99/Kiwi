/* Kiwi · the person, under the living sky. Inert unless <html data-sky>.
 *
 * The initials in the top bar grow into this: who is signed in and what for, their pages, the look, the
 * language, the lock and the way out. The disc of the button is the disc of the panel: it travels.
 * Nothing is stored here. The name and the role are the ones the page already shows (identity.js), the lock
 * is assets/idle-lock.js, the way out is /auth/logout. */
(function () {
  'use strict';
  const root = document.documentElement, P = window.KiwiSkyPop; if (!root.hasAttribute('data-sky') || !P) return;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], esc = P.esc, H = () => window.Kiwi.handlers, calm = matchMedia('(prefers-reduced-motion: reduce)'), trial = root.classList.contains('kiwi-local-demo');
  const W = {
    fr: { me: 'Mon profil', plan: 'Mon Kiwi', set: 'Paramètres', look: 'Thème et couleurs', lang: 'Langue', help: 'Centre d’aide', lock: 'Verrouiller', out: 'Se déconnecter', light: 'clair', dark: 'sombre' },
    en: { me: 'My profile', plan: 'My Kiwi', set: 'Settings', look: 'Theme and colours', lang: 'Language', help: 'Help centre', lock: 'Lock', out: 'Sign out', light: 'light', dark: 'dark' },
    ar: { me: 'ملفي الشخصي', plan: 'Kiwi الخاص بي', set: 'الإعدادات', look: 'المظهر والألوان', lang: 'اللغة', help: 'مركز المساعدة', lock: 'قفل', out: 'تسجيل الخروج', light: 'فاتح', dark: 'داكن' }
  }, w = (k) => (W[root.lang] || W.fr)[k];
  const I = { me: 'M367-527q-47-47-47-113t47-113q47-47 113-47t113 47q47 47 47 113t-47 113q-47 47-113 47t-113-47ZM160-160v-112q0-34 17.5-62.5T224-378q62-31 126-46.5T480-440q66 0 130 15.5T736-378q29 15 46.5 43.5T800-272v112H160Zm80-80h480v-32q0-11-5.5-20T700-306q-54-27-109-40.5T480-360q-56 0-111 13.5T260-306q-9 5-14.5 14t-5.5 20v32Zm296.5-343.5Q560-607 560-640t-23.5-56.5Q513-720 480-720t-56.5 23.5Q400-673 400-640t23.5 56.5Q447-560 480-560t56.5-23.5ZM480-640Zm0 400Z', plan: 'M880-720v480q0 33-23.5 56.5T800-160H160q-33 0-56.5-23.5T80-240v-480q0-33 23.5-56.5T160-800h640q33 0 56.5 23.5T880-720Zm-720 80h640v-80H160v80Zm0 160v240h640v-240H160Zm0 240v-480 480Z', set: 'm370-80-16-128q-13-5-24.5-12T307-235l-119 50L78-375l103-78q-1-7-1-13.5v-27q0-6.5 1-13.5L78-585l110-190 119 50q11-8 23-15t24-12l16-128h220l16 128q13 5 24.5 12t22.5 15l119-50 110 190-103 78q1 7 1 13.5v27q0 6.5-2 13.5l103 78-110 190-118-50q-11 8-23 15t-24 12L590-80H370Zm70-80h79l14-106q31-8 57.5-23.5T639-327l99 41 39-68-86-65q5-14 7-29.5t2-31.5q0-16-2-31.5t-7-29.5l86-65-39-68-99 42q-22-23-48.5-38.5T533-694l-13-106h-79l-14 106q-31 8-57.5 23.5T321-633l-99-41-39 68 86 64q-5 15-7 30t-2 32q0 16 2 31t7 30l-86 65 39 68 99-42q22 23 48.5 38.5T427-266l13 106Zm42-180q58 0 99-41t41-99q0-58-41-99t-99-41q-59 0-99.5 41T342-480q0 58 40.5 99t99.5 41Zm-2-140Z', help: 'M513.5-254.5Q528-269 528-290t-14.5-35.5Q499-340 478-340t-35.5 14.5Q428-311 428-290t14.5 35.5Q457-240 478-240t35.5-14.5ZM442-394h74q0-33 7.5-52t42.5-52q26-26 41-49.5t15-56.5q0-56-41-86t-97-30q-57 0-92.5 30T342-618l66 26q5-18 22.5-39t53.5-21q32 0 48 17.5t16 38.5q0 20-12 37.5T506-526q-44 39-54 59t-10 73Zm38 314q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-80q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Zm0-320Z', lock: 'M240-80q-33 0-56.5-23.5T160-160v-400q0-33 23.5-56.5T240-640h40v-80q0-83 58.5-141.5T480-920q83 0 141.5 58.5T680-720v80h40q33 0 56.5 23.5T800-560v400q0 33-23.5 56.5T720-80H240Zm0-80h480v-400H240v400Zm296.5-143.5Q560-327 560-360t-23.5-56.5Q513-440 480-440t-56.5 23.5Q400-393 400-360t23.5 56.5Q447-280 480-280t56.5-23.5ZM360-640h240v-80q0-50-35-85t-85-35q-50 0-85 35t-35 85v80ZM240-160v-400 400Z', out: 'M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h280v80H200v560h280v80H200Zm440-160-55-58 102-102H360v-80h327L585-622l55-58 200 200-200 200Z', go: 'M647-440H160v-80h487L423-744l57-56 320 320-320 320-57-56 224-224Z' }, icon = (k) => `<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="${I[k]}"/></svg>`;
  const PAGE = { me: 'account-profile', plan: 'account-billing', set: 'settings', help: 'account-help' }, LANG = [['fr', 'Français'], ['en', 'English'], ['ar', 'العربية']];
  const text = (s) => { const e = $('.vexel-topbar-merchant ' + s) || $('.sidebar .merchant ' + s); return e ? e.textContent.trim() : ''; }, word = (s) => s.replace(/\s*·\s*/g, ', ');
  const now = () => { const S = window.KiwiSky, n = window.KiwiSkyLook.skies().concat(S.now()).find((x) => x[0] === S.now()); return n ? n[1] : ''; }, tone = () => { const n = now(), t = w(window.KiwiDashTheme.get() === 'dark' ? 'dark' : 'light'); return n ? n + (root.lang === 'ar' ? '، ' : ', ') + t : t; };
  const shop = () => word(($('[data-loc-name]') || { textContent: '' }).textContent.trim()), who = () => { const n = text('.n'); return /^[·\s]*$/.test(n) ? '' : n; }, role = () => { const r = text('.r').split('·')[0].trim(); return [who() && r, shop()].filter(Boolean).join(root.lang === 'ar' ? '، ' : ', '); };
  let S = null;

  const row = (k, end = '') => `<button type="button" class="me-r" data-k="${k}" data-r><i>${k === 'look' ? `<u style="background:${esc(window.KiwiSky.drop(window.KiwiSky.now()))}"></u>` : icon(k)}</i><span data-w="${k}">${esc(w(k))}</span>${end}</button>`;
  function open(from, e) {
    if (S) return; const can = (k) => !!H()[PAGE[k]];
    const html = `<header><i class="me-a" aria-hidden="true"><u style="background:${esc(window.KiwiSky.paint(window.KiwiSky.now()))}"></u><s></s><b${text('.avatar') === '·' ? ' class="sk-who"' : ''}>${esc(text('.avatar'))}</b></i><h2 data-r>${esc(who() || text('.r').split('·')[0].trim())}</h2><p data-r>${esc(role())}</p></header>
      <div class="me-g">${['me', 'plan', 'set'].filter(can).map((k) => row(k)).join('')}${row('look', `<small>${esc(tone())}</small>`)}${can('help') ? row('help') : ''}</div>
      <div class="sk-mode op-per me-l" data-lens-demo role="group" aria-label="${esc(w('lang'))}" data-r>${LANG.map(([k, t]) => `<button type="button" data-lens-item lang="${k}" data-l="${k}" class="${k === root.lang ? 'on' : ''}" aria-pressed="${k === root.lang}">${t}</button>`).join('')}</div>
      <div class="me-e" data-r>${window.KiwiIdleLock ? `<button type="button" data-k="lock">${icon('lock')}<span data-w="lock">${esc(w('lock'))}</span></button>` : ''}<button type="button" data-k="out" class="no">${icon('out')}<span data-w="out">${esc(w('out'))}</span></button></div>`;
    S = {}; const api = P.open({ from, at: e, w: 384, cls: 'me', label: who() || w('me'), clear: true, html, enter: (tl, el) => travel(tl, el, from), after: (el) => { el.addEventListener('click', press); }, closed() { S = null; from.style.visibility = ''; } }); if (!api) { S = null; return; } S.api = api; S.from = from;
  }
  /* the disc that was pressed is the disc of the panel */
  function travel(tl, el, from) {
    const a = $('.me-a', el), d = $('.avatar', from) || from, r = d.getBoundingClientRect(), q = a.getBoundingClientRect(); if (!r.width || !q.width) return;
    tl.fromTo(a, { x: r.left + r.width / 2 - q.left - q.width / 2, y: r.top + r.height / 2 - q.top - q.height / 2, scale: r.width / q.width }, { x: 0, y: 0, scale: 1, duration: .82, ease: 'expo.out', clearProps: 'transform' }, 0).fromTo($('s', a), { opacity: 1 }, { opacity: 0, duration: .5, ease: 'power1.out' }, .08).fromTo($('b', a), { color: getComputedStyle(root).getPropertyValue('--sk-oni').trim() }, { color: getComputedStyle(root).getPropertyValue('--sk-fg').trim(), duration: .4, ease: 'none', clearProps: 'color' }, .1);
  }
  /* a page: the words that were pressed become its title (trip.js) */
  function page(k, b) {
    const id = PAGE[k], L = window.KiwiSkyLive, T = window.KiwiSkyTrip; L.add(id, () => w(k)); const el = $('span', b);
    S.api.melt(() => { if (!T || !T.open(id, null, el)) H()[id](b); });
  }
  function press(e) {
    const l = e.target.closest('[data-l]'), b = e.target.closest('[data-k]'); if (l) { tongue(l.dataset.l); return; } if (!b || !S) return; const k = b.dataset.k;
    if (PAGE[k]) { page(k, b); return; } if (k === 'look') { S.api.close(() => window.KiwiSkyLook.open()); return; } if (k === 'lock') { leave(() => window.KiwiIdleLock.lockNow('asked')); return; }
    leave(() => { location.href = trial ? 'index.html' : '/auth/logout'; });
  }
  /* French and English change in place; Arabic turns the whole page round, so the panel first goes home */
  function tongue(l) {
    const was = root.lang; if (l === was) return; const set = () => window.KiwiI18n.setLang(l); if ((l === 'ar') !== (was === 'ar')) { S.api.close(); setTimeout(set, calm.matches ? 0 : 300); return; }
    $$('[data-l]', S.api.el).forEach((x) => { const on = x.dataset.l === l; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); set();
  }
  function reword() {
    if (!S || !S.api) return; const el = S.api.el, L = [...$$('[data-w]', el), $('small', el), $('header p', el)], put = () => { $$('[data-w]', el).forEach((x) => { x.textContent = w(x.dataset.w); }); $('small', el).textContent = tone(); $('header p', el).textContent = role(); $('.me-l', el).setAttribute('aria-label', w('lang')); };
    if (calm.matches || !window.gsap) { put(); return; } window.gsap.timeline().to(L, { opacity: 0, y: -5, duration: .12, ease: 'power1.in' }).add(put).fromTo(L, { opacity: 0, y: 7 }, { opacity: 1, y: 0, duration: .42, stagger: .014, ease: 'expo.out', clearProps: 'transform,opacity' });
  }
  /* the page goes before the browser does: no white flash, no cut */
  function leave(then) { const app = $('.app'), G = window.gsap; S.api.close(); if (calm.matches || !G || !app) { then(); return; } G.to(app, { opacity: 0, duration: .34, delay: .12, ease: 'power1.in', onComplete: then }); setTimeout(() => { G.set(app, { clearProps: 'opacity' }); }, 6000); }

  /* the phone's menu is a piece of the same sky (me.css) */
  const dye = () => root.style.setProperty('--sk-css', window.KiwiSky.paint(window.KiwiSky.now())); dye(); addEventListener('kiwi:sky', dye);
  P.door('.vexel-topbar-merchant,.sidebar .merchant', (b, e) => { open(b, e); });
  addEventListener('kiwi:langchange', () => setTimeout(reword, 0));
  window.KiwiSkyMe = { open: () => { const b = $$('.vexel-topbar-merchant,.sidebar .merchant').find((x) => x.checkVisibility()); if (b) open(b); } };
})();
