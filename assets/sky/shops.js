/* Kiwi · the shops, under the living sky. Inert unless <html data-sky>.
 *
 * The shop's card in the menu opens on all of them: what they have taken today, together and each, and one
 * press goes from one to the other. The money is never worked out here: in the sample it is the very tickets
 * each shop's own home page adds up (demoClock.js), in a true account it is the server's report by shop
 * (/api/reports?report=sites). Not known, or not allowed: the names stand alone, without a figure. */
(function () {
  'use strict';
  const root = document.documentElement, P = window.KiwiSkyPop; if (!root.hasAttribute('data-sky') || !P) return;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], esc = P.esc, V = () => window.KiwiVenue, H = () => window.Kiwi.handlers, calm = matchMedia('(prefers-reduced-motion: reduce)');
  const W = {
    fr: { t: 'Vos établissements', one: 'Votre établissement', day: 'Ventes du jour, vos {n} établissements', cmp: 'Comparer', add: 'Ajouter un établissement', wait: 'En attente d’activation', share: '{p} % des ventes du jour' },
    en: { t: 'Your shops', one: 'Your shop', day: 'Today’s sales, your {n} shops', cmp: 'Compare', add: 'Add a shop', wait: 'Awaiting activation', share: '{p}% of today’s sales' },
    ar: { t: 'مؤسساتك', one: 'مؤسستك', day: 'مبيعات اليوم، مؤسساتك الـ{n}', cmp: 'مقارنة', add: 'إضافة مؤسسة', wait: 'في انتظار التفعيل', share: '{p}٪ من مبيعات اليوم' }
  }, w = (k, o) => Object.entries(o || {}).reduce((s, [a, b]) => s.replace('{' + a + '}', b), (W[root.lang] || W.fr)[k]);
  const I = { add: 'M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z', cmp: 'M640-160v-280h160v280H640Zm-240 0v-640h160v640H400Zm-240 0v-440h160v440H160Z', tick: 'M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z' }, icon = (k) => `<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="${I[k]}"/></svg>`, num = (n) => window.KiwiSkyHome.num(Math.round(n)), unit = () => window.KiwiSkyHome.unit();
  const real = () => { try { return window.KiwiEnv.isReal() || V().isCustom(); } catch (_) { return true; } };
  let S = null, seen = null;

  /* the same list as today's: a true account sees its own shops, an operator the client's (venues.js) */
  function list() {
    const src = $('[data-venue-dropdown]'), sep = root.lang === 'ar' ? '، ' : ', ', D = V().VENUES; return $$('.venue-row', src).map((b) => {
      const id = b.dataset.venue || '', v = D[id] || {}, slug = b.dataset.scopeSlug || (id && V().slugOf(id)) || '', full = $('.venue-row-name', b).textContent.trim(), name = v.name || full.split(' · ')[0], place = v.location || full.split(' · ')[1] || '', kind = $('.venue-row-type', b).textContent.trim().split(' · ')[0];
      return { id, slug, b, name, sub: [kind, place].filter(Boolean).join(sep), icon: ($('.venue-row-icon svg', b) || { outerHTML: '' }).outerHTML, on: b.classList.contains('active') || id && id === V().getVenue(), wait: b.classList.contains('is-pending') };
    });
  }
  /* what each has taken today: { id: money } or null */
  async function money(L) {
    if (!real()) { const C = window.KiwiDemoClock, t = Date.now(), out = {}; L.forEach((s) => { out[s.id] = C.ledger(window.KiwiDayReport.today(), s.id).reduce((n, r) => n + (r.ts <= t ? r.amount : 0), 0); }); return out; }
    const me = L.find((s) => s.on), here = me && me.slug; if (!here) return null; if (seen && seen.here === here && Date.now() - seen.at < 60000) return seen.out;
    try { const r = await fetch('/api/reports?' + new URLSearchParams({ merchant: here, report: 'sites', site: 'all', preset: 'aujourdhui' }), { credentials: 'same-origin', headers: { Accept: 'application/json' } }), d = r.ok ? await r.json() : null, out = {}; if (!d || !Array.isArray(d.rows)) return null; d.rows.forEach((x) => { const s = L.find((q) => q.slug === x.merchant); if (s && x.cur && Number.isFinite(+x.cur.net)) out[s.id || s.slug] = +x.cur.net; }); if (L.some((s) => !((s.id || s.slug) in out))) return null; seen = { here, at: Date.now(), out }; return out; } catch (_) { return null; }
  }

  function open(from, e) {
    if (S) return; const L = list(); if (!L.length) return false; const many = L.length > 1, m = S = { L, from };
    const rows = L.map((s, i) => `<button type="button" class="sh-r${s.on ? ' on' : ''}" data-n="${i}"${s.on ? ' aria-current="true"' : ''} data-r><i>${s.icon}</i><span><b>${esc(s.name)}</b><small>${esc(s.wait ? w('wait') : s.sub)}</small></span><em></em>${s.on ? icon('tick') : ''}</button>`).join('');
    const add = !!$('.venue-action[data-action="onboard"]', $('[data-venue-dropdown]')) || !real(), html = `<header>${many ? `<p class="sh-t" data-r>${esc(w('t'))}</p><p class="sh-n" data-r><b>&nbsp;</b></p><div class="sh-b" aria-hidden="true" data-r>${L.map((s, i) => `<i data-n="${i}" class="${s.on ? 'on' : ''}"></i>`).join('')}</div>` : `<h2 data-r>${esc(w('one'))}</h2>`}</header><div class="sh-l">${rows}</div>
      <footer data-r>${many ? `<button type="button" class="ns-l" data-do="cmp">${icon('cmp')}<span>${esc(w('cmp'))}</span></button>` : ''}${add ? `<button type="button" class="ns-l" data-do="add">${icon('add')}<span>${esc(w('add'))}</span></button>` : ''}</footer>`;
    const api = P.open({ from, at: e, w: 420, cls: 'sh', label: w(many ? 't' : 'one'), clear: true, html, after(el) { el.addEventListener('click', press); if (many) { ['pointerover', 'focusin'].forEach((n) => el.addEventListener(n, (q) => lit(q.target.closest('.sh-r')))); el.addEventListener('pointerleave', () => lit(null)); } }, closed() { if (S === m) S = null; } }); if (!api) { S = null; return; } m.api = api; m.el = api.el;
    if (many) money(L).then((o) => { if (S === m) fill(o); });
  }
  const lit = (r) => { if (!S || S.lit === r) return; S.lit = r; const b = $('.sh-b', S.el); b.classList.toggle('hot', !!r); $$('i', b).forEach((i) => i.classList.toggle('is', !!r && i.dataset.n === r.dataset.n)); };
  function fill(o) {
    const el = S.el, key = (s) => s.id || s.slug; if (!o) { const h = $('header', el); h.className = 'bare'; h.innerHTML = `<h2>${esc(w('t'))}</h2>`; S.api.grow(); return; }
    const v = S.L.map((s) => o[key(s)]), all = v.reduce((a, b) => a + b, 0), n = $('.sh-n b', el), G = window.gsap, quiet = calm.matches || !G; $('.sh-t', el).textContent = w('day', { n: S.L.length });
    $$('.sh-r em', el).forEach((q, i) => { q.innerHTML = `${esc(num(v[i]))}<small>${esc(unit())}</small>`; }); $$('.sh-b i', el).forEach((q, i) => { q.style.flexGrow = all > 0 ? Math.max(0, v[i]) / all : 1; }); $('.sh-n', el).insertAdjacentHTML('beforeend', `<span>${esc(unit())}</span>`); n.textContent = num(all); if (quiet) return;
    const c = { n: all * .82 }; G.to(c, { n: all, duration: 1.1, delay: .1, ease: 'expo.out', onUpdate: () => { n.textContent = num(c.n); }, onComplete: () => { n.textContent = num(all); } }); G.fromTo($$('.sh-b i', el), { scaleX: 0 }, { scaleX: 1, duration: .9, delay: .2, stagger: .08, ease: 'expo.out', clearProps: 'transform' }); G.fromTo($$('.sh-r em', el), { opacity: 0, x: root.dir === 'rtl' ? -10 : 10 }, { opacity: 1, x: 0, duration: .6, delay: .24, stagger: .06, ease: 'expo.out', clearProps: 'transform,opacity' });
  }
  function press(e) {
    const d = e.target.closest('[data-do]'), r = e.target.closest('.sh-r'), m = S; if (!m) return;
    if (d) { const k = d.dataset.do, T = window.KiwiSkyTrip; if (k === 'add') { m.api.close(() => { if (real()) H().onboard(d); else T.missing(w('add'), m.from); }); return; } m.api.melt(() => T.open('reports', { report: 'sites' }, d)); return; }
    if (!r) return; const s = m.L[+r.dataset.n]; if (s.on) { m.api.close(); return; }
    /* the tick jumps to it at once; the shop changes as the panel goes back into its card */
    const t = $('.sh-r.on>svg', m.el), was = $('.sh-r.on', m.el); if (was) was.classList.remove('on'); r.classList.add('on'); if (t) r.append(t); if (t && !calm.matches && window.gsap) window.gsap.fromTo(t, { scale: 0 }, { scale: 1, duration: .5, ease: 'back.out(2.2)' }); $$('.sh-b i', m.el).forEach((q) => q.classList.toggle('on', q.dataset.n === r.dataset.n));
    const q = r.getBoundingClientRect(), go = () => { if (!calm.matches) window.KiwiSky.ripple(e.clientX || q.left, e.clientY || q.top, 1.6); if (s.b.dataset.scopeSlug) H()['venue-scope'](s.b); else H()['venue-pick'](s.b); const n = $('.kw-menu-backdrop'); if (n && document.body.classList.contains('kw-menu-open')) n.click(); }; setTimeout(() => { m.api.close(); setTimeout(go, calm.matches ? 0 : 260); }, calm.matches ? 0 : 150);
  }

  P.door('.loc-switch', (b, e) => open(b, e));
  window.KiwiSkyShops = { open: () => open($('.loc-switch')), money, list };
})();
