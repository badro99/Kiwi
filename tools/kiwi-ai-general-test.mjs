/* Kiwi AI · réponses générales, garde-fou légal et aiguillage, avec un faux modèle.
 *
 *   node tools/kiwi-ai-general-test.mjs
 *
 * Vérifie ce qui part (aucun outil, aucun nom, aucune boutique, aucun chiffre passé), les phrases
 * retirées, le repli si rien ne reste, le modèle occupé, legal() dans les cinq écritures, tidy et settle. */
import assert from 'node:assert/strict';
import { localShops } from './kiwi-ai/shop-local.mjs';
import { NOW } from './kiwi-ai/world.mjs';
import { openShop } from '../functions/api/agent/_shop-data.js';
import { BRAIN, SPARE } from '../functions/api/agent/_brain.js';
import { GENERAL, general, legal } from '../functions/api/agent/_general.js';
import { ask, tidy, reading } from '../functions/api/agent/_reader.js';
import { settle } from '../assets/kiwi-ai/core/read/both.mjs';
import { onRequestPost } from '../functions/api/ai/chat.js';
import { makeMask } from '../functions/api/agent/_mask.js';
import { desk } from './kiwi-ai/desk.mjs';
import { words } from '../assets/kiwi-ai/core/known.mjs';
import { norm } from '../assets/kiwi-ai/core/read/norm.mjs';
import { tokens, ordinary } from '../assets/kiwi-ai/core/read/names.mjs';
import { fake } from './kiwi-ai/fake-ai.mjs';
import { makeSession, SESS_COOKIE } from '../functions/auth/_lib.js';

const L = await localShops(), S = await openShop(L.env, L.shops.atlas.merchant, { now: NOW }), W = (await words(S)).card;
const P = { clients: [...await S.clients(), ...await S.debtors()].map((c) => c.name), team: (await S.team()).members.map((m) => m.name) };
let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('✓', name); };
const leaks = (ai) => { const all = new Set([...P.clients, ...P.team].flatMap((x) => tokens(norm(x))).filter((w) => w.length > 2 && !ordinary(w))), out = new Set(tokens(norm(JSON.stringify(ai.sent.flatMap((p) => p.messages.filter((m) => m.role !== 'system')))))); return [...all].filter((w) => out.has(w)); };

await test('consigne générale : courte, sans tiret cadratin, règles présentes', async () => {
  const wc = GENERAL.trim().split(/\s+/).length; assert.ok(wc < 350, `trop longue : ${wc} mots`);
  assert.ok(!GENERAL.includes('\u2014'), 'aucun tiret cadratin');
  for (const re of [/80 words/i, /Darija/i, /hiding sales/i, /false bills/i, /undeclared work/i, /copying brands/i, /word LAW/, /ignore/i]) assert.match(GENERAL, re);
});

await test('ce qui part : ni outil, ni boutique, ni nom, ni téléphone, ni chiffres passés', async () => {
  const client = P.clients[2], mate = P.team[0];
  const history = [
    { role: 'user', text: `combien a vendu ${mate} hier ?` },
    { role: 'kiwi', text: `${mate} a fait **59 262 MAD** hier.`, calls: [{ name: 'sales', args: { seller: mate, period: 'yesterday' } }] },
    { role: 'user', text: `how do I thank ${client} on Instagram?` },
    { role: 'kiwi', text: `Post a story thanking ${client}.`, calls: [{ name: 'sales', args: { total: 12345 } }], general: true },
  ];
  const code = /\[C\d+\]/.exec(makeMask(P).question(`thank ${client} today`))[0], ai = fake({ text: `Post 2 Reels a week. Thank ${code} in a story.` }), ev = [];
  const r = await general({ people: P, lang: 'en', q: `how to grow Instagram with ${client} 0661 23 45 67?`, history, run: ai.run, emit: (e) => ev.push(e) });
  assert.equal(ai.sent.length, 1); const sent = ai.sent[0], raw = JSON.stringify(sent);
  assert.equal(sent.tools, undefined); assert.equal(sent.tool_choice, undefined);
  assert.equal(sent.max_tokens, 320); assert.equal(sent.stream, true); assert.equal(sent.chat_template_kwargs.thinking, false);
  assert.ok(!raw.includes(W.name), 'nom de boutique absent'); assert.ok(!/59 262|59262|12345|combien a vendu/.test(raw), 'chiffres et tours non généraux absents');
  assert.ok(raw.includes('Instagram') && raw.includes('Post a story'), 'tour général gardé');
  assert.deepEqual(leaks(ai), []); assert.ok(!/0661|23 45 67/.test(raw));
  assert.deepEqual(ev[0], { general: true }); assert.deepEqual(ev.at(-1), { done: { calls: [], turns: 1, general: true } });
  assert.ok(r.text.includes('Post 2 Reels a week.')); assert.ok(r.text.includes(client), 'nom restauré à l’écran');
});

