#!/usr/bin/env node
/* tools/packs-orderpro-test.mjs · « Brunch it » on the guest QR page (OrderPro).
 *
 * Browse, 21 Dec 2026: La Béné carries a pack « Brunch it » at +50 DH. Ticked,
 * the guest must pick one hot drink, one cold drink and one yogurt; not ticked,
 * those questions do not exist (functions/api/_rules-packs.js).
 *
 * Boots the real split page (assets/orderpro-menu.js, orderpro-page.js and
 * assets/orderpro/*.js) in a vm with a small DOM, loads a menu through the same
 * projection the page reads (sanitizeMenu + publicMenu), then drives the dish
 * sheet: the pack card, its hidden steps, the gated add button, the +50 price,
 * the cart label, and the payload, which is fed to the server's priceOrder()
 * so the guest's price and the server's agree.
 *
 *   node tools/packs-orderpro-test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deadlineVmSource } from './deadline-vm-source.mjs';
import { sanitizeMenu, publicMenu } from '../functions/api/menu.js';
import { priceOrder } from '../functions/api/order/_guest-pricing.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(ROOT);
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const map = JSON.parse(read('tools/fixtures/orderpro/split.json'));
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
/* Values from the vm live in another realm: compare their JSON shape. */
const plain = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const eq = (a, b, msg) => { assert.deepEqual(plain(a), plain(b), msg); checks++; };

/* ── The carte, as the dashboard writes it ────────────────────────────────── */
const RAW = {
  cats: [{ id: 'brunch', name: 'Brunch' }, { id: 'drinks', name: 'Boissons' }],
  opts: [
    { id: 'og_eggs', name: 'Œufs', kind: 'one', required: true,
      choices: [{ id: 'oc_scr', name: 'Brouillés' }, { id: 'oc_fried', name: 'Au plat' }] },
    { id: 'pk_brunch', name: 'Brunch it', pack: true, price: 50, steps: ['st_hot', 'st_cold', 'st_yog'],
      choices: [{ id: 'pc_brunch', name: 'Brunch it', price: 0 }],
      i18n: { en: { name: 'Brunch it', m: 1 }, ar: { name: 'برانش', m: 1 } } },
    { id: 'st_hot', name: 'Boisson chaude', packOf: 'pk_brunch',
      choices: [{ id: 'sc_cap', name: 'Cappuccino', itemId: 'it_cap' }, { id: 'sc_tea', name: 'Thé', itemId: 'it_tea' }] },
    { id: 'st_cold', name: 'Boisson froide', packOf: 'pk_brunch',
      choices: [{ id: 'sc_oj', name: "Jus d'orange", itemId: 'it_oj' }, { id: 'sc_lem', name: 'Citronnade', itemId: 'it_lem' }] },
    { id: 'st_yog', name: 'Yaourt', packOf: 'pk_brunch',
      choices: [{ id: 'sc_gran', name: 'Granola & Fruit', itemId: 'it_gran' }] },
  ],
  items: [
    { id: 'it_bene', name: 'La Béné', price: 78, catId: 'brunch', opts: ['og_eggs'], packs: ['pk_brunch'] },
    { id: 'it_cap', name: 'Cappuccino', price: 22, catId: 'drinks', opts: [] },
    { id: 'it_tea', name: 'Thé', price: 15, catId: 'drinks', opts: [] },
    { id: 'it_oj', name: "Jus d'orange", price: 25, catId: 'drinks', opts: [] },
    { id: 'it_lem', name: 'Citronnade', price: 22, catId: 'drinks', opts: [] },
    { id: 'it_gran', name: 'Granola & Fruit', price: 30, catId: 'drinks', opts: [] },
  ],
};
const published = (raw) => publicMenu(sanitizeMenu(JSON.parse(JSON.stringify(raw))), true);

