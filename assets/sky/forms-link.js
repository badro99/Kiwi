/* Kiwi · the orders that come from elsewhere, one window each, under the living sky. Inert unless <html data-sky>.
 *
 * channel-link.js keeps doing the work: it makes the key, speaks to Shopify and to Ozon, and knows what is missing.
 * Here only what it says is drawn: how things are first, then what is waiting for the owner, then what one rarely
 * touches. A figure that is zero is not shown, except the one that counts what is linked. */
(function () {
  'use strict';
  const F = window.KiwiSkyForm, K = F && F.kit, S = window.KiwiSkyDrawing; if (!F || !S) return; const esc = F.esc;
  const W = {
    fr: { fmt: 'Pour la personne qui fait le branchement', how: 'Comment faire', adr: 'Adresse de votre boutique', wait: 'Un instant…', fine: 'Tout est à jour.', todo: 'Choisissez l’emplacement à suivre, puis vérifiez les articles.', linked: 'articles liés', link: 'La liaison', recS: 'Shopify reprend les quantités de Kiwi', repS: 'Celles que Kiwi n’a pas reçues', autS: 'Si Shopify demande de nouveau l’accès', offS: 'Vos produits et vos ventes restent dans Kiwi', loc: 'Emplacement', fin: 'à terminer', fin1: '1 produit importé', finN: '{n} produits importés', on: 'Relié', price: 'Prix de vente' },
    en: { fmt: 'For the person who does the connection', how: 'How to do it', adr: 'Your store’s address', wait: 'One moment…', fine: 'Everything is up to date.', todo: 'Choose the location to follow, then check the items.', linked: 'linked items', link: 'The connection', recS: 'Shopify takes the quantities from Kiwi', repS: 'The ones Kiwi did not receive', autS: 'If Shopify asks for access again', offS: 'Your products and sales stay in Kiwi', loc: 'Location', fin: 'to finish', fin1: '1 imported product', finN: '{n} imported products', on: 'Linked', price: 'Selling price' },
    ar: { fmt: 'للشخص الذي يقوم بالربط', how: 'كيف تفعل ذلك', adr: 'عنوان متجرك', wait: 'لحظة…', fine: 'كل شيء محدّث.', todo: 'اختر الموقع الذي تريد متابعته، ثم تحقق من المنتجات.', linked: 'منتجات مرتبطة', link: 'الربط', recS: 'تأخذ Shopify الكميات من Kiwi', repS: 'التي لم تصل إلى Kiwi', autS: 'إذا طلبت Shopify الإذن من جديد', offS: 'منتجاتك ومبيعاتك تبقى في Kiwi', loc: 'الموقع', fin: 'للإكمال', fin1: 'منتج مستورد واحد', finN: '{n} منتجات مستوردة', on: 'مرتبط', price: 'سعر البيع' }
  }, w = (k) => (W[document.documentElement.lang] || W.fr)[k], cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  /* numbered steps; the one address they name can be opened */
  const steps = (e, L, a) => ({ k: 'own', el: e, cls: 'wide fm-ol', html: `<ol>${L.map((x) => { const k = a.$('a', x), t = esc(a.tx(x)); return `<li><span>${k ? t.replace(esc(k.textContent), `<a href="${esc(k.href)}" target="_blank" rel="noopener">${esc(k.textContent)}</a>`) : t}</span></li>`; }).join('')}</ol>` });

  /* ── a key: what to copy, and what to do with it ── */
  F.add('.chl:not(.shp):not(.oz)', { w: 620, title: (d, a) => a.tx(a.$('h3', d)).split(' · ').pop(), sub: (d, a) => a.tx(a.$('.chl-hdr', d)), on: [
    ['.chl-hdr', () => null], ['.chl-once', (e, a) => ({ k: 'text', el: e, t: a.tx(e), err: true })],
    ['.chl-h', (e, a) => (e.nextElementSibling && e.nextElementSibling.matches('.chl-pre') ? null : { k: 'head', el: e, t: a.tx(e) })],
    ['.chl-f', (e, a) => { const v = a.$('.chl-f-v', e), b = a.$('.chl-copy', e), t = a.tx(a.$('.chl-f-l', e)); return v.localName === 'input' ? [{ ...a.field(v), label: t }, a.press(b)] : { k: 'took', el: e, label: t, t: a.tx(v), btns: [K.btn(b, a.tx(b), a.mi('content_copy'))] }; }],
    ['.chl-steps', (e, a) => steps(e, [...e.children], a)],
    ['.chl-pre', (e, a) => ({ k: 'own', el: e, cls: 'wide fm-pre', html: `<details><summary><b>${esc(w('fmt'))}</b>${a.ic('down')}</summary><pre dir="ltr">${esc(e.textContent)}</pre></details>` })]] });

  /* ── Shopify ── */
  const ONE = '.shp>.chl-copy,.shp-setup>.shp-btn,.shp-preview>.shp-btn', num = (e) => parseInt(e.textContent.replace(/\D/g, ''), 10) || 0;
  const figs = (e, L, a) => { const R = L.map((m) => [a.$('span', m), a.$('.shp-metric-v,strong', m)]), one = R.shift(), more = R.filter(([, v]) => num(v)).map(([l, v]) => [cap(a.tx(l)), a.tx(v)]); return [{ k: 'own', el: one[1], cls: 'wide fm-lk', html: `<b>${esc(a.tx(one[1]))}</b> <span>${esc(w('linked'))}</span>` }, ...(more.length ? [{ k: 'stats', el: e, rows: more }] : [])]; };
  F.add('.chl.shp', { w: 640, base: '.none', main: ONE, title: () => 'Shopify', on: [
    ['.chl.shp', (e, a) => {
      const q = (s) => a.$(s, e), all = (s) => a.$$(s, e), out = [], store = q('.shp-store'), form = q('.chl-f'), bad = [...e.children].filter((c) => c.matches('.chl-once')).map((c) => ({ k: 'text', el: c, t: a.tx(c), err: !!q('.chl-once:only-child') }));
      if (!e.children.length) return { k: 'text', el: e, t: w('wait') };
      if (!store) { if (form) out.push({ ...a.field(a.$('input', form)), label: w('adr'), wide: true }); out.push(...bad); const L = all('.shp-guide ol>li'), go = [...e.children].find((c) => c.matches('.chl-copy')); if (L.length) out.push({ k: 'head', el: q('.shp-guide summary'), t: w('how') }, steps(q('.shp-guide'), L, a)); if (go) out.push(a.press(go)); return out; }
      const live = q('.shp-live'), M = all('.shp-live .shp-metric'), I = all('.shp-slot .chl-once'), where = q('.shp-where'), map = q('.shp-where-row .shp-btn'), P = q('.shp-preview'), act = q('.shp-activity'), A = all('.shp-store-acts .shp-btn'), R = all('.shp-actions .shp-btn');
      if (live) { out.push(...figs(live, M, a)); if (!I.length && !q('.shp-setup') && !M.some((m) => m.dataset.tone)) out.push({ k: 'text', el: q('.shp-live-head'), t: w('fine') }); } else out.push({ k: 'text', el: store, t: w('todo') });
      I.forEach((c) => { const B = a.$$('button', c); out.push({ k: 'took', el: c, t: a.tx(c, 'button'), btns: B.map((b) => K.btn(b, a.tx(b))) }); });
      const pick = where && { ...a.field(a.$('select', where)), label: w('loc'), wide: true }, spot = pick ? [{ k: 'head', el: a.$('.chl-h', where), t: a.tx(a.$('.chl-h', where)) }, pick, a.press(map)] : [];
      if (!live) out.push(...spot.slice(1)); if (P) out.push(...a.walk(P)); if (act) out.push(...shown(act, a)); if (live) out.push(...spot);
      const said = [[R[0], 'recS', '.shp-actions .shp-btn:not(.is-ghost)'], [R[R.length - 1], 'repS', ''], [A[0], 'autS', ''], [A[1], 'offS', '']], L = [];
      for (const [b, s, must] of said) if (b && (!must || b.matches(must)) && !L.some((x) => x.el === b)) L.push({ el: b, t: a.tx(b), s: w(s), off: b.disabled });
      if (L.length) out.push({ k: 'head', el: q('.shp-store-id'), t: w('link') }, K.go(L, { el: q('.shp-store-acts'), find: false })); return out;
    }],
    ['.shp-setup', (e, a) => { const L = a.$$('.shp-setup-row', e).map((r) => { const c = a.$('[type=checkbox]', r); return { el: c, t: a.tx(a.$('strong', r)), s: a.tx(a.$('small', r)), on: c.checked, p: a.$('[type=number]', r) }; }); return [{ k: 'head', el: a.$('summary', e), t: (L.length === 1 ? w('fin1') : w('finN').replace('{n}', L.length)) + ' ' + w('fin') }, { k: 'checks', el: e, label: '', shape: 'list', opts: L }, ...L.filter((x) => x.on).map((x) => K.line(a, x.p, x.t, { sub: w('price'), unit: 'MAD' })), { ...a.press(a.$('.shp-btn', e)), t: a.tx(a.$('.shp-btn', e)).replace(/\s·\s\d+$/, '') }]; }],
    ['.shp-metrics', (e, a) => figs(e, [...e.children], a)],
    ['.shp-import-count', () => null]], sub: (d, a) => { const n = a.$('.shp-store strong', d), t = a.$('.shp-live-head span', d), i = a.$('.chl-hdr', d); return n ? [a.tx(n), t ? a.tx(t).replace(/^(.)(.*?)\s·\s/, (m, x, y) => x.toLowerCase() + y + ' ') : ''].filter(Boolean).join(S.CM) : i ? a.tx(i) : ''; } });
  /* what went one way or the other lately, and what one can do about it */
  function shown(e, a) {
    const f = a.$('.shp-activity-pills', e), h = a.$('.shp-activity-h', e), more = a.$('.shp-activity-more', e), none = a.$('.shp-activity-body>p', e), G = f && a.group(f), L = a.$$('.shp-activity-body li', e).map((r) => { const m = a.$('.shp-activity-main', r), n = a.$('.shp-activity-names', r), t = a.$('time', r); return { k: 'took', el: r, t: a.tx(a.$('span', m)).replace(/\s·\s/g, S.CM), s: [...a.$$('.shp-activity-cause', r).map((x) => a.tx(x)), n ? a.tx(n, 'button') : '', t ? a.tx(t) : ''].filter(Boolean).join(S.CM), btns: a.$$('.shp-activity-act', r).map((b) => K.btn(b, a.tx(b))) }; });
    return [{ k: 'head', el: h, t: a.tx(h) }, ...(G ? [{ ...G, label: '', opts: G.opts.map((o) => ({ ...o, t: o.t.replace(' · ', ' ') })) }] : []), ...L, ...(none && a.live(none) ? [{ k: 'text', el: none, t: a.tx(none) }] : []), ...(more ? [a.press(more)] : [])];
  }

  /* ── Ozon Express: one card for each shop ── */
  F.add('.chl.oz', { w: 620, base: '.none', main: '.oz-go', title: (d, a) => a.tx(a.$('h3', d)), sub: (d, a) => { const i = a.$('.chl-hdr', d); return i ? a.tx(i) : ''; }, on: [
    ['.chl-hdr,.oz-glabel', () => null],
    ['.oz-how', (e, a) => (a.$('.oz-go', e.parentElement) ? steps(e, [...e.children], a) : null)], ['.oz-safe', (e, a) => (a.$('.oz-go', e.parentElement) ? { k: 'text', el: e, t: a.tx(e) } : null)],
    ['.oz-wait', (e) => ({ k: 'text', el: e, t: w('wait') })], ['.chl-once', (e, a) => ({ k: 'text', el: e, t: a.tx(e), err: true })],
    ['.oz-store', (e, a) => {
      const n = a.$('.oz-head b', e), off = a.$('.oz-off', e), chip = a.$('.oz-chip', e), many = e.parentElement.children.length > 1, m = a.$('.oz-modes', e), g = m && a.group(m), B = a.walk(a.$('.oz-body', e)).filter((x) => x.k !== 'choice'), i = B.findIndex((x) => x.k !== 'field'); if (g) { g.label = a.tx(a.$('.oz-glabel', m)); B.splice(i < 0 ? B.length : i, 0, g); }
      return [...(off ? [{ k: 'took', el: chip, t: many ? a.tx(n) : w('on'), s: a.tx(chip).split(' · ').pop().replace(/^./, (x) => x.toUpperCase()), btns: [K.btn(off, a.tx(off))] }] : many ? [{ k: 'head', el: n, t: a.tx(n) }] : []), ...B];
    }]] });
})();
