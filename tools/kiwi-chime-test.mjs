#!/usr/bin/env node
// The Kiwi sound (assets/kiwi-chime.js, 10 Dec 2026): what plays, when, and when
// it stays quiet. A fake Web Audio counts the bell strikes; the bell feed and the
// till inbox are checked for the event they send. No browser, no audio device.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

process.chdir(new URL('..', import.meta.url).pathname);
let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('  ✓ ' + name); };
const CHIME = fs.readFileSync('assets/kiwi-chime.js', 'utf8');

/* A Web Audio that records what would sound. */
function fakeAudio(log) {
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = (kind) => ({ kind, connect() {}, start(t) { if (kind === 'osc') log.push(this.frequency.v); }, stop() {}, frequency: { v: 0, value: 0, setValueAtTime(f) { this.v = f; } }, gain: param(), Q: param(), delayTime: param(), type: '' });
  return class {
    constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 8000; this.destination = {}; }
    resume() { this.state = 'running'; return Promise.resolve(); }
    createOscillator() { return node('osc'); } createGain() { return node('gain'); }
    createBiquadFilter() { return node('filter'); } createDelay() { return node('delay'); }
    createBufferSource() { return node('src'); }
    createDynamicsCompressor() { const c = node('comp'); for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) c[k] = param(); return c; }
    createBuffer(_c, len) { return { getChannelData: () => new Float32Array(len) }; }
  };
}
function chimeWorld({ active = true, store = new Map(), lang = 'fr', audio = true } = {}) {
  const log = [], listeners = {};
  const document = {
    documentElement: { lang, dir: lang === 'ar' ? 'rtl' : 'ltr' },
    addEventListener: (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); },
    dispatchEvent: (e) => { (listeners[e.type] || []).forEach((fn) => fn(e)); return !e.defaultPrevented; },
    querySelectorAll: () => [],
  };
  class CustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; this.cancelable = !!init.cancelable; this.defaultPrevented = false; } preventDefault() { if (this.cancelable) this.defaultPrevented = true; } }
  const window = { addEventListener() {}, removeEventListener() {}, AudioContext: audio ? fakeAudio(log) : undefined };
  const sandbox = { window, document, CustomEvent, navigator: { userActivation: { hasBeenActive: active } }, Date, Math, Object, String, Float32Array, setTimeout: (f) => f(), Promise,
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) } };
  vm.runInNewContext(CHIME, sandbox);
  const ask = (kind) => { const e = new CustomEvent('kiwi:chime', { detail: { kind }, cancelable: true }); document.dispatchEvent(e); return e; };
  return { K: window.KiwiChime, log, ask, document, CustomEvent, store };
}

await ok('three sounds, the signature two coins and a bounce, the alert on one low note', () => {
  const w = chimeWorld();
  assert.deepEqual(Array.from(w.K.kinds), ['order', 'booking', 'bill', 'alert']);
  assert.equal(w.K.play('order'), true);
  /* four partials per coin: the first of each is the note */
  assert.deepEqual([w.log[0], w.log[4], w.log[8]], [2093, 2637.02, 2637.02], 'do, mi, then the bounce');
  assert.equal(w.log.length, 12);
  w.log.length = 0; w.K.play('booking');
  assert.deepEqual([w.log[0], w.log[4]], [1567.98, 2093], 'the booking is the same coin, lower, no bounce');
  w.log.length = 0; w.K.play('bill');
  assert.deepEqual([w.log[0], w.log[5]], [1760, 1760], 'the bill request is the counter bell: one firm tap, a lighter second');
  assert.ok(!w.log.some((f) => f === 2093 || f === 2637.02), 'a bill asked for is not money yet, so not the coin');
  w.log.length = 0; w.K.play('alert');
  assert.ok(w.log.includes(659.25) && !w.log.some((f) => f === 2093 || f === 2637.02), 'the alert never sounds like money');
  assert.equal(w.log.filter((f) => f === 659.25).length, 2, 'two strikes on the same note');
});
await ok('a burst of orders is one sound; another kind still plays', () => {
  const w = chimeWorld();
  assert.equal(w.K.play('order'), true);
  assert.equal(w.K.play('order'), false, 'the same sound waits 4 s');
  assert.equal(w.K.play('alert'), true, 'a different sound is not held back');
  assert.equal(w.K.play('order', { force: true }), true, '« Écouter » always plays');
});
await ok('switched off: nothing plays, and the till does not fall back to its old beep', () => {
  const w = chimeWorld({ store: new Map([['kiwiChime', '0']]) });
  assert.equal(w.K.enabled(), false);
  assert.equal(w.K.play('order'), false);
  const e = w.ask('order');
  assert.equal(e.defaultPrevented, true, 'quiet on purpose, so the fallback stays quiet too');
  assert.equal(w.log.length, 0);
  w.K.setEnabled(true);
  assert.equal(w.store.get('kiwiChime'), '1');
  assert.equal(w.ask('order').defaultPrevented, true);
  assert.ok(w.log.length > 0);
});
await ok('before any touch on the page, or with no Web Audio, it says so and the old beep may play', () => {
  const idle = chimeWorld({ active: false });
  assert.equal(idle.K.play('order'), false);
  assert.equal(idle.ask('order').defaultPrevented, false, 'not handled: the caller keeps its own sound');
  const mute = chimeWorld({ audio: false });
  assert.equal(mute.K.play('order'), false);
  const odd = chimeWorld();
  assert.equal(odd.ask('fanfare').defaultPrevented, false, 'an unknown sound is not ours');
});
await ok('the setting row reads clean in three languages, with a real switch', () => {
  for (const [lang, title] of [['fr', 'Son des nouvelles commandes'], ['en', 'New order sound'], ['ar', 'صوت الطلبات الجديدة']]) {
    const w = chimeWorld({ lang });
    const el = { nodeType: 1, innerHTML: '', setAttribute() {} };
    w.document.dispatchEvent(new w.CustomEvent('kiwi:chime-mount', { detail: { el } }));
    assert.ok(el.innerHTML.includes(title), lang);
    assert.ok(/role="switch" aria-checked="true"/.test(el.innerHTML) && el.innerHTML.includes('data-chime-listen'), lang);
    assert.ok(!/—|undefined|font-style:\s*italic/.test(el.innerHTML), lang + ' reads clean');
    if (lang === 'ar') assert.ok(el.innerHTML.includes('translateX(-16px)'), 'the knob slides the other way in Arabic');
  }
});

