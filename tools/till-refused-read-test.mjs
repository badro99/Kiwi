#!/usr/bin/env node
/* tools/till-refused-read-test.mjs · une lecture refusée ne fait plus taire la caisse.
 *
 *   node tools/till-refused-read-test.mjs
 *
 * assets/kiwi-env.js met en pause toutes les lectures d'un appareil pendant
 * trente minutes dès qu'une lecture répond 401 : sur le tableau de bord, c'est
 * une session finie, inutile de relancer vingt sondages. Sur une caisse
 * appairée, un 401 veut surtout dire « cette route-là n'est pas pour une
 * caisse » (la prévision, les notifications, l'annuaire de l'équipe…), et la
 * pause coupait aussi le flux des ventes et la file des commandes : nuit
 * simulée 7, le « Rapport du jour » du comptoir arrêté à 12 907,50 MAD pour
 * 20 599,50 au serveur, deux tables payées restées dues.
 * Sur la caisse et l'écran cuisine, le 401 ne met plus en pause que la route
 * qui l'a répondu. On exécute le vrai kiwi-env.js dans un contexte vm. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = fs.readFileSync(path.join(ROOT, 'assets/kiwi-env.js'), 'utf8');
let failures = 0, checks = 0;
const check = (label, cond, detail) => { checks++; if (cond) console.log('  ✓ ' + label); else { failures++; console.log('  ✗ ' + label + (detail ? '\n      ' + detail : '')); } };

function device(pathname) {
  const sent = [];
  const listeners = {};
  const store = { kiwiPaired: '1', kiwiLiveMerchant: 'resto' };
  const context = {
    URL, URLSearchParams, Promise, Map, Set, Date, Math, JSON, Error, console: { warn() {}, error() {}, log() {} },
    location: { href: 'https://kiwi.test' + pathname, origin: 'https://kiwi.test', hostname: 'kiwi.test', protocol: 'https:', pathname, search: '' },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    document: { hidden: false, addEventListener(n, f) { (listeners[n] = listeners[n] || []).push(f); }, removeEventListener() {}, dispatchEvent() { return true; }, querySelectorAll() { return []; }, documentElement: { setAttribute() {}, getAttribute() { return null; } } },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; },
    setTimeout, clearTimeout,
    fetch: async (input, init) => {
      const url = new URL(typeof input === 'string' ? input : input.url, 'https://kiwi.test');
      sent.push(((init && init.method) || 'GET') + ' ' + url.pathname);
      const refused = url.pathname === '/api/forecast' || url.pathname === '/api/notifications';
      return new Response(JSON.stringify(refused ? { error: 'unauthorized' } : { ok: true }), { status: refused ? 401 : 200, headers: { 'Content-Type': 'application/json' } });
    },
    Response, Headers, Request,
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(SOURCE, context);
  const get = async (p) => { try { const r = await context.fetch('/api/' + p + '?merchant=resto'); return r.status; } catch (e) { return e.message; } };
  const post = async (p) => { try { const r = await context.fetch('/api/' + p, { method: 'POST', body: '{}' }); return r.status; } catch (e) { return e.message; } };
  return { context, sent, get, post };
}

for (const page of ['/kiwi-caisse', '/kiwi-caisse.html', '/kiwi-cuisine.html']) {
  console.log(`Caisse appairée (${page})`);
  const d = device(page);
  check('la prévision refusée répond bien 401 (montage)', (await d.get('forecast')) === 401);
  check('le flux des ventes continue juste après', (await d.get('feed')) === 200);
  check('la file des commandes aussi', (await d.get('order/queue')) === 200);
  const again = await d.get('forecast');
  check('la route refusée, elle, attend avant de redemander', again !== 401 && d.sent.filter((s) => s === 'GET /api/forecast').length === 1, String(again));
  check('une deuxième route refusée ne coupe toujours pas le flux', (await d.get('notifications')) === 401 && (await d.get('feed')) === 200);
  check('l\'appareil ne se dit pas en pause pour autant (KiwiPoll.retryAfter)', d.context.KiwiPoll.retryAfter() === 0, String(d.context.KiwiPoll.retryAfter()));
  check('une vente réussie relève la pause de la route', (await d.post('sale')) === 200 && (await d.get('forecast')) === 401);
}

console.log('\nTableau de bord (règle inchangée)');
{
  const d = device('/dashboard.html');
  check('un 401 sur une lecture…', (await d.get('forecast')) === 401);
  const feed = await d.get('feed');
  check('…met encore en pause toutes les lectures de l\'appareil', feed !== 200 && /paused/i.test(String(feed)), String(feed));
  check('et KiwiPoll le dit', d.context.KiwiPoll.retryAfter() > 0);
}

if (failures) { console.log(`\ntill-refused-read : ${failures} échec(s) sur ${checks}`); process.exit(1); }
console.log(`✓ till-refused-read : ${checks} contrôles`);