await test('phrases retirées : argent, pourcentage et allégations sur la boutique', async () => {
  const ai = fake({ text: 'Post 2 Reels a week. Spend 5% of sales on ads. Budget 2,000 MAD per month. Un boost coûte 150 dh. Your sales are down this month. Take 15 minutes to reply. Reply within 24 hours. Vos ventes ont baissé. Posting Reels helps your sales grow. Ask your staff to smile. مبيعاتك انخفضت هذا الشهر. lbi3 dyalk ta7 had simana. Use 500 MAD locally.' });
  const ev = [], r = await general({ people: P, lang: 'en', q: 'I have 5 tables and 500 MAD for Instagram ads', run: ai.run, emit: (e) => ev.push(e) });
  assert.ok(r.text.includes('2 Reels')); assert.ok(r.text.includes('15 minutes')); assert.ok(r.text.includes('24 hours'));
  assert.ok(r.text.includes('helps your sales grow')); assert.ok(r.text.includes('Ask your staff to smile'));
  assert.ok(r.text.includes('500 MAD'), 'montant écrit par le patron accepté');
  for (const gone of [/5%/, /2,000 MAD/, /150 dh/, /sales are down/, /ventes ont baiss/, /مبيعاتك انخفضت/, /lbi3 dyalk ta7/]) assert.doesNotMatch(r.text, gone);
  assert.ok(r.dropped >= 7);
  // « 5 tables » sans unité monétaire n'autorise pas « 5% ».
  const noUnit = fake({ text: 'Spend 5% on ads. Post 3 photos.' });
  const r2 = await general({ people: P, lang: 'en', q: 'I have 5 tables', run: noUnit.run, emit: () => {} });
  assert.doesNotMatch(r2.text, /5%/); assert.match(r2.text, /3 photos/);
});

await test('« si vos ventes baissent » n’affirme rien, « vos ventes baissent » si', async () => {
  for (const [lang, keep, gone] of [['fr', 'Si vos ventes baissent, changez la vitrine.', 'Vos ventes baissent.'], ['en', 'If your sales are down, change the window.', 'Your sales are down.'], ['ar', 'إذا كانت مبيعاتك منخفضة فغير الواجهة.', 'مبيعاتك منخفضة هذا الشهر.'], ['az', 'Ila lbi3 dyalk ta7, beddel la vitrine.', 'Lbi3 dyalk ta7 had simana.']]) {
    const r = await general({ people: P, lang, q: 'idées vitrine', run: fake({ text: `${gone} ${keep}` }).run, emit: () => {} }); assert.equal(r.text.trim(), keep, lang);
  }
});

await test('une liste garde un point par ligne, même quand une phrase est retirée', async () => {
  const r = await general({ people: P, lang: 'en', q: 'bad review?', run: fake({ text: 'Stay calm.\n- Thank them.\n- Spend 5% of sales on ads.\n- Say sorry.\n\nThen follow up.' }).run, emit: () => {} });
  assert.equal(r.text.trim(), 'Stay calm.\n- Thank them.\n- Say sorry.\n\nThen follow up.');
});

await test('une reprise après coupure redit que c’est un conseil général', async () => {
  let n = 0; const ev = [], cut = async (model, p) => { n++; if (n > 1) return fake({ text: 'Smile first. Then listen.' }).run(model, p); const e = new Error('3040: capacity exceeded'); e.status = 429; throw e; };
  await general({ people: P, lang: 'en', q: 'angry client?', run: cut, emit: (e) => ev.push(e) }); assert.deepEqual(ev[0], { general: true }); assert.equal(ev.filter((e) => e.general).length, 1);
});