/* ── the bell feed: what rings ───────────────────────────────────────────── */
function bell(reads) {
  const rung = [], listeners = {};
  let i = 0;
  const document = { hidden: true, querySelector: () => null, querySelectorAll: () => [], body: {},
    addEventListener: (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); },
    dispatchEvent: (e) => { if (e.type === 'kiwi:chime') rung.push(e.detail.kind); return true; } };
  class CustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } }
  const shop = { v: 'shop-a' };
  const window = { KiwiI18n: { getLang: () => 'fr' }, addEventListener() {}, KiwiLive: { merchant: () => shop.v }, KiwiEnv: { isReal: () => true } };
  vm.runInNewContext(fs.readFileSync('assets/notifications-feed.js', 'utf8'), {
    window, document, CustomEvent, setInterval: () => 0, setTimeout: (f) => f(), clearTimeout: () => {},
    fetch: async () => ({ ok: true, status: 200, json: async () => reads[Math.min(i++, reads.length - 1)] }),
    MutationObserver: class { observe() {} }, Intl, Date,
    localStorage: { getItem: () => null, setItem() {} },
  });
  return { F: window.KiwiNotifFeed, rung, shop };
}
const T = 1_800_000_000_000;
const R = (items, now = T, seenAt = 0) => ({ ok: true, items, seenAt, now });
await ok('opening the dashboard never rings; a new online order plays the signature', async () => {
  const b = bell([
    R([{ kind: 'web-orders', n: 1, at: T - 60e3 }, { kind: 'print-incident', sub: 'offline', n: 1, at: T - 30e3 }]),
    R([{ kind: 'web-orders', n: 1, at: T - 60e3 }], T + 60e3),
    R([{ kind: 'web-orders', n: 2, at: T + 100e3 }], T + 120e3),
  ]);
  await b.F.read(true);
  assert.deepEqual(b.rung, [], 'what was there before is not news');
  await b.F.read(true);
  assert.deepEqual(b.rung, [], 'nothing new');
  await b.F.read(true);
  assert.deepEqual(b.rung, ['order']);
});
await ok('a booking is softer, a problem gets the alert after the happy sound, read lines stay quiet', async () => {
  const b = bell([
    R([], T),
    R([{ kind: 'bookings', n: 1, at: T + 10e3 }, { kind: 'till-offline', n: 1, at: T + 20e3 }, { kind: 'voids', n: 1, at: T + 30e3 }], T + 60e3),
    R([{ kind: 'approvals', n: 1, at: T + 90e3 }], T + 120e3, T + 100e3),
  ]);
  await b.F.read(true); await b.F.read(true);
  assert.deepEqual(b.rung, ['booking', 'alert'], 'a cancellation plays nothing');
  await b.F.read(true);
  assert.deepEqual(b.rung, ['booking', 'alert'], 'already read on another device: no sound');
});
await ok('switching shop sets a new reference instead of ringing for the other shop', async () => {
  const b = bell([R([], T), R([{ kind: 'web-orders', n: 3, at: T + 50e3 }], T + 60e3)]);
  await b.F.read(true);
  b.shop.v = 'shop-b';
  await b.F.read(true);
  assert.deepEqual(b.rung, []);
});

/* ── wiring ──────────────────────────────────────────────────────────────── */
await ok('the till asks for the Kiwi sound first and keeps its old beep only as a fallback', () => {
  const inbox = fs.readFileSync('assets/orderpro-inbox.js', 'utf8');
  const at = inbox.indexOf("new CustomEvent('kiwi:chime', { detail: { kind: 'order' }, cancelable: true })");
  assert.ok(at > 0 && at < inbox.indexOf('[880, 1174]'), 'asked before the old tones');
  assert.match(inbox, /if \(!asked \|\| !asked\.defaultPrevented\) try \{/);
});
await ok('one stamp everywhere: the till bootstrap, the dashboard startup list and the offline shell', () => {
  const stamp = (s) => (s.match(/assets\/kiwi-chime\.js\?v=(\d+)/) || [])[1];
  const sw = stamp(fs.readFileSync('kiwi-sw.js', 'utf8'));
  assert.ok(sw);
  assert.equal(stamp(fs.readFileSync('assets/caisse-pwa.js', 'utf8')), sw, 'the till loads it from its PWA bootstrap');
  assert.equal(stamp(fs.readFileSync('assets/pages/dashboard-startup.js', 'utf8')), sw);
  assert.ok(!fs.readFileSync('kiwi-caisse.html', 'utf8').includes('kiwi-chime.js'), 'no new script tag on the till shell (it is at its ceiling)');
});
await ok('no paid sound, no file to fetch, no em dash', () => {
  assert.doesNotMatch(CHIME, /new Audio\(|\.mp3|\.wav|https?:\/\//);
  assert.doesNotMatch(CHIME.replace(/\/\*[\s\S]*?\*\//g, ''), /—/);
});

console.log(`\nkiwi-chime: ${n} passed`);
