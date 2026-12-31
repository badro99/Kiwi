/* Kiwi · one customer of the credit book, drawn for the living sky (form.js). Inert unless <html data-sky>.
 * What they owe is the headline. Then the language of their messages, the dates agreed, the limit, what happened.
 * Everything is still read, checked and saved by the page's own window (assets/pages-pro/credit-book.js). */
(function () {
  'use strict';
  const F = window.KiwiSkyForm, K = F && F.kit; if (!K) return; const root = document.documentElement, SHOWN = 6;
  const W = {
    fr: { late: '{n} de retard', days: (n) => (n > 1 ? `${n} jours` : '1 jour'), next: 'À payer avant le {d}', nil: 'Aucune dette', free: 'Aucune date convenue', last: 'Dernier règlement le {d}', none: 'Aucun règlement pour l’instant', plan: 'Dates de paiement', planS: 'Convenez de dates ensemble : chaque règlement noté à la caisse les solde dans l’ordre.', put: 'Fixer des dates', one: 'Ajouter une date', sum: 'Montant', day: 'Date', note: 'Note', rest: 'Reste {m} sans date', over: 'C’est plus que ce qui est dû', keep: 'Enregistrer les dates', cap: 'Plafond de crédit', capS: 'Au-delà, la caisse demande le code d’un responsable.', capF: 'Montant, vide si aucun', capK: 'Enregistrer le plafond', past: 'Historique', buy: 'Achat, ticket {n}', all: 'Voir tout', mute: 'Aucun numéro sur sa fiche : le relevé ne peut pas partir.', got: 'Déjà encaissé', at: ' à ' },
    en: { late: '{n} late', days: (n) => (n > 1 ? `${n} days` : '1 day'), next: 'To be paid by {d}', nil: 'Nothing owed', free: 'No date agreed', last: 'Last payment on {d}', none: 'No payment yet', plan: 'Payment dates', planS: 'Agree on dates together: each payment taken at the till settles them in order.', put: 'Set dates', one: 'Add a date', sum: 'Amount', day: 'Date', note: 'Note', rest: '{m} still without a date', over: 'That is more than what is owed', keep: 'Save the dates', cap: 'Credit limit', capS: 'Beyond it, the till asks for a manager’s code.', capF: 'Amount, empty for none', capK: 'Save the limit', past: 'History', buy: 'Purchase, ticket {n}', all: 'See all', mute: 'No number on their record: the statement cannot be sent.', got: 'Already collected', at: ' at ' },
    ar: { late: 'تأخير {n}', days: (n) => (n === 1 ? 'يوم واحد' : n === 2 ? 'يومان' : n < 11 ? `${n} أيام` : `${n} يومًا`), next: 'يُدفع قبل {d}', nil: 'لا دين عليه', free: 'لا موعد متفق عليه', last: 'آخر دفعة في {d}', none: 'لا دفعة بعد', plan: 'مواعيد الدفع', planS: 'اتفقا على مواعيد: كل دفعة تُسجَّل في الصندوق تُسدّدها بالترتيب.', put: 'تحديد مواعيد', one: 'إضافة موعد', sum: 'المبلغ', day: 'التاريخ', note: 'ملاحظة', rest: 'يبقى {m} بلا موعد', over: 'هذا أكثر مما عليه', keep: 'حفظ المواعيد', cap: 'سقف الكريدي', capS: 'بعده، يطلب الصندوق رمز المسؤول.', capF: 'المبلغ، فارغ إن لم يوجد', capK: 'حفظ السقف', past: 'السجل', buy: 'شراء، تذكرة {n}', all: 'عرض الكل', mute: 'لا رقم في بطاقته: لا يمكن إرسال الكشف.', got: 'تم تحصيله', at: '، ' }
  }, w = (k, v) => { let t = (W[root.lang] || W.fr)[k]; for (const [a, b] of Object.entries(v || {})) t = t.replace(`{${a}}`, b); return t; };
  const cash = (cents) => { const n = Math.abs(cents) / 100, l = root.lang === 'en' ? 'en-GB' : 'fr-FR'; return n.toLocaleString(l, { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }).replace(/\s/g, '\u00a0'); }, unit = () => (root.lang === 'ar' ? 'درهم' : 'MAD'), mad = (c) => `${cash(c)}\u00a0${unit()}`;
  const day = (iso) => F.said('day', iso).replace(/ /g, '\u00a0'), ltr = (t) => (root.dir === 'rtl' ? `\u2066${t}\u2069` : t), num = (v) => { const n = parseFloat(String(v).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
  /* the day and the hour are the shop's */
  const when = (ts) => { const R = window.KiwiDateRange, Z = window.KiwiZoneLaw, own = (R && R.timezone && R.timezone()) || 'Africa/Casablanca', z = (Z && Z.effectiveZone && Z.effectiveZone(own, Date.now())) || own, P = Object.fromEntries(new ((Z && Z.DateTimeFormat) || Intl.DateTimeFormat)('en-CA', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ts)).map((p) => [p.type, p.value])); return `${day(`${P.year}-${P.month}-${P.day}`)}${w('at')}${ltr(`${+P.hour}:${P.minute}`)}`; };
  const ghost = (f) => { const b = document.createElement('button'); b.onclick = f; return b; };
  const rows = (d) => [...d.querySelectorAll('.cb-ed-row')], now = (d) => rows(d).map((r) => ['amount', 'dueDate', 'note'].map((k) => r.querySelector(`[data-cb-f="${k}"]`).value).join('|')).join('\n');

  F.add('.cb-sum', {
    w: 600, sky: true, base: '.cb-acts', drop: '.cb-ed-foot',
    sub: (d, a) => { const t = a.tx(a.$('.kiwi-drawer-head p', d) || document.createElement('p')); return t ? ltr(/^0\d{9}$/.test(t) ? t.replace(/(\d\d)(?=\d)/g, '$1\u00a0') : t) : ''; },
    art: (d) => { const s = d.querySelector('.cb-sum').dataset, late = +s.late, owed = +s.owed; return `<div class="fm-big"><b>${F.esc(cash(owed))}<small>${unit()}</small></b><p>${late > 0 ? '<i class="cr-late">' : ''}${F.esc(!owed ? w('nil') : late > 0 ? w('late', { n: (W[root.lang] || W.fr).days(late) }) : s.next ? w('next', { d: day(s.next) }) : w('free'))}${late > 0 ? '</i>' : ''}<small>${F.esc(s.last ? w('last', { d: day(s.last) }) : w('none'))}</small></p></div>`; },
    /* what was changed is saved first: its button is the black one */
    feet: (foot, L) => { const i = L.findIndex((x) => x.id === 'cr-keep'); return i < 0 ? foot : [...foot, ...L.splice(i, 1)]; },
    on: [
      ['.cb-sum', () => null],
      ['.cb-langs', (e, a) => ({ k: 'choice', shape: 'seg', id: 'cr-lg', el: e, label: e.getAttribute('aria-label'), opts: a.$$('button', e).map((b) => ({ el: b, t: a.tx(b), on: b.getAttribute('aria-pressed') === 'true' })) })],
      ['.cb-acts', (e, a) => { const b = a.$('button', e); return b.disabled ? { k: 'text', id: 'cr-mute', el: e, t: w('mute') } : a.press(b); }],
      /* titles and explanations are said once, by the piece they belong to */
      ['h4.cb-sec', () => null], ['.cb-note', (e, a) => (e.previousElementSibling && e.previousElementSibling.matches('[data-cb-editor]') && !e.querySelector('button') ? { k: 'text', id: 'cr-got', el: e, t: `${w('got')} : ${a.tx(e).replace(/^[^:]*:\s*/, '').replace(/ · /g, ', ')}`.replace(' : ', root.lang === 'fr' ? ' : ' : ': ') } : null)],
      ['[data-action="credit-seed"]', (e) => [{ k: 'head', id: 'cr-ph', el: e, t: w('plan') }, { k: 'text', id: 'cr-ps', el: e, t: w('planS') }, { k: 'act', id: 'cr-put', el: e, t: w('put'), ic: F.mi('event_available') }]],
      ['[data-cb-editor]', (e, a) => {
        const d = e.closest('.kiwi-drawer-body') || e.parentElement, owed = +d.querySelector('.cb-sum').dataset.owed, left = owed - Math.round(rows(e).reduce((n, r) => n + num(r.querySelector('[data-cb-f=amount]').value) * 100, 0)), out = [{ k: 'head', id: 'cr-ph', el: e, t: w('plan') }];
        rows(e).forEach((r, i) => { const g = (k) => r.querySelector(`[data-cb-f="${k}"]`), x = r.querySelector('[data-action="credit-row-del"]'); out.push({ k: 'card', cls: 'cr', id: 'cr-r' + i, el: r, list: [{ ...a.field(g('amount')), id: 'cr-a' + i, label: w('sum'), unit: unit(), span: 3 }, { ...a.field(g('dueDate')), id: 'cr-d' + i, label: w('day'), span: 3 }, { ...a.field(g('note')), id: 'cr-n' + i, label: w('note'), hint: '', span: 6 }], btns: [K.btn(x, x.getAttribute('aria-label'), a.mi('delete'), { no: true })] }); });
        const add = a.$('[data-action="credit-row-add"]', e), save = a.$('[data-action="credit-save"]', e);
        if (left > 0 || !rows(e).length) out.push({ k: 'act', id: 'cr-one', el: add, t: w('one'), ic: a.mi('add') });
        if (left < 0) out.push({ k: 'text', id: 'cr-rest', el: e, t: w('over'), err: true }); else if (left > 0) out.push({ k: 'text', id: 'cr-rest', el: e, t: w('rest', { m: mad(left) }) });
        if (now(e) !== e.dataset.was) out.push({ k: 'act', id: 'cr-keep', el: save, t: w('keep'), off: left < 0 || save.disabled });
        return out;
      }],
      ['.cb-limit', (e, a) => { const i = a.$('input', e), b = a.$('button', e), out = [{ k: 'head', id: 'cr-ch', el: e, t: w('cap') }, { k: 'text', id: 'cr-cs', el: e, t: w('capS') }, { ...a.field(i), id: 'cr-cap', label: w('capF'), unit: unit(), wide: true, hint: '' }]; if (i.value.trim() !== i.defaultValue.trim()) out.push({ k: 'act', id: 'cr-ck', el: b, t: w('capK') }); return out; }],
      ['.cb-hist', (e, a) => {
        const L = a.$$('li[data-ts]', e); if (!L.length) return null; const n = e.__all || L.length <= SHOWN + 1 ? L.length : SHOWN;
        return [{ k: 'head', id: 'cr-hh', el: e, t: w('past') }, { k: 'rows', id: 'cr-hi', el: e, rows: L.slice(0, n).map((l) => { const c = l.dataset.cents, t = l.dataset.t; return { t: /^#?[A-Z]{0,4}-?\d[\d-]*$/i.test(t) ? w('buy', { n: ltr(t.replace(/^#/, '')) }) : t, s: [when(+l.dataset.ts)], end: c === '' ? '' : `${ltr(`${+c < 0 ? '−' : '+'}${cash(+c)}`)}\u00a0${unit()}` }; }) },
          n < L.length ? { k: 'act', id: 'cr-all', el: ghost(() => { e.__all = true; }), t: w('all') } : null];
      }]
    ]
  });
})();