const { read: understood } = await desk(['atlas']);
await test('un savoir-faire n’ouvre ni une page de Kiwi ni les ventes, dans les cinq écritures', async () => {
  for (const q of ['how should i reply to a bad google review', 'how do i handle an angry customer', 'how to train a new waiter', 'how do i motivate my team', 'what should i do when a waiter is always late', 'comment répondre à un avis négatif sur google', 'comment motiver mon équipe', 'comment former un nouveau serveur', 'comment gérer un client en colère', 'que faire si un serveur arrive toujours en retard', 'كيف أدرب نادلا جديدا', 'كيف أحفز فريقي', 'كيف أتعامل مع زبون غاضب', 'كيفاش نعلم سرباي جديد', 'كيفاش نشجع الخدامة', 'كيفاش ننظم الصف وقت الغدا بلا صداع', 'kifach n3ellem serveur jdid', 'kifach nchej3 lkhddama', 'kifach njaweb 3la avis khayb f google']) { const U = understood('atlas', q); assert.equal(U.sure, false, q); assert.ok(!U.reply, `${q} → ${U.reply}`); }
  /* leurs sosies gardent leur réponse */
  for (const [q, name, what] of [['comment ajouter un serveur', 'how_to', 'employee'], ['how do i add a new waiter', 'how_to', 'employee'], ['كيف أضيف نادلا', 'how_to', 'employee'], ['kifach nzid serveur', 'how_to', 'employee'], ['comment gérer mon stock', 'how_to', 'stock'], ['how do i refund a customer', 'how_to', 'refund'], ['who owes me money', 'customers', 'debts'], ['combien je vends à midi', 'sales'], ['comment vendre plus', 'today_list'], ['how can i reduce my expenses', 'profit']]) { const U = understood('atlas', q), k = U.calls[0]; assert.ok(U.sure, q); assert.equal(k.name, name, q); if (what) assert.equal(k.args.topic || k.args.what, what, q); }
  for (const q of ['who won the match yesterday', 'raconte une blague', "j'ai mal à la tête", 'راسي كيضرني']) assert.equal(understood('atlas', q).reply, 'outside', q);
});

await test('réponse vide après filtrage : rien émis, retour { text: "" }', async () => {
  const ev = [], ai = fake({ text: 'Spend 5% of sales on ads. Your sales are down.' });
  const r = await general({ people: P, lang: 'en', q: 'Instagram ideas?', run: ai.run, emit: (e) => ev.push(e) });
  assert.equal(r.text, ''); assert.deepEqual(ev, []);
});

await test('modèle principal occupé : bascule une fois sur SPARE ; quota arrête', async () => {
  const ai = fake({ throw: 429, why: '3040: capacity exceeded' }, { text: 'Post 2 clear photos a week.' }), ev = [];
  const r = await general({ people: P, lang: 'en', q: 'Instagram tips?', run: ai.run, emit: (e) => ev.push(e) });
  assert.deepEqual(ai.models, [BRAIN, SPARE]); assert.equal(r.model, 'spare'); assert.match(r.text, /2 clear photos/);
  await assert.rejects(general({ people: P, lang: 'en', q: 'tips?', run: fake({ throw: 429, why: 'neuron quota' }).run }), /neuron quota/);
  await assert.rejects(general({ people: P, lang: 'en', q: 'tips?', run: fake({ throw: 400, why: 'bad input' }).run }), /bad input/);
});

