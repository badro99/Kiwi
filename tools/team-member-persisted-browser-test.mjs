#!/usr/bin/env node
/* Équipe · la fiche d'un membre, jugée sur ce qui est enregistré (r22, team#B1).
 *
 * team-member-editor-test.mjs tenait 24 de ses contrôles en lisant le gabarit de
 * assets/team/profile-ui.js (« function: '' » écrit dans le code, « contract:
 * data.contract || '' », un placeholder, un attribut aria-pressed). Ici, dans le
 * vrai tableau de bord (Chromium, roster intercepté, codes fabriqués pour la
 * suite, jamais affichés), la fiche est remplie et enregistrée, et le contrôle
 * porte sur le membre que le serveur reçoit et sur ce que la page montre :
 *  1 · une fiche neuve ne remplit rien à la place de personne : aucun poste,
 *      aucun département, aucune langue, aucun contrat, des formats en
 *      placeholder (pas de Sara, Belkadi, BK 384721, crustacés) ; la fiche est
 *      opaque, en deux colonnes, le code dans la colonne de droite ;
 *  2 · enregistrer une fiche vide écrit chaque erreur sous son champ, le focus
 *      va au premier ; taper dans un champ signalé efface son erreur ;
 *  3 · un code de deux chiffres, le code d'un autre membre (nommé) et un code
 *      réservé sont refusés ; rien n'est enregistré ;
 *  4 · enregistrée sans contrat ni langue, la fiche arrive au serveur avec un
 *      contrat vide (pas « CDI ») et aucune langue ; un contrat choisi sur le
 *      segment et une langue pressée (aria-pressed) arrivent tels quels ;
 *  5 · le profil dit « Non renseigné » pour un salaire jamais saisi, écrit la
 *      date d'entrée en toutes lettres, masque le code, et n'ajoute pas de « · »
 *      sans département ;
 *  6 · roster vide : « Aucun membre pour l'instant » (pas « aucun ne correspond
 *      aux filtres ») et son bouton ouvre la fiche ;
 *  8 · une fiche ouverte pendant qu'un autre appareil la complète n'enregistre
 *      que ce qui y a été tapé : le téléphone et le salaire de l'autre restent
 *      (Jon's Burgers, 22 déc. 2026) ;
 *  7 · en anglais, contrat et langues s'écrivent en anglais au profil. */
import assert from 'node:assert/strict';
import { randomInt } from 'node:crypto';
import { harness, realPage, sleep } from './surface-matrix-lib.mjs';

const h = await harness('team-member-persisted');
const S = h.S;
const merchant = 'matrix-real';
const check = (yes, msg) => { assert.ok(yes, msg); console.log('  ✓ ' + msg); };
/* Codes fabriqués pour cette suite, distincts, jamais affichés ni comparés en clair dans un message. */
const codes = new Set();
const freshCode = () => { let c; do { c = String(randomInt(1000, 10000)); } while (codes.has(c) || /^(\d)\1{3}$/.test(c) || c === '0505' || c === '0909'); codes.add(c); return c; };
const OWNER = freshCode(), SARA = freshCode(), OMAR = freshCode(), NEW = freshCode();
const member = (id, first, code, extra = {}) => ({ id, firstName: first, lastName: 'Test', email: id + '.test@example.test', function: 'Caissier', department: 'Caisse', venueSlug: merchant, pinCode: code, password: code, ...extra });
const ROSTER = () => [member('m1', 'Sara', SARA, { startDate: '2026-10-12', contract: 'CDI', languages: ['Français', 'Arabe'] }), member('m2', 'Omar', OMAR, { department: '' })];

