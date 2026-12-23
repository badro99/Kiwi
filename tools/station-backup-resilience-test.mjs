#!/usr/bin/env node
/* Rating 22, print#B0 et print#B1 : la copie serveur du routage des imprimantes
 * (assets/printer/station-backup.js).
 *  B0 · la caisse lit la copie du commerce A, change de commerce (nouvel
 *       appairage) pendant la lecture : elle ne pose jamais le routage de A
 *       dans B, et n'envoie rien à A non plus.
 *  B1 · une lecture ou une écriture qui pend s'arrête à 12 s ; un routage
 *       enregistré reste « non confirmé » (clé kiwiStationBackupPending:<commerce>,
 *       en mémoire si la tablette refuse) jusqu'à ce que le serveur l'ait ; il
 *       repart seul (30 s puis plus long), la caisse le dit une fois, traduit,
 *       et un succès efface l'attente. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import tillLanguage from './caisse-lang-source.cjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const SRC = process.env.STATION_BACKUP_SRC ? fs.readFileSync(process.env.STATION_BACKUP_SRC, 'utf8') : read('assets/printer/station-backup.js');
const settle = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const ROUTING = { profiles: [{ id: 'prof_k', name: 'Cuisine', type: 'ip', ip: '192.168.11.87', port: 9100 }], bindings: { cuisson: 'prof_k' } };
const OTHER = { profiles: [{ id: 'prof_b', name: 'Bar', type: 'ip', ip: '192.168.11.100', port: 9100 }], bindings: { bar: 'prof_b' } };
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; console.log('  ✓ ' + m); };

function till({ local, merchant = 'browse', storageThrows = false, lang } = {}) {
  const store = new Map(local === undefined ? [] : [['kiwiStationPrinters:' + merchant, JSON.stringify(local)]]);
  const state = { merchant, now: 0 };
  const timers = [];
  const listeners = {}, posts = [], toasts = [], reads = [];
  let fetchImpl = null;
  const printer = {
    getStationConfig: () => JSON.parse(store.get('kiwiStationPrinters:' + state.merchant) || '{"profiles":[],"bindings":{}}'),
    setStationConfig: (cfg) => {
      const data = { profiles: cfg.profiles, bindings: cfg.bindings, updatedAt: 1 };
      store.set('kiwiStationPrinters:' + state.merchant, JSON.stringify(data));
      (listeners['kiwi:station-printers-config'] || []).forEach((fn) => fn({ detail: data }));
    },
  };
  const window = {
    KiwiKitchenRelay: { merchant: () => state.merchant }, KiwiPrinter: printer,
    addEventListener: (name, fn) => { (listeners[name] = listeners[name] || []).push(fn); },
  };
  if (lang) window.KiwiCaisseLang = { tr: (s) => lang[s] || s };
  const setTimeout = (fn, ms) => { const t = { fn, at: state.now + (ms || 0), live: true }; timers.push(t); return t; };
  const clearTimeout = (t) => { if (t) t.live = false; };
  async function advance(ms) {
    const end = state.now + ms;
    for (;;) {
      const next = timers.filter((t) => t.live && t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      state.now = next.at; next.live = false; next.fn(); await settle();
    }
    state.now = end; await settle();
  }
  const fetch = (url, init) => fetchImpl(url, init || {});
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { if (storageThrows && k.startsWith('kiwiStationBackupPending:')) throw new Error('QuotaExceededError'); store.set(k, v); },
    removeItem: (k) => store.delete(k),
  };
  const stack = { appendChild: (el) => toasts.push(el.textContent) };
  const ctx = {
    window, fetch, JSON, Array, Number, String, Promise, Object, Math, Error, localStorage, setTimeout, clearTimeout, AbortController,
    document: { getElementById: (id) => (id === 'toast-stack' ? stack : null), createElement: () => ({ remove() {} }) },
  };
  vm.runInNewContext(SRC, ctx);
  const api = { window, store, state, posts, toasts, reads, printer, advance,
    setFetch(fn) { fetchImpl = fn; },
    boot: () => window.KiwiStationBackup.boot(),
    save: (cfg) => printer.setStationConfig(cfg),
    pending: (m = state.merchant) => store.get('kiwiStationBackupPending:' + m) };
  return api;
}
/* Un serveur en mémoire par commerce ; `mode` décide ce qu'il fait. */
function server(t, docs, mode = () => 'ok') {
  t.setFetch((url, init) => {
    const m = init.method === 'POST' ? JSON.parse(init.body).merchant : decodeURIComponent(/merchant=([^&]+)/.exec(url)[1]);
    const how = mode(init.method === 'POST' ? 'write' : 'read', m);
    if (how === 'hang') return new Promise((resolve, reject) => { if (init.signal) init.signal.addEventListener('abort', () => reject(new Error('aborted'))); });
    if (how === 'down') return Promise.reject(new TypeError('Failed to fetch'));
    if (how === 'error') return Promise.resolve({ ok: false, status: 503, json: async () => ({ error: 'unavailable' }) });
    const doc = docs[m] || (docs[m] = { data: null, rev: 0 });
    if (init.method === 'POST') {
      const body = JSON.parse(init.body);
      t.posts.push(body);
      if (body.baseRev !== doc.rev) return Promise.resolve({ ok: false, status: 409, json: async () => ({ error: 'stale', rev: doc.rev }) });
      doc.data = body.data; doc.rev += 1;
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true, rev: doc.rev }) });
    }
    t.reads.push(m);
    return Promise.resolve({ ok: true, status: 200, json: async () => ({ data: doc.data, rev: doc.rev }) });
  });
}

console.log('station-backup-resilience-test');

