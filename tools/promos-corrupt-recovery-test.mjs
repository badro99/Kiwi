#!/usr/bin/env node
/* Rating 22, promos#A1, promos#B0, promos#A2 et promos#B2 (assets/promos.js).
 * Une règle de promotion ou son journal d'éditions illisible (écriture coupée
 * par un quota plein, autre version) n'est plus lu comme « aucune promotion »
 * puis recouvert : la copie brute est mise de côté avec la clé
 * <clé>:corrupt:<empreinte>, la page le dit (kiwi:local-save corrupt:true, et
 * le panneau des copies à vérifier la liste, traduite), recoveryCopies() la
 * rend et l'accuse. Si même la copie est refusée,
 * le document illisible n'est pas réécrit. Témoin rechargement : document ET
 * journal coupés ensemble, la page suivante ne revient pas au prix fort en
 * silence et le serveur reprend la promotion. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const PROMOS = process.env.PROMOS_SRC ? fs.readFileSync(process.env.PROMOS_SRC, 'utf8') : read('assets/promos.js');
let checks = 0;
const ok = (c, m, d) => { assert.ok(c, m + (d !== undefined ? ' · ' + JSON.stringify(d) : '')); checks++; console.log('  ✓ ' + m); };
const KEY = 'kiwi:bqPromos:v1:venue-x';

function page(data, { refuse = () => false, lang = 'en' } = {}) {
  const events = [], toasts = [];
  const localStorage = { getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem(k, v) { if (refuse(k)) throw new Error('QuotaExceededError'); data.set(k, String(v)); }, removeItem: (k) => data.delete(k) };
  class CustomEvent { constructor(type, init) { this.type = type; this.detail = init && init.detail; } }
  const document = { documentElement: { getAttribute: () => lang } };
  let attached = null;
  const window = { localStorage, document, dispatchEvent: (e) => events.push(e), CustomEvent, Kiwi: { toast: (m, o) => toasts.push({ m, o }) },
    KiwiCloudDoc: { currentSlug: () => 'venue-x', attach: (o) => { attached = o; return { push() {} }; } } };
  const ctx = vm.createContext({ window, document, localStorage, CustomEvent, console, Set, Map, Math, Date, JSON, Number, Object, Array, String, Intl, Promise });
  vm.runInContext('globalThis.window = window;', ctx);
  for (const [f, src] of [['assets/kit/haptics.js', read('assets/kit/haptics.js')], ['assets/promo-rules.js', read('assets/promo-rules.js')], ['assets/promos.js', PROMOS]]) vm.runInContext(src, ctx, { filename: f });
  const P = window.KiwiPromos; P.use('venue-x');
  /* cloud-doc simulé : la copie serveur arrive, fusionnée puis écrite */
  const serverArrives = (server) => { P.cloud(); attached.write(attached.merge(attached.read(), server)); };
  return { P, events, toasts, serverArrives };
}
const promo = (id) => ({ id, name: 'Soldes ' + id, kind: 'percent', value: 30, scope: 'tout' });

console.log('promos-corrupt-recovery-test');

/* A1/B0 · le document des règles est coupé en pleine écriture */
{
  const data = new Map();
  const first = page(data); first.P.save(promo('p1'));
  const good = data.get(KEY);
  const cut = good.slice(0, Math.floor(good.length / 2));
  data.set(KEY, cut);
  const { P, events } = page(data);
  ok(P.list().length === 0, 'an unreadable rule document applies no invented promotion');
  const rec = P.recoveryCopies();
  ok(rec.length === 1 && rec[0].doc === KEY && rec[0].kept === 'local' && rec[0].key.startsWith(KEY + ':corrupt:'), 'it is set aside and listed', rec);
  ok(data.get(rec[0].key) === cut && P.recoveryCopies(rec[0].key) === cut, 'the raw bytes are kept verbatim');
  ok(events.some((e) => e.type === 'kiwi:local-save' && e.detail.corrupt === true && e.detail.store === 'promos'), 'the page is told (kiwi:local-save corrupt)');
  ok(events.some((e) => e.type === 'kiwi:promos-corrupt' && e.detail.doc === KEY), 'and the recovery panel is told (kiwi:promos-corrupt)');
  P.save(promo('p2'));
  ok(data.get(rec[0].key) === cut, 'a new save does not touch the kept copy');
  P.recoveryCopies(rec[0].key, true);
  ok(P.recoveryCopies().length === 0 && !data.has(rec[0].key), 'acknowledging removes it');
}

