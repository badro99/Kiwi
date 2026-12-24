/* Kiwi AI · l'application : un élément <kiwi-ai> plein écran, dans sa propre bulle (shadow root), pour
 * que les peaux du tableau de bord ne puissent pas la repeindre, ni elle les repeindre. */
import { CSS } from 'kiwi:css';
import { h, icon, mark } from './dom.mjs';
import { words } from './words.mjs';
import { homeView, signalRow } from './home.mjs';
import { talkView } from './talk.mjs';
import { taxView } from './tax.mjs';
import { tabs, cap } from './cards.mjs';
import { say, sayRow, sayCause, writer } from '../core/say.mjs';
import { nameOf } from '../core/names.mjs';
import { callTools } from './net.mjs';

const MON = { fr: ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'], en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'ماي', 'يونيو', 'يوليوز', 'غشت', 'شتنبر', 'أكتوبر', 'نونبر', 'دجنبر'] };
class KiwiAi extends HTMLElement {
  constructor() { super(); this.root = this.attachShadow({ mode: 'open' }); this.mem = { talk: null }; }
  /* o : { merchant, lang, dark, who, today, fetch } */
  open(o = {}) {
    this.o = { ...this.o, ...o }; const lang = ['fr', 'en', 'ar'].includes(this.o.lang) ? this.o.lang : 'fr', u = writer(lang), w = words(lang), self = this;
    const x = this.x = {
      lang, u, w, cur: lang === 'ar' ? 'درهم' : 'MAD', who: this.o.who || '', today: this.o.today || new Date().toISOString().slice(0, 10),
      mon: (k) => MON[lang][+String(k).slice(5, 7) - 1] || k, day: (iso) => u.d(iso),
      say: (tool, r) => say(tool, r, lang), signalText: (r) => sayRow(r, lang), signal: (r, i) => signalRow(r, x, i === 0), cause: (k) => sayCause(k, lang),
      owed: (r) => { const k = r.key || r.what, a = nameOf('due', k, lang), b = nameOf('cat', k, lang); return a !== k ? a : b !== k ? b : cap(r.what); },
      call: (calls) => callTools(self.o, calls, lang), run: (name, args, label) => self.run(name, args, label), go: (v, arg) => self.go(v, arg), done: () => {}, copy: (t, el) => self.copy(t, el),
      proposal: (c) => self.proposal(c), whatsapp: (phone, text) => window.open('https://wa.me/' + String(phone || '').replace(/\D/g, '') + '?text=' + encodeURIComponent(text), '_blank', 'noopener'), download: () => {}, openPage: () => {}, fixBill: () => {}, interview: () => h('div'),
    };
    this.draw(); this.go(this.o.view || 'home'); document.documentElement.classList.add('kiwi-ai-open'); return this;
  }
  close() { this.root.replaceChildren(); document.documentElement.classList.remove('kiwi-ai-open'); this.remove(); if (this.o.onclose) this.o.onclose(); }
  draw() {
    const x = this.x, rtl = x.lang === 'ar', style = h('style', null, CSS);
    this.view = h('div', { class: 'view' }); this.seg = tabs([x.w('today'), x.w('taxes')], (i) => this.go(i ? 'tax' : 'home'));
    this.stage = h('main', { class: 'stage' }, h('header', { class: 'top' }, h('button', { type: 'button', class: 'ib back', 'aria-label': x.w('back'), onclick: () => this.go('home') }, icon('arrow_back')), h('span', { class: 'brand' }, mark(), h('b', null, 'Kiwi AI')), this.seg, h('button', { type: 'button', class: 'ib', 'aria-label': x.w('close'), onclick: () => this.close() }, icon('close'))), this.view);
    this.input = h('textarea', { rows: 1, dir: rtl ? 'rtl' : 'ltr', placeholder: x.w('placeholder'), 'aria-label': x.w('placeholder'), oninput: () => this.grow(), onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); this.submit(); } } });
    this.form = h('form', { class: 'ask', onsubmit: (e) => { e.preventDefault(); this.submit(); } }, h('button', { type: 'button', class: 'ib', 'aria-label': x.w('photo'), title: x.w('photo') }, icon('photo_camera')), this.input, h('button', { type: 'button', class: 'ib mic', 'aria-label': x.w('speak'), title: x.w('speak') }, icon('mic')), h('button', { type: 'submit', class: 'go', 'aria-label': x.w('send') }, icon('arrow_upward')));
    this.rail = h('aside', { class: 'rail' }, h('div', { class: 'rb' }, mark(), h('b', null, 'Kiwi AI')), h('button', { type: 'button', class: 'new', onclick: () => { this.mem.talk = null; this.go('talk'); this.input.focus(); } }, icon('add'), x.w('newAsk')), h('nav', null, this.navs = [['home', 'today', 'today'], ['tax', 'account_balance', 'taxes']].map(([v, ic, k]) => h('button', { type: 'button', 'data-v': v, onclick: () => this.go(v) }, ic === 'today' ? icon('today') : icon('account_balance'), x.w(k)))), h('h4', null, x.w('past')), this.past = h('div', { class: 'past' }, h('p', null, x.w('noPast'))), h('div', { class: 'priv' }, icon('lock'), h('span', null, h('b', null, x.w('privateOn')), h('small', null, x.w('privateText'))), this.sw = h('button', { type: 'button', role: 'switch', 'aria-checked': 'false', 'aria-label': x.w('privateOn') })));
    this.k = h('div', { class: 'k', dir: rtl ? 'rtl' : 'ltr', lang: x.lang, 'data-mode': this.o.dark ? 'dark' : 'light', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Kiwi AI' }, this.rail, this.stage, h('div', { class: 'veil' }), this.form); this.root.replaceChildren(style, this.k);
    this.stage.addEventListener('scroll', () => this.k.classList.toggle('scrolled', this.stage.scrollTop > 12), { passive: true });
  }
  grow() { const t = this.input; t.dir = t.value.trim() ? 'auto' : this.k.dir; t.style.height = 'auto'; t.style.height = Math.min(140, t.scrollHeight) + 'px'; this.form.classList.toggle('full', !!t.value.trim()); }
  go(v, arg) {
    this.k.dataset.view = v; this.navs.forEach((b) => b.classList.toggle('on', b.dataset.v === v)); if (v !== 'talk') this.seg.pick(v === 'tax' ? 1 : 0, true);
    if (v === 'home') this.home(); else if (v === 'tax') { const t = this.tax || (this.tax = taxView(this.x)); this.view.replaceChildren(t.el); t.load(arg); } else { const t = this.mem.talk || (this.mem.talk = talkView(this.x)); this.view.replaceChildren(t.el); }
    this.stage.scrollTop = 0; this.k.classList.remove('scrolled');
  }
  async home() {
    if (!this.homeEl) this.view.replaceChildren(h('div', { class: 'home' }, h('section', { class: 'hero sk' }, h('div', { class: 'glow' }), mark('work xl'))));
    else this.view.replaceChildren(this.homeEl);
    const [r] = await this.x.call([{ name: 'home' }]); if (this.k.dataset.view !== 'home') return; if (r.card && r.card.today) this.x.today = r.card.today;
    if (!r.card) { this.view.replaceChildren(h('div', { class: 'home' }, h('div', { class: 'card calm' }, icon('cloud_off'), this.x.w(r.ask === 'offline' ? 'offline' : 'failed')))); return; }
    this.homeEl = homeView(r.card, this.x); this.view.replaceChildren(this.homeEl);
  }
  /* Un bouton ou une question déjà comprise : la recherche part telle quelle, sans IA. */
  async run(name, args, label) {
    this.go('talk'); const T = this.mem.talk; T.user(label); const a = T.answer(); a.step(name); this.toEnd(a);
    const [r] = await this.x.call([{ name, args }]); const t = this.x.say(name, r); if (t) a.say(t); else if (!r.card) return a.fail(r.ask === 'offline' ? 'offline' : 'failed'); if (r.card) a.card(r.card); a.done(r, name); this.toEnd(a);
  }
  toEnd(a) { requestAnimationFrame(() => { const top = a.box.previousElementSibling || a.box; this.stage.scrollTo({ top: Math.max(0, top.offsetTop - 76), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }); }
  submit() { const t = this.input.value.trim(); if (!t) return; this.input.value = ''; this.grow(); if (this.o.onask) this.o.onask(t, this); }
  async copy(t, el) { try { await navigator.clipboard.writeText(t); } catch (_) { const a = h('textarea'); a.value = t; this.root.append(a); a.select(); try { document.execCommand('copy'); } catch (_e) { /* rien à faire */ } a.remove(); } if (el) { el.classList.add('copied'); setTimeout(() => el.classList.remove('copied'), 1400); } }
  proposal() { return null; }
}
if (!customElements.get('kiwi-ai')) customElements.define('kiwi-ai', KiwiAi);
window.KiwiAI = { open(o) { let el = document.querySelector('kiwi-ai'); if (!el) { el = document.createElement('kiwi-ai'); document.body.append(el); } return el.open(o); }, close() { const el = document.querySelector('kiwi-ai'); if (el) el.close(); } };
