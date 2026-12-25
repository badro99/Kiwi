/* Kiwi AI · une facture retrouvée après le dépôt, du doigt, dans un vrai navigateur.
 *
 *   node tools/kiwi-ai/late-bill-test.mjs
 *
 * On dépose octobre, on retrouve une facture d'octobre, on la photographie : sa TVA revient en novembre, une fois, et octobre ne
 * bouge plus. Les vraies routes sur une base en mémoire ; seul le modèle qui lit la photo est faux. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openPreview, SEEN } from './preview.mjs';
import * as MAIN from '../../assets/kiwi-ai/ui/words.mjs';

const V = await openPreview(), atlas = V.L.shops.atlas.merchant, nap = (ms) => new Promise((r) => setTimeout(r, ms)), doc = (f) => JSON.parse(V.L.db.prepare('SELECT data FROM store_docs WHERE merchant = ? AND feature = ?').get(atlas, f).data), clean = (s) => String(s || '').replace(/[\u202f\u00a0]/g, ' ').replace(/\s+/g, ' ').trim();
const dots = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'), shot = path.join(os.tmpdir(), `kiwi-late-bill-${process.pid}.png`); fs.writeFileSync(shot, dots);
const kit = (p) => {
  const text = async () => clean(await p.in((root) => (root.querySelector('.talk .it:last-child') || root).innerText));
  return { text,
    tap: async (label, sel = '.it:last-child button') => { const e = (await p.evaluateHandle(([l, s]) => [...document.querySelector('kiwi-ai').shadowRoot.querySelectorAll(s)].filter((x) => x.offsetWidth).find((x) => x.innerText.replace(/[\u202f\u00a0]/g, ' ').trim().startsWith(l)) || null, [label, sel])).asElement(); if (!e) throw new Error(`pas de « ${label} » : ${await text()}`); await e.evaluate((x) => x.scrollIntoView({ block: 'center' })); await nap(80); await e.click(); return e; },
    until: async (re, ms = 9000) => { const t0 = Date.now(); let t = ''; while (Date.now() - t0 < ms) { t = await text(); if (re.test(t)) return t; await nap(60); } throw new Error(`« ${re} » n'arrive pas : ${t.slice(0, 600)}`); } };
};
let n = 0, bad = 0; const test = async (name, fn) => { try { await fn(); n++; console.log('✓', name); } catch (e) { bad++; console.log('✗', name, '\n   ', String(e && e.stack).split('\n').slice(0, 5).join('\n    ').slice(0, 1400)); } };
/* Une facture d'eau et de soda d'octobre, 1 200 MAD dont 200 de TVA. */
const old = (number, more = {}) => [{ ...SEEN.boissons[0], number, date: '2026-10-14', total: 1200, net: 1000, vat: [{ rate: 20, amount: 200 }], ...more }];

