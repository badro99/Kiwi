#!/usr/bin/env node
/* Le compte à rebours de l'essai dans le tableau de bord (assets/account-plan.js).
 *
 * /api/config porte maintenant subscription.trial {end, daysLeft, expired}
 * (functions/api/_trial.js). Tenu ici :
 *   · la barre latérale dit « Essai gratuit · N jours restants », « dernier
 *     jour » le dernier jour, et « Essai terminé · lecture seule » ensuite ;
 *     la ligne ouvre Mon profil (data-action « account-profile », où sont les
 *     formules) ; elle passe en alerte à trois jours ;
 *   · FR, EN, AR ; rien sans essai, rien sur la démo ;
 *   · merchant-config.js recopie l'essai dans KiwiConfig, Mon profil l'affiche,
 *     le panneau d'activation dit que l'essai est fini ;
 *   · dans account-plan.js, déjà chargé par le tableau de bord : pas une balise de plus. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const SRC = read('assets/account-plan.js');
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };

function el(tag) {
  const e = { tagName: tag.toUpperCase(), children: [], attrs: {}, className: '', textContent: '', parentNode: null,
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] ?? null },
    removeAttribute(k) { delete this.attrs[k]; },
    append(...c) { c.forEach((x) => { if (typeof x === 'string') { const t = el('#text'); t.textContent = x; x = t; } x.parentNode = this; this.children.push(x); }); },
    remove() { if (this.parentNode) { this.parentNode.children = this.parentNode.children.filter((x) => x !== this); this.parentNode = null; } },
    get innerText() { return this.textContent + this.children.map((c) => c.innerText).join(' '); },
    classList: null };
  const cls = new Set();
  e.classList = { add: (c) => cls.add(c), remove: (c) => cls.delete(c), toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)), contains: (c) => cls.has(c) };
  return e;
}

function boot({ trial, lang = 'fr', real = true }) {
  const listeners = {};
  const sidebar = el('aside');
  const merchant = el('div'); merchant.className = 'merchant';
  sidebar.append(merchant);
  sidebar.insertBefore = (n, ref) => { n.parentNode = sidebar; const i = sidebar.children.indexOf(ref); sidebar.children.splice(i < 0 ? sidebar.children.length : i, 0, n); };
  const html = el('html'); html.setAttribute('lang', lang); html.appendChild = () => {};
  const document = {
    readyState: 'complete', documentElement: html, head: null,
    createElement: el, getElementById: () => null,
    querySelector: (s) => (s === '.sidebar .merchant' ? merchant : s === '.sidebar' ? sidebar : s === '[data-trial-line]' ? sidebar.children.find((c) => c.attrs['data-trial-line'] != null) || null : null),
    addEventListener: (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); },
  };
  const window = { document, KiwiEnv: { isReal: () => real }, KiwiConfig: { loaded: true, subscription: { state: trial ? (trial.expired ? 'expired' : 'trial') : 'active', active: !(trial && trial.expired), ...(trial ? { trial } : {}) } } };
  window.window = window;
  class MutationObserver { constructor(fn) { this.fn = fn; } observe() {} }
  vm.runInNewContext(SRC, { window, document, MutationObserver, console });
  const fire = () => (listeners['kiwi-config'] || []).forEach((fn) => fn({ detail: window.KiwiConfig }));
  fire();
  const line = () => sidebar.children.find((c) => c.attrs['data-trial-line'] != null) || null;
  return { line, window, fire, sidebar };
}

/* 1 · la barre latérale */
{
  const p = boot({ trial: { end: '2026-12-15', daysLeft: 12, expired: false } });
  const l = p.line();
  ok(l, 'a line is shown during the trial');
  ok(/Essai gratuit/.test(l.innerText) && /12 jours restants/.test(l.innerText), 'it counts the days: ' + l.innerText);
  eq(l.attrs['data-action'], 'account-profile', 'it opens Mon profil, where the plans are');
  ok(!l.classList.contains('is-soon'), 'no alert at 12 days');
  ok(p.sidebar.children.indexOf(l) < p.sidebar.children.findIndex((c) => c.className === 'merchant'), 'placed above the owner block');
  ok(!/—/.test(l.innerText), 'no em dash');
}
{
  const l = boot({ trial: { end: '2026-12-15', daysLeft: 3, expired: false } }).line();
  ok(/3 jours restants/.test(l.innerText) && l.classList.contains('is-soon'), 'three days: alert');
  const last = boot({ trial: { end: '2026-12-15', daysLeft: 1, expired: false } }).line();
  ok(/dernier jour/i.test(last.innerText), 'last day says so: ' + last.innerText);
  const end = boot({ trial: { end: '2026-12-15', daysLeft: 0, expired: true } }).line();
  ok(/Essai terminé/.test(end.innerText) && /lecture seule/.test(end.innerText), 'after the end: read-only: ' + end.innerText);
  ok(end.classList.contains('is-ended'));
}
{
  ok(/days left/.test(boot({ trial: { end: '2026-12-15', daysLeft: 5, expired: false }, lang: 'en' }).line().innerText), 'English');
  ok(/أيام|يوم/.test(boot({ trial: { end: '2026-12-15', daysLeft: 5, expired: false }, lang: 'ar' }).line().innerText), 'Arabic');
}
/* 2 · rien sans essai, rien sur la démo ; la ligne part quand l'essai disparaît */
{
  eq(boot({ trial: null }).line(), null, 'no trial: nothing');
  eq(boot({ trial: { end: '2026-12-15', daysLeft: 5, expired: false }, real: false }).line(), null, 'demo: nothing');
  const p = boot({ trial: { end: '2026-12-15', daysLeft: 5, expired: false } });
  p.window.KiwiConfig.subscription = { state: 'active', active: true };
  p.fire();
  eq(p.line(), null, 'activated by Kiwi: the line leaves');
}

/* 3 · le reste du fil */
const mc = read('assets/merchant-config.js');
ok(/trial:\s*\{[^}]*daysLeft/.test(mc.match(/cfg\.subscription = [\s\S]{0,600}/)[0]), 'merchant-config.js copies the trial into KiwiConfig');
const ap = read('assets/account-plan.js');
ok(/subscription[\s\S]{0,80}trial[\s\S]{0,200}daysLeft/.test(ap) && /jours restants/.test(ap) && /days left/.test(ap), 'Mon profil shows the days left (FR, EN)');
const ent = read('assets/entitlements-v2.js');
ok(/Votre essai est terminé/.test(ent) && /expired/.test(ent), 'the activation panel says the trial is over');
const dash = read('dashboard.html');
ok(/'assets\/account-plan\.js\?v=\d+'/.test(read('assets/pages/dashboard-startup.js')), 'the dashboard startup loads account-plan.js, which carries the line');
ok(!/trial-countdown/.test(dash + read('kiwi-sw.js')), 'no extra script tag for it');

console.log(`✓ trial countdown UI · ${checks} checks`);
