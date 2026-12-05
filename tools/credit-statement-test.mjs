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
const { statementText, waNumber } = await import(pathToFileURL(path.join(ROOT, 'assets/credit-book/statement.js')).href);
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
}
{
  assert.equal(waNumber('06 12 34 56 78'), '212612345678');
  assert.equal(waNumber('+212 6 12 34 56 78'), '212612345678');
  assert.equal(waNumber('0033 6 12 34 56 78'), '33612345678');
  assert.equal(waNumber('123'), '');
  assert.equal(waNumber(null), '');
  ok('numéros WhatsApp : 06… → 2126…, 00… retiré, trop court refusé');
}

/* ── la fiche du patron ── */
{
  const src = read('assets/pages-pro/credit-book.js');
  const m = src.match(/import\('\.\.\/credit-book\/statement\.js\?v=(\d+)'\)/);
  assert.ok(m, 'le module est chargé à l’ouverture de la page');
  const sync = src.match(/handlers\['credit-statement'\] = (async )?\(/);
  assert.ok(sync && !sync[1], 'gestionnaire synchrone : window.open reste dans le geste');
  const body = src.slice(src.indexOf("handlers['credit-statement']"), src.indexOf("handlers['credit-statement']") + 1400);
  assert.match(body, /window\.open\('https:\/\/wa\.me\/'/);
  assert.match(body, /owedCents: c\.owedCents/, 'le total du serveur');
  assert.ok(!/await /.test(body.slice(0, body.indexOf('window.open'))), 'aucune attente avant window.open');
  assert.match(src, /data-action="credit-statement"/);
  const reg = read('assets/pages-pro.js');
  assert.match(reg, /credit-book\.js\?v=\d+', handlers: \[[^\]]*"credit-statement"/, 'le registre paresseux connaît l’action');
  ok('fiche du patron : bouton, gestionnaire synchrone, module chargé d’avance, registre');
}

/* ── la boutique passe par le plafond ── */
{
  const b = read('assets/pos-boutique/checkout.js');
  const line = b.split('\n').find((l) => /accountCheckout\(/.test(l));
  assert.ok(line, 'le « Compte client » boutique appelle accountCheckout');
  assert.match(line, /import\('\.\.\/credit-book\/till-credit\.js\?v=\d+'\)/);
  assert.match(line, /source: 'client'/);
  assert.match(line, /amountCents: M\.toCents\(opts\.amount\)/, 'centimes par KiwiMoney, pas de Math.round(x * 100)');
  assert.match(line, /toast: \(t, d\) => toast\(t, undefined, undefined, d \|\| undefined\)/, 'toast(titre, détail) adapté à toast(msg, ms, kind, desc)');
  assert.match(line, /\(\) => commit\('account'\)\)/, 'module introuvable : la vente passe quand même');
  const m = read('assets/pos-maison/checkout.js');
  assert.match(m, /toast: \(t, d\) => toast\(t, undefined, undefined, d \|\| undefined\)/, 'la Maison a le même adaptateur');
  const tc = read('assets/credit-book/till-credit.js');
  assert.match(tc, /export (async )?function accountCheckout/);
  const sw = read('kiwi-sw.js');
  const v = line.match(/till-credit\.js\?v=(\d+)/)[1];
  assert.ok(sw.includes(`/assets/credit-book/till-credit.js?v=${v}'`), 'même empreinte que le précache');
  ok('boutique : plafond et promesse comme la Maison, repli sans module, empreinte alignée');
}
{
  /* L'épicerie : « Relevé WhatsApp » sur la fiche d'un voisin, même module, même empreinte. */
  const ep = read('assets/pos-epicerie/carnet.js');
  const v = ep.match(/import\('\.\.\/credit-book\/statement\.js\?v=(\d+)'\)/);
  assert.ok(v, 'le carnet épicerie charge le relevé partagé');
  assert.ok(read('kiwi-sw.js').includes(`/assets/credit-book/statement.js?v=${v[1]}'`), 'précache aligné');
  assert.ok(read('assets/pages-pro/credit-book.js').includes(`credit-book/statement.js?v=${v[1]}'`), 'le tableau de bord charge la même version');
  assert.match(ep, /id="ep-ard-releve"/);
  assert.match(ep, /owedCents: Math\.round\(balanceOf\(c\) \* 100\)/, 'le solde de la fiche, pas la somme des lignes listées');
  assert.match(ep, /statement\(\)\.catch\(\(\) => null\)\.then/, 'module introuvable : le rappel s’ouvre à la place');
  ok('épicerie : bouton relevé, module partagé, empreintes alignées');
}

console.log(`credit-statement-test: ${n} checks passed`);
