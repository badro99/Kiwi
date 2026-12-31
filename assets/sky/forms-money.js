/* Kiwi · the windows of money, people and reports, drawn for the living sky (form.js). Inert unless <html data-sky>.
 * One line each: what is the headline, how wide it is, what is said another way. Their words are the page's own. */
(function () {
  'use strict';
  const F = window.KiwiSkyForm, K = F && F.kit; if (!K) return;
  /* an expense: the amount, then what for */
  F.add('.xp-sheet', { w: 620, lead: '[name=amount]' });
  /* a cheque or a bill of exchange */
  F.add('[data-cq-new]', { w: 600, lead: '[name=amount]' });
  F.add('[data-cq-slip]', { w: 620, on: [['.cq-total', (e, a) => ({ k: 'own', el: e, cls: 'fm-sum wide', html: `<b>${a.esc(a.tx(a.$('[data-cq-sum]', e)))}</b><small>${a.esc(a.tx(a.$('[data-cq-count]', e)).replace(/ /g, '\u00a0'))}</small>` })]] });
  F.add('.cq-sheet', { w: 580, sky: true, tag: true, drop: '.cq-top', main: '.cq-acts .atlas,.cq-acts button',
    art: (d, V, a) => { const t = a.tx(a.$('.cq-big', d)), m = /^(.*\d)\s*(\D*)$/.exec(t) || [0, t, ''], u = a.$('.cq-due', d), l = u && a.$('small', u), g = a.$('.kpg-badge', d); return `<div class="fm-big"><b>${a.esc(m[1].replace(/[,.]00$/, ''))}<small>${a.esc(m[2])}</small></b><p>${a.esc([g && a.tx(g), u && a.tx(a.$('b', u)).toLowerCase()].filter(Boolean).join(', '))}${l ? `<small>${a.esc(a.tx(l))}</small>` : ''}</p></div>`; } });
  /* what becomes of it, or what was written wrong */
  F.add('.cq-form', { w: 560, tag: true });
  /* a customer: their name is the headline */
  F.add('#cdn-name', { w: 600, lead: '#cdn-name', ask: { fr: 'Nom du client', en: 'Customer’s name', ar: 'اسم العميل' } });
  /* the reports that leave as a file */
  F.add('.kdx-list', { w: 660, order: (L) => { /* the month's file is another road: last */ const i = L.findIndex((x) => x.k === 'act' && x.el.matches('[data-kdx-month]')); if (i >= 0) L.push(...L.splice(i, 1)); return L; } });
  /* the month's file, for the accountant: which month, how much of it, and the button. Who it goes to and what is left
     to check wait behind one line each, that says what they hold */
  const MF = {
    fr: { sub: 'Tout le mois, prêt pour votre comptable. Vos registres ne changent pas.', who: 'E-mail du comptable', none: 'Facultatif, pour préparer l’envoi', left: 'Points à revoir', n: (n) => (n > 1 ? `${n} sujets à voir avec votre comptable` : '1 sujet à voir avec votre comptable'), end: 'Ce qui est joint à la fin', at: 'Registres lus le {d} à {h}', an: 'annexe', adr: 'Son adresse e-mail', law: 'Un dossier de gestion non certifié, pas une déclaration fiscale. Il ne remplace pas votre comptable. Le PDF est rédigé en français.', done: 'Votre dossier est prêt', tax: 'Taux de TVA confirmés' },
    en: { sub: 'The whole month, ready for your accountant. Your records do not change.', who: 'Accountant’s email', none: 'Optional, to prepare the message', left: 'Points to review', n: (n) => (n > 1 ? `${n} topics to go through with your accountant` : '1 topic to go through with your accountant'), end: 'What is attached at the end', at: 'Records read on {d} at {h}', an: 'annex', adr: 'Their email address', law: 'An uncertified management file, not a tax return. It does not replace your accountant. The PDF is written in French.', done: 'Your file is ready', tax: 'Confirmed VAT rates' },
    ar: { sub: 'الشهر كاملاً، جاهز لمحاسبك. سجلاتك لا تتغير.', who: 'بريد المحاسب', none: 'اختياري، لإعداد الرسالة', left: 'نقاط للمراجعة', n: (n) => (n === 1 ? 'موضوع واحد لمراجعته مع محاسبك' : n === 2 ? 'موضوعان لمراجعتهما مع محاسبك' : n < 11 ? `${n} مواضيع لمراجعتها مع محاسبك` : `${n} موضوعاً لمراجعته مع محاسبك`), end: 'ما يُرفق في النهاية', at: 'قُرئت السجلات في {d} على {h}', an: 'الملحق', adr: 'بريده الإلكتروني', law: 'ملف تسيير غير معتمد، وليس تصريحاً ضريبياً. لا يعوّض محاسبك. ملف PDF مكتوب بالفرنسية.', done: 'ملفك جاهز', tax: 'نسب الضريبة المؤكدة' }
  }, mf = (k) => (MF[document.documentElement.lang] || MF.fr)[k], cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const kept = new WeakMap(), of = (e) => { const d = e.closest('.kiwi-modal') || e; if (!kept.has(d)) kept.set(d, new Set()); return kept.get(d); }, turn = (o, id) => { const b = document.createElement('button'); b.onclick = () => { if (!o.delete(id)) o.add(id); }; return b; };
  F.add('[data-kmr-month]', { w: 640, main: '[data-kmr-generate]', sub: () => mf('sub'),
    /* reading again belongs with the line that says when it was read; the file, once made, comes right above the button that made it */
    order: (L) => { for (const s of ['[data-kmr-refresh]', '[data-kmr-sharing]', '[data-kmr-share-note]']) { const i = L.findIndex((x) => x.el && x.el.matches && x.el.matches(s)); if (i >= 0) L.push(...L.splice(i, 1)); } return L; },
    live: (host, d) => { const b = d.querySelector('[data-kmr-sharing]'); if (!b || b.hidden) { host.__made = 0; return; } if (host.__made) return; host.__made = 1; requestAnimationFrame(() => { const c = host.querySelector('[data-k=kmo]'), n = c && (c.nextElementSibling || c); if (n) n.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }); }, on: [
    ['.kmr-intro', () => null],
    ['.kmr-accountant', (e, a) => { const o = of(e), on = o.has('who'), q = a.$('input', e), v = q.value.trim(); return [{ k: 'fold', id: 'kmw', el: turn(o, 'who'), t: mf('who'), s: on ? '' : v || mf('none'), open: on }, ...(on ? [{ k: 'set', id: 'kms', el: e, cols: 'minmax(0,1fr) auto', list: [{ ...a.field(q), label: mf('adr') }, a.press(a.$('button', e))] }] : [])]; }],
    ['[data-kmr-email-status]', (e, a) => (of(e).has('who') && a.tx(e) ? { k: 'text', el: e, t: a.tx(e) } : null)],
    /* a topic, how many times it came up, what to do about it, and where the file says it */
    ['.kmr-diagnostics', (e, a) => { const o = of(e), on = o.has('left'), R = a.$$('li', e); return [R.length ? { k: 'fold', id: 'kml', el: turn(o, 'left'), t: mf('left'), s: on ? '' : mf('n')(R.length), open: on } : null, R.length && on ? { k: 'rows', id: 'kmr', el: a.$('ul', e), rows: R.map((l) => { const an = (/([A-Z])\s*\+\s*T/.exec(a.tx(a.$('small', l))) || [])[1], t = cap(a.tx(a.$('span', l)).replace(/^[^:]{3,48}?\s?:\s*/, '')).replace(/\.$/, ''); return { t: a.tx(a.$('strong', l)).replace(/\s*\(\d+\)$/, ''), s: [an ? `${t} (${mf('an')} ${an})` : t], end: l.dataset.kmrCount }; }) } : null, { ...a.press(a.$('[data-kmr-refresh]', e)), ic: a.mi('refresh') }].filter(Boolean); }],
    ['.kiwi-modal-body>.kmr-note:not([data-kmr-email-status])', (e) => ({ k: 'text', el: e, t: mf('law') })],
    ['[data-kmr-sharing]', (e, a) => { const n = a.$('[data-kmr-share-note]', e), B = ['[data-kmr-share]', '[data-kmr-mail]'].map((q) => a.$(q, e)).filter(Boolean); return [{ k: 'took', id: 'kmo', el: e, t: mf('done'), s: a.tx(a.$('[data-kmr-output]', e)), btns: B.map((b) => K.btn(b, a.tx(b), '')) }, { k: 'text', el: n, t: a.tx(n) }]; }],
    ['.kmr-tax>summary', (e) => ({ k: 'fold', el: e, t: mf('tax'), s: '', open: e.parentElement.open })],
    ['.kmr-extra>summary', (e) => ({ k: 'fold', el: e, t: mf('end'), s: '', open: e.parentElement.open })],
    /* what it is doing, said beside the button that asked for it */
    ['[data-kmr-status]', (e, a) => { const t = a.tx(e), m = /(\d{1,4}\/\d{1,2}\/\d{1,4})[,،]?\s+(\d{1,2}:\d{2}(?:\s?[مص])?)/.exec(t.replace(/[\u200e\u200f\u061c]/g, '')); return t ? { k: 'text', el: e, near: true, err: e.dataset.error === 'true', t: e.dataset.error !== 'true' && m ? mf('at').replace('{d}', m[1]).replace('{h}', m[2]) : t.split(' · ').slice(0, 2).join(', ') } : null; }]] });
  /* the owner's money: what they put in or took back, then every line of it, the last one first */
  F.add('.cp', { w: 620, lead: '[name=amount]', main: '.cp-go', on: [
    ['.cp-sum', (e, a) => ({ k: 'stats', el: e, rows: a.$$(':scope>div', e).map((q) => [a.tx(a.$('span', q)), a.tx(a.$('b', q))]) })],
    ['.cp-it', (e, a) => ({ k: 'took', el: e, t: `${a.tx(a.$('.t b', e))}, ${a.tx(a.$('.a', e))}`, s: a.tx(a.$('.t span', e)).replace(/\s·\s/g, ', '), btns: a.$$('.x button', e).map((b) => { const ask = b.classList.contains('sure'), del = b.dataset.cp === 'delete'; return F.kit.btn(b, del && !ask ? '' : a.tx(b), del && !ask ? a.mi('delete') : '', { a: del && !ask ? b.getAttribute('aria-label') : '' }); }) })]] });
})();
