#!/usr/bin/env node
/* Tarifs · Ultra et Ultimate sans WhatsApp (owner, 6 Dec 2026, landing#A2).
 *
 * Kiwi Ultra (1 499 MAD) et Ultimate (sur devis) ne s'achetaient qu'en parlant
 * sur WhatsApp : un prospect sans WhatsApp n'avait aucun chemin depuis la carte
 * du plan. Chaque page tarifée du site (accueil fr/en/ar, racine, pages métier)
 * porte maintenant, à côté du bouton WhatsApp, un lien « par formulaire » :
 *  · il ouvre le formulaire de démo (data-kiwi-demo, assets/landing-demo-funnel.js),
 *    que l'équipe reçoit par courriel, avec le plan écrit dans la note (data-note) ;
 *  · sans JavaScript c'est un mailto vers contact@kiwi-os.com, même plan en objet
 *    et même message ;
 *  · le WhatsApp reste, avec le même message.
 * Lu dans les pages construites (`node tools/build-site.mjs --out .`), pas dans le
 * générateur : c'est ce que le visiteur reçoit. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');
const pricing = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/landing-pricing.json'), 'utf8'));
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
let checks = 0;
/* The real assets/landing-demo-funnel.js in a minimal page: its document click
 * listener (capture) is what a visitor's tap on the link reaches. */
function funnel(lang) {
  const clicks = [], lock = new Set(), mem = new Map();
  const store = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const stub = () => ({ focus() {}, matches: () => true, scrollIntoView() {} });
  const body = { innerHTML: '', scrollTop: 0, querySelector: stub };
  const make = () => ({ innerHTML: '', className: '', classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, removeAttribute() {}, addEventListener() {}, remove() {}, contains: () => false, querySelector: (q) => (q === '[data-body]' ? body : stub()), querySelectorAll: () => [] });
  const document = {
    documentElement: { getAttribute: (a) => (a === 'lang' ? lang : null), classList: { add: (c) => lock.add(c), remove: (c) => lock.delete(c) } },
    body: { appendChild() {} }, head: { appendChild() {} }, activeElement: null, readyState: 'complete', currentScript: null,
    addEventListener: (t, f) => { if (t === 'click') clicks.push(f); }, getElementById: () => ({}), querySelector: () => null, createElement: make,
  };
  const window = {};
  const ctx = vm.createContext({ window, document, console, JSON, Object, Array, String, Number, Date, Math, RegExp, Promise, Uint8Array, encodeURIComponent, AbortController, crypto: globalThis.crypto,
    setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: (f) => f(), location: { pathname: '/' + lang + '/', search: '', hash: '' },
    history: { state: null, replaceState() {} }, localStorage: store, sessionStorage: store, navigator: {}, fetch: () => new Promise(() => {}) });
  window.window = window;
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets/trades.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets/landing-demo-funnel.js'), 'utf8'), ctx);
  return {
    F: window.KiwiDemoFunnel, isOpen: () => lock.has('kdf-lock'),
    /* A tap on the link as the page renders it: href, data-kiwi-demo, data-note. */
    tap(link) {
      const attrs = { href: link.hrefRaw, 'data-kiwi-demo': '', 'data-note': link.noteRaw };
      const a = { textContent: link.label, getAttribute: (k) => (k in attrs ? decode(attrs[k]) : null), hasAttribute: (k) => k in attrs };
      const hit = (sel) => sel.split(/,\s*/).some((one) => { const m = one.match(/^a\[([\w-]+)\]$/); return !!(m && m[1] in attrs) || (one.startsWith('a[href^="') && decode(attrs.href).startsWith(one.slice(9, -2))); });
      let prevented = false;
      clicks.forEach((f) => f({ button: 0, defaultPrevented: false, preventDefault: () => { prevented = true; }, target: { closest: (sel) => (hit(sel) ? a : null) } }));
      return prevented;
    },
  };
}
const ok = (c, m, d) => { assert.ok(c, m + (d !== undefined ? ' · ' + JSON.stringify(d) : '')); checks++; };

const pages = [];
for (const locale of ['fr', 'en', 'ar']) {
  for (const entry of fs.readdirSync(path.join(ROOT, locale), { withFileTypes: true })) {
    if (entry.isDirectory() && fs.existsSync(path.join(ROOT, locale, entry.name, 'index.html'))) pages.push([locale, path.join(locale, entry.name, 'index.html')]);
  }
  pages.push([locale, path.join(locale, 'index.html')]);
}
pages.push(['fr', 'index.html']);

let priced = 0;
for (const [locale, file] of pages) {
  const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const start = html.indexOf('<section class="section" id="pricing"');
  if (start < 0) continue;
  priced++;
  const section = html.slice(start, html.indexOf('</section>', start));
  const p = pricing[locale];
  const ultra = p.tiers.find((t) => !t.signupPlan);
  for (const [name, message, where] of [[ultra.name, ultra.contactMessage, 'Ultra'], [p.ultimate.name, p.ultimate.contactMessage, 'Ultimate']]) {
    const links = [...section.matchAll(/<a class="form-route" href="([^"]+)" data-kiwi-demo data-subject="(?:Ultra|Ultimate)" data-note="([^"]*)">[\s\S]*?<span>([^<]*)<\/span><\/a>/g)]
      .map((m) => ({ href: decode(m[1]), note: decode(m[2]), label: decode(m[3]), hrefRaw: m[1], noteRaw: m[2] }))
      .filter((l) => l.note === message);
    ok(links.length === 1, `${file} · ${where}: one form route beside WhatsApp, carrying the plan`, links.length);
    const mail = new URL(links[0].href);
    ok(mail.protocol === 'mailto:' && mail.pathname === 'contact@kiwi-os.com' && mail.searchParams.get('subject') === name && mail.searchParams.get('body') === message,
      `${file} · ${where}: without JavaScript it is an e-mail to the team with the plan as subject`, links[0].href);
    ok(links[0].label === p.formRoute, `${file} · ${where}: the label is the page's language`, links[0].label);
    const page = funnel(locale);
    ok(page.tap(links[0]) && page.isOpen(), `${file} · ${where}: a tap opens the site's form instead of the mail app`);
    ok(page.F._state().subject === where && page.F._payload().note.trim() === '[Kiwi ' + where + ']', `${file} · ${where}: the form carries the plan to the team`, page.F._state().note);
    ok(section.includes(`href="https://wa.me/212624495159?text=${encodeURIComponent(message)}"`), `${file} · ${where}: WhatsApp stays, same message`);
  }
}
ok(priced >= 4, 'the pricing section was found on the homes', priced);
console.log(`✓ ultra-form-route · ${checks} checks on ${priced} priced pages`);
