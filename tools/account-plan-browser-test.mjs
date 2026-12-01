#!/usr/bin/env node
/* Mon Kiwi › l'abonnement d'un vrai compte (assets/account-plan.js, Fable,
 * 30 nov. 2026). Vrai Chromium, vrais fichiers.
 *
 * Le compte réel voyait sa formule et rien d'autre ; la carte apparaissait
 * d'un coup ; « Changer de formule » ne disait pas ce que coûtait ou faisait
 * perdre un palier ; la barre latérale affichait « Café Atlas · Maarif » et
 * « 2 autres emplacements » dans un vrai compte avant le premier script.
 * Tenu ici :
 *   1 · la carte : montant convenu par mois, cycle, prochaine échéance, date
 *       de début, en FR, EN et AR (chiffres latins isolés dans l'arabe) ;
 *       annuel : le total de l'année ; essai : sa date de fin ; contrat non
 *       renseigné : une phrase qui le dit, aucune date inventée ;
 *   2 · tant que la configuration n'est pas là, un squelette occupé
 *       (aria-busy), remplacé SUR PLACE à son arrivée : le reste de la page
 *       n'est pas redessiné ;
 *   3 · Facturation : l'échéancier du contrat, la période en cours en tête,
 *       la prochaine échéance ; un état vide honnête sans contrat ;
 *   4 · « Changer de formule » : l'écart de prix avec la formule actuelle,
 *       ce qu'un palier ajoute et, pour un palier plus bas, ce qu'on perd ;
 *   5 · le vrai dashboard, vrai compte : ni la barre latérale ni la barre du
 *       haut ne montrent un commerce ou un patron de démo, et la page
 *       Mon profil montre le contrat reçu de /api/config. */
import assert from 'node:assert/strict';
import { randomInt } from 'node:crypto';
import { harness, realPage, sleep } from './surface-matrix-lib.mjs';

const h = await harness('account-plan');
const S = h.S;
const check = (yes, msg) => { assert.ok(yes, msg); console.log('  ✓ ' + msg); };

/* Une page minimale : les vrais account.js, account-plan.js et plan-catalog.js, un Kiwi.appPage qui écrit dans #app. */
const light = (q) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><base href="${h.base}/"><link rel="stylesheet" href="assets/tokens.css"></head>
<body><div id="keep" data-keep>gardé</div><div id="app"></div>
<script>
  const q = ${JSON.stringify(q)};
  window.KiwiEnv = { isReal: () => true };
  window.KiwiMe = { email: 'patron@example.test', name: 'TEST KIWI' };
  window.KiwiVenue = { getPlan: () => q.plan };
  window.KiwiI18n = { getLang: () => q.lang || 'fr' };
  window.KiwiConfig = q.loaded === false ? { loaded: false } : { loaded: true, plan: q.plan, contract: q.contract || null };
  if (q.lang === 'ar') { document.documentElement.dir = 'rtl'; document.documentElement.lang = 'ar'; }
  const handlers = {};
  window.Kiwi = { handlers, toast() {}, appPage: (id, { body, title }) => { document.getElementById('app').innerHTML = '<h1>' + (title || '') + '</h1>' + body; }, modal: () => ({ el: document.body, close() {} }) };
  window.fetch = async () => new Response('{}', { status: 404 });
