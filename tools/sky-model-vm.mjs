/* Only the elements, events and clocks used by the Sky model tests. */
import fs from 'node:fs';
import vm from 'node:vm';

export function sky(file, { width = 1280, reduce = true, rounded = true } = {}) {
  const timers = new Map(), frames = new Map(), observers = [], subs = [];
  let serial = 0, reads = 0, bars = 0, paints = 0, range = 'hier';
  const noop = () => {}, context = { setTransform: noop, clearRect() { paints++; }, fillRect: noop, beginPath: noop, fill: noop, rect() { bars++; } };
  if (rounded) context.roundRect = context.rect;
  class Observer {
    constructor(fn) { this.fn = fn; observers.push(this); }
    observe(n) { this.n = n; }
    disconnect() { this.n = null; }
  }
  class Node {
    constructor(tag) {
      this.tag = tag; this.children = []; this.attrs = {}; this.dataset = {}; this.listeners = {};
      this.style = { setProperty: noop }; this.className = ''; this.textContent = ''; this.clientHeight = 600; this.scrollTop = 0;
      const names = () => new Set(this.className.split(' '));
      this.classList = { contains: k => names().has(k), toggle: (k, yes) => { const s = names(); s[yes ? 'add' : 'delete'](k); this.className = [...s].join(' '); },
        add: (...ks) => ks.forEach(k => this.classList.toggle(k, true)), remove: (...ks) => ks.forEach(k => this.classList.toggle(k, false)) };
    }
    get isConnected() { return document.contains(this); }
    get offsetWidth() { reads++; return 100; }
    get firstElementChild() { return this.children[0]; }
    get nextElementSibling() { const a = this.parentElement.children; return a[a.indexOf(this) + 1]; }
    getBoundingClientRect() { return { left: 0, right: 320, top: 0, bottom: 100, width: 320, height: 100 }; }
    scrollTo(o) { this.scrollTop = o.top; }
    scrollIntoView() {}
    animate() { return {}; }
    getContext() { return context; }
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'title') this.title = v; if (k === 'class') this.className = v; if (k.startsWith('data-')) this.dataset[k.slice(5)] = String(v); if (k === 'tabindex') this.tabIndex = +v; }
    getAttribute(k) { return this.attrs[k] ?? null; }
    hasAttribute(k) { return k in this.attrs; }
    removeAttribute(k) { delete this.attrs[k]; }
    set innerHTML(html) {
      this.html = html; this.replaceChildren(); let n = this;
      for (const [all, end, tag, attrs] of html.matchAll(/<(\/?)([\w-]+)([^>]*)>|[^<]+/g)) {
        if (!tag) { n.textContent += all; continue; }
        if (end) { n = n.parentElement; continue; }
        const e = new Node(tag); n.append(e);
        for (const [, k, v] of attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) e.setAttribute(k, v ?? '');
        if (!/^(input|img|br)$/.test(tag) && !all.endsWith('/>')) n = e;
      }
    }
    get innerHTML() { return this.html; }
    append(...nodes) { for (const n of nodes) this.insertBefore(n, null); }
    insertBefore(n, ref) {
      if (n.tag === 'fragment') { for (const c of [...n.children]) this.insertBefore(c, ref); return; }
      n.remove(); n.parentElement = this; this.children.splice(ref ? this.children.indexOf(ref) : this.children.length, 0, n);
    }
    prepend(n) { this.insertBefore(n, this.firstElementChild); }
    after(n) { this.parentElement.insertBefore(n, this.nextElementSibling); }
    replaceChildren(...ns) { this.children.forEach(c => c.parentElement = null); this.children = []; this.append(...ns); }
    remove() { const p = this.parentElement; if (p) p.children.splice(p.children.indexOf(this), 1); this.parentElement = null; }
    matches(sel) {
      return sel.split(',').some(s => {
        if (s.includes(':not([disabled])') && this.disabled) return false;
        const path = s.trim().replace(/:not\([^)]+\)/g, '').split(/[ >]+/), name = path.pop();
        const match = name.startsWith('[') ? (() => { const [k, v] = name.slice(1, -1).replaceAll('"', '').split('=');
          const val = k.startsWith('data-') ? this.dataset[k.slice(5)] : this.getAttribute(k); return val != null && (v == null || v === val); })()
          : name.startsWith('.') ? name.slice(1).split('.').every(k => this.classList.contains(k)) : name === this.tag || name === '*';
        return match && (!path.length || this.parentElement?.closest(path.join(' ')));
      });
    }
    contains(el) { for (; el; el = el.parentElement) if (el === this) return true; return false; }
    closest(s) { return this.matches(s) ? this : this.parentElement?.closest(s); }
    querySelectorAll(s) { return this.children.flatMap(n => [...(n.matches(s) ? [n] : []), ...n.querySelectorAll(s)]); }
    querySelector(s) { return this.querySelectorAll(s)[0] || null; }
    focus() { document.activeElement = this; this.fire('focusin'); }
    addEventListener(k, fn) { (this.listeners[k] ||= new Set()).add(fn); }
    removeEventListener(k, fn) { this.listeners[k]?.delete(fn); }
    dispatchEvent() {}
    fire(type, data) {
      const e = { target: this, type, preventDefault() { this.prevented = true; }, ...data };
      for (let n = this; n; n = n.parentElement) n.listeners[type]?.forEach(f => f(e));
      return e;
    }
  }
  const document = new Node('document'), root = document.documentElement = new Node('html'), body = document.body = new Node('body'), sc = new Node('section'), host = new Node('div');
  document.createElement = t => new Node(t); document.createDocumentFragment = () => new Node('fragment');
  document.append(root); root.append(body); body.append(sc); sc.append(host); sc.className = 'sk-in'; host.className = 'sk-own is';
  document.activeElement = body; root.lang = 'en'; root.setAttribute('data-sky', 'page');
  const w = { document, innerWidth: width, devicePixelRatio: 1, matchMedia: () => ({ matches: reduce }), performance, Event, CustomEvent, URLSearchParams, AbortController,
    addEventListener: document.addEventListener.bind(document), dispatchEvent: document.dispatchEvent.bind(document), getComputedStyle: () => ({ getPropertyValue: () => '#111111' }),
    MutationObserver: Observer, ResizeObserver: Observer, IntersectionObserver: Observer,
    requestAnimationFrame(fn) { frames.set(++serial, fn); return serial; }, cancelAnimationFrame: id => frames.delete(id),
    setTimeout(fn) { timers.set(++serial, fn); return serial; }, clearTimeout: id => timers.delete(id),
    KiwiSkyPages: {}, KiwiSky: { ripple: noop }, KiwiSkyDrawing: { comma: s => s, first: s => s }, KiwiHomeChannels: { demo: () => false },
    KiwiDateRange: { getDateRange: () => range, home: () => ({}), subscribe: f => subs.push(f),
      setDateRange(r) { range = r; subs.filter(f => f.page).forEach(f => f(r)); } },
    KiwiSkyHome: { first: s => s, num: String, unit: () => 'MAD', roll(n, s) { n.textContent = s; } }, Kiwi: { handlers: {} } };
  w.window = w; vm.createContext(w); vm.runInContext(fs.readFileSync(new URL('../assets/sky/' + file + '.js', import.meta.url), 'utf8'), w, { filename: file + '.js' });
  function flush(tasks) { for (const [i, f] of [...tasks]) if (tasks.delete(i)) f(performance.now()); }
  return { w, document, host, sc, root, observers, frames, timers, tick: () => flush(timers), frame: () => flush(frames),
    get reads() { return reads; }, get bars() { return bars; }, get paints() { return paints; }, get: s => host.querySelector(s) };
}
