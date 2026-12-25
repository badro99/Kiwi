/* Kiwi AI · la fiche d'une dépense, tapée ou lue sur une photo.
 *
 * D'abord ce que Kiwi a compris, écrit comme on le lirait à voix haute : le montant, à qui, quand, comment. Seul ce qui manque
 * ou se lit mal est à remplir ; « Corriger » ouvre toutes les cases. Avec une photo (c.scan), une ligne dit si la TVA vous
 * revient, et ce qu'il manque pour qu'elle revienne, pendant que la facture est encore dans la main.
 * « Pas encore » payée : la fiche devient une facture à payer, avec sa date limite ; elle rejoint ce que la boutique doit. */
import { h, icon } from './dom.mjs';
import { box, btn, exact, retell } from './parts.mjs';
import { act, said, sent } from './act.mjs';
import { isReceipt, recover } from '../core/bill.mjs';
import { CATEGORIES, METHODS } from '../../expenses/engine.js';

const WAYS = [...METHODS, 'later'];

const cents = (t) => { const v = Number(String(t).replace(/[\s\u202f\u00a0]/g, '').replace(',', '.')); return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : NaN; };
const digits = (v) => String(v || '').replace(/\D/g, ''), by3 = (v) => digits(v).replace(/(\d{3})(?=\d)/g, '$1 ');
/* Un champ douteux de la lecture → sa case ; une TVA perdue → sa phrase, et la case qui la rattrape. */
const CASE = { total: 'amount', supplier: 'supplier', date: 'date', vat: 'vat', number: 'note', ice: 'ice', method: 'method' };
const LOST = { receipt: 'v_receipt', 'no-ice': 'v_ice', 'no-ref': 'v_ref', 'no-supplier': 'v_name', cash: 'v_cash', fuel: 'v_fuel', 'too-old': 'v_old', 'odd-rate': 'v_rate' }, FILL = { 'no-ice': 'ice', 'no-ref': 'note', 'no-supplier': 'supplier' };
/* Perdue quel que soit le statut du commerce. */
const NEVER = new Set(['fuel', 'cash', 'too-old', 'car', 'gift', 'reception']);

