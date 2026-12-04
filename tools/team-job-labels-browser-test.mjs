#!/usr/bin/env node
/* Équipe · un poste maison se lit dans la langue de l'écran (Fable, 30 nov. 2026).
 *
 * « Responsable vitrine » n'est pas un poste de la liste Kiwi : sous l'anglais
 * et l'arabe il restait en français sur les cartes du téléphone, la fiche et
 * les exports. Le propriétaire lui donne maintenant un nom anglais et arabe
 * depuis la fiche d'un membre (team/job-labels.js). Dans le vrai dashboard
 * (Chromium, roster intercepté, codes fabriqués pour la suite, jamais
 * affichés) :
 *  1 · arabe, téléphone : la carte de chaque membre dit son poste en arabe,
 *      celui de la liste Kiwi comme le poste maison, et son service aussi ;
 *  2 · anglais, téléphone : pareil en anglais, pour un deuxième membre qui
 *      porte le même poste sans l'avoir nommé lui-même ;
 *  3 · français, bureau : la fiche d'un membre au poste maison propose les
 *      deux noms (rien pour un poste Kiwi) ; les saisir et enregistrer les
 *      envoie au serveur sur ce membre, la clé française ne bouge pas.
 */
import assert from 'node:assert/strict';
import { randomInt } from 'node:crypto';
import { harness, realPage, sleep } from './surface-matrix-lib.mjs';

const h = await harness('team-job-labels');
const S = h.S;
const merchant = 'matrix-real';
const check = (yes, msg) => { assert.ok(yes, msg); console.log('  ✓ ' + msg); };
/* Codes fabriqués pour cette suite, jamais de vrais codes, jamais affichés. */
const member = (id, first, code, fn, dept, extra = {}) => ({ id, firstName: first, lastName: 'Test', email: id + '.test@example.test', function: fn, department: dept, venueSlug: merchant, pinCode: code, password: code, contract: 'CDI', languages: [], createdAt: 1, ...extra });
const NAMED = { function: { en: 'Window display lead', ar: 'مسؤول الواجهة', at: 5 }, department: { en: 'Window workshop', ar: 'ورشة الواجهة', at: 5 } };
const ROSTER = [
  member('m1', 'Sara', '4821', 'Responsable vitrine', 'Atelier vitrine', { jobLabels: NAMED }),
  member('m2', 'Omar', '7390', 'Responsable vitrine', 'Atelier vitrine'),
  member('m3', 'Lina', '6157', 'Caissier', 'Caisse'),
];
const OWNER = String(randomInt(1000, 10000));

async function unlock(page) {
  await page.waitForSelector('[data-kiwi-lock] [data-kiwi-pin-input]', { timeout: 30000 });
  await sleep(600);
  await page.focus('[data-kiwi-lock] [data-kiwi-pin-input]');
  for (const d of OWNER) { await page.keyboard.press(d); await sleep(60); }
  await page.waitForFunction(() => { const l = document.querySelector('[data-kiwi-lock]'); return !l || l.classList.contains('is-unlocking') || getComputedStyle(l).display === 'none' || l.hidden; }, { timeout: 15000 });
  await sleep(2600);
}

