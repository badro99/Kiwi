#!/usr/bin/env node
/* Briefing · un briefing illisible n'est plus recouvert en silence (r22, briefing#B0,
 * assets/briefing-persistence.js).
 *
 * readLocal() lisait un document coupé (quota plein en pleine écriture, autre
 * version) comme « aucun jour », et l'écriture suivante remplaçait les octets :
 * les cartes déjà traitées par la caisse disparaissaient sans trace. Ici, la vraie
 * fabrique de persistance sur un stockage simulé :
 *  1 · un document coupé est mis de côté tel quel (<clé>:corrupt:<empreinte>),
 *      annoncé (kiwi:briefing-corrupt), listé et rendu par recoveryCopies() ;
 *  2 · l'écriture suivante ne touche pas la copie, qu'un accusé efface ;
 *  3 · une forme valide qui n'est pas un briefing est gardée aussi ;
 *  4 · sans place pour la copie, l'original illisible n'est pas réécrit et
 *      durable() le dit ;
 *  5 · après un rechargement, la copie gardée est encore listée ;
 *  6 · le panneau des copies à vérifier la liste, traduite, et se repeint à
 *      l'annonce. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const SRC = process.env.BRIEFING_PERSIST_SRC ? fs.readFileSync(process.env.BRIEFING_PERSIST_SRC, 'utf8') : read('assets/briefing-persistence.js');
let checks = 0;
const ok = (c, m, d) => { assert.ok(c, m + (d !== undefined ? ' · ' + JSON.stringify(d) : '')); checks++; console.log('  ✓ ' + m); };
const VENUE = 'venue-x', KEY = 'kiwi:briefing:v1:acct-1:' + VENUE + ':2026-12-05';

function page(data, { refuse = () => false } = {}) {
  const events = [], dispatched = [];
  class CustomEvent { constructor(type, init) { this.type = type; this.detail = init && init.detail; } }
  const window = { dispatchEvent: (e) => events.push(e) };
  const ctx = vm.createContext({ window, CustomEvent, console, Math, Date, JSON, Number, Object, Array, String });
  vm.runInContext('globalThis.window = window;', ctx);
  const module = { exports: {} };
  vm.runInContext('(function (module) {' + SRC + '\n})', ctx, { filename: 'assets/briefing-persistence.js' })(module);
  const F = module.exports;
  const storage = {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem(k, v) { if (refuse(k)) throw new Error('QuotaExceededError'); data.set(k, String(v)); },
    removeItem: (k) => data.delete(k),
  };
  const P = F.createPersistence({
    slug: () => VENUE, localKey: () => KEY, validSettings: () => ({}), render() {}, compute() {}, isReal: () => false,
    localStorage: storage, keys: () => [...data.keys()], limits: {}, canDispatch: () => true, dispatch: (d) => dispatched.push(d), cloudDoc: () => null,
  });
  return { F, P, events, dispatched };
}
const day = (id, handled) => ({ id, day: '2026-12-05', venue: VENUE, lines: [], updatedAt: 1764900000000, handled });

console.log('briefing-corrupt-recovery-test');

/* 1-2 · un document coupé en pleine écriture */
{
  const data = new Map();
  const first = page(data);
  first.P.writeLocal({ days: [day('d1', { 'low-stock': 1764900000000 })] });
  const good = data.get(KEY);
  ok(/low-stock/.test(good), 'the handled card is on the device before the cut');
  const cut = good.slice(0, Math.floor(good.length / 2));
  data.set(KEY, cut);
  const { F, P, events, dispatched } = page(data);
  ok(P.own().days.length === 0, 'an unreadable briefing shows no invented day');
  const rec = (P.recoveryCopies || (() => []))();
  ok(rec.length === 1 && rec[0].doc === KEY && rec[0].kept === 'local' && rec[0].key.startsWith(KEY + ':corrupt:'), 'its raw bytes are set aside and listed', rec);
  ok(data.get(rec[0].key) === cut && P.recoveryCopies(rec[0].key) === cut && F.recoveryCopies(rec[0].key) === cut, 'verbatim, from the instance and from the page-wide entry the panel reads');
  ok(events.some((e) => e.type === 'kiwi:briefing-corrupt' && e.detail.doc === KEY) && dispatched.some((d) => d.corrupt === true && d.store === 'briefing'), 'the recovery panel and the page are told');
  P.writeLocal({ days: [day('d2', {})] });
  ok(data.get(rec[0].key) === cut && JSON.parse(data.get(KEY)).days[0].id === 'd2', 'the next write lands and leaves the kept copy untouched');
  P.recoveryCopies(rec[0].key, true);
  ok(P.recoveryCopies().length === 0 && !data.has(rec[0].key), 'acknowledging removes it');
}

/* 3 · du JSON valide qui n'est pas un briefing */
{
  const data = new Map([[KEY, '{"cards":[{"id":"old"}]}']]);
  const { P } = page(data);
  P.own();
  ok((P.recoveryCopies || (() => []))().length === 1, 'valid JSON of the wrong shape is set aside too');
}

/* 4 · pas de place pour la copie : l'original n'est pas réécrit */
{
  const cut = '{"days":[{"id":"d9","day":"2026-12-05","handled":{"late';
  const data = new Map([[KEY, cut]]);
  const { P } = page(data, { refuse: (k) => k.includes(':corrupt:') });
  P.own();
  const rec = (P.recoveryCopies || (() => []))();
  ok(rec.length === 1 && rec[0].kept === 'memory', 'with no room for the copy, it is held in memory', rec);
  P.writeLocal({ days: [day('d3', {})] });
  ok(data.get(KEY) === cut && P.durable() === false, 'and the unreadable original is not overwritten; durable() says false');
}

/* 5 · rechargement : la copie gardée reste listée */
{
  const data = new Map([[KEY, '{"days":[{"id":"d4"']]);
  const a = page(data); a.P.own(); a.P.writeLocal({ days: [day('d5', {})] });
  const b = page(data); b.P.own();
  const rec = (b.P.recoveryCopies || (() => []))();
  ok(rec.length === 1 && rec[0].kept === 'local' && b.P.recoveryCopies(rec[0].key) === '{"days":[{"id":"d4"', 'after a reload the kept copy is still listed and readable', rec);
}

/* 6 · le panneau des copies à vérifier */
{
  const data = new Map([[KEY, '{"days":[{"id":"cut']]);
  const { F, P } = page(data); P.own();
  const listeners = {}, appended = [];
  const mk = (tag) => ({ tag, style: {}, children: [], textContent: '', append(...n) { this.children.push(...n); }, setAttribute() {}, remove() {} });
  const document = { readyState: 'complete', createElement: mk, documentElement: { lang: 'en' }, body: { append: (n) => appended.push(n) }, addEventListener() {} };
  const window = { KiwiBriefingPersistence: F, KiwiCaisseLang: { tr: (s) => s, get: () => 'en' }, addEventListener: (n, f) => { listeners[n] = f; } };
  vm.runInContext(read('assets/queue-recovery.js'), vm.createContext({ window, document, setTimeout, Date, Blob: class {}, URL: {}, navigator: {} }));
  const flat = (n) => [n.textContent].concat(...(n.children || []).map(flat));
  const texts = appended.flatMap(flat).join(' | ');
  ok(/Daily briefing unreadable on this device, copy kept/.test(texts), 'the recovery panel lists the kept briefing, in the page language: ' + texts.slice(0, 100));
  ok(typeof listeners['kiwi:briefing-corrupt'] === 'function', 'and repaints when the briefing announces a new copy');
}

console.log(`✓ briefing-corrupt-recovery-test · ${checks} checks`);