</script>
<script src="assets/plan-catalog.js"></script>
<script src="assets/account-plan.js"></script>
<script src="assets/account.js"></script>
</body></html>`;
async function lightPage(t, q, handler = 'account-profile') {
  const ctx = await h.browser.createBrowserContext(); t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.setContent(light(q), { waitUntil: 'load' });
  await page.waitForFunction(() => window.Kiwi.handlers['account-profile']);
  await page.evaluate((x) => window.Kiwi.handlers[x](), handler);
  await page.waitForFunction(() => document.getElementById('app').textContent.length > 20);
  return { page, errors };
}
const cardText = (page) => page.$eval('[data-kap]', (el) => el.innerText.replace(/\s+/g, ' ').trim());
const LIST = { basic: 150, plus: 300, pro: 399, ultra: 1499 }, YEARLY_LIST = { basic: 99, plus: 249, pro: 349, ultra: null };
const MONTHLY = { kind: 'paid', cycle: 'monthly', cycleSet: true, start: '2026-09-01', end: '', trialStart: '', trialEnd: '', monthly: 280, yearly: null, negotiated: true, prices: LIST, renewsKind: 'renewal', renews: '2026-12-01', periods: [{ from: '2026-11-01', to: '2026-12-01' }, { from: '2026-10-01', to: '2026-11-01' }, { from: '2026-09-01', to: '2026-10-01' }] };

await S.run('la carte dit le contrat, en FR, EN et AR', async (t) => {
  const want = {
    fr: [/Kiwi Plus/, /280 MAD\/mois · tarif convenu/, /Mensuelle/, /Prochaine échéance\s*1 décembre 2026/, /Client depuis\s*1 septembre 2026/],
    en: [/Kiwi Plus/, /280 MAD\/mo/, /Monthly/, /Next renewal\s*1 December 2026/, /Customer since\s*1 September 2026/],
    ar: [/Kiwi Plus/, /280 درهم\/شهر/, /شهرية/, /الاستحقاق القادم/, /2026/],
  };
  for (const lang of ['fr', 'en', 'ar']) {
    t.step(lang);
    const { page, errors } = await lightPage(t, { plan: 'plus', contract: MONTHLY, lang });
    const text = await cardText(page);
    for (const re of want[lang]) check(re.test(text), `${lang} · ${re} (« ${text.slice(0, 140)} »)`);
    check(!/Facturé mensuellement · sans engagement|Billed monthly · no commitment/.test(text), `${lang} · plus de phrase fixe sur le cycle`);
    if (lang === 'ar') {
      const iso = await page.$$eval('[data-kap] bdi', (els) => els.map((e) => e.textContent));
      check(iso.length >= 3 && iso.every((x) => !/[٠-٩]/.test(x)), `ar · montants et dates en chiffres latins, chacun isolé (${iso.join(' | ')})`);
      const dirs = await page.$$eval('[data-kap] bdi', (els) => els.map((e) => getComputedStyle(e).direction));
      check(dirs.every((d) => d === 'rtl'), `ar · un montant ou une date en mots arabes se lit de droite à gauche (${dirs.join(',')})`);
    }
    check(!errors.length, `${lang} · aucune erreur de page`);
  }
});

await S.run('annuel, essai, contrat non renseigné', async (t) => {
  let r = await lightPage(t, { plan: 'plus', contract: { ...MONTHLY, cycle: 'annual', monthly: 249, yearly: 2988, negotiated: false, prices: YEARLY_LIST, renews: '2027-09-01', periods: [{ from: '2026-09-01', to: '2027-09-01' }] } });
  let text = await cardText(r.page);
  check(/249 MAD\/mois · payé à l’année, soit 2 988 MAD/.test(text) && /Annuelle/.test(text) && /1 septembre 2027/.test(text), `annuel : le mois, le total de l'année et l'échéance (« ${text} »)`);
  r = await lightPage(t, { plan: 'pro', contract: { kind: 'trial', cycle: 'monthly', cycleSet: false, start: '', end: '', trialStart: '2026-11-20', trialEnd: '2026-12-05', monthly: null, yearly: null, negotiated: false, prices: LIST, renewsKind: 'trial', renews: '2026-12-05', periods: [] } });
  text = await cardText(r.page);
  check(/Essai gratuit jusqu’au\s*5 décembre 2026/.test(text) && !/Prochaine échéance/.test(text) && /399 MAD\/mois/.test(text), `essai : sa date de fin, le tarif du palier (« ${text} »)`);
  r = await lightPage(t, { plan: 'plus', contract: { ...MONTHLY, end: '2026-12-15', renews: '2026-12-15', renewsKind: 'end' } });
  text = await cardText(r.page);
  check(/Fin du contrat\s*15 décembre 2026/.test(text) && !/Prochaine échéance/.test(text), `une fin de contrat posée se dit « Fin du contrat » (« ${text} »)`);
  r = await lightPage(t, { plan: 'basic', contract: null });
  text = await cardText(r.page);
  check(/150 MAD\/mois/.test(text) && /ne sont pas encore renseignés/.test(text) && !/échéance|depuis/i.test(text), `non renseigné : le tarif public et une phrase honnête, aucune date (« ${text} »)`);
});

await S.run('squelette, puis carte remplie sur place', async (t) => {
  const { page } = await lightPage(t, { plan: 'plus', loaded: false });
  const busy = await page.$eval('[data-kap]', (el) => ({ busy: el.getAttribute('aria-busy'), bars: el.querySelectorAll('.kap-sk').length, label: el.getAttribute('aria-label') }));
  check(busy.busy === 'true' && busy.bars === 3 && /Chargement/.test(busy.label), 'tant que la configuration manque : un squelette occupé, nommé');
  const before = await page.evaluate(() => { window.__h1 = document.querySelector('#app h1'); return document.querySelectorAll('[data-kap]').length; });
  await page.evaluate((c) => { window.KiwiConfig = { loaded: true, plan: 'plus', contract: c }; document.dispatchEvent(new CustomEvent('kiwi-config')); }, MONTHLY);
  await sleep(100);
  const after = await page.evaluate(() => ({ n: document.querySelectorAll('[data-kap]').length, busy: document.querySelector('[data-kap]').getAttribute('aria-busy'), sameTitle: window.__h1 === document.querySelector('#app h1'), text: document.querySelector('[data-kap]').innerText }));
  check(before === 1 && after.n === 1 && after.busy === null, 'la configuration arrive : la carte remplace le squelette, une seule carte');
  check(after.sameTitle && /280 MAD\/mois/.test(after.text), 'le reste de la page n\'est pas redessiné, la carte dit le contrat');
});

await S.run('Facturation : l\'échéancier du contrat', async (t) => {
  let r = await lightPage(t, { plan: 'plus', contract: MONTHLY }, 'account-billing');
  const sched = await r.page.$eval('[data-kap-sched]', (el) => ({ text: el.innerText.replace(/\s+/g, ' '), rows: [...el.querySelectorAll('tbody tr')].map((tr) => ({ cur: tr.classList.contains('is-current'), cells: [...tr.cells].map((c) => c.textContent.trim()) })) }));
  check(sched.rows.length === 3 && sched.rows[0].cur && /1 novembre 2026 → 30 novembre 2026/.test(sched.rows[0].cells[0]) && sched.rows[0].cells[1] === 'En cours' && sched.rows.every((x) => x.cells.length === 2), `la période en cours en tête, bornée au dernier jour, sans montant répété (${JSON.stringify(sched.rows[0])})`);
  check(/Montant 280 MAD\/mois · tarif convenu/.test(sched.text) && !/MAD/.test(sched.rows.map((x) => x.cells.join(' ')).join(' ')), `le montant d'aujourd'hui une fois, jamais prêté aux périodes passées (« ${sched.text.slice(0, 200)} »)`);
  check(await r.page.$$eval('[data-kap-sched] .kap-ask button', (b) => b.map((x) => x.dataset.action).join()) === 'account-help-phone,account-help-mail', 'une copie de facture se demande au support, par WhatsApp ou e-mail');
  check(sched.rows.slice(1).every((x) => x.cells[1].startsWith('Passée')) && /Prochaine échéance 1 décembre 2026/.test(sched.text), 'les périodes passées suivent, la prochaine échéance est dite');
  /* Chaque période passée a sa demande de facture, le message déjà rempli avec ses dates (Fable, 1 déc.). */
  const asks = await r.page.$$eval('[data-kap-sched] tbody tr', (trs) => trs.map((tr) => { const b = tr.querySelector('.kap-row-ask'); return b ? { action: b.dataset.action, arg: b.dataset.arg, label: b.getAttribute('aria-label'), text: b.textContent } : null; }));
  check(asks[0] === null && asks.slice(1).every((a) => a && a.action === 'account-help-mail' && a.text === 'Demander la facture') && /^Bonjour, pouvez-vous m’envoyer la facture Kiwi de la période 1 octobre 2026 → 31 octobre 2026 \? Merci\.$/.test(asks[1].arg) && /1 octobre 2026 → 31 octobre 2026/.test(asks[1].label), `chaque période passée : « Demander la facture », le message nomme la période (${JSON.stringify(asks[1])})`);
  check(/factures Kiwi vous sont envoyées/.test(sched.text) && !/Facture n°|payée|Payée/.test(sched.text), 'l\'écran dit que ce n\'est pas une liste de factures, rien n\'est marqué payé');
  r = await lightPage(t, { plan: 'plus', contract: null }, 'account-billing');
  const empty = await r.page.$eval('[data-kap-sched]', (el) => el.innerText);
  check(/Aucune période à afficher/.test(empty), 'sans contrat : un état vide qui dit pourquoi');
});

await S.run('« Changer de formule » : l\'écart avec la formule actuelle', async (t) => {
  const { page } = await lightPage(t, { plan: 'plus', contract: MONTHLY });
  const out = await page.evaluate(() => {
    const C = window.KiwiPlanCatalog.fr, h = (v) => String(v);
    const html = (id) => { const d = document.createElement('div'); d.innerHTML = window.KiwiAccountPlan.compare(C, 'plus', id, h, 'fr'); return d.textContent.replace(/\s+/g, ' ').trim(); };
    return { pro: html('pro'), ultra: html('ultra'), basic: html('basic'), same: html('plus'), ultimate: html('ultimate'), proFeats: C.tiers.pro.feats.length - 1, ultraFeats: C.tiers.ultra.feats.length - 1 };
  });
  check(out.pro.startsWith('+119 MAD/mois de plus') && out.pro.includes(out.proFeats + ' fonctions en plus'), `vers Pro : le prix en plus et ce qu'il ajoute (« ${out.pro} »)`);
  check(out.ultra.includes('+1 219 MAD/mois') && out.ultra.includes((out.proFeats + out.ultraFeats) + ' fonctions en plus'), `vers Ultra : les ajouts de Pro et d'Ultra (« ${out.ultra} »)`);
  check(out.basic.startsWith('130 MAD/mois de moins') && /Vous perdez : Catalogue par tailles et couleurs/.test(out.basic) && /et \d+ autres/.test(out.basic), `vers Basic : l'économie et ce qu'on perd, nommé (« ${out.basic} »)`);
  check(/^Votre tarif : 280 MAD\/mois\s*tarif convenu$/.test(out.same) && out.ultimate === '', `la formule actuelle dit le tarif convenu, rien sur le devis (« ${out.same} »)`);
  /* Annuel : chaque palier au prix annuel mensualisé, pas au tarif mensuel. */
  await page.evaluate((c) => { window.KiwiConfig = { loaded: true, plan: 'plus', contract: c }; }, { ...MONTHLY, cycle: 'annual', monthly: 249, yearly: 2988, negotiated: false, prices: YEARLY_LIST });
  const yr = await page.evaluate(() => { const C = window.KiwiPlanCatalog.fr, d = document.createElement('div'); d.innerHTML = window.KiwiAccountPlan.compare(C, 'plus', 'pro', String, 'fr'); const e = document.createElement('div'); e.innerHTML = window.KiwiAccountPlan.compare(C, 'plus', 'plus', String, 'fr'); return [d.textContent.replace(/\s+/g, ' '), e.textContent.replace(/\s+/g, ' ')]; });
  check(yr[0].startsWith('En annuel : 349 MAD/mois, soit 100 MAD de plus') && /payé à l’année, soit 2 988 MAD/.test(yr[1]), `annuel : la ligne dit la base (349 en annuel, pas 399 de la carte), et la formule actuelle dit le total de l'année (${JSON.stringify(yr)})`);
  const yu = await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = window.KiwiAccountPlan.compare(window.KiwiPlanCatalog.fr, 'plus', 'ultra', String, 'fr'); return d.textContent.replace(/\s+/g, ' '); });
  check(yu.startsWith('1 499 MAD/mois, sans formule annuelle, soit 1 250 MAD de plus'), `annuel vers Ultra : Ultra n'a pas d'annuel, et c'est dit (${yu})`);
  /* L'arabe groupe les milliers comme les cartes : « 1 219 », jamais « 1.219 ». */
  await page.evaluate((c) => { window.KiwiConfig = { loaded: true, plan: 'plus', contract: c }; }, MONTHLY);
  const ar = await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = window.KiwiAccountPlan.compare(window.KiwiPlanCatalog.ar, 'plus', 'ultra', String, 'ar'); return d.textContent.replace(/\s+/g, ' '); });
  check(/\+1 219 درهم/.test(ar) && !/1\.219/.test(ar), `ar : « +1 219 درهم », pas « 1.219 » (${ar})`);
  const gains = await page.evaluate(() => { const C = window.KiwiPlanCatalog.ar, f = (from, to) => { const d = document.createElement('div'); d.innerHTML = window.KiwiAccountPlan.compare(C, from, to, String, 'ar'); return d.textContent; }; return [f('basic', 'plus'), f('pro', 'ultra')]; });
  check(gains.every((g) => /\d+ ميزات إضافية/.test(g) || /ميزتان|ميزة إضافية واحدة|\d{2,} ميزة إضافية/.test(g)) && !gains.some((g) => /\b([3-9]|10) ميزة إضافية/.test(g)), `ar : le compte de fonctions s'accorde (« 7 ميزات », pas « 7 ميزة ») (${gains.join(' | ')})`);
});

