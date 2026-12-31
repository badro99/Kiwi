#!/usr/bin/env node
/* Carnet de crédit · le relevé WhatsApp (assets/credit-book/statement.js) et
 * le plafond à la caisse boutique.
 *   · le reste à régler est celui du serveur (owedCents), en gras, jamais la
 *     somme des lignes listées ; la liste garde les 8 dernières opérations ;
 *   · la prochaine échéance est la plus proche à partir d'aujourd'hui, bornée
 *     par le solde ; un compte soldé dit merci, sans montant ;
 *   · quatre langues (français, arabe, darija, anglais), sans tiret cadratin, sans le
 *     plafond (une règle du commerce, pas une information pour le client) ;
 *   · la fiche du patron ouvre wa.me dans le geste (gestionnaire synchrone,
 *     module chargé d'avance) et le registre paresseux connaît l'action ;
 *   · la boutique passe le « Compte client » par le plafond (till-credit.js),
 *     comme la Maison, avec un toast adapté à sa signature. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const { statementText, reminderText, waNumber } = await import(pathToFileURL(path.join(ROOT, 'assets/credit-book/statement.js')).href);
let n = 0;
const ok = (name) => { n++; console.log('  ✓ ' + name); };

const ts = (iso) => Date.parse(iso + 'T10:00:00Z');
const base = {
  shop: 'Épicerie Atlas', name: 'Fatima Zahra Alaoui', owedCents: 32500, today: '2026-12-05', timeZone: 'UTC',
  history: [
    { kind: 'debt', cents: 20000, ts: ts('2026-11-12'), label: 'Courses' },
    { kind: 'pay', cents: 5000, ts: ts('2026-11-20'), label: '' },
    { kind: 'debt', cents: 17500, ts: ts('2026-12-01'), label: '' },
  ],
  pending: [{ dueDate: '2026-12-01', amountCents: 1000 }, { dueDate: '2026-12-19', amountCents: 9000 }, { dueDate: '2026-12-12', amountCents: 15000 }],
  limitCents: 77700,
};

/* ── le texte ── */
{
  const t = statementText({ ...base, lang: 'fr' });
  assert.match(t, /^\*Relevé de compte · Épicerie Atlas\*\n/);
  assert.match(t, /Bonjour Fatima Zahra,/);
  assert.match(t, /\*Reste à régler : 325 MAD\*/);
  assert.match(t, /Règlement · − 50 MAD/);
  assert.match(t, /Achat \(Courses\) · 200 MAD/);
  assert.match(t, /Prochaine échéance : samedi 12 décembre · 150 MAD/, 'la plus proche à partir d’aujourd’hui, pas celle du 1er (passée) ni du 19');
  assert.ok(!/777/.test(t), 'le plafond n’apparaît pas');
  ok('français : en-tête, lignes, reste à régler en gras, prochaine échéance, pas de plafond');
}
{
  const t = statementText({ ...base, lang: 'fr', owedCents: 12345 });
  assert.match(t, /\*Reste à régler : 123,45 MAD\*/, 'le total du serveur, pas la somme des lignes (325)');
  assert.match(t, /Prochaine échéance : samedi 12 décembre · 123,45 MAD/, 'l’échéance est bornée par le solde');
  ok('le total vient du serveur et borne l’échéance');
}
{
  const history = Array.from({ length: 12 }, (_, i) => ({ kind: 'debt', cents: 1000 + i, ts: ts('2026-11-01') + i * 86400000 }));
  const t = statementText({ ...base, lang: 'fr', history: history.slice().reverse() });
  const lines = t.split('\n').filter((l) => / · Achat · /.test(l));
  assert.equal(lines.length, 8);
  assert.match(t, /\(4 opérations plus anciennes\)/);
  assert.match(lines[0], /^5 nov\. ·/, 'ordre chronologique, les plus récentes gardées');
  assert.match(lines[7], /^12 nov\. ·/);
  ok('huit lignes au plus, les plus récentes, en ordre, avec le nombre des plus anciennes');
}
{
  const t = statementText({ ...base, lang: 'fr', owedCents: 0, pending: [] });
  assert.match(t, /Votre compte est à jour, merci !/);
  assert.ok(!/Reste à régler/.test(t) && !/Prochaine échéance/.test(t));
  ok('un compte soldé remercie, sans montant ni échéance');
}
{
  const ar = statementText({ ...base, lang: 'ar' });
  const dj = statementText({ ...base, lang: 'darija' });
  assert.match(ar, /^\*كشف الحساب · Épicerie Atlas\*/);
  assert.match(ar, /\*المبلغ المتبقي: 325 MAD\*/);
  assert.match(ar, /دجنبر/, 'mois marocains');
  assert.match(dj, /^\*الحساب ديالك · Épicerie Atlas\*/);
  assert.match(dj, /\*باقي عليك: 325 MAD\*/);
  assert.match(dj, /خلاص · − 50 MAD/);
  for (const t of [ar, dj]) {
    assert.ok(!/ : /.test(t), 'pas d’espace avant les deux-points en arabe');
    assert.ok(!/[٠-٩]/.test(t), 'chiffres latins');
  }
  ok('arabe et darija : registres séparés, chiffres latins, mois marocains');
}
{
  {
    const en = statementText({ ...base, lang: 'en' });
    assert.match(en, /^\*Account statement/);
    assert.match(en, /\*Balance due: /, 'anglais : pas d’espace avant les deux-points');
    assert.ok(!/ : /.test(en));
  }
  for (const lang of ['fr', 'ar', 'darija', 'en', 'xx']) {
    const t = statementText({ ...base, lang });
    assert.ok(!t.includes('—'), 'pas de tiret cadratin');
  }
  assert.match(statementText({ ...base, lang: 'xx' }), /^\*Relevé de compte/);
  assert.match(statementText({ lang: 'fr', owedCents: 500 }), /\*Reste à régler : 5 MAD\*/, 'sans historique ni commerce');
  ok('pas de tiret cadratin ; langue inconnue → français ; tient sans historique');
  const say = (lang, note) => reminderText({ lang, name: 'Hassan', shop: 'Épicerie Atlas', money: '43 MAD', note });
  assert.match(say('fr'), /43 MAD sur le carnet/); assert.match(say('fr', true), /43 MAD à régler/, 'une boutique ne parle pas de carnet');
  assert.match(say('ar'), /^السلام عليكم Hassan/); assert.match(say('darija'), /فالكريدي/); assert.match(say('en'), /^Hello Hassan/);
  assert.equal(new Set(['fr', 'ar', 'darija', 'en'].map((l) => say(l))).size, 4); assert.equal(say('xx'), say('fr'));
  for (const l of ['fr', 'ar', 'darija', 'en']) for (const shop of [true, false]) { const t = say(l, shop); assert.ok(t.includes('Hassan') && t.includes('Épicerie Atlas') && t.includes('43 MAD') && !t.includes('—') && !/undefined/.test(t)); }
  ok('le rappel : quatre langues, le nom, le commerce et le montant dans chacune');
}
{
  assert.equal(waNumber('06 12 34 56 78'), '212612345678');
  assert.equal(waNumber('+212 6 12 34 56 78'), '212612345678');
  assert.equal(waNumber('0033 6 12 34 56 78'), '33612345678');
  assert.equal(waNumber('123'), '');
  assert.equal(waNumber(null), '');
  ok('numéros WhatsApp : 06… → 2126…, 00… retiré, trop court refusé');
}

