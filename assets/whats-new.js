/* Tableau de bord · « Introductions ». Une vidéo (ou une image) qu'on envoie depuis le
 * God mode aux commerces qu'on choisit ; leur patron la voit une fois en ouvrant son
 * tableau de bord. La liste des campagnes vit côté serveur (functions/api/_news-campaigns.js).
 * Décidé avec le patron de Kiwi le 22 déc. 2026 :
 *
 *   · rien ne s'ouvre sans un envoi depuis le God mode (Introductions) ; jamais à tous d'office ;
 *   · une fois : un envoi se montre une seule fois, au patron (pas à l'équipe) ; un patron de
 *     plusieurs commerces ne la voit qu'une fois ; un nouvel envoi la remontre une fois ;
 *   · la vidéo d'abord ; une petite croix discrète en haut à droite, dès la première seconde ;
 *   · ensuite elle reste dans la cloche, sous « Nouveautés » ;
 *   · français, anglais, arabe : chaque film est tourné dans la langue.
 *
 * Le fichier est lu en entier AVANT d'ouvrir la fenêtre : personne ne le voit charger, et
 * Safari joue la vidéo (Cloudflare Pages ignore les requêtes Range, une balise <video src>
 * directe n'y démarre pas). Elle attend un moment calme sur l'accueil : deux secondes sans
 * geste, rien d'ouvert, aucune saisie en cours. Pas de calme en trois minutes : la prochaine ouverture.
 * Le God mode s'en sert aussi pour l'« Aperçu » : open(campagne, { preview: true }) n'écrit rien. */
