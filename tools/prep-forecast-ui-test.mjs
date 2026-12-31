/* « À préparer demain » côté écran (assets/prep-forecast.js) : ce que la carte
 * dit dans chaque état, qu'elle échappe les noms d'articles, qu'elle ne montre
 * rien à une boutique sans liste fiable, et que la caisse 2027 n'expose sa
 * ligne de Plus que quand il y a quelque chose à montrer. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { STR, bodyHtml, dayLabel, demoData, shows, noteText, qtyText, mountTill } from '../assets/prep-forecast.js';

let pass = 0;
const ok = async (name, fn) => { await fn(); pass += 1; console.log('  ✓ ' + name); };

const ready = { ok: true, kind: 'restaurant', ready: true, model: 'gbt', day: '2026-12-06', notes: ['holiday:national:new', 'payday'],
  items: [{ name: 'Penne <b>', qty: 6.4, lo: 3, hi: 10, tier: 'A' }, { name: 'Tiramisù', qty: 0.6, lo: 0, hi: 2, tier: 'B' }],
  bench: { days: 58, wape: { naive: 0.846, gbt: 0.651 } } };

await ok('liste prête : articles, fourchette, preuve chiffrée, notes du calendrier', () => {
  const h = bodyHtml(ready, { lang: 'fr' });
  assert.match(h, /Penne &lt;b&gt;/);
  assert.doesNotMatch(h, /<b>/);
  assert.match(h, />6<small>3 à 10<\/small>/);
  assert.match(h, />1<small>0 à 2<\/small>/, 'jamais « 0 » à préparer pour un article de la liste');
  assert.match(h, /65 % d’écart moyen, contre 85 %/);
  assert.match(h, /jour férié que vos ventes n’ont pas encore connu : vérifiez la liste · Fête nationale/);
  assert.match(h, /Fin de mois, jour de paie/);
});

await ok('le jour annoncé se dit comme on le dit : « vendredi 1er janvier »', () => {
  assert.equal(dayLabel('2027-01-01', 'fr'), 'vendredi 1er janvier');
  assert.equal(dayLabel('2027-01-11', 'fr'), 'lundi 11 janvier');
  assert.match(dayLabel('2027-01-01', 'en'), /1 January/);
});

await ok('pas de liste : la raison et les chiffres, jamais une liste inventée', () => {
  const h1 = bodyHtml({ ok: true, kind: 'restaurant', ready: false, reason: 'history', bench: { days: 19 } }, { lang: 'fr' });
  assert.match(h1, /Jours mesurés pour l’instant : 19/);
  const h2 = bodyHtml({ ok: true, kind: 'restaurant', ready: false, reason: 'no-model', bench: { days: 40, wape: { naive: 2.457 } } }, { lang: 'en' });
  assert.match(h2, /246% error/);
  assert.doesNotMatch(h2, /<ol/);
  assert.match(bodyHtml(null, { lang: 'ar' }), /غير متاح/);
});

await ok('qui voit la carte', () => {
  assert.equal(shows(ready), true);
  assert.equal(shows({ ok: true, kind: 'restaurant', ready: false }), true, 'un restaurant voit la raison');
  assert.equal(shows({ ok: true, kind: 'retail', ready: false }), false, 'une boutique sans liste fiable ne voit rien');
  assert.equal(shows({ ok: true, kind: 'retail', ready: true }), true);
  assert.equal(shows({ ok: true, kind: 'none' }), false);
  assert.equal(shows(null), false);
});

await ok('la démo est marquée et prête', () => {
  const d = demoData('2026-12-05');
  assert.equal(d.demo, true);
  assert.equal(d.day, '2026-12-06');
  assert.ok(d.items.length >= 8 && d.items.every((i) => i.lo <= i.qty && i.qty <= i.hi));
});

await ok('trois langues complètes, sans tiret cadratin ni italique', () => {
  const keys = (o) => Object.keys(o).sort();
  for (const l of ['en', 'ar']) {
    assert.deepEqual(keys(STR[l]), keys(STR.fr));
    assert.deepEqual(keys(STR[l].notes), keys(STR.fr.notes));
  }
  for (const l of ['fr', 'en', 'ar']) {
    const all = [bodyHtml(ready, { lang: l }), bodyHtml({ ok: true, ready: false, reason: 'no-model', bench: { wape: { naive: 1 } } }, { lang: l }),
      ...['ramadan', 'ramadan:new', 'ramadan-soon:3', 'eve:fitr', 'school', 'friday'].map((c) => noteText(c, STR[l]))].join(' ');
    assert.doesNotMatch(all, /—/, l);
  }
  assert.doesNotMatch(fs.readFileSync('assets/prep-forecast.js', 'utf8'), /italic|—/);
  assert.equal(qtyText(0.2), '1');
});

/* La caisse : un document minimal, assez pour le contrôle caché. */
function fakeWin(real, payload) {
  const els = [];
  const listeners = {};
  const mk = (tag) => {
    const el = { tag, attrs: {}, style: {}, hidden: false, children: [], textContent: '', id: '',
      setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'hidden') this.hidden = true; },
      removeAttribute(k) { delete this.attrs[k]; if (k === 'hidden') this.hidden = false; },
      hasAttribute(k) { return k === 'hidden' ? this.hidden : k in this.attrs; },
      addEventListener() {}, appendChild(c) { this.children.push(c); els.push(c); return c; } };
    return el;
  };
  const doc = { documentElement: { lang: 'fr' }, body: mk('body'), head: mk('head'), createElement: mk,
    getElementById: (id) => els.find((e) => e.id === id) || null, querySelector: () => null,
    addEventListener: (k, f) => { listeners[k] = f; } };
  return { document: doc, KiwiEnv: { isReal: () => real }, KiwiCloudDoc: { currentSlug: () => 'pasta' },
    fetch: async (url) => { doc.lastUrl = url; return { ok: true, json: async () => payload }; } };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

