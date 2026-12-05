#!/usr/bin/env node
/* Accueil · carte « Meilleurs vendeurs » (assets/home-top-sellers.js) face à un
 * /api/commissions qui pend ou qui échoue (rating 22 : home#A0, A1, B0, B1).
 * Le vrai module est monté sur une fenêtre factice, horloge à la main :
 *   1. une lecture qui ne répond jamais finit à l'échéance ; la carte ne
 *      disparaît pas, elle dit « indisponible », et se relit toute seule ;
 *   2. la même période se relit alors (la clé n'était pas gardée avant la fin) ;
 *   3. un échec après un classement déjà lu garde le classement et dit l'heure
 *      de lecture ; une réponse mal formée n'efface rien non plus. */
import assert from 'node:assert/strict';

let n = 0;
const ok = (c, l) => { assert.ok(c, l); n++; console.log('  ✓ ' + l); };
const micro = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };

/* Horloge à la main, partagée par le module (setTimeout global) et le test. */
let clock = 0; const timers = [];
globalThis.setTimeout = (f, ms) => { const t = { at: clock + (ms || 0), f }; timers.push(t); return t; };
globalThis.clearTimeout = (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); };
globalThis.setInterval = () => 0;
const realNow = Date.now; Date.now = () => 1_800_000_000_000 + clock;
async function advance(ms) {
  const end = clock + ms;
  for (;;) { await micro(); timers.sort((a, b) => a.at - b.at); const t = timers[0]; if (!t || t.at > end) break; timers.shift(); clock = t.at; t.f(); }
  clock = end; await micro();
}

/* Le module se monte tout seul sur `window` (comme sur le tableau de bord) : une
   instance par monde, par une URL distincte. */
let worlds = 0;
const MODULE = process.env.TSL_MODULE || '../assets/home-top-sellers.js';
async function bootTopSellers(win) { globalThis.window = win; await import(MODULE + '?world=' + (++worlds)); }

function makeWin() {
  const listeners = {}, docListeners = {};
  const card = { hidden: true, innerHTML: '', isConnected: true, className: '', setAttribute() {} };
  const anchor = { parentNode: { insertBefore() {} } };
  const doc = {
    readyState: 'complete', visibilityState: 'visible',
    documentElement: { getAttribute: (k) => (k === 'data-skin-2027' ? 'dashboard' : null) },
    head: { appendChild() {} },
    createElement: (tag) => (tag === 'div' ? card : { set textContent(v) {}, id: '' }),
    querySelector: (s) => (s === '[data-oppo-band]' ? anchor : null),
    addEventListener: (t, f) => { docListeners[t] = f; },
  };
  const net = { mode: 'hang', calls: 0, data: null };
  const win = {
    document: doc, AbortController,
    KiwiConfig: { features: { sellerCommissions: true } }, __kiwiRole: 'owner',
    KiwiI18n: { getLang: () => 'fr' }, KiwiLive: { merchant: () => 'shop' },
    KiwiDateRange: { getDateRange: () => 'aujourdhui', selectedBusinessDay: () => '2026-12-05', subscribe() {} },
    KiwiDayReport: { civilParts: () => ({ hour: '14', minute: '05' }), timezone: () => 'Africa/Casablanca' },
    addEventListener: (t, f) => { listeners[t] = f; },
  };
  globalThis.fetch = (url, init) => {
    net.calls++;
    if (net.mode === 'hang') return new Promise((res, rej) => init && init.signal && init.signal.addEventListener('abort', () => rej(new Error('aborted'))));
    if (net.mode === 'bad') return Promise.resolve({ ok: true, json: async () => ({ nope: true }) });
    if (net.mode === 'down') return Promise.resolve({ ok: false, status: 502, json: async () => ({}) });
    return Promise.resolve({ ok: true, json: async () => net.data });
  };
  return { win, card, net, docListeners };
}
const DATA = { sellers: [{ name: 'Salma', tickets: 4, netCents: 52000, commissionCents: 2600 }, { name: 'Omar', tickets: 2, netCents: 18000, commissionCents: 900 }], unattributed: { tickets: 0, netCents: 0 } };

/* 1 · lecture qui pend */
{
  const { win, card, net } = makeWin();
  await bootTopSellers(win);
  await advance(500);                       // le premier refresh (400 ms)
  ok(net.calls === 1, 'the card asks for the ranking');
  await advance(2500);                      // refresh(false) à 2 500 ms, même période : pas de seconde lecture en vol
  ok(net.calls === 1, 'a same-period refresh does not pile up while the first read is still in its deadline');
  await advance(13000);
  ok(card.hidden === false && /indisponible/.test(card.innerHTML), 'at the deadline the card stays, saying the ranking is unavailable');
  net.mode = 'up'; net.data = DATA;
  await advance(31000);
  ok(net.calls >= 2 && /Salma/.test(card.innerHTML) && !/indisponible/.test(card.innerHTML), 'it reads again on its own and shows the ranking');
}
/* 2 · échec après un classement déjà lu */
{
  const { win, card, net, docListeners } = makeWin();
  net.mode = 'up'; net.data = DATA;
  await bootTopSellers(win);
  await advance(500);
  ok(/Salma/.test(card.innerHTML), 'the ranking is shown');
  net.mode = 'down';
  docListeners['kiwi-config']();            // une relecture forcée échoue
  await advance(10);
  ok(card.hidden === false && /Salma/.test(card.innerHTML) && /lu à 14h05/.test(card.innerHTML), 'a failed refresh keeps the last ranking and says when it was read (store time)');
  net.mode = 'bad';
  docListeners['kiwi-config']();
  await advance(10);
  ok(card.hidden === false && /Salma/.test(card.innerHTML), 'a malformed answer does not erase it either');
}
Date.now = realNow;
console.log(`\n${n} checks passed · home-top-sellers-resilience-test`);
