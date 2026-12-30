/* Kiwi · « Paramètres », under the living sky. Inert unless <html data-sky>.
 *
 * Four subjects, one line each, what is set today under its name. The lines are the ones of today's page
 * (interactive/handlers.js), which still opens what each one opens. Not shown here: what changes nothing on this
 * page (a display currency nothing reads, the glass of the other look, a certificate that is a word), and the
 * morning message where the device cannot receive it. The theme is the one of this look (look.js). */
(function () {
  'use strict';
  const L = window.KiwiSkyLive, S = window.KiwiSkyDrawing; if (!L || !S) return; const { $, $$, one, icon, at } = L.api, esc = S.esc, root = document.documentElement;
  const W = {
    fr: { G: ['Votre établissement', 'À la caisse', 'Cet appareil', 'Accès et données'], look: 'Thème et couleurs', light: 'clair', dark: 'sombre', N: { 'settings-receipt': ['Reçu et mentions légales'], 'settings-methods': ['Moyens de paiement'], 'settings-lang': ['Langue'], 'nav-equipe': ['Codes de l’équipe', 'Qui ouvre la caisse, et ce que chacun peut y faire'], 'add-integration': ['Canaux de vente', 'Glovo, Yassir, votre boutique en ligne'], 'export-my-data': ['Exporter mes données', 'Ventes, articles, clients et TVA sur 12 mois'], 'settings-morning': ['Le point du matin', 'Le total d’hier, à l’ouverture'] } },
    en: { G: ['Your business', 'At the till', 'This device', 'Access and data'], look: 'Theme and colours', light: 'light', dark: 'dark', N: { 'settings-receipt': ['Receipt and legal details'], 'settings-methods': ['Payment methods'], 'settings-lang': ['Language'], 'nav-equipe': ['Team codes', 'Who opens the till, and what each may do there'], 'add-integration': ['Sales channels', 'Glovo, Yassir, your online store'], 'export-my-data': ['Export my data', 'Sales, items, customers and VAT over 12 months'], 'settings-morning': ['Morning briefing', 'Yesterday’s total, at opening time'] } },
    ar: { G: ['منشأتك', 'في الصندوق', 'هذا الجهاز', 'الوصول والبيانات'], look: 'المظهر والألوان', light: 'فاتح', dark: 'داكن', N: { 'settings-receipt': ['الوصل والبيانات القانونية'], 'settings-methods': ['وسائل الدفع'], 'settings-lang': ['اللغة'], 'nav-equipe': ['رموز الفريق', 'من يفتح الصندوق وما يمكنه فعله'], 'add-integration': ['قنوات البيع', 'Glovo وYassir ومتجرك الإلكتروني'], 'export-my-data': ['تصدير بياناتي', 'المبيعات والمنتجات والزبناء والضريبة خلال 12 شهراً'], 'settings-morning': ['ملخص الصباح', 'مجموع الأمس عند الافتتاح'] } }
  }, w = (k) => (W[root.lang] || W.fr)[k];
  const DROP = new Set(['', 'settings-currency', 'glass-level', 'settings-dark-ultra']), DEVICE = new Set(['settings-lang', 'settings-morning']), hears = () => !!(window.__kiwiHostCaps && window.__kiwiHostCaps.push);

  L.kind('.gp-settings-grid', (e) => ({ k: 'set', G: [...e.children].map((c) => $$('.kset-row', c).map((r) => { const k = r.dataset.action || '', t = $('.kset-toggle', r); return { k, g: r.dataset.arg || '', t: one('.kset-t', r), v: one('.kset-val', r), ic: icon(r), i: at(r), sw: t ? t.classList.contains('on') : null }; })) }));

  const sky = () => { const K = window.KiwiSkyLook, n = K && K.skies().find((x) => x[0] === window.KiwiSky.now()), t = w(root.dataset.lum === 'lit' ? 'dark' : 'light'); return n ? n[1] + S.CM + t : t; };
  const line = (r) => {
    const n = w('N')[r.k] || [], t = n[0] || r.t, v = n[1] || r.v, on = r.sw != null, in_ = `<i>${r.ic}</i><span><b>${S.say(t)}</b><small class="${r.k === 'settings-receipt' && /^\d/.test(v) ? 'dn' : ''}">${S.say(v)}</small></span>`;
    /* a value chosen in a short list is on the right, and the list opens from it */
    if (r.k === 'settings-lang') return `<button type="button" class="se-r" data-key="${r.k}" data-i="${r.i}"><i>${r.ic}</i><span><b>${S.say(t)}</b></span><span class="se-v" data-at>${esc(v)}${S.ic('down')}</span></button>`;
    return on ? `<button type="button" role="switch" aria-checked="${r.sw}" class="se-r" data-key="${r.k}" data-i="${r.i}">${in_}<span class="lv-sw" aria-hidden="true"><i></i></span></button>` : `<button type="button" class="se-r${r.k === 'settings-delete-account' ? ' no' : ''}" data-key="${esc([r.k, r.g, r.t].filter(Boolean).join('-'))}" ${r.k === 'look' || r.k === 'till' ? `data-st="${r.k}"` : `data-i="${r.i}"`}>${in_}${S.ic('down')}</button>`;
  };
  /* the till, and the screens that open with a code (forms-till.js) */
  const till = () => { let t = null; dispatchEvent(new CustomEvent('kiwi:till', { detail: { take: (x) => { t = x; } } })); return t; };
  L.page('settings', { compose(M) {
    const b = M.L.find((x) => x.k === 'set'); if (!b) return []; const G = [[], [], [], []], own = (r) => !DROP.has(r.k) && (r.k !== 'settings-morning' || hears());
    b.G.forEach((A, n) => A.filter(own).forEach((r) => G[DEVICE.has(r.k) ? 2 : n < 2 ? n : 3].push(r))); const t = till(); if (t) G[1].unshift({ k: 'till', t: t.name, v: t.sub, ic: t.ic }); G[2].splice(1, 0, { k: 'look', t: w('look'), v: sky(), ic: `<u style="background:${esc(window.KiwiSky.drop(window.KiwiSky.now()))}"></u>` });
    /* what closes the account comes last */ G[3].sort((x, y) => (x.k === 'settings-delete-account') - (y.k === 'settings-delete-account'));
    const part = (n) => (G[n].length ? `<section class="hc-s" data-key="g${n}"><h3>${esc(w('G')[n])}</h3><div class="se-l">${G[n].map(line).join('')}</div></section>` : '');
    return [['set', 'section', 'rs-sec se', `<div class="hc-2"><div data-key="a">${part(0)}${part(3)}</div><div data-key="b">${part(1)}${part(2)}</div></div>`]];
  } });
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('.sk-own[data-own="settings"] [data-st]'); if (!b) return; if (b.dataset.st === 'look') window.KiwiSkyLook.open(b, e); else { const t = till(); if (t) t.open(b); } });
  addEventListener('kiwi:sky', () => { const M = L.model; if (M && M.nav === 'settings') L.refresh(); });
})();
