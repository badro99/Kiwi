/* Tableau de bord · « Nouveautés ». Une fonction que personne ne trouverait seul,
 * montrée une fois au patron : quinze secondes filmées dans le vrai tableau de
 * bord (curseur, clics), puis « À vous d'essayer » et le bouton qui y mène.
 * Décidé avec le patron le 22 déc. 2026 (storyboard v2) :
 *
 *   · la vidéo d'abord, rien d'autre à l'écran ; « Passer » après 5 s ;
 *   · passée, elle revient une fois, un autre jour ; ensuite elle reste dans la
 *     cloche, sous « Nouveautés » ;
 *   · le patron seulement, et seulement si le graphique existe chez lui : ses
 *     prix d'achat sont dans Kiwi (money.goodsSold du rapport des 30 jours) et
 *     Dépenses n'est pas coupé pour ce commerce ;
 *   · français, anglais, arabe : chaque film est tourné dans la langue.
 *
 * La vidéo est lue en entier AVANT d'ouvrir la fenêtre : personne ne la voit
 * charger, et Safari la joue (Cloudflare Pages ignore les requêtes Range, une
 * balise <video src> directe n'y démarre pas). Elle attend un moment calme sur
 * l'accueil : deux secondes sans geste, rien d'ouvert, aucune saisie en cours.
 * Pas de calme en trois minutes : ce sera la prochaine ouverture.
 *
 * Ajouter une nouveauté : une ligne dans NEWS ici, une dans functions/api/whats-new.js,
 * six fichiers dans assets/media/nouveautes/. Un film refait change de numéro (v). */
