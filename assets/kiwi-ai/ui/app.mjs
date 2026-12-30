/* Kiwi AI · l'application : un élément <kiwi-ai> plein écran, dans sa propre bulle (shadow root), pour
 * que les peaux du tableau de bord ne puissent pas la repeindre, ni elle les repeindre. */
import { waNumber } from '../core/phone.mjs';
import { CSS } from 'kiwi:css';
import { h, icon, mark, mirror } from './dom.mjs';
import { words } from './words.mjs';
import { homeView, signalRow, hail } from './home.mjs';
import { waitHome, pour } from './wait.mjs';
import * as bloom from './bloom.mjs';
import { talkView } from './talk.mjs';
import { taxView } from './tax.mjs';
import { cardFor } from './cards.mjs';
import { tabs, cap, btn, glide } from './parts.mjs';
import { say, sayRow, sayCause, writer } from '../core/say.mjs';
import { nameOf } from '../core/names.mjs';
import { callTools, photoOf, saveOne, sendPhoto } from './net.mjs';
import { asker } from './ask.mjs';
import { voice } from './voice.mjs';
import { shelf, shelfKey } from './shelf.mjs';
import { memoryView } from './memory.mjs';

const MON = { fr: ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'], en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'ماي', 'يونيو', 'يوليوز', 'غشت', 'شتنبر', 'أكتوبر', 'نونبر', 'دجنبر'] };
const TOUCH = ['pointerdown', 'pointerup', 'pointercancel'];
/* Le signe dit déjà « Kiwi » : à côté, il ne reste que « AI ». Un lecteur d'écran entend le nom entier. */
const brand = (cls) => h('span', { class: cls, role: 'img', 'aria-label': 'Kiwi AI' }, mark(), h('b', null, 'AI'));
class KiwiAi extends HTMLElement {
  constructor() { super(); this.root = this.attachShadow({ mode: 'open' }); this.mem = { talk: null }; this.shots = new Map(); this.asker = asker(this); this.keys = (e) => this.key(e); this.fits = () => this.fit(); this.held = []; this.finger = (e) => this.touched(e); this.addEventListener('keydown', (e) => e.stopPropagation()); }
  /* Une touche tapée ici ne sort pas d'ici : vue du tableau de bord elle vient de <kiwi-ai>, pas d'un champ, et ses raccourcis la prenaient (E exportait,
   * N ouvrait une vente, et la lettre se perdait). D'où l'arrêt à la sortie, ci-dessus ; et, le curseur nulle part, `key` arrête la lettre lui-même. */
  mine(e) { return e.key && e.key.length === 1 && (e.target === document.body || e.target === document.documentElement) && document.elementFromPoint(innerWidth / 2, innerHeight / 2) === this; }
  /* Échap et Tab, où que soit le curseur : la page de derrière ne reprend jamais la main tant que Kiwi AI est ouvert. */
  key(e) {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); if (this.big) this.view_(); else if (this.voice.on()) this.voice.cancel(); else if (this.k.classList.contains('menu')) this.menu(false); else this.close(); return; } if (this.mine(e)) return void e.stopPropagation(); if (e.key !== 'Tab') return;
    const L = [...this.root.querySelectorAll('button, input, select, textarea, a[href]')].filter((b) => !b.disabled && b.offsetWidth && getComputedStyle(b).visibility !== 'hidden'), at = this.root.activeElement, first = L[0], last = L[L.length - 1]; if (!first) return;
    if (!at || (e.shiftKey ? at === first : at === last)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
  }
  /* Ni pendant que le grand vert arrive (bloom.mjs). Un écran ne se refait pas sous un doigt posé : le bouton touché partirait avant d'avoir répondu, et le glissé du bord resterait en l'air. */
  async lifted() { await this.landed; if (this.down) await new Promise((ok) => { this.held.push(ok); }); }
  touched(e) { const on = e.type === 'pointerdown'; clearTimeout(this.rest); if (on) this.down = true; this.rest = setTimeout(() => { this.down = false; this.held.splice(0).forEach((ok) => ok()); }, on ? 4000 : 0); }
  connectedCallback() { this.hold(); }
  disconnectedCallback() { this.release(); }
  hold() { if (this.awake) return; this.awake = true; this.before = document.activeElement; TOUCH.forEach((t) => window.addEventListener(t, this.finger, true)); document.addEventListener('keydown', this.keys, true); if (window.visualViewport) ['resize', 'scroll'].forEach((t) => visualViewport.addEventListener(t, this.fits)); }
  release() { if (!this.awake) return; this.awake = false; TOUCH.forEach((t) => window.removeEventListener(t, this.finger, true)); document.removeEventListener('keydown', this.keys, true); if (window.visualViewport) ['resize', 'scroll'].forEach((t) => visualViewport.removeEventListener(t, this.fits)); const b = this.before; this.before = null; if (b && b.isConnected && b.focus && b !== document.body) b.focus({ preventScroll: true }); }
  /* Le clavier du téléphone couvre le bas de la page sans la rétrécir : l'écran se tient dans ce qui reste visible au-dessus. */
  fit() { const v = window.visualViewport, k = this.k; if (!v || !k) return; const up = v.scale < 1.02 && window.innerHeight - v.height > 120; k.classList.toggle('kb', up); k.style.top = up ? v.offsetTop + 'px' : ''; k.style.height = up ? v.height + 'px' : ''; this.ground(); }
  /* La touche Retour du téléphone et le glissé du bord (assets/kiwi-ai/host.js, app/src/native-navigation.js) : ce qui est ouvert
   * par-dessus se ferme, l'entretien recule d'une question, puis on revient à l'accueil. Faux : plus rien à refermer. */
  back() { if (this.big) this.view_(); else if (this.voice.on()) this.voice.cancel(); else if (this.k.classList.contains('menu')) this.menu(false); else if (this.asked()) this.tax.stepBack(); else if (this.k.dataset.view !== 'home') this.go('home'); else return false; return true; }
  asked() { return this.k.dataset.view === 'tax' && this.tax ? this.tax.steps() : 0; }
  layers() { return [this.big, this.voice.on(), this.k.classList.contains('menu'), this.k.dataset.view !== 'home'].filter(Boolean).length + this.asked(); }
  retreat() { if (!this.back()) this.close(); }
  /* o : { merchant, account, person, lang, dark, who, today, fetch, call, host }. host : ce que le tableau de bord prête (assets/kiwi-ai/host.js). */
  open(o = {}) {
    const was = this.o, first = !was, fresh = first || !!this.away; if (this.going) { this.going = null; this.inert = false; this.hold(); } if (this.away && Date.now() - this.away > 9e5) this.homeEl = null; this.away = 0; o = this.o = { ...this.o, ...o }; if (was && ['merchant', 'account', 'person', 'lang'].some((k) => was[k] !== this.o[k])) this.forget(); const mine = ['fr', 'en', 'ar'].includes(this.o.lang) ? this.o.lang : 'fr', self = this;
    /* Ce qui change avec la langue. Une réponse suit celle de sa question, l'écran garde la sienne : x.as('en') est le même écran, dit en anglais. */
    const spoken = (y, lang, u = writer(lang), w = words(lang)) => Object.assign(y, {
      lang, u, w, cur: lang === 'ar' ? 'درهم' : 'MAD',
      mon: (k) => MON[lang][+String(k).slice(5, 7) - 1] || k, day: (iso) => u.d(iso),
      say: (tool, r) => say(tool, r, lang), signalText: (r) => sayRow(r, lang), signal: (r, i) => signalRow(r, y, i === 0), cause: (k) => sayCause(k, lang),
      owed: (r) => { const k = r.key || r.what, a = nameOf('due', k, lang), b = nameOf('cat', k, lang); return a !== k ? a : b !== k ? b : cap(r.what); },
      call: async (calls, l = lang) => { const r = await (o.call ? o.call(calls, l) : callTools(o, calls, l)); if (self.k) self.k.classList.toggle('staff', o.owner === false); return r; }, run: (name, args, label) => self.asker.direct(name, args, label, lang),
    }), made = {};
    const x = this.x = spoken({
      who: this.o.who || '', today: this.o.today || new Date().toISOString().slice(0, 10), as: (l) => { const k = l === 'dj' ? 'ar' : ['fr', 'en', 'ar'].includes(l) ? l : mine; return k === mine ? x : (made[k] ||= spoken(Object.create(x), k)); }, go: (v, arg) => self.go(v, arg), done: (r, el) => self.tick(r, el), copy: (t, el) => self.copy(t, el),
      host: this.o.host || null, pace: this.o.pace, lifted: () => self.lifted(), owner: () => self.o.owner !== false, save: async (body) => { const s = await saveOne(o, body); self.saved_ = Date.now(); return s; }, since: () => self.saved_ || 0, bare: () => !!(self.card && !self.card.regime), keep: () => { const T = self.mem.talk; if (T && T.turns.length) self.saved(T); }, pending: (el) => { self.mem.act = el; }, redo: (c) => self.redo(c),
      whatsapp: (phone, text) => window.open('https://wa.me/' + waNumber(phone) + '?text=' + encodeURIComponent(text), '_blank', 'noopener'), billPhoto: (id) => photoOf(o, id), shot: (c) => self.shots.get(c.id) || null, attach: (id, url) => sendPhoto(o, id, url), view: (url) => self.view_(url), pick: () => self.pick(), write: (t) => { self.input.value = t; self.grow(); self.input.focus(); self.input.setSelectionRange(t.length, t.length); },
      talks: { count: () => self.shelf.list().length, clear: () => { self.asker.stop(); self.mem.talk = null; self.shelf.clear(); self.drawPast(); } }, openPage: (page) => { const H = self.o.host; if (H && H.page) { self.close(); if (self.homeAsk && self.homeAsk.done) self.homeAsk = null; H.page(page); } }, fixBill: (b, key, value, el) => self.fixBill(b, key, value, el),
    }, mine);
    const { ask, photos } = this.o; delete this.o.ask; delete this.o.photos; /* une question ou des photos arrivent avec l'ouverture : une fois, pas à la suivante */
    this.draw(); this.fresh = fresh; if (!ask && !photos) this.go(this.o.view || 'home'); else { if (first) this.home(); if (photos) this.asker.photos(photos); else this.asker.ask(ask); } this.fresh = false; const k = this.k; this.landed = fresh && bloom.open(k, this.o.from) || null; if (fresh && !this.landed) { k.classList.add('enter'); setTimeout(() => k.classList.remove('enter'), 1000); } this.fit(); document.documentElement.classList.add('kiwi-ai-open'); return this;
  }
  /* Une autre boutique, un autre compte, une autre langue : rien de l'écran d'avant ne reste. */
  forget() { this.asker.stop(); if (this.voice) this.voice.cancel(); this.mem = { talk: null }; this.shots.clear(); this.homeEl = this.ghost = this.shown = this.tax = this.kept = this.W = this.card = this.book = this.said = this.homeAsk = null; if (this.o) delete this.o.owner; }
  /* La page de derrière reprend la main tout de suite ; le grand vert retourne à son bouton, ou l'écran s'efface. L'accueil et les noms de la boutique sont
   * gardés un quart d'heure : rouvrir montre la journée aussitôt, puis la met à jour. La conversation, non. */
  close() {
    if (this.going) return; this.asker.stop(); this.voice.cancel(); this.release(); document.documentElement.classList.remove('kiwi-ai-open');
    const { homeEl, shown, card, W, Wat, homeAsk } = this, k = this.k, done = this.o.onclose; this.forget(); Object.assign(this, { homeEl, shown, card, W, Wat, homeAsk, big: null, away: Date.now() });
    const end = this.going = () => { if (this.going !== end) return; this.going = null; this.inert = false; this.removeAttribute('style'); this.root.replaceChildren(); this.remove(); };
    /* Déjà poussé dehors par le doigt (app/src/native-navigation.js) : il n'y a plus rien à animer. */
    if (bloom.still() || this.style.transform) end(); else { this.inert = true; bloom.shut(k, this.o.from, end); }
    if (done) done();
  }
  draw() {
    const x = this.x, rtl = x.lang === 'ar', style = h('style'); style.textContent = CSS; mirror(rtl); /* pas par h() : il met une espace insécable devant « : », et « .k :is(…) » ne veut plus rien dire */
    this.view = h('div', { class: 'view' }); this.seg = tabs([x.w('today'), x.w('taxes')], (i) => this.go(i ? 'tax' : 'home'));
    this.stage = h('main', { class: 'stage' }, h('header', { class: 'top' }, h('button', { type: 'button', class: 'ib back', 'aria-label': x.w('back'), onclick: () => this.go('home') }, icon('arrow_back')), brand('brand'), this.seg, h('button', { type: 'button', class: 'ib hist', 'aria-label': x.w('menuT'), title: x.w('menuT'), onclick: () => this.menu(true) }, icon('history')), h('button', { type: 'button', class: 'ib', 'aria-label': x.w('close'), onclick: () => this.close() }, icon('close'))), this.view);
    this.input = h('textarea', { rows: 1, dir: rtl ? 'rtl' : 'ltr', placeholder: x.w('placeholder'), 'aria-label': x.w('placeholder'), oninput: () => this.grow(), onpaste: (e) => this.dropped(e, e.clipboardData), onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); this.submit(); } } });
    this.form = h('form', { class: 'ask', onsubmit: (e) => { e.preventDefault(); this.submit(); } }, h('button', { type: 'button', class: 'ib cam', 'aria-label': x.w('photo'), title: x.w('photo'), onclick: () => this.pick() }, icon('photo_camera')), this.file = h('input', { type: 'file', accept: 'image/*,application/pdf', multiple: true, hidden: true, tabindex: -1, onchange: () => { const L = [...this.file.files]; this.file.value = ''; if (L.length) this.asker.photos(L); } }), this.input, h('button', { type: 'button', class: 'ib mic', 'aria-label': x.w('speak'), title: x.w('speak'), onclick: () => this.voice.start() }, icon('mic')), this.send = h('button', { type: 'submit', class: 'go', 'aria-label': x.w('send') }, icon('arrow_upward'), icon('stop_circle', 'halt'))); if (this.voice) this.voice.cancel(); this.voice = voice(this); this.form.append(this.voice.el);
    this.rail = h('aside', { class: 'rail' }, brand('rb'), h('button', { type: 'button', class: 'new', onclick: () => { this.asker.stop(); this.mem.talk = null; this.menu(false); this.go('talk'); this.input.focus(); } }, icon('add'), x.w('newAsk')), h('nav', null, this.pill = h('i', { class: 'lens' }), this.navs = [['home', icon('today'), 'today'], ['tax', icon('account_balance'), 'taxes'], ['memory', icon('sticky_note_2'), 'memT']].map(([v, ic, k]) => h('button', { type: 'button', 'data-v': v, class: v === 'memory' ? 'own' : null, onpointerenter: () => this.soon(v), onpointerdown: () => this.soon(v), onclick: () => { this.menu(false); this.go(v); } }, ic, x.w(k)))), h('h4', null, x.w('past')), this.past = h('div', { class: 'past' }, h('p', null, x.w('noPast'))), h('div', { class: 'priv' }, icon('lock'), h('span', null, h('b', null, x.w('privateOn')), h('small', null, x.w('privateText'))), this.sw = h('button', { type: 'button', role: 'switch', 'aria-checked': 'false', 'aria-label': x.w('privateOn'), onclick: () => this.flip() })));
    this.k = h('div', { class: 'k', dir: rtl ? 'rtl' : 'ltr', lang: x.lang, 'data-mode': this.o.dark ? 'dark' : 'light', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Kiwi AI', ondragover: (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); }, ondrop: (e) => this.dropped(e, e.dataTransfer) }, h('div', { class: 'scrim', onclick: () => this.menu(false) }), this.rail, this.stage, h('div', { class: 'veil' }), this.form); this.root.replaceChildren(style, this.k); this.sync(); this.drawPast();
    this.stage.addEventListener('scroll', () => { this.k.classList.toggle('scrolled', this.stage.scrollTop > 12); this.later(); }, { passive: true }); new MutationObserver(() => this.later()).observe(this.view, { childList: true, subtree: true });
  }
  grow() { const t = this.input; t.dir = t.value.trim() ? 'auto' : this.k.dir; t.style.height = 'auto'; t.style.height = Math.min(140, t.scrollHeight) + 'px'; this.form.classList.toggle('full', !!t.value.trim()); }
  go(v, arg) {
    const was = this.navs.find((b) => b.classList.contains('on')), on = this.navs.find((b) => b.dataset.v === v); this.k.dataset.view = v; this.navs.forEach((b) => b.classList.toggle('on', b === on)); this.pill.classList.toggle('no', !on); if (on && on.offsetHeight) glide(this.pill, was && [was.offsetTop, was.offsetHeight], [on.offsetTop, on.offsetHeight], true); if (v !== 'talk') this.seg.pick(v === 'tax' ? 1 : 0, true);
    if (v === 'home') this.home(); else if (v === 'memory') { const m = this.memory(); m.load(); this.show(m.el); } else if (v === 'tax') { const t = this.taxes(); t.load(arg); this.show(t.el); } else this.show(this.talk().el);
    this.stage.scrollTop = 0; this.k.classList.remove('scrolled'); this.ground(); this.drawPast();
  }
  memory() { return this.kept || (this.kept = memoryView(this.x)); }
  taxes() { return this.tax || (this.tax = taxView(this.x)); }
  /* Les autres pages se préparent d'avance : quand l'accueil est posé, ou dès que la souris approche. Y aller ne montre alors aucune attente. */
  soon(v) { if (this.o.owner === false || !this.o.merchant) return; if (v === 'tax') this.taxes().ahead(); else if (v === 'memory') this.memory().ahead(); }
  /* D'une page à l'autre : la nouvelle est là tout de suite, l'ancienne s'efface par-dessus, à la place où on la lisait. Jamais de page vide entre les deux. */
  show(el) {
    const V = this.view, old = V.querySelector(':scope > :not(.passing)'), end = (n) => { clearTimeout(n.leaves); n.leaves = 0; n.getAnimations().forEach((a) => a.cancel()); n.classList.remove('passing'); n.inert = false; n.style.top = ''; }; if (old === el) return;
    for (const n of [...V.children]) if (n !== old) { end(n); if (n !== el) n.remove(); } if (!old || this.fresh || bloom.still()) { V.replaceChildren(el); return; }
    old.style.top = -this.stage.scrollTop + 'px'; old.classList.add('passing'); old.inert = true; V.prepend(el);
    /* Remise en place, une page ne rejoue pas ses petites entrées : le fondu suffit. */
    for (const a of el.getAnimations({ subtree: true })) if (a.effect.getTiming().iterations !== Infinity) a.finish(); /* Un seul mouvement, sur un seul calque : la page neuve est déjà dessinée dessous, entière. Rien ne peut manquer entre les deux. */
    old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'cubic-bezier(.25, .4, .3, 1)', fill: 'both' });
    old.leaves = setTimeout(() => { end(old); if (old.parentNode === V) old.remove(); }, 175);
  }
  /* L'heure se relit une fois par image, pas à chaque ligne ajoutée. */
  later() { if (this.due) return; this.due = requestAnimationFrame(() => { this.due = 0; if (this.k && this.k.isConnected) this.ground(); }); }
  /* Ce que l'heure du téléphone a dessous (app/src/native-chrome.js) : le vert profond de l'en-tête ou de la photo en
   * grand, sinon le papier. « bare » : une panne n'a pas de vert en haut, l'en-tête s'écrit donc à l'encre et le message se tient dessous. */
  ground() {
    const k = this.k, C = k.classList, main = ['home', 'tax'].includes(k.dataset.view), W = window.innerWidth; C.toggle('bare', main && !this.view.querySelector('.hero') && !!this.view.querySelector('.calm'));
    const deep = this.o.dark || this.big || (W < 720 && !C.contains('menu') && main && !C.contains('bare') && (!C.contains('scrolled') || this.beside())), g = deep ? 'dark' : 'light'; if (this.dataset.ground !== g) this.dataset.ground = g;
  }
  /* L'heure est sur le côté, plus bas que l'en-tête (iPhone pliant fermé) : elle reste sur le vert tant qu'il n'est pas passé au-dessus d'elle. */
  beside() { const P = getComputedStyle(this.stage.firstElementChild), b = this.view.querySelector('.hero'); return Math.max(parseFloat(P.paddingLeft), parseFloat(P.paddingRight)) > 40 && !!b && b.getBoundingClientRect().bottom > 155; }
  talk(old) { if (old || !this.mem.talk) this.mem.talk = talkView(this.x, old, this.card); return this.mem.talk; }
  /* L'accueil relit un an de ventes : rouvert pendant que sa réponse arrive, ou dans les quinze secondes, il la reprend au lieu de la redemander.
   * Ce qui s'enregistre entre-temps la périme ; une autre boutique, un autre compte ou une autre langue l'oublient (forget). */
  figures() {
    const a = this.homeAsk, now = Date.now(); if (a && a.at > this.x.since() && (a.done ? now - a.done < 15e3 : now - a.at < 2e4)) return a.p;
    const o = this.o, b = this.homeAsk = { at: now, done: 0 }, lost = () => { if (this.homeAsk === b) this.homeAsk = null; };
    b.p = this.x.call(this.W ? [{ name: 'home' }] : [{ name: 'home' }, { name: 'words' }]).then(([r, n]) => { if (r && r.card) b.done = Date.now(); else lost(); return [r, n, o.owner]; }, (e) => { lost(); throw e; }); return b.p;
  }
  async home() {
    const el = this.homeEl || this.ghost || (this.ghost = waitHome(this.x, hail(this.x, new Date().getHours()))); this.show(el);
    /* L'accueil et les noms de la boutique dans le même appel : la première question se lit sans attendre. */
    const x = this.x, [r, n, owner] = await this.figures(); await this.lifted(); if (x !== this.x) return; /* la boutique a changé pendant l'attente : ces chiffres ne sont pas les siens */
    if (this.o.owner == null && typeof owner === 'boolean') { this.o.owner = owner; this.k.classList.toggle('staff', !owner); }
    if (!this.W && n && n.card) this.known(n.card); if (r.card) { this.card = r.card; if (r.card.today) this.x.today = r.card.today; } this.drawPast(); if (this.k.dataset.view !== 'home') return;
    if (!r.card) { this.homeEl = this.ghost = null; this.show(h('div', { class: 'home' }, h('div', { class: 'card calm' }, icon(r.ask === 'owner-only' ? 'lock' : 'cloud_off'), h('span', null, this.x.w(r.ask === 'offline' ? 'offline' : r.ask === 'owner-only' ? 'ownerOnly' : 'failed')), btn(this.x.w('retry'), { cls: 'sm', onclick: () => this.home() })))); return; }
    /* Rien n'a changé depuis tout à l'heure : l'écran ne bouge pas. Sinon il se met à jour sur place. */
    const now = JSON.stringify(r.card), once = !this.homeEl; if (!once && this.shown && this.shown.x === x && this.shown.now === now) return;
    const here = this.homeEl || this.ghost, page = homeView(r.card, x); this.homeEl = here ? pour(here, page, once) : page; this.ghost = null; this.shown = { x, now }; this.show(this.homeEl); if (once) setTimeout(() => { if (x === this.x && this.awake && !(navigator.connection && navigator.connection.saveData)) { this.soon('tax'); this.soon('memory'); } }, 700);
  }
  /* Les noms de la boutique, relus au bout de dix minutes. */
  known(card) { this.W = Promise.resolve(card); this.Wat = Date.now(); }
  words() { if (!this.W || Date.now() - this.Wat > 6e5) { this.Wat = Date.now(); const p = this.W = this.x.call([{ name: 'words' }]).then(([r]) => { if (r && r.card) return r.card; if (this.W === p) this.W = null; return null; }); } return this.W; }

  /* La question monte en haut de l'écran, la réponse s'écrit dessous. */
  toEnd(a, soft) { if (soft) return; requestAnimationFrame(() => { const top = a.box.previousElementSibling || a.box; this.stage.scrollTo({ top: Math.max(0, top.offsetTop - 76), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }); }
  /* Ce qui attend une réponse se voit en entier, bouton compris, au-dessus de la barre. */
  reveal(el) { requestAnimationFrame(() => { const over = el.getBoundingClientRect().bottom - this.form.getBoundingClientRect().top + 14; if (over > 0) this.stage.scrollBy({ top: over, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }); }
  submit() { this.voice.hush(); if (this.asker.busy() && !this.input.value.trim()) return this.asker.stop(); const t = this.input.value.trim(); if (!t) return; this.input.value = ''; this.grow(); if (matchMedia('(hover: none)').matches) this.input.blur(); this.asker.ask(t); }
  working(on) { this.form.classList.toggle('busy', on); this.send.setAttribute('aria-label', this.x.w(on ? 'stop' : 'send')); }

  /* ── les photos : choisies, collées ou déposées ── */
  pick() { this.file.click(); }
  dropped(e, data) { const L = [...((data && data.files) || [])]; if (!L.length) return; e.preventDefault(); if (this.o.owner !== false) this.asker.photos(L); }
  /* Une photo en grand ; un doigt l'agrandit là où il touche, un autre la rend entière. */
  view_(url) {
    if (this.big) { this.big.remove(); this.big = null; this.ground(); if (!url) return; } if (!url) return; const x = this.x, img = h('img', { src: url, alt: '' }), pane = h('div', { class: 'pane' }, img), was = this.root.activeElement;
    img.addEventListener('click', (e) => { const b = img.getBoundingClientRect(), fx = (e.clientX - b.left) / b.width, fy = (e.clientY - b.top) / b.height, on = this.big.classList.toggle('near'); if (on) { pane.scrollLeft = img.offsetWidth * fx - pane.clientWidth / 2; pane.scrollTop = img.offsetHeight * fy - pane.clientHeight / 2; } });
    const shut = h('button', { type: 'button', class: 'ib', 'aria-label': x.w('close'), onclick: () => { this.view_(); if (was && was.isConnected) was.focus({ preventScroll: true }); } }, icon('close')); pane.addEventListener('click', (e) => { if (e.target === pane) shut.click(); });
    this.big = h('div', { class: 'viewer', role: 'dialog', 'aria-modal': 'true', 'aria-label': x.w('theBill') }, pane, shut); this.k.append(this.big); this.ground(); shut.focus({ preventScroll: true });
  }

  /* ── le mode privé : la même clé que l'assistant d'avant, un choix par compte ── */
  cloudKey() { const a = String(this.o.account || '').trim().toLowerCase(); return a ? 'kiwiAiCloud:' + a : 'kiwiAiCloud'; }
  /* « on » : le oui de l'assistant d'avant, qui ne parlait que des questions. Une photo redemande, avec un texte qui la nomme. */
  cloud(what = 'ask') { if (window.KiwiNativePrivacy) { try { return window.KiwiNativePrivacy.allowed() ? true : sessionStorage.getItem('kiwi:native:ai-consent:v1') === 'denied' ? false : null; } catch (_) { return null; } } let v = this.said; try { v = localStorage.getItem(this.cloudKey()) || v; } catch (_) { /* mémoire seule */ } return v === 'all' ? true : v === 'on' ? (what === 'ask' ? true : null) : v === 'off' ? false : null; }
  setCloud(yes) { this.said = yes == null ? null : yes ? 'all' : 'off'; try { if (yes == null) localStorage.removeItem(this.cloudKey()); else localStorage.setItem(this.cloudKey(), this.said); } catch (_) { /* mémoire seule */ } this.sync(); }
  sync() { this.sw.setAttribute('aria-checked', String(this.cloud() === false)); }
  /* Rouvrir l'IA repasse toujours par le texte qui dit ce qui part. */
  async turnOn(then) { if (window.KiwiNativePrivacy) { const ok = await window.KiwiNativePrivacy.show(); this.sync(); if (ok && then) then(); return; } this.setCloud(null); if (then) then(); }
  flip() { if (this.cloud() === false) return this.turnOn(); if (window.KiwiNativePrivacy) return this.turnOn(); this.asker.stop(); this.voice.cancel(); this.setCloud(false); }

  /* ── les conversations passées, sur cet appareil ── */
  menu(on) { this.k.classList.toggle('menu', on); this.ground(); if (on) { this.drawPast(); this.sync(); } }
  get shelf() { const key = shelfKey(this.o); if (!this.book || this.book.key !== key) this.book = Object.assign(shelf(key), { key }); return this.book; }
  saved(T) { this.shelf.save(T); this.drawPast(); }
  drawPast() {
    if (this.o.owner == null && !this.o.call) return; const L = this.shelf.list(), cur = this.mem.talk && this.mem.talk.id, on = this.k.dataset.view === 'talk';
    this.past.replaceChildren(...(L.length ? L.map((t) => h('div', { class: ['pt', on && t.id === cur && 'on'] }, h('button', { type: 'button', dir: 'auto', onclick: () => { this.asker.stop(); this.menu(false); if (t.id !== cur) this.talk(t); this.go('talk'); this.stage.scrollTop = this.stage.scrollHeight; } }, t.title), h('button', { type: 'button', class: 'del', 'aria-label': this.x.w('forget'), title: this.x.w('forget'), onclick: () => { this.shelf.remove(t.id); if (t.id === cur) { this.mem.talk = null; if (on) this.go('talk'); } this.drawPast(); } }, icon('delete')))) : [h('p', null, this.x.w('noPast'))]));
  }
  async copy(t, el) { try { await navigator.clipboard.writeText(t); } catch (_) { const a = h('textarea'); a.value = t; this.root.append(a); a.select(); try { document.execCommand('copy'); } catch (_e) { /* rien à faire */ } a.remove(); } if (el) { el.classList.add('copied'); setTimeout(() => el.classList.remove('copied'), 1400); } }
  /* La fiche a vieilli : la même demande, refaite avec les chiffres d'aujourd'hui. */
  redo(c) { const T = this.mem.talk, t = T && T.turns.find((y) => (y.cards || []).includes(c)), k = t && (t.calls.find((y) => y.name === 'change') || t.calls[t.calls.length - 1]); if (k) this.asker.direct(k.name, k.args, t.q, t.lang); }
  /* « C'est fait » sur un rappel : la ligne s'en va, et ne revient pas demain. */
  async tick(r, el) { if (!el || el.disabled) return; el.disabled = true; const s = await this.x.save({ op: 'reminder', id: r.key, done: true }); if (!s.ok) { el.disabled = false; return; } el.classList.add('gone'); setTimeout(() => el.remove(), 420); }
  /* Une facture complétée sur place : son numéro, l'ICE ou le nom du fournisseur, et la TVA se recalcule aussitôt. */
  async fixBill(b, key, value, el) {
    const x = this.x, v = String(value || '').trim(), say = (t, cls) => { let p = el.querySelector('.hint'); if (!p) { p = h('p', { class: 'fine hint', role: 'alert' }); el.append(p); } p.className = 'fine hint ' + (cls || ''); p.textContent = t; };
    if (key === 'no-ice' && v.replace(/\D/g, '').length !== 15) return say(x.w('iceBad')); if (key === 'no-ref' && !/\d/.test(v)) return say(x.w('refBad')); if (key === 'no-supplier' && v.length < 2) return say(x.w('nameBad'));
    const input = el.querySelector('input'), btns = el.querySelectorAll('.fixin button, .fixin input'), lock = (on) => btns.forEach((k) => { k.disabled = on; }); lock(true); const s = await x.save({ op: 'bill', id: b.id, ...(key === 'no-ice' ? { ice: v } : key === 'no-ref' ? { ref: v } : { supplier: v }) });
    if (!s.ok) { lock(false); if (input) input.focus(); return say(x.w(s.error === 'offline' ? 'offline' : s.status === 403 ? 'noRight' : s.error === 'ref' ? 'refBad' : 'saveFailed')); }
    const card = el.closest('.card'), c = card && card.kiwi; if (!c) return say(x.w('billWon', { m: x.u.e(b.vat) }), 'won');
    const [r] = await x.call([{ name: 'taxes', args: { what: 'vat', period: String(c.from).slice(0, 7) } }]); if (!r.card || r.card.type !== 'vat') return say(x.w('billWon', { m: x.u.e(b.vat) }), 'won');
    const gain = Math.max(0, r.card.in - c.in); for (const k of Object.keys(c)) delete c[k]; Object.assign(c, r.card); const next = cardFor(c, x); card.replaceWith(next); x.keep();
    if (gain > 0) { const n = h('div', { class: 'note won in' }, icon('check_circle'), h('span', null, x.w('billWon', { m: x.u.e(gain) }))); const at = next.querySelector('.part') || next.querySelector('.cbody'); at.before(n); }
  }
}
/* Le fichier assemblé pose window.KiwiAI (globalName, tools/build-kiwi-ai.mjs) : KiwiAI.open({ merchant, … }), KiwiAI.close(). L'élément ne
 * s'enregistre qu'à l'ouverture : une vieille copie du fichier, reconnue par host.js, se remplace sans avoir pris le nom. */
let last = null; /* le même élément se rouvre : voir close() */
export function open(o) { if (!customElements.get('kiwi-ai')) customElements.define('kiwi-ai', KiwiAi); let el = document.querySelector('kiwi-ai') || last || document.createElement('kiwi-ai'); last = el; if (!el.isConnected) document.body.append(el); return el.open(o); }
export function close() { const el = document.querySelector('kiwi-ai'); if (el) el.close(); }
