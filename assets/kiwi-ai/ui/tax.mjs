/* Kiwi AI · les impôts. Trois questions simples, puis une page qui dit : combien, quand, et comment payer moins
 * en restant dans la règle. */
import { h, icon } from './dom.mjs';
import { cardFor } from './cards.mjs';
import { big, btn } from './parts.mjs';
import { timeline, before } from './cards-tax.mjs';
import { interview as talkTax } from './interview.mjs';

const ASK = { ae: { what: 'auto_entrepreneur' }, tva: { what: 'vat' }, cnss: { what: 'cnss' }, 'ir-salaires': { what: 'cnss' }, cm: { what: 'minimum' } };
/* La période d'une ligne se lit dans son nom : « tva:2026-11 », « ae:2026-T4 ». */
const periodIn = (id) => { const m = /:(\d{4})-(?:(\d{2})|T([1-4]))$/.exec(id || ''); return m ? (m[2] ? `${m[1]}-${m[2]}` : `${m[1]}-q${m[3]}`) : null; };
const argsFor = (r) => { const p = ASK[r.kind] && periodIn(r.id); return { ...(ASK[r.kind] || { what: 'dates' }), ...(p ? { period: p } : {}) }; };
export function taxView(x) {
  const el = h('div', { class: 'taxes' });
  async function load(pick) {
    el.classList.add('wait');
    const [D] = await x.call([{ name: 'taxes', args: { what: 'dates' } }]); if (D.ask === 'tax-profile-missing' || (D.card && (!D.card.regime || !D.card.rows.length))) return interview();
    if (!D.card) { el.replaceChildren(h('p', { class: 'fine' }, x.say('taxes', D))); return; }
    const rows = [...D.card.rows].sort((a, b) => (a.until < b.until ? -1 : a.until > b.until ? 1 : (b.amount || 0) - (a.amount || 0))), first = pick && rows.find((r) => r.kind === pick.kind && r.until === pick.until) || rows.find((r) => r.amount && !r.so_far) || rows[0];
    const [main, year] = await x.call([{ name: 'taxes', args: argsFor(first) }, { name: 'taxes', args: { what: 'year' } }]);
    el.classList.remove('wait'); const sum = rows.filter((r) => r.amount && r.until <= addDays(x.today, 45)).reduce((t, r) => t + r.amount, 0);
    const slot = h('div', { class: 'slot' }, cardFor(main.card, x));
    const open = async (r) => { slot.classList.add('wait'); const [m] = await x.call([{ name: 'taxes', args: argsFor(r) }]); slot.classList.remove('wait'); if (m.card) slot.replaceChildren(cardFor(m.card, x)); slot.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    el.replaceChildren(h('section', { class: 'hero tx' }, h('div', { class: 'glow' }), h('div', { class: 'hl' }, h('h1', null, x.w('taxes')), h('div', { class: 'hn' }, h('small', null, x.w('next45')), h('strong', null, x.u.n(Math.round(sum)), h('span', null, x.cur))), h('p', { class: 'hd' }, before(first.until, x), ' ', h('span', { class: 'soft' }, first.amount ? x.w('nameIs', { a: x.u.name('due', first.kind), m: x.u.m(Math.round(first.amount)) }) : x.u.name('due', first.kind)))), coming(rows, x)),
      h('div', { class: 'cols' }, h('div', { class: 'colA' }, D.card.left ? h('button', { type: 'button', class: 'card unfinished', onclick: () => interview() }, h('span', { class: 'ri' }, icon('checklist')), h('span', { class: 'rn' }, h('b', null, x.w('toFinish', { n: x.u.n(D.card.left) })), h('small', null, x.w('toFinishWhy'))), icon('chevron_right', 'flip')) : null, slot), h('div', { class: 'colB' }, h('section', { class: 'card tax' }, h('header', null, h('h3', null, x.w('datesTitle'))), timeline(rows.slice(0, 7), x, open)), year && year.card ? cardFor(year.card, x) : null, btn(x.w('changeAnswers'), { ic: 'tune', cls: 'wide', onclick: () => interview() }))));
  }
  /* L'entretien : une question par écran, des mots de tous les jours, jamais un sigle seul. */
  function interview() { el.classList.remove('wait'); el.replaceChildren(talkTax(x, () => load())); }
  load.el = el; return { el, load };
}
/* Ce qui tombe, date par date : la hauteur dit le montant. */
function coming(rows, x) {
  const by = new Map(); for (const r of rows) if (r.amount && r.until <= addDays(x.today, 45)) by.set(r.until, (by.get(r.until) || 0) + r.amount);
  const L = [...by].slice(0, 5); if (L.length < 2) return null; const top = Math.max(...L.map((a) => a[1]));
  return h('div', { class: 'day db' }, L.map(([d, v], i) => h('div', { class: 'dc' }, h('b', null, x.u.n(Math.round(v))), h('i', { style: { height: Math.max(4, v / top * 100) + '%', '--d': i * 70 + 'ms' } }), h('small', null, `${+d.slice(8)} ${x.mon(d)}`))));
}
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export { big };
