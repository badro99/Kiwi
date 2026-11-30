/* Tableau de bord · « Ajouter Karim ? ». Amira Cafe, 30 nov. 2026 : à la
 * caisse, une sortie « Personnel et avances » ou « Fournisseurs » peut aller à
 * quelqu'un qui n'est pas dans la liste ; le caissier tape son nom
 * (assets/till-categories.js, « Pas dans la liste »). Quand le patron ouvre son
 * tableau de bord, on lui propose de l'ajouter :
 *
 *   employé     → la fiche « Nouveau membre » d'Équipe s'ouvre, prénom et nom
 *                 remplis ; une fois la fiche créée sous ce nom, la paie
 *                 retrouve ses avances (functions/api/_till-payee.js) ;
 *   fournisseur → la fiche est créée tout de suite et ce que la caisse lui a
 *                 payé entre sur son relevé, à valider (POST /api/till-payees).
 *
 * Une carte à la fois, en bas de l'écran. « Plus tard » la tait jusqu'au
 * prochain chargement, « Non » pour de bon sur cet appareil. Patron seulement :
 * la route répond 403 à tout autre, et la carte ne vient pas. */
(() => {
  'use strict';
  if (typeof document === 'undefined' || window.__kiwiTillNewcomers) return;
  window.__kiwiTillNewcomers = true;

  const STR = {
    fr: {
      staffTitle: '{n} a reçu {a} à la caisse', staffBody: '{c} · nom tapé à la caisse. L’ajouter à l’équipe ? Ses avances seront déduites de sa paie.',
      supTitle: '{n} a été payé {a} à la caisse', supBody: '{c} · nom tapé à la caisse. L’ajouter à vos fournisseurs ? Ses paiements iront sur son relevé.',
      times: ['1 fois', '{k} fois'], add: 'Ajouter', later: 'Plus tard', no: 'Non',
      supDone: '{n} ajouté aux fournisseurs · {k} paiement(s) à valider dans Fournisseurs', fail: 'Ajout impossible pour le moment. Réessayez.',
      staffFallback: 'Ajoutez {n} dans Équipe › Nouveau membre.', aria: 'Proposition de la caisse',
    },
    en: {
      staffTitle: '{n} received {a} at the till', staffBody: '{c} · name typed at the till. Add them to the team? Their advances will come off their pay.',
      supTitle: '{n} was paid {a} at the till', supBody: '{c} · name typed at the till. Add them to your suppliers? Their payments will go on their statement.',
      times: ['once', '{k} times'], add: 'Add', later: 'Later', no: 'No',
      supDone: '{n} added to suppliers · {k} payment(s) to confirm in Suppliers', fail: 'Could not add right now. Try again.',
      staffFallback: 'Add {n} in Team › New member.', aria: 'Till suggestion',
    },
    ar: {
      staffTitle: '{n} استلم {a} من الصندوق', staffBody: '{c} · اسم كُتب في الصندوق. إضافته إلى الفريق؟ ستُخصم تسبيقاته من أجرته.',
      supTitle: 'تم دفع {a} لـ {n} من الصندوق', supBody: '{c} · اسم كُتب في الصندوق. إضافته إلى الموردين؟ ستذهب دفعاته إلى كشفه.',
      times: ['مرة واحدة', '{k} مرات'], add: 'إضافة', later: 'لاحقاً', no: 'لا',
      supDone: 'تمت إضافة {n} إلى الموردين · {k} دفعة للتأكيد في الموردين', fail: 'تعذرت الإضافة الآن. أعد المحاولة.',
      staffFallback: 'أضف {n} في الفريق › عضو جديد.', aria: 'اقتراح من الصندوق',
    },
  };
  const lang = () => {
    let l = '';
    try { l = window.KiwiI18n?.getLang?.() || ''; } catch (_) {}
    l = String(l || document.documentElement.lang || 'fr').slice(0, 2);
    return STR[l] ? l : 'fr';
  };
  const S = () => STR[lang()];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /* The dashboard's own money formatter, then the unit in the reader's language. */
  const mad = (cents) => {
    const v = Math.round(Number(cents) || 0) / 100;
    let n = '';
    try { n = window.KiwiNumber?.amount?.(v) || ''; } catch (_) {}
    if (!n) n = v.toLocaleString('fr-FR', { maximumFractionDigits: 2 }).replace(/ /g, ' ');
    return n + (lang() === 'ar' ? ' درهم' : ' MAD');
  };
  const fill = (t, o) => String(t).replace(/\{(\w)\}/g, (_, k) => (o[k] == null ? '' : o[k]));
  const toast = (msg, type) => { try { window.Kiwi?.toast?.(msg, { type: type || 'success' }); } catch (_) {} };

  function slug() {
    try {
      return String(window.KiwiStore?.slugFor?.(window.KiwiVenue?.getVenue?.())
        || window.KiwiVenue?.getCurrentVenueData?.()?.slug || window.KiwiMe?.merchant || '');
    } catch (_) { return ''; }
  }
  const noKey = (m) => 'kiwiTillNewcomers:' + m;
  const said = (m) => { try { return JSON.parse(localStorage.getItem(noKey(m)) || '{}') || {}; } catch (_) { return {}; } };
  const later = (m) => { try { return JSON.parse(sessionStorage.getItem(noKey(m)) || '{}') || {}; } catch (_) { return {}; } };
  const remember = (store, m, id) => {
    try { const box = store === 'local' ? localStorage : sessionStorage; const v = JSON.parse(box.getItem(noKey(m)) || '{}') || {}; v[id] = Date.now(); box.setItem(noKey(m), JSON.stringify(v)); } catch (_) {}
  };

  const CSS = `
.kw-newcomer{position:fixed;inset-inline-start:24px;bottom:24px;z-index:9000;width:min(380px,calc(100vw - 32px));box-sizing:border-box;padding:18px;border-radius:18px;
  background:var(--surface,#fbfaf7);color:var(--ink,#0a0f0d);border:1px solid var(--n-200,#e4e1da);box-shadow:0 24px 60px -18px rgba(10,15,13,.35),0 2px 8px rgba(10,15,13,.06);
  font-family:var(--sans,system-ui);animation:kw-nc-in 310ms cubic-bezier(0.34,1.45,0.5,1)}
@keyframes kw-nc-in{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.kw-newcomer{animation:none}}
.kw-newcomer .nc-top{display:flex;gap:12px;align-items:flex-start}
.kw-newcomer .nc-av{flex:0 0 40px;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;font-weight:700;font-size:14px;color:var(--riad,#053b2c);
  background:color-mix(in srgb,var(--atlas,#0b6e4f) 14%,var(--surface,#fbfaf7))}
.kw-newcomer .nc-av svg,.kw-newcomer .nc-av i{width:22px;height:22px;fill:currentColor}
.kw-newcomer b.nc-t{display:block;font-size:14.5px;font-weight:650;line-height:1.3}
.kw-newcomer p{margin:4px 0 0;font-size:13px;line-height:1.45;color:var(--n-600,#555)}
.kw-newcomer .nc-act{display:flex;gap:8px;margin-top:14px;justify-content:flex-end}
.kw-newcomer .nc-act button{min-height:36px;padding:0 14px;border-radius:999px;font:600 13px var(--sans,system-ui);cursor:pointer;border:1px solid var(--n-200,#e4e1da);background:transparent;color:var(--ink,#0a0f0d)}
.kw-newcomer .nc-act button[data-nc="add"]{background:var(--atlas,#0b6e4f);border-color:var(--atlas,#0b6e4f);color:var(--paper,#f7f5f0)}
.kw-newcomer .nc-act button:disabled{opacity:.6;cursor:default}
@media (max-width:640px){.kw-newcomer{inset-inline:16px;bottom:16px;width:auto}}
`;
  function ensureCss() {
    if (document.getElementById('kw-newcomer-css')) return;
    const st = document.createElement('style');
    st.id = 'kw-newcomer-css';
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }
  const initials = (n) => {
    const p = String(n || '').trim().split(/\s+/).filter(Boolean);
    return ((Array.from(p[0] || '?')[0] || '') + (p.length > 1 ? Array.from(p[p.length - 1])[0] : Array.from(p[0] || '')[1] || '')).toUpperCase();
  };

  function card(m, item, rest) {
    ensureCss();
    document.querySelector('.kw-newcomer')?.remove();
    const s = S();
    const staff = item.kind === 'staff';
    const id = item.kind + ':' + item.key;
    const c = item.count > 1 ? fill(s.times[1], { k: item.count }) : s.times[0];
    const el = document.createElement('div');
    el.className = 'kw-newcomer';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', s.aria);
    el.setAttribute('data-kw-newcomer', id);
    el.innerHTML = `<div class="nc-top"><span class="nc-av" aria-hidden="true">${staff ? esc(initials(item.name)) : '<i data-icon="local_shipping"></i>'}</span>`
      + `<div><b class="nc-t">${esc(fill(staff ? s.staffTitle : s.supTitle, { n: item.name, a: mad(item.cents) }))}</b>`
      + `<p>${esc(fill(staff ? s.staffBody : s.supBody, { c }))}</p></div></div>`
      + `<div class="nc-act"><button type="button" data-nc="no">${esc(s.no)}</button><button type="button" data-nc="later">${esc(s.later)}</button>`
      + `<button type="button" data-nc="add">${esc(s.add)}</button></div>`;
    document.body.appendChild(el);
    try { window.lucide?.createIcons?.(); } catch (_) {}
    /* On a phone, stop above the floating tab capsule instead of sitting on it. */
    const cap = document.querySelector('.kw-tabbar .kw-capsule');
    const capTop = cap && cap.getClientRects().length ? cap.getBoundingClientRect().top : 0;
    if (capTop > 0 && capTop < innerHeight) el.style.bottom = Math.round(innerHeight - capTop + 12) + 'px';
    /* Take the focus only when nobody is typing, and give it back on close. */
    const prev = document.activeElement;
    const idle = !prev || prev === document.body || prev === document.documentElement;
    el.tabIndex = -1;
    if (idle) { try { el.focus({ preventScroll: true }); } catch (_) {} }
    const close = () => {
      const had = el.contains(document.activeElement);
      el.remove();
      if (had && !idle && prev && prev.isConnected) { try { prev.focus({ preventScroll: true }); } catch (_) {} }
    };
    const next = () => { close(); if (rest.length) setTimeout(() => card(m, rest[0], rest.slice(1)), 400); };
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      remember('session', m, id); next();
    });
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-nc]');
      if (!b) return;
      const what = b.dataset.nc;
      if (what === 'no') { remember('local', m, id); next(); return; }
      if (what === 'later') { remember('session', m, id); next(); return; }
      if (staff) {
        remember('session', m, id);
        el.remove();
        const open = window.Kiwi?.handlers?.['add-member'];
        if (typeof open !== 'function') { toast(fill(s.staffFallback, { n: item.name }), 'info'); return; }
        open();
        const parts = String(item.name).trim().split(/\s+/);
        setTimeout(() => {
          const modals = document.querySelectorAll('.kiwi-modal');
          const form = modals[modals.length - 1];
          const first = form?.querySelector('[data-eq-firstname]');
          const last = form?.querySelector('[data-eq-lastname]');
          if (first && !first.value) first.value = parts[0] || '';
          if (last && !last.value) last.value = parts.slice(1).join(' ');
        }, 60);
        return;
      }
      el.querySelectorAll('button').forEach((x) => { x.disabled = true; });
      try {
        const r = await fetch('/api/till-payees', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ merchant: m, action: 'adopt-supplier', name: item.name }) });
        const data = await r.json().catch(() => null);
        if (!r.ok || !data || !data.ok) throw new Error('adopt');
        toast(fill(s.supDone, { n: data.supplier?.name || item.name, k: data.posted || 0 }));
        remember('local', m, id);
        next();
      } catch (_) {
        el.querySelectorAll('button').forEach((x) => { x.disabled = false; });
        toast(s.fail, 'warning');
      }
    });
  }

  async function run() {
    const m = slug();
    if (!m) return;
    try { if (window.KiwiEnv?.isReal && !window.KiwiEnv.isReal()) return; } catch (_) {}
    let data = null;
    try {
      const r = await fetch('/api/till-payees?merchant=' + encodeURIComponent(m) + '&newcomers=1', { credentials: 'same-origin', cache: 'no-store' });
      if (!r.ok) return;
      data = await r.json();
    } catch (_) { return; }
    const no = said(m), soon = later(m);
    const list = (data && Array.isArray(data.newcomers) ? data.newcomers : [])
      .filter((x) => x && x.name && !no[x.kind + ':' + x.key] && !soon[x.kind + ':' + x.key]);
    if (list.length) card(m, list[0], list.slice(1));
  }
  window.KiwiTillNewcomers = Object.freeze({ run });
  /* Le tableau de bord d'abord : la proposition vient quelques secondes après. */
  setTimeout(run, Number(window.__kiwiNewcomerDelay ?? 4000));
})();
