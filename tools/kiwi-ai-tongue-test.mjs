/* Kiwi AI · une réponse, une langue. Écrire en anglais dans l'app en français donnait la phrase en anglais, puis la fiche, les
 * boutons et la permission en français : « il répond en deux langues ». Tout ce qui répond suit la langue de la question ;
 * le reste de l'écran garde la sienne.
 *
 *   node tools/kiwi-ai-tongue-test.mjs [mot…]                                KIWI_SHOTS=<dossier> : une photo de chaque cas */
import assert from 'node:assert/strict';
import path from 'node:path';
import { openPreview } from './kiwi-ai/preview.mjs';

const P = await openPreview(), only = process.argv.slice(2), tests = [], test = (name, fn) => tests.push([name, fn]), SHOTS = process.env.KIWI_SHOTS;
/* Des mots qui ne s'écrivent que dans une langue. Les noms de la carte (« Tajine poulet citron ») n'en sont pas. */
const OF = {
  fr: /(?<![a-zà-ÿ])(?:vos|votre|vous|ventes|dépenses|reste|marchandise|loyer|salaires|calculé|d’après|jusqu’ici|du \d|pourquoi|plutôt|autoriser|réponse|réessayer|je|sans|avec|impôt|décembre|janvier|novembre|par jour|équipe|arrêté)(?![a-zà-ÿ])/i,
  en: /(?<![a-z])(?:your|you|sales|costs?|left|goods|rent|salaries|based on|so far|from \d|why|allow|answer|retry|without|with|tax|december|january|november|a day|team|stopped)(?![a-z])/i, ar: /[\u0621-\u064a]{2,}/,
};
const last = (p) => p.in((root) => { const b = root.querySelector('.talk .it:last-child'); return { all: b.innerText.replace(/[\u202f\u00a0]/g, ' '), said: (b.querySelector('.say') || {}).innerText || '', card: [...b.querySelectorAll('.card')].map((c) => c.innerText).join('\n'), src: [...b.querySelectorAll('.src')].map((c) => c.innerText).join('\n'), next: [...b.querySelectorAll('.next button')].map((c) => c.innerText), dir: getComputedStyle(b).direction, k: getComputedStyle(root.querySelector('.k')).direction, lang: b.closest('[lang]').lang, font: getComputedStyle(b).fontFamily, flip: [...b.querySelectorAll('.flip')].map((e) => getComputedStyle(e).transform) }; });
const speaks = (t, lang, what, sure = true) => { if (sure) assert.match(t, OF[lang], `${what} : en ${lang}\n${t}`); for (const o of Object.keys(OF)) if (o !== lang) { const m = OF[o].exec(t); assert.ok(!m, `${what} : « ${m && m[0]} » n'est pas en ${lang}\n${t}`); } };
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + '.png') }); }, tap = (p, i) => p.in((root, app, n) => { [...root.querySelectorAll('.talk .it:last-child .next button')][n].click(); }, i);

