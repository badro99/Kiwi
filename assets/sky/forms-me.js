/* Kiwi · the windows of the account: who one is, the shop's own sheet, the plan, the key of the house, asking for help
 * (form.js, form-kit.js). Inert unless <html data-sky>. */
(function () {
  'use strict';
  const F = window.KiwiSkyForm, K = F && F.kit; if (!K) return;
  const two = (v) => { const t = v.trim(); return t ? K.face(t) : F.mi('person'); };
  F.add('[data-f=ownerName]', { w: 520, lead: '[data-f=ownerName]', ask: { fr: 'Votre nom', en: 'Your name', ar: 'اسمك' }, face: (d, a) => two(a.$('[data-f=ownerName]', d).value) });
  /* the sheet of a shop: its name first; its logo is a place where a picture is dropped */
  F.add('.acc-form', { w: 700, sky: true, lead: '[data-f=name]', ask: { fr: 'Nom de l’établissement', en: 'Name of the business', ar: 'اسم المؤسسة' }, title: (d, a) => { const n = a.$('[data-f=name]', d), h = a.tx(a.$('.kiwi-modal-head h3', d)); return n && h === n.defaultValue ? a.tx(a.$('.kiwi-modal-head .tag', d)).toLowerCase().replace(/^./, (c) => c.toUpperCase()) : h; }, on: [
    ['.acc-form-sec', (e, a) => { const y = a.$('.why', e); return [{ k: 'head', el: e, t: a.tx(e, '.why') }, y && { k: 'text', el: y, t: a.tx(y) }].filter(Boolean); }],
    ['.acc-logo-picker', (e, a) => { const im = a.$('img', e), B = a.$$('button', e).filter(a.live), h = a.$('.acc-hint', e.parentElement); return { k: 'drop', slim: true, el: a.$('input[type=file]', e.parentElement) || e, ic: im ? `<img src="${a.esc(im.src)}" alt="">` : a.mi('image'), t: a.tx(a.$('label', e.parentElement)), s: h ? a.tx(h) : '', btns: B.map((b) => K.btn(b, a.tx(b), '')) }; }], ['.acc-logo-picker+.acc-hint', () => null]] });
  /* one more shop: its name, what it is, where it is. The usual trades first, the others when they are asked for */
  const N = { fr: ['Ajouter un établissement', 'Il commence vide, prêt pour vos vraies ventes.', 'Créer l’établissement'], en: ['Add a shop', 'It starts empty, ready for your real sales.', 'Create the shop'], ar: ['إضافة مؤسسة', 'تبدأ فارغة، جاهزة لمبيعاتك الحقيقية.', 'إنشاء المؤسسة'] }, n = (i) => (N[document.documentElement.lang] || N.fr)[i];
  if (window.KiwiSkyWords) window.KiwiSkyWords.more({ fr: [['Créer mon tableau de bord', N.fr[2]], ['Créer mon tableau de bord →', N.fr[2]]], en: [['Create my dashboard', N.en[2]], ['Create my dashboard →', N.en[2]]], ar: [['أنشئ لوحة التحكم', N.ar[2]], ['أنشئ لوحة التحكم ←', N.ar[2]]] });
  const more1 = (d, a) => { const p = a.$('.kiwi-modal-head p,.kiwi-modal-desc', d); return p && /activ|تفعيل/.test(a.tx(p)) ? a.tx(p) : n(1); };
  F.add('[data-ob-name]', { w: 620, sky: true, tag: false, title: () => n(0), sub: more1, lead: '[data-ob-name]', ask: { fr: 'Son nom', en: 'Its name', ar: 'اسمها' }, face: (d, a) => { const v = a.$('[data-ob-name]', d).value.trim(), s = a.$('.ob-type.sel svg', d); return v ? K.face(v) : s ? s.outerHTML : F.mi('storefront'); }, on: [
    ['.ob-type', (e, a) => { const B = a.$$('.ob-type', e.parentElement), l = e.parentElement.previousElementSibling, m = a.$('[data-ob-more]', e.closest('.kiwi-modal') || document), more = m && m.style.display !== 'none'; if (e !== B[0]) return null;
      return { k: 'choice', shape: 'chips', el: e.parentElement, label: l ? a.tx(l).replace(/'/g, '’') : '', opts: [...B.filter((b) => !b.matches('.ob-more')).map((b) => ({ el: b, t: a.tx(a.$('span', b)), ic: a.$('svg', b).outerHTML, on: b.matches('.sel') })), more ? { el: m, t: a.tx(m).replace(/^\+\s*|\s*\(\d+\)$/g, ''), ic: a.mi('expand_more'), on: false } : null].filter(Boolean) }; }],
    ['[data-ob-more],label:has(+[data-ob-goal])', () => null],
    ['[data-ob-goal]', (e, a) => { const l = e.previousElementSibling; return { ...a.field(e), label: a.tx(l, 'span').replace(/'/g, '’'), hint: a.tx(a.$('span', l)).replace(/^[\s·]+/, '').replace(/^./, (c) => c.toUpperCase()), unit: 'MAD' }; }]] });
  F.add('[data-pw]', { w: 520, main: '[data-pw-save]' });
  /* the second lock: the square to scan is the page's own, the spare keys are laid out one by one */
  F.add('[data-2fa-body]', { w: 520, on: [
    ['[data-2fa-qr]', (e, a) => ({ k: 'own', el: e, cls: 'fm-qr wide', html: e.innerHTML })],
    ['[data-2fa-body] ol', (e, a) => ({ k: 'own', el: e, cls: 'fm-keys wide', html: `<ol dir="ltr">${a.$$('li', e).map((l) => `<li>${a.esc(a.tx(l))}</li>`).join('')}</ol>` })]] });
  /* what of Kiwi is in use: by subject, what is left to do first and one press away, then what is done */
  F.add('.mhc-drawer', { w: 560, sky: true, face: () => F.mi('favorite'), on: [
    ['.mhc-group', (e, a) => { const R = a.$$('.mhc-row', e).map((r) => ({ go: a.$('.mhc-go', r), t: a.tx(a.$('strong', r)), s: a.tx(a.$('.mhc-row-text>span', r)), end: a.tx(a.$('.mhc-badge', r)) })).map((r) => ({ ...r, end: r.end === r.s ? '' : r.end })), G = R.filter((r) => r.go), D = R.filter((r) => !r.go), n = a.$('.mhc-note', e);
      return [{ k: 'head', el: e, t: a.tx(a.$('h4', e)), s: n ? a.tx(n) : '' }, G.length && K.go(G.map((r) => ({ el: r.go, t: r.t, s: r.s, end: r.end })), { el: a.$('ul,ol', e), find: false }), D.length && { k: 'rows', el: a.$('ul,ol', e), id: 'done-' + a.tx(a.$('h4', e)), rows: D.map((r) => ({ t: r.t, s: r.s ? [r.s] : [], end: r.end })) }].filter(Boolean); }]] });
  /* asking the team */
  F.add('[data-kh-form]', { w: 620, on: [
    ['.kh-diag', (e, a) => ({ k: 'text', el: e, t: `${a.tx(a.$('summary', e))}. ${a.tx(a.$('p', e))}` })],
    ['.kh-suggest', (e, a) => { const B = a.$$('button', e); return B.length ? K.go(B.map((b) => ({ el: b, t: a.tx(b), ic: a.mi('menu_book') })), { el: e, find: false }) : null; }]] });
  F.add('.kh-confirm', { w: 460, sky: true, art: (d, V, a) => `<div class="fm-big"><b>${a.esc(a.tx(a.$('.kh-ref', d)))}</b></div>`, drop: '.kh-ref' });
})();
