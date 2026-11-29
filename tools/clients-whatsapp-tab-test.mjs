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
function page({ answer, cfg, approve = true, noManager = false }) {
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
  const asked = [], imported = [], saved = [], managerAsked = [], editorAsked = [];
  /* L'éditeur des cadeaux (assets/loyalty-gifts.js) répond sur document, comme en vrai. */
  doc.addEventListener('kiwi:loyalty-gifts', (e) => { editorAsked.push(e.detail); e.detail.api = { read: () => ({ target: 10, reward: 'Plat offert', steps: [{ at: 3, label: 'Tiramisu offert' }, { at: 10, label: 'Plat offert' }] }) }; });
  if (answer) doc.addEventListener('kiwi:relances', (e) => { e.detail.handled = true; asked.push(e.detail.el); });
  class CustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; this.bubbles = !!init.bubbles; } }
  const relancesView = (el, d) => imported.push({ el, d });
  const ctx = {
    document: doc, CustomEvent, URL, console, setTimeout,
    localStorage: { getItem: (k) => (k === 'kiwiPairedVenue' ? JSON.stringify({ merchant: 'pasta-corner', name: 'Pasta Corner' }) : null) },
    customElements: { get: (n) => n === 'k-segmented' },
    KiwiClients: { list: () => [{ id: 'c1', name: 'Kaoutar' }], config: () => cfg || { model: 'visit', visit: { target: 10, reward: '1 offert' } },
      setConfig: (patch) => { saved.push(patch); return patch; } },
    requireManager: (label, fn) => { managerAsked.push(label); if (approve) fn({ role: 'manager' }); },
    KiwiEnv: { isReal: () => true },
    KiwiCaisseCarte: { list: () => [{ id: 'm1', name: 'Tiramisu', price: 35, cat: 'dess', catName: 'Desserts' }, { id: 'm2', name: 'Pastilla', price: 90, cat: 'plats', catName: 'Plats' }, { id: 'm3', name: 'Panna cotta', price: 30, cat: 'dess', catName: 'Desserts' }] },
  };
  if (noManager) delete ctx.requireManager;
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
  const scripts = () => head.children.filter((c) => c.localName === 'script');
  return { doc, kcb, top, add, open, seg, pick, asked, imported, urls: ctx.__urls, saved, managerAsked, editorAsked, scripts };
}

console.log('Clients · WhatsApp, un seul écran');

ok('ouvrir le carnet pose Clients · WhatsApp avant « Nouveau client », une seule fois', () => {
  const p = page({ answer: true });
  p.open(); p.open();
  const tabs = p.kcb.querySelectorAll('.kcb-tabs');
  assert.equal(tabs.length, 1);
  assert.equal(p.top.children.indexOf(tabs[0]) + 1, p.top.children.indexOf(p.add));
  assert.deepEqual([...p.seg().options].map((o) => o.value), ['clients', 'fidelite', 'whatsapp']);   // tableau du vm : recopié ici
  assert.deepEqual([...p.seg().options].map((o) => o.label), ['Clients', 'Fidélité', 'WhatsApp']);
  assert.equal(p.kcb.getAttribute('data-kcb-tab'), 'clients');
  assert.equal(p.kcb.querySelectorAll('.kcb-wa').length, 1);
  assert.equal(p.kcb.querySelectorAll('.kcb-loy').length, 1);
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

const tick = () => new Promise((r) => setTimeout(r, 0));
const loaded = async (p) => { p.scripts()[0].onload(); await tick(); };
const button = (p) => p.kcb.querySelector('.kcb-loy-save');
const click = (b) => b.dispatchEvent({ type: 'click' });

console.log('\nFidélité dans le même écran');

await (async () => {
  const p = page({ answer: true });
  p.open(); p.pick('fidelite');
  assert.equal(p.kcb.getAttribute('data-kcb-tab'), 'fidelite');
  const stamp = /loyalty-gifts\.js\?v=(\d+)/.exec(read('assets/features.js'))[1];
  assert.equal(p.scripts().length, 1);
  assert.equal(p.scripts()[0].src, 'https://kiwi-os.com/assets/loyalty-gifts.js?v=' + stamp);
  assert.equal(button(p).disabled, true);
  await loaded(p);
  assert.equal(p.editorAsked.length, 1);
  assert.deepEqual({ ...p.editorAsked[0].visit }, { target: 10, reward: '1 offert' });
  assert.deepEqual(JSON.parse(JSON.stringify(p.editorAsked[0].groups)), [
    { id: 'dess', name: 'Desserts', items: [{ id: 'm1', name: 'Tiramisu', price: 35 }, { id: 'm3', name: 'Panna cotta', price: 30 }] },
    { id: 'plats', name: 'Plats', items: [{ id: 'm2', name: 'Pastilla', price: 90 }] }]);
  assert.equal(button(p).disabled, false);
  passed++; console.log('  ✓ Fidélité charge l’éditeur du tableau de bord à la même URL que features.js et lui passe la carte actuelle et les plats de la caisse, par catégorie');

  click(button(p));
  assert.deepEqual(p.managerAsked, ['Modifier la carte de fidélité']);
  assert.equal(p.saved.length, 1);
  assert.equal(p.saved[0].model, 'visit');
  assert.deepEqual(p.saved[0].visit.steps.map((s) => s.at), [3, 10]);
  passed++; console.log('  ✓ enregistrer passe par le code manager, puis écrit la carte de visites et ses cadeaux');

  p.pick('clients'); p.pick('fidelite');
  assert.equal(p.scripts().length, 1);
  assert.equal(p.editorAsked.length, 1);
  passed++; console.log('  ✓ revenir sur Fidélité garde l’éditeur ouvert, sans le recharger ni perdre la saisie');
})();

await (async () => {
  const p = page({ answer: true, approve: false });
  p.open(); p.pick('fidelite'); await loaded(p);
  click(button(p));
  assert.equal(p.managerAsked.length, 1);
  assert.equal(p.saved.length, 0);
  passed++; console.log('  ✓ sans code manager, rien n’est enregistré');
})();

await (async () => {
  const p = page({ answer: true, noManager: true });
  p.open(); p.pick('fidelite'); await loaded(p);
  click(button(p));
  assert.equal(p.saved.length, 0);
  passed++; console.log('  ✓ sans le pavé manager (caisse-app.js absent), rien n’est enregistré non plus : la porte reste fermée');
})();

await (async () => {
  const p = page({ answer: true, cfg: { model: 'amount', amount: { perMad: 1, threshold: 100 }, visit: { target: 10, reward: '1 offert' } } });
  p.open(); p.pick('fidelite');
  assert.equal(p.kcb.querySelectorAll('.kcb-loy-note').length, 1);
  const q = page({ answer: true, cfg: { model: 'amount', auto: true, visit: {} } });
  q.open(); q.pick('fidelite');
  assert.equal(q.kcb.querySelectorAll('.kcb-loy-note').length, 0);
  passed++; console.log('  ✓ un programme à points choisi est signalé avant d’être remplacé ; un défaut déduit, non');
})();

console.log(`\nclients-whatsapp-tab: ${passed} passed`);
