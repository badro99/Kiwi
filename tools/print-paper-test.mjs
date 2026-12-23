import { checkPrinterPaper } from './print-paper-runtime.mjs';
import invoicingSourceHelper from './invoicing-test-source.cjs';
import printerTestSource from './printer-test-source.cjs';
import caisseTestSource from './caisse-test-source.cjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (path) => path === 'assets/invoicing.js' ? invoicingSourceHelper.invoicingTestSource() : readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const paper = read('assets/print-paper.css');
const printer = printerTestSource() + '\n' + read('assets/printer/pairing-ui.js');
const barcode = read('assets/barcode.js');
const receipt = read('assets/receipt.js');
const operational = read('assets/image-proof.js'); // operational-print.js y est réuni depuis le 22 octobre 2026
const escpos = read('assets/escpos.js');
// Le vrai encodeur ESC/POS, exécuté : on juge les octets envoyés à l'imprimante, pas le texte du fichier.
const escCtx = { window: {}, btoa: (v) => Buffer.from(v, 'binary').toString('base64') };
vm.runInNewContext(escpos, escCtx, { filename: 'assets/escpos.js' });
const EscPos = escCtx.window.KiwiEscPos;
const ESC = 0x1B, GS = 0x1D, LF = 0x0A;
// Octets juste avant et juste après une ligne imprimée (null si la ligne manque).
const around = (bytes, text, n = 3) => {
  const all = Array.from(bytes), needle = Array.from(EscPos.encodeCp1252(text));
  for (let i = 0; i + needle.length <= all.length; i++) {
    if (needle.every((b, k) => all[i + k] === b)) return { before: all.slice(Math.max(0, i - n), i), after: all.slice(i + needle.length, i + needle.length + 1 + n) };
  }
  return null;
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Étiquette 50 × 20 mm : l'article en grand, le service en gras sur sa propre ligne.
const compactTag = EscPos.label({ paper: '58', label: { w: 50, h: 20 }, title: 'Chemise', sub: 'Repassage express', code: 'P-0042', hideBarcode: true });
const tagTitle = around(compactTag, 'Chemise'), tagSub = around(compactTag, 'Repassage express');
const compactLabelOk = !!tagTitle && !!tagSub
  && same(tagSub.before, [ESC, 0x45, 1]) && same(tagSub.after, [LF, ESC, 0x45, 0]);
// Ticket : la mention de copie atelier en double hauteur, puis retour à la taille normale.
const copyReceipt = EscPos.receipt({ paper: '80', shop: 'Pressing', copy: 'COPIE ATELIER', lines: [{ qty: 1, name: 'Chemise', price: '20' }], total: '20' });
const plainReceipt = EscPos.receipt({ paper: '80', shop: 'Pressing', lines: [{ qty: 1, name: 'Chemise', price: '20' }], total: '20' });
const copyMark = around(copyReceipt, 'COPIE ATELIER');
const workshopCopyOk = !!copyMark && same(copyMark.before, [GS, 0x21, 0x01]) && same(copyMark.after, [LF, GS, 0x21, 0x00])
  && around(plainReceipt, 'COPIE ATELIER') === null;
const invoice = read('assets/invoicing.js');
const qr = read('assets/order-qr.js');
const report = read('assets/report.js');
const caisse = caisseTestSource(read('kiwi-caisse.html'));
const dashboard = read('dashboard.html');
const sw = read('kiwi-sw.js');
const bridgeSrv = read('bridge/server.js');
const bridgeDoc = read('bridge/README.md');
const bridgeVersion = (bridgeSrv.match(/const VERSION = '([\d.]+)'/) || [])[1] || '';

/* Les deux applications et la coquille hors ligne chargent la même version de la feuille. */
function sameSheet() {
  const versions = [caisse, dashboard, sw].map((src) => (src.match(/assets\/print-paper\.css\?v=(\d+)/) || [])[1]);
  return Boolean(versions[0]) && versions.every((v) => v === versions[0]);
}
const controls = [
  ['pressing ticket preview', paper.includes('.px-receipt')],
  ['pressing garment label preview', paper.includes('.px-tag')],
  ['compact thermal labels retain article and service', compactLabelOk],
  ['thermal receipts can mark workshop copies', workshopCopyOk],
  ['restaurant receipt preview', paper.includes('.receipt-paper')],
  ['other vertical print previews', ['.ff-receipt', '.ht-facture', '.lb-receipt', '.ph-receipt', '.fl-receipt', '.bq-avoir'].every((s) => paper.includes(s))],
  ['customer card and handover slip', paper.includes('.fl-card-preview') && paper.includes('.ho-slip')],
  ['paper background is white', paper.includes('background: #fff !important')],
  ['paper colour scheme is light', paper.includes('color-scheme: light !important')],
  ['generic browser print root', printer.includes("#kpr-print-root{display:block!important;position:static!important;background:#fff!important;color:#000!important;color-scheme:light!important;}")],
  ['barcode page does not use theme surface', !barcode.includes('html, body { background: var(--surface)') && barcode.includes('color-scheme: light !important')],
  ['shared receipt print root', receipt.includes("#kr-print-root{display:block!important;position:static!important;background:#fff!important;color:#000!important;color-scheme:light!important;}")],
  ['operational documents', operational.includes('html,body{color-scheme:light;background:#fff;color:#0A0F0D}')],
  ['invoice window', invoice.includes('color-scheme:light;background:#fff;color:#102019')],
  ['QR print sheet', qr.includes('html, body { color-scheme: light; background: #fff; color: #0A0F0D; }')],
  ['A4 report', report.includes('color-scheme:light!important;background:#fff!important')],
  ['both apps and offline shell load contract', sameSheet()],
  // Le pont préfère le nom d'imprimante OS à l'IP : chaque enregistrement doit
  // effacer l'autre cible, sinon l'une des deux reste morte en silence.
  // Garde-fous du chemin réseau : validation avant écriture, test qui vise
  // vraiment l'IP saisie, et messages d'échec en français utile.
  ['the network test targets the typed IP explicitly', /var target = \{ ip: f\.ip, port: Number\(f\.port\) \|\| 9100 \}/.test(printer) && /bridgePrintBytes\(slip, target\)/.test(printer)],
  ['bridge failures are worded for humans', printer.includes('function frReason(') && printer.includes('Pont introuvable')],
  ['the active print target is spelled out in the panel', printer.includes("$('#kpr-target')") && printer.includes('Cible actuelle')],
  // Découverte réseau : le pont balaie son propre sous-réseau privé, jamais plus.
  ['bridge exposes /kiwi/scan', bridgeSrv.includes("url === '/kiwi/scan'") && printer.includes("'/kiwi/scan'")],
  ['the sweep is fenced to RFC1918 subnets', bridgeSrv.includes('function isPrivateV4') && /a\.internal \|\| !isPrivateV4\(a\.address\)/.test(bridgeSrv)],
  // Anti-dérive : le README dit la version RÉELLE du pont et la plage de ports
  // que le client scanne vraiment ; l'aide console reste dans cette plage.
  ['README states the real bridge version', bridgeVersion !== '' && bridgeDoc.includes('v' + bridgeVersion)],
  ['client and server agree on the port scan range', printer.includes('[9110, 9111, 9112, 9113, 9114]') && bridgeSrv.includes('[9110, 9111, 9112, 9113, 9114]') && bridgeDoc.includes('9110–9114')],
  ['the console port hint stays inside the scanned range', /KIWI_BRIDGE_PORT=911[0-4]/.test(bridgeSrv) && !/KIWI_BRIDGE_PORT=9115/.test(bridgeSrv)],
  // La caisse n'a pas window.Kiwi.toast : l'avis de repli doit savoir se
  // fabriquer tout seul, sinon il est muet sur le comptoir.
  ['the fallback notice does not depend on window.Kiwi.toast', printer.includes('function fallbackNotice(') && /fallbackNotice\('Imprimante '/.test(printer) && !/Kiwi\.toast\('Imprimante /.test(printer)],
];

await checkPrinterPaper();

for (const [name, ok] of controls) assert.equal(ok, true, name);
console.log(`print-paper-test: ${controls.length} controls passed`);
