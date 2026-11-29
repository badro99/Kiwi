#!/usr/bin/env node
/* Clients et WhatsApp, un seul écran (assets/clients-book/whatsapp-tab.js).
 *
 * Le propriétaire, 29 nov. 2026 : « combine the wtsp and clients tab, do it
 * nicely and add it to restaurants as well ». On fait tourner le vrai script
 * dans une page minimale et on prouve :
 *   · l'ouverture du carnet (#kcb-root, évènement kcb:open) pose un sélecteur
 *     Clients · WhatsApp dans sa tête, avant « Nouveau client », et un seul ;
 *   · WhatsApp demande les relances à la caisse qui les possède
 *     (`kiwi:relances`, la boutique avec ses avoirs) et n'importe rien quand
 *     elle répond ; revenir à Clients rend la liste ;
 *   · sans réponse (le restaurant), relances.js est importé à la même URL que
 *     celle de pos-boutique.js, avec le carnet partagé et sans avoirs ;
 *   · le rail de la boutique n'a plus d'entrée WhatsApp à part. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let passed = 0;
const ok = (name, fn) => { fn(); passed++; console.log('  ✓ ' + name); };

/* ── une page minimale : arbre, classes, sélecteurs simples, évènements ── */
class El {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.localName = tag; this.children = []; this.parentNode = null; this.attrs = {}; this.listeners = {}; this.style = {}; this._cls = new Set(); this.textContent = ''; this.scrollTop = 7; }
  get id() { return this.attrs.id || ''; }
  set id(v) { this.attrs.id = v; }
  get className() { return [...this._cls].join(' '); }
  set className(v) { this._cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get classList() { const s = this._cls; return { add: (c) => s.add(c), remove: (c) => s.delete(c), contains: (c) => s.has(c), toggle: (c, on) => { if (on === undefined ? !s.has(c) : on) s.add(c); else s.delete(c); } }; }
  get firstChild() { return this.children[0] || null; }
  set innerHTML(v) { if (v) throw new Error('innerHTML non vide inattendu : ' + v); this.children = []; }
  setAttribute(k, v) { if (k === 'class') this.className = v; else this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  appendChild(c) { return this.insertBefore(c, null); }
  insertBefore(c, ref) { c.parentNode = this; const i = ref ? this.children.indexOf(ref) : -1; if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); return c; }
  remove() { if (this.parentNode) this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1); }
  matches(sel) { return sel.startsWith('#') ? this.id === sel.slice(1) : sel.startsWith('.') ? this._cls.has(sel.slice(1)) : this.localName === sel; }
  all() { return this.children.flatMap((c) => [c, ...c.all()]); }
  querySelectorAll(sel) {
    const parts = sel.trim().split(/\s+/);
    return this.all().filter((el) => {
      if (!el.matches(parts[parts.length - 1])) return false;
      let up = el.parentNode, i = parts.length - 2;
      while (i >= 0 && up && up !== this.parentNode) { if (up.matches(parts[i])) i--; up = up.parentNode; }
      return i < 0;
    });
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  closest(sel) { let e = this; while (e && e.matches) { if (e.matches(sel)) return e; e = e.parentNode; } return null; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  dispatchEvent(ev) { ev.target = ev.target || this; let e = this; while (e) { (e.listeners[ev.type] || []).forEach((fn) => fn(ev)); e = ev.bubbles ? e.parentNode : null; } return true; }
}
function page({ answer }) {
  const doc = new El('#document');
  const head = doc.appendChild(new El('head')), body = doc.appendChild(new El('body'));
  doc.head = head; doc.body = body;
  doc.createElement = (t) => new El(t);
  doc.getElementById = (id) => doc.all().find((e) => e.id === id) || null;
  doc.baseURI = 'https://kiwi-os.com/kiwi-caisse';
  const book = (cls, kids = []) => { const e = new El('div'); e.className = cls; kids.forEach((k) => e.appendChild(k)); return e; };
  const add = new El('button'); add.id = 'kcb-add';
  const strip = new El('div'); strip.id = 'kcb-strip';
  const list = new El('div'); list.id = 'kcb-list';
  const top = book('kcb-top', [book('kcb-title'), add]);
  const pg = book('kcb-page', [top, strip, book('kcb-tools'), list]);
  const root = body.appendChild(book('kcb-scroll', [pg]));
  const kcb = new El('div'); kcb.id = 'kcb-root'; kcb.appendChild(root); body.appendChild(kcb);
  const asked = [], imported = [];
  if (answer) doc.addEventListener('kiwi:relances', (e) => { e.detail.handled = true; asked.push(e.detail.el); });
  class CustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; this.bubbles = !!init.bubbles; } }
  const relancesView = (el, d) => imported.push({ el, d });
  const ctx = {
    document: doc, CustomEvent, URL, console, setTimeout,
    localStorage: { getItem: (k) => (k === 'kiwiPairedVenue' ? JSON.stringify({ merchant: 'pasta-corner', name: 'Pasta Corner' }) : null) },
    customElements: { get: (n) => n === 'k-segmented' },
    KiwiClients: { list: () => [{ id: 'c1', name: 'Kaoutar' }] },
    KiwiEnv: { isReal: () => true },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  /* import() n'existe pas dans un script vm : on le remplace par un appel
     qui note l'URL demandée et rend le module simulé. */
  const src = read('assets/clients-book/whatsapp-tab.js').replace('import(new URL(RELANCES, document.baseURI).href)', '__import(new URL(RELANCES, document.baseURI).href)');
  ctx.__urls = [];
  ctx.__import = (u) => { ctx.__urls.push(u); return { then: (f) => { f({ relancesView }); return { catch() {} }; } }; };
  vm.runInContext(src, ctx, { filename: 'whatsapp-tab.js' });
  const open = () => kcb.dispatchEvent(new CustomEvent('kcb:open', { bubbles: true }));
  const seg = () => kcb.querySelector('.kcb-tabs k-segmented');
  const pick = (v) => seg().dispatchEvent({ type: 'kiwi:action', detail: { action: 'k.segmented.select', value: { value: v } } });
  return { doc, kcb, top, add, open, seg, pick, asked, imported, urls: ctx.__urls };
}