/* ── la fiche du patron ──
 * La vraie page (assets/pages-pro/credit-book.js) tourne dans un bac à sable : un
 * carnet servi par un faux /api/credit/book, la fiche d'un client ouverte, puis le
 * bouton « Envoyer le relevé ». wa.me doit partir dans le geste (le gestionnaire ne
 * rend pas de promesse, le module est chargé à l'ouverture de la page) avec le
 * reste à régler du serveur, pas la somme des lignes listées. */
{
  const vm = await import('node:vm');
  const file = path.join(ROOT, 'assets/pages-pro/credit-book.js');
  const customer = { source: 'boutique', key: 'k1', name: 'Fatima Zahra Alaoui', phone: '06 12 34 56 78', owedCents: 12345, dueCents: 0, daysLate: 0, pending: [], limitCents: null, lang: 'fr' };
  const book = { today: '2026-12-05', termDays: 30, customers: [customer],
    summary: { owedCents: 12345, debtors: 1, buckets: { notDue: 12345, d1_30: 0, d31_60: 0, d61_90: 0, d90p: 0 }, dueToday: 0, dueTodayCents: 0, overLimit: 0, unapproved: 0 } };
  const detail = { today: '2026-12-05', customer, history: [{ kind: 'debt', cents: 20000, ts: ts('2026-11-12'), label: 'Courses' }], events: [], collected: [] };
  const opened = [], toasts = [], drawers = [], asked = [];
  const el = () => ({ addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], appendChild() {}, setAttribute() {}, style: {}, classList: { add() {}, remove() {}, toggle() {} } });
  const win = {
    Kiwi: { handlers: {}, toast: (t) => toasts.push(t), appPage() {}, drawer: (o) => { drawers.push(o); return { el: el(), close() {} }; } },
    KiwiEnv: { isReal: () => true }, KiwiCloudDoc: { currentSlug: () => 'test-shop' }, KiwiVenue: { getCurrentVenueData: () => ({ name: 'Épicerie Atlas' }) },
    open: (u) => opened.push(u),
    fetch: async (url) => { asked.push(url); return { status: 200, json: async () => (/[?&]customer=/.test(url) ? detail : book) }; },
    document: { getElementById: () => null, createElement: el, head: el(), body: el(), querySelector: () => null, querySelectorAll: () => [], addEventListener() {} },
    setTimeout, clearTimeout, AbortController, Promise, encodeURIComponent, Intl, Date, console,
  };
  win.window = win;
  const ctx = vm.createContext(win);
  new vm.Script(fs.readFileSync(file, 'utf8'), { filename: pathToFileURL(file).href, importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER }).runInContext(ctx);
  const h = win.Kiwi.handlers;
  /* Le module est demandé à l'ouverture de la page : on rappuie le temps qu'il arrive (avant, le bouton dit d'attendre). */
  await h['nav-credit']();
  await h['credit-open']('boutique:k1');
  assert.ok(drawers.length === 1 && /data-action="credit-statement"/.test(drawers[0].body), 'la fiche porte le bouton du relevé');
  assert.ok(asked.some((u) => /merchant=test-shop/.test(u) && /customer=k1/.test(u)), 'la fiche est lue au serveur');
  for (let i = 0; i < 50 && !opened.length; i++) {
    const ret = h['credit-statement']();
    assert.equal(ret, undefined, 'gestionnaire synchrone : window.open reste dans le geste');
    if (!opened.length) await new Promise((r) => setTimeout(r, 10));
  }
  assert.equal(opened.length, 1, 'un seul brouillon wa.me, ouvert dans le clic');
  const url = opened[0];
  assert.match(url, /^https:\/\/wa\.me\/212612345678\?text=/);
  const text = decodeURIComponent(url.split('?text=')[1]);
  assert.match(text, /^\*Relevé de compte · Épicerie Atlas\*/);
  assert.match(text, /\*Reste à régler : 123[.,]45 MAD\*/, 'le total du serveur (123,45), pas la somme des lignes (200)');
  assert.ok(!toasts.some((t) => /numéro/.test(t)), 'le numéro de la fiche est reconnu');
  ok('fiche du patron : bouton, gestionnaire synchrone, module chargé d’avance, total du serveur');
}
/* ── la boutique passe par le plafond ── */
{
  const b = read('assets/pos-boutique/checkout.js');
  const line = b.split('\n').find((l) => /accountCheckout\(/.test(l));
  assert.ok(line, 'le « Compte client » boutique appelle accountCheckout');
  assert.match(line, /source: 'client'/);
  assert.match(line, /amountCents: M\.toCents\(opts\.amount\)/, 'centimes par KiwiMoney, pas de Math.round(x * 100)');
  assert.match(line, /toast: \(t, d\) => toast\(t, undefined, undefined, d \|\| undefined\)/, 'toast(titre, détail) adapté à toast(msg, ms, kind, desc)');
  assert.match(line, /\(\) => commit\('account'\)\)/, 'module introuvable : la vente passe quand même');
  const m = read('assets/pos-maison/checkout.js');
  assert.match(m, /toast: \(t, d\) => toast\(t, undefined, undefined, d \|\| undefined\)/, 'la Maison a le même adaptateur');
  ok('boutique : plafond et promesse comme la Maison, repli sans module (empreintes : credit-statement-wiring-test)');
}
{
  /* L'épicerie : « Relevé WhatsApp » sur la fiche d'un voisin, même module, même empreinte. */
  const ep = read('assets/pos-epicerie/carnet.js');
  assert.match(ep, /id="ep-ard-releve"/);
  assert.match(ep, /owedCents: Math\.round\(balanceOf\(c\) \* 100\)/, 'le solde de la fiche, pas la somme des lignes listées');
  assert.match(ep, /const ready = \(\) => Promise\.all\(\[statement\(\)\.catch\(\(\) => null\)/, 'module introuvable : le rappel s’ouvre à la place');
  ok('épicerie : bouton relevé, solde de la fiche, repli sans module (empreintes : credit-statement-wiring-test)');
}

console.log(`credit-statement-test: ${n} checks passed`);