/* [l'app, la question, la langue attendue] */
const CASES = [['fr', 'am I losing money this month at this rate?', 'en'], ['fr', 'how much did I sell this month?', 'en'], ['ar', 'am I losing money this month?', 'en'], ['ar', 'combien j’ai vendu ce mois ?', 'fr'], ['en', 'est-ce que je perds de l’argent ce mois-ci ?', 'fr'], ['en', 'واش كنخسر هاد الشهر؟', 'ar'], ['fr', 'هل أخسر المال هذا الشهر؟', 'ar'], ['fr', 'est-ce que je perds de l’argent ce mois-ci ?', 'fr']];
for (const [app, q, want] of CASES) test(`app en ${app}, question en ${want} : ${q}`, async () => {
  const p = await P.page({ lang: app }); await p.ask(q); const r = await last(p); await shot(p, `${app}-${want}-${CASES.findIndex((c) => c[1] === q)}`);
  for (const k of ['said', 'card', 'src']) speaks(r[k], want, k, k !== 'src'); assert.ok(r.next.length, 'des suites'); speaks(r.next.join(' · '), want, 'les suites', false); assert.equal(r.dir, want === 'ar' ? 'rtl' : 'ltr', 'le sens de lecture'); assert.equal(r.k, app === 'ar' ? 'rtl' : 'ltr', 'l’écran garde le sien'); assert.equal(r.lang, want);
  if (want === 'ar') assert.match(r.font, /^"?IBM Plex Sans Arabic/); else assert.match(r.font, /^"?Inter Tight/); assert.ok(r.flip.every((t) => (want === 'ar' ? /^matrix\(-1/.test(t) : t === 'none')), 'les flèches : ' + r.flip);
  /* Toucher une suite continue dans la même langue ; le menu et la boîte n'ont pas bougé. */
  await tap(p, 0); await p.settle(); const s = await last(p); speaks(s.said, want, 'après une suite'); if (s.card) speaks(s.card, want, 'sa fiche');
  assert.deepEqual(p.errors, []); await p.close();
});
test('la permission et la réponse sans IA suivent la question', async () => {
  const p = await P.page({ lang: 'fr' }); await p.ask('what would you do in my place for the holidays?', false); await p.waitForFunction(() => document.querySelector('kiwi-ai').shadowRoot.querySelector('.agree'), { timeout: 15000 }); const a = await last(p); await shot(p, 'fr-en-permission'); speaks(a.card, 'en', 'la permission');
  await p.in((root) => { [...root.querySelectorAll('.agree .acts button')].pop().click(); }); await p.settle(); const b = await last(p); await shot(p, 'fr-en-alone'); speaks(b.said, 'en', 'sans IA'); speaks(b.next.join(' · '), 'en', 'ses propositions', false); assert.deepEqual(p.errors, []); await p.close();
});
test('la réponse de l’IA et une panne aussi', async () => {
  const p = await P.page({ lang: 'fr', ai: 'on' }); await p.ask('panne : what would you do in my place for the holidays?'); const a = await last(p); speaks(a.all, 'en', 'la panne'); await p.close();
});
test('pendant que Kiwi cherche, l’étape est déjà dans la bonne langue', async () => {
  const p = await P.page({ lang: 'fr' }); const seen = await p.in((root, app) => new Promise((ok) => { const out = new Set(), t0 = performance.now(); app.asker.ask('how much did I make this month?'); const look = () => { const s = root.querySelector('.talk .it:last-child .step'); if (s && s.innerText.trim()) out.add(s.innerText.trim()); if (performance.now() - t0 < 1500) requestAnimationFrame(look); else ok([...out]); }; look(); })); assert.ok(seen.length, 'une étape'); for (const s of seen) assert.ok(!/[éèàêç]|vos|je /i.test(s), s); await p.close();
});
test('une conversation rouverte garde la langue de chaque réponse', async () => {
  const p = await P.page({ lang: 'fr' }); await p.ask('am I losing money this month?'); await p.ask('combien j’ai vendu hier ?'); await p.in((root, app) => { app.asker.stop(); app.mem.talk = null; app.go('home'); app.drawPast(); }); await p.settle(400); await p.in((root) => { root.querySelector('.past button').click(); }); await p.settle(700);
  const L = await p.in((root) => [...root.querySelectorAll('.talk .it')].map((b) => [...b.querySelectorAll('.card')].map((c) => c.innerText).join('\n'))); assert.equal(L.length, 2); speaks(L[0], 'en', 'la première'); speaks(L[1], 'fr', 'la deuxième'); await p.close();
});

let bad = 0, n = 0; const todo = tests.filter(([name]) => !only.length || only.some((w) => name.includes(w))), one = async () => { for (let t; (t = todo.shift());) try { await t[1](); n++; if (process.env.KIWI_SAY) console.log('✓', t[0]); } catch (e) { bad++; console.log('✗', t[0], '\n   ', String(e.message || e).slice(0, 700)); } };
try { await Promise.all([one(), one(), one()]); } finally { await P.stop(); }
console.log(`${bad ? '✗' : '✓'} kiwi-ai · une réponse, une langue : ${n} sur ${n + bad}`); process.exit(bad ? 1 : 0);
