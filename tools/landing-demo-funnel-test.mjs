#!/usr/bin/env node
/* « Demander une démo » on the landing (assets/landing-demo-funnel.js), and
 * #0169/#0170 boutique inventory on a phone.
 *
 * The sheet used to be five steps ending in a WhatsApp message the visitor
 * still had to send; a request filled in and never sent reached nobody. It is
 * now one short form posted to /api/demo-request (stored in D1, shown in the
 * operator console), with WhatsApp kept as the fallback when the server
 * cannot take it. The server side is tools/demo-request-api-test.mjs.
 *
 *   node tools/landing-demo-funnel-test.mjs
 */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import pagesProSource from './pages-pro-test-source.cjs'; // pages-pro.js en quatre fichiers depuis le 22 octobre 2026

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
let passed = 0, failed = 0;
function ok(label, fn) {
  try { fn(); passed++; console.log(`  ✓ ${label}`); }
  catch (e) { failed++; console.log(`  ✗ ${label}\n      ${String(e.message).split('\n')[0]}`); }
}

function load(lang) {
  const store = {};
  const window = {};
  const ctx = {
    window, console, JSON, Object, Array, String, Number, Date, Math, RegExp, encodeURIComponent, setTimeout, clearTimeout, AbortController,
    requestAnimationFrame: (f) => f(),
    location: { pathname: '/' + lang + '/', search: '', hash: '' },
    localStorage: { getItem: () => null },
    sessionStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } },
    document: { documentElement: { getAttribute: (a) => (a === 'lang' ? lang : null) }, addEventListener() {}, currentScript: null },
  };
  window.window = window;
  vm.createContext(ctx);
  vm.runInContext(read('assets/trades.js'), ctx);
  vm.runInContext(read('assets/landing-demo-funnel.js'), ctx);
  return window;
}

