#!/usr/bin/env node
/* Tickets · la copie d'un long message envoyée au modèle garde la phrase qui compte, même sans mot
 * d'urgence (r22, tickets#A1). functions/api/_support-triage.js:fitSummary gardait le début, la fin
 * et, au milieu, seulement les phrases qui contiennent un mot du plancher d'urgence. Une phrase
 * décisive sans ce vocabulaire (« on prend les commandes sur papier depuis dix heures ») tombait de la
 * copie du modèle, alors que le ticket entier était enregistré. Cas adverses, vraie fonction :
 *  1. la phrase décisive sans mot d'urgence, noyée dans un remplissage répété ;
 *  2. un journal collé, cent lignes « paiement » qui ne diffèrent que par leurs numéros, qui
 *     prenaient tout le budget avant la phrase décisive ;
 *  3. un récit long et varié, la phrase décisive au milieu ;
 *  4. la même chose en darija / arabe ;
 *  5. ce qui tient déjà : un message court passe tel quel, le début et la fin restent, l'ordre du
 *     message est gardé, la copie reste dans la limite.
 * SUPPORT_TRIAGE_SRC remplace functions/api/_support-triage.js (preuve rouge avant ; la copie doit
 * vivre dans functions/api/ pour ses imports relatifs). */
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mod = await import(pathToFileURL(process.env.SUPPORT_TRIAGE_SRC || path.join(ROOT, 'functions/api/_support-triage.js')).href);
const { fitSummary, MAX_SUMMARY_CHARS } = mod;
let n = 0;
const ok = (yes, msg) => { assert.ok(yes, msg); n++; console.log('  ✓ ' + msg); };
const within = (s) => s.length <= MAX_SUMMARY_CHARS + 20;
const filler = (k) => 'Le menu du soir change souvent chez nous. '.repeat(k);
const story = Array.from({ length: 70 }, (_, i) => `Le ${i + 1}e plat de la carte vient de la région de ${['Fès', 'Tanger', 'Agadir', 'Oujda', 'Safi'][i % 5]} et plaît beaucoup aux habitués du quartier.`).join(' ');

{
  const key = 'Depuis dix heures nous prenons toutes les commandes sur papier.';
  const out = fitSummary(filler(70) + key + ' ' + filler(70) + 'Merci de votre aide.');
  ok(out.includes(key), 'une phrase décisive sans mot d’urgence, noyée dans un remplissage répété, atteint le modèle');
  ok(out.includes('Merci de votre aide.') && out.startsWith('Le menu du soir') && within(out), 'le début et la fin restent, dans la limite');
}
{
  const log = Array.from({ length: 100 }, (_, i) => `Erreur paiement réf ${100000 + i * 37} code 51.`).join(' ');
  const key = 'Le terminal affiche zéro dirham et ne demande plus la carte au client.';
  const out = fitSummary(filler(40) + log + ' ' + key + ' ' + log + ' ' + filler(20) + 'Bonne journée.');
  ok(out.includes(key), 'un journal collé de lignes « paiement » qui ne diffèrent que par leurs numéros ne chasse plus la phrase décisive');
  ok(/Erreur paiement réf \d+ code 51\./.test(out), 'le journal reste représenté par une de ses lignes');
  ok(within(out), 'dans la limite');
}
{
  const key = 'Les clients repartent sans régler depuis midi.';
  const half = story.length / 2 | 0;
  const out = fitSummary(story.slice(0, half) + ' ' + key + ' ' + story.slice(half));
  ok(out.includes(key), 'au milieu d’un récit long et varié, la phrase décisive est gardée');
  ok(within(out), 'dans la limite');
}
{
  const key = 'من الصباح والو، كنخدمو بالورقة حيت الشاشة ما بقاتش كتبان.';
  const out = fitSummary('السلام عليكم، عندنا مطعم صغير فطنجة. '.repeat(60) + key + ' ' + 'الحمد لله الخدمة مزيانة. '.repeat(60) + 'شكرا.');
  ok(out.includes(key), 'en darija, la phrase décisive sans mot d’urgence est gardée');
  ok(within(out), 'dans la limite');
}
{
  ok(fitSummary('courte et claire') === 'courte et claire', 'un message court passe tel quel');
  const a = 'Première phrase importante sans signal depuis ce matin.', b = 'Seconde phrase, la caisse est bloquée.';
  const out = fitSummary(filler(60) + a + ' ' + filler(30) + b + ' ' + filler(60) + 'Fin.');
  ok(out.indexOf(a) > 0 && out.indexOf(a) < out.indexOf(b), 'l’ordre du message est gardé');
  const huge = fitSummary(story + story.replace(/plat/g, "mets"));
  ok(within(huge) && huge.endsWith(story.replace(/plat/g, "mets").slice(-40)), 'un très long message reste dans la limite et garde sa fin');
}
console.log(`✓ support-summary-adversarial-test · ${n} contrôles : la copie du modèle garde la phrase décisive, sans mot d’urgence, sous du bruit, en darija`);