let lastDoc = null;
async function open(t, locale, viewport, roster = ROSTER) {
  let doc = { members: roster.map((m) => JSON.parse(JSON.stringify(m))), removed: [], hours: {}, shifts: {}, planning: {}, locks: {} }, rev = 5;
  lastDoc = null;
  const routes = {
    'GET /api/me': { authenticated: true, onboarded: true, name: 'TEST KIWI', business: 'Matrix Boutique', type: 'boutique', stores: [{ merchant, name: 'Matrix Boutique', type: 'boutique' }] },
    'GET /api/config': { name: 'Matrix Boutique', type: 'boutique', plan: 'pro', planExplicit: true, features: {}, pins: [{ name: 'TEST KIWI', role: 'owner' }] },
    'POST /api/pin/verify': (req) => ({ status: JSON.parse(req.postData()).pin === OWNER ? 200 : 401, body: { ok: true, staff: { id: 'st_owner', name: 'TEST KIWI', role: 'owner' }, merchant } }),
    'GET /api/store': (req) => new URL(req.url()).searchParams.get('feature') === 'team' ? { body: { rev, data: doc } } : { body: { rev: 0, data: null } },
    'POST /api/store': (req) => { try { const body = JSON.parse(req.postData() || '{}'); if (body.feature === 'team' && body.data) { doc = body.data; lastDoc = doc; rev += 1; } } catch (_) {} return { body: { ok: true, rev } }; },
    'POST /api/config': { ok: true, pins: [] },
  };
  const { ctx, page } = await realPage(h, locale, viewport, routes);
  t.defer(() => ctx.close()); t.watch(page);
  page.on('dialog', async (d) => { await d.dismiss(); });
  await page.goto(h.base + '/dashboard.html', { waitUntil: 'load', timeout: 60000 });
  await unlock(page);
  await page.waitForFunction(() => !!window.__kiwiTeamV2 && !!window.Kiwi?.handlers?.['nav-equipe'], { timeout: 30000 });
  await page.evaluate(() => window.Kiwi.handlers['nav-equipe']());
  await page.waitForSelector('[data-action="kt-add-member"]', { timeout: 20000 });
  await page.waitForFunction(() => document.querySelectorAll('.eq-member-open[data-arg]').length >= 3, { timeout: 20000 });
  await sleep(400);
  return page;
}

/* Ce que chaque membre affiche : la liste du téléphone (l'app iPhone,
   native-runtime.css) et la ligne du tableau (le web), poste et service. */
const cards = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.eq-member-open[data-arg]')].map((b) => {
  const row = b.closest('tr');
  const txt = (el) => (el ? el.textContent.trim() : '');
  const seen = (el) => !!(el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
  const cellRole = row.querySelector('td .kt-cell-strong');
  const cellDept = row.querySelector('td > .eq-venue-badge');
  return [b.getAttribute('data-arg'), {
    role: txt(row.querySelector('.eq-member-phone-role')), dept: txt(row.querySelector('.eq-member-phone-meta .eq-venue-badge')),
    cellRole: txt(cellRole), cellDept: txt(cellDept), shown: seen(cellRole) || seen(row.querySelector('.eq-member-phone-role')),
    dir: cellRole ? getComputedStyle(cellRole).direction : '',
  }];
})));

for (const [locale, want] of [['ar', { fn: 'مسؤول الواجهة', dept: 'ورشة الواجهة', kiwi: 'أمين الصندوق' }], ['en', { fn: 'Window display lead', dept: 'Window workshop', kiwi: 'Cashier' }]]) {
  await S.run(`poste maison · cartes du téléphone en ${locale}`, async (t) => {
    // coverage: surface=dashboard-equipe locale=ar viewport=phone
    // coverage: surface=dashboard-equipe locale=en viewport=phone
    const page = await open(t, locale, 'phone');
    t.step('lecture des cartes');
    const c = await cards(page);
    check(c.m1 && c.m1.shown, `chaque membre a sa ligne visible au téléphone (${locale})`);
    check(c.m1.role === want.fn && c.m1.dept === want.dept, `liste de l'app : le poste maison et son service se lisent en ${locale} (« ${c.m1.role} », « ${c.m1.dept} »)`);
    check(c.m1.cellRole === want.fn && c.m1.cellDept === want.dept, `ligne du web : pareil (« ${c.m1.cellRole} », « ${c.m1.cellDept} »)`);
    check(c.m2.role === want.fn && c.m2.cellRole === want.fn, `un collègue au même poste le lit aussi, sans l'avoir nommé lui-même (« ${c.m2.role} »)`);
    check(c.m3.role === want.kiwi && c.m3.cellRole === want.kiwi, `un poste de la liste Kiwi se lit toujours (« ${c.m3.role} »)`);
    check(!Object.values(c).some((x) => /Responsable vitrine|Atelier vitrine|Caissier/.test(x.role + x.dept + x.cellRole + x.cellDept)), 'aucun intitulé français ne reste');
    check(c.m1.dir === (locale === 'ar' ? 'rtl' : 'ltr'), `la ligne suit le sens de la langue (${c.m1.dir})`);
  });
}

