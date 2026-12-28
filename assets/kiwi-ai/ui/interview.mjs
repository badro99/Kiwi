/* Kiwi AI · l'entretien des impôts : une question par écran, des mots de tous les jours, et le prochain paiement
 * qui se calcule pendant qu'on répond.
 *
 * « Je ne sais pas » est une vraie réponse : Kiwi dit ce que dit la loi ou la caisse, part là-dessus, et garde la
 * réponse « à confirmer ». Chaque réponse part aussitôt (op « tax », functions/api/agent/save.js) : on peut
 * s'arrêter au milieu et reprendre demain. Une fois fini, on retombe sur le résumé, dont chaque ligne se change. */
import { h, icon, glow } from './dom.mjs';
import { waitTalk } from './wait.mjs';
import { btn, cap } from './parts.mjs';
import { cardFor } from './cards.mjs';
import { before } from './cards-tax.mjs';

const own = (A) => A.regime === 'rns' || (A.regime === 'reel' && A.company !== true), firm = (A) => A.regime === 'reel' && A.company === true, books = (A) => own(A) || firm(A), doubt = (A, k) => (A.unsure || []).includes(k);
const HAS = { regime: (A) => !!A.regime, own, trade: (A) => !!A.family, aeMonthly: (A) => A.aeMonthly != null, activity: (A) => !!A.activity, cpuQuarterly: (A) => A.cpuQuarterly != null, vat: (A) => A.vat != null, vatRate: (A) => A.vatRate != null, tvaMonthly: (A) => A.tvaMonthly != null, vatCredit: (A) => A.vatCredit != null || doubt(A, 'vatCredit'), opened: (A) => !!A.startedOn || A.older === true, dependents: (A) => A.dependents != null, staff: (A) => A.staffDeclared != null, salaryKind: (A) => !!A.salaryKind };
/* Les questions qui concernent ce commerce, dans l'ordre. `mine` : « en mon nom » vient d'être touché, pas encore précisé. */
export function flow(A, c, mine) {
  if (!A.regime && !mine) return ['regime']; if (A.regime === 'none' && !mine) return ['regime'];
  const L = ['regime'], small = !c.guess.over.rns;
  if (mine || books(A)) { if ((mine || own(A)) && (small || A.regime === 'rns')) L.push('own'); if (mine) return [...L, 'vat', 'opened', 'dependents', 'staff']; L.push('vat', ...(A.vat ? [...(c.guess.askRate ? ['vatRate'] : []), 'tvaMonthly', 'vatCredit'] : []), 'opened', ...(own(A) ? ['dependents'] : [])); }
  else L.push(...(A.regime === 'ae' ? ['trade', 'aeMonthly'] : ['activity', 'cpuQuarterly']));
  return [...L, 'staff', ...(A.staffDeclared && c.team.one ? ['salaryKind'] : [])];
}
export const missing = (c) => flow(c.answers, c).filter((k) => !HAS[k](c.answers));