export function expense(c, x) {
  const r = c.row, S = c.scan || null, w = (k, v) => x.w(k, v), mad = (v) => x.u.n(v / 100, v % 100 ? 2 : 0) + '\u00a0' + x.cur, plain = (v) => (v ? (v % 100 ? (v / 100).toFixed(2) : String(v / 100)).replace('.', x.lang === 'en' ? '.' : ',') : ''), way = (k) => (k === 'other' ? w('otherWay') : k === 'later' ? w('payLater') : x.u.name('pay', k)), owing = () => r.method === 'later', titled = () => w(owing() ? 'oweBillT' : S && !S.hand ? 'scan_' + S.kind : 'expenseT');
  const F = {}, B = {}, need = new Set(S ? S.doubts.map((d) => CASE[d]).filter(Boolean) : []), marked = new Set(need); let open = !(r.amountCents > 0), A = null, ready = false, el = null;
  const paper = h('div', { class: 'paper' }), vline = h('div', { class: 'vline' }), sum = h('div', { class: 'note warn' }), hint = h('p', { class: 'fine hint', role: 'alert' }), pic = h('p', { class: 'fine pic', role: 'status', hidden: true }), other = h('small', { class: 'fine', hidden: true });
  const fix = h('button', { type: 'button', class: 'quiet', onclick: () => { open = true; draw(); } }, w('fixIt'));

  /* ── les cases ── */
  const input = (v, a = {}) => h('input', { type: 'text', value: v, autocomplete: 'off', ...a }), pick = (v, L, name) => { const s = h('select', null, L.map((k) => h('option', { value: k }, name(k)))); s.value = v; return s; };
  const field = (k, label, el, cls) => { const b = B[k] = h('label', { class: ['fld', cls, marked.has(k) && 'see'] }, h('span', null, label, marked.has(k) ? h('em', null, w('look')) : null), el.tagName === 'SELECT' ? h('span', { class: 'sel' }, el, icon('expand_more')) : el); F[k] = el; el.addEventListener('input', () => { b.classList.remove('see'); pull(); }); return b; };
  const form = h('div', { class: 'spend' }, field('amount', `${w('total')} (${x.cur})`, input(plain(r.amountCents), { inputmode: 'decimal', dir: 'ltr' }), 'lead'), field('supplier', w('supplierIs'), input(r.supplier || '', { dir: 'auto', maxlength: 80 }), 'wide'), field('date', w('dateIs'), h('input', { type: 'date', value: r.date, max: x.today })), field('category', w('kindIs'), pick(r.category, CATEGORIES, (k) => x.u.name('cat', k))),
    field('method', w('paidWith'), pick(r.method, r.method ? WAYS : ['', ...WAYS], (k) => (k ? way(k) : w('choose')))), field('due', w('payBy'), h('input', { type: 'date', value: r.due || '' })), field('vat', w('vatIn'), input(plain(r.vatCents), { inputmode: 'decimal', dir: 'ltr', placeholder: w('ifWritten') })), field('note', w('refOrNote'), input(r.note || '', { dir: 'auto', maxlength: 200 }), 'wide'), S ? field('ice', w('iceIs'), input(by3(S.ice), { inputmode: 'numeric', dir: 'ltr', maxlength: 19, placeholder: w('digits15') }), 'wide') : null);
  /* 05/12 ou 12/05 : chaque appareil écrit la date à sa façon, le jour en toutes lettres ne trompe personne. */
  const inWords = h('small', { class: 'fine' }), dueWords = h('small', { class: 'fine' }); B.date.append(inWords); B.due.append(dueWords);
  if (S) { B.ice.append(other); F.ice.addEventListener('blur', () => { F.ice.value = by3(F.ice.value); }); }
  /* Comment c'est payé : des boutons valent mieux qu'une liste, et c'est ce qu'une facture dit le moins. */
  const ways = h('div', { class: 'ways', role: 'radiogroup', 'aria-label': w('howPaid') }, h('span', null, w('howPaid')), h('div', null, WAYS.map((k) => h('button', { type: 'button', role: 'radio', 'data-k': k, onclick: () => { F.method.value = k; pull(); } }, way(k)))));

  /* ── ce qui en découle ── */
  function pull() { r.amountCents = cents(F.amount.value); r.vatCents = F.vat.value.trim() ? cents(F.vat.value) : 0; r.supplier = F.supplier.value.trim(); r.date = F.date.value; r.category = F.category.value; r.method = F.method.value; if (owing() && F.due.value) r.due = F.due.value; else delete r.due; r.note = F.note.value.trim(); if (S) S.ice = digits(F.ice.value); draw(); }
  const iceOn = () => !!S && r.vatCents > 0 && !isReceipt(r.note), iceIn = () => (iceOn() ? S.ice : '');
  const bad = () => (!(r.amountCents > 0) ? 'needAmount' : !r.date || r.date > x.today ? 'needDate' : !(r.vatCents >= 0) || r.vatCents >= r.amountCents ? 'needVat' : iceIn() && iceIn().length !== 15 ? 'iceBad' : !r.method ? 'needMethod' : owing() && !r.supplier ? 'needName' : null);
  function draw() {
    const done = !!c.state && c.state.s === 'done', v = S && r.vatCents > 0 ? recover(r, S.ice, x.today) : null, b = done ? null : bad();
    if (!r.method || c.guess) need.add('method'); /* « espèces » est une supposition tant qu'on ne l'a pas dit : les boutons restent sous les yeux */ if (!(r.amountCents > 0)) need.add('amount'); if (v && S.vat !== false && FILL[v.why]) need.add(FILL[v.why]); if (b === 'needDate') need.add('date'); if (b === 'needVat') need.add('vat'); if (b === 'needName') need.add('supplier'); if (owing()) need.add('method');
    let n = 0; for (const k of Object.keys(B)) { const on = !done && (k === 'due' ? owing() : open ? k !== 'ice' || iceOn() : k !== 'method' && need.has(k) && (k !== 'ice' || iceOn())); B[k].hidden = !on; n += on; } form.hidden = !n; form.classList.toggle('few', !open && n < 3);
    ways.hidden = done || open || !need.has('method'); ways.querySelectorAll('button').forEach((k) => { const on = k.dataset.k === r.method; k.setAttribute('aria-checked', String(on)); k.classList.toggle('on', on); });
    const says = (d) => (d ? x.u.cap(x.u.wd(d)) + ' ' + x.u.d(d) : ''); inWords.textContent = says(r.date); dueWords.textContent = says(r.due) || w('ifAny'); if (el) { const t = el.querySelector('header h3'); if (t && t.textContent !== titled()) { t.textContent = titled(); A.redraw(); } } paper.hidden = open && !done; fix.hidden = done || open; tell(); if (S) tva(v, done);
    /* Les boutons « Payé en » sont sous les yeux : la phrase répéterait la même chose. */
    hint.textContent = b ? w(b) : ''; hint.hidden = !b || (b === 'needMethod' && !ways.hidden); if (A) A.hidden = !!b; if (ready) fold();
    /* La phrase au-dessus suit la fiche : le montant, chez qui, payée ou pas encore. */
    if (el && !S && !(c.state && c.state.s === 'done') && r.amountCents > 0) { const m = x.u.mx(r.amountCents / 100), a = r.supplier; retell(el, c, [r.amountCents, a, owing()].join('|'), w(owing() ? (a ? 'oweNow' : 'oweOnly') : a ? 'spendNow' : 'spendOnly', { m, a })); }
  }
  function tell() {
    const year = String(r.date || '').slice(0, 4), note = String(r.note || '').split(' · ').filter((t) => !/^TVA \d/.test(t)).join(' · ').replace(/^(Facture|Ticket|Bon) n° /, (m, k) => w('no_' + k) + ' ');
    paper.replaceChildren(...[exact(r.amountCents / 100, x), r.supplier ? h('b', null, h('bdi', null, r.supplier)) : null, h('p', null, [r.date ? x.u.d(r.date) + (year !== x.today.slice(0, 4) ? ' ' + year : '') : '', x.u.name('cat', r.category), !r.method ? '' : owing() ? (r.due ? w('payBefore', { d: x.u.d(r.due) }) : '') : ways.hidden ? way(r.method) : ''].filter(Boolean).join(' · ')), note ? h('p', { class: 'fine', dir: 'auto' }, note) : null].filter(Boolean));
  }
  function tva(v, done) {
    const m = mad(r.vatCents || 0), off = !done && S.fits === false && S.alt > 0 && r.amountCents !== S.alt; sum.hidden = !off; vline.hidden = !v || (done && S.vat == null);
    if (off) sum.replaceChildren(icon('warning'), h('span', null, w('sumOff', { a: mad(r.amountCents), b: mad(S.alt) })), btn(w('useIt', { b: mad(S.alt) }), { cls: 'sm', onclick: () => { F.amount.value = plain(S.alt); pull(); } }));
    const odd = S.known && S.ice.length === 15 && S.ice !== S.known; other.hidden = !odd; other.textContent = odd ? w('iceCard', { a: r.supplier, i: by3(S.known) }) : ''; if (!v) return;
    /* Le mois de cette facture est déjà déposé : dire tout de suite où sa TVA reviendra. */
    const into = S.into && S.into[String(r.date || '').slice(0, 7)], say = S.vat === false ? 'vNone' : S.vat == null && !NEVER.has(v.why) ? 'vAsk' : !v.ok ? LOST[v.why] || 'v_lost' : S.toMe === false ? 'notMine' : v.badKey ? 'iceOdd' : owing() ? 'vWinLater' : into ? 'vWinIn' : 'vWin';
    vline.className = 'vline ' + (/^vWin/.test(say) ? 'win' : say === 'vNone' || say === 'vAsk' ? '' : 'warn'); vline.replaceChildren(icon(/^vWin/.test(say) ? 'verified' : 'info'), h('span', null, w(say, { m, p: into ? into.name : '' })), say === 'vAsk' ? h('button', { type: 'button', class: 'undo', onclick: () => x.go('tax') }, w('answerIt')) : '');
  }

  /* ── enregistrer ── */
  /* La photo suit la dépense sans la retenir : enregistrée d'abord, jointe ensuite. */
  async function attach() { const shot = x.shot(c); if (!shot || c.photo) return; pic.hidden = false; pic.replaceChildren(w('photoGoing')); const ok = await x.attach(c.key, shot.keep), still = !!c.state && c.state.s === 'done'; c.photo = ok && still; pic.hidden = !still; pic.replaceChildren(w(ok ? 'photoKept' : 'photoLost'), ok ? '' : h('button', { type: 'button', class: 'undo', onclick: attach }, w('retry'))); x.keep(); }
  /* Le même identifiant à chaque appui : un doigt de trop n'enregistre pas la facture deux fois. */
  if (!c.key) c.key = 'kai_' + c.id + Math.random().toString(36).slice(2, 7);
  A = act(c, x, { label: () => w(owing() ? 'keepOwed' : 'saveExpense'), done: () => (!owing() ? w('inBooks', { n: 1 }) : r.due ? w('oweDoneBy', { d: x.u.d(r.due) }) : w('oweDone')), run: async () => { const ice = iceIn(); return said(await x.save({ op: owing() ? 'owe' : 'expense', id: c.key, row: { ...r, source: r.source === 'scan' ? 'scan' : 'manual' }, ...(ice ? { ice } : {}) })); },
    undo: async () => { const s = await sent(x, { op: owing() ? 'owe' : 'expense', id: c.key, off: true }); if (s.s === 'done') { c.photo = false; pic.hidden = true; } return s; }, onstate: (s) => { open = false; draw(); if (s && s.s === 'done') attach(); } });
  /* Plusieurs papiers d'un coup : une fiche complète se plie en une ligne, celle à qui il manque quelque chose reste ouverte. */
  /* Trois papiers sur la même photo : la même vignette trois fois ne dirait rien. */
  const face = () => { const s = S && !S.part && x.shot(c); return s ? h('span', { class: 'shot mini' }, h('img', { src: s.thumb, alt: '' })) : null; };
  const bar = h('button', { type: 'button', class: 'row foldrow', onclick: () => { c.fold = false; fold(); x.keep(); } }), up = h('button', { type: 'button', class: 'ib', 'aria-label': w('foldIt'), onclick: () => { c.fold = true; fold(); x.keep(); } }, icon('keyboard_arrow_up'));
  el = box(titled(), { x, cls: 'propose', side: S ? [corner(c, x), c.fold != null ? up : null] : null }, paper, form, ways, S ? sum : null, S ? vline : null, c.twin ? h('div', { class: 'note warn' }, icon('warning'), h('span', null, w(S && S.same ? 'already' : 'twin'))) : null, hint, h('div', { class: 'do' }, A, fix), pic);
  function fold() {
    if (c.fold == null) return; const done = !!c.state && c.state.s === 'done'; el.classList.toggle('fold', c.fold); if (!bar.isConnected) el.prepend(bar); bar.setAttribute('aria-expanded', String(!c.fold));
    bar.replaceChildren(...[face(), h('span', { class: 'rn' }, h('b', { dir: 'auto' }, r.supplier || w('scan_' + S.kind)), h('small', null, done ? w('savedS') : [r.date ? x.u.d(r.date) : '', r.method ? way(r.method) : ''].filter(Boolean).join(' · '))), h('span', { class: 'rv' }, h('b', null, mad(r.amountCents || 0))), icon(done ? 'check_circle' : 'expand_more', done ? 'ok' : null)].filter(Boolean));
  }
  draw(); ready = true; if (c.fold && (need.size || c.twin || bad()) && !(c.state && c.state.s === 'done')) c.fold = false; fold(); return el;
}
/* La petite photo, au coin de la fiche : elle s'ouvre en grand. Rouverte demain, elle revient du serveur. */
function corner(c, x) {
  const shot = x.shot(c); if (shot) return h('button', { type: 'button', class: 'shot mini', 'aria-label': x.w('seePhoto'), onclick: () => x.view(shot.keep) }, h('img', { src: shot.thumb, alt: '' }));
  return c.photo ? h('button', { type: 'button', class: 'undo', onclick: async () => { const p = await x.billPhoto(c.key).catch(() => null); if (p) x.view(URL.createObjectURL(new Blob([p.bytes], { type: p.type }))); } }, x.w('seePhoto')) : null;
}
