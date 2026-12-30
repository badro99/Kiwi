/* Kiwi · « Mon profil », under the living sky: the person, their shops, what they pay.
 * live.js reads today's page (assets/account.js); this file says how it is drawn. A shop is a card that opens.
 * In the sample, a shop's month is added up from its own tickets (demoClock.js), like its home page. */
(function () {
  'use strict';
  const L = window.KiwiSkyLive; if (!L) return; const { $, $$, T, one, own, icon, at, act } = L.api, root = document.documentElement, V = () => window.KiwiVenue;
  const W = {
    fr: { month: 'Ventes {m}', n: 'Commandes', avg: 'Panier moyen', open: 'Ouvrir la fiche', add: 'À compléter', de: (m) => (/^[aeiouâéè]/i.test(m) ? 'd’' : 'de ') + m },
    en: { month: '{m} sales', n: 'Orders', avg: 'Average basket', open: 'Open the details', add: 'To fill in', de: (m) => m },
    ar: { month: 'مبيعات {m}', n: 'الطلبات', avg: 'متوسط السلة', open: 'فتح البطاقة', add: 'للإكمال', de: (m) => m }
  }, w = (k) => (W[root.lang] || W.fr)[k], num = (n) => window.KiwiSkyHome.num(Math.round(n)), DOWN = '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M480-345 240-585l56-56 184 184 184-184 56 56-240 240Z"/></svg>';
  const sep = () => (root.lang === 'ar' ? '، ' : ', '), unit = () => window.KiwiSkyHome.unit();
  const demo = () => { const C = window.KiwiHomeChannels; return !!(C && C.demo()); }, was = new Map(); let shut = null;

  /* the month so far, from the shop's own tickets: money and how many */
  function month(id) {
    const C = window.KiwiDemoClock, D = window.KiwiDayReport; if (!demo() || !C || !D || !V().REAL_VENUES.includes(id)) return null; const day = D.today(), t = Date.now(), key = id + day + Math.floor(t / 60000); if (was.has(key)) return was.get(key);
    let n = 0, c = 0; for (let d = day; d.slice(0, 7) === day.slice(0, 7); d = D.shiftDay(d, -1)) C.ledger(d, id).forEach((r) => { if (r.ts <= t) { n += r.amount; c++; } }); if (was.size > 24) was.clear(); const o = c ? { n, c } : null; was.set(key, o); return o;
  }
  const named = () => { const D = window.KiwiDayReport.today().split('-'), m = new Intl.DateTimeFormat({ en: 'en-GB', ar: 'ar-MA' }[root.lang] || 'fr-FR', { month: 'long', timeZone: 'UTC' }).format(Date.UTC(+D[0], +D[1] - 1, 15)); return w('month').replace('{m}', w('de')(m)); };
  const face = (id) => { const v = V() && V().VENUES[id], K = window.KiwiTrades, t = v && K && K.get(v.subtype || v.type); return (t && t.icon) || ''; };

  L.kind('.acc-hero', (e) => ({ k: 'face', av: one('.acc-avatar', e), n: one('.acc-hero-name', e), r: one('.acc-hero-role', e) }));
  L.kind('.acc-grid', (e) => ({ k: 'about', L: $$('.acc-row', e).map((r) => { const l = r.children[0], b = $$('b', r).find((q) => !l.contains(q)), s = $('small', r); return { l: T(l), v: T(b), s: s ? own(s).replace(/\s*·\s*$/, '') : '', A: $$('button,a[data-action]', r).map(act), key: ($('[data-action]', r) || { dataset: {} }).dataset.action || '' }; }) }));
  L.kind('.acc-site', (e) => {
    const g = $('.acc-biz-logo img', e), m = $$('.acc-biz-meta', e).map(T), [kind, ...rest] = (m[0] || '').split(' · '), A = $$('.acc-act', e), id = A.map((b) => b.dataset.arg).find(Boolean) || '', ed = $('[data-action="account-edit-business"]', e);
    return { k: 'site', id, n: one('.acc-biz-name', e), av: one('.acc-biz-logo', e), img: g ? g.getAttribute('src') : '', b: one('.kpg-badge', e), kind, place: rest.join(sep()), say: m[1] || '', ed: ed ? act(ed) : null,
      figs: $$('.acc-stat', e).map((s) => ({ l: one('.l', s), v: own($('.v', s)), u: one('.v span', s) })), legal: $$('.acc-legal>div', e).map((q) => ({ l: one('.k', q), v: T($('.v', q)), no: !!$('.v>span:not(.kpg-ltr)', q) })).filter((q) => q.v && q.v !== '·'),
      A: A.filter((b) => b.dataset.action !== 'settings').map((b) => ({ t: one('.acc-act-t', b), s: [...$('.acc-act-v', b).childNodes].filter((c) => c.nodeType === 3).map((c) => c.data.trim()).join(''), sub: one('.acc-act-sub', b), bad: /danger|warning/.test(($('.dot', b) || { style: {} }).style.background || ''), ic: icon(b), i: at(b), off: b.disabled })) };
  });
  /* several short facts become one sentence: only the first begins with a capital */
  const low = (t) => t.split(' · ').map((x, i) => (i && /^.\p{Ll}/u.test(x) ? x[0].toLowerCase() + x.slice(1) : x)).join(' · ');
  L.kind('.acc-plan', (e) => { const p = $('.acc-plan-price', e), s = $('small', p), [n, v] = own(p).split(' · '); return { k: 'plan', l: one('.acc-plan-name', e), n, v: v || '', per: T(s), s: low(one('.acc-plan-meta', e)), A: $$('button', e).map(act) }; });

  const list = (M) => M.L.flatMap((b) => (b.k === 'card' ? b.L : [b]));
  const isOpen = (s) => !!shut && (shut.on.has(s.id || s.n) || shut.first === (s.id || s.n));
  function card(s, a) {
    const { esc, say, A, fig, plain } = a, on = isOpen(s), mo = month(s.id), F = mo ? [{ l: named(), v: num(mo.n), u: unit() }, { l: w('n'), v: num(mo.c), u: '' }, { l: w('avg'), v: num(mo.n / mo.c), u: unit() }] : demo() ? [] : s.figs, f0 = F[0], id = 'mp-' + (s.id || s.n).replace(/\W/g, '');
    return `<article class="mp-s${on ? ' on' : ''}" data-key="${esc(s.id || s.n)}"><button type="button" class="mp-h" data-shop="${esc(s.id || s.n)}" aria-expanded="${on}" aria-controls="${esc(id)}"><i>${s.img ? `<img src="${esc(s.img)}" alt="">` : face(s.id) || `<b>${esc(s.av)}</b>`}</i><span class="t"><b>${esc(s.n)}</b><small>${say([s.kind, s.place].filter(Boolean).join(sep()))}</small></span>${f0 ? `<span class="v"><b>${fig(plain(f0.v))}<em>${esc(f0.u)}</em></b><small>${say(f0.l)}</small></span>` : ''}<span class="c">${DOWN}</span></button>
      <div class="mp-b" id="${esc(id)}"><div><div class="mp-in">${s.say ? `<p class="mp-say">${say(s.say)}</p>` : ''}<dl>${F.slice(1).map((x) => `<div class="f"><dt>${say(x.l)}</dt><dd>${fig(plain(x.v))}${x.u ? `<em>${esc(x.u)}</em>` : ''}</dd></div>`).join('')}${s.legal.map((x) => `<div><dt>${say(x.l)}</dt><dd class="${x.no ? 'no' : ''}">${/^[\d\s+]+$/.test(x.v) ? `<bdi dir="ltr">${esc(x.v)}</bdi>` : say(x.v)}</dd></div>`).join('')}</dl>
      <div class="mp-a">${s.A.map((x) => `<button type="button" data-i="${x.i}"${x.off ? ' disabled' : ''}>${x.ic}<span><b>${say(x.t)}</b><small class="${x.bad ? 'dn' : ''}">${say(x.s)}</small>${x.sub ? `<small>${say(x.sub)}</small>` : ''}</span></button>`).join('')}${s.ed ? A(s.ed) : ''}</div></div></div></div></article>`;
  }
  /* what they pay, on a piece of their own sky */
  function plan(p, more, a) { const { esc, say, A } = a; return ['plan', 'section', 'mp-plan', `<div style="background:${esc(window.KiwiSky.paint(window.KiwiSky.now()))}"><p>${say(p.l)}</p><h3>Kiwi ${esc(p.n.replace(/^Kiwi\s+/i, ''))}</h3>${p.v ? `<p class="v"><b>${a.fig(a.plain(p.v.replace(/\s*(MAD|DH)$/, '')))}</b><span>${esc((/(MAD|DH)$/.exec(p.v) || [''])[0])}${esc(p.per)}</span></p>` : ''}<p>${say(p.s)}</p><nav>${p.A.map((x, n) => A({ ...x, k: !n })).join('')}${more.map((x) => A({ ...x, k: 0, bad: 0 }, ' q')).join('')}</nav></div>`]; }
  L.page('account-profile', {
    compose(M, a) {
      const { esc, say, A } = a, O = [], all = list(M), f = all.find((b) => b.k === 'face'), i = all.find((b) => b.k === 'about'), S = all.filter((b) => b.k === 'site'), p = all.find((b) => b.k === 'plan'), css = window.KiwiSky.paint(window.KiwiSky.now()), used = new Set(['face', 'about', 'site', 'plan']);
      if (shut === null && S.length) { const now = V() && V().getVenue(); shut = { on: new Set(), first: (S.find((s) => s.id === now) || S[0]).id || S[0].n }; }
      if (f) O.push(['who', 'section', 'mp-who', `<i class="mp-d" style="background:${esc(css)}" aria-hidden="true"><b>${esc(f.av)}</b></i><div>${/^[·\s]*$/.test(f.n) ? '' : `<h3>${esc(f.n)}</h3>`}<p>${say(f.r)}</p>${i ? `<dl>${i.L.filter((r) => r.v !== f.n && !(demo() && !r.A.length && /\d{1,2}:\d{2}/.test(r.v))).map((r) => `<div><dt>${say(r.l)}</dt><dd>${/^[·\s]+$/.test(r.v) ? `<b class="no">${w('add')}</b>` : r.v ? `<b>${/^[\d\s+]+$/.test(r.v) || r.v.includes('@') ? `<bdi dir="ltr">${esc(r.v)}</bdi>` : say(r.v)}</b>` : ''}${r.s ? `<small>${say(r.s)}</small>` : ''}${r.A.map((x) => A({ ...x, k: 0 })).join('')}</dd></div>`).join('')}</dl>` : ''}</div>`]);
      M.L.forEach((b) => {
        const has = b.k === 'card' ? b.L : [b]; if (has.some((x) => x.k === 'site')) { O.push(['shops', 'section', 'rs-sec mp-shops', `${a.h3({ t: b.t })}${S.map((s) => card(s, a)).join('')}`]); return; }
        if (has.some((x) => x.k === 'plan')) { const more = has.filter((x) => x.k === 'acts').flatMap((x) => x.L); O.push(plan(p, more, a)); return; }
        if (!has.every((x) => used.has(x.k))) O.push(a.sec(b));
      }); return O;
    },
    after(box) { if (box._mp) return; box._mp = true; box.addEventListener('click', (e) => { const b = e.target.closest('[data-shop]'); if (!b) return; const k = b.dataset.shop, on = b.getAttribute('aria-expanded') !== 'true'; if (shut.first === k) shut.first = ''; if (on) shut.on.add(k); else shut.on.delete(k); b.setAttribute('aria-expanded', on); b.closest('.mp-s').classList.toggle('on', on); }); },
    leave() { shut = null; }
  });
  /* « Mon Kiwi »: the plan first. The sample has no books on this device: what it cannot count is not shown as 0,
     and its functions are not called unused while its own pages show them at work */
  L.kind('.kpg-card:has(.acc-plan-badge)', (e) => ({ k: 'plan', l: one('h2', e), n: one('.acc-plan-badge', e), v: '', per: '', s: low(one('.acc-status-line', e)), A: [] }));
  /* a contract without its dates yet: what is missing is the sentence, not how it would have been worked out */
  L.kind('.kap-sched-empty', (e) => ({ k: 'nosched', t: T(e) }));
  /* the top of the menu says whether the shop's till answers: this page looked at the browser it is open in, and said « no till » under it */
  const till = (M) => { const c = $('#kcl-chip'); if (!c || c.dataset.state !== 'on') return; M.L.flatMap((b) => b.L || []).filter((x) => x && x.k === 'table').flatMap((x) => x.rows).filter((r) => /^(Caisse|Till|الصندوق)$/.test(r.cells[0].v)).forEach((r) => { const z = r.cells[r.cells.length - 1]; if (z.b.length) z.b = [{ t: T($('.kcl-t', c)), c: 'good' }]; }); };
  L.page('account-billing', { compose(M, a) {
    { const i = M.L.findIndex((b) => b.k === 'nosched'); if (i > 0) { M.L[i - 1].t = M.L[i].t; M.L.splice(i, 1); } } till(M);
    const p = M.L.find((b) => b.k === 'plan'), rest = M.L.filter((b) => b !== p), O = []; if (p) O.push(plan(p, [], a)); const F = M.hero ? M.hero.L.filter((f) => !demo() || a.plain(f.v) !== '0') : [];
    if (F.length) O.push(['figs', 'section', 'mp-figs', `<div class="rp-figs lv-figs">${F.map(a.figure).join('')}</div>`]); rest.forEach((b, i) => { if (!(demo() && rest.length === 3 && i === 1)) O.push(a.sec(b)); }); return O;
  } });
  addEventListener('kiwi:sky', () => { const M = L.model; if (M && /^account-(profile|billing)$/.test(M.nav)) L.refresh(); });
})();