/* ── A small DOM: enough of the dish sheet for the real code to run ───────── */
function makeDom() {
  const nodes = new Map();
  function element(classes = '', attrs = {}) {
    const cls = new Set(String(classes).split(/\s+/).filter(Boolean));
    const dataset = {};
    for (const [k, v] of Object.entries(attrs)) if (k.startsWith('data-')) dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = v;
    const el = {
      children: [], dataset, attrs: { ...attrs }, value: '', textContent: '', hidden: 'hidden' in attrs, style: { setProperty() {} },
      classList: { add: (...xs) => xs.forEach((x) => cls.add(x)), remove: (...xs) => xs.forEach((x) => cls.delete(x)), contains: (x) => cls.has(x),
        toggle(x, on) { if (on === undefined) on = !cls.has(x); if (on) cls.add(x); else cls.delete(x); return on; } },
      setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
      removeAttribute(k) { delete this.attrs[k]; }, addEventListener() {}, closest() { return null; }, scrollTo() {}, scrollIntoView() {}, focus() {},
      querySelectorAll(sel) { return all(this, sel); }, querySelector(sel) { return all(this, sel)[0] || null; },
    };
    return el;
  }
  function matches(el, sel) {
    const m = /^\.([\w-]+)(?:\[data-([\w-]+)="([^"]*)"\])?$/.exec(sel);
    if (!m) return false;
    if (!el.classList.contains(m[1])) return false;
    return !m[2] || el.attrs['data-' + m[2]] === m[3];
  }
  function all(root, sel) {
    const out = [];
    const walk = (n) => n.children.forEach((c) => { if (matches(c, sel)) out.push(c); walk(c); });
    walk(root);
    return out;
  }
  /* #custom-options: the sheet's groups and chips, parsed from what the page wrote. */
  function parse(html) {
    const groups = [];
    const tag = /<div class="(option-group(?: [^"]*)?)"([^>]*)>|<button class="(option-chip(?: [^"]*)?)"([^>]*)>/g;
    const attrsOf = (s) => {
      const a = {};
      for (const m of s.matchAll(/([\w-]+)="([^"]*)"/g)) a[m[1]] = m[2].replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
      if (/\shidden(\s|$)/.test(s)) a.hidden = '';
      return a;
    };
    for (const m of html.matchAll(tag)) {
      if (m[1]) groups.push(element(m[1], attrsOf(m[2])));
      else groups[groups.length - 1].children.push(element(m[3], attrsOf(m[4])));
    }
    return groups;
  }
  function node(id) {
    if (!nodes.has(id)) {
      const el = element();
      let html = '';
      Object.defineProperty(el, 'innerHTML', {
        get: () => html,
        set: (v) => { html = String(v); if (id === '#custom-options') el.children = parse(html); },
      });
      nodes.set(id, el);
    }
    return nodes.get(id);
  }
  const sheet = () => node('#custom-options');
  const document = {
    createElement: () => element(), head: { appendChild() {} }, documentElement: element(), hidden: false, readyState: 'loading', body: element(),
    querySelector: (sel) => (sel.startsWith('.option') ? sheet().querySelector(sel) : node(sel)),
    querySelectorAll: (sel) => (sel.startsWith('.option') ? sheet().querySelectorAll(sel) : []),
    getElementById: (id) => node('#' + id), addEventListener() {}, write() {},
  };
  return { document, node, sheet };
}

/* ── Boot the real split page, as tools/orderpro-split-test.mjs does ─────── */
function boot(lang) {
  const dom = makeDom();
  const storage = new Map([['kiwiLang', lang], ['orderProLang', lang]]);
  const instances = {};
  let owner;
  const toasts = [];
  const sandbox = {
    document: dom.document, location: { search: '?s=test&t=7', pathname: '/OrderPro.html' }, URLSearchParams, console, TextEncoder, Uint8Array,
    CSS: { escape: (s) => String(s) }, setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1, clearInterval() {}, requestAnimationFrame: () => 1,
    navigator: {}, matchMedia: () => ({ matches: false }),
    localStorage: { get length() { return storage.size; }, key: (i) => [...storage.keys()][i], getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) },
    fetch: async () => ({ ok: true, json: async () => ({ ok: true }) }), addEventListener() {},
  };
  sandbox.window = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(read('assets/orderpro-menu.js'), ctx);
  const scripts = [];
  dom.document.write = (text) => scripts.push(text);
  dom.document.head.appendChild = (s) => scripts.push(s.src);
  vm.runInContext(read('assets/orderpro-page.js'), ctx);
  const urls = scripts.map((s) => String(s).split('?')[0]);
  ok(urls.includes('assets/orderpro/menu.js') && urls.includes('assets/orderpro/draft.js'), 'the page loads its menu and draft parts');
  const create = ctx.KiwiOrderMenu.orderProParts.create;
  ctx.KiwiOrderMenu.orderProParts.create = function (name, scope) { return (instances[name] = create(name, scope)); };
  for (const url of urls) {
    vm.runInContext(deadlineVmSource(read(url)), ctx);
    if (!owner && ctx.KiwiOrderMenu.orderProParts.owner) {
      const factory = ctx.KiwiOrderMenu.orderProParts.owner;
      ctx.KiwiOrderMenu.orderProParts.owner = () => (owner = factory());
    }
  }
  for (const ext of map.extensions) vm.runInContext(read(ext.file), ctx);
  const api = Object.assign({}, ...Object.values(instances));
  for (const name of map.states.map((s) => s.name)) Object.defineProperty(api, name, { get: () => owner.read(name), set: (v) => owner.write(name, v) });
  api.currentLang = lang;
  const payload = (lines) => ctx.KiwiOrderMenu.orderProParts.extension('draft', 'create')({
    linesCopy: lines, itemOf: (id) => api.MENU.find((m) => m.id === id), nameOf: (id) => id,
    describeOptionChoices: api.describeOptionChoices, describeOptionVisuals: api.describeOptionVisuals, groupLabel: api.groupLabel,
  }).makeLinesPayload('ref-test');
  return { api, dom, ctx, guest: sandbox.KiwiGuest, payload, toasts };
}

