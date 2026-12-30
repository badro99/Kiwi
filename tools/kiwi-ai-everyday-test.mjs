/* Kiwi AI · les questions de tous les jours, telles qu'on les tape : ce qu'il faut laisser de côté, les montants, les listes, deux
 * ordres d'un coup, les dettes, les classements dans un rayon, les suites, les fautes, les tailles, ce que la boutique ne tient pas.
 *
 *   node tools/kiwi-ai-everyday-test.mjs            lit tools/kiwi-ai/everyday.txt
 *   node tools/kiwi-ai-everyday-test.mjs --garde    réécrit les lectures attendues (à relire à l'œil, réponse par réponse)
 *
 * 29 déc. 2026 : 320 conversations écrites par une autre IA dans les cinq écritures, notées puis vérifiées une à une. Chaque famille
 * corrigée est ici, avec ses sosies : la phrase voisine qui veut dire autre chose. Une ligne : boutique | question || suite => lecture. */
import assert from 'node:assert/strict';
import { everyday } from './kiwi-ai/books.mjs';
import { desk } from './kiwi-ai/desk.mjs';
import { tag } from './kiwi-ai/talk-ai.mjs';

const keep = process.argv.includes('--garde'), { read: understood, ask, done, test } = await desk(['atlas', 'nour']);
const book = everyday(), moved = [], out = [], said = new Map(); let n = 0;
for (const line of book) {
  if (!line.trim() || line.startsWith('#')) { out.push(line); continue; }
  const [left, want] = line.split(' => '), [shop, talk] = left.split(' | '), Q = talk.split(' || '); let prev = null, got = '', text = '';
  for (const q of Q) { const U = understood(shop, q, prev); if (!U.sure) { got = 'IA'; text = ''; continue; } const r = await ask(shop, q, prev); got = tag(U); text = r.text; prev = r.memory || prev; }
  n++; said.set(talk, text.replace(/\s+/g, ' ')); out.push(`${left} => ${got}`); if (got !== want) moved.push(`${left}\n    voulu ${want}\n    lu    ${got}`);
}
if (keep) { everyday(out); console.log(`${moved.length} lecture(s) réécrites, ${n} en tout`); process.exit(0); }
await test(`${n} questions de tous les jours se lisent comme elles ont été relues`, () => assert.equal(moved.length, 0, `${moved.length} lecture(s) ont changé :\n${moved.slice(0, 15).join('\n')}`));