console.log('Clients · WhatsApp, un seul écran');

ok('ouvrir le carnet pose Clients · WhatsApp avant « Nouveau client », une seule fois', () => {
  const p = page({ answer: true });
  p.open(); p.open();
  const tabs = p.kcb.querySelectorAll('.kcb-tabs');
  assert.equal(tabs.length, 1);
  assert.equal(p.top.children.indexOf(tabs[0]) + 1, p.top.children.indexOf(p.add));
  assert.deepEqual([...p.seg().options].map((o) => o.value), ['clients', 'whatsapp']);   // tableau du vm : recopié ici
  assert.equal(p.kcb.getAttribute('data-kcb-tab'), 'clients');
  assert.equal(p.kcb.querySelectorAll('.kcb-wa').length, 1);
});

ok('WhatsApp : la boutique répond avec ses relances, rien n’est importé ; retour à Clients', () => {
  const p = page({ answer: true });
  p.open(); p.pick('whatsapp');
  assert.equal(p.kcb.getAttribute('data-kcb-tab'), 'whatsapp');
  assert.equal(p.seg().getAttribute('value'), 'whatsapp');
  assert.deepEqual(p.asked, [p.kcb.querySelector('.kcb-wa')]);
  assert.equal(p.imported.length, 0);
  assert.equal(p.kcb.querySelector('.kcb-scroll').scrollTop, 0);
  p.pick('clients');
  assert.equal(p.kcb.getAttribute('data-kcb-tab'), 'clients');
  assert.equal(p.asked.length, 1);
});

ok('WhatsApp au restaurant : relances.js importé à l’URL de la boutique, carnet partagé, sans avoirs', () => {
  const p = page({ answer: false });
  p.open(); p.pick('whatsapp');
  assert.equal(p.imported.length, 1);
  const stamp = /relances\.js\?v=(\d+)/.exec(read('assets/pos-boutique.js'))[1];
  assert.equal(p.urls[0], 'https://kiwi-os.com/assets/pos-boutique/relances.js?v=' + stamp);
  const d = p.imported[0].d;
  assert.equal(d.noAvoirs, true);
  assert.equal(d.avoirs().length, 0);
  assert.deepEqual([...d.clients()].map((c) => c.id), ['c1']);
  assert.equal(d.slug(), 'pasta-corner');
  assert.equal(d.shop(), 'Pasta Corner');
  assert.equal(d.demo, false);
});

ok('la caisse boutique n’a plus d’entrée WhatsApp à part sur son rail', () => {
  assert.doesNotMatch(read('assets/pos-boutique.js'), /data-bq-view="whatsapp"/);
});

console.log(`\nclients-whatsapp-tab: ${passed} passed`);
