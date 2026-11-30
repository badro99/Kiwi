#!/usr/bin/env node
/* Clients › carnet › recherche (assets/clients-directory.js, searchMatch).
 *
 * La recherche du carnet comparait le texte tel quel : « helene » ne trouvait
 * pas Hélène, « 0661 23 » ne trouvait pas un numéro enregistré en +212, et le
 * segment écrit sur la ligne (VIP, Dormant…) ne se cherchait pas (note Fable
 * du 30 nov. 2026, 7,5/10). Tenu ici, sur la vraie fonction :
 *   - accents et majuscules ignorés, dans les deux sens ;
 *   - en arabe, voyelles courtes et hamza ignorées (« احمد » trouve « أحمد ») ;
 *   - un numéro se trouve tapé en 06…, +212 6…, 00212 6…, avec espaces,
 *     tirets ou points, et en partie (au moins 3 chiffres) ;
 *   - deux chiffres seuls ne ramènent pas tout le carnet ;
 *   - le segment et les champs en plus (hôtel) se cherchent ;
 *   - une recherche vide garde tout le monde. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import split from './split-functions.cjs';

const src = split.declaration(fs.readFileSync('assets/clients-directory.js', 'utf8'), 'searchMatch');
const searchMatch = new Function(src + '\nreturn searchMatch;')();
let checks = 0;
const yes = (c, q, extra, m) => { assert.equal(searchMatch(c, q, extra), true, m + ' (' + q + ')'); checks++; };
const no = (c, q, extra, m) => { assert.equal(searchMatch(c, q, extra), false, m + ' (' + q + ')'); checks++; };

const helene = { name: 'Hélène Benjelloun', phone: '+212 661 23 45 67', email: 'Helene@Mail.ma', city: 'Fès' };
yes(helene, 'helene', [], 'accents ignored in the name');
yes(helene, 'HÉLÈNE', [], 'and capitals');
yes(helene, 'fes', [], 'city without its accent');
yes(helene, 'mail.ma', [], 'e-mail, any case');
for (const q of ['0661234567', '0661 23 45 67', '+212 661 23', '00212661', '06-61-23', '661 23', '45 67', '(0661) 23.45']) yes(helene, q, [], 'a phone number in any form, even partial');
no(helene, '0662', [], 'a different number does not match');
no(helene, '66', [], 'two digits alone do not pull every client');
yes(helene, '', [], 'an empty search keeps everyone');
yes(helene, '   ', [], 'spaces only too');

const local = { name: 'Karim', phone: '0661 23 45 67' };
yes(local, '+212661', [], 'a number saved in 06… is found by +212');
yes(local, '212 661 23', [], 'and by 212 without the plus');

const ahmed = { name: 'أحمد العلوي', phone: '' };
yes(ahmed, 'احمد', [], 'Arabic: the hamza on the alef is ignored');
yes(ahmed, 'أَحْمَد', [], 'and short vowels in the query');
no(ahmed, 'محمد', [], 'another Arabic name does not match');

yes({ name: 'Sara' }, 'vip', ['VIP'], 'the segment shown on the row is searchable');
yes({ name: 'Sara' }, 'chambre 12', ['Chambre 12'], 'and the extra fields (hotel)');
no({ name: 'Sara' }, 'yassine', ['VIP'], 'a name that is nowhere does not match');
assert.doesNotThrow(() => searchMatch({}, 'x', undefined)); checks++;
console.log(`✓ client-search-fold · ${checks} checks`);
