/* Kiwi AI · la page des impôts : combien, quand, et ce qu'il reste à faire avant de déposer.
 *
 * En haut, le prochain paiement et ceux des 45 jours qui viennent ; dessous, sa fiche ; à côté, toutes les dates.
 * « C'est déposé » (filing.mjs) fait avancer le haut et les dates sans toucher à la fiche, où l'on peut annuler. */
import { h, icon, glow } from './dom.mjs';
import { waitTax, waitTalk, pour } from './wait.mjs';
import { cardFor } from './cards.mjs';
import { big, btn } from './parts.mjs';
import { timeline, before } from './cards-tax.mjs';
import { interview as talkTax } from './interview.mjs';
import { forBooks } from './files.mjs';

const ASK = { ae: { what: 'auto_entrepreneur' }, tva: { what: 'vat' }, cnss: { what: 'cnss' }, 'ir-salaires': { what: 'cnss' }, cm: { what: 'minimum' }, ir: { what: 'income' }, is: { what: 'income' } };
/* La période d'une ligne se lit dans son nom : « tva:2026-11 », « ae:2026-T4 », « ir:2026 ». */
const periodIn = (id) => { const m = /:(\d{4})(?:-(?:(\d{2})|T([1-4])))?$/.exec(id || ''); return m ? (m[2] ? `${m[1]}-${m[2]}` : m[3] ? `${m[1]}-q${m[3]}` : m[1]) : null; };
const argsFor = (r) => { const p = periodIn(r.id); return { ...ASK[r.kind], ...(p ? { period: p } : {}) }; };
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10), byDate = (a, b) => (a.until < b.until ? -1 : a.until > b.until ? 1 : (b.amount || 0) - (a.amount || 0));