/* A1 · une forme valide mais qui n'est pas un document de règles */
{
  const data = new Map([[KEY, '{"promotions":[{"id":"old"}]}']]);
  const { P } = page(data);
  ok(P.recoveryCopies().length === 1, 'valid JSON of the wrong shape is set aside too');
}

/* B0 · la copie de côté refusée : l'original n'est pas réécrit */
{
  const data = new Map([[KEY, '{"v":1,"promos":[{"id":"p9","na']]);
  const { P } = page(data, { refuse: (k) => k.includes(':corrupt:') });
  ok(P.recoveryCopies()[0].kept === 'memory', 'with no room for the copy, it is held in memory');
  P.save(promo('p3'));
  ok(data.get(KEY) === '{"v":1,"promos":[{"id":"p9","na' && P.durable() === false, 'and the unreadable original is not overwritten; durable() says false');
}

/* A2/B2 · document ET journal coupés ensemble, puis rechargement */
{
  const data = new Map();
  const first = page(data); first.P.save(promo('p1'));
  data.set(KEY, data.get(KEY).slice(0, 25));
  data.set(KEY + ':edits', data.get(KEY + ':edits').slice(0, 7));
  const { P, serverArrives } = page(data);
  const rec = P.recoveryCopies().map((r) => r.doc).sort();
  ok(JSON.stringify(rec) === JSON.stringify([KEY, KEY + ':edits']), 'both the rules and their edit journal are kept', rec);

  // la copie serveur arrive : la promotion revient
  serverArrives({ v: 1, promos: [Object.assign(promo('p1'), { updatedAt: Date.now() })], deleted: [] });
  ok(P.list().some((p) => p.id === 'p1'), 'the server copy brings the promotion back');
  ok(P.durable() === true && JSON.parse(data.get(KEY)).promos.some((p) => p.id === 'p1'), 'and it is written back to the device');
  ok(P.recoveryCopies().length === 2, 'the kept copies stay until someone acknowledges them');
}

/* Le panneau des copies à vérifier liste la copie, traduite, et l'accuse */
{
  const src = read('assets/queue-recovery.js');
  const data = new Map([[KEY, '{"v":1,"promos":[{"id":"cut']]);
  const { P } = page(data);
  const listeners = {}; const appended = [];
  const mk = (tag) => ({ tag, style: {}, children: [], textContent: '', append(...n) { this.children.push(...n); }, setAttribute() {}, remove() {} });
  const document = { readyState: 'complete', createElement: mk, documentElement: { lang: 'en' }, body: { append: (n) => appended.push(n) }, addEventListener() {} };
  const window = { KiwiPromos: P, KiwiCaisseLang: { tr: (s) => s, get: () => 'en' }, addEventListener: (n, f) => { listeners[n] = f; } };
  vm.runInContext(src, vm.createContext({ window, document, setTimeout, Date, Blob: class {}, URL: {}, navigator: {} }));
  const flat = (n) => [n.textContent].concat(...(n.children || []).map(flat));
  const texts = appended.flatMap(flat).join(' | ');
  ok(/Promotions unreadable on this device, copy kept/.test(texts), 'the recovery panel lists the kept promotions copy, in the page language: ' + texts.slice(0, 120));
  ok(typeof listeners['kiwi:promos-corrupt'] === 'function', 'and repaints when promotions announce a new copy');
}

console.log(`✓ promos-corrupt-recovery-test · ${checks} checks`);
