/* Kiwi · what was sold before Kiwi, under the living sky. Inert unless <html data-sky>.
 *
 * past-sales.js and history-import/ keep doing the work: they read the files, guess the columns, spread a period over
 * its days and send. They write their whole page again at each step, so every block here carries a name of its own:
 * what has not changed stays where it is. A long menu or a long history shows its beginning, and more when asked. */
(function () {
  'use strict';
  const F = window.KiwiSkyForm, K = F && F.kit, S = window.KiwiSkyDrawing; if (!F || !S) return;
  const W = {
    fr: { sub: 'Il compte dans vos rapports, jamais dans la caisse du jour ni le stock.', add: 'Ajouter un autre fichier', tpl: 'Partir d’un modèle vide', cols: 'Changer les colonnes', first: 'La première ligne, comme Kiwi la lit', was: 'Prix ce jour-là', more: 'Voir {n} plats de plus', days: 'Voir les {n} autres jours', free: 'Hors carte' },
    en: { sub: 'It counts in your reports, never in today’s till or stock.', add: 'Add another file', tpl: 'Start from an empty template', cols: 'Change the columns', first: 'The first row, as Kiwi reads it', was: 'Price that day', more: 'See {n} more dishes', days: 'See the {n} other days', free: 'Not on the menu' },
    ar: { sub: 'يُحتسب في تقاريرك، وليس في صندوق اليوم ولا في المخزون.', add: 'إضافة ملف آخر', tpl: 'ابدأ من نموذج فارغ', cols: 'تغيير الأعمدة', first: 'السطر الأول كما يقرؤه Kiwi', was: 'السعر في ذلك اليوم', more: 'عرض {n} أطباق أخرى', days: 'عرض {n} أيام أخرى', free: 'خارج القائمة' }
  }, w = (k, n) => (W[document.documentElement.lang] || W.fr)[k].replace('{n}', n), PAGE = 30, FEW = 5;
  /* what one has unfolded here, for as long as the window lives */
  const kept = new WeakMap(), state = (e) => { const d = e.closest('.kiwi-modal') || e; if (!kept.has(d)) kept.set(d, { rows: PAGE, open: new Set() }); return kept.get(d); };
  const button = (f) => { const b = document.createElement('button'); b.onclick = f; return b; };
  const fold = (st, id, t, always) => ({ k: 'fold', id, el: button(() => { if (!st.open.delete(id)) st.open.add(id); }), t, open: always || st.open.has(id) });
  const split = (t) => { const i = t.indexOf(' · '), m = i < 0 && /^(\D+?)\s(-?\d.*)$/.exec(t); return i >= 0 ? { t: t.slice(0, i), end: t.slice(i + 3) } : m ? { t: m[1], end: m[2] } : { t, end: '' }; };

  /* ── the dishes sold that day: a quantity each; the price only for what was sold ── */
  function dishes(table, a, st) {
    const out = [], rows = a.$$('tr', table), all = rows.filter((r) => a.$('[data-kps-qty]', r)); let shown = 0, head = null;
    for (const r of rows) {
      const c = a.$('td.c', r), q = a.$('[data-kps-qty]', r), f = a.$$('[data-kps-free]', r);
      if (c) { head = c; continue; }
      if (q) {
        const price = a.$('[data-kps-price]', r), id = q.dataset.kpsQty;
        if (shown >= st.rows && !q.value) continue;
        shown++; q.placeholder = '0';
        if (head) { const t = a.tx(head); if (/[\p{L}\d]/u.test(t)) out.push({ k: 'head', id: 'pc' + id, el: head, t }); head = null; }
        out.push({ ...K.line(a, q, a.tx(r.cells[0]), { sub: `${price.placeholder} MAD` }), id: 'pq' + id });
        if (q.value) out.push({ ...K.line(a, price, w('was'), { unit: 'MAD', cls: 'sub' }), id: 'pp' + id });
      }
      if (f.length) { const n = f[0].dataset.kpsFree; out.push({ k: 'set', id: 'pf' + n, el: r, label: n === '0' ? w('free') : '', cls: 'hd', cols: 'minmax(0,1fr) 130px 130px', cp: 'repeat(2,minmax(0,1fr))', list: f.map((e) => ({ ...a.field(e), label: e.placeholder || e.getAttribute('aria-label') })) }); }
    }
    const left = all.length - shown;
    if (left > 0) out.push({ k: 'act', id: 'pmore', el: button(() => { st.rows += PAGE; }), t: w('more', Math.min(left, PAGE)), ic: '', s: '' });
    return out;
  }
  /* days already written: the last ones, then all of them */
  function days(e, a, st, name, one) {
    const R = a.$$('tr', e), few = R.length - FEW >= FEW && !st.open.has(name), h = a.$('h4', e);
    if (!R.length) return [];
    return [{ k: 'head', id: name + 'h', el: h, t: a.tx(h) }, ...(few ? R.slice(0, FEW) : R).map((r) => one(r, [...r.cells])), ...(few ? [{ k: 'act', id: name + 'm', el: button(() => st.open.add(name)), t: w('days', R.length - FEW), ic: '', s: '' }] : [])];
  }
  /* « 1 jour(s) … seront remplacés »: one day is one */
  const one = (t) => (/^1\s(jour|day)/.test(t) ? t.replace(' seront remplacés', ' sera remplacé').replace(' déjà tenus', ' déjà tenu').replace(' sont laissés', ' est laissé').replace(' ou futurs laissés', ' ou futur laissé').replace(' laissés de côté', ' laissé de côté').replace(' are left', ' is left') : t);
  const busy = (e) => !!e.closest('[data-kps-body]').querySelector('.khi-drop.small');
  const said = (L) => L.filter(Boolean).join(S.CM).replace(/\s·\s/g, S.CM);

  /* ── a file one has given: what it holds, how it was read, and what to change ── */
  function file(e, a, st) {
    const id = 'f' + e.dataset.khiSrc, h = a.$('h5>span', e), t = a.tx(h).split(' · '), rm = a.$('[data-khi-remove]', e), miss = a.$('.khi-chip.bad', e), M = a.$$('[data-khi-map]', e), H = a.$$('.khi-prev th', e), first = a.$('.khi-prev tbody tr', e);
    const out = [{ k: 'took', id, el: h, t: t.slice(0, -1).join(' · ') || t[0], s: t.length > 1 ? t[t.length - 1] : '', btns: [K.btn(rm, a.tx(rm))] }, { ...a.field(a.$('[data-khi-kind]', e)), id: id + 'k', wide: true }];
    if (first) { const R = H.map((c, i) => [a.tx(c), a.tx(first.cells[i])]).filter((r) => r[1]); if (R.length) out.push({ k: 'head', id: id + 'r', el: first, t: w('first') }, { k: 'facts', id: id + 'v', el: a.$('.khi-prev', e), rows: R }); }
    if (miss) out.push({ k: 'text', id: id + 'm', el: miss, t: a.tx(miss), err: true });
    if (M.length) { const o = fold(st, id + 'c', w('cols'), !!miss); if (!miss) out.push(o); if (o.open) out.push(...M.map((s) => ({ ...a.field(s), k: 'pick', id: id + s.dataset.f }))); }
    return out;
  }
  function sum(e, a) {
    const [t, ...when] = a.tx(a.$('h4', e)).split(' · '), out = [{ k: 'bill', id: 'ks', el: e, t, rows: a.$$('li', e).map((l) => split(a.tx(l))), note: when.join(' ') }], m = a.$('[data-khi-meth]', e), det = a.$('[data-khi-issues]', e), T = a.$('.khi-prev', e);
    if (m) out.push({ ...a.field(m), id: 'km', label: a.tx(a.$('.khi-meth', e)) });
    const N = a.$$('p.khi-note', e).filter((p) => !p.contains(det));
    if (N.length) out.push({ k: 'text', id: 'kn', el: N[0], t: N.map((p) => one(a.tx(p)).replace(/\s·\s/g, S.CM)).join(' ') });
    if (det) {
      out.push({ k: 'fold', id: 'ki', el: det, t: a.tx(det.parentElement, 'button'), s: '', open: !!T });
      if (T) out.push({ k: 'rows', id: 'kt', el: T, rows: a.$$('tr', T).map((r) => { const [f, l, y, d] = [...r.cells].map((c) => a.tx(c)); return { t: y.replace(/^./, (x) => x.toUpperCase()), s: [[f, l, d].filter(Boolean).join(S.CM)], end: '' }; }) });
    }
    return out;
  }

  F.add('[data-kps-body]', { w: 660, base: '.none', main: '[data-kps-save],[data-khi-go],[data-khi-resume]', sub: () => w('sub'), on: [
    ['.kps-tabs', (e, a) => ({ ...a.group(e), id: 'tabs', label: '', shape: 'seg' })],
    ['.kps-row', (e, a) => {
      const lim = e.previousElementSibling, L = a.$$('input,select', e).filter(a.live).map((q) => ({ ...a.field(q), id: 'r' + Object.keys(q.dataset)[0] })), D = L.filter((x) => x.date);
      if (a.$('[data-kps-filter]', e)) return a.$$('[data-kps-qty]', e.parentElement).length > 8 || a.$('input', e).value ? L.map((x) => ({ ...x, wide: true })) : null;
      if (D[0] && lim && lim.matches('.kps-note')) D[D.length - 1].hint = a.tx(lim);
      return L.map((x) => (x.k === 'pick' && D.length < 2 ? { ...x, wide: true } : x));
    }],
    /* the days one may choose are said under the day; a period not chosen yet has nothing to say */
    ['.kps-note', (e, a) => { const n = e.nextElementSibling, t = a.tx(e); return n && n.matches('.kps-row,[data-khi-root]') && !a.$('[data-kps-filter]', n) || /\s…\s/.test(t) ? null : { k: 'text', id: 'note', el: e, t, err: e.matches('.kps-bad') }; }],
    ['.kps-scroll', (e, a) => dishes(a.$('.kps-grid', e), a, state(e))],
    ['[data-kps-free-add]', (e, a) => ({ ...a.press(e), id: 'fadd', ic: a.mi('add') })],
    /* while files are being read, only they are on the page */
    ['.kps-hist', (e, a) => busy(e) ? null : days(e, a, state(e), 'ph', (r, C) => { const day = a.tx(C[0]); return { k: 'took', id: 'ph' + day, el: r, t: day, s: said([a.tx(C[1]), a.tx(C[2])]), btns: a.$$('button', r).map((b) => K.btn(b, a.tx(b))) }; })],
    /* nothing to save yet: the button only says what it does */
    ['[data-kps-save]', (e, a) => { const x = a.press(e); return { ...x, id: 'save', t: e.disabled && /\d/.test(x.t) ? x.t.split(/\s\d/)[0] : x.t }; }],
    ['.khi-drop', (e, a) => {
      const b = a.$('[data-khi-pick]', e), s = a.$('.khi-sub', e), T = a.$$('[data-khi-tpl]', e), slim = e.matches('.small'), f = fold(state(e), 'ktpl', w('tpl'));
      return [{ k: 'drop', id: 'kd' + (slim ? 's' : ''), el: e, slim, ic: a.mi(slim ? 'add' : 'upload'), t: slim ? w('add') : a.tx(a.$('b', e)), s: s ? a.tx(s) : '', btns: [K.btn(b, slim ? F.w('file') : a.tx(b))] }, ...(T.length ? [f, ...(f.open ? [K.go(T.map((q) => ({ el: q, t: a.tx(q), ic: a.mi('download') })), { id: 'ktl', el: a.$('.khi-tpl', e) })] : [])] : [])];
    }],
    ['.khi-card', (e, a) => file(e, a, state(e))],
    ['.khi-sum', (e, a) => sum(e, a)],
    ['.khi-bar', (e, a) => {
      const p = parseFloat(a.$('i', e).style.width) || 0, n = e.nextElementSibling, bad = n.matches('.khi-bad');
      return [{ k: 'bars', id: 'kb', el: e, rows: [{ t: bad ? '' : a.tx(n), v: `${Math.round(p)} %`, p }] }, ...(bad ? [{ k: 'text', id: 'kx', el: n, t: a.tx(n), err: true }] : [])];
    }],
    ['.khi-bar+.khi-note', () => null],
    ['[data-khi-go],[data-khi-resume]', (e, a) => { const x = a.press(e); return { ...x, id: 'kgo', t: x.t.replace(' · ', ' ') }; }],
    ['.khi-hist', (e, a) => busy(e) ? null : days(e, a, state(e), 'kh', (r, C) => { const b = a.$('button', r), day = a.tx(C[0]); return { k: 'took', id: 'kh' + day, el: r, t: day, s: said([a.tx(C[1]), a.tx(C[2])]), btns: [K.btn(b, a.tx(b))] }; })]
  ] });
})();