(() => {
  'use strict';
  if (typeof document === 'undefined' || window.KiwiWhatsNew) return;

  const STR = {
    fr: { tag: 'Nouveauté', head: 'Nouveautés', close: 'Fermer', end: 'À vous d’essayer', again: 'Revoir', play: 'Regarder', look: 'Voir', busy: 'Chargement', fail: 'Indisponible pour le moment. Réessayez.' },
    en: { tag: 'New', head: 'What’s new', close: 'Close', end: 'Your turn', again: 'Watch again', play: 'Watch', look: 'View', busy: 'Loading', fail: 'Unavailable right now. Try again.' },
    ar: { tag: 'جديد', head: 'الجديد', close: 'إغلاق', end: 'دابا نوبتك', again: 'عاود شوف', play: 'شوف', look: 'شوف', busy: 'كيتحمّل', fail: 'ما متوفرش دابا. عاود من بعد.' },
  };
  const EXT = { video: 'mp4', image: 'webp' };

  /* L'aperçu du God mode choisit la langue et le format ; le tableau de bord, jamais. */
  let force = null;
  const lang = () => {
    if (force && STR[force.lang]) return force.lang;
    let l = '';
    try { l = window.KiwiI18n?.getLang?.() || window.KiwiAdminI18n?.lang || ''; } catch (_) {}
    l = String(l || document.documentElement.lang || 'fr').slice(0, 2);
    return STR[l] ? l : 'fr';
  };
  const S = () => STR[lang()];
  /* Un film montre les écrans de son époque : le nouveau tableau de bord ne passe que ceux tournés chez lui (`sky: true` sur la campagne).
     L'envoi reste dû : il se montrera si le commerce rouvre l'ancien. */
  const fits = (c) => !!c.sky || !document.documentElement?.hasAttribute?.('data-sky');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const real = () => { try { return !!window.KiwiEnv?.isReal?.(); } catch (_) { return false; } };
  function slug() {
    try {
      return String(window.KiwiStore?.slugFor?.(window.KiwiVenue?.getVenue?.())
        || window.KiwiVenue?.getCurrentVenueData?.()?.slug || window.KiwiMe?.merchant || '');
    } catch (_) { return ''; }
  }
  const words = (c) => (c && (c[lang()] || c.fr)) || { t: '', d: '', go: '' };

  /* ── ce que le serveur sait ───────────────────────────────────────────── */
  let state = null;                       // { merchant, operator, campaigns }
  async function read() {
    const m = slug();
    if (!m || !real()) return null;
    try {
      const r = await fetch('/api/whats-new?merchant=' + encodeURIComponent(m), { credentials: 'same-origin', cache: 'no-store' });
      const b = r.ok ? await r.json() : null;
      if (b && b.ok && m === slug()) state = { merchant: m, operator: !!b.operator, campaigns: Array.isArray(b.campaigns) ? b.campaigns : [] };
    } catch (_) {}
    return state && state.merchant === m ? state : null;
  }
  function tell(id, event) {
    const st = state;
    if (!st || st.operator) return;
    const c = st.campaigns.find((x) => x.id === id);
    if (c) { c.due = false; c.seen = true; if (event === 'done') c.done = true; }
    fetch('/api/whats-new', { method: 'POST', credentials: 'same-origin', cache: 'no-store', keepalive: true,
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ merchant: st.merchant, id, event }) }).catch(() => {});
  }

  /* ── le fichier, lu en entier ─────────────────────────────────────────── */
  const phone = () => (force && typeof force.tall === 'boolean' ? force.tall : innerWidth < 700 && innerHeight > innerWidth);
  /* L'app iPhone, iPad et Android n'embarque pas assets/media : elle le prend sur le site. */
  const base = () => (window.__kiwiHostCaps || window.Capacitor ? 'https://kiwi-os.com' : '');
  const blobs = new Map();
  function media(c) {
    const kind = EXT[c.kind] ? c.kind : 'video', tall = phone();
    const url = `${base()}/assets/media/nouveautes/${c.id}-${c.v}-${lang()}-${tall ? 'phone' : 'computer'}.${EXT[kind]}`;
    if (blobs.has(url)) return blobs.get(url);
    const p = (async () => {
      const stop = new AbortController(), t = setTimeout(() => stop.abort(), 60000);
      try {
        const r = await fetch(url, { signal: stop.signal, credentials: 'omit', priority: 'low' });
        const b = r.ok ? await r.blob() : null;
        /* Un serveur peut répondre « octet-stream » ; une page HTML (adresse inconnue servie comme page), jamais. */
        if (!b || b.size < 2000 || /^text\//.test(b.type)) throw new Error(kind);
        return { src: URL.createObjectURL(new Blob([b], { type: kind === 'image' ? 'image/webp' : 'video/mp4' })), tall, kind };
      } finally { clearTimeout(t); }
    })();
    blobs.set(url, p);
    p.catch(() => blobs.delete(url));
    return p;
  }

  /* ── la fenêtre ───────────────────────────────────────────────────────── */
  const CSS = `
.kw-news{--k:calc(1728/1188);--cap:9.1%;position:fixed;inset:0;width:100vw;height:100vh;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;overflow:hidden;background:transparent;color:#0A0F0D;font-family:var(--sans,'Inter Tight',system-ui);color-scheme:light}
.kw-news[open]{display:grid;place-items:center}
.kw-news::backdrop{background:rgba(10,15,13,.3);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px);animation:nw-fade 480ms ease-out both}
.kw-news.out::backdrop{animation:nw-fade 260ms ease-in reverse both}
.kw-news.out .nw-box{animation:nw-in 260ms ease-in reverse both}
@keyframes nw-fade{from{opacity:0}to{opacity:1}}
.kw-news .nw-box{position:relative;width:min(1080px,84vw,calc((100vh - 120px)*var(--k)));width:min(1080px,84vw,calc((100dvh - 120px)*var(--k)));aspect-ratio:var(--k);border-radius:20px;overflow:hidden;background:#FFFDFA;box-shadow:0 0 0 1px rgba(10,15,13,.08),0 40px 90px -30px rgba(10,15,13,.42);animation:nw-in 480ms cubic-bezier(.22,.8,.3,1) both}
.kw-news.tall{--k:calc(900/1920);--cap:9.6%}
.kw-news.tall .nw-box{width:min(94vw,calc((100vh - 24px)*var(--k)));width:min(94vw,calc((100dvh - 24px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px))*var(--k)));border-radius:26px}
@keyframes nw-in{from{opacity:0;transform:translateY(12px) scale(.97)}to{opacity:1;transform:none}}
.kw-news video,.kw-news .nw-img{display:block;width:100%;height:100%;object-fit:cover;background:#FFFDFA}
.kw-news .nw-img[hidden],.kw-news video[hidden]{display:none}
.kw-news .nw-bar{position:absolute;inset-inline:0;bottom:var(--cap);height:3px;background:rgba(10,15,13,.08);pointer-events:none}
.kw-news .nw-bar[hidden]{display:none}
.kw-news .nw-bar i{display:block;height:100%;width:100%;background:#0B6E4F;transform:scaleX(0);transform-origin:0 50%}
.kw-news[dir=rtl] .nw-bar i{transform-origin:100% 50%}
.kw-news button{font:600 15px/1 var(--sans,'Inter Tight',system-ui);min-height:44px;padding:0 20px;border-radius:999px;border:1px solid rgba(10,15,13,.14);background:#FFFDFA;color:#0A0F0D;cursor:pointer}
.kw-news button:focus-visible{outline:3px solid #7DF2B0;outline-offset:2px}
.kw-news button.go{background:#0B6E4F;border-color:#0B6E4F;color:#F7F5F0}
.kw-news .nw-x{position:absolute;z-index:2;top:10px;right:10px;width:28px;height:28px;min-height:0;padding:0;display:grid;place-items:center;border-radius:50%;border:0;background:rgba(255,253,250,.62);color:rgba(10,15,13,.5);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);transition:color 160ms,background 160ms}
.kw-news .nw-tag{position:absolute;z-index:2;top:10px;left:10px;display:inline-flex;align-items:center;gap:7px;height:28px;padding:0 11px 0 9px;border-radius:999px;background:rgba(255,253,250,.9);box-shadow:0 0 0 1px rgba(10,15,13,.06);font-size:12.5px;font-weight:600;color:#0B6E4F;pointer-events:none}
.kw-news .nw-tag img{height:14px;width:auto;display:block}
.kw-news .nw-tag span{padding-inline-start:7px;border-inline-start:1px solid rgba(10,15,13,.14);line-height:13px}
.kw-news.tall .nw-tag{top:max(10px,env(safe-area-inset-top,0px))}
.kw-news .nw-x::before{content:'';position:absolute;inset:-8px}
.kw-news .nw-x:hover,.kw-news .nw-x:focus-visible{color:#0A0F0D;background:rgba(255,253,250,.95)}
.kw-news .nw-x i{width:16px;height:16px;background:currentColor;-webkit-mask:var(--ic) center/contain no-repeat;mask:var(--ic) center/contain no-repeat}
.kw-news.tall .nw-x{top:max(10px,env(safe-area-inset-top,0px))}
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
@media (prefers-reduced-motion:reduce){.kw-news .nw-box,.kw-news .nw-end,.kw-news::backdrop,.kw-news.out::backdrop,.kw-news.out .nw-box{animation:none}}
@media print{.kw-news{display:none!important}}
`;
  let box = null;
  /* c : une campagne (objet du serveur) ou son id, pris dans ce que le serveur a dit à ce commerce. */
  function open(c, opts) {
    if (typeof c === 'string') c = state && state.campaigns.find((x) => x.id === c);
    const o = opts || {}, d = document.createElement('dialog');
    if (!c || box || typeof d.showModal !== 'function') return null;
    force = o.preview ? { lang: o.lang, tall: o.tall } : null;
    if (!document.getElementById('kw-news-css')) {
      const st = document.createElement('style'); st.id = 'kw-news-css'; st.textContent = CSS; document.head.appendChild(st);
    }
    const s = S(), w = words(c), pic = c.kind === 'image', label = [w.t, w.d].filter(Boolean).join('. ');
    const say = (id, event) => { if (!o.preview) tell(id, event); };
    d.className = 'kw-news' + (phone() ? ' tall' : '');
    d.dir = lang() === 'ar' ? 'rtl' : 'ltr';
    d.lang = lang();
    d.setAttribute('aria-label', w.t);
    const go = c.go && w.go ? `<button type="button" class="go" data-nw="go">${esc(w.go)}</button>` : '';
    d.innerHTML = `<div class="nw-box">`
      + (pic ? `<img class="nw-img" alt="${esc(label)}" hidden>`
        : `<video muted playsinline webkit-playsinline disablepictureinpicture disableremoteplayback preload="auto" tabindex="-1" aria-label="${esc(label)}"></video>`
        + `<div class="nw-bar" aria-hidden="true"><i></i></div>`
        + `<button type="button" class="go nw-play" data-nw="play" hidden>${window.KiwiIcon ? window.KiwiIcon.svg('play_arrow', 24) : ''}<span>${esc(s.play)}</span></button>`)
      + `<div class="nw-wait" role="status" hidden>${esc(s.busy)}</div>`
      + `<div class="nw-end" hidden><strong>${esc(pic ? w.t : s.end)}</strong><div>${pic ? '' : `<button type="button" data-nw="again">${esc(s.again)}</button>`}${go}</div></div>`
      + `<div class="nw-tag" aria-hidden="true"><img src="/assets/kiwi-newlogo.svg?v=2" alt=""><span>${esc(s.tag)}</span></div>`
      + `<button type="button" class="nw-x" data-nw="close" aria-label="${esc(s.close)}" title="${esc(s.close)}"><i style="--ic:url(/assets/icons/material/close.svg)" aria-hidden="true"></i></button></div>`;
    const $ = (q) => d.querySelector(q), v = $('video'), img = $('.nw-img'), end = $('.nw-end'), play = $('.nw-play'), bar = $('.nw-bar i'), wait = $('.nw-wait');
    const back = document.activeElement, scroll = document.documentElement.style.overflow;
    let raf = 0, told = false;
    const done = () => { if (!told) { told = true; say(c.id, 'done'); } };
    const finish = () => {
      end.hidden = false;
      const b = $('[data-nw="go"]') || $('[data-nw="again"]');
      /* Entrée ouvre la page ; l'anneau attend une vraie touche Tab. */
      if (b) b.focus({ preventScroll: true, focusVisible: false });
    };
    const tick = () => { if (v.duration) bar.style.transform = `scaleX(${Math.min(1, v.currentTime / v.duration)})`; raf = v.ended || v.paused ? 0 : requestAnimationFrame(tick); };
    const start = () => {
      end.hidden = true; play.hidden = true;
      const p = v.play();
      /* Économie d'énergie sur iPhone : la lecture seule est refusée, un bouton la lance. */
      if (p && p.catch) p.catch(() => { if (box === d && v.paused && !v.ended) { play.hidden = false; play.focus(); } });
    };
    const close = () => {
      if (box !== d) return;
      box = null; force = null; cancelAnimationFrame(raf);
      try { if (v) v.pause(); } catch (_) {}
      /* Elle s'efface en un quart de seconde au lieu de disparaître d'un coup. */
      const gone = () => {
        try { if (v) { v.removeAttribute('src'); v.load(); } } catch (_) {}
        try { d.close(); } catch (_) {}
        d.remove();
      };
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) gone();
      else { d.classList.add('out'); setTimeout(gone, 270); }
      document.documentElement.style.overflow = scroll;
      try { if (back && back.isConnected && back !== document.body) back.focus({ preventScroll: true }); } catch (_) {}
    };
    if (v) {
      v.muted = true;
      v.addEventListener('playing', () => { if (!raf) raf = requestAnimationFrame(tick); });
      v.addEventListener('ended', () => { bar.style.transform = 'scaleX(1)'; finish(); done(); });
    }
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
        const fn = !o.preview && window.Kiwi?.handlers?.[c.go];
        if (typeof fn === 'function') setTimeout(() => { try { fn(null); } catch (_) {} }, 0);
      }
    });
    box = d;
    document.body.appendChild(d);
    document.documentElement.style.overflow = 'hidden';
    d.showModal();
    /* showModal donne le focus au premier bouton visible : la croix. Personne ne l'a demandé. */
    try { document.activeElement?.blur?.(); } catch (_) {}
    const roll = (f) => {
      if (box !== d) return;
      wait.hidden = true;
      if (pic) { img.src = f.src; img.hidden = false; finish(); done(); return; }
      v.src = f.src;
      /* La fenêtre apparaît d'abord (480 ms), le film part ensuite : rien ne bouge pendant qu'elle arrive. */
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) { play.hidden = false; play.focus(); } else setTimeout(() => { if (box === d) start(); }, 450);
    };
    if (o.film) roll(o.film);
    else {
      wait.hidden = false;
      media(c).then(roll, () => { if (box === d) wait.textContent = s.fail; });
    }
    return d;
  }

  /* ── l'ouverture, une fois ────────────────────────────────────────────── */
  const CALM_MS = 2000, WAIT_MS = 180000;
  let moved = 0;
  /* Sur l'accueil, sans geste depuis deux secondes, et rien par-dessus : ni fenêtre, ni tiroir, ni code, ni accueil du matin. */
  const seen = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  function calm() {
    const f = document.activeElement;
    return document.visibilityState === 'visible' && !box && performance.now() - moved >= CALM_MS
      && !(f && f.matches && f.matches('input,textarea,select,[contenteditable]'))
      && ![...document.querySelectorAll('dialog[open],[aria-modal="true"],.kiwi-backdrop,.kiwi-drawer-backdrop,[data-kiwi-lock],[data-kiwi-greet],.dash-genpage,html[data-sky=page]')].some(seen);
  }
  async function morning() {
    const st = await read();
    if (!st || st.operator) return;
    const c = st.campaigns.find((x) => x.due && fits(x));
    if (!c || navigator.connection?.saveData) return;
    const move = () => { moved = performance.now(); }, kinds = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchmove'];
    move();
    kinds.forEach((k) => addEventListener(k, move, { capture: true, passive: true }));
    try {
      const f = await media(c), until = performance.now() + WAIT_MS;
      while (performance.now() < until && !calm()) await new Promise((r) => setTimeout(r, 250));
      /* La langue ou le commerce a pu changer pendant l'attente. */
      if (!calm() || st.merchant !== slug() || !real() || f !== await media(c)) return;
      if (open(c, { film: f })) tell(c.id, 'shown');
    } catch (_) { /* fichier injoignable : la prochaine ouverture */ }
    finally { kinds.forEach((k) => removeEventListener(k, move, { capture: true })); }
  }

  /* ── la cloche, sous « Nouveautés » (assets/notifications-feed.js) ────── */
  function bellHtml() {
    const st = state;
    if (!st || st.merchant !== slug()) { read().catch(() => {}); return ''; }   // autre commerce : prêt au prochain rendu
    const list = st.campaigns.filter((c) => !c.off && fits(c));
    if (!list.length) return '';
    return `<div class="kp-sect" role="heading" aria-level="3" style="padding:14px 4px 4px">${esc(S().head)}</div>` + list.map((c) => {
      const w = words(c), pic = c.kind === 'image';
      return `<div class="notif" role="listitem" data-notif-kind="news"><div class="n-ico" aria-hidden="true">${window.KiwiIcon ? window.KiwiIcon.svg(pic ? 'image' : 'play_arrow', 18) : ''}</div>`
        + `<div class="n-body"><div class="n-title">${esc(w.t)}</div><div class="n-desc">${esc(w.d)}</div>`
        + `<button type="button" class="kb ghost" style="margin-top:10px;min-height:44px" data-notif-go="whats-new-open" data-notif-arg="${esc(c.id)}">${esc(pic ? S().look : S().play)}</button></div></div>`;
    }).join('');
  }

  window.KiwiWhatsNew = Object.freeze({ open, bellHtml });
  const H = window.Kiwi && window.Kiwi.handlers;
  /* Ouverte depuis la cloche avant qu'elle ne s'ouvre seule : c'est vu, elle ne revient pas. */
  if (H) H['whats-new-open'] = (_el, id) => { const c = state && state.campaigns.find((x) => x.id === id); if (open(id) && c && c.due) tell(id, 'shown'); };
  const boot = window.KiwiDashboardBoot;
  if (boot && typeof boot.whenUnlocked === 'function') boot.whenUnlocked(() => { morning().catch(() => {}); });
})();