await S.run('poste maison · la fiche donne les deux noms et les enregistre', async (t) => {
  const roster = ROSTER.map((m) => (m.id === 'm1' ? { ...m, jobLabels: undefined } : m));
  // coverage: surface=dashboard-team-editor locale=fr viewport=desktop
  const page = await open(t, 'fr', 'desktop', roster);
  const edit = async (id) => {
    await page.evaluate((x) => window.Kiwi.handlers['kt-edit-member'](null, x), id);
    await page.waitForSelector('.kt-ed-modal [data-kt-form]', { visible: true, timeout: 10000 });
    await sleep(300);
  };

  t.step('poste Kiwi : pas de champ en plus');
  await edit('m3');
  check(await page.evaluate(() => !document.querySelector('.kt-ed-modal [data-kt-joblabels]')), 'la fiche d\'une caissière n\'ajoute aucun champ de traduction');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.kt-ed-modal [data-kt-form]'), { timeout: 8000 });

  t.step('poste maison : deux noms par intitulé');
  await edit('m1');
  const shown = await page.evaluate(() => [...document.querySelectorAll('.kt-ed-modal [data-kt-joblabels]')].map((b) => ({ kind: b.getAttribute('data-kt-joblabels'), hint: (b.querySelector('.kt-ed-hint') || {}).textContent || '', inputs: [...b.querySelectorAll('input.kt-ed-in')].map((i) => ({ name: i.name, dir: i.dir, visible: !!i.getClientRects().length })) })));
  check(shown.length === 2 && shown[0].kind === 'function' && shown[1].kind === 'department', 'la fiche propose les noms du poste et du service maison');
  check(/Responsable vitrine/.test(shown[0].hint) && /anglais et en arabe/.test(shown[0].hint), 'le texte d\'aide nomme le poste et dit ce que font les deux champs');
  check(shown.every((b) => b.inputs.length === 2 && b.inputs.every((i) => i.visible)) && shown[0].inputs.map((i) => i.dir).join() === 'ltr,rtl', 'chaque nom a son champ visible, l\'arabe écrit de droite à gauche');

  t.step('saisie et enregistrement');
  await page.type('.kt-ed-modal [name="fnEN"]', 'Window display lead');
  await page.type('.kt-ed-modal [name="fnAR"]', 'مسؤول الواجهة');
  await page.type('.kt-ed-modal [name="deptAR"]', 'ورشة الواجهة');
  await page.click('.kt-ed-modal [data-action="kt-submit-member"]');
  await page.waitForFunction(() => !document.querySelector('.kt-ed-modal [data-kt-form]'), { timeout: 8000 });
  let saved = null;
  for (let i = 0; i < 40 && !saved; i++) { saved = (lastDoc?.members || []).find((m) => m.id === 'm1' && m.jobLabels); if (!saved) await sleep(200); }
  check(!!saved, 'le serveur reçoit la fiche avec ses noms');
  check(saved.function === 'Responsable vitrine' && saved.department === 'Atelier vitrine', 'la clé française du poste et du service ne bouge pas');
  check(saved.jobLabels.function.en === 'Window display lead' && saved.jobLabels.function.ar === 'مسؤول الواجهة' && saved.jobLabels.department.ar === 'ورشة الواجهة' && !saved.jobLabels.department.en, 'les noms saisis sont enregistrés, un champ laissé vide ne l\'est pas');
  const others = (lastDoc.members || []).filter((m) => m.id !== 'm1');
  check(others.every((m) => !m.jobLabels), 'les autres fiches ne reçoivent rien');
  const readBack = await page.evaluate(() => [window.KiwiTeamJobLabels.lookup('Responsable vitrine', '', 'en'), window.KiwiTeamJobLabels.lookup('Responsable vitrine', '', 'ar'), window.KiwiTeam.jobName('Responsable vitrine')]);
  check(readBack[0] === 'Window display lead' && readBack[1] === 'مسؤول الواجهة', `une fois enregistré, le poste se lit en anglais et en arabe (« ${readBack[0]} », « ${readBack[1]} »)`);
  check(readBack[2] === 'Responsable vitrine', 'et en français il reste tel qu\'écrit');
});