const fakeEnv = (menu) => ({ DB: { prepare: () => ({ bind: () => ({ first: async () => ({ data: JSON.stringify(menu), updated_ts: 1 }) }) }) } });
const group = (dom, key) => dom.sheet().children.find((g) => g.dataset.opt === key);
const chip = (dom, key, choice) => group(dom, key).children.find((c) => c.dataset.choice === choice);
const addDisabled = (dom) => dom.node('#custom-add-btn').getAttribute('aria-disabled') === 'true';

/* ── 1. The rule copy in orderpro-menu.js is the server's rule ───────────── */
{
  const rule = await import('../functions/api/_rules-packs.js');
  const app = boot('fr');
  const copy = app.ctx.KiwiOrderMenu.packs;
  ok(copy && typeof copy.dishGroups === 'function', 'KiwiOrderMenu.packs carries the shared rule');
  const lib = published(RAW).opts;
  const item = published(RAW).items.find((i) => i.id === 'it_bene');
  for (const taken of [false, true]) {
    eq(copy.dishGroups(item, lib, () => taken).map((g) => g.id), rule.dishGroups(item, lib, () => taken).map((g) => g.id), 'same questions as the server, pack taken: ' + taken);
  }
  eq(copy.packLabel(lib.find((g) => g.id === 'pk_brunch'), { name: 'x' }), 'Brunch it', 'a pack writes its name alone');
}

/* ── 2. The projection keeps packs, steps and item.packs ─────────────────── */
{
  const menu = published(RAW);
  const pk = menu.opts.find((g) => g.id === 'pk_brunch');
  const st = menu.opts.find((g) => g.id === 'st_hot');
  ok(pk.pack === true && pk.price === 50 && pk.steps.join() === 'st_hot,st_cold,st_yog', 'the published pack keeps pack, price and steps');
  ok(st.packOf === 'pk_brunch' && st.required === true, 'a published step keeps packOf and is required');
  eq(menu.items.find((i) => i.id === 'it_bene').packs, ['pk_brunch'], 'the published dish keeps item.packs');
}

