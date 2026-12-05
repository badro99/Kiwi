#!/usr/bin/env node
/* Rating 22, menu#A0, menu#B0 et menu#B1.
 *  A0/B0/A2 · une publication de carte en attente que la tablette refuse de garder
 *          (stockage plein ou privé) ne vit plus qu'en mémoire : la page le dit
 *          une fois, traduit, et le bandeau d'attente devient « non gardée sur
 *          cet appareil : ne rechargez pas » (data-durable="no") jusqu'à ce
 *          qu'une écriture passe ou que le serveur confirme.
 *  B1    · le coût d'un article est écrit à part : s'il n'est pas gardé (refus,
 *          exception, magasin qui avale l'écriture), l'éditeur le dit dans un
 *          second message au lieu d'annoncer seulement « enregistré ». */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const STATE = process.env.MENU_STATE_SRC || 'assets/menu-catalog/state.js';
const EDITOR = process.env.MENU_EDITOR_SRC || 'assets/menu-catalog/item-editor.js';
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; console.log('  ✓ ' + m); };
const settle = () => new Promise((r) => setImmediate(r));

console.log('menu-pending-durable-test');

/* A0/B0 · publication en attente que la tablette ne garde pas */
{
  const source = fs.readFileSync(STATE, 'utf8');
  const start = source.indexOf('  function pull()'), end = source.indexOf('  /* ───────────────── boot', start);
  const timers = new Map(), nodes = new Map(), disk = new Map(), toasts = [];
  let timerId = 0, full = true, fail = true;
  const data = { cats: [{ id: 'cat' }], items: [{ id: 'pending-edit' }] };
  const cloud = { read: true, base: {}, updatedTs: 1 };
  const document = { documentElement: { getAttribute: () => 'en' }, body: { appendChild(el) { nodes.set(el.id, el); } }, getElementById: (id) => nodes.get(id),
    createElement: () => ({ style: {}, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, remove() { nodes.delete(this.id); } }) };
  const venue = { id: 'shop' };
  const window = { addEventListener() {}, Kiwi: { toast: (msg, o) => toasts.push({ msg, o }) },
    KiwiVenue: { getVenueData: () => venue, getCurrentVenueData: () => venue } };
  vm.runInNewContext(source.slice(start, end) + '\nwindow.publish = publish; window.schedulePublish = schedulePublish; window.reload = function () { pendingPublishes.clear(); paintPending(); return pull(); };', { window, document, Map, Promise, JSON, Math,
    localStorage: { getItem: (k) => disk.get(k), setItem: (k, v) => { if (full) throw new Error('QuotaExceededError'); disk.set(k, v); }, removeItem: (k) => disk.delete(k) },
    isBoutiqueForRead: () => false, recoverLocalMenu() {}, isCustom: () => false, adoptServerMenu() {},
    isRealSession: () => true, isBoutiqueVenue: () => false, storeSlug: () => 'shop', cloudFor: () => cloud,
    store: { get: () => data }, menuSnapshot: (v) => JSON.parse(JSON.stringify(v)),
    tr: (w) => w.en, syncSay: (_, en) => en,
    setTimeout: (fn, delay) => { const id = ++timerId; timers.set(id, { fn, delay }); return id; }, clearTimeout: (id) => timers.delete(id),
    fetch: async (_, o) => { if (!o.method) return { ok: true, json: async () => ({ merchant: 'shop', updatedTs: 2, menu: data }) }; if (fail) throw new Error('offline'); return { ok: true, json: async () => ({ ok: true, updatedTs: 2 }) }; },
  });
  window.publish('shop'); await settle();
  const el = nodes.get('menu-publish-pending');
  ok(el && el.attrs['data-durable'] === 'no', 'storage refused: the pending banner is marked not durable');
  ok(el && /not kept on this device: do not reload/.test(el.textContent), 'and tells the owner not to reload: ' + (el && el.textContent));
  const kept1 = () => toasts.filter((t) => /Menu not kept on this device/.test(t.msg));
  ok(kept1().length === 1 && kept1()[0].o.force === true, 'a translated warning is shown once');
  window.schedulePublish('shop'); await settle();
  ok(kept1().length === 1, 'a second edit while still refused does not repeat the warning');
  /* Rechargement pendant le refus : la modification n'était qu'en mémoire,
   * rien ne prétend la retrouver ; l'avertissement était venu AVANT. */
  const warnedAt = toasts.findIndex((t) => /Menu not kept on this device/.test(t.msg));
  await window.reload(); await settle();
  ok(warnedAt === 0 && !disk.has('kiwiMenuPending:shop') && !nodes.has('menu-publish-pending'), 'reload while refused: nothing durable was claimed, and the warning came before the loss');
  window.schedulePublish('shop'); await settle();
  full = false; window.schedulePublish('shop'); await settle();
  ok(nodes.get('menu-publish-pending').attrs['data-durable'] === 'yes' && nodes.get('menu-publish-pending').textContent === 'Publication pending', 'once a write lands, the banner goes back to the plain pending text');
  ok(JSON.parse(disk.get('kiwiMenuPending:shop')).data.items[0].id === 'pending-edit', 'and the pending edit is on the device');
  fail = false; full = false; window.publish('shop'); await settle();
  ok(!nodes.has('menu-publish-pending'), 'the server acknowledgement still clears it');
}