const src = read('assets/landing-demo-funnel.js');
async function okAsync(label, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${label}`); }
  catch (e) { failed++; console.log(`  ✗ ${label}\n      ${String(e.message).split('\n')[0]}`); }
}
const json = (status, body) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
/* The real sheet in a minimal DOM: its markup, its listeners, the page's demo links. */
function sheet(lang, { search = '', answer = () => json(200, { ok: true, reference: 'D-0000-TEST' }), trades } = {}) {
  const local = memory(), session = memory();
  const listeners = {}, docClick = [], timers = [], deadlines = [], replaced = [], calls = [];
  let open = null;
  const lock = new Set();
  const stub = () => ({ focus() {}, matches: () => true, scrollIntoView() {} });
  const body = { innerHTML: '', scrollTop: 0, querySelector: stub };
  const make = () => {
    const n = { innerHTML: '', className: '', classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, removeAttribute() {},
      addEventListener: (t, f) => { listeners[t] = f; }, remove() {}, contains: () => true,
      querySelector: (s) => (s === '[data-body]' ? body : stub()), querySelectorAll: () => [] };
    return n;
  };
  const document = {
    documentElement: { getAttribute: (a) => (a === 'lang' ? lang : null), classList: { add: (c) => lock.add(c), remove: (c) => lock.delete(c) } },
    body: { appendChild: (n) => { open = n; } }, head: { appendChild() {} }, activeElement: null, readyState: 'complete', currentScript: null,
    addEventListener: (t, f) => { if (t === 'click') docClick.push(f); }, getElementById: () => ({}), querySelector: () => null, createElement: make,
  };
  const window = {};
  const ctx = {
    window, document, console, JSON, Object, Array, String, Number, Date, Math, RegExp, Promise, Uint8Array, encodeURIComponent, AbortController, crypto: globalThis.crypto,
    setTimeout: (f, ms) => { (ms === 12000 ? deadlines : ms === 0 ? timers : []).push(f); return 0; }, clearTimeout() {},
    requestAnimationFrame: (f) => f(), location: { pathname: '/' + lang + '/', search, hash: '' },
    history: { state: null, replaceState: (_, __, url) => replaced.push(url) },
    localStorage: local, sessionStorage: session, navigator: {},
    fetch: (url, options) => { calls.push({ url, options }); return api.answer(); },
  };
  window.window = window;
  vm.createContext(ctx);
  if (trades) window.KiwiTrades = { LIST: trades }; else vm.runInContext(read('assets/trades.js'), ctx);
  vm.runInContext(read('assets/landing-demo-funnel.js'), ctx);
  const F = window.KiwiDemoFunnel;
  const api = {
    F, local, session, timers, deadlines, replaced, calls, answer,
    html: () => body.innerHTML, shell: () => (open ? open.innerHTML : ''), isOpen: () => lock.has('kdf-lock'),
    waHref: () => (body.innerHTML.match(/data-wa-aside href="([^"]+)"/) || [])[1] || '',
    /* A click on a link of the page, through the sheet's own capture listener. */
    click({ href, text, attrs = {} }) {
      const a = { textContent: text, getAttribute: (k) => (k === 'href' ? href : attrs[k] ?? null), hasAttribute: (k) => k in attrs };
      const matches = (sel) => sel.split(/,\s*/).some((one) => {
        const m = one.match(/^a\[href\^="([^"]+)"\]$/);
        if (m) return href.startsWith(m[1]);
        const d = one.match(/^a\[([\w-]+)\]$/);
        return !!(d && d[1] in attrs);
      });
      let prevented = false;
      const e = { button: 0, defaultPrevented: false, preventDefault: () => { prevented = true; }, target: { closest: (sel) => (matches(sel) ? a : null) } };
      docClick.forEach((f) => f(e));
      return prevented;
    },
    tap(dataset) {
      const b = { ...dataset, hasAttribute: () => false, setAttribute() {} };
      listeners.click({ target: { closest: () => b } });
    },
    type(field, value) { listeners.input({ target: { dataset: { field }, value, removeAttribute() {} } }); },
    key(k) { listeners.keydown({ key: k, preventDefault() {} }); },
  };
  return api;
}
const css = read('assets/landing-demo-funnel.css');
const W = load('fr');
const F = W.KiwiDemoFunnel;
const keys = (o, p = '') => Object.keys(o).sort().flatMap((k) => (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? keys(o[k], p + k + '.') : [p + k]));
const fill = (F, v) => Object.assign(F._state(), { firstName: '', business: '', family: '', trade: '', phone: '', email: '', day: '', part: '', note: '', website: '' }, v);

/* The landing ships seven locales (content/landing-pricing.json); the sheet
   used to carry fr/en/ar only and showed English on /de/, /es/, /it/, /nl/. */
const LOCALES = ['fr', 'en', 'ar', 'de', 'es', 'it', 'nl'];
const leaves = (o, p = '') => Object.keys(o).flatMap((k) => (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])
  ? leaves(o[k], p + k + '.')
  : Array.isArray(o[k]) ? o[k].map((v, i) => [p + k + '.' + i, v]) : [[p + k, o[k]]]));
ok('copy exists in all seven landing languages with the same keys, none empty', () => {
  assert.deepEqual(Object.keys(F.STR).sort(), [...LOCALES].sort());
  for (const l of LOCALES) {
    assert.deepEqual(keys(F.STR[l]), keys(F.STR.fr), l);
    assert.equal(F.STR[l].doneSteps.length, F.STR.fr.doneSteps.length, l);
    for (const [k, v] of leaves(F.STR[l])) assert.ok(typeof v === 'string' && v.trim(), `${l}.${k}`);
  }
});
/* A string identical to the English one (and not to the French) is English
   pasted in. The few listed here are the same word in that language. */
const SAME_AS_EN = new Set(['phonePh', 'firstNamePh', 'businessPh', 'de.optional', 'de.wa.note', 'nl.wa.note']);
ok('de, es, it and nl are written in their language, not copied from English', () => {
  for (const l of ['de', 'es', 'it', 'nl']) {
    const en = Object.fromEntries(leaves(F.STR.en));
    const fr = Object.fromEntries(leaves(F.STR.fr));
    const copied = leaves(F.STR[l]).filter(([k, v]) => v === en[k] && v !== fr[k] && !SAME_AS_EN.has(k) && !SAME_AS_EN.has(l + '.' + k));
    assert.deepEqual(copied.map(([k]) => k), [], l);
  }
});
ok('the page language picks its own copy, the sheet, the payload and WhatsApp follow', () => {
  for (const l of LOCALES) {
    const G = load(l).KiwiDemoFunnel;
    fill(G, { firstName: 'Salma', business: 'TEST KIWI', family: 'restaurant', trade: 'cafe', phone: '0600000000' });
    assert.equal(G._payload().lang, l, l);
    assert.ok(G._waText('').startsWith(G.STR[l].wa.hello), l);
    const chips = G._tradeChips();
    assert.ok(chips.includes('>' + G.STR[l].families.restaurant + '<'), l + ' family heading');
    G._state().day = '';
    assert.equal(Object.keys(G._validate()).length, 0, l);
    fill(G, {});
    assert.equal(G._validate().firstName, G.STR[l].required, l + ' error message');
  }
  const un = load('pt').KiwiDemoFunnel;
  fill(un, { firstName: 'Sam', business: 'TEST KIWI', family: 'boutique', phone: '0600000000' });
  assert.equal(un._payload().lang, 'en', 'an unknown language still reads English');
});
ok('every business type is named in all seven languages (trades.js)', () => {
  for (const t of W.KiwiTrades.LIST) for (const l of LOCALES) assert.ok(t.label && String(t.label[l] || '').trim(), `${t.id}.${l}`);
  for (const l of ['de', 'es', 'it', 'nl']) {
    const html = load(l).KiwiDemoFunnel._tradeChips();
    for (const t of W.KiwiTrades.LIST) {
      if (t.label[l] === t.label.en) continue;
      assert.ok(html.includes('<span>' + t.label[l].replace(/&/g, '&amp;') + '</span>'), `${l} ${t.id}`);
    }
  }
});
ok('the call slot reads inside the sentence; German keeps its capital nouns', () => {
  const de = load('de').KiwiDemoFunnel;
  fill(de, { firstName: 'Salma', business: 'TEST KIWI', family: 'restaurant', phone: '0600000000', day: 'week', part: 'evening' });
  assert.ok(de._waText('').includes('diese Woche, gegen Abend'), de._waText(''));
  const es = load('es').KiwiDemoFunnel;
  fill(es, { firstName: 'Salma', business: 'TEST KIWI', family: 'restaurant', phone: '0600000000', day: 'tomorrow', part: 'morning' });
  assert.ok(es._waText('').includes('mañana, por la mañana'));
});
ok('no em dash and no italics in the copy or the sheet', () => {
  assert.doesNotMatch(src, /—/);
  assert.doesNotMatch(css, /—|font-style:\s*italic/);
});
ok('one mint filled button, the rest quiet; the sheet is dark like the landing', () => {
  assert.match(css, /\.kdf-primary \{ border: 0; background: var\(--kdf-mint\); color: var\(--kdf-mint-ink\); \}/);
  assert.match(css, /\.kdf-secondary \{ border: 1px solid var\(--kdf-line-strong\); background: transparent;/);
  assert.match(css, /--kdf-bg: #0A0F0D;/);
  assert.doesNotMatch(css, /#fff\b|#ffffff/i);
});
ok('a bottom sheet on a phone, a centred dialog elsewhere; reduced motion respected', () => {
  assert.match(css, /@media \(max-width: 620px\) \{\n  \.kdf-back \{ align-items: flex-end; padding: 0; \}/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});
ok('icons are vendored Material Symbols that exist on disk', () => {
  const used = [...src.matchAll(/icon: '([a-z_]+)'|icon\('([a-z_]+)'\)/g)].map((m) => m[1] || m[2]);
  assert.ok(used.length >= 4);
  for (const n of new Set(used)) assert.ok(fs.existsSync(new URL('../assets/icons/material/' + n + '.svg', import.meta.url)), n);
});
ok('the precise trade comes from trades.js, not a copy', () => {
  assert.ok(W.KiwiTrades.LIST.length >= 18);
  const two = sheet('fr', { trades: [{ id: 'cafe', base: 'restaurant', label: { fr: 'Café' } }, { id: 'fleuriste', base: 'boutique', label: { fr: 'Fleuriste' } }] });
  assert.equal([...two.F._tradeChips().matchAll(/data-trade="/g)].length, 2, 'whatever trades.js lists is what the sheet offers');
});
ok('every business type in trades.js is offered, one tap each, grouped by family', () => {
  const html = F._tradeChips();
  const ids = [...html.matchAll(/data-trade="([^"]+)" data-base="([^"]+)"/g)];
  assert.equal(ids.length, W.KiwiTrades.LIST.length);
  for (const t of W.KiwiTrades.LIST) assert.ok(ids.some((m) => m[1] === t.id && m[2] === t.base), t.id);
  assert.equal((html.match(/class="kdf-group"/g) || []).length, 4);
  /* One tap picks the trade and its family, a second tap clears both; « autre » files under boutique. */
  const p = sheet('fr');
  p.F.open();
  p.tap({ dataset: { trade: 'cafe', base: 'restaurant' } });
  assert.deepEqual([p.F._state().trade, p.F._state().family], ['cafe', 'restaurant']);
  p.tap({ dataset: { trade: 'cafe', base: 'restaurant' } });
  assert.deepEqual([p.F._state().trade, p.F._state().family], ['', '']);
  p.tap({ dataset: { trade: 'autre', base: 'autre' } });
  assert.equal(p.F._state().family, 'boutique');
});
ok('nothing is sent until the four required fields are there; email and phone are checked', () => {
  fill(F, {});
  assert.deepEqual(Object.keys(F._validate()).sort(), ['business', 'family', 'firstName', 'phone']);
  fill(F, { firstName: 'Salma', business: 'TEST KIWI Café', family: 'restaurant', phone: '06 12', email: 'x@' });
  assert.deepEqual(Object.keys(F._validate()).sort(), ['email', 'phone']);
  fill(F, { firstName: 'Salma', business: 'TEST KIWI Café', family: 'restaurant', phone: '+212 6 12 34 56 78' });
  assert.deepEqual(Object.keys(F._validate()), []);
});
ok('the payload is what the server reads; the family stands in for an unpicked trade', () => {
  fill(F, { firstName: ' Salma ', business: 'TEST KIWI Café', family: 'restaurant', phone: '0612345678', day: 'tomorrow', part: 'morning' });
  const p = F._payload();
  assert.deepEqual([p.firstName, p.trade, p.day, p.part, p.lang, p.page, p.website], ['Salma', 'restaurant', 'tomorrow', 'morning', 'fr', '/fr/', '']);
  F._state().trade = 'cafe';
  assert.equal(F._payload().trade, 'cafe');
});
ok('the WhatsApp fallback carries every answer and the reference when there is one', () => {
  fill(F, { firstName: 'Salma', business: 'TEST KIWI Café', family: 'restaurant', trade: 'cafe', phone: '0600000000', day: 'tomorrow', part: 'afternoon', note: 'Le stock' });
  const text = F._waText('D-1310-ABCD');
  for (const bit of ['Salma', 'TEST KIWI Café', 'Café', 'demain, après-midi', '0600000000', 'Le stock', 'D-1310-ABCD']) assert.ok(text.includes(bit), bit);
  const en = load('en').KiwiDemoFunnel;
  fill(en, { firstName: 'Sam', business: 'TEST KIWI', family: 'boutique', phone: '0600000000' });
  assert.doesNotMatch(en._waText(''), / : /, 'English uses "Name: x", not the French spacing');
});
ok('never claims a booked appointment, only a call to confirm', () => {
  for (const l of LOCALES) assert.ok(F.STR[l].doneSteps && F.STR[l].doneSteps.length === 3, l);
  assert.doesNotMatch(F.STR.fr.doneLead + F.STR.fr.doneSteps.join(' '), /réservé|rendez-vous confirmé/i);
});
ok('the existing business number is kept, and only demo buttons open the sheet', () => {
  const p = sheet('fr');
  const wa = (text, href = 'https://wa.me/212624495159', attrs = {}) => p.click({ href, text, attrs });
  assert.equal(wa('Demander une démo'), true, 'a WhatsApp demo button on the business number opens the sheet');
  p.F.close();
  assert.equal(wa('اطلب عرضا توضيحيا'), true, 'its Arabic wording too');
  p.F.close();
  assert.equal(wa('Demander une démo', 'https://wa.me/212624495159?text=Bonjour'), false, 'a link that already carries its message is left alone');
  assert.equal(wa('Nous écrire'), false, 'a plain WhatsApp contact link is left alone');
  assert.equal(wa('Demander une démo', 'https://wa.me/212600000000'), false, 'another number is left alone');
  assert.equal(wa('Essayer', '/fr/essai', { 'data-kiwi-demo': '' }), true, 'any link marked data-kiwi-demo opens it');
  p.F.close();
  assert.equal(p.F._waText('').length > 0 && /^https:\/\/wa\.me\/212624495159\?text=/.test(p.waHref()), true, 'the sheet’s own WhatsApp link goes to the business number');
});
ok('a pricing link without WhatsApp opens the form with its plan in the note (owner, 6 Dec 2026)', () => {
  const p = sheet('fr');
  const note = 'Bonjour, je souhaite en savoir plus sur Kiwi Ultra.';
  const ultra = { 'data-kiwi-demo': '', 'data-note': note };
  assert.equal(p.click({ href: 'mailto:contact@kiwi-os.com?subject=Kiwi%20Ultra', text: 'Pas de WhatsApp ? Écrivez-nous par formulaire', attrs: ultra }), true, 'the mailto link opens the form instead');
  assert.equal(p.F._state().note, note, 'the plan the visitor asked about is written into the note the team receives');
  p.F.close();
  p.F._state().note = 'Trois boutiques à Tanger';
  p.click({ href: 'mailto:contact@kiwi-os.com', text: 'x', attrs: ultra });
  assert.equal(p.F._state().note, 'Trois boutiques à Tanger', 'a note the visitor already wrote is never replaced');
  p.F.close();
  p.F._state().note = '';
  p.click({ href: '/fr/essai', text: 'Essayer', attrs: { 'data-kiwi-demo': '' } });
  assert.equal(p.F._state().note, '', 'a plain demo link leaves the note empty');
});
ok('?demo=1 opens the sheet on arrival and closing drops it from the address', () => {
  const p = sheet('fr', { search: '?demo=1&utm=guide' });
  p.timers.splice(0).forEach((f) => f());
  assert.equal(p.isOpen(), true, 'opened on arrival');
  p.F.close();
  assert.deepEqual(p.replaced, ['/fr/?utm=guide'], 'closing drops demo=1 and keeps the rest');
  const q = sheet('fr', { search: '?demo=1' });
  q.timers.splice(0).forEach((f) => f());
  q.F.close();
  assert.deepEqual(q.replaced, ['/fr/']);
});
ok('a dialog with a title, a focus trap and Escape', () => {
  const p = sheet('fr');
  p.F.open();
  assert.match(p.shell(), /role="dialog" aria-modal="true" aria-labelledby="kdf-title"/);
  assert.match(p.html(), /id="kdf-title"/, 'the form names the dialog');
  p.key('Escape');
  assert.equal(p.isOpen(), false, 'Escape closes it');
});
/* ── Sending, through the real sheet (a lost answer and a reload: landing-demo-retry-test.mjs) ── */
await okAsync('posts to /api/demo-request; accepted shows the reference and clears the draft', async () => {
  const p = sheet('fr', { answer: () => json(200, { ok: true, reference: 'D-0612-ABCD' }) });
  p.F.open();
  fill(p.F, { firstName: 'Salma', business: 'TEST KIWI', family: 'restaurant', phone: '0612345678' });
  await p.F._send();
  const [call] = p.calls;
  assert.equal(call.url, '/api/demo-request');
  assert.equal(call.options.method, 'POST');
  const body = JSON.parse(call.options.body);
  assert.equal(body.firstName, 'Salma');
  assert.match(body.submission, /^[0-9a-f-]{36}$/, 'the request carries its identity');
  assert.equal(p.F._phase(), 'done');
  assert.match(p.html(), /<b dir="ltr">D-0612-ABCD<\/b>/);
  assert.match(p.html(), /id="kdf-title"/, 'the done screen names the dialog');
  assert.equal(p.local.getItem('kiwiDemoFunnelPending'), null);
});
await okAsync('a refused field sends the visitor back to it; a server refusal falls back to WhatsApp', async () => {
  const p = sheet('fr', { answer: () => json(400, { error: 'invalid', field: 'phone' }) });
  p.F.open();
  fill(p.F, { firstName: 'Salma', business: 'TEST KIWI', family: 'restaurant', phone: '0612345678' });
  await p.F._send();
  assert.equal(p.F._phase(), 'form');
  assert.ok(p.html().includes('id="kdf-err-phone">' + p.F.STR.fr.phoneBad), 'the phone field carries the server’s refusal');
  p.answer = () => json(503, { error: 'storage-unavailable' });
  await p.F._send();
  assert.equal(p.F._phase(), 'failed');
  assert.match(p.html(), /id="kdf-title">Votre demande n’est pas partie/, 'the failed screen names the dialog');
  assert.match(p.html(), /data-wa-fail href="https:\/\/wa\.me\/212624495159\?text=[^"]*Salma/);
  assert.ok(JSON.parse(p.local.getItem('kiwiDemoFunnelPending')).state.phone === '0612345678', 'kept on the device');
});
await okAsync('a server that never answers is cut at the deadline, and the request is not called lost', async () => {
  const p = sheet('fr', { answer: () => new Promise(() => {}) });
  p.F.open();
  fill(p.F, { firstName: 'Salma', business: 'TEST KIWI', family: 'restaurant', phone: '0612345678' });
  const sending = p.F._send();
  assert.equal(p.F._phase(), 'sending');
  p.deadlines.splice(0).forEach((f) => f());
  await sending;
  assert.equal(p.F._phase(), 'failed');
  assert.equal(p.calls[0].options.signal.aborted, true, 'the request is aborted');
  assert.match(p.html(), /data-uncertain/);
});
await okAsync('the honeypot is out of reach for people and never saved', async () => {
  const p = sheet('fr');
  p.F.open();
  assert.match(p.html(), /class="kdf-trap" aria-hidden="true"><label>Website<input tabindex="-1" autocomplete="off" data-field="website"/);
  p.type('website', 'http://spam.example');
  assert.equal(p.session.getItem('kiwiDemoFunnel2'), null, 'typing in the trap saves nothing');
  p.type('firstName', 'Salma');
  const saved = JSON.parse(p.session.getItem('kiwiDemoFunnel2'));
  assert.equal(saved.firstName, 'Salma');
  assert.equal('website' in saved, false, 'and the trap never reaches storage');
});

const pages = ['index.html', 'fr/index.html', 'en/index.html', 'ar/index.html', 'de/index.html', 'es/index.html', 'it/index.html', 'nl/index.html'];
ok('every landing page loads trades.js, the sheet script and its stylesheet', () => {
  for (const p of pages) {
    const h = read(p);
    // Le nouveau site (fr, en, ar, racine) écrit une balise par ligne ; l'ordre reste le même.
    assert.match(h, /<script src="\/assets\/trades\.js\?v=\d+" defer><\/script>\s*<script src="\/assets\/landing-demo-funnel\.js\?v=\d+" defer><\/script>/, p);
    // Les pages Next lient la feuille ; le nouveau site la laisse au script, qui
    // la charge à la première ouverture (kdf-css), pour garder la page légère.
    assert.match(/\/assets\/site\/site\.css/.test(h) ? src : h, /\/assets\/site\/site\.css/.test(h) ? /document\.getElementById\('kdf-css'\)/ : /href="\/assets\/landing-demo-funnel\.css\?v=\d+"/, p);
  }
});

const pp = pagesProSource();
const cw = read('assets/catalog-workspace.css');
ok('#0169 inventory: its tools wrap in the template row, new product is the header primary (page template, 2026-12)', () => {
  assert.match(pp, /class="kpg-toolbar bqx-tools"/);
  assert.match(read('assets/page-template.css'), /\.kpg \[data-zone="toolbar"\], \.kpg \.kpg-toolbar \{ display: flex; flex-wrap: wrap;/);
  assert.match(pp, /const actions = bare \? [^;]*<button class="kb atlas" data-action="bqx-new">/s);
  assert.ok(!/p-toolbar bqx-toolbar/.test(pp) && !/bqx-toolbar/.test(cw), 'the private toolbar and its phone overrides are gone');
});
ok('#0170 product sheet shows purchase cost, stock value and sold-out variants', () => {
  assert.match(pp, /function _bqxSummaryHtml\(p, data\)/);
  assert.match(pp, /\$\{_bqxSummaryHtml\(p, data\)\}/);
  assert.match(pp, /const priceSub = cost == null \? t\.costNone/);
  assert.match(pp, /out \? `\$\{t\.variants\(n\)\} · \$\{t\.outN\(out\)\}`/);
  assert.match(pp, /\$\{stock \? '' : `<span class="bqx-vr-out">\$\{_esc\(t\.out\)\}<\/span>`\}/);
});
ok('#0170 variants are cards with the stepper in reach on a phone', () => {
  assert.match(pp, /<ul class="bqx-vlist">/);
  assert.match(pp, /<li class="bqx-vr\$\{stock \? '' : ' is-out'\}"/);
  assert.match(cw, /\.bqx-stk>button \{ width:40px;height:40px;/);
  assert.match(cw, /\.kiwi-drawer-foot \[data-action="bqx-prod-edit"\] \{ grid-column:1\/-1;order:-1;/);
});

console.log(`\nlanding-demo-funnel: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