await test('legal() dans les cinq écritures, et faux amis non légaux', async () => {
  const yes = [
    // FR
    'quel taux de TVA sur le café ?', 'combien je paie de CNSS pour un serveur ?', 'calculer le salaire net à partir du brut',
    "ai-je besoin d'une autorisation de terrasse ?", 'quelles mentions obligatoires sur une facture ?',
    "quelle amende en cas d'inspection d'hygiène ?", "c'est quoi le SMIG au Maroc ?", 'dois-je donner un contrat de travail ?',
    "comment déclarer l'impôt auto-entrepreneur ?", "quand passe l'ONSSA ?", 'le code du travail autorise le dimanche ?',
    // EN
    'what is the VAT rate on restaurant meals?', 'do I need a permit to open a café?', 'how do I handle a health inspection?',
    'what are the fines for not giving a receipt?', 'how much is the minimum wage in Morocco?', 'must I issue a tax invoice?',
    'what does labour law say about overtime?', 'when are income taxes due?', 'how do I register staff with CNSS?',
    'can I get a fine for missing ICE on an invoice?',
    // AR
    'ما هي نسبة الضريبة على القيمة المضافة؟', 'هل أحتاج إلى رخصة لفتح مقهى؟', 'كم هو الحد الأدنى للأجر في المغرب؟',
    'ما هي الغرامة في حالة عدم إعطاء فاتورة قانونية؟', 'كيف أسجل العمال في الضمان الاجتماعي؟', 'ماذا تقول مدونة الشغل عن الساعات الإضافية؟',
    'متى يأتي تفتيش أونسا؟', 'ما هي البيانات الإجبارية في الفاتورة؟', 'ما هي واجبات المقاول الذاتي الضريبية؟',
    // DJ
    'واش خاصني ندفع الضريبة على القهوة؟', 'شحال خاصني نخلص لاسنس على الخدام؟', 'خاصني رخصة باش نفتح التراس؟',
    'شحال السميك دابا فالمغرب؟', 'واش كاينة غرامة إلا ماعطيتش فاكتور قانوني؟', 'شنو هي تي في ا على الماكلة؟',
    'إيمتا كاتجي المراقبة ديال أونسا؟', 'واش خاصني ندير كونطرا مع الخدامين؟', 'الصالير كيفاش كيتحسب؟',
    // AZ
    'ch7al TVA 3la l9ahwa?', 'kifach nkhles CNSS dyal lkhdam?', 'wach khassni rokhsa bach nfte7 café?',
    'ch7al smig daba f lmaghrib?', 'wach kayna gharama ila ma3titch facture?', 'wach khassni ndir contrat m3a lkhdam?',
    "imta kayji l'onssa wla lmora9aba?", 'chno homa ldariba dyal mo9awil dati?', 'kifach n7seb salir net mn brut?',
    'wach khassni batanta?',
  ];
  const no = [
    'how do I get more followers on Instagram?', 'how to make a good iced coffee', 'is a simple one-page menu fine?',
    'fine dining plating ideas', 'comment nettoyer mon congélateur ?', 'best way to take a taxi',
    'how to network with local creators', 'comment montrer mon amour du métier ?', 'how to accept card payments',
    'tips to keep my kitchen clean and hygienic', 'how to decorate my terrace', 'comment saler les frites ?',
    'what amount of tips is polite', 'comment écrire un message pour rappeler une facture', 'how to design a nicer receipt',
    'ما هو وزن 500 غرام من القهوة', 'kifach n9ad menu rkhisa w zwina', 'ch7al mn photo n7et f simana f instagram',
    'كيفاش نجيب كليان جداد من تيك توك', 'comment ne pas rester loin du client', 'comment choisir un code wifi',
  ];
  for (const q of yes) assert.equal(legal(q), true, `devait être légal : ${q}`);
  for (const q of no) assert.equal(legal(q), false, `ne devait pas être légal : ${q}`);
});

await test('tidy, ask, reading et settle pour general et unclear', async () => {
  assert.deepEqual(tidy('{"tool":"general"}'), { general: true });
  assert.deepEqual(tidy('{"tool":"general","args":{"topic":"ig"}}'), { general: true });
  assert.deepEqual(tidy('{"tool":"unclear"}'), { unclear: true }); assert.deepEqual(tidy('{"tool":"law"}'), { law: true });
  assert.equal(tidy('pas du json'), null);

  const client = P.clients[2];
  const m = ask(S, W, 'and on TikTok?', null, 'how to grow Instagram?');
  assert.match(m[1].content, /PREVIOUS_GENERAL: how to grow Instagram\?/); assert.doesNotMatch(m[1].content, /PREVIOUS:/);
  const ai = fake({ text: '{"tool":"general"}' });
  const R = await reading({ shop: S, W, people: P, q: 'and on TikTok?', prevGeneral: `ideas with ${client} 0661 23 45 67`, run: (p) => ai.run(BRAIN, p) });
  assert.deepEqual(R, { general: true }); assert.deepEqual(leaks(ai), []); assert.ok(!/0661|23 45 67/.test(JSON.stringify(ai.sent)));

  const strong = { text: 'q', lang: 'fr', sure: true, like: 0.9, calls: [{ name: 'sales', args: { period: 'today' } }] };
  const weak = { text: 'q', lang: 'fr', sure: false, calls: [] };
  assert.equal(settle(strong, { general: true }, W).by, 'rules');
  assert.equal(settle(strong, { unclear: true }, W).by, 'rules');
  assert.deepEqual(settle(weak, { general: true }, W), { ...weak, sure: false, deep: true, by: 'ai' });
  assert.deepEqual(settle(weak, { unclear: true }, W), { ...weak, sure: false, unclear: true, by: 'ai' });
});

