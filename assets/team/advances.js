/* Équipe · « Avances de caisse ».
 *
 * Mabs Outfitters, 7 déc. 2026 : à la caisse, « Passation de caisse ›
 * Personnel » donne une avance à un employé, mais la page Équipe du tableau de
 * bord ne disait nulle part combien chacun avait reçu. Le patron devait
 * attendre la paie pour le voir.
 *
 * Ici, sans toucher à team.js :
 *   - une bande sous les onglets de l'onglet Profils : le total du mois et le
 *     nombre de personnes, « Voir le détail » ouvre la liste par employé, mois
 *     par mois, chaque avance datée avec son motif ;
 *   - une section « Avances de caisse » dans la fiche d'un employé.
 *
 * Les chiffres viennent de GET /api/till-payees?advances=AAAA-MM (patron
 * seulement : un gérant ou une caisse reçoit 403 et rien ne s'affiche). Les
 * noms tapés à la caisse avant que la personne ait une fiche sont rattachés à
 * sa fiche côté serveur (functions/api/_till-payee.js, foldToTeam) ; ceux qui
 * ne trouvent personne sont listés à part, sous le nom tapé. */
(() => {
  'use strict';
  if (typeof document === 'undefined' || window.__kiwiTeamAdvances) return;
  window.__kiwiTeamAdvances = true;

  const STR = {
    fr: {
      title: 'Avances de caisse', detail: 'Voir le détail', none: 'Aucune avance donnée à la caisse ce mois-ci.',
      people: ['1 personne', '{k} personnes'], times: ['1 avance', '{k} avances'],
      sheet: 'Avances de caisse', total: 'Total du mois', others: 'Noms tapés à la caisse, sans fiche',
      othersHint: 'Créez la fiche sous ce nom dans Équipe : ses avances la rejoindront.', gone: 'Ancien membre',
      memberNone: 'Rien reçu à la caisse ce mois-ci.', prev: 'Mois précédent', next: 'Mois suivant',
      fail: 'Impossible de lire les avances pour le moment.', close: 'Fermer', noReason: 'Sans motif',
      source: 'Données de la caisse : Passation de caisse, Personnel.',
    },
    en: {
      title: 'Till advances', detail: 'See details', none: 'No advance given at the till this month.',
      people: ['1 person', '{k} people'], times: ['1 advance', '{k} advances'],
      sheet: 'Till advances', total: 'Month total', others: 'Names typed at the till, no profile',
      othersHint: 'Create their profile under this name in Team: their advances will follow.', gone: 'Former member',
      memberNone: 'Nothing received at the till this month.', prev: 'Previous month', next: 'Next month',
      fail: 'Could not read advances right now.', close: 'Close', noReason: 'No reason',
      source: 'Till data: Cash handover, Staff.',
    },
    ar: {
      title: 'تسبيقات الصندوق', detail: 'عرض التفاصيل', none: 'لا يوجد تسبيق من الصندوق هذا الشهر.',
      people: ['شخص واحد', '{k} أشخاص'], times: ['تسبيق واحد', '{k} تسبيقات'],
      sheet: 'تسبيقات الصندوق', total: 'مجموع الشهر', others: 'أسماء كُتبت في الصندوق بدون ملف',
      othersHint: 'أنشئ ملفه بهذا الاسم في الفريق، وستلحق به تسبيقاته.', gone: 'عضو سابق',
      memberNone: 'لم يستلم شيئاً من الصندوق هذا الشهر.', prev: 'الشهر السابق', next: 'الشهر التالي',
      fail: 'تعذرت قراءة التسبيقات الآن.', close: 'إغلاق', noReason: 'بدون سبب',
      source: 'بيانات الصندوق: تسليم الصندوق، الموظفون.',
    },
  };
  const lang = () => {
    let l = '';
    try { l = window.KiwiI18n?.getLang?.() || ''; } catch (_) {}
    l = String(l || document.documentElement.lang || 'fr').slice(0, 2);
    return STR[l] ? l : 'fr';
  };
  const S = () => STR[lang()];
  const locale = () => ({ fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' })[lang()];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const plural = (pair, k) => (k === 1 ? pair[0] : pair[1].replace('{k}', String(k)));
  const mad = (cents) => {
    const v = Math.round(Number(cents) || 0) / 100;
    let n = '';
    try { n = window.KiwiNumber?.amount?.(v) || ''; } catch (_) {}
    if (!n) n = v.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
    return n + (lang() === 'ar' ? ' درهم' : ' MAD');
  };
  /* Material Symbols, vendored in assets/icons/material/. */
  const ICON = {
    payments: 'M560-440q-50 0-85-35t-35-85q0-50 35-85t85-35q50 0 85 35t35 85q0 50-35 85t-85 35ZM280-320q-33 0-56.5-23.5T200-400v-320q0-33 23.5-56.5T280-800h560q33 0 56.5 23.5T920-720v320q0 33-23.5 56.5T840-320H280Zm80-80h400q0-33 23.5-56.5T840-480v-160q-33 0-56.5-23.5T760-720H360q0 33-23.5 56.5T280-640v160q33 0 56.5 23.5T360-400Zm440 240H120q-33 0-56.5-23.5T40-240v-440h80v440h680v80ZM280-400v-320 320Z',
    prev: 'M560-240 320-480l240-240 56 56-184 184 184 184-56 56Z',
    next: 'M504-480 320-664l56-56 240 240-240 240-56-56 184-184Z',
  };
  const icon = (k, size) => `<svg viewBox="0 -960 960 960" width="${size || 18}" height="${size || 18}" fill="currentColor" aria-hidden="true"><path d="${ICON[k]}"/></svg>`;

  function slug() {
    try {
      return String(window.KiwiStore?.slugFor?.(window.KiwiVenue?.getVenue?.())
        || window.KiwiVenue?.getCurrentVenueData?.()?.slug || window.KiwiMe?.merchant || '');
    } catch (_) { return ''; }
  }
  const real = () => { try { return !(window.KiwiEnv?.isReal && !window.KiwiEnv.isReal()); } catch (_) { return true; } };

  /* The till's business day turns at 5 h: an advance at 1 h belongs to the
     day before, so « this month » starts the same way. */
  const thisMonth = () => { const d = new Date(Date.now() - 5 * 3600e3); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const shift = (month, by) => { const [y, m] = month.split('-').map(Number); const d = new Date(y, m - 1 + by, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const monthLabel = (month) => { const [y, m] = month.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString(locale(), { month: 'long', year: 'numeric' }); };
  const dayLabel = (at) => new Date(at).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) + ' · ' + new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });

  const cache = new Map();
  let denied = false;
  async function load(month, fresh) {
    const m = slug();
    if (!m || denied || !real()) return null;
    const key = m + '|' + month;
    if (!fresh && cache.has(key)) return cache.get(key);
    const p = fetch('/api/till-payees?merchant=' + encodeURIComponent(m) + '&advances=' + month, { credentials: 'same-origin', cache: 'no-store' })
      .then(async (r) => {
        if (r.status === 401 || r.status === 403) { denied = true; return null; }
        const j = await r.json().catch(() => null);
        if (!r.ok || !j || !j.ok) throw new Error('advances');
        return j;
      });
    cache.set(key, p);
    p.catch(() => cache.delete(key));
    return p;
  }
  const sums = (d) => {
    const rows = Object.values(d.members || {}).concat(d.others || []);
    return { cents: rows.reduce((a, r) => a + (r.cents || 0), 0), people: rows.length, count: rows.reduce((a, r) => a + (r.count || 0), 0) };
  };

  const CSS = `
    .kt-adv-strip { display: flex; align-items: center; gap: 14px; margin: 0 0 14px; padding: 12px 16px; border: 1px solid var(--n-200); border-radius: 14px; background: color-mix(in srgb, var(--paper) 55%, #fff); }
    body[data-vexel-mode="dark"] .kt-adv-strip { background: #151C18; }
    .kt-adv-ic { flex: none; width: 36px; height: 36px; display: grid; place-items: center; border-radius: 10px; color: var(--atlas); background: color-mix(in srgb, var(--atlas) 10%, transparent); }
    .kt-adv-txt { min-width: 0; flex: 1; }
    .kt-adv-t { font: 600 13.5px var(--sans); color: var(--ink); }
    .kt-adv-t span { font-weight: 500; color: var(--n-500); }
    .kt-adv-s { margin-top: 2px; font-size: 12.5px; color: var(--n-500); }
    .kt-adv-sum { flex: none; font: 600 18px var(--sans); letter-spacing: -0.01em; color: var(--ink); font-variant-numeric: tabular-nums; }
    .kt-adv-btn { flex: none; height: 34px; padding: 0 14px; border: 1px solid var(--n-200); border-radius: 999px; background: transparent; font: 600 12.5px var(--sans); color: var(--atlas); cursor: pointer; }
    .kt-adv-btn:hover { border-color: var(--atlas); }
    @media (max-width: 640px) { .kt-adv-strip { flex-wrap: wrap; } .kt-adv-sum { order: 3; } .kt-adv-btn { order: 4; margin-inline-start: auto; } }
    .kt-adv-nav { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
    .kt-adv-nav b { font: 600 14px var(--sans); color: var(--ink); text-transform: capitalize; }
    .kt-adv-arrow { width: 32px; height: 32px; display: grid; place-items: center; border: 1px solid var(--n-200); border-radius: 999px; background: transparent; color: var(--ink); cursor: pointer; }
    .kt-adv-arrow:disabled { opacity: .35; cursor: default; }
    [dir="rtl"] .kt-adv-arrow svg { transform: scaleX(-1); }
    .kt-adv-total { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 12px 14px; border-radius: 12px; background: color-mix(in srgb, var(--atlas) 8%, transparent); margin-bottom: 12px; }
    .kt-adv-total span { font-size: 12.5px; font-weight: 600; color: var(--atlas); }
    .kt-adv-total b { font: 600 20px var(--sans); color: var(--ink); font-variant-numeric: tabular-nums; }
    .kt-adv-list { display: grid; gap: 8px; }
    .kt-adv-row { border: 1px solid var(--n-200); border-radius: 12px; }
    .kt-adv-row summary { display: flex; align-items: center; gap: 12px; padding: 12px 14px; cursor: pointer; list-style: none; }
    .kt-adv-row summary::-webkit-details-marker { display: none; }
    .kt-adv-row summary .n { flex: 1; min-width: 0; font: 600 13.5px var(--sans); color: var(--ink); overflow-wrap: anywhere; }
    .kt-adv-row summary .k { font-size: 12px; color: var(--n-500); }
    .kt-adv-row summary .a { font: 600 14px var(--sans); color: var(--ink); font-variant-numeric: tabular-nums; }
    .kt-adv-lines { margin: 0; padding: 0 14px 10px; list-style: none; }
    .kt-adv-lines li { display: grid; grid-template-columns: 112px minmax(0, 1fr) auto; gap: 10px; padding: 7px 0; border-top: 1px solid var(--n-100, var(--n-200)); font-size: 12.5px; }
    .kt-adv-lines li .d { color: var(--n-500); font-variant-numeric: tabular-nums; }
    .kt-adv-lines li .r { color: var(--n-700); overflow-wrap: anywhere; }
    .kt-adv-lines li .m { font-weight: 600; color: var(--ink); font-variant-numeric: tabular-nums; }
    .kt-adv-h { margin: 16px 0 4px; font: 600 12.5px var(--sans); color: var(--n-700); }
    .kt-adv-hint, .kt-adv-empty, .kt-adv-src { margin: 0 0 8px; font-size: 12px; line-height: 1.45; color: var(--n-500); }
    .kt-adv-src { margin: 12px 0 0; }
  `;
  function style() {
    if (document.getElementById('kt-adv-css')) return;
    const st = document.createElement('style');
    st.id = 'kt-adv-css';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  const linesHtml = (lines) => `<ul class="kt-adv-lines">${(lines || []).slice().reverse().map((l) => {
    /* « Avance · Nom · motif » : only the motif is worth reading here. A
       reason with no « · » is the name typed before the « À qui ? » list. */
    const reason = String(l.reason || '').split(' · ').slice(2).join(' · ');
    return `<li><span class="d">${esc(dayLabel(l.at))}</span><span class="r">${esc(reason || S().noReason)}</span><span class="m">${esc(mad(l.amountCents))}</span></li>`;
  }).join('')}</ul>`;
  const rowHtml = (name, r) => `<details class="kt-adv-row"><summary><span class="n">${esc(name)}</span><span class="k">${esc(plural(S().times, r.count || 0))}</span><span class="a">${esc(mad(r.cents))}</span></summary>${linesHtml(r.lines)}</details>`;
  const navHtml = (month) => `<div class="kt-adv-nav">
      <button type="button" class="kt-adv-arrow" data-kt-adv-go="-1" aria-label="${esc(S().prev)}">${icon('prev')}</button>
      <b>${esc(monthLabel(month))}</b>
      <button type="button" class="kt-adv-arrow" data-kt-adv-go="1" aria-label="${esc(S().next)}"${month >= thisMonth() ? ' disabled' : ''}>${icon('next')}</button>
    </div>`;

  /* ── The strip under the Team tabs ── */
  let stripSeq = 0;
  async function paintStrip(root) {
    if (!root || !root.querySelector('[data-kt-grid-host]')) return;
    const anchor = root.querySelector('.eq-filters');
    if (!anchor) return;
    let strip = root.querySelector('[data-kt-adv-strip]');
    const seq = ++stripSeq;
    let d = null;
    try { d = await load(thisMonth()); } catch (_) { d = null; }
    if (seq !== stripSeq || !d) { if (!d && strip) strip.remove(); return; }
    style();
    const t = sums(d), s = S();
    const html = `<span class="kt-adv-ic">${icon('payments', 20)}</span>
      <div class="kt-adv-txt">
        <div class="kt-adv-t">${esc(s.title)} <span>· ${esc(monthLabel(d.month))}</span></div>
        <div class="kt-adv-s">${t.cents > 0 ? esc(plural(s.people, t.people) + ' · ' + plural(s.times, t.count)) : esc(s.none)}</div>
      </div>
      ${t.cents > 0 ? `<div class="kt-adv-sum">${esc(mad(t.cents))}</div>` : ''}
      <button type="button" class="kt-adv-btn" data-kt-adv-open>${esc(s.detail)}</button>`;
    if (!root.contains(anchor)) return;
    if (!strip) {
      strip = document.createElement('div');
      strip.className = 'kt-adv-strip';
      strip.setAttribute('data-kt-adv-strip', '');
      anchor.insertAdjacentElement('afterend', strip);
    }
    strip.innerHTML = html;
  }

  /* ── The sheet: every employee, month by month ── */
  function openSheet() {
    const Kiwi = window.Kiwi;
    if (!Kiwi || typeof Kiwi.modal !== 'function') return;
    style();
    let month = thisMonth();
    const mdl = Kiwi.modal({ title: S().sheet, width: 620, body: '<div data-kt-adv-sheet></div>', foot: `<button class="kb ghost" type="button" data-dismiss>${esc(S().close)}</button>` });
    const host = mdl.el.querySelector('[data-kt-adv-sheet]');
    const draw = async () => {
      const s = S();
      host.innerHTML = navHtml(month);
      let d = null;
      try { d = await load(month); } catch (_) { host.insertAdjacentHTML('beforeend', `<p class="kt-adv-empty">${esc(s.fail)}</p>`); return; }
      if (!d) return;
      const t = sums(d);
      const members = Object.entries(d.members || {}).map(([id, r]) => ({ id, ...r })).sort((a, b) => b.cents - a.cents);
      host.insertAdjacentHTML('beforeend', `
        <div class="kt-adv-total"><span>${esc(s.total)}</span><b>${esc(mad(t.cents))}</b></div>
        ${t.cents > 0 ? '' : `<p class="kt-adv-empty">${esc(s.none)}</p>`}
        <div class="kt-adv-list">${members.map((r) => rowHtml(r.name || s.gone, r)).join('')}</div>
        ${(d.others || []).length ? `<div class="kt-adv-h">${esc(s.others)}</div><p class="kt-adv-hint">${esc(s.othersHint)}</p>
          <div class="kt-adv-list">${d.others.map((r) => rowHtml(r.name, r)).join('')}</div>` : ''}
        <p class="kt-adv-src">${esc(s.source)}</p>`);
    };
    host.addEventListener('click', (e) => {
      const go = e.target.closest('[data-kt-adv-go]');
      if (!go || go.disabled) return;
      month = shift(month, Number(go.getAttribute('data-kt-adv-go')));
      if (month > thisMonth()) month = thisMonth();
      draw();
    });
    draw();
  }

  /* ── The section in one employee's sheet ── */
  async function paintProfile(back) {
    const grid = back.querySelector('.kt-pv .kt-pv-grid');
    const id = back.querySelector('[data-action="kt-edit-member"]')?.getAttribute('data-arg');
    if (!grid || !id || grid.querySelector('[data-kt-adv-member]')) return;
    let month = thisMonth();
    const sec = document.createElement('section');
    sec.className = 'kt-pv-sec is-wide';
    sec.setAttribute('data-kt-adv-member', id);
    const draw = async () => {
      let d = null;
      try { d = await load(month); } catch (_) { d = null; }
      if (!d) { if (!sec.isConnected || !sec.innerHTML) sec.remove(); return; }
      style();
      const s = S(), r = (d.members || {})[id];
      sec.innerHTML = `<h4>${esc(s.title)}</h4>${navHtml(month)}
        ${r && r.cents > 0
          ? `<div class="kt-adv-total"><span>${esc(plural(s.times, r.count || 0))}</span><b>${esc(mad(r.cents))}</b></div>${linesHtml(r.lines)}`
          : `<p class="kt-adv-empty">${esc(s.memberNone)}</p>`}`;
      if (!sec.isConnected && grid.isConnected) {
        const notes = [...grid.children].filter((c) => c.classList.contains('is-wide')).pop();
        if (notes && notes.querySelector('.kt-pv-notes')) grid.insertBefore(sec, notes); else grid.appendChild(sec);
      }
    };
    sec.addEventListener('click', (e) => {
      const go = e.target.closest('[data-kt-adv-go]');
      if (!go || go.disabled) return;
      month = shift(month, Number(go.getAttribute('data-kt-adv-go')));
      if (month > thisMonth()) month = thisMonth();
      draw();
    });
    draw();
  }

  /* ── Wiring ── */
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-kt-adv-open]')) openSheet();
  });
  const watchRoot = () => {
    const root = document.querySelector('[data-equipe-root]');
    if (!root) return;
    new MutationObserver(() => {
      if (!root.hidden && !root.querySelector('[data-kt-adv-strip]')) paintStrip(root);
    }).observe(root, { childList: true });
    if (!root.hidden) paintStrip(root);
  };
  new MutationObserver((list) => {
    for (const rec of list) for (const n of rec.addedNodes) {
      if (n.nodeType === 1 && n.classList.contains('kiwi-backdrop') && n.querySelector('.kt-pv')) paintProfile(n);
    }
  }).observe(document.body || document.documentElement, { childList: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchRoot, { once: true }); else watchRoot();
  /* An advance given since the page opened: reread when the owner comes back. */
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    cache.clear();
    const root = document.querySelector('[data-equipe-root]');
    if (root && !root.hidden) paintStrip(root);
  });
})();