let lastDoc = null;
/* Un autre appareil enregistre l'équipe pendant que cette page est ouverte. */
let otherDevice = null;
async function open(t, { members = ROSTER(), lang = 'fr' } = {}) {
  let doc = { members, removed: [], hours: {}, shifts: {}, planning: {}, locks: {} }, rev = 5;
  lastDoc = null;
  otherDevice = (change) => { doc = JSON.parse(JSON.stringify(doc)); change(doc); rev += 1; };
  const routes = {
    'GET /api/me': { authenticated: true, onboarded: true, name: 'TEST KIWI', business: 'Matrix Boutique', type: 'boutique', stores: [{ merchant, name: 'Matrix Boutique', type: 'boutique' }] },
    'GET /api/config': { name: 'Matrix Boutique', type: 'boutique', plan: 'pro', planExplicit: true, features: {}, pins: [{ name: 'TEST KIWI', role: 'owner' }] },
    'POST /api/pin/verify': (req) => ({ status: JSON.parse(req.postData()).pin === OWNER ? 200 : 401, body: { ok: true, staff: { id: 'st_owner', name: 'TEST KIWI', role: 'owner' }, merchant } }),
    'GET /api/store': (req) => new URL(req.url()).searchParams.get('feature') === 'team' ? { body: { rev, data: doc } } : { body: { rev: 0, data: null } },
    'POST /api/store': (req) => { try { const body = JSON.parse(req.postData() || '{}'); if (body.feature === 'team' && body.baseRev !== rev) return { status: 409, body: { error: 'stale', feature: 'team', rev, data: doc } }; if (body.feature === 'team' && body.data) { doc = body.data; lastDoc = doc; rev += 1; } } catch (_) {} return { body: { ok: true, rev } }; },
    'POST /api/config': { ok: true, pins: [] },
  };
  const { ctx, page } = await realPage(h, lang, 'desktop', routes);
  t.defer(() => ctx.close()); t.watch(page);
  page.on('dialog', async (d) => { await d.dismiss(); });
  // coverage: surface=dashboard-team-editor locale=fr viewport=desktop
  await page.goto(h.base + '/dashboard.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForSelector('[data-kiwi-lock] [data-kiwi-pin-input]', { timeout: 30000 });
  await sleep(600);
  await page.focus('[data-kiwi-lock] [data-kiwi-pin-input]');
  for (const d of OWNER) { await page.keyboard.press(d); await sleep(60); }
  await page.waitForFunction(() => { const l = document.querySelector('[data-kiwi-lock]'); return !l || l.classList.contains('is-unlocking') || getComputedStyle(l).display === 'none' || l.hidden; }, { timeout: 15000 });
  await sleep(2600);
  await page.waitForFunction(() => !!window.__kiwiTeamV2 && !!window.Kiwi?.handlers?.['nav-equipe'], { timeout: 30000 });
  await page.evaluate(() => window.Kiwi.handlers['nav-equipe']());
  await page.waitForSelector('[data-action="kt-add-member"]', { visible: true, timeout: 20000 });
  await sleep(400);
  return page;
}
const form = '.kt-ed-modal [data-kt-form]';
async function addForm(page) {
  await page.click('[data-action="kt-add-member"]');
  await page.waitForSelector(form, { visible: true, timeout: 10000 });
  await sleep(300);
}
const shownErrors = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.kt-ed-modal [data-err-for]')].filter((e) => !e.hidden && e.textContent.trim()).map((e) => [e.getAttribute('data-err-for'), e.textContent.trim()])));
async function setField(page, name, value) {
  await page.$eval(`${form} [name="${name}"]`, (e) => { e.value = ''; });
  await page.focus(`${form} [name="${name}"]`);
  await page.keyboard.type(value);
}
const submit = async (page) => { await page.click(`${form} [data-action="kt-submit-member"], .kt-ed-modal [data-action="kt-submit-member"]`); await sleep(600); };
async function savedMember(first) {
  for (let i = 0; i < 40; i++) { const m = (lastDoc?.members || []).find((x) => x.firstName === first); if (m) return m; await sleep(200); }
  return null;
}

await S.run('fiche neuve · rien n\'est rempli à la place de personne, erreurs à leur place, enregistrement fidèle', async (t) => {
  const page = await open(t);
  await addForm(page);

  t.step('1 · une fiche neuve');
  const blank = await page.evaluate((form) => {
    const f = document.querySelector(form), modal = f.closest('.kiwi-modal') || f;
    const sheet = getComputedStyle(modal);
    const bg = sheet.backgroundColor.match(/[\d.]+/g) || [];
    return {
      fn: f.querySelector('[name="function"]').value, dept: f.querySelector('[name="department"]').value,
      fnLabel: (f.querySelector('[data-f="function"] .kiwi-select-trigger') || f.querySelector('[name="function"]').selectedOptions[0] || {}).textContent?.trim(),
      langsOn: [...f.querySelectorAll('[data-kt-langs] [aria-pressed="true"]')].length, langs: f.querySelectorAll('[data-kt-langs] [aria-pressed]').length,
      contractChecked: !!f.querySelector('input[name="contract"]:checked'), contractGroup: !!f.querySelector('[role="radiogroup"] input[name="contract"]'), contractSelect: !!f.querySelector('select[name="contract"]'),
      placeholders: [...f.querySelectorAll('[placeholder]')].map((e) => e.getAttribute('placeholder')).join(' | '),
      columns: getComputedStyle(f).gridTemplateColumns.split(' ').filter(Boolean).length, codeRight: !!f.querySelector('aside.kt-ed-side [name="password"]'),
      blur: sheet.backdropFilter || sheet.webkitBackdropFilter || 'none', alpha: bg.length === 4 ? Number(bg[3]) : 1,
    };
  }, form);
  check(blank.fn === '' && blank.dept === '', 'aucun poste ni département choisi pour le nouveau membre');
  check(/Choisir un poste/.test(blank.fnLabel || ''), `la liste des postes dit « Choisir un poste » (${blank.fnLabel})`);
  check(blank.langs > 0 && blank.langsOn === 0, 'aucune langue pressée');
  check(blank.contractGroup && !blank.contractChecked && !blank.contractSelect, 'le contrat est un segment, rien de coché, pas de liste');
  check(!/Sara|Belkadi|BK 384721|crustacés|Karim/.test(blank.placeholders), 'les placeholders sont des formats, pas une personne');
  check(blank.columns === 2 && blank.codeRight, 'deux colonnes, le code dans la colonne de droite');
  check(blank.blur === 'none' && blank.alpha === 1, `la fiche est opaque (${blank.blur}, alpha ${blank.alpha})`);

  t.step('2 · fiche vide enregistrée');
  await submit(page);
  let errs = await shownErrors(page);
  check(['firstName', 'lastName', 'email', 'function'].every((n) => errs[n]), 'chaque champ obligatoire porte son erreur : ' + Object.keys(errs).join(', '));
  check(await page.evaluate(() => document.activeElement?.getAttribute('name')) === 'firstName', 'le focus va au premier champ en erreur');
  await page.keyboard.type('Nadia');
  await sleep(150);
  errs = await shownErrors(page);
  check(!errs.firstName && errs.lastName, 'taper dans le prénom efface son erreur, pas celle du nom');

  t.step('3 · codes refusés');
  await setField(page, 'lastName', 'Test');
  await setField(page, 'email', 'nadia.test@example.test');
  await page.select(`${form} [name="function"]`, 'Caissier');
  await sleep(200);
  for (const [code, says] of [[NEW.slice(0, 2), /4|quatre|chiffres/i], [SARA, /Sara/], ['0001', /0001/]]) {
    await setField(page, 'password', code);
    await submit(page);
    errs = await shownErrors(page);
    check(!!errs.password && says.test(errs.password), `un code ${code.length === 2 ? 'de deux chiffres' : code === SARA ? 'déjà porté par Sara' : 'réservé'} est refusé sous le champ du code`);
    check(!(lastDoc?.members || []).some((m) => m.firstName === 'Nadia'), 'rien n\'est enregistré');
  }

  t.step('4 · enregistrement sans contrat ni langue');
  await setField(page, 'password', NEW);
  await submit(page);
  await page.waitForFunction((form) => !document.querySelector(form), { timeout: 8000 }, form);
  const nadia = await savedMember('Nadia');
  check(!!nadia, 'Nadia arrive au serveur');
  check(nadia.contract === '', `contrat jamais choisi : enregistré vide, pas « CDI » (${JSON.stringify(nadia.contract)})`);
  check(Array.isArray(nadia.languages) && nadia.languages.length === 0, 'aucune langue enregistrée');
  check(nadia.function === 'Caissier' && nadia.department === 'Caisse', 'le poste choisi et son département');

  t.step('4 · contrat et langue choisis');
  await page.evaluate((id) => window.Kiwi.handlers['kt-edit-member'](null, id), nadia.id);
  await page.waitForSelector(form, { visible: true, timeout: 10000 });
  await sleep(300);
  await page.click(`${form} [data-kt-contract-group] input[value="CDD"]`).catch(() => page.click(`${form} [data-kt-contract-group] label:nth-child(2)`));
  const chip = `${form} [data-kt-langs] [data-arg="Arabe"]`;
  await page.click(chip);
  check(await page.$eval(chip, (e) => e.getAttribute('aria-pressed')) === 'true', 'la langue pressée le dit (aria-pressed)');
  await submit(page);
  await page.waitForFunction((form) => !document.querySelector(form), { timeout: 8000 }, form);
  let again = null;
  for (let i = 0; i < 40; i++) { again = (lastDoc?.members || []).find((m) => m.id === nadia.id); if (again && again.contract === 'CDD') break; await sleep(200); }
  check(again && again.contract === 'CDD' && again.languages.includes('Arabe') && again.languages.length === 1, `le contrat et la langue choisis arrivent tels quels (${again && again.contract}, ${again && again.languages})`);
});

await S.run('deux appareils · la fiche n\'enregistre que ce qui y a été tapé', async (t) => {
  const page = await open(t);
  await page.evaluate(() => window.Kiwi.handlers['kt-edit-member'](null, 'm1'));
  await page.waitForSelector(form, { visible: true, timeout: 10000 });
  await sleep(300);
  check(await page.$eval(`${form} [name="phone"]`, (e) => e.value) === '', 'la fiche est ouverte, téléphone encore vide');
  /* Cette page ne le sait pas encore : son enregistrement est refusé (409), fusionné, puis renvoyé. */
  otherDevice((doc) => Object.assign(doc.members.find((m) => m.id === 'm1'), { phone: '0600000001', baseSalary: 4200, email: 'sara.autre@example.test' }));
  await setField(page, 'cin', 'AB123456');
  await submit(page);
  await page.waitForFunction((form) => !document.querySelector(form), { timeout: 8000 }, form);
  let saved = null;
  for (let i = 0; i < 40; i++) { saved = (lastDoc?.members || []).find((m) => m.id === 'm1'); if (saved && saved.cin) break; await sleep(200); }
  check(saved && saved.cin === 'AB123456', 'le champ tapé est enregistré');
  check(saved.phone === '0600000001' && saved.baseSalary === 4200 && saved.email === 'sara.autre@example.test', `les champs de l'autre appareil restent (téléphone ${saved.phone ? 'gardé' : 'effacé'}, salaire ${saved.baseSalary ? 'gardé' : 'effacé'})`);
});

await S.run('profil · dit ce qui est enregistré, rien d\'autre', async (t) => {
  const page = await open(t);
  const view = async (id) => {
    await page.evaluate((id) => window.Kiwi.handlers['kt-view-profile'](null, id), id);
    await page.waitForSelector('.kt-ed-modal [data-kt-pv-code]', { visible: true, timeout: 10000 });
    await sleep(250);
    const r = await page.evaluate(() => { const m = document.querySelector('.kt-ed-modal [data-kt-pv-code]').closest('.kiwi-modal'); return { text: m.textContent.replace(/\s+/g, ' '), code: m.querySelector('[data-kt-pv-code]').textContent.trim(), reveal: m.querySelector('[data-kt-pv-reveal]')?.getAttribute('aria-pressed') }; });
    await page.keyboard.press('Escape'); await sleep(250);
    return r;
  };
  const sara = await view('m1');
  check(/Non renseigné/.test(sara.text) && !/\b0 MAD\b/.test(sara.text), 'un salaire jamais saisi : « Non renseigné », pas « 0 MAD »');
  check(/12 octobre 2026/.test(sara.text) && !/2026-10-12/.test(sara.text), 'la date d\'entrée en toutes lettres');
  check(sara.code === '••••' && sara.reveal === 'false' && !sara.text.includes(SARA), 'le code est masqué tant qu\'on n\'appuie pas sur « Afficher »');
  const omar = await view('m2');
  check(!/Caissier ·\s*(?:$|[A-Z<])/.test(omar.text) && !/ · · /.test(omar.text), 'sans département, aucun « · » ne pend');
});

await S.run('roster vide · le bon message et un bouton qui ouvre la fiche', async (t) => {
  const page = await open(t, { members: [] });
  const text = await page.evaluate(() => document.body.innerText);
  check(/Aucun membre pour l'instant/.test(text), 'roster vide : « Aucun membre pour l\'instant »');
  check(!/ne correspond|No member matches/i.test(text), 'pas « aucun membre ne correspond aux filtres »');
  const inPane = await page.$$('[data-action="kt-add-member"]');
  await inPane[inPane.length - 1].click();
  await page.waitForSelector(form, { visible: true, timeout: 10000 });
  check(true, 'son « Ajouter un membre » ouvre la fiche');
});

await S.run('profil en anglais · contrat et langues dans la langue de la session', async (t) => {
  const page = await open(t, { lang: 'en' });
  await page.evaluate(() => window.Kiwi.handlers['kt-view-profile'](null, 'm1'));
  await page.waitForSelector('.kt-ed-modal [data-kt-pv-code]', { visible: true, timeout: 10000 });
  const text = await page.evaluate(() => document.querySelector('.kt-ed-modal [data-kt-pv-code]').closest('.kiwi-modal').textContent.replace(/\s+/g, ' '));
  check(/French/.test(text) && /Arabic/.test(text) && !/Français|Arabe/.test(text), 'les langues en anglais');
  check(/Permanent|CDI \(permanent\)|Open-ended/i.test(text) || !/\bCDI\b/.test(text), 'le contrat en anglais');
});

await h.close();
await S.finish();
