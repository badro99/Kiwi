/* Kiwi AI · la conversation. Une question à droite, la réponse à gauche : ce que Kiwi a regardé, la
 * phrase, la fiche, et deux ou trois suites. Le K s'éclaire tant qu'il travaille. */
import { h, icon, mark, rich } from './dom.mjs';
import { cardFor } from './cards.mjs';
import { follow } from '../core/next.mjs';

const STEP = { sales: 's_sales', why_changed: 's_why', item: 's_item', menu_review: 's_menu', stock: 's_stock', profit: 's_money', margin_trend: 's_money', expenses: 's_money', supplier_prices: 's_money', cash_ahead: 's_money', team: 's_team', cancellations: 's_team', salary: 's_team', shop_info: 's_shop', customers: 's_people', forecast: 's_ahead', goal: 's_ahead', taxes: 's_tax', tax_rule: 's_tax', today_list: 's_sales' };
export const stepName = (tool, x) => x.w(STEP[tool] || 's_do');
export function talkView(x) {
  const list = h('div', { class: 'thread', role: 'log', 'aria-live': 'polite' }), el = h('div', { class: 'talk' }, list);
  function user(text) { const b = h('div', { class: 'me' }, h('div', { class: 'bubble', dir: 'auto' }, text)); list.append(b); return b; }
  /* Une réponse qui s'écrit : étapes, texte, fiches, suites. */
  function answer() {
    const step = h('div', { class: 'step' }, h('span', null, x.w('s_think'))), body = h('div', { class: 'body' }), M = mark('work'), box = h('article', { class: 'it' }, h('div', { class: 'who' }, M, step), body); list.append(box);
    let text = null, raw = ''; const seen = [];
    const me = {
      box, step(name) { const t = x.w ? stepName(name, x) : name; if (!seen.includes(t)) seen.push(t); step.replaceChildren(h('span', null, t)); },
      say(t) { raw = t; if (!text) { text = h('div', { class: 'say', dir: 'auto' }); body.append(text); } text.replaceChildren(...rich(raw)); },
      add(t) { me.say(raw + t); },
      card(c) { const k = cardFor(c, x); if (k) { k.classList.add('in'); body.append(k); } return k; },
      note(el_) { body.append(el_); },
      done(r, tool) {
        M.classList.remove('work'); step.replaceChildren(); box.classList.add('ok');
        const c = r && r.card, src = c && c.from ? h('p', { class: 'src' }, icon('verified'), x.w('basedOn', { a: c.from === c.to ? x.u.d(c.from) : x.w('fromTo', { a: x.u.d(c.from), b: x.u.d(c.to) }) })) : null; if (src) body.append(src);
        const L = r ? follow(tool, r, x.lang) : []; if (L.length) body.append(h('div', { class: 'next' }, L.map((s) => h('button', { type: 'button', onclick: () => x.run(s.name, s.args, s.label) }, s.label))));
      },
      fail(key) { M.classList.remove('work'); step.replaceChildren(); me.say(x.w(key || 'failed')); },
    };
    return me;
  }
  return { el, list, user, answer };
}