const OWNER = String(randomInt(1000, 10000));
await S.run('vrai dashboard, vrai compte : aucun commerce de démo, le contrat affiché', async (t) => {
  const merchant = 'matrix-real';
  const routes = {
    'GET /api/me': { authenticated: true, onboarded: true, name: 'TEST KIWI', business: 'Matrix Boutique', type: 'boutique', stores: [{ merchant, name: 'Matrix Boutique', type: 'boutique' }] },
    'GET /api/config': { name: 'Matrix Boutique', type: 'boutique', plan: 'plus', planExplicit: true, features: {}, pins: [{ name: 'TEST KIWI', role: 'owner' }], contract: MONTHLY },
    'POST /api/pin/verify': (req) => ({ status: JSON.parse(req.postData()).pin === OWNER ? 200 : 401, body: { ok: true, staff: { id: 'st_owner', name: 'TEST KIWI', role: 'owner' }, merchant } }),
    'GET /api/store': { body: { rev: 0, data: null } },
  };
  const { ctx, page } = await realPage(h, 'fr', 'desktop', routes);
  t.defer(() => ctx.close()); t.watch(page);
  // coverage: surface=dashboard-account-plan locale=fr viewport=desktop
  const staticHtml = await (await fetch(h.base + '/dashboard.html')).text();
  const shell = await page.evaluate((html) => { const d = new DOMParser().parseFromString(html, 'text/html'); return { name: d.querySelector('[data-loc-name]').textContent.trim(), meta: d.querySelector('[data-loc-meta]').textContent.trim(), owner: d.querySelector('.merchant .n').textContent.trim() }; }, staticHtml);
  check(shell.name === '·' && shell.meta === '' && shell.owner === '·', `la page servie n'écrit aucun commerce ni patron de démo dans la barre latérale (${JSON.stringify(shell)})`);
  await page.goto(h.base + '/dashboard.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForSelector('[data-kiwi-lock] [data-kiwi-pin-input]', { timeout: 30000 });
  await sleep(600);
  await page.focus('[data-kiwi-lock] [data-kiwi-pin-input]');
  for (const d of OWNER) { await page.keyboard.press(d); await sleep(60); }
  await page.waitForFunction(() => { const l = document.querySelector('[data-kiwi-lock]'); return !l || l.classList.contains('is-unlocking') || getComputedStyle(l).display === 'none' || l.hidden; }, { timeout: 15000 });
  await sleep(2600);
  const chrome = await page.evaluate(() => ({
    loc: (document.querySelector('[data-loc-name]') || {}).textContent || '', meta: (document.querySelector('[data-loc-meta]') || {}).textContent || '',
    owner: [...document.querySelectorAll('.merchant .n')].map((e) => e.textContent.trim()),
  }));
  check(!/Café Atlas|Maarif|autres emplacements|Casa \/ Marrakech|Amira/.test(chrome.loc + chrome.meta + chrome.owner.join()), `après le chargement non plus (« ${chrome.loc} », « ${chrome.meta} », ${JSON.stringify(chrome.owner)})`);
  check(/Matrix Boutique/.test(chrome.loc) && chrome.owner.every((n) => n === 'TEST KIWI'), 'le vrai commerce et le vrai patron');
  await page.waitForFunction(() => window.Kiwi?.handlers?.['account-profile'] && window.KiwiAccountPlan, { timeout: 20000 });
  await page.evaluate(() => window.Kiwi.handlers['account-profile']());
  await page.waitForSelector('[data-kap]', { timeout: 15000 });
  const text = await page.$eval('[data-kap]', (el) => el.innerText.replace(/\s+/g, ' '));
  check(/280 MAD\/mois/.test(text) && /Prochaine échéance\s*1 décembre 2026/.test(text), `Mon profil montre le contrat reçu du serveur (« ${text.slice(0, 160)} »)`);
  /* Le sélecteur de formules (interactive/handlers.js) trouve la comparaison par Kiwi.accountPlan. */
  check(await page.evaluate(() => window.Kiwi.accountPlan === window.KiwiAccountPlan), 'Kiwi.accountPlan est posé sur le vrai Kiwi du tableau de bord');
  await page.evaluate(() => window.Kiwi.handlers['upgrade-pro']());
  await page.waitForSelector('.kup-diff', { timeout: 15000 });
  const diffs = await page.$$eval('.kup-diff', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
  check(diffs.length >= 2 && diffs.some((d) => /\+/.test(d)), `le sélecteur réel compare chaque formule à la formule actuelle (${JSON.stringify(diffs.slice(0, 2))})`);
});

await h.close();
await S.finish();