export function taxView(x) {
  const el = h('div', { class: 'taxes' }), name = () => h('div', { class: 'title', 'aria-hidden': 'true' }, x.w('taxes')); let top = null, when = null, busy = 0, next_ = null, drawn = 0, told = '', met = false; const bare = () => !met && x.bare();
  const dates = async () => (await x.call([{ name: 'taxes', args: { what: 'dates' } }]))[0];
  /* Tout ce que la page montre, lu d'un trait. Un commerce qui n'a pas encore dit comment il est déclaré : sa première question, tout de suite. */
  async function read(pick) {
    const profile = { name: 'taxes', args: { what: 'profile' } }, [D, P] = await x.call([{ name: 'taxes', args: { what: 'dates' } }, ...(bare() ? [profile] : [])]), c = D.card;
    if (D.ask === 'tax-profile-missing' || (c && (!c.regime || !(c.rows.length + c.filed.length)))) return { D, talk: [P || (await x.call([profile]))[0], D] }; if (!c) return { D };
    const rows = [...c.rows].sort(byDate), all = [...rows, ...c.filed.map((r) => ({ ...r, done: true }))], first = (pick && all.find((r) => r.id === pick.id)) || next(rows) || all[0], [main, year] = await fetchCard(first, { name: 'taxes', args: { what: 'year' } }); return { D, main, year };
  }
  const recent = (t) => Date.now() - t < 9e4 && t > x.since(), ahead = () => { if (drawn || next_ || asking()) return; const a = next_ = { at: Date.now(), p: read(), v: null }; a.p.then((v) => { a.v = v; }, () => { if (next_ === a) next_ = null; }); };
  /* Déjà à l'écran et à jour : rien ne bouge. Un entretien en cours reste à sa question. */
  async function load(pick) {
    if (pick && pick.ask) return interview(pick.ask, pick.id); if (!pick && (asking() || (drawn && recent(drawn)))) return;
    const n = ++busy, blank = !el.querySelector('.hero.tx'), had = !pick && next_ && recent(next_.at) ? next_ : null; next_ = null; if (had && had.v) return draw(had.v, blank, true); if (blank) el.replaceChildren(...(bare() ? [name(), h('section', { class: 'iv wait' }, waitTalk())] : waitTax(x))); el.classList.add('wait');
    const got = await (had ? had.p : read(pick)); await x.lifted(); if (n === busy) draw(got, blank, false, pick);
  }
  /* ready : tout était lu d'avance, la page arrive entière, sans places vides ni entrée. */
  function draw(got, blank, ready, pick) {
    const { D, main, year } = got, c = D.card; if (got.talk) return interview(undefined, undefined, got.talk);
    if (!c) { drawn = 0; el.classList.remove('wait'); el.replaceChildren(h('div', { class: 'card calm' }, icon(D.ask === 'owner-only' ? 'lock' : 'cloud_off'), h('span', null, x.say('taxes', D)), btn(x.w('retry'), { cls: 'sm', onclick: () => load(pick) }))); return; }
    el.classList.remove('wait'); drawn = Date.now(); const now = JSON.stringify([c, main, year]); if (!blank && now === told) return; told = now; const slot = h('div', { class: 'slot' }, cardFor(main, x));
    const open = async (r) => { slot.classList.add('wait'); const [m] = await fetchCard(r); slot.classList.remove('wait'); if (m) slot.replaceChildren(cardFor(m, x)); slot.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); };
    x.refiled = async () => { if (!el.isConnected) return; const E = await dates(); await x.lifted(); if (E.card && el.isConnected && when) { const t = hero(E.card), w = calendar(E.card, open); top.replaceWith(t); when.replaceWith(w); top = t; when = w; } };
    when = calendar(c, open);
    const page = h('div', null, h('h1', { class: 'title' }, x.w('taxes')), hero(c), h('div', { class: 'cols' }, h('div', { class: 'colA' }, c.left ? h('button', { type: 'button', class: 'card unfinished', onclick: () => interview() }, h('span', { class: 'ri' }, icon('checklist')), h('span', { class: 'rn' }, h('b', null, x.w('toFinish', { n: x.u.n(c.left) })), h('small', null, x.w('toFinishWhy'))), icon('chevron_right', 'flip')) : null, slot), h('div', { class: 'colB' }, when, year ? cardFor(year, x) : null, forBooks(x), btn(x.w('changeAnswers'), { ic: 'tune', cls: 'wide', onclick: () => interview() })))); if (ready && blank) el.replaceChildren(...page.childNodes); else pour(el, page, blank); top = el.querySelector('.hero');
  }
  /* La fiche d'une ligne : son calcul quand Kiwi en a un, sinon ce que c'est et quand. */
  async function fetchCard(r, ...more) {
    const own = !ASK[r.kind], R = await x.call([...(own ? [] : [{ name: 'taxes', args: argsFor(r) }]), ...more]), cards = R.map((y) => y.card || null), plain = { type: 'due', id: r.id, kind: r.kind, until: r.until, amount: r.amount || 0, filed: r.done ? { at: r.at || Date.parse(x.today) } : null };
    return own ? [plain, ...cards] : [cards[0] && cards[0].type !== 'note' ? cards[0] : plain, ...cards.slice(1)];
  }
  const next = (rows) => rows.find((r) => r.amount && !r.so_far) || rows[0];
  /* Le haut de la page : ce qui part dans les 45 jours, et le premier à payer. */
  function hero(c) {
    const rows = [...c.rows].sort(byDate), first = next(rows), soon = rows.filter((r) => r.amount && r.until <= addDays(x.today, 45)), sum = soon.reduce((t, r) => t + r.amount, 0);
    return h('section', { class: 'hero tx' }, glow(), h('div', { class: 'hl' }, h('h1', null, x.w('taxes')), sum > 0 ? h('div', { class: 'hn' }, h('small', null, x.w(soon.some((r) => r.estimate) ? 'next45about' : 'next45')), h('strong', null, x.u.n(Math.round(sum)), h('span', null, x.cur))) : h('div', { class: 'hn' }, h('strong', { class: 'none' }, x.w(first ? 'nothing45' : 'allFiled'))),
      first ? h('p', { class: 'hd' }, before(first.until, x), ' ', h('span', { class: 'soft' }, first.amount ? x.w('nameIs', { a: x.u.name('due', first.kind), m: x.u.m(Math.round(first.amount)) }) : x.u.name('due', first.kind))) : null), coming(soon, x));
  }
  const calendar = (c, open) => h('section', { class: 'card tax' }, h('header', null, h('h3', null, x.w('datesTitle'))), timeline([...[...c.rows].sort(byDate).slice(0, 7), ...c.filed.map((r) => ({ ...r, done: true }))].sort(byDate), x, open));
  /* L'entretien : une question par écran, des mots de tous les jours, jamais un sigle seul. */
  function interview(at, id, first) { busy++; drawn = 0; told = ''; el.classList.remove('wait'); const iv = talkTax(x, () => { met = true; iv.remove(); load(id ? { id } : null); }, { at, once: !!at && at !== 'recap', from: !!top, first }); el.replaceChildren(name(), iv); }
  const asking = () => { const iv = el.querySelector('.iv'); return iv && iv.steps ? iv : null; };
  return { el, load, ahead, steps: () => (asking() ? asking().steps() : 0), stepBack: () => asking().stepBack() };
}
/* Ce qui tombe, date par date : la hauteur dit le montant. */
function coming(rows, x) {
  const by = new Map(); for (const r of rows) by.set(r.until, (by.get(r.until) || 0) + r.amount);
  const L = [...by].slice(0, 5); if (L.length < 2) return null; const top = Math.max(...L.map((a) => a[1]));
  return h('div', { class: 'day db' }, L.map(([d, v], i) => h('div', { class: 'dc' }, h('b', null, x.u.n(Math.round(v))), h('i', { style: { height: Math.max(4, v / top * 100) + '%', '--d': i * 70 + 'ms' } }), h('small', null, `${+d.slice(8)} ${x.mon(d)}`))));
}
export { big };
