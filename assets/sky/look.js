/* Kiwi · theme and colours, under the living sky. Inert unless <html data-sky>.
 *
 * The drop of colour in the top bar shows the sky of the moment and opens this: light, dark or the
 * device's own; the sky that follows the day, or one of twenty kept for good. Each tile is the real
 * sky, drawn by the same card (engine.js › swatch), in the theme that is on. A choice is seen at once,
 * behind the panel, and stays on this device (kiwiSkyPick, kiwiSkyMode, kiwiSkyMove). */
(function () {
  'use strict';
  const root = document.documentElement, P = window.KiwiSkyPop; if (!root.hasAttribute('data-sky') || !P) return;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], S = () => window.KiwiSky, esc = P.esc, calm = matchMedia('(prefers-reduced-motion: reduce)');
  const W = {
    fr: { t: 'Thème et couleurs', light: 'Clair', dark: 'Sombre', auto: 'Auto', day: 'Suit la journée', dayS: 'Sept ciels, du lever à la nuit. En ce moment : {n}.', move: 'Ciel animé', moveS: 'Les couleurs glissent doucement.', moveN: 'Le ciel reste immobile.', mode: 'Clair ou sombre', sky: 'Le ciel',
      n: { aube: 'Aube', matin: 'Matin', midi: 'Midi', aprem: 'Après-midi', coucher: 'Coucher', soir: 'Soir', nuit: 'Nuit', majorelle: 'Majorelle', menthe: 'Menthe', rose: 'Rose', grenade: 'Grenade', perle: 'Perle', kiwi: 'Kiwi', soie: 'Soie', fondu: 'Soleil fondu', merzouga: 'Merzouga', vague: 'Vague', sorbet: 'Sorbet', taghazout: 'Taghazout', encre: 'Encre' } },
    en: { t: 'Theme and colours', light: 'Light', dark: 'Dark', auto: 'Auto', day: 'Follows the day', dayS: 'Seven skies, from sunrise to night. Right now: {n}.', move: 'Moving sky', moveS: 'The colours drift slowly.', moveN: 'The sky stays still.', mode: 'Light or dark', sky: 'The sky',
      n: { aube: 'Dawn', matin: 'Morning', midi: 'Noon', aprem: 'Afternoon', coucher: 'Sunset', soir: 'Evening', nuit: 'Night', majorelle: 'Majorelle', menthe: 'Mint', rose: 'Rose', grenade: 'Pomegranate', perle: 'Pearl', kiwi: 'Kiwi', soie: 'Silk', fondu: 'Melting sun', merzouga: 'Merzouga', vague: 'Wave', sorbet: 'Sorbet', taghazout: 'Taghazout', encre: 'Ink' } },
    ar: { t: 'المظهر والألوان', light: 'فاتح', dark: 'داكن', auto: 'تلقائي', day: 'يتبع اليوم', dayS: 'سبع سماوات، من الشروق إلى الليل. الآن: {n}.', move: 'سماء متحركة', moveS: 'تنساب الألوان بهدوء.', moveN: 'السماء ثابتة.', mode: 'فاتح أو داكن', sky: 'السماء',
      n: { aube: 'الفجر', matin: 'الصباح', midi: 'الظهيرة', aprem: 'العصر', coucher: 'الغروب', soir: 'المساء', nuit: 'الليل', majorelle: 'ماجوريل', menthe: 'النعناع', rose: 'الورد', grenade: 'الرمان', perle: 'اللؤلؤ', kiwi: 'كيوي', soie: 'الحرير', fondu: 'شمس ذائبة', merzouga: 'مرزوكة', vague: 'الموج', sorbet: 'المثلجات', taghazout: 'تغازوت', encre: 'الحبر' } }
  }, w = (k) => (W[root.lang] || W.fr)[k];
  const keep = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (_) { /* this visit only */ } }, kept = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
  const os = matchMedia('(prefers-color-scheme: dark)'), mode = () => (kept('kiwiSkyMode') === 'auto' ? 'auto' : window.KiwiDashTheme.get());
  const dress = () => { if (kept('kiwiSkyMode') === 'auto' && (window.KiwiDashTheme.get() === 'dark') !== os.matches) window.KiwiDashTheme.set(os.matches ? 'dark' : 'light'); };

  /* ── the drop in the top bar ── */
  let btn = null; const TICK = '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z"/></svg>';
  const drop = () => { if (btn) btn.firstChild.style.background = S().drop(S().now()); };
  function put() {
    const old = $('.topbar [data-action="toggle-theme"]'); if (!old || btn && btn.isConnected) return; btn = document.createElement('button'); btn.type = 'button'; btn.className = 'icon-btn sk-look'; btn.dataset.sk = 'look'; btn.innerHTML = '<i aria-hidden="true"></i>'; old.after(btn); name(); drop();
  }
  const name = () => { if (btn) { btn.setAttribute('aria-label', w('t')); btn.title = w('t'); } };

  /* ── the panel ── */
  function open(from, e) {
    const now = S().auto(), pick = S().picked(), m = mode(), px = Math.min(2, devicePixelRatio || 1), tile = (k) => `<button type="button" role="radio" aria-checked="${pick === k}" data-k="${k}" class="lk-t"><i><canvas width="${Math.round(92 * px)}" height="${Math.round(68 * px)}" aria-hidden="true"></canvas>${TICK}</i><span>${esc(w('n')[k])}</span></button>`;
    const api = P.open({ from, at: e, w: 452, cls: 'lk', label: w('t'), clear: true, wave: 1.2, html: `<h2 data-r>${esc(w('t'))}</h2><div class="sk-mode op-per lk-m" data-lens-demo role="group" aria-label="${esc(w('mode'))}" data-r>${['light', 'dark', 'auto'].map((k) => `<button type="button" data-lens-item data-mode="${k}" class="${m === k ? 'on' : ''}" aria-pressed="${m === k}">${esc(w(k))}</button>`).join('')}</div>
      <div role="radiogroup" aria-label="${esc(w('sky'))}"><button type="button" role="radio" aria-checked="${!pick}" data-k="" class="lk-t lk-day" data-r><i><canvas width="${Math.round(400 * px)}" height="${Math.round(104 * px)}" aria-hidden="true"></canvas><b>${esc(w('day'))}<small>${esc(w('dayS').replace('{n}', w('n')[now].toLowerCase()))}</small></b>${TICK}</i></button><div class="lk-g" data-r>${S().skies.map(tile).join('')}</div></div>
      <button type="button" class="lk-s" role="switch" aria-checked="${S().moves}" data-r><span><b>${esc(w('move'))}</b><small>${esc(w(S().moves ? 'moveS' : 'moveN'))}</small></span><span class="pp-sw"><i></i></span></button>`,
      after(el) { shots(el); el.addEventListener('click', (ev) => { const b = ev.target.closest('[data-k],[data-mode],.lk-s'); if (b) press(el, b, ev); }); el.addEventListener('keydown', arrows); } }); return api;
  }
  const shots = (el) => { const L = $$('[data-k]', el).filter((b) => b.dataset.k).map((b) => [b.dataset.k, $('canvas', b)]); L.push(['*', $('.lk-day canvas', el)]); if (!S().mounted || !S().swatch(L)) L.forEach(([k, c]) => { c.style.background = S().paint(k === '*' ? S().auto() : k); }); };
  function press(el, b, ev) {
    if (b.dataset.mode) { keep('kiwiSkyMode', b.dataset.mode === 'auto' ? 'auto' : null); $$('[data-mode]', el).forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); if (b.dataset.mode === 'auto') dress(); else window.KiwiDashTheme.set(b.dataset.mode); return; }
    if (b.classList.contains('lk-s')) { const on = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', on); $('small', b).textContent = w(on ? 'moveS' : 'moveN'); S().move(on); return; }
    S().pick(b.dataset.k); $$('[data-k]', el).forEach((x) => x.setAttribute('aria-checked', x === b)); if (!calm.matches) { const r = b.getBoundingClientRect(); S().ripple(ev.clientX || r.left + r.width / 2, ev.clientY || r.top + r.height / 2, 1.5); window.gsap.fromTo($('i', b), { scale: .93 }, { scale: 1, duration: .7, ease: 'elastic.out(1.1,.45)', clearProps: 'transform' }); } setTimeout(drop, 40);
  }
  function arrows(e) { const b = e.target.closest('[data-k]'), d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 4, ArrowUp: -4 }[e.key]; if (!b || !d) return; e.preventDefault(); const L = $$('[data-k]', e.currentTarget), i = L.indexOf(b), n = i === 0 ? (d > 0 ? 1 : 0) : i + (Math.abs(d) === 1 && root.dir === 'rtl' ? -d : d); (L[n < 1 ? 0 : Math.min(n, L.length - 1)]).focus(); }

  P.door('.sk-look', (b, e) => { open(b, e); });
  /* asked for by name: the profile, the search, the settings */
  window.KiwiSkyLook = { open: (from, e) => open(from && from.isConnected && from.checkVisibility() ? from : btn, e), name: () => w('t'), skies: () => S().skies.map((k) => [k, w('n')[k]]) };
  os.addEventListener('change', dress); addEventListener('kiwi:langchange', name); addEventListener('kiwi:sky', drop);
  addEventListener('kiwi:themechange', () => { S().again(); setTimeout(() => { drop(); const e = $('.lk'); if (e) shots(e); }, 30); });
  const start = () => { put(); dress(); new MutationObserver(() => { if (!btn.isConnected) { btn = null; put(); } }).observe($('.topbar') || document.body, { childList: true, subtree: true }); };
  if (window.KiwiSkyHome && window.KiwiSkyHome.up) start(); else addEventListener('kiwi:sky-up', start, { once: true });
})();
