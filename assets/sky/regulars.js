/* Kiwi · « Vos meilleurs clients » on the home page, under the living sky (partner's film, 29 Dec 2026).
 *
 * Who spends the most, how often they come, and who has not been back for a month: that is somebody to call. The
 * names, the visits and the amounts are those of the Clients page: the same book, read by the same function
 * (assets/clients-directory.js answers « kiwi-clients-ask »), so the two never disagree. A name opens its card.
 * With nobody known yet, it says how they become known. The book is read once, when nothing else is going on, and
 * again only when it has changed. A person who has no Clients page in the menu is shown no name. */
(function () {
  'use strict';
  const root = document.documentElement; if (!root.hasAttribute('data-sky') || root.classList.contains('kiwi-native')) return;
  const W = {
    fr: { t: 'Vos meilleurs clients', all: 'Tout voir', v: '{n} visites', v1: '1 visite', d0: 'Visite aujourd’hui', d1: 'Visite hier', d: 'Visite il y a {d} jours', late: 'Rien depuis {d} jours', said: '{a} clients sur {b} étaient déjà venus', said1: '1 client sur {b} était déjà venu', none: 'Aucun client connu pour l’instant', noneS: 'À la caisse, demandez le numéro. Kiwi retient qui revient, et ce que chacun dépense.', go: 'Ouvrir les clients' },
    en: { t: 'Your best customers', all: 'See all', v: '{n} visits', v1: '1 visit', d0: 'Visited today', d1: 'Visited yesterday', d: 'Visited {d} days ago', late: 'Not seen for {d} days', said: '{a} of {b} customers had been before', said1: '1 of {b} customers had been before', none: 'No known customer yet', noneS: 'At the till, ask for the phone number. Kiwi remembers who comes back, and what each one spends.', go: 'Open customers' },
    ar: { t: 'أفضل زبنائك', all: 'عرض الكل', v: 'الزيارات: {n}', v1: 'زيارة واحدة', d0: 'زيارة اليوم', d1: 'زيارة أمس', d: 'زيارة قبل {d}', late: 'لا زيارة منذ {d}', said: '{a} من أصل {b} زبون سبق أن زاروك', said1: 'زبون واحد من أصل {b} سبق أن زارك', none: 'لا يوجد زبون معروف بعد', noneS: 'في الصندوق، اطلب رقم الهاتف. Kiwi يتذكر من يعود وكم ينفق كل واحد.', go: 'فتح صفحة العملاء' }
  };
  const lang = () => (W[root.lang] ? root.lang : 'fr'), w = (k, o = {}) => W[lang()][k].replace(/\{(\w+)\}/g, (_, n) => o[n]), D = () => window.KiwiSkyDrawing, esc = (s) => D().esc(s), num = (v) => window.KiwiSkyHome.num(Math.round(v));
  const LATE = 30, SHOWN = 5, days = (n) => (lang() !== 'ar' ? num(n) : n === 2 ? 'يومين' : n < 11 ? num(n) + ' أيام' : num(n) + ' يومًا');
  let sheet = null, kept = null, asked = false;

  /* the Clients page must be one this person has */
  const door = () => { const a = document.querySelector('.sidebar nav a[data-action="clients-directory"]'); return !!a && !a.hidden && getComputedStyle(a).display !== 'none'; };
  const face = (n) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => [...x][0].toUpperCase()).join('');
  function read() {
    asked = false; let got = null; document.dispatchEvent(new CustomEvent('kiwi-clients-ask', { detail: { take: (rows) => { got = rows; } } })); if (!got) return;
    const top = []; for (const c of got) { const v = +c.spend || 0; if (v <= 0 || top.length === SHOWN && v <= top[SHOWN - 1].v) continue; const x = { id: String(c.id), n: String(c.name || c.phone || '').trim(), v, k: +c.visits || 0, d: c.last == null ? null : +c.last }; if (!x.n) continue; const i = top.findIndex((q) => q.v < v); top.splice(i < 0 ? top.length : i, 0, x); top.length = Math.min(top.length, SHOWN); }
    kept = { of: window.KiwiSkyBooks.shop(), L: top }; if (sheet) sheet.refresh();
  }
  const soon = () => { if (asked) return; asked = true; (window.requestIdleCallback || setTimeout)(read, { timeout: 3000 }); };
  const book = () => { if (kept && kept.of !== window.KiwiSkyBooks.shop()) kept = null; if (!kept) soon(); return kept; };

  /* base: how many of today's customers had been before, as the home page counts it */
  function base(b) { if (!door()) return null; const K = book(); if (!K) return null; return K.L.length || b ? { L: K.L, a: b ? b.a : 0, b: b ? b.n : 0, d: b ? b.d : '' } : { L: [], nobody: true }; }
  function when(x) { if (x.d == null || !x.k) return ''; const t = esc(x.d > LATE ? w('late', { d: days(x.d) }) : x.d < 1 ? w('d0') : x.d < 2 ? w('d1') : w('d', { d: days(x.d) })); return x.d > LATE ? `<em class="dn">${t}</em>` : t; }
  function draw(d) {
    const said = d.b ? esc(w(d.a === 1 ? 'said1' : 'said', { a: num(d.a), b: num(d.b) })) : '', link = `<button type="button" class="ns-l" data-go="all" data-to="clients-directory">${esc(w('all'))}</button>`;
    if (!d.L.length) return `<header class="ns-h" data-r><div><h3>${esc(w('t'))}</h3>${said ? `<p>${said}</p>` : ''}</div></header><div class="ns-no" data-r><b>${esc(w('none'))}</b>${esc(w('noneS'))}<button type="button" class="ns-l" data-go="all" data-to="clients-directory">${esc(w('go'))}</button></div>`;
    return `<header class="ns-h" data-r><div><h3>${esc(w('t'))}</h3>${said ? `<p>${said}</p>` : ''}</div><nav>${link}</nav></header><div class="ns-list ns-cl">${d.L.map((x) => `<div class="ns-row" role="button" tabindex="0" data-go="all" data-to="clients-directory" data-ask="${esc(x.id)}" data-word="${esc(x.n)}" data-key="${esc(x.id)}" data-r><i class="ns-ic">${esc(face(x.n))}</i><span class="ns-m"><b>${esc(x.n)}</b><small>${when(x)}</small></span><span class="ns-e"><b><bdi dir="ltr">${esc(num(x.v))}</bdi><em>${esc(window.KiwiSkyHome.unit())}</em></b>${x.k ? `<small>${esc(w(x.k === 1 ? 'v1' : 'v', { n: num(x.k) }))}</small>` : ''}</span></div>`).join('')}</div>`;
  }
  addEventListener('kiwi:sheet', (e) => { sheet = e.detail; sheet.who({ read: base, draw }); });
  document.addEventListener('kiwi:clients-changed', () => { kept = null; soon(); }); addEventListener('kiwi:venuechange', () => { kept = null; if (sheet) sheet.refresh(); });
})();