await S.run('« Autre… » · le propriétaire crée un poste avec ses deux noms', async (t) => {
  // coverage: surface=dashboard-team-editor locale=fr viewport=desktop
  const page = await open(t, 'fr', 'desktop');
  const edit = async (id) => {
    await page.evaluate((x) => window.Kiwi.handlers['kt-edit-member'](null, x), id);
    await page.waitForSelector('.kt-ed-modal [data-kt-form]', { visible: true, timeout: 10000 });
    await sleep(300);
  };
  await edit('m3');
  const opts = await page.$$eval('.kt-ed-modal [name="function"] option', (o) => o.map((x) => [x.value, x.textContent]));
  check(opts[opts.length - 1][0] === '__kt_other' && opts[opts.length - 1][1] === 'Autre…', 'la liste Fonction se termine par « Autre… »');
  check(opts.some(([v]) => v === 'Responsable vitrine'), 'un poste déjà créé par le commerce est dans la liste');
  check(await page.$eval('.kt-ed-modal [data-kt-joblabels-other="function"]', (b) => b.hidden), 'les champs du nouveau poste restent cachés tant qu\'on ne choisit pas « Autre… »');
  await page.select('.kt-ed-modal [name="function"]', '__kt_other');
  await sleep(200);
  check(await page.$eval('.kt-ed-modal [data-kt-joblabels-other="function"]', (b) => !b.hidden && b.getClientRects().length > 0), 'choisir « Autre… » ouvre les trois champs');
  check(await page.evaluate(() => document.activeElement && document.activeElement.name === 'fnOther'), 'le curseur est sur l\'intitulé');

  t.step('intitulé vide refusé');
  await page.click('.kt-ed-modal [data-action="kt-submit-member"]');
  await sleep(400);
  const empty = await page.evaluate(() => { const f = document.querySelector('.kt-ed-modal [name="fnOther"]'), e = document.querySelector('.kt-ed-modal [data-err-for="fnOther"]'); return { open: !!document.querySelector('.kt-ed-modal [data-kt-form]'), bad: f.getAttribute('aria-invalid'), focus: document.activeElement === f, msg: e && !e.hidden ? e.textContent : '', sel: document.querySelector('.kt-ed-modal [name="function"]').getAttribute('aria-invalid'), described: (f.getAttribute('aria-describedby') || '').includes(e.id) }; });
  check(empty.open && empty.bad === 'true' && empty.focus && empty.msg === 'À renseigner' && empty.described && empty.sel !== 'true', `sans intitulé, la fiche reste ouverte et c'est le champ « Nouveau poste » qui est signalé, avec le curseur (${JSON.stringify(empty)})`);

  t.step('saisie');
  await page.type('.kt-ed-modal [name="fnOther"]', 'Chef de rang terrasse');
  check(await page.$eval('.kt-ed-modal [name="fnOther"]', (x) => !x.hasAttribute('aria-invalid') && document.querySelector('.kt-ed-modal [data-err-for="fnOther"]').hidden), 'le signalement s\'efface dès la saisie');
  check(await page.$eval('.kt-ed-modal [data-kt-role-prev]', (x) => x.textContent).then((v) => /Chef de rang terrasse/.test(v)), 'l\'aperçu de la fiche suit la saisie');
  await page.type('.kt-ed-modal [name="fnOtherEN"]', 'Terrace head waiter');
  await page.type('.kt-ed-modal [name="fnOtherAR"]', 'رئيس النُّدُل في التراس');
  await page.click('.kt-ed-modal [data-action="kt-submit-member"]');
  await page.waitForFunction(() => !document.querySelector('.kt-ed-modal [data-kt-form]'), { timeout: 8000 });
  let saved = null;
  for (let i = 0; i < 40 && !saved; i++) { saved = (lastDoc?.members || []).find((m) => m.id === 'm3' && m.function === 'Chef de rang terrasse'); if (!saved) await sleep(200); }
  check(!!saved && saved.jobLabels.function.en === 'Terrace head waiter' && saved.jobLabels.function.ar === 'رئيس النُّدُل في التراس', 'le serveur reçoit le nouveau poste et ses deux noms sur le membre');

  t.step('le poste rejoint la liste');
  await edit('m2');
  const next = await page.$$eval('.kt-ed-modal [name="function"] option', (o) => o.map((x) => x.value));
  check(next.includes('Chef de rang terrasse') && next.indexOf('Chef de rang terrasse') < next.indexOf('__kt_other'), 'la fiche suivante le propose, avant « Autre… »');

  t.step('un intitulé Kiwi tapé à la main, un service créé');
  await page.select('.kt-ed-modal [name="function"]', '__kt_other');
  await page.type('.kt-ed-modal [name="fnOther"]', 'caissier');
  await sleep(150);
  const pre = await page.$eval('.kt-ed-modal [name="fnOtherAR"]', (x) => x.value);
  check(pre === 'أمين الصندوق', `taper « caissier » reprend le nom arabe de la liste Kiwi (« ${pre} »)`);
  await page.select('.kt-ed-modal [name="department"]', '__kt_other');
  await sleep(200);
  check(await page.$eval('.kt-ed-modal [data-kt-joblabels-other="department"]', (b) => !b.hidden) && await page.evaluate(() => document.activeElement && document.activeElement.name === 'deptOther'), 'Département a son « Autre… », curseur sur le nouveau service');
  /* Vide, il ne s'enregistre pas en silence : l'erreur est sous son champ. */
  await page.click('.kt-ed-modal [data-action="kt-submit-member"]'); await sleep(200);
  check(await page.$eval('.kt-ed-modal [name="deptOther"]', (i) => { const e = document.querySelector('.kt-ed-modal [data-err-for="deptOther"]'); return i.getAttribute('aria-invalid') === 'true' && e && !e.hidden && /Écrivez le nom du service/.test(e.textContent) && document.activeElement === i; }), 'Département « Autre… » vide : erreur sous le champ, le curseur y revient, rien ne part');
  await page.type('.kt-ed-modal [name="deptOther"]', 'Terrasse couverte');
  await page.type('.kt-ed-modal [name="deptOtherAR"]', 'التراس المسقوف');
  check(await page.$eval('.kt-ed-modal [data-kt-role-prev]', (x) => x.textContent).then((v) => /Terrasse couverte/.test(v)), 'l\'aperçu suit le nouveau service');
  await page.click('.kt-ed-modal [data-action="kt-submit-member"]');
  await page.waitForFunction(() => !document.querySelector('.kt-ed-modal [data-kt-form]'), { timeout: 8000 });
  let omar = null;
  for (let i = 0; i < 40 && !omar; i++) { omar = (lastDoc?.members || []).find((m) => m.id === 'm2' && m.department === 'Terrasse couverte'); if (!omar) await sleep(200); }
  check(!!omar && omar.function === 'Caissier' && !(omar.jobLabels && omar.jobLabels.function), 'enregistré comme le « Caissier » de la liste Kiwi, sans nom maison par-dessus');
  check(omar.jobLabels && omar.jobLabels.department && omar.jobLabels.department.ar === 'التراس المسقوف', 'le nouveau service part avec son nom arabe');
});

await h.close();
await S.finish();
