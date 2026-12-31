/* Kiwi · the windows of the menu, of the shop and of its settings, drawn for the living sky (form.js, form-kit.js).
 * Inert unless <html data-sky>. */
(function () {
  'use strict';
  const F = window.KiwiSkyForm, K = F && F.kit; if (!K) return; const { esc } = F;
  const num = (t) => parseFloat(String(t).replace(/[\s\u202f\u00a0]/g, '').replace(',', '.')) || 0;

  /* ── the menu ── */
  F.add('.rmw-views', { w: 620, on: [['.rmw-views', (e, a) => { const I = ['restaurant', 'translate', 'soup_kitchen', 'menu_book', 'nutrition', 'percent', 'block', 'nfc', 'two_wheeler']; return K.go(a.$$('[data-pick]', e).map((b) => ({ el: b, t: a.tx(b), on: b.getAttribute('aria-current') === 'page', ic: a.mi(I[+b.dataset.pick] || 'menu_book') })), { grid: true, find: false }); }]] });
  F.add('[data-kms-stage]', { w: 560, stay: '[data-kms-stage] *', on: [
    ['[data-kms-drop]', (e, a) => ({ k: 'drop', el: e, ic: a.mi('document_scanner'), t: a.tx(a.$('.st-dropzone-t', e)), s: a.tx(a.$('.st-dropzone-s', e)), btns: a.$$('button', e).filter(a.live).map((b) => K.btn(b, a.tx(b), b.matches('[data-kms-cam]') ? a.mi('photo_camera') : a.mi('attach_file'))) })],
    ['.kms-or', () => null],
    ['.kms-url', (e, a) => { const q = a.$('input', e), b = a.$('button', e); return { k: 'set', el: e, cols: 'minmax(0,1fr) auto', list: [{ k: 'field', el: q, type: 'url', label: q.getAttribute('aria-label') || '' }, { ...a.press(b), k: 'act' }] }; }]] });
  F.add('[data-kci-body]', { w: 580, on: [
    ['[data-kci-drop]', (e, a) => ({ k: 'drop', el: e, ic: a.mi('upload'), t: a.tx(a.$('h4', e)), s: '', btns: [] })],
    ['.kci-hint', (e, a) => [{ k: 'text', el: e, t: a.tx(e, 'button') }, ...a.$$('button', e).map((b) => ({ ...a.press(b), ic: a.mi('download') }))]]] });
  F.add('#rmw-section-name', { w: 520, lead: '#rmw-section-name', ask: { fr: 'Nom de la section', en: 'Section name', ar: 'اسم القسم' } });
  /* a group of options: its choices, one line each */
  /* the picture of a choice, on the kitchen's screen */
  F.add('.rmw-emoji-pop', { w: 680, hold: true, title: (d) => d.getAttribute('aria-label') || '', on: [['[data-emoji]', (e, a) => { const B = a.$$('[data-emoji]', e.parentElement); return e !== B[0] ? null : { k: 'choice', shape: 'chips', cls: 'emo', el: e, label: '', opts: B.map((b) => ({ el: b, t: a.tx(b), on: false })) }; }]] });
  F.add('.rmw-og', { w: 680, lead: '[data-name]', ask: { fr: 'Nom du groupe', en: 'Group name', ar: 'اسم المجموعة' }, on: [
    ['.rmw-og-cols', () => null], ['.rmw-og-hint', () => null],
    ['.rmw-og-row', (e, a) => { const n = a.$('[data-choice-name]', e), p = a.$('[data-choice-price]', e), m = a.$('[data-emoji-btn]', e), many = e.parentElement.children.length > 1; return { k: 'set', el: e, list: [{ k: 'field', el: n, type: 'text', label: n.getAttribute('aria-label') }, { k: 'field', el: p, type: 'number', label: p.getAttribute('aria-label'), unit: 'MAD' }], pre: m ? 1 : 0, cols: 'auto minmax(0,1fr) 158px auto', btns: [m && K.btn(m, m.getAttribute('aria-label'), m.dataset.value ? `<span>${a.esc(m.dataset.value)}</span>` : a.mi('add')), ...(many ? a.$$('.rmw-rx-del', e).filter(a.live).map((b) => K.btn(b, b.getAttribute('aria-label'), a.glyph(b), { off: b.disabled })) : [])].filter(Boolean) }; }]] });

  /* ── the shop ── */
  F.add('[data-f=venueName]', { w: 560 });
  /* a booking: who comes, how many, when; then what may be done with it */
  F.add('[data-kr-form]', { w: 640, main: '.kr-btn.primary', lead: '[name=name]', ask: { fr: 'À quel nom ?', en: 'In whose name?', ar: 'باسم من؟' }, on: [
    /* a table, a chair, a room: « where » */ ['.kr-field:has(>[name=resourceId])', (e, a) => ({ ...a.field(a.$('select', e)), label: { en: 'Where', ar: 'أين' }[document.documentElement.lang] || 'Où' })],
    ['.kr-lifecycle', (e, a) => K.go(a.$$('button', e).map((b) => ({ el: b, t: a.tx(b), no: b.dataset.krStatus === 'cancelled', ic: a.mi({ confirmed: 'check', checked_in: 'person', completed: 'done_all', no_show: 'event_busy', cancelled: 'close' }[b.dataset.krStatus] || 'check') })), { grid: true, find: false })]] });
  /* what was paid ahead: how much, how, and who wrote it down */
  const up = (t) => t.charAt(0).toUpperCase() + t.slice(1), told = (e, v) => { e.value = v; for (const n of ['input', 'change']) e.dispatchEvent(new Event(n, { bubbles: true })); };
  F.add('[data-deposit-form]:has([name=amount])', { w: 540, main: '.kr-btn.primary', lead: '[name=amount]', on: [
    ['.kr-field:has(>[name=amount])', (e, a) => ({ ...a.field(a.$('input', e)), label: a.tx(a.$('span', e)).replace(/ (en|in|ب)\s?(MAD|الدرهم|درهم)$/, '').replace(/ بالدرهم$/, ''), unit: 'MAD' })],
    ['.kr-field:has(>[name=method])', (e, a) => { const q = a.$('select', e); return { k: 'choice', shape: 'chips', el: q, label: a.tx(a.$('span', e)), opts: [...q.options].map((o) => ({ t: up(o.textContent), on: o.selected, set: () => told(q, o.value) })) }; }]] });
  /* from how many guests a booking is confirmed by message */
  const MANY = { fr: ['Grandes tables', 'À partir de ce nombre, Kiwi vous propose un message WhatsApp pour confirmer la réservation. Laissez vide pour ne plus le proposer.', 'personnes'], en: ['Large tables', 'From this number on, Kiwi offers a WhatsApp message to confirm the booking. Leave it empty to stop.', 'guests'], ar: ['الطاولات الكبيرة', 'ابتداءً من هذا العدد، يقترح Kiwi رسالة واتساب لتأكيد الحجز. اتركه فارغًا لإيقاف ذلك.', 'أشخاص'] }, many = (n) => (MANY[document.documentElement.lang] || MANY.fr)[n];
  F.add('[data-deposit-form]:has([name=threshold])', { w: 480, main: '.kr-btn.primary', title: () => many(0), sub: () => many(1), on: [
    ['.kr-field:has(>[name=threshold])', (e, a) => { const q = a.$('input', e), b = (d) => { const x = document.createElement('button'); x.onclick = () => told(q, Math.max(1, Math.min(999, (+q.value || 0) + d))); return x; }; return { k: 'step', el: q, label: '', unit: many(2), btns: [b(-1), b(1)] }; }]] });
  /* the link customers book on: the square to print, the link to send, the button for one's own site */
  F.add('.kr-share', { w: 640, base: '.none', main: '.kr-btn.primary', on: [
    ['.kr-share', (e, a) => {
      const u = a.$('.kr-share-url', e), q = a.$('[data-bs-qr] svg', e), go = a.$('.kr-btn.primary', e), c = a.$('[data-bs-copy],[data-kr-copy]', e), wa = a.$('[data-bs-wa]', e), save = a.$('[data-bs-qrsave]', e), code = a.$('[data-bs-snippet]', e), B = [[c, 'content_copy'], [wa, 'chat'], [save, 'download']].filter((x) => x[0]), hint = save && a.tx(save.previousElementSibling);
      return [{ k: 'own', el: e, cls: 'wide fm-cod fm-inv' + (q ? '' : ' alone'), btns: B.map((x) => x[0]), html: `${q ? `<div class="q">${q.outerHTML.replace(/#F7F5F0/gi, 'transparent')}</div>` : ''}<div class="t"><p class="u" dir="ltr">${esc(a.tx(u).replace(/^https?:\/\//, ''))}</p>${hint ? `<small class="h">${esc(hint)}</small>` : ''}<p class="bs">${B.map(([b, i], n) => `<button type="button" data-b="${n}">${a.mi(i)}${esc(a.tx(b))}</button>`).join('')}</p></div>` },
        code && { k: 'own', el: code, cls: 'wide fm-pre', btns: [a.$('[data-bs-sitecopy]', e)], html: `<details><summary><b>${esc(a.tx(code.parentElement.children[0]))}</b>${a.ic('down')}</summary><p>${esc(a.tx(code.parentElement.children[1]))}</p><pre dir="ltr">${esc(code.value)}</pre><button type="button" data-b="0">${a.mi('content_copy')}${esc(a.tx(a.$('[data-bs-sitecopy]', e)))}</button></details>` }, a.press(go)].filter(Boolean);
    }]] });
  /* the bookings: the rules, then what can be booked, one line each: a room of twenty-four tables is not
     twenty-four forms. A line opens where it stands, several may stay open, and one just added is open already.
     A base to start from is offered whole to a shop that has nothing yet, and behind one line to the others */
  const BK = {
    fr: { tpl: 'Partir d’un modèle', conf: 'Confirmation', now: 'Immédiate', ask: 'Après votre accord', min: 'min', room: 'Tables', add: 'Ajouter une table', newS: 'Nouveau service', newT: 'Nouvelle table', newR: 'À nommer', off: 'masqué en ligne', dep: 'acompte {n}', many: '{n} à la fois', more: 'Voir les {n} autres', seat: (n) => (n > 1 ? `${n} places` : '1 place') },
    en: { tpl: 'Start from a template', conf: 'Confirmation', now: 'Instant', ask: 'Once you agree', min: 'min', room: 'Tables', add: 'Add a table', newS: 'New service', newT: 'New table', newR: 'To be named', off: 'hidden online', dep: 'deposit {n}', many: '{n} at a time', more: 'See the {n} others', seat: (n) => (n > 1 ? `${n} seats` : '1 seat') },
    ar: { tpl: 'ابدأ من نموذج', conf: 'التأكيد', now: 'فوري', ask: 'بعد موافقتك', min: 'دقيقة', room: 'الطاولات', add: 'إضافة طاولة', newS: 'خدمة جديدة', newT: 'طاولة جديدة', newR: 'بلا اسم بعد', off: 'مخفي على الإنترنت', dep: 'عربون {n}', many: '{n} في الوقت نفسه', more: 'عرض {n} أخرى', seat: (n) => (n === 1 ? 'مكان واحد' : n === 2 ? 'مكانان' : n % 100 >= 3 && n % 100 <= 10 ? `${n} أماكن` : `${n} مكاناً`) }
  }, bk = (k, n) => { const v = (BK[document.documentElement.lang] || BK.fr)[k]; return typeof v === 'function' ? v(n) : v.replace('{n}', n); }, FEW = 6;
  const opened = new WeakMap(), of = (e) => { const f = e.closest('.kr-settings'); if (!opened.has(f)) opened.set(f, new Set()); return opened.get(f); }, turn = (o, id) => { const b = document.createElement('button'); b.onclick = () => { if (!o.delete(id)) o.add(id); }; return b; };
  const low = (t) => t.charAt(0).toLowerCase() + t.slice(1), sayMad = (v) => `${window.KiwiSkyDrawing.plain(v)}\u00a0MAD`;
  const seated = (e, a) => { const K = a.$$('[data-resource-row] [name=kind]', e); return K.length ? K.every((q) => q.value === 'table') : /* none yet: a place that serves will put tables there */ !!a.$('[data-kr-resources]', e) && !!a.$('.kr-template-section', e.closest('.kr-settings')); };
  function about(e, a) {
    const v = (n) => a.$(`[name=${n}]`, e), kd = v('kind'), n = +(v('capacity') || v('serviceCapacity')).value || 1, L = [], kind = kd && kd.selectedOptions[0] ? kd.selectedOptions[0].textContent.trim() : '', name = v('name').value.trim();
    if (kd) { if (kind && !name.toLowerCase().includes(kind.toLowerCase()) && !seated(e.parentElement, a)) L.push(kind); if (kd.value !== 'person' || n > 1) L.push(bk('seat', n)); } else { L.push(`${v('duration').value}\u00a0${bk('min')}`); if (+v('price').value > 0) L.push(sayMad(+v('price').value)); if (+v('deposit').value > 0) L.push(bk('dep', sayMad(+v('deposit').value))); if (n > 1) L.push(bk('many', n)); }
    if (!v('active').checked) L.push(bk('off')); return L.join(document.documentElement.lang === 'ar' ? '، ' : ', ');
  }
  function row(e, a, o) {
    const id = e.dataset.id, n = a.$('[name=name]', e), t = a.$('.kr-check input', e), rm = a.$('.kr-row-remove', e), rest = a.$$('label:not(.kr-check)', e), kd = a.$('select', e), U = { duration: bk('min'), price: 'MAD', deposit: 'MAD' }, on = o.has(id);
    return [{ k: 'fold', id: 'kf-' + id, el: turn(o, id), t: n.value.trim() || bk(!kd ? 'newS' : kd.value === 'table' ? 'newT' : 'newR'), s: on ? '' : about(e, a), open: on }, on && { k: 'card', id: 'kc-' + id, el: e, btns: [K.btn(rm, rm.getAttribute('aria-label'), a.ic('minus'))], list: [{ k: 'field', el: n, type: 'text', label: n.placeholder || n.getAttribute('aria-label') || '' }, kd && { ...a.field(kd), k: 'pick', v: kd.selectedOptions[0] ? kd.selectedOptions[0].textContent.trim() : '', span: 3 }, ...rest.map((l) => { const i = a.$('input', l); return { k: 'field', el: i, type: i.type, label: a.tx(a.$('span', l)), unit: U[i.name] || '', span: 3 }; }), t && { k: 'switch', el: t, on: t.checked, label: a.tx(a.$('.kr-check span', e)) }].filter(Boolean) }].filter(Boolean);
  }
  F.add('.kr-settings', { w: 700, main: '.kr-btn.primary', on: [
    ['.kr-template-section', (e, a) => { const o = of(e), has = !!a.$('.kr-config-row', e.closest('.kr-settings')), on = !has || o.has('tpl'); return [has && { k: 'fold', id: 'kf-tpl', el: turn(o, 'tpl'), t: bk('tpl'), open: on }, ...(on ? a.walk(e) : [])].filter(Boolean); }],
    ['.kr-template-smart', (e, a) => ({ k: 'text', el: e, t: [...e.children].filter(a.live).map((x) => a.tx(x).replace(/\s*[·,]\s*(\d+)$/, ' ($1)')).map((t, i) => (i ? low(t) : t)).join(document.documentElement.lang === 'ar' ? '، ' : ', ') })],
    ['.kr-template-intro', (e, a) => [!a.$('.kr-config-row', e.closest('.kr-settings')) && { k: 'head', el: e, t: a.tx(a.$('span', e)) }, { k: 'text', el: a.$('p', e), t: a.tx(a.$('p', e)) }].filter(Boolean)],
    ['.kr-template-grid', (e, a) => { const I = { cafe: 'local_cafe', classic: 'restaurant', groups: 'room_service' }; return K.go(a.$$('.kr-template-card', e).map((c) => { const b = a.$('button', c); return { el: b, off: b.disabled, t: a.tx(a.$('h3', c)), s: a.$$('.kr-template-meta span', c).map((x) => a.tx(x)).join(', '), ic: a.mi(I[b.dataset.krTemplate] || 'restaurant') }; }), { el: e, find: false }); }],
    ['.kr-setting-hero', (e, a) => { const i = a.$('input', e), p = a.$('p', e); return { k: 'switch', el: i, on: i.checked, label: a.tx(a.$('strong', e)), hint: p ? a.tx(p) : '' }; }],
    ['.kr-field:has(.kr-staffing-toggle)', (e, a) => { const i = a.$('input', e); return { k: 'switch', el: i, on: i.checked, label: a.tx(a.$('span', e)) }; }],
    /* how many tables for each of the team: asked only where the team counts */ ['.kr-field:has([name=tablesPerStaff])', (e, a) => (a.$('[name=staffingEnabled]', e.closest('.kr-settings')).checked ? undefined : null)],
    /* its label was its first answer */ ['.kr-field:has(>[name=confirmation])', (e, a) => { const q = a.$('select', e); return { k: 'choice', shape: 'seg', el: q, label: bk('conf'), opts: [...q.options].map((x) => ({ t: bk(x.value === 'request' ? 'ask' : 'now'), on: x.selected, set: () => told(q, x.value) })) }; }],
    /* a room where only tables are booked says « Tables » */ ['.kr-config-head', (e, a) => [{ k: 'head', el: e, t: seated(e.parentElement, a) ? bk('room') : a.tx(a.$('h3', e)) }]],
    ['.kr-config-list', (e, a) => {
      const o = of(e), b = a.$('.kr-config-head button', e.parentElement), R = a.$$('.kr-config-row', e), key = 'all' + (e.matches('[data-kr-services]') ? 's' : 'r'); R.forEach((r) => { if (!a.$('[name=name]', r).value.trim() && !r._sk) o.add(r.dataset.id); r._sk = 1; });
      const cut = R.length > FEW + 4 && !o.has(key), L = cut ? R.filter((r, i) => i < FEW || o.has(r.dataset.id)) : R, more = R.length - L.length;
      return [...L.flatMap((r) => row(r, a, o)), more > 0 && { k: 'act', id: 'km-' + key, el: turn(o, key), t: bk('more', more) }, b && { ...a.press(b), ...(seated(e.parentElement, a) ? { t: bk('add') } : {}), ic: a.mi('add') }].filter(Boolean); }]] });

  /* ── what is paid every month, whatever is sold ── */
  F.add('.chg-ed', { w: 680, sky: true, art: (d, V, a) => { const s = a.$('.chg-sum', d), v = a.$('.chg-sum-v', s); return `<div class="fm-big"><b>${esc(a.tx(a.$('[data-chg-sum]', s)))}<small>${esc(a.tx(a.$('small', v)))}</small></b></div>`; }, drop: '.chg-sum', on: [
    ['.chg-sec-h', (e, a) => { const h = a.$('.kf-help', e); return [{ k: 'head', el: e, t: a.tx(a.$('h4', e)) }, h && a.live(h) ? { k: 'text', el: h, t: a.tx(h) } : null].filter(Boolean); }],
    ['.chg-line', (e, a) => { const q = (n) => a.$(`[data-c=${n}]`, e), L = (n) => { const i = q(n), l = i && a.$(`label[for="${i.id}"]`, e); return l ? a.tx(l) : ''; }, rm = a.$('.chg-x', e), un = a.$('[data-chg=undo]', e), er = a.$('[data-err]', e), sel = (n) => ({ ...a.field(q(n)), k: 'pick', label: L(n), v: q(n).selectedOptions[0] ? q(n).selectedOptions[0].textContent.trim() : '', span: 3 });
      if (un) return { k: 'card', el: e, list: [{ k: 'took', el: un, t: a.tx(a.$('b', e)), s: a.tx(a.$('.chg-gone>span:not(:has(b))', e) || a.$('b', e)), btns: [K.btn(un, a.tx(un), '')] }, { ...sel('from'), span: 6 }] };
      return { k: 'card', el: e, err: er && a.live(er) ? a.tx(er) : '', btns: [K.btn(rm, rm.getAttribute('aria-label'), a.ic('minus'))], list: [/* a line without a name of its own is its kind: « Loyer » */ { k: 'field', el: q('label'), type: 'text', label: q('label').placeholder || L('label'), span: 3 }, { k: 'field', el: q('amount'), type: 'text', label: L('amount').replace(/\s*\(.*\)$/, ''), unit: 'MAD', span: 3 }, sel('freq'), sel('from')] }; }],
    ['.chg-chips', (e, a) => ({ k: 'acts', el: e, list: a.$$('button', e).map((b) => ({ ...a.press(b) })) })],
    ['.chg-sub-h', (e, a) => ({ k: 'text', el: e, t: a.tx(e) })],
    ['.chg-rate', (e, a) => K.line(a, a.$('input', e), a.tx(a.$('label', e)), { unit: a.tx(a.$('.chg-suf i', e)) || '%' })],
    ['.chg-social', (e, a) => { const l = a.$('label', e), r = a.$('.chg-err', e); return [K.line(a, a.$('input', e), a.tx(l).replace(/\s*\(%\)$/, ''), { unit: '%', err: r && a.live(r) ? a.tx(r) : '' }), { k: 'text', el: a.$('.kf-help', e), t: a.tx(a.$('.kf-help', e)) }]; }]] });

  /* ── the loyalty card: the very card the customer will hold, that fills as it is written ── */
  const said = (l, n) => { const T = [...l.childNodes].filter((c) => c.nodeType === 3 && c.data.trim()).map((c) => c.data.trim()); return T[n] || ''; };
  const DOT = (n, k) => Array.from({ length: Math.min(12, Math.max(1, n)) }, (_, i) => `<i class="${i === Math.min(12, n) - 1 ? 'g' : i < k ? 'd' : ''}">${i === Math.min(12, n) - 1 ? F.mi('redeem') : i < k ? F.ic('tick') : ''}</i>`).join('');
  F.add('.loy-preview', { w: 620, sky: true, drop: '.loy-preview,.lg-card', art: (d, V, a) => { const v = (k) => { const i = a.$(`[data-loy="${k}"]`, d); return i ? i.value.trim() : ''; }, m = (a.$('[data-mopt] input:checked', d) || {}).value, g = a.$$('[data-gift-row]', d), last = g[g.length - 1], n = m === 'product' ? num(v('product.target')) : m === 'visit' && last ? num(a.$('[data-gift-at]', last).value) : 0, say = a.tx(a.$('[data-loy-preview]', d)), to = m === 'amount' ? num(v('amount.threshold')) : 0;
    return `<div class="fm-loy"><b>${window.KiwiSkyDrawing.say(say)}</b>${n ? `<div class="dots" style="--n:${Math.min(12, n) > 6 ? Math.ceil(Math.min(12, n) / 2) : Math.min(12, n)}">${DOT(n, Math.max(0, Math.round(Math.min(12, n) * .4)))}</div>` : to ? '<div class="bar"><i></i></div>' : ''}</div>`; },
    main: '[data-activate]', on: [
      ['[data-gift-row]', (e, a) => { const q = a.$('[data-gift-at]', e), b = a.$('[data-gift-pick]', e), x = a.$('[data-gift-del]', e), l = a.$('.lg-at', e), m = a.$('.lg-menu', e); return [{ k: 'set', el: e, cols: '190px minmax(0,1fr) auto', cp: '112px minmax(0,1fr) auto', list: [{ k: 'field', el: q, type: 'number', label: /e visite$/.test(said(l, 1)) ? 'Visite' : said(l, 0), unit: /e visite$/.test(said(l, 1)) ? '' : said(l, 1) }, { k: 'pick', el: b, label: a.tx(a.$('small', b)), v: a.tx(a.$('b', b)), own: true }], btns: x && a.live(x) ? [K.btn(x, x.getAttribute('aria-label'), a.ic('minus'))] : [] }, ...(m ? a.walk(m) : [])]; }],
      ['.lg-list', (e, a) => K.go(a.$$('.lg-opt', e).map((b) => { const p = a.$('.p', b); return { el: b, t: a.tx(b, '.p'), end: p ? a.tx(p) : '', ic: a.glyph(b) }; }), { el: e, find: false })]] });

  /* ── the receipt: what is written on one side, the paper on the other ── */
  const paper = (t, a) => { if (!t) return ''; const L = []; (function walk(e) { for (const c of e.children) { if (!a.id || !c.checkVisibility()) continue; const k = c.className || ''; if (/kr-rule/.test(k)) L.push('<hr>'); else if (c.localName === 'img' || c.localName === 'svg' || c.localName === 'canvas') continue; else if (c.children.length === 2 && [...c.children].every((q) => q.localName === 'span') && a.tx(c)) L.push(`<p class="r${/tot|big|sum/.test(k) ? ' t' : ''}"><span>${esc(a.tx(c.children[0]))}</span><span>${esc(a.tx(c.children[1]))}</span></p>`); else if ([...c.children].some((q) => /^(div|p|section|table|tr)$/.test(q.localName))) walk(c); else { const s = a.tx(c); if (s) L.push(`<p class="${/shop/.test(k) ? 'n' : 'c'}">${esc(s)}</p>`); } } })(t); return L.join(''); };
  F.add('.kr-wrap', { w: 1040, drop: '.kr-side', side: (d, V, a) => `<div class="fm-pap">${paper(a.$('.kr-ticket', d), a)}</div>`, on: [
    ['.kr-g-h', (e, a) => ({ k: 'head', el: e, t: a.tx(e) })],
    ['.kr-card:has(.kr-legal)', (e, a) => { const n = a.$('.kr-note', e), b = a.$('#kru-editbiz', e), w = a.$('.kr-warn p', e), k = a.$('.kr-lock', e), miss = a.$('.kr-legal .miss', e); return [n && { k: 'text', el: n, t: a.tx(n) }, { k: 'facts', el: a.$('.kr-legal', e), rows: [...a.$('.kr-legal', e).children].map((r) => [a.tx(r.children[0]), a.tx(r.children[1]), r.children[1].matches('.miss') ? 'miss' : '']) }, miss && w && a.live(w) ? { k: 'text', el: w, t: a.tx(w) } : null, b && { ...a.press(b), ic: a.mi('edit') }, k && { k: 'text', el: k, t: `${a.tx(a.$('b', k))} : ${a.tx(a.$('p', k)).replace(/\s·\s/g, ', ')}` }].filter(Boolean); }],
    ['.kr-sw-row', (e, a) => { const b = a.$('button', e), all = [...e.parentElement.children].filter((x) => x.matches('.kr-sw-row')); if (e !== all[0]) return null; return { k: 'checks', shape: 'chips', el: b, label: '', opts: all.map((r) => { const q = a.$('button', r); return { el: q, t: a.tx(a.$('span', r)), on: q.getAttribute('aria-checked') === 'true' }; }) }; }],
    ['.kr-logo-box', (e, a) => { const b = a.$$('button', e).filter(a.live), n = a.$('.kr-note', e), im = a.$('img', e); return { k: 'drop', slim: true, el: e, ic: im ? `<img src="${esc(im.src)}" alt="">` : a.mi('image'), t: a.tx(b[0]), s: n ? a.tx(n) : '', btns: b.map((q) => K.btn(q, a.tx(q), '')) }; }]] });

  /* ── a new product of a shop ── */
  F.add('.bqx-pf', { w: 660, lead: '[data-bqx-name]', ask: { fr: 'Nom du produit', en: 'Product name', ar: 'اسم المنتج' }, drop: '.bqx-pf-pn,.bqx-pf-pm,.bqx-pf-pp' });
})();
