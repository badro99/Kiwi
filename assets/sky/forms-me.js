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
  F.add('[data-pw]', { w: 520, main: '[data-pw-save]' });
  /* the second lock: the square to scan is the page's own, the spare keys are laid out one by one */
  F.add('[data-2fa-body]', { w: 520, on: [
    ['[data-2fa-qr]', (e, a) => ({ k: 'own', el: e, cls: 'fm-qr wide', html: e.innerHTML })],
    ['[data-2fa-body] ol', (e, a) => ({ k: 'own', el: e, cls: 'fm-keys wide', html: `<ol dir="ltr">${a.$$('li', e).map((l) => `<li>${a.esc(a.tx(l))}</li>`).join('')}</ol>` })]] });
  /* asking the team */
  F.add('[data-kh-form]', { w: 620, on: [
    ['.kh-diag', (e, a) => ({ k: 'text', el: e, t: `${a.tx(a.$('summary', e))}. ${a.tx(a.$('p', e))}` })],
    ['.kh-suggest', (e, a) => { const B = a.$$('button', e); return B.length ? K.go(B.map((b) => ({ el: b, t: a.tx(b), ic: a.mi('menu_book') })), { el: e, find: false }) : null; }]] });
  F.add('.kh-confirm', { w: 460, sky: true, art: (d, V, a) => `<div class="fm-big"><b>${a.esc(a.tx(a.$('.kh-ref', d)))}</b></div>`, drop: '.kh-ref' });
})();