/* ── 3. The dish sheet: pack card, hidden steps, gate, price ─────────────── */
const SERVER_MENU = sanitizeMenu(JSON.parse(JSON.stringify(RAW)));
for (const lang of ['fr', 'en', 'ar']) {
  const app = boot(lang);
  const { api, dom } = app;
  ok(api.bootRestaurant(published(RAW)), lang + ': the carte boots');
  const bene = api.MENU.find((m) => m.id === 'it_bene');
  eq(bene.options.map((o) => o.key), ['og_eggs', 'pk_brunch', 'st_hot', 'st_cold', 'st_yog'], lang + ': options, then the pack, then its steps');
  ok(bene.options[1].pack && !bene.options[1].required && bene.options[1].price === 50, lang + ': the pack is an optional single box at +50');
  ok(bene.options.slice(2).every((o) => o.packOf === 'pk_brunch' && o.required), lang + ': each step is required and names its pack');

  api.openCustomizer(bene);
  const pk = group(dom, 'pk_brunch');
  ok(pk && pk.classList.contains('is-pack'), lang + ': the pack renders as a pack card');
  const toggle = pk.children[0];
  ok(toggle.classList.contains('pack-toggle') && toggle.getAttribute('role') === 'switch' && toggle.getAttribute('aria-checked') === 'false', lang + ': the card is a switch, off');
  ok(dom.sheet().innerHTML.includes('+'), lang + ': the pack shows its price');
  const packName = lang === 'ar' ? 'برانش' : 'Brunch it';
  ok(dom.sheet().innerHTML.includes(packName), lang + ': the pack name is translated like any option group');
  for (const s of ['st_hot', 'st_cold', 'st_yog']) ok(group(dom, s).hidden, lang + ': ' + s + ' hidden while the pack is off');
  ok(!dom.sheet().innerHTML.includes('+0'), lang + ': a free choice shows no +0');

  /* Eggs only: the dish can be added at base price, no pack questions. */
  api.selectCustomizerChoice('og_eggs', 'oc_scr', 'single');
  ok(!addDisabled(dom), lang + ': eggs picked, pack off: add is enabled');
  eq(api.customizerUnitPrice(), 78, lang + ': base price without the pack');

  /* Tick the pack: steps appear, add is gated until each has one choice. */
  api.selectCustomizerChoice('pk_brunch', 'pc_brunch', 'single');
  ok(toggle.getAttribute('aria-checked') === 'true' && pk.classList.contains('is-on'), lang + ': ticking turns the switch on');
  for (const s of ['st_hot', 'st_cold', 'st_yog']) ok(!group(dom, s).hidden, lang + ': ' + s + ' revealed by the pack');
  eq(api.customizerUnitPrice(), 128, lang + ': the price includes the +50');
  ok(addDisabled(dom), lang + ': add disabled until every step is answered');
  api.selectCustomizerChoice('st_hot', 'sc_cap', 'single');
  ok(addDisabled(dom), lang + ': still disabled with one step answered');
  api.selectCustomizerChoice('st_cold', 'sc_oj', 'single');
  ok(addDisabled(dom), lang + ': still disabled with two steps answered');
  api.selectCustomizerChoice('st_yog', 'sc_gran', 'single');
  ok(!addDisabled(dom), lang + ': every step answered, add enabled');
  ok(chip(dom, 'st_hot', 'sc_cap').classList.contains('is-active'), lang + ': the picked step choice is marked');
  /* A required step keeps its one answer: a second tap does not clear it. */
  api.selectCustomizerChoice('st_hot', 'sc_cap', 'single');
  eq(api.customizerSelections.st_hot, 'sc_cap', lang + ': a step is one required choice');

  /* Untick: steps hide and lose their picks; tick again: they start empty. */
  api.selectCustomizerChoice('pk_brunch', 'pc_brunch', 'single');
  eq([api.customizerSelections.st_hot, api.customizerSelections.st_cold, api.customizerSelections.st_yog], ['', '', ''], lang + ': unticking drops the step picks');
  for (const s of ['st_hot', 'st_cold', 'st_yog']) ok(group(dom, s).hidden, lang + ': ' + s + ' hidden again');
  ok(!chip(dom, 'st_hot', 'sc_cap').classList.contains('is-active'), lang + ': the dropped pick is no longer marked');
  eq(api.customizerUnitPrice(), 78, lang + ': unticked, back to the base price');
  ok(!addDisabled(dom), lang + ': unticked, add enabled again');
  api.selectCustomizerChoice('pk_brunch', 'pc_brunch', 'single');
  ok(addDisabled(dom), lang + ': re-ticked, the steps must be answered again');
  api.selectCustomizerChoice('st_hot', 'sc_cap', 'single');
  api.selectCustomizerChoice('st_cold', 'sc_oj', 'single');
  api.selectCustomizerChoice('st_yog', 'sc_gran', 'single');

  /* Add: one cart line at base + 50, labelled like the kitchen ticket. */
  api.confirmCustomizer();
  const lines = [...api.cart.values()];
  eq(lines.length, 1, lang + ': one cart line');
  eq(lines[0].unitPrice, 128, lang + ': the cart line costs base + 50');
  if (lang === 'fr') eq(api.describeOptions(lines[0]), "Brouillés · Brunch it · Cappuccino · Jus d'orange · Granola & Fruit", 'fr: the cart summary names the pack alone, then each pick');
  const sent = app.payload(lines);
  eq(sent.length, 1, lang + ': one line sent');
  eq(sent[0].optionChoices.map((p) => p.group + ':' + p.choiceId),
    ['og_eggs:oc_scr', 'pk_brunch:pc_brunch', 'st_hot:sc_cap', 'st_cold:sc_oj', 'st_yog:sc_gran'], lang + ': the pack choice plus one per step');
  ok(!JSON.stringify(sent[0].optionChoices).includes('"pack"'), lang + ': the JSON carries no client-only flag');
  if (lang === 'fr') eq(sent[0].options, "Œufs: Brouillés · Brunch it · Boisson chaude: Cappuccino · Boisson froide: Jus d'orange · Yaourt: Granola & Fruit", 'fr: the options text follows packLabel');

  /* The server prices the very same line the same way. */
  const priced = await priceOrder(fakeEnv(SERVER_MENU), 'browse', JSON.parse(JSON.stringify(sent)), { publicCaller: true });
  eq(priced.invalidOptions, [], lang + ': the server accepts the pack line');
  eq(priced.total, 128, lang + ': the server total is base + 50, as the guest saw');
  eq(priced.lines[0].unitPrice, lines[0].unitPrice, lang + ': server and guest unit price agree');
  eq(priced.lines[0].options, "Œufs: Brouillés · Brunch it · Boisson chaude: Cappuccino · Boisson froide: Jus d'orange · Yaourt: Granola & Fruit", lang + ': the server writes the same ticket text');

  /* Reorder (same round) reprices from the carte: the pack's +50 counts. */
  ok(app.guest && app.guest._test && typeof app.guest._test.unitPriceOf === 'function', lang + ': the guest bridge is loaded');
  eq(app.guest._test.unitPriceOf(bene, lines[0].options), 128, lang + ': a reordered pack line keeps its +50');

  /* Re-open to edit (menu-changed): the guest's own picks are still there, minus what the carte dropped. */
  const key = [...api.cart.keys()][0];
  api.openCustomizer(bene, 1, key);
  ok(group(dom, 'pk_brunch').children[0].getAttribute('aria-checked') === 'true' && !group(dom, 'st_hot').hidden, lang + ': the re-opened sheet keeps the pack the guest took');
  ok(!addDisabled(dom), lang + ': every step is still answered');
  api.closeCustomizer();
  const lesser = { ...bene, options: bene.options.map((o) => o.key === 'st_hot' ? { ...o, choices: o.choices.filter((c) => c.id !== 'sc_cap') } : o) };
  api.openCustomizer(lesser, 1, key);
  ok(addDisabled(dom), lang + ': the drink that ran out must be answered again, the other steps are kept');
  api.closeCustomizer();
  api.openCustomizer(bene, 1);
  ok(group(dom, 'pk_brunch').children[0].getAttribute('aria-checked') === 'false' && group(dom, 'st_hot').hidden, lang + ': the same dish opened from the menu still starts with nothing taken');
  api.closeCustomizer();
}