try {
  const p = await V.page({ ai: 'all' }), k = kit(p); let marks = '';
  await test('« C’est déposé » garde la marque des factures d’octobre', async () => {
    await p.ask('ma TVA d’octobre'); await k.until(/octobre 2026/); assert.match(await k.text(), /Avant de déposer/); await k.tap('C’est déposé'); await k.until(/Déposé le \d/);
    /* Déposée, la fiche ne presse plus ; « Annuler » lui rend sa date et sa liste. */
    assert.doesNotMatch(await k.text(), /avant le 30 novembre|Avant de déposer/); assert.match(await k.text(), /TVA · octobre 2026 (?:check_circle )?Déposé/); await k.tap('Annuler'); await k.until(/Avant de déposer/); assert.match(await k.text(), /avant le 30 novembre/); assert.equal((doc('kiwiai').filed || {})['tva:2026-10'], undefined); await k.tap('C’est déposé'); await k.until(/Déposé le \d/); const f = doc('kiwiai').filed['tva:2026-10']; assert.ok(f, JSON.stringify(doc('kiwiai').filed)); assert.match(f.bills, /^(?:[0-9a-z]{4}){3,}$/); assert.ok(f.amount > 0); marks = JSON.stringify(f);
  });
  await test('« j’ai retrouvé une vieille facture d’octobre » : oui, en novembre, et l’appareil photo est au bout du doigt', async () => {
    await p.ask('j’ai retrouvé une vieille facture d’octobre, je peux la déduire ?'); const t = await k.until(/Oui\./); assert.match(t, /La déclaration d’octobre 2026 est déjà déposée : .*sa TVA comptera dans celle de novembre 2026\./); const wait = p.waitForFileChooser({ timeout: 5000 }); await k.tap('Photographier la facture'); const c = await wait; assert.ok(c, 'le choix de photo s’ouvre'); await c.cancel(); assert.deepEqual(p.errors, []);
  });
  await test('la photo : la fiche dit dans quelle déclaration sa TVA revient, et le bouton y mène', async () => {
    V.reads.push(old('FA-1014')); await p.photo(shot); const t = await k.text(); assert.match(t, /200 MAD de TVA à récupérer, avec votre prochaine déclaration \(novembre 2026\)/, t.slice(0, 700)); await k.tap('Enregistrer la dépense'); await k.until(/Enregistrée/); await k.tap('Ma TVA, novembre 2026'); await p.settle(); const v = await k.until(/novembre 2026/); assert.match(v, /Dont 200 MAD d’une facture plus ancienne, entrée après le dépôt de son mois\./, v.slice(0, 900)); assert.equal(JSON.stringify(doc('kiwiai').filed['tva:2026-10']), marks, 'octobre ne bouge pas');
    await p.ask('ma TVA d’octobre'); assert.doesNotMatch(await k.text(), /Vous avez déposé .* ce serait/, 'octobre dit toujours le montant déposé'); assert.deepEqual(p.errors, []);
  });
  await test('deux factures au même numéro : la seconde attend, et son vrai numéro la libère', async () => {
    V.reads.push(old('FA-1014', { date: '2026-11-20' })); await p.photo(shot); await k.tap('Enregistrer la dépense').catch(async () => { await k.tap('Enregistrer'); }); await k.until(/Enregistrée/); await p.ask('ma TVA de novembre'); const t = await k.until(/déjà comptée une fois/); assert.match(t, /porte le même numéro et le même montant/); const input = (await p.evaluateHandle(() => { const L = [...document.querySelector('kiwi-ai').shadowRoot.querySelectorAll('.it:last-child .fix')].find((x) => /même numéro/.test(x.innerText)); return L.querySelector('input'); })).asElement(); await input.evaluate((x) => x.scrollIntoView({ block: 'center' })); await input.click(); await p.keyboard.type('FA-1120');
    await (await input.evaluateHandle((x) => x.parentElement.querySelector('button'))).asElement().click(); for (let i = 0; i < 60 && !/FA-1120/.test(JSON.stringify(doc('expenses').list)); i++) await nap(100); await nap(600); const e = doc('expenses').list.filter((x) => /^kai_/.test(x.id) && !x.deleted && x.date === '2026-11-20')[0]; assert.match(e.note, /FA-1120/); await p.ask('ma TVA de novembre'); assert.doesNotMatch(await k.text(), /déjà comptée une fois/); assert.deepEqual(p.errors, []);
  });
  await test('le délai pour déduire : la règle, sa source, et la suite', async () => {
    await p.ask('jusqu’à quand je peux récupérer la TVA d’une facture ?'); const t = await k.until(/un an/); assert.match(t, /Photographier la facture/); assert.match(t, /Ma TVA/); const ar = await V.page({ ai: 'all', lang: 'ar' }), a = kit(ar); await ar.ask('نسيت فاتورة في تصريح شهر أكتوبر، هل يمكن خصمها الآن؟'); assert.match(await a.until(/نعم/), /نونبر 2026/); assert.match(await a.text(), /صوّر الفاتورة/);
    /* En arabe : « 5 000 » reste d'un bloc, une consigne se lit de droite à gauche, et « إلى متى » après une fiche ne redemande pas la fiche. */
    await ar.ask('ضريبة القيمة المضافة لشهر نونبر'); const raw = await ar.in((root) => root.querySelector('.talk .it:last-child').innerText); assert.match(raw, /5\u202f000 درهم/); assert.doesNotMatch(raw, /\d \d{3}(?!\d)/); const hint = await ar.in((root) => { const i = root.querySelector('.it:last-child .fixin input'), was = getComputedStyle(i).direction; i.value = '12'; const now = getComputedStyle(i).direction; i.value = ''; return [was, now, getComputedStyle(i).textAlign]; }); assert.deepEqual(hint, ['rtl', 'ltr', 'right']);
    await ar.ask('إلى متى يمكنني خصم ضريبة فاتورة قديمة؟'); assert.match(await a.until(/سنة/), /لا تضيع/); assert.deepEqual([...p.errors, ...ar.errors], []);
  });
  await test('chaque mot de l’écran est écrit une seule fois', async () => {
    const seen = new Map(), twice = []; for (const f of ['words-tax', 'words-files', 'words-scan', 'words-voice', 'words-owed', 'words-memory']) { const M = await import(`../../assets/kiwi-ai/ui/${f}.mjs`); for (const key of Object.keys(Object.values(M)[0])) { if (seen.has(key)) twice.push(`${key} (${seen.get(key)}, ${f})`); seen.set(key, f); } }
    /* words.mjs les réunit : une clé écrite là et ailleurs garderait la sienne. */
    const src = fs.readFileSync(new URL('../../assets/kiwi-ai/ui/words.mjs', import.meta.url), 'utf8'); for (const [key, f] of seen) if (new RegExp(`(?:^|[\\s,{])(?:'${key}'|${key}): \\[`, 'm').test(src)) twice.push(`${key} (${f}, words)`); assert.deepEqual(twice, []); assert.ok(Object.keys(MAIN.WORDS).length > seen.size);
  });
} finally { await V.stop(); fs.rmSync(shot, { force: true }); }
console.log(`${bad ? '✗' : '✓'} kiwi-ai · une facture retrouvée : ${n} parcours sur ${n + bad}`); if (bad) process.exitCode = 1;