/* Ce que l'écran dit, là où une lecture juste pourrait encore mal répondre. */
await test('la réponse dit ce qui a été écarté, compté ou introuvable', () => {
  for (const [q, re] of [
    ['total depenses hors marchandise depuis le 1er decembre', /4 597 MAD\*\* hors marchandise/], ['les factures de plus de 1000 ce mois', /17 factures de plus de 1 000 MAD/], ['factures de moins de 500 dh ce mois', /5 factures de moins de 500 MAD/],
    ['combien me doit Mounir ?', /Je ne trouve pas « Mounir »/], ['il reste combien d\'oeufs et de fromage', /140 pièces\*\* d’œufs.*3,5 kg\*\* de fromage/], ['how many eggs left', /140 pieces/], ['il reste des gobelets en noir en stock', /Je ne trouve pas « gobelets »/],
    ['la boisson la moins rentable', /dans Boissons, la marge la plus faible/], ['qui vend le plus de desserts', /Youssef Amrani/], ['top 3 plats hier', /Tajine poulet citron.*Tajine bœuf pruneaux.*Brochettes de poulet \(520 MAD\)\./], ['machi lyoum, lbare7 ch7al b3na', /^Lbare7/],
    ['ventes ht ce mois', /hors taxe.*153 504 MAD.*168 854 MAD.*15 350 MAD de TVA/], ['bénéfice novembre vs octobre', /^\*\*40 768 MAD de moins\*\*/], ['resultat provisoire decembre || et net sans tva', /déjà sans TVA/], ['la plus grosse facture à payer', /plus grosse facture à payer/],
    ['quel poste me coûte le plus', /plus gros poste : \*\*viande et volaille/], ['bénéfice estimé en décembre', /À ce rythme, vous finirez le mois/], ['combien il reste de l\'abaya nour par taille', /Abaya Nour/],
    ['ventes des samedis en novembre', /4 samedis de novembre 2026/], ['ventes des week-ends en novembre', /les 5 week-ends d’avant/], ['mon meilleur samedi depuis l\'ouverture', /samedi 20 décembre 2025/], ['quel client est venu le plus en novembre', /vient le plus \(novembre 2026\).*visites/],
    ['set a reminder to call froid service maroc before 4pm about the freezer seal', /Thursday \*\*24 December/], ['rappelle-moi lundi matin', /Que dois-je retenir/], ['Crée une promo petit-déjeuner beldi à 35 DH.', /en promo à −22,2 %/], ['دير برومو 20% على الحجابات', /\*\*48 درهم\*\*/], ['how much did i pay emballages plus vs al manar this quarter', /about the same as from 1 July/], ['add 280 dh ice and gas cash', /\(ice and gas\), in cash/], ['ventes cette semaine vs l\'an dernier || seulement les robes', /114,3 % de plus.*décembre 2025/],
    ['qui encaisse le plus entre nadia et salma ce mois', /^\*\*Salma Idrissi\*\* a vendu le plus/], ['augmente le prix de la pastilla', /À quel prix/], ['quel est le plat le plus commandé le soir ce mois', /hors boissons.*Tajine poulet citron/], ['top 5 articles ce mois sans les boissons', /hors boissons, le premier/],
    ['les factures a payer avant fin decembre et cb on doit pr le credit frigo', /échéancier de votre banque.*5 880 MAD\*\* à payer aux fournisseurs/], ['quelle est la part des frais fixes ce mois', /40 214 MAD\*\*, soit \*\*23,8\s?%\*\* de vos ventes/],
    ['combien d\'articles vendus en novembre', /7 274 articles\*\*.*contre 7 630 en octobre/], ['combien de tickets en novembre par rapport à octobre', /99,72 MAD chacun \(100 MAD avant\)/], ['les heures de Salma et Youssef ce mois', /^Ensemble : \*\*265 h\*\*/], ['les heures d\'Omar et de Salma ce mois', /Je ne trouve pas « Omar ».*Salma Idrissi\*\* a travaillé/],
    ['est-ce que Distrib Boissons a augmenté ses prix', /pas le prix des articles chez \*\*Distrib Boissons\*\*/],
    ['quelle part de mes ventes vient des desserts ce mois', /^\*\*5,2\s?%\*\* de vos ventes : 8 743 MAD sur 168 854 MAD/], ['mes ventes du matin avant 12h cette semaine en % du total stp', /^\*\*34,9\s?%\*\*/], ['qu\'est-ce que Hanane Alaoui a acheté la dernière fois', /il y a 28 jours.*Hanane Alaoui\*\* a pris Abaya Nour, Pull Atlas et Hijab mousseline, pour 660 MAD/],
    ['entre les abayas et les robes, quoi me rapporte le plus de marge', /^\*\*Abayas\*\* vous rapporte le plus : 8 112 MAD de marge contre 2 530/], ['how do i exchange an item for another size', /Returns & credit/], ['comment ajouter une taille à un produit', /« Ajouter une taille »/], ['comment faire un échange', /Rembourser une vente/], ['كم دفعنا لـ Marché de gros هذا الشهر', /صرفت/], ['hier contre mercredi dernier', /mercredi 16 décembre/],
    ['les ventes par carte depuis 9h', /^Aujourd’hui, après 9/], ['شحال بقى من عباية نور فسطوك وبأي طاي', /على حساب القياس/],
    ['on a atteint l\'objectif du jour ?', /^Pas encore : pour aujourd’hui il faut \*\*8 650 MAD/], ['how did last saturday compare to the saturday before', /116\.6% more\*\* than on Saturday 12 December/],
  ]) { assert.ok(said.has(q), `absente du carnet : ${q}`); assert.match(said.get(q), re, q); }
});
done();
