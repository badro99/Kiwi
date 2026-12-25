/* Kiwi AI · l'application : un élément <kiwi-ai> plein écran, dans sa propre bulle (shadow root), pour
 * que les peaux du tableau de bord ne puissent pas la repeindre, ni elle les repeindre. */
import { CSS } from 'kiwi:css';
import { h, icon, mark } from './dom.mjs';
import { words } from './words.mjs';
import { homeView, signalRow } from './home.mjs';
import { talkView } from './talk.mjs';
import { taxView } from './tax.mjs';
import { tabs, cap, btn } from './cards.mjs';
import { say, sayRow, sayCause, writer } from '../core/say.mjs';
import { nameOf } from '../core/names.mjs';
import { callTools } from './net.mjs';
import { asker } from './ask.mjs';
import { shelf, shelfKey } from './shelf.mjs';

const MON = { fr: ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'], en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'ماي', 'يونيو', 'يوليوز', 'غشت', 'شتنبر', 'أكتوبر', 'نونبر', 'دجنبر'] };
class KiwiAi extends HTMLElement {
  constructor() { super(); this.root = this.attachShadow({ mode: 'open' }); this.mem = { talk: null }; this.asker = asker(this); this.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; e.stopPropagation(); if (this.k.classList.contains('menu')) this.menu(false); else this.close(); }); }
  /* o : { merchant, account, person, lang, dark, who, today, fetch, call } */
  open(o = {}) {
    const was = this.o; o = this.o = { ...this.o, ...o }; if (was && ['merchant', 'account', 'person', 'lang'].some((k) => was[k] !== this.o[k])) this.forget(); const lang = ['fr', 'en', 'ar'].includes(this.o.lang) ? this.o.lang : 'fr', u = writer(lang), w = words(lang), self = this;
    const x = this.x = {
      lang, u, w, cur: lang === 'ar' ? 'درهم' : 'MAD', who: this.o.who || '', today: this.o.today || new Date().toISOString().slice(0, 10),
      mon: (k) => MON[lang][+String(k).slice(5, 7) - 1] || k, day: (iso) => u.d(iso),
      say: (tool, r) => say(tool, r, lang), signalText: (r) => sayRow(r, lang), signal: (r, i) => signalRow(r, x, i === 0), cause: (k) => sayCause(k, lang),
      owed: (r) => { const k = r.key || r.what, a = nameOf('due', k, lang), b = nameOf('cat', k, lang); return a !== k ? a : b !== k ? b : cap(r.what); },
      call: (calls, l = lang) => (o.call ? o.call(calls, l) : callTools(o, calls, l)), run: (name, args, label) => self.asker.direct(name, args, label), go: (v, arg) => self.go(v, arg), done: () => {}, copy: (t, el) => self.copy(t, el),
      proposal: (c) => self.proposal(c), whatsapp: (phone, text) => window.open('https://wa.me/' + String(phone || '').replace(/\D/g, '') + '?text=' + encodeURIComponent(text), '_blank', 'noopener'), download: () => {}, openPage: () => {}, fixBill: () => {}, interview: () => h('div'),
    };
    this.draw(); this.go(this.o.view || 'home'); document.documentElement.classList.add('kiwi-ai-open'); return this;
  }
  /* Une autre boutique, un autre compte, une autre langue : rien de l'écran d'avant ne reste. */
  forget() { this.asker.stop(); this.mem = { talk: null }; this.homeEl = this.tax = this.W = this.card = this.book = this.said = null; if (this.o) delete this.o.owner; }
  close() { this.asker.stop(); this.root.replaceChildren(); document.documentElement.classList.remove('kiwi-ai-open'); this.remove(); if (this.o.onclose) this.o.onclose(); }
  draw() {
    const x = this.x, rtl = x.lang === 'ar', style = h('style', null, CSS);
    this.view = h('div', { class: 'view' }); this.seg = tabs([x.w('today'), x.w('taxes')], (i) => this.go(i ? 'tax' : 'home'));
    this.stage = h('main', { class: 'stage' }, h('header', { class: 'top' }, h('button', { type: 'button', class: 'ib back', 'aria-label': x.w('back'), onclick: () => this.go('home') }, icon('arrow_back')), h('span', { class: 'brand' }, mark(), h('b', null, 'Kiwi AI')), this.seg, h('button', { type: 'button', class: 'ib hist', 'aria-label': x.w('menuT'), title: x.w('menuT'), onclick: () => this.menu(true) }, icon('history')), h('button', { type: 'button', class: 'ib', 'aria-label': x.w('close'), onclick: () => this.close() }, icon('close'))), this.view);
    this.input = h('textarea', { rows: 1, dir: rtl ? 'rtl' : 'ltr', placeholder: x.w('placeholder'), 'aria-label': x.w('placeholder'), oninput: () => this.grow(), onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); this.submit(); } } });
    this.form = h('form', { class: 'ask', onsubmit: (e) => { e.preventDefault(); this.submit(); } }, h('button', { type: 'button', class: 'ib', 'aria-label': x.w('photo'), title: x.w('photo') }, icon('photo_camera')), this.input, h('button', { type: 'button', class: 'ib mic', 'aria-label': x.w('speak'), title: x.w('speak') }, icon('mic')), this.send = h('button', { type: 'submit', class: 'go', 'aria-label': x.w('send') }, icon('arrow_upward'), icon('stop_circle', 'halt')));
    this.rail = h('aside', { class: 'rail' }, h('div', { class: 'rb' }, mark(), h('b', null, 'Kiwi AI')), h('button', { type: 'button', class: 'new', onclick: () => { this.asker.stop(); this.mem.talk = null; this.menu(false); this.go('talk'); this.input.focus(); } }, icon('add'), x.w('newAsk')), h('nav', null, this.navs = [['home', 'today', 'today'], ['tax', 'account_balance', 'taxes']].map(([v, ic, k]) => h('button', { type: 'button', 'data-v': v, onclick: () => { this.menu(false); this.go(v); } }, ic === 'today' ? icon('today') : icon('account_balance'), x.w(k)))), h('h4', null, x.w('past')), this.past = h('div', { class: 'past' }, h('p', null, x.w('noPast'))), h('div', { class: 'priv' }, icon('lock'), h('span', null, h('b', null, x.w('privateOn')), h('small', null, x.w('privateText'))), this.sw = h('button', { type: 'button', role: 'switch', 'aria-checked': 'false', 'aria-label': x.w('privateOn'), onclick: () => this.flip() })));
    this.k = h('div', { class: 'k', dir: rtl ? 'rtl' : 'ltr', lang: x.lang, 'data-mode': this.o.dark ? 'dark' : 'light', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Kiwi AI' }, h('div', { class: 'scrim', onclick: () => this.menu(false) }), this.rail, this.stage, h('div', { class: 'veil' }), this.form); this.root.replaceChildren(style, this.k); this.sync(); this.drawPast();
    this.stage.addEventListener('scroll', () => this.k.classList.toggle('scrolled', this.stage.scrollTop > 12), { passive: true });
  }
  grow() { const t = this.input; t.dir = t.value.trim() ? 'auto' : this.k.dir; t.style.height = 'auto'; t.style.height = Math.min(140, t.scrollHeight) + 'px'; this.form.classList.toggle('full', !!t.value.trim()); }
  go(v, arg) {
    this.k.dataset.view = v; this.navs.forEach((b) => b.classList.toggle('on', b.dataset.v === v)); if (v !== 'talk') this.seg.pick(v === 'tax' ? 1 : 0, true);
    if (v === 'home') this.home(); else if (v === 'tax') { const t = this.tax || (this.tax = taxView(this.x)); this.view.replaceChildren(t.el); t.load(arg); } else this.view.replaceChildren(this.talk().el);
    this.stage.scrollTop = 0; this.k.classList.remove('scrolled'); this.drawPast();
  }
  talk(old) { if (old || !this.mem.talk) this.mem.talk = talkView(this.x, old, this.card); return this.mem.talk; }
  async home() {
    if (!this.homeEl) this.view.replaceChildren(h('div', { class: 'home' }, h('section', { class: 'hero sk' }, h('div', { class: 'glow' }), mark('work xl'))));
    else this.view.replaceChildren(this.homeEl);
    /* L'accueil et les noms de la boutique dans le même appel : la première question se lit sans attendre. */
    const x = this.x, first = !this.W, [r, n] = await x.call(first ? [{ name: 'home' }, { name: 'words' }] : [{ name: 'home' }]); if (x !== this.x) return; /* la boutique a changé pendant l'attente : ces chiffres ne sont pas les siens */
    if (first && n && n.card) this.known(n.card); if (r.card) { this.card = r.card; if (r.card.today) this.x.today = r.card.today; } this.drawPast(); if (this.k.dataset.view !== 'home') return;
    if (!r.card) { this.view.replaceChildren(h('div', { class: 'home' }, h('div', { class: 'card calm' }, icon('cloud_off'), h('span', null, this.x.w(r.ask === 'offline' ? 'offline' : 'failed')), btn(this.x.w('retry'), { cls: 'sm', onclick: () => this.home() })))); return; }
    this.homeEl = homeView(r.card, this.x); this.view.replaceChildren(this.homeEl);
  }
  /* Les noms de la boutique, relus au bout de dix minutes. */
  known(card) { this.W = Promise.resolve(card); this.Wat = Date.now(); }
  words() { if (!this.W || Date.now() - this.Wat > 6e5) { this.Wat = Date.now(); const p = this.W = this.x.call([{ name: 'words' }]).then(([r]) => { if (r && r.card) return r.card; if (this.W === p) this.W = null; return null; }); } return this.W; }

  /* La question monte en haut de l'écran, la réponse s'écrit dessous. */
  toEnd(a, soft) { if (soft) return; requestAnimationFrame(() => { const top = a.box.previousElementSibling || a.box; this.stage.scrollTo({ top: Math.max(0, top.offsetTop - 76), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }); }
  submit() { if (this.asker.busy() && !this.input.value.trim()) return this.asker.stop(); const t = this.input.value.trim(); if (!t) return; this.input.value = ''; this.grow(); if (matchMedia('(hover: none)').matches) this.input.blur(); this.asker.ask(t); }
  working(on) { this.form.classList.toggle('busy', on); this.send.setAttribute('aria-label', this.x.w(on ? 'stop' : 'send')); }

  /* ── le mode privé : la même clé que l'assistant d'avant, un choix par compte ── */
  cloudKey() { const a = String(this.o.account || '').trim().toLowerCase(); return a ? 'kiwiAiCloud:' + a : 'kiwiAiCloud'; }
  cloud() { if (window.KiwiNativePrivacy) { try { return window.KiwiNativePrivacy.allowed() ? true : sessionStorage.getItem('kiwi:native:ai-consent:v1') === 'denied' ? false : null; } catch (_) { return null; } } let v = this.said; try { v = localStorage.getItem(this.cloudKey()) || v; } catch (_) { /* mémoire seule */ } return v === 'on' ? true : v === 'off' ? false : null; }
  setCloud(yes) { this.said = yes == null ? null : yes ? 'on' : 'off'; try { if (yes == null) localStorage.removeItem(this.cloudKey()); else localStorage.setItem(this.cloudKey(), this.said); } catch (_) { /* mémoire seule */ } this.sync(); }
  sync() { this.sw.setAttribute('aria-checked', String(this.cloud() === false)); }
  /* Rouvrir l'IA repasse toujours par le texte qui dit ce qui part. */
  async turnOn(then) { if (window.KiwiNativePrivacy) { const ok = await window.KiwiNativePrivacy.show(); this.sync(); if (ok && then) then(); return; } this.setCloud(null); if (then) then(); }
  flip() { if (this.cloud() === false) return this.turnOn(); if (window.KiwiNativePrivacy) return this.turnOn(); this.asker.stop(); this.setCloud(false); }

  /* ── les conversations passées, sur cet appareil ── */
  menu(on) { this.k.classList.toggle('menu', on); if (on) { this.drawPast(); this.sync(); } }
  get shelf() { const key = shelfKey(this.o); if (!this.book || this.book.key !== key) this.book = Object.assign(shelf(key), { key }); return this.book; }
  saved(T) { this.shelf.save(T); this.drawPast(); }
  drawPast() {
    if (this.o.owner == null && !this.o.call) return; const L = this.shelf.list(), cur = this.mem.talk && this.mem.talk.id, on = this.k.dataset.view === 'talk';
    this.past.replaceChildren(...(L.length ? L.map((t) => h('div', { class: ['pt', on && t.id === cur && 'on'] }, h('button', { type: 'button', dir: 'auto', onclick: () => { this.asker.stop(); this.menu(false); if (t.id !== cur) this.talk(t); this.go('talk'); this.stage.scrollTop = this.stage.scrollHeight; } }, t.title), h('button', { type: 'button', class: 'del', 'aria-label': this.x.w('forget'), title: this.x.w('forget'), onclick: () => { this.shelf.remove(t.id); if (t.id === cur) { this.mem.talk = null; if (on) this.go('talk'); } this.drawPast(); } }, icon('delete')))) : [h('p', null, this.x.w('noPast'))]));
  }
  async copy(t, el) { try { await navigator.clipboard.writeText(t); } catch (_) { const a = h('textarea'); a.value = t; this.root.append(a); a.select(); try { document.execCommand('copy'); } catch (_e) { /* rien à faire */ } a.remove(); } if (el) { el.classList.add('copied'); setTimeout(() => el.classList.remove('copied'), 1400); } }
  proposal() { return null; }
}
if (!customElements.get('kiwi-ai')) customElements.define('kiwi-ai', KiwiAi);
window.KiwiAI = { open(o) { let el = document.querySelector('kiwi-ai'); if (!el) { el = document.createElement('kiwi-ai'); document.body.append(el); } return el.open(o); }, close() { const el = document.querySelector('kiwi-ai'); if (el) el.close(); } };
