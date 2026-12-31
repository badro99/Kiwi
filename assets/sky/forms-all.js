/* Kiwi · the windows every shop has, drawn for the living sky (form.js): an amount taken from the dashboard, the keys that
   save a trip to the mouse, who an invoice is for. And what the device has to say about itself (offline, being sent, about
   to lock), said in one place and in one voice. Inert unless <html data-sky>. */
(function () {
  'use strict';
  const F = window.KiwiSkyForm, D = document, root = D.documentElement; if (!F) return; const esc = F.esc;
  const W = {
    fr: { xml: 'Fichier XML', xmlS: 'Le format de la facture électronique', keys: 'Raccourcis clavier', find: 'Rechercher', ai: 'Demander à Kiwi', sale: 'Encaisser un montant', exp: 'Générer le rapport', out: 'Fermer', help: 'Revoir cette liste', go: 'Aller à une page', then: 'puis', type: 'Vous pouvez aussi le taper au clavier' },
    en: { xml: 'XML file', xmlS: 'The format of electronic invoicing', keys: 'Keyboard shortcuts', find: 'Search', ai: 'Ask Kiwi', sale: 'Take an amount', exp: 'Generate the report', out: 'Close', help: 'See this list again', go: 'Go to a page', then: 'then', type: 'You can type it on the keyboard too' },
    ar: { xml: 'ملف XML', xmlS: 'صيغة الفوترة الإلكترونية', keys: 'اختصارات لوحة المفاتيح', find: 'بحث', ai: 'اسأل Kiwi', sale: 'تحصيل مبلغ', exp: 'إنشاء التقرير', out: 'إغلاق', help: 'عرض هذه القائمة', go: 'الانتقال إلى صفحة', then: 'ثم', type: 'يمكنك أيضًا كتابته بلوحة المفاتيح' }
  }, w = (k) => (W[root.lang] || W.fr)[k];

  /* ── an amount, taken here ── */
  /* what is typed so far, as today's window holds it: « 1250,5 » */
  const typed = (d) => { const e = d.querySelector('[data-amt]'); return e ? [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('').trim() : '0'; };
  const read = (t) => { const [n, c] = t.split(','); return n.replace(/\B(?=(\d{3})+$)/g, '\u202f') + (c == null ? '' : ',' + c); };
  /* seven figures and two decimals: no till takes more, and the line stays whole */
  const fits = (t, k) => (k === '⌫' ? t !== '0' : k === ',' ? !t.includes(',') && t !== '0' : t.includes(',') ? t.split(',')[1].length < 2 : t === '0' ? k !== '0' : t.length < 7);
  const hit = (d, k) => { const b = d.querySelector(`[data-key="${k}"]`); if (b && fits(typed(d), k)) b.click(); };
  F.add('[data-amt]', { w: 430, tag: false, base: '.none', sub: false, live(host, d) {
    const t = read(typed(d)), b = host.querySelector('.am'); if (!b || b.dataset.t === t) return; const was = b.dataset.t || '', more = t.length > was.length && was !== ''; b.dataset.t = t; b.classList.toggle('no', t === '0'); b.style.setProperty('--n', Math.max(6, t.length));
    b.innerHTML = [...t].map((c, i) => `<span${more && i === t.length - 1 ? ' class="in"' : ''}>${esc(c)}</span>`).join(''); host.querySelectorAll('.fm-pays button').forEach((x) => { x.disabled = !(parseFloat(t.replace(/\s/g, '').replace(',', '.')) > 0); });
  }, on: [
    ['div:has(>[data-amt])', (e) => ({ k: 'own', id: 'amt', el: e, cls: 'wide fm-amt', html: '<p dir="ltr"><b class="am"></b><small>MAD</small></p>' })],
    ['div:has(>[data-key])', (e, a) => { const K = a.$$('[data-key]', e), d = e.closest('.kiwi-backdrop'), of = (k) => { const b = D.createElement('button'); b.onclick = () => hit(d, k.dataset.key); return b; }; return { k: 'own', id: 'pad', el: e, cls: 'wide fm-pad', btns: K.map(of), html: K.map((k, n) => `<button type="button" data-b="${n}"${k.dataset.key === '⌫' ? ` class="o" aria-label="${esc(k.dataset.key)}">${a.mi('backspace')}` : `>${esc(k.dataset.key)}`}</button>`).join('') }; }],
    ['div:has(>[data-method=cash])', (e, a) => { const P = a.$$('[data-method]', e); return { k: 'own', id: 'pays', el: e, cls: 'wide fm-pays', btns: P, html: P.map((p, n) => `<button type="button" data-b="${n}" disabled>${a.mi({ cash: 'payments', card: 'credit_card' }[p.dataset.method] || 'account_balance')}<span>${esc(a.tx(p))}</span></button>`).join('') }; }]] });
  addEventListener('keydown', (e) => { const p = D.querySelector('.pp.fm:not([inert]) .fm-pad'), d = p && D.querySelector('.kiwi-backdrop:has([data-amt])'); if (!d || e.metaKey || e.ctrlKey || e.altKey) return; const k = e.key === 'Backspace' ? '⌫' : e.key === '.' ? ',' : e.key; if (!/^[\d,⌫]$/.test(k)) return; e.preventDefault(); e.stopPropagation(); hit(d, k); const n = [...d.querySelectorAll('[data-key]')].findIndex((q) => q.dataset.key === k), b = p.querySelector(`[data-b="${n}"]`); if (b) { b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 130); } }, true);

  /* ── what the till sent and the server would not take: the owner says what really happened ── */
  /* the staff entrance: a Kiwi logo held down, and the code of the operator console. It keeps the doorman's words */
  const DOOR = { en: ['Who goes there?', 'For the Kiwi team only', 'Enter', 'Welcome in.', 'That code does not open this door.', 'A little short, that code.', 'The door does not answer from here.'], ar: ['من هناك؟', 'خاص بفريق Kiwi', 'دخول', 'مرحبًا بك.', 'هذا الرمز لا يفتح الباب.', 'هذا الرمز قصير.', 'الباب لا يستجيب من هنا.'] }, said = (i, t) => (DOOR[document.documentElement.lang] ? DOOR[document.documentElement.lang][i] : t);
  F.add('.kop-card', { w: 460, sky: true, base: '.kop-row', main: '.kop-go', drop: '.kop-lock,.kop-eyebrow,.kop-title,.kop-sub', lead: '.kop-field input', ask: { fr: 'Votre code', en: 'Your code', ar: 'رمزك' }, title: (d, a) => said(0, a.tx(a.$('.kop-title', d))), sub: (d, a) => said(1, a.tx(a.$('.kop-sub', d))), on: [
    ['.kop-field', (e, a) => ({ ...a.field(a.$('input', e)), type: 'password' })],
    ['.kop-go', (e, a) => ({ ...a.press(e), t: said(2, a.tx(e)) })], ['.kop-cancel', () => null],
    ['.kop-msg', (e, a) => { const t = a.tx(e), bad = e.matches('.is-bad'); return t ? { k: 'text', el: e, near: true, err: bad || undefined, t: said(!bad ? 3 : /court/.test(t) ? 5 : /porte ne répond/.test(t) ? 6 : 4, t) } : null; }]] });
  F.add('[data-quarantine-list]', { w: 560, base: '.none', main: '.none', on: [
    /* the list keeps itself up to date: the button is only for when it could not */
    ['[data-quarantine-list]>button', (e, a) => (a.$('[role=status]', e.parentElement) ? undefined : null)],
    ['li', (e, a) => {
      const D1 = window.KiwiSkyDrawing, [kind, sum] = a.tx(a.$('strong', e)).split(' · '), P = a.$$('p', e).map((p) => a.tx(p)), B = a.$$('button', e), R = a.tx(a.$('small', e)).split(' · '), pair = [];
      const low = (t) => (/^.\p{Ll}/u.test(t) ? t[0].toLowerCase() + t.slice(1) : t); for (let i = 0; i < R.length; i += 2) pair.push([i ? low(R[i]) : R[i], R[i + 1]].filter(Boolean).join('\u00a0'));
      const when = P[0].split(' · '), facts = [when[0], low(when[1] || '')].filter(Boolean).join(D1.CM);
      return { k: 'own', el: e, /* by its own number: a sale and its refund carry the same receipt */ id: 'op-' + e.dataset.op, cls: 'wide fm-op', btns: B, html: `<header><h4>${esc(kind)}</h4><b><bdi>${esc(D1.plain(sum || ''))}</bdi></b></header><p>${D1.say(facts)}</p><p>${D1.say(pair.join(D1.CM))}</p>${P.slice(1).map((t) => `<p class="y">${D1.say(t)}</p>`).join('')}<footer>${B.map((b, n) => `<button type="button" class="ns-l${n ? '' : ' k'}" data-b="${n}"${b.disabled ? ' disabled' : ''}>${esc(a.tx(b))}</button>`).join('')}</footer>` };
    }]] });

  /* ── the keys: only those that answer here, and pages by the name the menu gives them ── */
  const GO = { a: 'accueil', t: 'transactions', r: 'reports', c: 'clients-directory', e: 'equipe', s: 'stock', m: 'menu', b: 'reservations', d: 'expenses', p: 'payroll', o: 'promos' };
  const key = (t) => `<span class="ky">${esc(t)}</span>`, line = (t, K) => `<li><span>${esc(t)}</span><span class="kk" dir="ltr">${K}</span></li>`;
  F.add('.kb-overlay-backdrop', { w: 620, tag: false, sub: false, base: '.none', title: (d) => { d.__kiwiClose = () => d.click(); return w('keys'); }, on: [
    ['.kb-head', () => null],
    ['.kb-list', (e, a) => {
      const cmd = /mac|iphone|ipad/i.test(navigator.platform || '') ? '⌘' : 'Ctrl', link = (n) => [...D.querySelectorAll(`.sidebar nav a[data-nav="${n}"],.sidebar nav a[data-action="${n}"]`)].find((x) => x.offsetParent);
      const go = Object.keys(GO).filter((k) => link(GO[k])).map((k) => { const l = link(GO[k]), n = l.querySelector('.sk-name') || [...l.querySelectorAll('span')].find((x) => x.textContent.trim() && !x.matches('.count,.tag,.k,.badge')) || l; return line(n.textContent.trim(), key('G') + `<small>${esc(w('then'))}</small>` + key(k.toUpperCase())); });
      return [{ k: 'own', id: 'main', el: e, cls: 'wide fm-hot', html: `<ul>${line(w('find'), key(cmd) + key('K'))}${line(w('sale'), key('N'))}${line(w('exp'), key('E'))}${line(w('help'), key('?'))}${line(w('out'), key('Esc'))}</ul>` },
        ...(go.length ? [{ k: 'own', id: 'go', el: a.$('.kb-goto', e) || e.firstElementChild, cls: 'wide fm-hot', html: `<h4>${esc(w('go'))}</h4><ul>${go.join('')}</ul>` }] : [])];
    }]] });

  /* ── who an invoice is for ── */
  F.add('[data-inv-cust-name]', { w: 520, tag: false, base: 'div:has(>[data-inv-cust-skip])', main: '[data-inv-cust-confirm]', face: () => F.mi('receipt_long'), sub: (d, a) => a.tx(a.$('h3+p', d)), on: [
    ['h3,h3+p', () => null], ['div:has(>[data-inv-cust-name])', (e, a) => ({ ...a.field(a.$('input', e)), wide: true })], ['[data-inv-ice-error]', (e, a) => ({ k: 'text', el: e, t: a.tx(e), err: true })]] });

  /* the invoice itself, when the browser would not open it beside: the same page, on the sheet */
  /* a legal paper: its words and its currency are its own, whatever the language around it. Its whole height, down to the total: the foot of the sheet follows the last line instead of covering it, and on a phone each amount stays on one line */
  const PAPER = '<style>html{overflow:hidden}body{padding:0 0 12px!important}.footer{position:static!important;margin-top:26px}.footer-legal{max-width:none!important;white-space:normal!important}em,i{font-style:normal}td.r{white-space:nowrap}html.dk body{padding:24px 22px 20px!important}@media(max-width:560px){.brand-wrap{max-width:46%!important}.parties{gap:18px!important}th,td{padding-inline:4px!important}th{font-size:10px!important;letter-spacing:0!important}th:first-child,td:first-child{width:auto!important;padding-inline-start:0!important}th.r{width:1%!important}th:last-child,td:last-child{padding-inline-end:0!important}.totals-wrap{flex-direction:column-reverse;gap:16px}.totals{width:100%!important}.payment-info{max-width:none!important}}</style>';
  const fit = (f) => { const d = f.contentDocument, r = d && d.documentElement; if (!r || !d.body) return; r.classList.toggle('dk', root.dataset.theme === 'dark'); f.style.height = `${Math.ceil(d.body.getBoundingClientRect().height)}px`; f.classList.add('up'); window.KiwiSkyPop.grow(); };
  D.addEventListener('load', (e) => { if (e.target.matches && e.target.matches('.fm-doc iframe')) fit(e.target); }, true); addEventListener('resize', () => D.querySelectorAll('.fm-doc iframe').forEach(fit), { passive: true });
  F.add('.kiwi-invoice-preview', { w: 860, tag: false, sub: false, base: '.none', main: 'button', title: (d, a) => a.tx(a.$('strong', d)), order: (L) => [...L.filter((x) => x.id === 'doc'), ...L.filter((x) => x.id !== 'doc')], on: [
    ['iframe', (e) => ({ k: 'own', id: 'doc', el: e, cls: 'wide fm-doc', html: `<iframe title="${esc(e.title)}" sandbox="${esc(e.getAttribute('sandbox') || '')}" srcdoc="${window.KiwiSkyPop.esc(e.srcdoc.replace('</head>', PAPER + '</head>'))}"></iframe>` })],
    /* the invoice of a sale, opened from « Facturation »: its electronic file is taken here, where one reads it */
    ['.kiwi-invoice-preview>div', (e, a) => { const no = a.tx(a.$('strong', e)), x = [...document.querySelectorAll('.inv-overlay [data-inv-act="ubl-sale"]')].find((b) => b.dataset.id === no); return [x ? { k: 'go', id: 'xml', el: x, opts: [{ el: x, t: w('xml'), s: w('xmlS'), ic: F.mi('download'), now: true }] } : null, a.press(a.$('button', e))]; }]] });

  /* ── what the device says about itself ──
     Today's bars come one by one, each with its own colours, over whatever is there. They are gathered at the foot of the
     screen; the elements stay the ones their owners keep, so they still leave when it is over */
  const SAYS = '#kiwi-offline,#kiwi-unsaved,#kiwi-unkept,#menu-publish-pending,[data-kiwi-idle-warn],.px-note'; let box = null;
  function note(n) {
    if (n.nodeType !== 1 || n.parentElement !== D.body || !n.matches(SAYS) || !root.hasAttribute('data-sky')) return; if (!box || !box.isConnected) { box = D.createElement('div'); box.className = 'sk-notes'; box.setAttribute('data-sk-ok', ''); D.body.append(box); }
    for (const e of [n, ...n.querySelectorAll('[style]')]) e.removeAttribute('style'); if (!n.childElementCount) n.textContent = n.textContent.replace(/\s·\s/g, root.lang === 'ar' ? '، ' : ', '); box.append(n);
  }
  const start = () => { D.querySelectorAll(SAYS).forEach(note); new MutationObserver((L) => { for (const m of L) m.addedNodes.forEach(note); }).observe(D.body, { childList: true }); };
  if (D.body) start(); else addEventListener('DOMContentLoaded', start, { once: true });
})();