const JOBS = [{ id: 'restaurant', ic: 'local_cafe' }, { id: 'restaurationRapide', ic: 'lunch_dining' }, { id: 'alimentation', ic: 'local_grocery_store' }, { id: 'boulangerie', ic: 'bakery_dining' }, { id: 'autreCommerce', ic: 'checkroom' }, { id: 'coiffure', ic: 'content_cut' }, { id: 'nettoyage', ic: 'local_laundry_service' }, { id: 'reparation', ic: 'handyman' }, { id: 'materiaux', ic: 'inventory_2' }, { id: 'transport', ic: 'local_shipping' }, { id: 'artisanat', ic: 'category' }, { id: 'autreService', ic: 'room_service' }];
/* Chaque question. pick : la réponse d'aujourd'hui ; likely : ce que la caisse laisse penser ; idk : ce qu'on prend sinon. */
const Q = {
  regime: ({ A, c, x }) => {
    const over = (k, sub) => (c.guess.over[k] ? x.w('d_over', { m: x.u.m(c.guess.caps[k]) }) : x.w(sub));
    return { pick: !A.regime ? null : own(A) ? 'own' : firm(A) ? 'company' : A.regime, idk: { to: 'papers' }, opts: [
      { id: 'ae', ic: 'person', name: x.w('o_ae'), sub: over('ae', 'd_ae'), set: { regime: 'ae', company: false } }, { id: 'cpu', ic: 'percent', name: x.w('o_cpu'), sub: over('cpu', 'd_cpu'), set: { regime: 'cpu', company: false } },
      { id: 'own', ic: 'calculate', name: x.w('o_own'), sub: x.w('d_own'), ...(c.guess.over.rns ? { set: { regime: 'reel', company: false } } : { mine: true }) }, { id: 'company', ic: 'apartment', name: x.w('o_company'), sub: x.w('d_company'), set: { regime: 'reel', company: true } }, { id: 'none', ic: 'storefront', name: x.w('o_none'), sub: x.w('d_none'), set: { regime: 'none', company: false } }] };
  },
  papers: ({ x, c }) => ({ opts: [
    { id: 'ae', ic: 'contacts', name: x.w('p_ae'), sub: x.w('o_ae'), set: { regime: 'ae', company: false } }, { id: 'company', ic: 'apartment', name: x.w('p_company'), sub: x.w('o_company'), set: { regime: 'reel', company: true } }, { id: 'own', ic: 'calculate', name: x.w('p_own'), sub: x.w('o_own'), ...(c.guess.over.rns ? { set: { regime: 'reel', company: false } } : { mine: true }) },
    { id: 'cpu', ic: 'receipt_long', name: x.w('p_cpu'), sub: x.w('o_cpu'), set: { regime: 'cpu', company: false } }, { id: 'none', ic: 'storefront', name: x.w('p_none'), sub: x.w('o_none'), set: { regime: 'none', company: false } }] }),
  own: ({ A, c, x }) => ({ pick: A.regime === 'rns' ? 'rns' : own(A) ? 'reel' : null, idk: { note: x.w('n_own'), set: { regime: 'reel', company: false } }, opts: [{ id: 'rns', ic: 'description', name: x.w('o_rns'), sub: x.w('d_rns', { m: x.u.m(c.guess.caps.rns) }), set: { regime: 'rns', company: false } }, { id: 'reel', ic: 'menu_book', name: x.w('o_reel'), sub: x.w('d_reel'), set: { regime: 'reel', company: false } }] }),
  trade: ({ A, c, x }) => ({ pick: A.family, likely: c.guess.family, opts: [{ id: 'commerce', ic: 'shopping_bag', name: x.w('o_commerce'), sub: x.w('d_share', { p: x.u.p(c.rates.commerce) }), set: { family: 'commerce' } }, { id: 'services', ic: 'room_service', name: x.w('o_services'), sub: x.w('d_share', { p: x.u.p(c.rates.services) }), set: { family: 'services' } }] }),
  aeMonthly: ({ A, x }) => ({ pick: A.aeMonthly == null ? null : A.aeMonthly ? 'month' : 'quarter', idk: { note: x.w('n_aeMonthly'), set: { aeMonthly: false } }, opts: [{ id: 'quarter', ic: 'calendar_clock', name: x.w('o_quarter'), sub: x.w('d_aeQuarter'), set: { aeMonthly: false } }, { id: 'month', ic: 'calendar_month', name: x.w('o_month'), sub: x.w('d_aeMonth'), set: { aeMonthly: true } }] }),
  activity: ({ A, c, x }) => { const L = JOBS.map((j) => ({ ...j, name: x.w('a_' + j.id), set: { activity: j.id } })), i = L.findIndex((j) => j.id === c.guess.activity); return { tiles: true, pick: A.activity, likely: c.guess.activity, opts: i > 0 ? [L[i], ...L.slice(0, i), ...L.slice(i + 1)] : L }; },
  cpuQuarterly: ({ A, x }) => ({ pick: A.cpuQuarterly == null ? null : A.cpuQuarterly ? 'four' : 'once', idk: { note: x.w('n_cpuQuarterly'), set: { cpuQuarterly: false } }, opts: [{ id: 'once', ic: 'event_available', name: x.w('o_once'), sub: x.w('d_once'), set: { cpuQuarterly: false } }, { id: 'four', ic: 'calendar_month', name: x.w('o_four'), sub: x.w('d_four'), set: { cpuQuarterly: true } }] }),
  vat: ({ A, c, x }) => {
    const g = c.guess, must = g.vatWhy === 'company', say = must || g.till > 0 || g.vat === true, why = must ? x.w('n_vatCompany') : g.till > 0 ? x.w('n_vatTill', { p: x.u.p(g.till) }) : g.vat == null ? x.w('n_vatNone') : x.w(g.vat ? 'n_vatOver' : 'n_vatUnder', { m: x.u.m(g.line) });
    return { pick: A.vat == null ? null : A.vat ? 'yes' : 'no', likely: must || g.till > 0 || g.vat != null ? (say ? 'yes' : 'no') : null, idk: { note: why, set: { vat: say } }, opts: [{ id: 'yes', ic: 'receipt_long', name: x.w('yes'), sub: g.till > 0 ? x.w('d_tillVat', { p: x.u.p(g.till) }) : null, set: { vat: true } }, { id: 'no', ic: 'block', name: x.w('no'), sub: g.till > 0 ? null : x.w('d_tillNone'), set: { vat: false } }] };
  },
  vatRate: ({ A, c, x }) => { const r = c.guess.rate, o = (n, ic) => ({ id: 'r' + n, ic, name: x.u.p(n), sub: x.w('d_rate' + n), set: { vatRate: n } }); return { pick: A.vatRate ? 'r' + A.vatRate : null, likely: 'r' + r, idk: { note: x.w('n_vatRate', { p: x.u.p(r) }), set: { vatRate: r } }, opts: [o(20, 'shopping_bag'), o(10, 'restaurant')] }; },
  tvaMonthly: ({ A, c, x }) => {
    const g = c.guess, from = x.u.m(g.monthlyFrom), why = g.monthlyWhy === 'new' ? x.w('n_rhythmNew') : g.monthlyWhy ? x.w(g.monthly ? 'n_rhythmOver' : 'n_rhythmUnder', { m: x.u.m(round(c.sales.year)) }) : x.w('n_rhythmNone');
    return { pick: A.tvaMonthly == null ? null : A.tvaMonthly ? 'month' : 'quarter', likely: g.monthly == null ? null : g.monthly ? 'month' : 'quarter', idk: { note: why, set: { tvaMonthly: g.monthly === true } }, opts: [{ id: 'month', ic: 'calendar_month', name: x.w('o_month'), sub: x.w('d_tvaMonth', { m: from }), set: { tvaMonthly: true } }, { id: 'quarter', ic: 'calendar_clock', name: x.w('o_quarter'), sub: x.w('d_tvaQuarter'), set: { tvaMonthly: false } }] };
  },
  vatCredit: ({ A, c, x }) => ({ vars: { a: c.last.name }, pick: A.vatCredit == null ? null : A.vatCredit > 0 ? 'yes' : 'no', idk: { note: x.w('n_vatCredit'), set: { vatCredit: null, vatCreditFrom: null } }, opts: [{ id: 'no', ic: 'payments', name: x.w('no'), sub: x.w('d_noCredit'), set: { vatCredit: 0, vatCreditFrom: c.last.from } }, { id: 'yes', ic: 'account_balance_wallet', name: x.w('yes'), sub: x.w('d_credit'), more: 'amount' }] }),
  opened: () => ({ kind: 'date' }), dependents: () => ({ kind: 'count' }),
  staff: ({ A, c, x }) => ({ help: c.team.paid ? x.w('h_staff', { n: x.u.n(c.team.paid) }) : x.w('h_staff0'), pick: A.staffDeclared == null ? null : A.staffDeclared ? 'yes' : 'none', opts: [{ id: 'yes', ic: 'verified_user', name: x.w('yes'), sub: x.w('d_staffYes'), set: { staffDeclared: true } }, { id: 'hidden', ic: 'gpp_maybe', name: x.w('o_staffNo'), set: { staffDeclared: false } }, { id: 'none', ic: 'person', name: x.w('o_staffNone'), set: { staffDeclared: false } }] }),
  salaryKind: ({ A, c, x }) => ({ vars: { m: x.u.m(c.team.one.pay), a: c.team.one.name }, pick: A.salaryKind, likely: 'net', idk: { note: x.w('n_salaryKind'), set: { salaryKind: 'net' } }, opts: [{ id: 'net', ic: 'payments', name: x.w('o_net'), sub: x.w('d_net'), set: { salaryKind: 'net' } }, { id: 'gross', ic: 'receipt_long', name: x.w('o_gross'), sub: x.w('d_gross'), set: { salaryKind: 'gross' } }] }),
};
/* « Environ » : deux chiffres suffisent pour comprendre. */
const round = (v) => { const p = 10 ** Math.max(0, String(Math.round(v)).length - 2); return Math.round(v / p) * p; };
/* « TVA et impôt retenu sur les salaires » : une minuscule au milieu de la phrase, sauf pour un sigle. */
const low = (s) => (/^.[A-Z]/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
/* « est-il », « avez-vous » : jamais coupés au trait d'union en fin de ligne. */
const whole = (t) => String(t).split(/(\S+-\S+)/).map((s, i) => (i % 2 ? h('span', { class: 'nb' }, s) : s));
const nap = (ms) => new Promise((ok) => setTimeout(ok, ms)), LEAN = new Set(['vat', 'tvaMonthly', 'vatCredit', 'recap']);

/* onend() : retour à la page des impôts. o : { at: une question précise, once: y répondre puis revenir aussitôt, from: ouvert depuis la page des impôts, donc on y revient } */
export function interview(x, onend, o = {}) {
  const el = h('section', { class: 'iv' }), S = { x, c: null, A: {}, D: null, mine: false, step: '', edit: false, papers: false, fresh: false }; let todo = {}, sending = null, bad = null, turn = 0;
  const back = h('button', { type: 'button', class: 'ib', 'aria-label': x.w('back'), onclick: () => goBack() }, icon('arrow_back')), segs = h('div', { class: 'ivp', 'aria-hidden': 'true' }), head = h('div', { class: 'ivq' }), pay = h('div', { class: 'ivn', role: 'status' }), body = h('div', { class: 'ivb' });
  const top = h('div', { class: 'hero ivh' }, glow(), h('div', { class: 'ivt' }, back, segs), head, pay), live = () => el.isConnected;

  /* ── ce que Kiwi sait, relu après chaque réponse ── */
  async function read(had) { const [p, d] = had || await x.call([{ name: 'taxes', args: { what: 'profile' } }, { name: 'taxes', args: { what: 'dates' } }]); if (!p.card) return p.ask || 'failed'; S.c = p.card; S.D = d.card || null; if (!Object.keys(todo).length) S.A = { ...p.card.answers }; return null; }
  async function start() {
    if (!o.first) { el.classList.add('wait'); el.replaceChildren(...waitTalk()); } const err = await read(o.first); o.first = null; await x.lifted(); el.classList.remove('wait');
    if (err) { el.replaceChildren(h('div', { class: 'cols' }, h('div', { class: 'card calm' }, icon('cloud_off'), h('span', null, x.w(err === 'offline' ? 'offline' : err === 'owner-only' ? 'ownerOnly' : 'failed')), btn(x.w('retry'), { cls: 'sm', onclick: start })))); return; }
    el.replaceChildren(top, body); if (o.at && S.c.done && flow(S.A, S.c).includes(o.at)) { S.edit = true; show(o.at); } else show(missing({ ...S.c, answers: S.A })[0] || 'recap');
  }
  /* Les réponses partent dans l'ordre ; une panne les garde toutes, et le dit. */
  function flush() {
    sending = sending || (async () => {
      while (Object.keys(todo).length) { const now = todo; todo = {}; const s = await x.save({ op: 'tax', answers: now }); if (!s.ok) { todo = { ...now, ...todo }; bad = s; break; } bad = null; }
      if (!bad) { const e = await read(); if (e) bad = { error: e }; } sending = null; if (live()) { money(); if (!bad && S.idle) S.idle(); }
    })(); return sending;
  }
  function answer(k, set, sure = true) {
    if (k === 'papers') k = 'regime'; const U = new Set(S.A.unsure || []), had = U.has(k); if (sure) U.delete(k); else U.add(k); const out = { ...set, ...(had === !sure ? {} : { unsure: U.size ? [...U] : null }) };
    for (const [n, v] of Object.entries(out)) if (v === null) delete S.A[n]; else S.A[n] = v; if (k === 'regime' || k === 'own') S.mine = false; S.papers = false; Object.assign(todo, out); S.fresh = true; flush(); next();
  }
  async function next() {
    const t = ++turn, m = flow(S.A, S.c, S.mine).find((k) => !HAS[k](S.A)) || 'recap'; el.classList.add('busy'); await Promise.all([nap(260), LEAN.has(m) ? sending : null]); el.classList.remove('busy'); if (t !== turn || !live()) return; if (LEAN.has(m) && bad) return; if (o.once && S.edit && m === 'recap') return onend(); S.edit = S.edit && m === 'recap' ? false : S.edit; show(m);
  }
  /* La touche Retour du téléphone recule d'une question ; steps() : combien de fois elle le peut avant de sortir d'ici. */
  const out = o.from ? 1 : 0; el.steps = () => (!S.c || !S.step ? out : S.papers ? 1 + out : S.step === 'recap' ? 1 : S.edit ? (o.once ? 1 : 2) : Math.max(0, flow(S.A, S.c, S.mine).indexOf(S.step)) + out); el.stepBack = () => goBack();
  function goBack() { const L = flow(S.A, S.c, S.mine), i = L.indexOf(S.step); if (S.papers) { S.papers = false; return show('regime', -1); } if (S.step === 'recap') return onend(); if (S.edit && o.once) return onend(); if (S.edit) { S.edit = false; S.mine = false; return show('recap', -1); } if (S.step === 'own') S.mine = false; if (i > 0) show(L[i - 1], -1); else if (o.from) onend(); }

  /* ── le prochain paiement, en haut ── */
  /* Tout ce qui tombe le même jour se paie le même jour : un seul montant, et le nom de chaque impôt. */
  const coming = () => { const R = S.D ? S.D.rows : [], r = R.find((k) => k.amount && !k.so_far) || R.find((k) => k.amount) || R[0]; if (!r) return null; const L = r.amount ? R.filter((k) => k.until === r.until && k.amount).sort((a, b) => b.amount - a.amount) : [r]; return { ...r, amount: L.reduce((t, k) => t + (k.amount || 0), 0), name: x.u.list(L.slice(0, 3).map((k, i) => (i ? low : (s) => s)(x.u.name('due', k.kind)))) }; };
  function money() {
    if (bad) { const s = bad; pay.className = 'ivn oh'; pay.replaceChildren(icon(s.error === 'offline' ? 'cloud_off' : 'info'), h('span', null, x.w(s.error === 'offline' ? 'offline' : s.status === 403 ? 'noRight' : 'saveFailed')), h('button', { type: 'button', onclick: () => { flush().then(() => { if (!bad && S.step !== 'recap') next(); }); } }, x.w('retry'))); pay.hidden = false; return; }
    const r = S.step !== 'recap' && S.A.regime && S.A.regime !== 'none' ? coming() : null, key = r ? [r.name, r.amount, r.until].join() : ''; pay.className = 'ivn'; pay.hidden = !r; if (!r || pay.dataset.k === key && pay.firstChild) return; pay.dataset.k = key;
    pay.replaceChildren(h('span', { class: 'ivm' }, h('small', null, x.w('iqNext')), h('b', null, r.amount ? x.u.m(Math.round(r.amount)) : r.name)), h('span', { class: 'ivd' }, h('b', null, r.amount ? r.name : cap(r.period || '')), h('small', null, x.w('payBefore', { d: x.u.d(r.until) }))));
  }
  function progress() { const L = flow({ ...S.A, vat: S.A.vat ?? true, staffDeclared: S.A.staffDeclared ?? true }, S.c, S.mine), i = S.step === 'recap' ? L.length : Math.max(0, L.indexOf(S.step)), n = L.length < 2 && S.step !== 'recap' ? 8 : L.length; segs.replaceChildren(...Array.from({ length: n }, (_, k) => h('i', { class: k < i ? 'on' : k === i ? 'at' : null }))); segs.hidden = S.step === 'recap' || S.edit; segs.parentNode.hidden = S.step === 'recap' && (S.fresh || S.A.regime === 'none'); const first = i === 0 && !S.papers; back.classList.toggle('no', S.step === 'recap' ? S.A.regime === 'none' : first && !S.edit && !o.from); }

  /* ── un écran ── */
  function show(k, dir = 1) {
    S.step = k; S.idle = null; S.papers = k === 'papers'; turn++; el.dataset.step = k; const way = dir > 0 ? 'fwd' : 'bwd'; progress(); money(); if (k === 'recap') recap(way); else ask(k, way);
    const st = el.getRootNode().querySelector && el.getRootNode().querySelector('.stage'); if (st) st.scrollTop = 0; const t = head.querySelector('h1'); if (t && S.fresh) t.focus({ preventScroll: true });
  }
  function ask(k, way) {
    const q = Q[k](S), vars = q.vars; let touched = false; const title = h('h1', { tabindex: -1 }, whole(x.w('q_' + k, vars)));
    head.className = 'ivq ' + way; head.replaceChildren(...(k === 'regime' && !S.edit ? [h('small', null, x.w('iqIntro'))] : []), title, h('p', null, q.help || x.w('h_' + k, vars)));
    const kids = q.kind === 'date' ? date() : q.kind === 'count' ? count() : options(k, q, () => { touched = true; }); body.className = 'ivb ' + way; body.replaceChildren(...kids.filter(Boolean));
    /* La relecture d'après une réponse peut changer la suggestion : on redessine si personne n'a encore touché. */
    S.idle = () => { if (S.step === k && !touched) { S.idle = null; ask(k, 'still'); } };
  }
  function options(k, q, touch) {
    const list = h('div', { class: q.tiles ? 'opts tiles2' : 'opts', role: 'radiogroup', 'aria-label': x.w('q_' + k, q.vars) }), foot = h('div', { class: 'ivf' });
    const B = q.opts.map((o2, i) => h('button', { type: 'button', role: 'radio', class: ['opt', o2.id === q.likely && 'likely'], 'aria-checked': String(o2.id === q.pick), style: { '--d': i * 45 + 'ms' }, onclick: () => {
      touch(); B.forEach((b, j) => b.setAttribute('aria-checked', String(j === i))); if (o2.more) { if (no) no.hidden = true; foot.replaceChildren(amount()); foot.querySelector('input').focus({ preventScroll: true }); foot.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' }); return; }
      if (o2.mine) { S.mine = true; S.papers = false; const t = ++turn; nap(220).then(() => { if (t === turn && live()) show('own'); }); return; } answer(k, o2.set);
    } }, o2.id === q.likely ? h('em', null, x.w('likely')) : null, h('span', { class: 'ri' }, icon(o2.ic)), h('span', { class: 'rn' }, h('b', null, o2.name), o2.sub ? h('small', null, o2.sub) : null), h('i', { class: 'dotc' }, icon('check'))));
    list.append(...B); const no = q.idk && h('button', { type: 'button', class: 'idk', 'aria-expanded': 'false', onclick: () => { touch(); if (q.idk.to) return show(q.idk.to); no.setAttribute('aria-expanded', 'true'); const go = btn(x.w('goOn'), { kind: 'solid', onclick: () => answer(k, q.idk.set, false) }); foot.replaceChildren(h('div', { class: 'note tell' }, icon('lightbulb'), h('span', null, q.idk.note)), go); go.focus({ preventScroll: true }); foot.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }); } }, icon('help'), x.w('idk'));
    if (q.pick === 'yes' && k === 'vatCredit') { foot.append(amount()); no.hidden = true; } return [list, no || null, foot];
  }
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  /* Le crédit de TVA : un montant, comme écrit sur la déclaration. */
  function amount() {
    const v = S.A.vatCredit > 0 ? String(S.A.vatCredit).replace('.', x.lang === 'en' ? '.' : ',') : '', input = h('input', { type: 'text', inputmode: 'decimal', dir: 'ltr', value: v, autocomplete: 'off', 'aria-label': x.w('creditAmount'), oninput: () => check(), onkeydown: (e) => { if (e.key === 'Enter' && !go.disabled) go.click(); } }), read_ = () => Number(input.value.replace(/[\s\u202f\u00a0]/g, '').replace(',', '.'));
    const go = btn(x.w('goOn'), { kind: 'solid', onclick: () => answer('vatCredit', { vatCredit: Math.round(read_() * 100) / 100, vatCreditFrom: S.c.last.from }) }), check = () => { const n = read_(); go.disabled = !(n > 0 && n < 1e9); }; check();
    return h('div', { class: 'spend ivs' }, h('label', { class: 'fld lead' }, h('span', null, `${x.w('creditAmount')} (${x.cur})`), input), go);
  }
  /* L'ouverture : l'année, puis le mois ; au-delà de quatre ans, le mois ne change plus rien. */
  function date() {
    const y0 = S.c.year, now = S.A.startedOn || '', years = h('div', { class: 'pills', role: 'radiogroup', 'aria-label': x.w('q_opened') }), months = h('div', { class: 'ivf' }); const L = [y0, y0 - 1, y0 - 2, y0 - 3];
    const pick = (y, quiet) => { B.forEach((b, i) => b.setAttribute('aria-checked', String(L[i] === y))); const last = y === y0 ? +x.today.slice(5, 7) : 12, two = (n) => String(n).padStart(2, '0'), save = (n, sure) => answer('opened', { startedOn: `${y}-${two(n)}`, older: null }, sure);
      months.replaceChildren(h('h2', null, x.w('whichMonth', { a: y })), h('div', { class: 'months' }, Array.from({ length: 12 }, (_, i) => h('button', { type: 'button', disabled: i + 1 > last, 'aria-checked': String(now === `${y}-${two(i + 1)}`), role: 'radio', onclick: (e) => { e.currentTarget.setAttribute('aria-checked', 'true'); save(i + 1); } }, cap(x.mon(`${y}-${two(i + 1)}`))))), h('button', { type: 'button', class: 'idk', onclick: () => save(1, false) }, icon('help'), x.w('idk'))); if (!quiet) months.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }); };
    const B = L.map((y) => h('button', { type: 'button', role: 'radio', 'aria-checked': 'false', onclick: () => pick(y) }, String(y))); years.append(...B, h('button', { type: 'button', role: 'radio', 'aria-checked': String(S.A.older === true), onclick: (e) => { B.forEach((b) => b.setAttribute('aria-checked', 'false')); e.currentTarget.setAttribute('aria-checked', 'true'); answer('opened', { older: true, startedOn: null }); } }, x.w('beforeYear', { a: y0 - 3 })));
    if (now && L.includes(+now.slice(0, 4))) pick(+now.slice(0, 4), true); return [years, months];
  }
  /* Les personnes à charge : six au plus comptent, chacune enlève la même somme. */
  function count() {
    const F = S.c.family, most = Math.round(F.max / F.each); let n = Math.min(most, S.A.dependents || 0); const num = h('strong', null), off = h('p', { class: 'ivo' }), P = Array.from({ length: most }, (_, i) => h('button', { type: 'button', 'aria-label': x.w('v_people', { n: x.u.n(i + 1) }), onclick: () => set(n === i + 1 ? i : i + 1) }, icon('person')));
    const less = h('button', { type: 'button', class: 'ib', 'aria-label': x.w('fewer'), onclick: () => set(n - 1) }, icon('remove')), more = h('button', { type: 'button', class: 'ib', 'aria-label': x.w('morePeople'), onclick: () => set(n + 1) }, icon('add'));
    const set = (v) => { n = Math.max(0, Math.min(most, v)); num.textContent = x.u.n(n); off.textContent = n ? x.w('offTax', { m: x.u.m(n * F.each) }) : x.w('noneDep'); off.classList.toggle('zero', !n); P.forEach((b, i) => b.classList.toggle('on', i < n)); less.disabled = !n; more.disabled = n === most; }; set(n);
    return [h('div', { class: 'card ivc' }, h('div', { class: 'step3' }, less, num, more), h('div', { class: 'folk' }, P), off), btn(x.w('goOn'), { kind: 'solid', cls: 'wide', onclick: () => answer('dependents', { dependents: n }) })];
  }

  /* ── le résumé ── */
  const SAY = {
    regime: (A) => x.u.name('regime', firm(A) ? 'is' : A.regime === 'reel' ? 'rnr' : A.regime), trade: (A) => x.w('o_' + A.family), aeMonthly: (A) => x.w(A.aeMonthly ? 'o_month' : 'o_quarter'), activity: (A) => x.w('a_' + (JOBS.some((j) => j.id === A.activity) ? A.activity : S.c.guess.activity)), cpuQuarterly: (A) => x.w(A.cpuQuarterly ? 'o_four' : 'o_once'), vat: (A) => x.w(A.vat ? 'v_vatYes' : 'v_vatNo'), vatRate: (A) => x.u.p(A.vatRate), tvaMonthly: (A) => x.w(A.tvaMonthly ? 'o_month' : 'o_quarter'), vatCredit: (A) => (A.vatCredit > 0 ? (Number.isInteger(A.vatCredit) ? x.u.m(A.vatCredit) : x.u.n(A.vatCredit, 2) + '\u00a0' + x.cur) : x.w('v_none')),
    opened: (A) => (A.older ? x.w('v_older') : cap(x.u.month(A.startedOn.slice(0, 7)))), dependents: (A) => (A.dependents ? x.w('v_people', { n: x.u.n(A.dependents) }) : x.w('v_none')), staff: (A) => x.w(A.staffDeclared ? 'yes' : 'v_none'), salaryKind: (A) => x.w(A.salaryKind === 'gross' ? 'v_gross' : 'v_net'),
  };
  const CHECK = { cap: (k) => x.w('c_cap', { y: k.of, a: x.u.m(Math.round(k.year)), b: x.u.m(k.cap) }), vat: (k) => (k.company ? x.w('c_vatCompany') : x.w('c_vat', { m: x.u.m(k.cap) })), till: (k) => x.w('c_till', { p: x.u.p(k.rate) }), rhythm: () => x.w('c_rhythm', { m: x.u.m(S.c.guess.monthlyFrom) }), staff: (k) => x.w('c_staff', { n: x.u.n(k.n) }), salaries: () => x.w('c_salaries') };
  function recap(way) {
    const A = S.A, c = S.c, L = flow(A, c).filter((k) => k !== 'own'), left = missing({ ...c, answers: A }).length, none = A.regime === 'none', r = none ? null : coming(), big = h('strong', null), after = h('p', { class: 'hd' });
    head.className = 'ivq end ' + way; head.replaceChildren(h('h1', { tabindex: -1 }, x.w(S.fresh ? 'recapDone' : 'recapTitle')), h('div', { class: 'hn' }, h('small', null, x.w(none ? 'noneTitle' : r ? 'iqNext' : 'noDates')), r || none ? big : null), after);
    if (r) { big.replaceChildren(...(r.amount ? [x.u.n(Math.round(r.amount)), h('span', null, x.cur)] : [r.name])); if (!r.amount) big.className = 'none'; after.replaceChildren(before(r.until, x), ' ', h('span', { class: 'soft' }, r.amount ? r.name : cap(r.period || ''))); }
    const rows = h('div', { class: 'card answers' }, h('header', null, h('h3', null, x.w('recapText'))), L.map((k) => { const ok = HAS[k](A), q = Q[k](S), known = ok && !(k === 'vatCredit' && A.vatCredit == null); return h('button', { type: 'button', class: ['row', !ok && 'todo'], onclick: () => { S.edit = true; show(k); } }, h('span', { class: 'rn' }, h('small', null, x.w('r_' + k, q.vars)), h('b', null, known ? SAY[k](A) : x.w('toSay'))), known && (doubt(A, k) || (k === 'regime' && doubt(A, 'own'))) ? h('span', { class: 'tag' }, x.w('unsureTag')) : null, icon('chevron_right', 'flip')); }));
    const warn = c.checks.map((k) => h('div', { class: 'note warn' }, icon('warning'), h('span', null, CHECK[k.id](k), k.id === 'salaries' && x.host && x.host.page ? h('button', { type: 'button', class: 'lk', onclick: () => x.openPage('team') }, x.w('openTeam')) : null)));
    const go = left ? btn(x.w('finish'), { kind: 'solid', cls: 'wide', onclick: () => { S.edit = false; next(); } }) : none ? null : btn(x.w('seeTaxes'), { kind: 'solid', cls: 'wide', onclick: () => onend() }), slot = h('div', { class: 'ivx' });
    body.className = 'ivb ' + way; body.replaceChildren(...[left ? h('p', { class: 'fine lead2' }, x.w('toFinish', { n: x.u.n(left) })) : null, ...warn, go, slot, rows, wipe()].filter(Boolean)); if (none) register(big, after, slot);
  }
  /* « Tout effacer » demande une fois, à sa place. */
  function wipe() {
    const box = h('div', { class: 'wipe' }), ask1 = () => box.replaceChildren(h('button', { type: 'button', class: 'idk', onclick: () => box.replaceChildren(h('span', null, x.w('wipeSure')), btn(x.w('yes'), { cls: 'sm', onclick: all }), btn(x.w('no'), { cls: 'sm', onclick: ask1 })) }, icon('delete'), x.w('wipe')));
    async function all() { Object.assign(todo, Object.fromEntries(Object.keys(S.A).map((k) => [k, null]))); S.A = {}; S.fresh = false; S.edit = false; await flush(); if (!bad && live()) show('regime', -1); } ask1(); return box;
  }
  /* Pas encore déclaré : ce que coûterait chaque statut avec ces ventes, et ce que la loi offre à qui se déclare. */
  async function register(big, after, slot) {
    const t = turn, [y, l] = await x.call([{ name: 'taxes', args: { what: 'year' } }, { name: 'tax_rule', args: { topics: ['law_2027_late_start'] } }]); if (t !== turn || !live()) return; const best = y.card && y.card.rows.filter((r) => r.open).sort((a, b) => a.now - b.now)[0], rule = l.facts && l.facts.rules && l.facts.rules[0];
    if (best) { big.replaceChildren(x.u.n(Math.round(best.now)), h('span', null, x.cur)); after.replaceChildren(x.w('noneText')); } slot.replaceChildren(...[rule ? h('div', { class: 'note' }, icon('gavel'), h('span', null, rule.text, rule.url ? h('a', { class: 'lk', href: rule.url, target: '_blank', rel: 'noopener' }, rule.source || rule.url) : null)) : null, y.card ? cardFor(y.card, x) : null].filter(Boolean));
  }
  start(); return el;
}
