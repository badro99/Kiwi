/* Kiwi AI · la voix, dans un vrai navigateur, avec la vraie route et un micro dont le test règle le volume.
 * node tools/kiwi-ai-voice-test.mjs [morceau du nom] */
import assert from 'node:assert/strict'; import { fakeMic, openPreview } from './kiwi-ai/preview.mjs'; import { heard } from '../assets/kiwi-ai/core/read/heard.mjs';
const V = await openPreview(), nap = (ms) => new Promise((r) => setTimeout(r, ms)), tests = [], test = (n, f) => tests.push([n, f]); let id = 0;
const book = () => V.L.db.prepare("SELECT data FROM store_docs WHERE feature = 'accounting'").all().flatMap((r) => { const d = JSON.parse(r.data); return d.expenses || d.items || []; });
/* Une page neuve, un compte neuf, l'IA permise ou pas encore. */
async function open(o = {}, consent = 'all') {
  const account = 'voix' + ++id, p = await V.page({ account, ...o }); if (consent) await p.evaluate((k, v) => localStorage.setItem(k, v), 'kiwiAiCloud:' + account, consent); await fakeMic(p);
  const k = { p, mic: (f, ...a) => p.evaluate(f, ...a), tap: (sel) => p.in((root, app, s) => { const b = root.querySelector(s); if (!b) throw new Error('rien à toucher : ' + s); b.click(); }, sel), text: () => p.in((root) => root.querySelector('.k').innerText), tip: () => p.in((root) => (root.querySelector('.vtip, .vask') || { innerText: '' }).innerText), field: () => p.in((r, a) => a.input.value), live: () => p.evaluate(() => window.__mic.live()), asked: () => p.evaluate(() => window.__mic.asked), bar: () => p.in((root) => { const b = root.querySelector('.talkbar'); return b.hidden ? '' : b.classList.contains('busy') ? 'busy' : 'rec'; }), press: (re) => p.in((root, app, s) => { const b = [...root.querySelectorAll('button')].find((x) => new RegExp(s).test(x.innerText || x.ariaLabel) && x.offsetWidth); if (!b) throw new Error('pas de bouton ' + s); b.click(); }, re),
    until: async (f, what, ms = 9000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return; await nap(60); } assert.fail(`toujours pas : ${what} · barre « ${await k.bar()} » · « ${await k.tip()} »`); }, clean: async () => { assert.deepEqual(p.errors, []); assert.equal(await k.live(), 0, 'le micro est resté ouvert'); await p.close(); } };
  k.start = async () => { await k.tap('.mic'); await k.until(async () => (await k.bar()) === 'rec', 'l’écoute'); }; k.say = async (said, ms = 700) => { const n = V.ears.length; V.voices.length = 0; V.voices.push(said); await k.start(); await nap(ms); await k.tap('.talkbar .go'); return n; }; k.done = () => k.until(async () => (await k.bar()) === '', 'la fin de l’écoute'); return k;
}
test('la permission d’abord : le micro ne s’ouvre pas avant le oui, et le texte dit ce qui part', async () => {
  const k = await open({}, null); await k.tap('.mic'); await nap(250); assert.equal(await k.asked(), 0, 'pas de micro avant la permission'); assert.match(await k.tip(), /Votre voix part à une IA, Cloudflare Workers AI/); assert.match(await k.tip(), /ne garde pas l’enregistrement/); assert.match(await k.tip(), /Politique de confidentialité/);
  V.voices.push('combien hier ?'); const n = V.ears.length; await k.press('Autoriser l’IA'); await k.until(async () => (await k.bar()) === 'rec', 'l’écoute'); await nap(700); await k.tap('.talkbar .go'); await k.until(async () => /MAD/.test(await k.p.in((r) => (r.querySelector('.it .big') || { innerText: '' }).innerText)), 'la réponse'); assert.equal(V.ears.length, n + 1); assert.equal(await k.p.evaluate(() => localStorage.getItem([...Object.keys(localStorage)].find((x) => /^kiwiAiCloud:/.test(x)))), 'all'); await k.clean();
});
test('une phrase comprise part toute seule ; l’enregistrement est un vrai fichier, sans langue imposée', async () => {
  const k = await open(), n = await k.say('combien j’ai vendu hier ?'); await k.until(async () => /Combien j’ai vendu hier|combien j’ai vendu hier/.test(await k.text()) && /MAD/.test(await k.text()), 'la réponse'); const e = V.ears[n]; assert.ok(e.bytes.length > 1500, 'octets ' + e.bytes.length); assert.equal(e.bytes.subarray(0, 4).toString('hex'), '1a45dfa3', 'un fichier webm'); assert.equal(e.lang, undefined); assert.equal(await k.field(), ''); assert.equal(V.ears.length, n + 1); await k.p.settle(); await k.clean();
});
test('une phrase dont Kiwi n’est pas sûr attend dans la barre, sans IA', async () => {
  const k = await open(), sent = V.sent.length; await k.say('tu ferais quoi à ma place pour les fêtes'); await k.done(); assert.equal(await k.field(), 'tu ferais quoi à ma place pour les fêtes'); assert.match(await k.tip(), /Relisez, puis envoyez/); assert.equal(V.sent.length, sent, 'rien n’est parti à l’IA'); assert.equal(await k.p.in((r, a) => a.form.classList.contains('full')), true); await k.clean();
});
test('la voix s’ajoute à ce qui était déjà écrit', async () => {
  const k = await open(); await k.p.in((r, a) => { a.input.value = 'Pour le café :'; a.grow(); }); await k.say('combien hier ?'); await k.done(); assert.equal(await k.field(), 'Pour le café : combien hier ?'); await k.clean();
});
test('la phrase finie, l’écoute s’arrête seule ; tant qu’on parle, non', async () => {
  const k = await open(); V.voices.length = 0; V.voices.push('combien hier ?'); await k.start(); await nap(2900); assert.equal(await k.bar(), 'rec', 'on parle encore'); const n = V.ears.length; await k.mic(() => window.__mic.vol(0)); await nap(1200); assert.equal(await k.bar(), 'rec', 'une pause courte ne coupe pas'); await k.until(async () => V.ears.length === n + 1, 'l’envoi après le silence', 4000); await k.done(); await k.p.settle(); await k.clean();
});
test('un silence n’est jamais envoyé', async () => {
  const k = await open(); await k.mic(() => window.__mic.vol(0.0004)); const n = await k.say('merci'); await k.done(); assert.match(await k.tip(), /Je n’ai rien entendu/); assert.equal(V.ears.length, n); assert.equal(await k.field(), ''); await k.clean();
});
test('les phrases que le modèle invente dans le bruit sont jetées', async () => {
  for (const t of ['Sous-titres réalisés par la communauté d’Amara.org', 'Merci d’avoir regardé cette vidéo !', 'شكراً للمشاهدة.', 'اشتركوا في القناة', 'ترجمة نانسي قنقر', 'Thanks for watching!', '…', '', 'نعم نعم نعم نعم نعم', 'you']) assert.equal(heard(t), '', t);
  for (const t of ['Merci', 'شكرا', 'combien hier', 'شحال بعت البارح', 'youssef a vendu combien', '78', 'oui oui']) assert.equal(heard(t), t); const k = await open(); await k.say('شكراً للمشاهدة.'); await k.done(); assert.match(await k.tip(), /Je n’ai rien entendu/); assert.equal(await k.field(), ''); await k.clean();
});
test('la croix et Échap : rien ne part, le micro se ferme, Kiwi AI reste ouvert', async () => {
  const k = await open(), n = V.ears.length; await k.start(); await nap(500); await k.tap('.talkbar .ib'); await k.done(); assert.equal(await k.live(), 0); await k.start(); await nap(400); await k.p.keyboard.press('Escape'); await k.done(); await nap(300); assert.equal(V.ears.length, n); assert.equal(await k.p.evaluate(() => !!document.querySelector('kiwi-ai')), true); assert.equal(await k.tip(), ''); await k.clean();
});
test('annulé pendant que ça s’écrit : la réponse en retard ne fait rien', async () => {
  const k = await open(); await k.say({ wait: 900, say: 'combien hier ?' }); await k.until(async () => (await k.bar()) === 'busy', 'l’écriture'); await k.tap('.talkbar .ib'); await nap(1300); assert.equal(await k.field(), ''); assert.equal(await k.bar(), ''); assert.equal(await k.p.in((r) => r.querySelectorAll('.it').length), 0); await k.clean();
});
test('deux doigts sur le micro : une seule prise', async () => { const k = await open(); await k.p.in((r) => { const b = r.querySelector('.mic'); b.click(); b.click(); }); await k.until(async () => (await k.bar()) === 'rec', 'l’écoute'); assert.equal(await k.asked(), 1); await k.tap('.talkbar .ib'); await k.done(); await k.clean(); });
test('fermé pendant l’autorisation du téléphone : le micro se referme aussitôt', async () => {
  const k = await open(); await k.mic(() => { window.__mic.slow = 700; }); await k.tap('.mic'); await nap(150); await k.p.keyboard.press('Escape'); await nap(900); assert.equal(await k.live(), 0); assert.equal(await k.bar(), ''); await k.clean();
});
test('micro refusé, micro absent : une phrase claire', async () => {
  const k = await open(); await k.mic(() => { window.__mic.deny = 'NotAllowedError'; }); await k.tap('.mic'); await k.until(async () => /Le micro est bloqué/.test(await k.tip()), 'le refus'); await k.mic(() => { window.__mic.deny = 'NotFoundError'; }); await k.tap('.mic'); await k.until(async () => /Je ne trouve pas de micro/.test(await k.tip()), 'l’absence'); assert.equal(await k.bar(), ''); await k.clean();
});
test('limite du jour, panne, hors ligne : on le dit, et on peut écrire', async () => {
  const k = await open(), n = V.ears.length; V.voices.length = 0; V.voices.push({ status: 500 }, { status: 500 }); await k.start(); await nap(700); await k.tap('.talkbar .go'); await k.done(); assert.match(await k.tip(), /L’IA ne répond pas/); assert.deepEqual(V.ears.slice(n).map((e) => e.model.split('/').pop()), ['whisper-large-v3-turbo', 'whisper'], 'le modèle de secours a essayé'); assert.equal(Buffer.compare(V.ears[n].bytes, V.ears[n + 1].bytes), 0, 'le même enregistrement'); for (const e of V.ears.slice(n)) assert.deepEqual(e.opts, { gateway: { id: 'kiwi', cacheTtl: 0, collectLog: false } }, 'aucun journal ne garde la voix'); k.p.errors.length = 0;
  await k.p.setOfflineMode(true); await k.tap('.mic'); await k.until(async () => /Pas de connexion/.test(await k.tip()), 'hors ligne'); await k.p.setOfflineMode(false); assert.equal(await k.asked(), 1);
  await k.p.in((r, a) => { const f = window.fetch.bind(window); a.o.fetch = (u, i) => (String(u).includes('/ai/voice') ? Promise.resolve(new Response('{"error":"quota"}', { status: 429 })) : f(u, i)); }); await k.start(); await nap(600); await k.tap('.talkbar .go'); await k.done(); assert.match(await k.tip(), /limite du jour/); await k.p.ask('combien hier ?'); assert.match(await k.text(), /MAD/); await k.clean();
});
test('mode privé : Kiwi n’écoute pas, et le dit ; rouvrir l’IA repasse par le texte', async () => {
  const k = await open({}, 'off'); await k.tap('.mic'); await nap(250); assert.match(await k.tip(), /Je n’écoute pas/); assert.equal(await k.asked(), 0); await k.press('Activer l’IA'); await nap(250); assert.match(await k.tip(), /Votre voix part à une IA/); assert.equal(await k.asked(), 0); await k.press('Rester en mode privé'); await nap(150); assert.equal(await k.tip(), ''); await k.tap('.mic'); await nap(200); assert.match(await k.tip(), /Je n’écoute pas/); await k.press('^Fermer$'); assert.equal(await k.asked(), 0); await k.clean();
});
test('l’ancien oui ne parlait que des questions : la voix redemande', async () => { const k = await open({}, 'on'); await k.tap('.mic'); await nap(250); assert.match(await k.tip(), /Votre voix part à une IA/); assert.equal(await k.asked(), 0); await k.p.keyboard.press('Escape'); await nap(150); assert.equal(await k.tip(), ''); assert.equal(await k.p.evaluate(() => !!document.querySelector('kiwi-ai')), true); await k.clean(); });
test('« applique » dit à voix haute se relit : la voix n’enregistre rien toute seule', async () => {
  const k = await open(); await k.p.ask('mets le tajine poulet citron à 78'); const got = V.till.got.length; await k.say('applique'); await k.done(); await nap(400); assert.equal(await k.field(), 'applique'); assert.equal(V.till.got.length, got, 'rien n’est parti à la caisse'); await k.clean();
});
test('une dépense en darija : la fiche, et rien d’écrit avant le bouton', async () => {
  const k = await open({ lang: 'ar' }), was = book().length; await k.say('زيد مصروف ديال ميتين درهم ديال الضو'); await k.until(async () => (await k.p.in((r) => r.querySelectorAll('.card').length)) > 0, 'la fiche'); await k.p.settle(); assert.match(await k.text(), /200/); assert.equal(book().length, was); await k.clean();
});
test('l’écran passe derrière : l’écoute s’arrête et le dit', async () => {
  const k = await open(), n = V.ears.length; await k.start(); await nap(400); await k.p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await k.done(); assert.match(await k.tip(), /L’écoute s’est arrêtée/); assert.equal(V.ears.length, n); await k.clean();
});
test('un appel coupe le micro : ce qui était dit est gardé', async () => { const k = await open(); V.voices.length = 0; V.voices.push('combien hier ?'); const n = V.ears.length; await k.start(); await nap(700); await k.p.evaluate(() => { const t = window.__mic.tracks[0]; t.dispatchEvent(new Event('ended')); }); await k.until(async () => V.ears.length === n + 1, 'l’envoi'); await k.done(); await k.p.settle(); await k.clean(); });
test('fermer Kiwi AI pendant l’écoute ferme le micro', async () => { const k = await open(), n = V.ears.length; await k.start(); await nap(400); await k.p.evaluate(() => window.KiwiAI.close()); await nap(400); assert.equal(await k.live(), 0); assert.equal(V.ears.length, n); assert.deepEqual(k.p.errors, []); await k.p.close(); });

const only = process.argv[2], todo = tests.filter(([n]) => !only || n.includes(only)); let ok = 0; const bad = [];
const one = async () => { for (let t; (t = todo.shift());) { try { await t[1](); ok++; console.log('✓ ' + t[0]); } catch (e) { bad.push(t[0]); console.log('✗ ' + t[0] + '\n   ' + String(e.stack || e).split('\n').slice(0, 5).join('\n   ').slice(0, 700)); } } };
/* Un à la fois : la réserve de phrases est commune. */
try { await one(); } finally { await V.stop(); } console.log(bad.length ? `${bad.length} en échec sur ${ok + bad.length}` : `✓ kiwi-ai · la voix : ${ok} parcours sur ${ok}`); process.exit(bad.length ? 1 : 0);