(() => {
  'use strict';
  if (typeof document === 'undefined' || window.KiwiWhatsNew) return;

  const NEWS = [{
    id: 'depenses-rapports', v: 1, go: 'nav-expenses',
    fr: { t: 'Où part l’argent de vos ventes', d: 'Dépenses, charges fixes et rapport, en 15 secondes.', go: 'Ouvrir Dépenses' },
    en: { t: 'Where your sales money goes', d: 'Expenses, fixed costs and the report, in 15 seconds.', go: 'Open Expenses' },
    ar: { t: 'فين كيمشيو فلوس المبيعات', d: 'المصاريف، المصاريف الثابتة والتقرير، فـ 15 ثانية.', go: 'حلّ المصاريف' },
  }];
  const STR = {
    fr: { head: 'Nouveautés', skip: 'Passer', close: 'Fermer', end: 'À vous d’essayer', again: 'Revoir', play: 'Regarder', busy: 'Chargement de la vidéo', fail: 'Vidéo indisponible pour le moment. Réessayez.' },
    en: { head: 'What’s new', skip: 'Skip', close: 'Close', end: 'Your turn', again: 'Watch again', play: 'Watch', busy: 'Loading the video', fail: 'Video unavailable right now. Try again.' },
    ar: { head: 'الجديد', skip: 'تخطي', close: 'إغلاق', end: 'دابا نوبتك', again: 'عاود شوف', play: 'شوف', busy: 'الفيديو كيتحمّل', fail: 'الفيديو ما متوفرش دابا. عاود من بعد.' },
  };
  const SKIP_MS = 5000, DAY = 86400000;

  const lang = () => {
    let l = '';
    try { l = window.KiwiI18n?.getLang?.() || ''; } catch (_) {}
    l = String(l || document.documentElement.lang || 'fr').slice(0, 2);
    return STR[l] ? l : 'fr';
  };
  const S = () => STR[lang()];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const real = () => { try { return !!window.KiwiEnv?.isReal?.(); } catch (_) { return false; } };
  function slug() {
    try {
      return String(window.KiwiStore?.slugFor?.(window.KiwiVenue?.getVenue?.())
        || window.KiwiVenue?.getCurrentVenueData?.()?.slug || window.KiwiMe?.merchant || '');
    } catch (_) { return ''; }
  }

  /* ── ce que le serveur sait ───────────────────────────────────────────── */
  let state = null;                       // { merchant, operator, seen, off }
  async function read() {
    const m = slug();
    if (!m || !real()) return null;
    try {
      const r = await fetch('/api/whats-new?merchant=' + encodeURIComponent(m), { credentials: 'same-origin', cache: 'no-store' });
      const b = r.ok ? await r.json() : null;
      if (b && b.ok && m === slug()) state = { merchant: m, operator: !!b.operator, seen: b.seen || {}, off: b.off || [] };
    } catch (_) {}
    return state && state.merchant === m ? state : null;
  }
  function tell(id, event) {
    const st = state;
    if (!st || st.operator) return;
    const was = st.seen[id] || { shows: 0, last: 0, done: false };
    st.seen[id] = event === 'done' ? { ...was, done: true, last: Date.now() } : { ...was, shows: was.shows + 1, last: Date.now() };
    fetch('/api/whats-new', { method: 'POST', credentials: 'same-origin', cache: 'no-store', keepalive: true,
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ merchant: st.merchant, id, event }) }).catch(() => {});
  }
  /* pur : faut-il l'ouvrir tout seul ? Jamais vu : oui. Passé une fois : un autre jour. Sinon la cloche. */
  function due(seen, now) {
    if (!seen || !(seen.shows > 0)) return !(seen && seen.done);
    if (seen.done || seen.shows >= 2) return false;
    return new Date(now).toDateString() !== new Date(seen.last).toDateString();
  }

  /* Le graphique de la vidéo existe-t-il ici ? Le rapport lui-même répond ; un « non » vaut un jour. */
  const noKey = (m) => 'kiwiNews:' + m;
  let shown = {};
  async function eligible(m) {
    if (shown[m]) return true;
    try { if (Date.now() - Number(localStorage.getItem(noKey(m)) || 0) < DAY) return false; } catch (_) {}
    try {
      const r = await fetch('/api/reports?' + new URLSearchParams({ merchant: m, report: 'summary', site: m, preset: 'trenteJours' }), { credentials: 'same-origin', cache: 'no-store' });
      if (!r.ok) return false;
      const b = await r.json();
      if (b && b.money && b.money.goodsSold > 0) { shown[m] = true; return true; }
      try { localStorage.setItem(noKey(m), String(Date.now())); } catch (_) {}
    } catch (_) {}
    return false;
  }

  /* ── la vidéo, lue en entier ──────────────────────────────────────────── */
  const phone = () => innerWidth < 700 && innerHeight > innerWidth;
  /* L'app iPhone, iPad et Android n'embarque pas assets/media : elle la prend sur le site. */
  const base = () => (window.__kiwiHostCaps || window.Capacitor ? 'https://kiwi-os.com' : '');
  const blobs = new Map();
  function film(n) {
    const url = `${base()}/assets/media/nouveautes/${n.id}-${n.v}-${lang()}-${phone() ? 'phone' : 'computer'}.mp4`;
    if (blobs.has(url)) return blobs.get(url);
    const p = (async () => {
      const stop = new AbortController(), t = setTimeout(() => stop.abort(), 60000);
      try {
        const r = await fetch(url, { signal: stop.signal, credentials: 'omit', priority: 'low' });
        const b = r.ok ? await r.blob() : null;
        if (!b || b.size < 100000 || !/^video\//.test(b.type)) throw new Error('video');
        return { src: URL.createObjectURL(b), tall: phone() };
      } finally { clearTimeout(t); }
    })();
    blobs.set(url, p);
    p.catch(() => blobs.delete(url));
    return p;
  }

  /* ── la fenêtre ───────────────────────────────────────────────────────── */
  const CSS = `
.kw-news{--k:calc(1728/1188);--cap:9.1%;position:fixed;inset:0;width:100vw;height:100vh;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;overflow:hidden;background:transparent;color:#0A0F0D;font-family:var(--sans,system-ui);color-scheme:light}
.kw-news[open]{display:grid;place-items:center}
.kw-news::backdrop{background:rgba(247,245,240,.86);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}
.kw-news .nw-box{position:relative;width:min(1240px,94vw,calc((100vh - 48px)*var(--k)));width:min(1240px,94vw,calc((100dvh - 48px)*var(--k)));aspect-ratio:var(--k);border-radius:20px;overflow:hidden;background:#FFFDFA;box-shadow:0 0 0 1px rgba(10,15,13,.08),0 40px 90px -30px rgba(10,15,13,.42);animation:nw-in 420ms cubic-bezier(.2,.9,.3,1)}
.kw-news.tall{--k:calc(900/1920);--cap:9.6%}
.kw-news.tall .nw-box{width:min(94vw,calc((100vh - 24px)*var(--k)));width:min(94vw,calc((100dvh - 24px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px))*var(--k)));border-radius:26px}
@keyframes nw-in{from{opacity:0;transform:translateY(14px) scale(.985)}to{opacity:1;transform:none}}
.kw-news video{display:block;width:100%;height:100%;object-fit:cover;background:#FFFDFA}
.kw-news .nw-bar{position:absolute;inset-inline:0;bottom:var(--cap);height:3px;background:rgba(10,15,13,.08);pointer-events:none}
.kw-news .nw-bar i{display:block;height:100%;width:100%;background:#0B6E4F;transform:scaleX(0);transform-origin:0 50%}
.kw-news[dir=rtl] .nw-bar i{transform-origin:100% 50%}
.kw-news button{font:600 15px/1 var(--sans,system-ui);min-height:44px;padding:0 20px;border-radius:999px;border:1px solid rgba(10,15,13,.14);background:#FFFDFA;color:#0A0F0D;cursor:pointer}
.kw-news button:focus-visible{outline:3px solid #7DF2B0;outline-offset:2px}
.kw-news button.go{background:#0B6E4F;border-color:#0B6E4F;color:#F7F5F0}
.kw-news .nw-skip{position:absolute;top:14px;inset-inline-end:14px;opacity:0;visibility:hidden;transform:translateY(-6px);transition:opacity 260ms,transform 260ms,visibility 0s 260ms;box-shadow:0 8px 24px -8px rgba(10,15,13,.4)}
.kw-news .nw-skip.on{opacity:1;visibility:visible;transform:none;transition:opacity 260ms,transform 260ms}
.kw-news .nw-end{position:absolute;inset-inline:0;bottom:0;min-height:calc(var(--cap) + 1px);display:flex;align-items:center;justify-content:space-between;gap:10px 16px;padding:12px 24px;background:#FFFDFA;border-top:1px solid rgba(10,15,13,.08);animation:nw-up 360ms cubic-bezier(.2,.9,.3,1)}
.kw-news .nw-end[hidden]{display:none}
.kw-news .nw-end strong{font-size:clamp(18px,1.9vw,26px);font-weight:600;letter-spacing:-.02em}
.kw-news .nw-end div{display:flex;gap:8px}
.kw-news.tall .nw-end{flex-direction:column;align-items:stretch;text-align:center;padding:16px 16px 18px}
.kw-news.tall .nw-end strong{font-size:21px}
.kw-news.tall .nw-end div button{flex:1 1 0;padding:0 12px}
@keyframes nw-up{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
.kw-news .nw-play{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);display:inline-flex;align-items:center;gap:8px;min-height:56px;padding:0 26px;font-size:17px}
.kw-news .nw-play svg{width:24px;height:24px;fill:currentColor}
.kw-news .nw-play[hidden]{display:none}
.kw-news .nw-wait{position:absolute;inset:0;display:grid;place-items:center;font-size:15px;color:#4c5551}
.kw-news .nw-wait[hidden]{display:none}
@media (prefers-reduced-motion:reduce){.kw-news .nw-box,.kw-news .nw-end{animation:none}.kw-news .nw-skip{transition:none}}
@media print{.kw-news{display:none!important}}
`;
  let box = null;
  function open(id, opts) {
    const n = NEWS.find((x) => x.id === id) || NEWS[0], o = opts || {};
    const d = document.createElement('dialog');
    if (box || typeof d.showModal !== 'function') return null;
    if (!document.getElementById('kw-news-css')) {
      const st = document.createElement('style'); st.id = 'kw-news-css'; st.textContent = CSS; document.head.appendChild(st);
    }
    const s = S(), w = n[lang()], label = [w.t, w.d].join('. ');
    d.className = 'kw-news' + (phone() ? ' tall' : '');
    d.dir = lang() === 'ar' ? 'rtl' : 'ltr';
    d.lang = lang();
    d.setAttribute('aria-label', w.t);
    d.innerHTML = `<div class="nw-box"><video muted playsinline webkit-playsinline disablepictureinpicture disableremoteplayback preload="auto" tabindex="-1" aria-label="${esc(label)}"></video>`
      + `<div class="nw-wait" role="status" hidden>${esc(s.busy)}</div><div class="nw-bar" aria-hidden="true"><i></i></div>`
      + `<button type="button" class="go nw-play" data-nw="play" hidden>${window.KiwiIcon ? window.KiwiIcon.svg('play_arrow', 24) : ''}<span>${esc(s.play)}</span></button>`
      + `<div class="nw-end" hidden><strong>${esc(s.end)}</strong><div><button type="button" data-nw="again">${esc(s.again)}</button><button type="button" class="go" data-nw="go">${esc(w.go)}</button></div></div>`
      + `<button type="button" class="nw-skip" data-nw="close">${esc(s.skip)}</button></div>`;
    const $ = (q) => d.querySelector(q), v = $('video'), end = $('.nw-end'), skip = $('.nw-skip'), play = $('.nw-play'), bar = $('.nw-bar i'), wait = $('.nw-wait');
    const back = document.activeElement, scroll = document.documentElement.style.overflow;
    let raf = 0, timer = 0, told = false;
    v.muted = true;
    const tick = () => { if (v.duration) bar.style.transform = `scaleX(${Math.min(1, v.currentTime / v.duration)})`; raf = v.ended || v.paused ? 0 : requestAnimationFrame(tick); };
    const start = () => {
      end.hidden = true; play.hidden = true; skip.textContent = s.skip;
      const p = v.play();
      /* Économie d'énergie sur iPhone : la lecture seule est refusée, un bouton la lance. */
      if (p && p.catch) p.catch(() => { if (box === d && v.paused && !v.ended) { play.hidden = false; play.focus(); skip.classList.add('on'); } });
    };
    const done = () => { if (!told) { told = true; tell(n.id, 'done'); } };
    const close = () => {
      if (box !== d) return;
      box = null; cancelAnimationFrame(raf); clearTimeout(timer);
      try { v.pause(); v.removeAttribute('src'); v.load(); } catch (_) {}
      try { d.close(); } catch (_) {}
      d.remove();
      document.documentElement.style.overflow = scroll;
      try { if (back && back.isConnected && back !== document.body) back.focus({ preventScroll: true }); } catch (_) {}
    };
    v.addEventListener('playing', () => { if (!raf) raf = requestAnimationFrame(tick); });
    v.addEventListener('ended', () => {
      bar.style.transform = 'scaleX(1)';
      end.hidden = false; skip.textContent = s.close; skip.classList.add('on');
      /* Entrée ouvre Dépenses ; l'anneau attend une vraie touche Tab. */
      $('[data-nw="go"]').focus({ preventScroll: true, focusVisible: false });
      done();
    });
    d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    d.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('[data-nw]');
      if (!b) return;
      const k = b.getAttribute('data-nw');
      if (k === 'close') close();
      else if (k === 'again') { v.currentTime = 0; start(); }
      else if (k === 'play') start();
      else if (k === 'go') {
        done(); close();
        const fn = window.Kiwi?.handlers?.[n.go];
        if (typeof fn === 'function') setTimeout(() => { try { fn(null); } catch (_) {} }, 0);
      }
    });
    box = d;
    document.body.appendChild(d);
    document.documentElement.style.overflow = 'hidden';
    d.showModal();
    /* showModal donne le focus au premier bouton visible : aucun pendant le film. */
    try { document.activeElement?.blur?.(); } catch (_) {}
    const roll = (f) => {
      if (box !== d) return;
      wait.hidden = true; v.src = f.src;
      timer = setTimeout(() => skip.classList.add('on'), SKIP_MS);
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) { play.hidden = false; play.focus(); skip.classList.add('on'); } else start();
    };
    if (o.film) roll(o.film);
    else {
      wait.hidden = false; skip.textContent = s.close; skip.classList.add('on');
      film(n).then((f) => { skip.classList.remove('on'); roll(f); }, () => { if (box === d) { wait.textContent = s.fail; } });
    }
    return d;
  }

  /* ── l'ouverture du matin ─────────────────────────────────────────────── */
  const CALM_MS = 2000, WAIT_MS = 180000;
  let moved = 0;
  /* Sur l'accueil, sans geste depuis deux secondes, et rien par-dessus : ni fenêtre, ni tiroir, ni code, ni accueil du matin. */
  const seen = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  function calm() {
    const f = document.activeElement;
    return document.visibilityState === 'visible' && !box && performance.now() - moved >= CALM_MS
      && !(f && f.matches && f.matches('input,textarea,select,[contenteditable]'))
      && ![...document.querySelectorAll('dialog[open],[aria-modal="true"],.kiwi-backdrop,.kiwi-drawer-backdrop,[data-kiwi-lock],[data-kiwi-greet],.dash-genpage')].some(seen);
  }
  async function morning() {
    const st = await read();
    if (!st || st.operator) return;
    const n = NEWS.find((x) => !st.off.includes(x.id) && due(st.seen[x.id], Date.now()));
    if (!n || navigator.connection?.saveData || !(await eligible(st.merchant))) return;
    const move = () => { moved = performance.now(); }, kinds = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchmove'];
    move();
    kinds.forEach((k) => addEventListener(k, move, { capture: true, passive: true }));
    try {
      const f = await film(n), until = performance.now() + WAIT_MS;
      while (performance.now() < until && !calm()) await new Promise((r) => setTimeout(r, 250));
      /* La langue ou le commerce a pu changer pendant l'attente. */
      if (!calm() || st.merchant !== slug() || !real() || f !== await film(n)) return;
      if (open(n.id, { film: f })) tell(n.id, 'shown');
    } catch (_) { /* vidéo injoignable : la prochaine ouverture */ }
    finally { kinds.forEach((k) => removeEventListener(k, move, { capture: true })); }
  }

  /* ── la cloche, sous « Nouveautés » (assets/notifications-feed.js) ────── */
  function bellHtml() {
    const st = state;
    if (!st || st.merchant !== slug()) { read().catch(() => {}); return ''; }   // autre commerce : prêt au prochain rendu
    const list = NEWS.filter((n) => !st.off.includes(n.id) && (st.seen[n.id] || shown[st.merchant]));
    if (!list.length) return '';
    return `<div class="kp-sect" role="heading" aria-level="3" style="padding:14px 4px 4px">${esc(S().head)}</div>` + list.map((n) => {
      const w = n[lang()];
      return `<div class="notif" role="listitem" data-notif-kind="news"><div class="n-ico" aria-hidden="true">${window.KiwiIcon ? window.KiwiIcon.svg('play_arrow', 18) : ''}</div>`
        + `<div class="n-body"><div class="n-title">${esc(w.t)}</div><div class="n-desc">${esc(w.d)}</div>`
        + `<button type="button" class="kb ghost" style="margin-top:10px;min-height:44px" data-notif-go="whats-new-open" data-notif-arg="${esc(n.id)}">${esc(S().play)}</button></div></div>`;
    }).join('');
  }

  window.KiwiWhatsNew = Object.freeze({ open, bellHtml, due });
  const H = window.Kiwi && window.Kiwi.handlers;
  if (H) H['whats-new-open'] = (_el, id) => { open(id); };
  const boot = window.KiwiDashboardBoot;
  if (boot && typeof boot.whenUnlocked === 'function') boot.whenUnlocked(() => { morning().catch(() => {}); });
})();