await ok('caisse 2027 : le contrôle caché n’existe pour Plus qu’avec quelque chose à montrer', async () => {
  let w = fakeWin(true, { ok: true, kind: 'retail', ready: false });
  mountTill(w); await tick(); await tick();
  const btn = w.document.getElementById('open-prep-forecast');
  assert.ok(btn, 'le contrôle existe');
  assert.equal(btn.style.display, 'none', 'jamais peint sur l’ancienne caisse');
  assert.equal(btn.hidden, true, 'boutique sans liste : pas de ligne dans Plus');
  assert.equal(w.document.lastUrl, '/api/forecast?merchant=pasta');
  w = fakeWin(true, ready);
  mountTill(w); await tick(); await tick();
  assert.equal(w.document.getElementById('open-prep-forecast').hidden, false);
  w = fakeWin(false, null);
  mountTill(w); await tick(); await tick();
  assert.equal(w.document.getElementById('open-prep-forecast').hidden, false, 'la démo a sa liste');
  assert.equal(w.document.lastUrl, undefined, 'la démo n’appelle pas le serveur');
});

await ok('les trois écritures de la ligne de Plus et son icône', () => {
  for (const l of ['fr', 'en', 'ar']) assert.match(fs.readFileSync(`assets/kit/strings/till.${l}.js`, 'utf8'), /"till\.more\.prep": "/);
  assert.match(fs.readFileSync('assets/caisse-app.js', 'utf8'), /\['prep', 'till\.more\.prep', '#open-prep-forecast'\]/);
  assert.match(fs.readFileSync('assets/caisse/till-frame.js', 'utf8'), /prep: 'today'/);
  assert.match(fs.readFileSync('assets/icons/material/sprite.till.svg', 'utf8'), /symbol id="today"/);
});

console.log(`prep-forecast-ui-test: ${pass} contrôles passés`);
