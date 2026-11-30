/* Rapport journalier › « WhatsApp » (assets/day-report-share.js) : le résumé
 * du jour part à la main, par wa.me, jamais tout seul.
 *   · summary() reprend les chiffres publiés par la page (net, comparaison,
 *     tickets, ticket moyen, écart, état de clôture), dans les trois langues ;
 *   · une journée vide ou sans modèle ne donne aucun texte, donc aucun bouton ;
 *   · le lien est wa.me sans numéro : WhatsApp demande à qui l'envoyer ;
 *   · aucun appel réseau, aucun numéro stocké ;
 *   · le module se charge par le dashboard-loader, pas par une balise du shell. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { summary, link, T } = require('../assets/day-report-share.js');
const src = fs.readFileSync(path.join(root, 'assets/day-report-share.js'), 'utf8');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };

const model = {
  day: '2026-11-29', dayLabel: 'dimanche 29 novembre 2026', status: 'Journée non clôturée',
  netText: '29 804,67', unit: 'MAD', netDelta: { value: -9, text: '−9 %', note: 'vs. dimanche dernier' },
  tiles: [
    { key: 'txns', label: 'Transactions', value: '215' },
    { key: 'basket', label: 'Ticket moyen', value: '138,63', unit: 'MAD' },
    { key: 'ecart', label: 'Écart de caisse', value: '−20,00', unit: 'MAD' },
  ],
};
const fr = summary(model, 'Café Atlas', 'fr');
ok(fr.startsWith('Café Atlas · Rapport du dimanche 29 novembre 2026'), 'the first line names the shop and the day');
ok(fr.includes('Net du jour : 29 804,67 MAD (−9 % vs. dimanche dernier)'), 'net carries its unit and the same-weekday comparison shown on screen');
ok(fr.includes('Tickets : 215') && fr.includes('Ticket moyen : 138,63 MAD') && fr.includes('Écart de caisse : −20,00 MAD'), 'tickets, average ticket and the cash gap come from the published tiles');
ok(fr.includes('Journée non clôturée') && fr.trim().endsWith('Envoyé depuis Kiwi'), 'says whether the day is closed, and where the message comes from');
const noBase = summary({ ...model, netDelta: { value: null, note: 'vs. dimanche dernier' } }, '', 'fr');
ok(/^Rapport du dimanche/.test(noBase) && noBase.includes('Net du jour : 29 804,67 MAD\n'), 'no comparison and no shop name: no dangling brackets or separators');
ok(summary(null, 'X', 'fr') === '' && summary({ ...model, empty: 'Aucune vente' }, 'X', 'fr') === '' && summary({ ...model, netText: '' }, 'X', 'fr') === '', 'no model, an empty day or no net figure gives no text (so no button)');
for (const lang of ['en', 'ar']) {
  const t = summary(model, 'Café Atlas', lang);
  ok(t.includes(T[lang].net) && t.includes(T[lang].from) && !t.includes('Net du jour'), `${lang}: the labels follow the dashboard language`);
}
const url = link(fr);
ok(url.startsWith('https://wa.me/?text=') && decodeURIComponent(url.slice(20)) === fr, 'wa.me link with no phone number, the whole text encoded');
ok(!/fetch\(|XMLHttpRequest|sendBeacon|localStorage/.test(src), 'no network call and nothing stored');
ok(!src.includes('—') && !JSON.stringify(T).includes('—'), 'no em dash in the copy');

const loader = fs.readFileSync(path.join(root, 'assets/pages/dashboard-loader.js'), 'utf8');
const shell = fs.readFileSync(path.join(root, 'dashboard.html'), 'utf8');
ok(/dayShare: \{ dependencies: \[\], scripts: \['assets\/day-report-share\.js\?v=\d+'\] \}/.test(loader) && /load\('dayShare'\)/.test(loader) && !shell.includes('assets/day-report-share.js'), 'loaded after page load by the dashboard loader, not a shell script tag');
console.log(`day-report-share: ${n} passed`);
