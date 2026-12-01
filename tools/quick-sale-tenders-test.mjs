#!/usr/bin/env node
/* « + Vente » (assets/interactive/handlers.js › new-sale) : la feuille du tableau
 * de bord qui enregistre une vente sans ouvrir la caisse.
 *
 * Elle proposait « Encaisser par carte · Tap ou dip » et « Afficher QR Kiwi
 * Wallet » : aucun terminal n'est relié au tableau de bord, Kiwi Wallet n'existe
 * pas en phase 1, et l'espèce, le moyen le plus courant au comptoir, manquait.
 * Tenu ici :
 *   · trois moyens, ceux que le serveur connaît (functions/api/_ledger.js
 *     METHODS) : espèces, carte, virement ; plus de QR Wallet ni de « Tap ou dip » ;
 *   · la vente d'un vrai compte part avec ce moyen-là (cash / card / transfer),
 *     et le toast le dit dans la langue du tableau ;
 *   · en démo, rien ne promet un terminal : un toast « Vente de démonstration ». */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = fs.readFileSync(path.join(ROOT, 'assets/interactive/handlers.js'), 'utf8');
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };

function boot({ real, lang = 'fr', sales = 0 }) {
  const toasts = [], posted = [], modals = [];
  const store = {};
  const window = {
    KiwiEnv: { isReal: () => real },
    KiwiVenue: { isCustom: () => false, getVenue: () => 'v1' },
    KiwiSales: { totals: () => ({ count: sales }) },
    KiwiLive: { postSale: (s) => { posted.push(s); return { ok: true }; } },
    __kiwiInteractiveParts: {},
  };
  window.window = window;
  const localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } };
  const document = { querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, documentElement: { classList: { contains: () => false }, lang } };
  const ctx = { window, document, localStorage, console, setTimeout: (fn) => fn(), performance: { now: () => 0 } };
  vm.runInNewContext(SRC, ctx);
  const tr = (o) => (o && typeof o === 'object' ? (o[lang] || o.fr) : o);
  const modal = (opts) => {
    let listener = null;
    const amt = { innerHTML: '' };
    const m = { opts, closed: false, close() { m.closed = true; }, el: { addEventListener: (t, fn) => { listener = fn; }, querySelector: (s) => (s === '[data-amt]' ? amt : null) } };
    m.click = (attrs) => listener({ target: { closest: (sel) => {
      const k = sel.replace(/^\[|\]$/g, ''); const name = k.replace(/^data-/, '').replace(/-(\w)/g, (_, c) => c.toUpperCase());
      return attrs[k] != null ? { dataset: { [name]: attrs[k] } } : null; } } });
    modals.push(m);
    return m;
  };
  const deps = { tr, toast: (t, o) => toasts.push({ t, o }), modal, confetti() {}, escape: (s) => String(s), kiwiLang: () => lang };
  const H = window.__kiwiInteractiveParts.handlers.call({}, new Proxy(deps, { get: (o, k) => (k in o ? o[k] : () => '') }));
  return { H, toasts, posted, modals };
}

/* 1 · la feuille propose espèces, carte, virement, et rien d'autre */
for (const lang of ['fr', 'en', 'ar']) {
  const p = boot({ real: true, lang });
  p.H['new-sale']();
  const body = p.modals[0].opts.body;
  eq([...body.matchAll(/data-method="([^"]+)"/g)].map((m) => m[1]), ['cash', 'card', 'transfer'], `${lang}: three tenders, cash first`);
  ok(!/Wallet|Tap ou dip|tap or insert|QR/i.test(body), `${lang}: no Wallet QR and no card-terminal promise`);
}
{
  const body = (() => { const p = boot({ real: true }); p.H['new-sale'](); return p.modals[0].opts.body; })();
  ok(/data-method="cash"[^>]*>Espèces</.test(body) && />Carte bancaire</.test(body) && />Virement</.test(body), 'French labels: Espèces, Carte bancaire, Virement');
}

/* 2 · un vrai compte enregistre le moyen choisi */
for (const [method, word] of [['cash', 'espèces'], ['card', 'carte'], ['transfer', 'virement']]) {
  const p = boot({ real: true, sales: 3 });
  p.H['new-sale']();
  const m = p.modals[0];
  m.click({ 'data-key': '4' }); m.click({ 'data-key': '5' });
  m.click({ 'data-method': method });
  eq(p.posted.length, 1, `${method}: one sale posted`);
  eq([p.posted[0].method, p.posted[0].amount, p.posted[0].channel], [method, 45, 'dashboard'], `${method}: 45 MAD recorded as ${method}`);
  ok(m.closed && /45 MAD · /.test(p.toasts.at(-1).o.desc) && p.toasts.at(-1).o.desc.endsWith(word), `${method}: the toast names it « ${word} »`);
}
{
  const p = boot({ real: true, sales: 3, lang: 'ar' });
  p.H['new-sale'](); const m = p.modals[0];
  m.click({ 'data-key': '9' }); m.click({ 'data-method': 'transfer' });
  ok(/تحويل/.test(p.toasts.at(-1).o.desc), 'Arabic toast says تحويل');
}

/* 3 · en démo, rien ne promet un terminal */
{
  const p = boot({ real: false });
  p.H['new-sale'](); const m = p.modals[0];
  m.click({ 'data-key': '7' }); m.click({ 'data-method': 'card' });
  eq(p.posted.length, 0, 'demo: nothing posted');
  ok(/Vente de démonstration · 7 MAD/.test(p.toasts.at(-1).t) && !/carte au terminal|Tap|Wallet/.test(JSON.stringify(p.toasts)), 'demo: a plain demo toast, no terminal or Wallet promise');
}

console.log(`✓ quick-sale tenders · ${checks} checks`);
