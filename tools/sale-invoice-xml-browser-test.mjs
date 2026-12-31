#!/usr/bin/env node
/* Une facture faite depuis une vente a son fichier XML, comme les autres.
 *
 *   node tools/sale-invoice-xml-browser-test.mjs
 *
 * Avant le 31 décembre 2026, la page Facturation ne le donnait que pour les factures saisies. Le contenu du
 * fichier est tenu par invoice-ubl-test.mjs ; ici, le vrai bouton, le vrai serveur, au bureau et au téléphone. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const shop = await openShop({ type: 'restaurant', name: 'facture-xml' });
const PIC = process.env.PICS;
try {
  const now = Date.now();
  shop.db.prepare('INSERT INTO sales (merchant,id,ts,amount,amount_cents,method,ref,lines) VALUES (?,?,?,?,?,?,?,?)').run(shop.merchant, 'vente-xml', now - 3600000, 163, 16283, 'card', '#12', JSON.stringify([{ n: 'Tajine poulet', q: 2, t: 145 }, { n: 'Thé', q: 3, t: 35.92 }]));
  await shop.S.run('facture d’une vente : le fichier XML se prend sur sa ligne', async (t) => {
    const d = await shop.dashboard(t, 'desktop', { nav: 'accueil' }), p = await shop.dashboard(t, 'phone', { nav: 'accueil' });
    const made = await d.page.evaluate((m) => fetch('/api/invoice', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ merchant: m, saleId: 'vente-xml', customer: { name: 'Riad Azur' }, snapshot: { tvaRate: 10, method: 'card', saleRef: '#12' } }) }).then((r) => r.json()), shop.merchant);
    assert.ok(made.ok, JSON.stringify(made));
    for (const [v, name] of [[d, 'bureau'], [p, 'téléphone']]) {
      t.step(name);
      await v.page.evaluate(() => window.Kiwi.handlers['open-invoices'] ? window.Kiwi.handlers['open-invoices']() : window.KiwiInvoicing.open());
      await v.until(() => !!document.querySelector('.inv-overlay [data-inv-act=ubl-info]')); await sleep(700);   // ces boutons arrivent après la page et la font descendre
      await v.tap('.inv-overlay [data-inv-act=tab][data-v=sales]');
      assert.ok(await v.until(() => !!document.querySelector('[data-inv-act="ubl-sale"]'), null, 15000), 'le bouton est sur la ligne'); await sleep(500);
      if (PIC) await v.page.screenshot({ path: `${PIC}/xml-${name === 'bureau' ? 'd' : 'p'}.png` });
      const size = await v.page.$eval('[data-inv-act="ubl-sale"]', (e) => { const r = e.getBoundingClientRect(); return [r.width, r.height, r.right <= innerWidth]; });
      assert.ok(size[1] >= (name === 'bureau' ? 32 : 44) && size[2], 'le bouton se touche et reste à l’écran : ' + size);
      await v.page.evaluate(() => { const own = URL.createObjectURL; window.__xml = {}; URL.createObjectURL = (b) => { b.text().then((x) => { window.__xml.text = x; }); return own.call(URL, b); }; HTMLAnchorElement.prototype.click = function () { window.__xml.name = this.download; }; });
      await v.tap('[data-inv-act="ubl-sale"]'); assert.ok(await v.until(() => !!window.__xml.text && !!window.__xml.name, null, 15000), 'le fichier arrive');
      const { text: xml, name: file } = await v.page.evaluate(() => window.__xml); assert.equal(file, made.invoice.number + '.xml');
      assert.match(xml, /<cbc:PayableAmount currencyID="MAD">162\.83</); assert.match(xml, /Riad Azur/); assert.match(xml, /<cbc:AllowanceChargeReason>Remise</);
    }
    assert.deepEqual([d, p].flatMap((x) => x.errors).filter((e) => !/WebSocket/.test(e)), []);
  });
} finally { process.exit(await shop.S.finish({ exit: false })); }