/* ── 4. Without the pack, and a step the server must refuse ──────────────── */
{
  const app = boot('fr');
  const { api } = app;
  api.bootRestaurant(published(RAW));
  const bene = api.MENU.find((m) => m.id === 'it_bene');
  api.openCustomizer(bene);
  api.selectCustomizerChoice('og_eggs', 'oc_fried', 'single');
  api.confirmCustomizer();
  const line = [...api.cart.values()][0];
  eq(line.unitPrice, 78, 'no pack: base price');
  const sent = app.payload([line]);
  eq(sent[0].optionChoices.map((p) => p.group), ['og_eggs'], 'no pack: no pack or step choice is sent');
  const priced = await priceOrder(fakeEnv(SERVER_MENU), 'browse', sent, { publicCaller: true });
  eq(priced.total, 78, 'no pack: the server agrees');
  /* A forged step without its pack is a free drink: refused, as the page never sends it. */
  const forged = await priceOrder(fakeEnv(SERVER_MENU), 'browse', [{ ...sent[0], optionChoices: [...sent[0].optionChoices, { group: 'st_hot', choiceId: 'sc_cap', label: 'Cappuccino' }] }], { publicCaller: true });
  eq(forged.invalidOptions, ['La Béné'], 'a step without its pack is refused by the server');
}

