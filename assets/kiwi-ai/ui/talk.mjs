/* Kiwi AI · la conversation. Une question à droite, la réponse à gauche : ce que Kiwi a regardé, la
 * phrase, la fiche, et deux ou trois suites. Le K s'éclaire tant qu'il travaille. */
import { h, icon, mark, mirror, rich, reads } from './dom.mjs';
import { cardFor } from './cards.mjs';
import { btn } from './parts.mjs';
import { shotButton } from './scan.mjs';
import { follow, starters } from '../core/next.mjs';

const STEP = { sales: 's_sales', why_changed: 's_why', item: 's_item', menu_review: 's_menu', stock: 's_stock', profit: 's_money', margin_trend: 's_money', expenses: 's_money', supplier_prices: 's_money', cash_ahead: 's_money', owed: 's_money', cheques: 's_money', calc: 's_money', team: 's_team', cancellations: 's_team', salary: 's_team', shop_info: 's_shop', customers: 's_people', forecast: 's_ahead', goal: 's_ahead', taxes: 's_tax', tax_rule: 's_tax', memory: 's_keep', today_list: 's_sales' };
export const stepName = (tool, x) => x.w(STEP[tool] || 's_do');
export function talkView(x, old = null, shop = null) {
  const list = h('div', { class: 'thread', role: 'log', 'aria-live': 'polite' }), el = h('div', { class: 'talk' }, list);
  const T = { el, list, user, answer, id: (old && old.id) || Date.now().toString(36) + Math.random().toString(36).slice(2, 6), turns: [], prev: null, keep, said };
  /* Une page vide accueille : quoi demander, et de quoi commencer d'un doigt. */
  let blank = old ? null : h('div', { class: 'blank' }, mark('xl'), h('h2', null, x.w('askWhat')), h('div', { class: 'asks' }, h('div', null, starters(shop || {}, x.lang).map((s) => h('button', { type: 'button', onclick: () => x.run(s.name, s.args, s.label) }, icon(s.icon), h('span', null, s.label)))))); if (blank) list.append(blank);
  /* pics : combien de photos partent avec. Une conversation rouverte n'a plus les images : elle garde le mot. */
  function user(text, pics = 0) { if (blank) { blank.remove(); blank = null; } const shots = Array.from({ length: pics }, () => shotButton(x)), b = h('div', { class: 'me' }, pics ? h('div', { class: ['shots', pics > 1 && 'many'] }, shots.map((s) => s.el)) : h('div', { class: 'bubble', dir: reads(text) }, String(text).replace(/ ([?!:;»])/g, '\u00a0$1'))); b.shots = shots; list.append(b); return b; }
  /* Ce qu'on garde d'un échange : de quoi comprendre « et hier ? », de quoi rouvrir la conversation demain. */
  function keep(t) { T.turns.push(t); if (t.calls.length) T.prev = { calls: t.calls, focus: t.focus || null, about: t.about ?? null, lang: t.lang, held: t.held || null }; else if (t.general) T.prev = null; }
  /* Les trois derniers échanges, pour l'IA. */
  function said() { return T.turns.slice(-3).flatMap((t) => [{ role: 'user', text: t.q, ...(t.general ? { general: true } : {}) }, { role: 'kiwi', text: t.text.slice(0, 900), calls: t.calls.slice(0, 3), ...(t.general ? { general: true } : {}) }]); }
  /* Une réponse qui s'écrit : étapes, texte, fiches, suites. Tout y est dans la langue de la question (as) ; l'écran autour garde la sienne. */
  const base = x;
  function answer(lang) {
    let x = base.as(lang); const step = h('div', { class: 'step' }, h('span', null, x.w('s_think'))), body = h('div', { class: 'body' }), M = mark('work'), box = h('article', { class: 'it' }, h('div', { class: 'who' }, M, step), body); list.append(box);
    const turn = () => { const o = x !== base; if (o) { box.lang = x.lang; box.dir = x.lang === 'ar' ? 'rtl' : 'ltr'; } else { box.removeAttribute('lang'); box.removeAttribute('dir'); } box.classList.toggle('ltr', o && base.lang === 'ar'); }, build = (fn) => { mirror(x.lang === 'ar'); try { return fn(); } finally { mirror(base.lang === 'ar'); } }; turn();
    let text = null, last = null; const quiet = () => { M.classList.remove('work'); step.replaceChildren(); };
    const chips = (L) => { if (!L.length) return; const row = h('div', { class: 'next' }, L.map((s) => h('button', { type: 'button', class: s.cls, onclick: s.go }, s.label))); if (last) last.before(row); else body.append(row); };
    const me = {
      box, get x() { return x; }, speak(l) { const y = base.as(l); if (y !== x) { x = y; turn(); } return me; }, step(name) { me.tell(stepName(name, x)); }, tell(t) { if (box.classList.contains('ok')) return; step.replaceChildren(h('span', null, t)); },
      say(t) { if (!text) { if (!t) return; text = h('div', { class: 'say' }); body.prepend(text); } text.hidden = !t; text.dir = reads(t); text.replaceChildren(...build(() => rich(t))); },
      card(c) { const k = build(() => cardFor(c, x)); if (k) { k.classList.add('in'); body.append(k); /* Un montant corrigé sur la fiche : la phrase au-dessus ne dit plus l'ancien. */
        k.addEventListener('retold', (e) => { const t = T.turns.find((z) => (z.cards || []).includes(c)); if (t && t.cards.length > 1) return; me.say(e.detail); if (t) { t.text = e.detail; x.keep(); } }); } return k; },
      note(n) { body.append(n); }, chips,
      /* Kiwi attend une réponse : le K se repose, puis reprend. */
      rest(on) { M.classList.toggle('work', !on); step.replaceChildren(...(on ? [] : [h('span', null, x.w('s_think'))])); },
      done(r, tool, opts) {
        quiet(); box.classList.add('ok'); const c = r && r.card;
        if (c && c.from && c.type !== 'file') body.append(h('p', { class: 'src' }, icon('verified'), x.w('basedOn', { a: c.from === c.to ? x.u.d(c.from) : x.w('fromTo', { a: x.u.d(c.from), b: x.u.d(c.to) }) })));
        else if (opts && opts.general) body.append(h('p', { class: 'src' }, icon('lightbulb'), x.w('general')));
        const L = r && r.card ? follow(tool, r, x.lang) : []; if (L.length) { last = h('div', { class: 'next' }, L.map((s) => h('button', { type: 'button', onclick: () => (s.pick ? x.pick() : x.run(s.name, s.args, s.label)) }, s.label))); body.append(last); }
      },
      fail(key, again) { quiet(); body.append(h('div', { class: 'oops', role: 'status' }, icon(key === 'offline' ? 'cloud_off' : 'info'), h('span', null, x.w(key || 'failed')), again ? btn(x.w('retry'), { cls: 'sm', onclick: () => { box.previousElementSibling && box.previousElementSibling.remove(); box.remove(); again(); } }) : null)); },
      halt() { quiet(); if (!text || text.hidden) body.append(h('p', { class: 'src' }, x.w('stopped'))); },
    };
    return me;
  }
  for (const t of (old && old.turns) || []) { user(t.q); const a = answer(t.lang); a.say(t.text); (t.cards || []).forEach((c) => a.card(c)); a.done(null, null, t.general ? { general: true } : null); keep(t); const k = t.again && t.calls[t.calls.length - 1]; if (k) a.chips([{ label: a.x.w('again'), go: () => a.x.run(k.name, k.args, t.q) }]); }
  return T;
}