/* B1 · le coût d'un article non gardé est dit à part */
{
  const src = fs.readFileSync(EDITOR, 'utf8');
  const a = src.indexOf('      if (costId && KC && KC.setItemCost) {');
  const startDecl = src.lastIndexOf('\n', src.lastIndexOf('let costFailed', a) > -1 ? src.lastIndexOf('let costFailed', a) : a) + 1;
  const endLine = src.indexOf('\n', src.indexOf("tr(T.saved)", a)) + 1;
  const afterSaved = src.slice(endLine, src.indexOf('\n', endLine) + 1);
  const block = src.slice(Math.min(startDecl, a), endLine) + (/costFailed/.test(afterSaved) ? afterSaved : '');
  function run(KC, costRaw = '42') {
    const toasts = [];
    const ctx = { costId: 'it1', costRaw, KC, T: { saved: { en: 'Item saved' } }, tr: (w) => w.en,
      m: { close() {} }, render() {}, window: { Kiwi: { toast: (msg, o) => toasts.push({ msg, o }) }, KiwiStaff: { name: 'Sara' } }, Math };
    vm.runInNewContext('(function(){' + block.replace(/^\s*let costFailed = false;\s*$/m, 'var costFailed = false;') + '\n})()', ctx);
    return toasts;
  }
  const kept = new Map();
  const good = { setItemCost: (id, mad) => { if (mad > 0) kept.set(id, mad); else kept.delete(id); return {}; }, itemCost: (id) => (kept.has(id) ? kept.get(id) : null) };
  let t = run(good);
  ok(t.length === 1 && t[0].msg === 'Item saved', 'a kept cost: only the saved message');
  t = run({ setItemCost: () => { throw new Error('quota'); }, itemCost: () => null });
  ok(t.length === 2 && /cost was not kept/.test(t[1].msg) && t[1].o.type === 'warning', 'setItemCost throwing: a separate warning says the cost was not kept');
  t = run({ setItemCost: () => null, itemCost: () => null });
  ok(t.length === 2 && /cost was not kept/.test(t[1].msg), 'setItemCost returning null (item not found): reported');
  t = run({ setItemCost: () => ({}), itemCost: () => 10 });
  ok(t.length === 2 && /cost was not kept/.test(t[1].msg), 'the store swallowing the write (read-back shows the old cost): reported');
  kept.set('it1', 42);
  t = run(good, '');
  ok(t.length === 1 && kept.size === 0, 'clearing the cost is a success, not a warning');
}

console.log(`✓ menu-pending-durable-test · ${checks} checks`);