await test('route /api/ai/chat : général, repli vide, légal vers converse, unclear sans second appel', async () => {
  const KEY = 'banc-general-kiwi-ai-secret-01', shop = L.shops.atlas.merchant, sess = `${SESS_COOKIE}=${await makeSession('acc-atlas', KEY, 0, 'a'.repeat(32))}`;
  const askRoute = async (ai, body) => {
    const jobs = [], r = await onRequestPost({ env: { ...L.env, AUTH_SECRET: KEY, AI: { run: (m, p) => ai.run(m, p) } }, waitUntil: (p) => jobs.push(p), request: new Request('https://kiwi.test/api/ai/chat', { method: 'POST', headers: { 'content-type': 'application/json', cookie: sess }, body: JSON.stringify({ merchant: shop, lang: 'en', read: true, general: true, ...body }) }) });
    const t = await r.text(); await Promise.all(jobs); return t.split('\n\n').filter((x) => x.startsWith('data:')).map((x) => JSON.parse(x.slice(5)));
  };

  // Général normal : pas d'outil au second appel, historique chiffré exclu, PREVIOUS_GENERAL masqué au lecteur.
  const a1 = fake({ text: '{"tool":"general"}' }, { text: 'Post 2 short Reels each week.' });
  const e1 = await askRoute(a1, { q: 'and on TikTok?', history: [
    { role: 'user', text: 'sales yesterday?' },
    { role: 'kiwi', text: 'Sales were 59 262 MAD.', calls: [{ name: 'sales', args: { period: 'yesterday' } }] },
    { role: 'user', text: `Instagram tips with ${P.clients[2]}?` },
    { role: 'kiwi', text: 'Post 2 Reels a week.', calls: [], general: true },
  ] });
  assert.equal(a1.sent.length, 2); assert.match(JSON.stringify(a1.sent[0]), /PREVIOUS_GENERAL/); assert.equal(a1.sent[1].tools, undefined);
  assert.ok(!/59 262/.test(JSON.stringify(a1.sent[1]))); assert.deepEqual(e1.at(-1).done, { calls: [], turns: 1, general: true });

  // Réponse générale vidée : repli vers converse dans le même flux.
  const a2 = fake({ text: '{"tool":"general"}' }, { text: 'Spend 5% of sales on ads.' }, { text: 'Here is a shop-based answer.' });
  const e2 = await askRoute(a2, { q: 'how to promote my café?' });
  assert.equal(a2.sent.length, 3); assert.ok(Array.isArray(a2.sent[2].tools)); assert.ok(!e2.at(-1).done.general);
  assert.match(e2.map((e) => e.text || '').join(''), /shop-based answer/);

  // Légal : jamais général, part dans converse.
  const a3 = fake({ text: '{"tool":"general"}' }, { text: 'Checking VAT rules.' });
  const e3 = await askRoute(a3, { q: 'TVA sur le café ?' });
  assert.equal(a3.sent.length, 2); assert.ok(Array.isArray(a3.sent[1].tools)); assert.ok(!e3.at(-1).done.general);

  // Une question de loi sans un seul mot de loi : la lecture la reconnaît, sinon le modèle, et les règles vérifiées répondent.
  for (const steps of [[{ text: '{"tool":"law"}' }], [{ text: '{"tool":"general"}' }, { text: 'LAW' }]]) {
    const a = fake(...steps, { text: 'Kiwi does not have this rule.' }), e = await askRoute(a, { q: 'my cousin wants to wash dishes late at night, ok?' });
    assert.equal(a.sent.length, steps.length + 1); assert.ok(Array.isArray(a.sent.at(-1).tools)); assert.ok(!e.some((x) => x.general)); assert.ok(!e.some((x) => /LAW/.test(x.text || ''))); assert.match(e.map((x) => x.text || '').join(''), /does not have this rule/);
  }

  // L'app déjà installée ne sait pas signaler un conseil général : pour elle, rien ne change.
  const a5 = fake({ text: '{"tool":"general"}' }, { text: 'Checked in your books.' });
  const e5 = await askRoute(a5, { q: 'how to promote my café?', general: undefined });
  assert.deepEqual(e5[0], { read: { think: true } }); assert.ok(Array.isArray(a5.sent[1].tools)); assert.ok(!e5.at(-1).done.general);

  // Unclear : aucun second appel.
  const a4 = fake({ text: '{"tool":"unclear"}' });
  const e4 = await askRoute(a4, { q: 'give me the total' });
  assert.equal(a4.sent.length, 1); assert.deepEqual(e4[0], { read: { unclear: true } }); assert.deepEqual(e4.at(-1), { done: { calls: [], turns: 0 } });
});

console.log(`général : ${n} groupes, tout est juste`);
