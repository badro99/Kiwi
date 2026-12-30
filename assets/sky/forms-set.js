/* Kiwi · the windows of the settings, drawn for the living sky (form.js, form-kit.js): the hours of the week, the
 * discounts, the plans, the access of the accountant. Inert unless <html data-sky>. */
(function () {
  'use strict';
  const F = window.KiwiSkyForm, K = F && F.kit; if (!K) return; const { esc, ic, box, under } = F;
  const HOW = { fr: 'Touchez un chiffre, puis la place qu’il doit prendre. Touchez deux places pour les échanger.', en: 'Tap a figure, then the place it should take. Tap two places to swap them.', ar: 'اضغط على رقم ثم على المكان الذي سيأخذه. اضغط على مكانين لتبديلهما.' };
  const ticks = (L) => `<ul class="fm-tks">${L.map((t) => `<li>${ic('tick')}<span>${esc(t)}</span></li>`).join('')}</ul>`, calm = (t) => (t === t.toUpperCase() ? t.toLowerCase().replace(/(^|\s)\p{L}/gu, (m) => m.toUpperCase()) : t);
  const tr = (o) => o[document.documentElement.lang] || o.fr;
  F.kinds({
    /* a day: its name, when the door opens and closes, and the same thing drawn over twenty-four hours */
    day: (x) => box(x, 'fm-day wide' + (x.on ? ' on' : ''), `<div class="n"><b>${esc(x.label)}</b>${x.now ? `<small>${esc(x.now)}</small>` : ''}</div><div class="p">${x.on ? x.rows.map((r) => `<div class="r">${F.draw(r.from)}<span>${esc(r.to0)}</span>${F.draw(r.to)}${r.del == null ? '' : `<button type="button" class="fm-ib" data-b="${r.del}" aria-label="${esc(x.btns[r.del].as.t)}">${ic('minus')}</button>`}${r.night ? `<em>${esc(r.night)}</em>` : ''}</div>`).join('') : `<span class="no">${esc(x.shut)}</span>`}</div><button type="button" class="s" role="switch" data-b="0" aria-checked="${x.on}" aria-label="${esc(x.label)}"><i class="pp-sw"><i></i></i></button>${x.on ? `<div class="t" aria-hidden="true">${x.bars.map(([a, b]) => `<i style="inset-inline-start:${(a / 14.4).toFixed(2)}%;width:${((b - a) / 14.4).toFixed(2)}%"></i>`).join('')}</div>${x.more.length ? `<div class="m">${x.more.map((n) => `<button type="button" data-b="${n}">${esc(x.btns[n].as.t)}</button>`).join('')}</div>` : ''}` : ''}`),
    /* the plans side by side: what each costs, what each adds */
    plans: (x) => box(x, 'fm-pls wide', x.L.map((p) => `<article class="${p.now ? 'now' : p.tip ? 'adv' : ''}"><header><h3>${esc(p.t)}</h3>${p.tag ? `<em>${esc(p.tag)}</em>` : ''}</header><p class="v"><b>${esc(p.v)}</b><small>${esc(p.u)}</small></p><p class="s">${esc(p.s)}</p>${p.n == null ? '' : `<button type="button" data-b="${p.n}">${esc(x.btns[p.n].as.t)}</button>`}${ticks(p.L)}</article>`).join('')),
    /* the five figures of the home page, in their order: press one, then where it goes */
    five: (x) => box(x, 'fm-five wide' + (x.ask ? ' ask' : ''), `<ol>${x.L.map((q) => `<li class="${q.on ? 'on' : ''}${q.free ? ' free' : ''}"><button type="button" data-b="${q.b}" aria-label="${esc(x.btns[q.b].as.t)}"><i>${q.n}</i><b>${esc(q.t)}</b></button></li>`).join('')}</ol><p>${esc(x.s)}${x.no == null ? '' : ` <button type="button" data-b="${x.no}">${esc(x.btns[x.no].as.t)}</button>`}</p>`),
    tiles: (x) => box(x, 'fm-tis wide', x.opts.map((q, n) => `<button type="button" data-n="${n}" aria-pressed="${q.on}" class="${q.on ? 'on' : ''}${q.wait ? ' wait' : ''}"><span>${esc(q.t)}</span>${q.n ? `<i>${esc(q.n)}</i>` : ''}<b>${esc(q.v)}${q.u ? `<small>${esc(q.u)}</small>` : ''}</b>${q.d ? `<em>${esc(q.d)}</em>` : ''}</button>`).join(''))
  });

  /* ── the hours of the week ── */
  const min = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0); }, pick = (a, q, label) => ({ ...a.field(q), k: 'pick', label, v: q.selectedOptions[0] ? q.selectedOptions[0].textContent.trim() : '' });
  const day = (e, a) => { const n = a.$('.kh-day', e), now = a.$('.kh-today', n), sw = a.$('.kh-sw', e), P = a.$$('.kh-per[data-i]', e), name = a.tx(n, '.kh-today'), btns = [K.btn(sw, name)], rows = [], bars = [], add = (b) => { btns.push(K.btn(b, a.tx(b).replace(/^\+\s*/, '') === '×' ? b.title : a.tx(b).replace(/^\+\s*/, ''))); return btns.length - 1; };
    P.forEach((p) => { const f = a.$('[data-act=from]', p), t = a.$('[data-act=to]', p), d = a.$('[data-act=del]', p), g = a.$('.kh-night', p), sep = a.$$('.kh-sep', p).pop(), u = min(f.value), v = min(t.value); rows.push({ from: pick(a, f, `${name}, ${f.value}`), to: pick(a, t, `${name}, ${t.value}`), to0: sep ? a.tx(sep) : '', del: d ? add(d) : null, night: g ? a.tx(g) : '' }); if (v > u) bars.push([u, v]); else bars.push([u, 1440], [0, v]); });
    return { k: 'day', el: e, label: name, now: now ? a.tx(now) : '', on: P.length > 0, shut: a.$('.kh-off', e) ? a.tx(a.$('.kh-off', e)) : '', rows, bars, btns, list: rows.flatMap((r) => [r.from, r.to]), more: a.$$('.kh-add', e).map(add) }; };
  const said = (t) => t.replace(/\d{4}-\d\d-\d\d/g, (d) => F.said('day', d)).replace(/\s·\s/g, ', ');
  F.add('#kh-body', { w: 700, sky: true, sub: (d, a) => { const s = a.$('.kh-sum', d); return s ? a.tx(s) : ''; }, drop: '.kh-sum', order: (L) => { let z = L.findIndex((x) => x.el && x.el.id === 'kh-zone'); if (z < 0) return L; let n = z + 1; if (z && L[z - 1].k === 'head') z--; while (L[n] && L[n].k === 'text') n++; return [...L.slice(0, z), ...L.slice(n), ...L.slice(z, n)]; }, on: [
    ['.kh-eyebrow', (e, a) => { const n = e.nextElementSibling; return n && n.matches('.kh-row,.kh-zone') ? null : { k: 'head', el: e, t: a.tx(e) }; }], ['.kh-row', day],
    ['.kh-chips', (e, a) => ({ k: 'acts', el: e, list: a.$$('button', e).map((b) => a.press(b)) })],
    ['.kh-ex', (e, a) => ({ k: 'took', el: e, t: a.tx(a.$('.kh-ex-name', e)), s: [a.$('.kh-ex-tag', e), a.$('.kh-ex-meta', e)].map((x) => said(a.tx(x))).filter((x, i, L) => x && L[0] !== a.tx(a.$('.kh-ex-name', e)) || i).join(', '), btns: a.$$('[data-act=ex-del]', e).map((b) => K.btn(b, b.title)) })]] });
  /* a day that is not like the others */
  F.add('#kh-x-label', { w: 560, on: [
    ['.kh-chips:has([data-p])', (e, a) => { const v = a.$('#kh-x-label', e.parentElement).value; return { k: 'choice', shape: 'chips', el: e, label: '', opts: a.$$('button', e).map((b) => ({ el: b, t: a.tx(b), on: v === b.dataset.p })) }; }],
    ['.kh-chips:has([data-k])', (e, a) => ({ k: 'choice', shape: 'seg', el: e, label: '', opts: a.$$('button', e).map((b) => ({ el: b, t: a.tx(b), on: /atlas/.test(b.style.color) })) })]] });

  /* ── the discounts of the till ── */
  F.add('.dp', { w: 640, sky: true, sub: (d, a) => a.tx(a.$('.dp-lead', d)), drop: '.dp-lead', art: (d, V, a) => { const t = a.$('[data-discount-total]', d), s = a.$('[data-discount-saving]', d), o = a.$('[data-discount-was]', d); return t ? `<div class="fm-big"><b>${esc(a.tx(t))}<small>MAD</small></b><p>${s ? esc(a.tx(s).replace(/\s·\s/g, ', ')) : ''}${o && a.live(o) ? `<small><s>${esc(a.tx(o))}</s></small>` : ''}</p></div>` : ''; }, on: [
    ['.dp-hero', (e, a) => ({ k: 'choice', shape: 'seg', el: e, label: a.tx(a.$('.dp-eyebrow>span', e)), opts: a.$$('[data-discount-pick]', e).map((b) => ({ el: b, t: a.tx(b), on: b.matches('.on') })) })],
    ['.dp-head', () => null],
    ['.dp-grid', (e, a) => { const m = a.$('[data-discount-count]', e.parentElement); return { k: 'checks', shape: 'chips', el: e, label: `${a.tx(a.$('.dp-label', e.parentElement))}${m ? ', ' + a.tx(a.$('span', m)) : ''}`, opts: a.$$('.dp-tile', e).map((b) => ({ el: b, t: `${a.tx(a.$('b', b))} ${a.tx(a.$('small', b))}`, on: b.getAttribute('aria-pressed') === 'true' })) }; }],
    ['.dp-custom', (e, a) => { const q = a.$('input', e), S = a.$$('.dp-step', e), b = a.$('.dp-addbtn', e); return [{ k: 'step', el: q, label: a.tx(a.$('.dp-label', e)), unit: '%', hint: a.tx(a.$('.dp-sub', e)), btns: S.map((x) => K.btn(x, x.getAttribute('aria-label'))) }, a.press(b)]; }]] });
  F.add('[data-tps-presets]', { w: 600, main: '[data-tps-save]', base: '.kiwi-modal-foot', on: [
    ['.tps-row', (e, a) => { const [n, p] = a.$$('input', e), x = a.$('.tps-del', e); return { k: 'card', el: e, list: [{ ...a.field(n), span: 3 }, { ...a.field(p), unit: '%', span: 3 }], btns: x ? [K.btn(x, x.getAttribute('aria-label'), a.glyph(x), { no: true })] : [] }; }]] });
  F.add('[data-tps-flowform]', { w: 580 }); F.add('[data-mth]', { w: 520, main: '[data-save]' });
  F.add('[data-dark-upgrade]', { w: 520, on: [['.kiwi-modal-body>div', (e, a) => ({ k: 'own', el: e, html: ticks([...e.children].map((d) => a.tx(d)).filter(Boolean)) })]] });

  /* ── the figures of the home page ── */
  F.add('.kc.kq', { w: 860, sub: (d, a) => a.tx(a.$('[data-kp-count]', d)).replace(/\s*\/\s*/, ' / '), on: [
    ['.kq-head', (e, a) => { const btns = [], add = (b, t) => { btns.push(K.btn(b, t)); return btns.length - 1; }, L = a.$$('.kq-slot', e).map((q) => { const b = a.$('.b', q); return { n: a.tx(a.$('.n', q)), t: a.tx(a.$('.t', q)), on: q.matches('.on'), free: q.matches('.free'), b: add(b, b.getAttribute('aria-label')) }; }), h = a.$('.kq-hint span', e), c = a.$('[data-kp-cancel]', e); return { k: 'five', el: e, L, s: !c && !L.some((q) => q.free) ? HOW[document.documentElement.lang] || HOW.fr : h ? a.tx(h) : '', no: c ? add(c, a.tx(c)) : null, ask: a.$('.kq-slots', e).matches('.ask'), btns }; }],
    ['.kq-list', () => null],
    ['div:has(>.kpi-pick)', (e, a) => ({ k: 'tiles', el: e, opts: a.$$('.kpi-pick', e).filter((b) => b.dataset.kc !== 'success').map((b) => { const v = a.$('.v', b), u = v && a.$('.u', v), d = a.$('.d', b); return { el: b, t: a.tx(a.$('.l', b)), v: v ? a.tx(v, '.u') : '', u: u ? a.tx(u) : '', d: d ? a.tx(d) : '', on: b.getAttribute('aria-pressed') === 'true', wait: b.matches('.pend'), n: a.tx(a.$('.kc-badge', b)) }; }) })]] });

  /* ── the plans ── */
  F.add('.kup-grid', { w: 1120, tall: true, on: [['.kup-grid', (e, a) => { const btns = [], L = a.$$('.kup-card', e).map((c) => { const b = a.$('.kup-cta', c), v = a.$('.kup-price', c), u = v && a.$('span', v), g = a.$('.kup-badge', c); if (b && !b.disabled) btns.push(K.btn(b, a.tx(b))); return { t: calm(a.tx(a.$('.kup-name', c))), v: v ? a.tx(v, 'span') : '', u: u ? a.tx(u) : '', s: a.tx(a.$('.kup-tagline', c)), tag: g ? a.tx(g).charAt(0) + a.tx(g).slice(1).toLowerCase() : '', L: a.$$('li', c).map((x) => a.tx(x)), now: c.matches('.is-current'), tip: c.matches('.is-reco'), n: b && !b.disabled ? btns.length - 1 : null }; }); return { k: 'plans', el: e, L, btns }; }]] });

  /* ── the target of a day ── */
  F.add('[data-f=goal]', { w: 520, lead: '[data-f=goal]', drop: '.kiwi-modal-body>label', title: () => tr({ fr: 'Objectif par jour', en: 'Daily goal', ar: 'الهدف اليومي' }), ask: { fr: 'Ventes visées', en: 'Sales to reach', ar: 'المبيعات المستهدفة' }, on: [['[data-f=goal]', (e, a) => ({ ...a.field(e), k: 'field', label: tr({ fr: 'Ventes visées', en: 'Sales to reach', ar: 'المبيعات المستهدفة' }), unit: 'MAD' })]] });

  /* ── the orders that come from elsewhere ──
     Only what Kiwi can truly connect: a row of today's list without a channel behind it, and the ones said to be
     « connected » in the sample, promise what nobody does. Glovo is opened by us, with their team: it starts a
     request that is already written. In the sample nothing can be connected, and it says so. */
  const CH = {
    fr: { t: 'Canaux de vente', s: 'Les commandes prises ailleurs arrivent à la caisse, en attente. Votre équipe les accepte.', demo: 'Dans votre propre établissement, chaque canal se relie d’ici.', glovo: 'On l’active avec leur équipe. Donnez-nous le nom de votre magasin sur Glovo.', say: 'Activer Glovo. Nom du magasin sur Glovo : ', yassir: 'Par leur équipe, ou par un relais', shopify: 'Votre boutique en ligne et son stock', ozon: 'Colis, suivi et paiement à la livraison', generic: 'Votre site, un relais, un autre livreur', other: 'Un autre canal', fmt: 'Pour la personne qui fait le branchement' },
    en: { t: 'Sales channels', s: 'Orders taken elsewhere reach the till, waiting. Your team accepts them.', demo: 'In your own shop, each channel is connected from here.', glovo: 'We switch it on with their team. Give us your store name on Glovo.', say: 'Switch on Glovo. Store name on Glovo: ', yassir: 'Through their team, or a relay', shopify: 'Your online store and its stock', ozon: 'Parcels, tracking and cash on delivery', generic: 'Your website, a relay, another courier', other: 'Another channel', fmt: 'For the person who does the connection' },
    ar: { t: 'قنوات البيع', s: 'الطلبات القادمة من خارج المحل تصل إلى الصندوق في الانتظار، وفريقك يقبلها.', demo: 'في منشأتك الخاصة، تُربط كل قناة من هنا.', glovo: 'نفعّلها مع فريقهم. أعطنا اسم متجرك على Glovo.', say: 'تفعيل Glovo. اسم المتجر على Glovo: ', yassir: 'عبر فريقهم أو عبر وسيط', shopify: 'متجرك الإلكتروني ومخزونه', ozon: 'الطرود والتتبع والدفع عند التسليم', generic: 'موقعك أو وسيط أو شركة توصيل أخرى', other: 'قناة أخرى', fmt: 'للشخص الذي يقوم بالربط' }
  }, ch = (k) => (CH[document.documentElement.lang] || CH.fr)[k], LOGO = { glovo: 'glovo', yassir: 'yassir' }, sample = () => document.documentElement.classList.contains('kiwi-local-demo') && !window.KiwiEnv.isReal();
  const help = (say) => { const T = window.KiwiSkyTrip, N = window.KiwiSkyLive; N.add('account-help', () => tr({ fr: 'Centre d’aide', en: 'Help centre', ar: 'مركز المساعدة' })); T.open('account-help', { say }, document.querySelector('#sk-h1')); };
  F.add('[data-action="integration-connect"]', { w: 560, title: () => ch('t'), sub: () => ch('s'), on: [
    ['.p-hero', (e, a) => {
      const B = a.$$('button[data-action="integration-connect"][data-channel]', e.parentElement).filter((b) => b.dataset.channel), eat = ((window.KiwiVenue && window.KiwiVenue.getVenueType && window.KiwiVenue.getVenueType()) || 'restaurant') === 'restaurant', rank = eat ? ['glovo', 'yassir', 'generic', 'shopify'] : ['shopify', 'ozon', 'generic', 'glovo', 'yassir'];
      const L = B.filter((b) => rank.includes(b.dataset.channel)).sort((x, y) => rank.indexOf(x.dataset.channel) - rank.indexOf(y.dataset.channel)).map((b) => { const c = b.dataset.channel; return { el: b, t: c === 'generic' ? ch('other') : b.dataset.arg, s: ch(c), ic: LOGO[c] ? `<img src="assets/brands/delivery/${LOGO[c]}.png" alt="">` : a.mi({ shopify: 'storefront', ozon: 'local_shipping', generic: 'link' }[c]), off: sample(), ...(c === 'glovo' && !sample() ? { set: () => help(ch('say')) } : {}) }; });
      return [K.go(L, { cls: sample() ? 'ch still' : 'ch', find: false }), ...(sample() ? [{ k: 'text', el: e, t: ch('demo') }] : [])];
    }], ['.kiwi-drawer-body>*', () => null]] });
  /* one of them: what to copy, and what to do with it */
  F.add('.chl', { w: 620, title: (d, a) => a.tx(a.$('h3', d)).split(' · ').pop(), on: [
    ['.chl-once', (e, a) => ({ k: 'text', el: e, t: a.tx(e), err: true })], ['.chl-h', (e, a) => (e.nextElementSibling && e.nextElementSibling.matches('.chl-pre') ? null : { k: 'head', el: e, t: a.tx(e) })],
    ['.chl-f', (e, a) => { const v = a.$('.chl-f-v', e), b = a.$('.chl-copy', e), t = a.tx(a.$('.chl-f-l', e)); return v.localName === 'input' ? [{ ...a.field(v), label: t }, a.press(b)] : { k: 'took', el: e, label: t, t: a.tx(v), btns: [K.btn(b, a.tx(b), a.mi('content_copy'))] }; }],
    ['.chl-steps,.oz-how', (e, a) => ({ k: 'own', el: e, cls: 'fm-ol', html: `<ol>${[...e.children].map((x) => `<li>${esc(a.tx(x))}</li>`).join('')}</ol>` })],
    ['.chl-pre', (e) => ({ k: 'own', el: e, cls: 'fm-pre', html: `<details><summary>${esc(ch('fmt'))}</summary><pre dir="ltr">${esc(e.textContent)}</pre></details>` })]] });

  /* ── who may read the books, and the page of the shop in the directory ── */
  F.add('[data-acc-form]', { w: 600, main: '[data-acc-create]', on: [
    ['[data-acc-link]', (e, a) => { const u = a.$('[data-acc-url]', e), b = a.$('[data-acc-copy]', e), p = a.$('p', e); return u && u.value ? [{ k: 'took', el: e, label: a.tx(a.$('div', e)), t: u.value, btns: [K.btn(b, a.tx(b), a.mi('content_copy'))] }, { k: 'text', el: p, t: a.tx(p) }] : null; }],
    ['div:has(>[data-acc-list])', (e, a) => { const l = a.$('[data-acc-list]', e), h = a.$('div', e); return l.children.length ? [{ k: 'head', el: h, t: a.tx(h) }, ...a.walk(l)] : null; }]] });
  F.add('[data-dir-form]', { w: 640 }); F.add('[data-delete-form]', { w: 540, main: '[data-delete-submit]' }); F.add('[data-contact-go],[data-ob-create]', { w: 620 });
})();