/* B0 · changement de commerce pendant la lecture */
{
  const t = till({ local: undefined, merchant: 'store-a' });
  const docs = { 'store-a': { data: ROUTING, rev: 3 }, 'store-b': { data: OTHER, rev: 1 } };
  let release = null;
  server(t, docs);
  const real = t.window.KiwiStationBackup;
  t.setFetch((url, init) => new Promise((resolve) => { release = () => resolve({ ok: true, status: 200, json: async () => ({ data: docs['store-a'].data, rev: 3 }) }); }));
  real.boot();
  await settle();
  t.state.merchant = 'store-b';   // la caisse est appairée à un autre commerce pendant la lecture
  release(); await settle();
  ok(t.store.get('kiwiStationPrinters:store-b') == null, 're-pairing during the read: the old store routing is not restored into the new store');
  ok(t.toasts.length === 0 && t.posts.length === 0, 'and nothing is announced or uploaded for the old store');
}

/* B1 · une lecture qui pend s'arrête, le démarrage ne reste pas suspendu */
{
  const t = till({ local: ROUTING });
  let mode = 'hang';
  server(t, {}, () => mode);
  t.save(ROUTING); await settle();
  ok(t.pending() && JSON.parse(t.pending()).bindings.cuisson === 'prof_k', 'a saved routing is recorded as unconfirmed before any network answer');
  await t.advance(12000);
  ok(t.window.KiwiStationBackup.status().lastError === 'read', 'a read that hangs stops at the 12 s deadline');
  ok(t.toasts.length === 1, 'the till says once that the backup is not confirmed');
  ok(t.window.KiwiStationBackup.status().pending === true, 'the routing stays marked as unconfirmed');
  mode = 'ok';
  await t.advance(30000);
  ok(t.posts.length === 1 && t.pending() == null, 'it goes again by itself after 30 s and a success clears the record');
  ok(t.window.KiwiStationBackup.status().lastError === '' && t.toasts.length === 1, 'no further warning once it landed');
}

/* B1 · une écriture refusée est réessayée, de plus en plus loin */
{
  const t = till({ local: ROUTING });
  let writes = 'error';
  server(t, {}, (kind) => (kind === 'write' ? writes : 'ok'));
  t.save(ROUTING); await settle();
  ok(t.window.KiwiStationBackup.status().lastError === 'unavailable' && t.pending(), 'a refused upload is kept with its reason');
  await t.advance(30000);
  ok(t.window.KiwiStationBackup.status().tries === 2, 'the first retry runs after 30 s');
  await t.advance(60000);
  ok(t.window.KiwiStationBackup.status().tries === 2, 'the next one waits longer than 30 s');
  writes = 'ok';
  await t.advance(60000);
  ok(t.pending() == null && t.window.KiwiStationBackup.status().tries === 0, 'the second retry (2 min) lands and clears the record');
}

/* B1 · le routage non confirmé survit à un redémarrage et part au démarrage */
{
  const t = till({ local: ROUTING });
  t.store.set('kiwiStationBackupPending:browse', JSON.stringify(ROUTING));
  const docs = { browse: { data: OTHER, rev: 2 } };
  server(t, docs);
  t.boot(); await settle();
  ok(t.posts.length === 1 && docs.browse.data.bindings.cuisson === 'prof_k' && t.pending() == null, 'a routing left unconfirmed by a previous session is sent at boot');
}

/* B1 · la tablette pleine : l'attente reste en mémoire et le dit */
{
  const t = till({ local: ROUTING, storageThrows: true });
  server(t, {}, () => 'down');
  t.save(ROUTING); await settle();
  const st = t.window.KiwiStationBackup.status();
  ok(st.pending === true && st.unsaved === true, 'with storage refused, the unconfirmed routing is kept in memory and flagged');
}

/* B1 · un succès ancien n'efface pas un routage plus récent qui attend */
{
  const t = till({ local: ROUTING });
  let releaseFirst = null, posts = 0, readsDown = false;
  t.setFetch((url, init) => {
    if (init.method === 'POST') { posts++; return new Promise((r) => { releaseFirst = () => r({ ok: true, status: 200, json: async () => ({ ok: true, rev: 1 }) }); }); }
    if (readsDown) return Promise.reject(new TypeError('Failed to fetch'));
    return Promise.resolve({ ok: true, status: 200, json: async () => ({ data: null, rev: 0 }) });
  });
  t.save(ROUTING); await settle();          // en vol : l'écriture attend
  readsDown = true;
  const NEXT = { profiles: ROUTING.profiles.concat(OTHER.profiles), bindings: { cuisson: 'prof_k', bar: 'prof_b' } };
  t.save(NEXT); await settle();             // le plus récent n'arrive pas au serveur
  releaseFirst(); await settle();           // l'ancien atterrit
  const left = JSON.parse(t.pending() || 'null');
  ok(posts === 1 && left && left.bindings.bar === 'prof_b', 'the older upload landing does not wipe the newer unconfirmed routing');
}

/* B1 · le message passe par la langue de la caisse */
{
  const EN = { 'Copie du routage des imprimantes non confirmée, nouvel essai automatique': 'Printer routing backup not confirmed, retrying automatically' };
  const t = till({ local: ROUTING, lang: EN });
  server(t, {}, () => 'down');
  t.save(ROUTING); await settle();
  ok(t.toasts[0] === 'Printer routing backup not confirmed, retrying automatically', 'the warning reads in the till language');
  const lang = tillLanguage();
  ok(lang.includes('"Copie du routage des imprimantes non confirmée, nouvel essai automatique": ["Printer routing backup not confirmed, retrying automatically", "'),
    'the till dictionary has the English and Arabic lines');
}

console.log(`✓ station-backup-resilience-test · ${checks} checks`);
