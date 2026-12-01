/* Clients › le compositeur de campagne est retiré (Fable, 1er déc. 2026 :
 * « un gadget, à retirer au profit de la page Fidélisation, en gardant seulement
 * l'export CSV », et « retirer le faux QR de growth-kit »).
 *   - assets/growth-crm.js n'existe plus, et rien ne le charge : ni le chargeur du
 *     tableau de bord, ni le service worker, ni le module CRM du commerce ;
 *   - la page Clients n'a plus de bouton « Campagne », même avec l'ancien drapeau ;
 *   - l'export CSV garde le consentement WhatsApp et e-mail de chaque client, donc
 *     la liste d'envoi ne se perd pas ;
 *   - le libellé de la barre latérale reste « Clients » ;
 *   - le motif QR décoratif (qui n'encodait rien) a quitté le kit ; le seul QR est
 *     celui de assets/qrcode.js, qui se scanne. */
import assert from 'node:assert/strict';
import fs from 'node:fs';

let passed = 0;
const ok = (c, m) => { assert.ok(c, m); passed += 1; console.log('  ✓ ' + m); };
const read = (p) => fs.readFileSync(p, 'utf8');

ok(!fs.existsSync('assets/growth-crm.js'), 'the composer file is gone');
for (const f of ['assets/pages/dashboard-loader.js', 'kiwi-sw.js', 'assets/merchant-config.js', 'dashboard.html', 'kiwi-caisse.html']) {
  ok(!/growth-crm\.js\?v=/.test(read(f)), `${f} loads no composer`);
}
ok(/crm: \['clients-directory'\]/.test(read('assets/merchant-config.js')), 'the CRM module is the Clients page alone');

const dir = read('assets/clients-directory.js');
ok(!/cd-campaign|ultraCampaigns/.test(dir), 'the Clients page has no campaign button, flag or not');
const head = dir.slice(dir.indexOf('function csvExport'), dir.indexOf('function csvExport') + 400);
ok(/T\.consentWa/.test(head) && /T\.consentEmail/.test(head), 'the CSV export keeps both consent columns');
ok(!/cd-campaign/.test(read('assets/pages/dashboard-loader.js')), 'the first-use loader no longer waits for a campaign click');

const venues = read('assets/venues.js');
ok(!/Clients & Marketing|ultraCampaigns/.test(venues), 'the sidebar says « Clients », never « & Marketing »');

const kit = read('assets/growth-kit.js');
ok(!/gk-qr|\bqr\b\s*[,(]/.test(kit) && /\{ reveal \}/.test(kit), 'the decorative QR left the growth kit; reveal stays');
ok(!/KiwiKit\.qr\b/.test(dir), 'nothing draws the fake QR');

console.log(`\ngrowth-crm-retired: ${passed} passed`);