/* ── 5. A pack that cannot be finished is not offered; formulas get none ─── */
{
  const soldOut = JSON.parse(JSON.stringify(RAW));
  soldOut.items.find((i) => i.id === 'it_gran').avail = false; // the only yogurt
  const app = boot('fr');
  app.api.bootRestaurant(published(soldOut));
  eq(app.api.MENU.find((m) => m.id === 'it_bene').options.map((o) => o.key), ['og_eggs'], 'a step emptied by a sold-out article hides the pack and its steps');

  const lemOut = JSON.parse(JSON.stringify(RAW));
  lemOut.items.find((i) => i.id === 'it_lem').avail = false;
  const app2 = boot('fr');
  app2.api.bootRestaurant(published(lemOut));
  const cold = app2.api.MENU.find((m) => m.id === 'it_bene').options.find((o) => o.key === 'st_cold');
  eq(cold.choices.map((c) => c.id), ['sc_oj'], 'a sold-out step choice is hidden, the pack stays');

  const formula = JSON.parse(JSON.stringify(RAW));
  formula.items.push({ id: 'it_menu', name: 'Menu brunch', price: 99, catId: 'brunch', opts: ['og_eggs'], packs: ['pk_brunch'],
    formula: { slots: [{ id: 'sl_d', label: 'Boisson', min: 1, max: 1, choices: [{ itemId: 'it_tea', extra: 0 }] }] } });
  const app3 = boot('fr');
  app3.api.bootRestaurant(published(formula));
  const menuItem = app3.api.MENU.find((m) => m.id === 'it_menu');
  ok(menuItem && !menuItem.options.some((o) => o.pack || o.packOf), 'a formula never offers packs');

  const noPacks = JSON.parse(JSON.stringify(RAW));
  noPacks.items.find((i) => i.id === 'it_bene').opts.push('st_hot'); // a step put on the dish directly
  delete noPacks.items.find((i) => i.id === 'it_bene').packs;
  const app4 = boot('fr');
  app4.api.bootRestaurant(published(noPacks));
  eq(app4.api.MENU.find((m) => m.id === 'it_bene').options.map((o) => o.key), ['og_eggs'], 'a step is never asked outside its pack');
}

console.log(`✓ packs-orderpro-test · ${checks} checks: pack card and switch, steps hidden until ticked, add gated per step, +50 priced, untick drops picks, payload priced identically by priceOrder (FR/EN/AR)`);
