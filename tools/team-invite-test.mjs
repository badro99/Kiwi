/* Équipe › « Appli employé » (team/invite.js, 597) : QR, lien, un WhatsApp par
 * personne. Le message porte le prénom et le lien, jamais un code. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };
function boot(lang = 'fr') {
  let shown = null;
  const head = { appendChild() {} };
  const document = { getElementById: () => null, createElement: () => ({}), head, querySelector: () => null };
  const window = { KiwiI18n: { getLang: () => lang }, KiwiQR: { svg: (u) => `<svg data-qr="${u}"></svg>` }, Kiwi: { modal: (o) => { shown = o; return {}; } } };
  vm.runInNewContext(fs.readFileSync('assets/team/invite.js', 'utf8'), { window, document, navigator: {}, getSelection: () => null, encodeURIComponent, String, Object });
  return { I: window.KiwiTeamInvite, shown: () => shown };
}
const url = 'https://kiwi-os.com/kiwi-serveur.html?merchant=amira-cafe';

ok('Moroccan and international numbers become wa.me numbers; junk gives none', () => {
  const { I } = boot();
  assert.equal(I.waPhone('06 12 34 56 78'), '212612345678');
  assert.equal(I.waPhone('+212 6 12 34 56 78'), '212612345678');
  assert.equal(I.waPhone('0033 6 12 34 56 78'), '33612345678');
  assert.equal(I.waPhone('12'), '');
  assert.equal(I.waPhone(''), '');
});

ok('the sheet shows the QR, the link, one WhatsApp per person with a phone, and says who cannot sign in yet', () => {
  const { I, shown } = boot();
  I.open({ url, shop: 'Amira Café', members: [
    { name: 'Youssef Alami', phone: '0612345678', email: 'y@ex.ma' },
    { name: 'Salma B', phone: '', email: 's@ex.ma' },
    { name: 'Omar', phone: '0700000000', email: '' },
  ] });
  const m = shown();
  assert.match(m.body, /data-qr="https:\/\/kiwi-os\.com/);
  assert.ok(m.body.includes(url.replace(/&/g, '&amp;')));
  const links = [...m.body.matchAll(/href="(https:\/\/wa\.me\/[^"]*)"/g)].map((x) => x[1].replace(/&amp;/g, '&'));
  assert.equal(links.length, 3, 'Youssef, Omar, and the open « someone else » message');
  const yo = decodeURIComponent(links.find((l) => l.includes('212612345678')).split('text=')[1]);
  assert.match(yo, /^Bonjour Youssef, voici l’appli employé de Amira Café/);
  assert.ok(yo.includes(url));
  assert.match(m.body, /Pas de téléphone sur sa fiche/);
  assert.match(m.body, /Ajoutez son e-mail/);
});

ok('no code ever leaves: a member object carrying a code does not put it in any message', () => {
  const { I, shown } = boot();
  I.open({ url, shop: 'X', members: [{ name: 'Nadia', phone: '0611111111', email: 'n@x.ma', pinCode: '4821', password: '4821' }] });
  const decoded = decodeURIComponent(shown().body.replace(/&amp;/g, '&'));
  assert.ok(!decoded.includes('4821'));
});

ok('English and Arabic copy, no French left', () => {
  for (const [lang, re] of [['en', /Hello Youssef, here is the Amira Café employee app/], ['ar', /السلام Youssef/]]) {
    const { I, shown } = boot(lang);
    I.open({ url, shop: 'Amira Café', members: [{ name: 'Youssef', phone: '0612345678', email: 'y@x.ma' }] });
    const b = decodeURIComponent(shown().body.replace(/&amp;/g, '&'));
    assert.match(b, re);
    assert.ok(!/Bonjour|Copier le lien|Envoyer à chacun/.test(b + shown().title));
  }
});

console.log(`team-invite: ${n} passed`);
