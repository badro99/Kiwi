/* Kiwi AI · « Ce que je retiens » : tout se voit, tout s'efface, tout se remet, du doigt et dans un vrai navigateur.
 *
 *   node tools/kiwi-ai-memory-test.mjs
 *
 * Les vraies routes sur une base en mémoire : ce que la page efface a quitté le serveur. Aucune IA. */
import assert from 'node:assert/strict';
import { openPreview } from './kiwi-ai/preview.mjs';
import { openShop } from '../functions/api/agent/_shop-data.js';
import { runTool } from '../assets/kiwi-ai/core/tools.mjs';
import { near } from '../assets/kiwi-ai/core/memory.mjs';
import { understand } from '../assets/kiwi-ai/core/intent.mjs';
import { words } from '../assets/kiwi-ai/core/known.mjs';
import { NOW } from './kiwi-ai/world.mjs';

let n = 0, bad = 0; const test = async (name, fn) => { try { await fn(); n++; console.log('✓', name); } catch (e) { bad++; console.log('✗', name, '\n   ', String(e && e.stack).split('\n').slice(0, 5).join('\n    ').slice(0, 1400)); } };
const V = await openPreview(), atlas = V.L.shops.atlas.merchant, nap = (ms) => new Promise((r) => setTimeout(r, ms)), clean = (s) => String(s || '').replace(/[\u202f\u00a0\u2009]/g, ' ').replace(/\s+/g, ' ').trim();
const memo = () => { const r = V.L.db.prepare('SELECT data FROM store_docs WHERE merchant = ? AND feature = ?').get(atlas, 'kiwiai'); return r ? JSON.parse(r.data) : {}; };
/* Ce qu'un vrai doigt trouve : le bouton doit être visible, à l'écran, et rien ne doit le couvrir. */
const kit = (p) => {
  const text = async (sel = '.view') => clean(await p.in((root, app, s) => { const L = [...root.querySelectorAll(s)].filter((x) => x.offsetWidth); return L.length ? L[L.length - 1].innerText : ''; }, sel));
  const press = async (label, sel) => { const e = (await p.evaluateHandle(([l, s]) => [...document.querySelector('kiwi-ai').shadowRoot.querySelectorAll(s)].filter((x) => x.offsetWidth).find((x) => (x.getAttribute('aria-label') || x.innerText).replace(/[\u202f\u00a0]/g, ' ').trim().startsWith(l)) || null, [label, sel])).asElement(); if (!e) throw new Error(`pas de « ${label} » : ${(await text()).slice(0, 500)}`); await e.evaluate((x) => x.scrollIntoView({ block: 'center' })); await nap(260); await e.click(); await nap(200); };
  return { text, tap: press, until: async (re, sel, ms = 8000) => { const t0 = Date.now(); let t = ''; while (Date.now() - t0 < ms) { t = await text(sel); if (re.test(t)) return t; await nap(60); } throw new Error(`« ${re} » n'arrive pas : ${t.slice(0, 600)}`); }, gone: async (re, sel, ms = 8000) => { const t0 = Date.now(); let t = ''; while (Date.now() - t0 < ms) { t = await text(sel); if (!re.test(t)) return t; await nap(60); } throw new Error(`« ${re} » reste : ${t.slice(0, 600)}`); } };
};
const LAST = '.it:last-child', PAGE = '.memory', keep = async (p) => { await p.in((root) => [...root.querySelectorAll('.it:last-child button.solid')].pop().click()); await nap(700); };

try {
  const p = await V.page({}), k = kit(p);
  await test('le menu y mène, une page vide dit quoi faire, et « Ajouter une note » commence la phrase', async () => {
    await k.tap('Vos conversations', '.top button').catch(() => p.in((root, app) => app.menu(true))); await nap(500); await k.tap('Ce que je retiens', '.rail button'); const t = await k.until(/Vos conversations/, PAGE); assert.match(t, /Rien pour l’instant.*retiens que je ferme le vendredi/); assert.match(t, /Aucune conversation sur cet appareil/);
    await k.tap('Ajouter une note', PAGE + ' button'); assert.equal(await p.in((root, app) => app.input.value), 'Retiens que '); assert.equal(await p.in((root, app) => root.activeElement === app.input), true);
    await p.ask('Retiens que je ferme le vendredi après la prière et que Hicham a la clé'); assert.match(await k.text(LAST), /Elle accompagnera vos questions à l’IA, jamais en mode privé/); assert.deepEqual(memo().notes || [], [], 'rien sans son accord'); await keep(p);
    assert.equal(memo().notes[0].text, 'Je ferme le vendredi après la prière et que Hicham a la clé');
  });
  await test('la page montre notes, rappels et objectifs ; un doigt efface du serveur, un autre remet, avec sa date', async () => {
    await p.ask('rappelle-moi de payer le loyer demain'); await keep(p);
    await p.ask('mon objectif de janvier : 90 000 dh'); await keep(p);
    const was = memo(); assert.equal(was.reminders[0].text, 'Payer le loyer'); assert.equal(was.goals['2027-01'].amount, 90000);
    await p.in((root, app) => app.go('memory')); let t = await k.until(/Vos objectifs/, PAGE); assert.match(t, /Je ferme le vendredi.*Notée le \d/); assert.match(t, /Payer le loyer Vendredi 25 décembre/); assert.match(t, /90 000 MAD Janvier 2027/); assert.match(t, /1 conversation, sur cet appareil seulement/);
    await k.tap('Effacer : Je ferme le vendredi', PAGE + ' .bin'); await k.until(/Effacé Remettre/, PAGE); assert.deepEqual(memo().notes, []); assert.equal(await p.in((root) => root.activeElement && root.activeElement.className), 'undo', 'le doigt suivant peut remettre');
    await k.tap('Remettre', PAGE + ' .undo'); await k.gone(/Effacé/, PAGE); assert.deepEqual(memo().notes, was.notes, 'la même note, avec sa date');
    await k.tap('Effacer : 90 000 MAD', PAGE + ' .bin'); await k.until(/Effacé/, PAGE); assert.equal(memo().goals['2027-01'], undefined); await k.tap('Remettre', PAGE + ' .undo'); await k.gone(/Effacé/, PAGE); assert.equal(memo().goals['2027-01'].amount, 90000);
    await k.tap('Effacer : Payer le loyer', PAGE + ' .bin'); await k.until(/Effacé/, PAGE); assert.deepEqual(memo().reminders, []);
    /* Rouverte, la page ne montre plus la ligne effacée. */
    await p.in((root, app) => app.go('home')); await nap(300); await p.in((root, app) => app.go('memory')); await k.until(/Vos objectifs/, PAGE); await k.gone(/Payer le loyer|Effacé/, PAGE);
  });
  await test('« oublie que je ferme le vendredi » montre cette note-là, et une conversation gardée ne la répète pas', async () => {
    await p.ask('retiens que le chef est en congé en janvier'); await keep(p); assert.equal(memo().notes.length, 2);
    await p.ask('oublie que je ferme le vendredi'); let t = await k.text(LAST); assert.match(t, /Voici ce que j’avais noté là-dessus/); assert.match(t, /Je ferme le vendredi/); assert.doesNotMatch(t, /congé|90 000|statut/); assert.equal(memo().notes.length, 2, 'rien ne s’efface en parlant');
    await k.tap('Effacer : Je ferme', LAST + ' .bin'); await k.until(/Effacé/, LAST); assert.deepEqual(memo().notes.map((x) => x.text), ['Le chef est en congé en janvier']);
    await p.ask('mes notes'); t = await k.text(LAST); assert.match(t, /Vous avez 1 note\./); assert.match(t, /congé/); assert.doesNotMatch(t, /90 000|vendredi/);
    await p.ask('mes rappels'); assert.match(await k.text(LAST), /Aucun rappel pour l’instant.*rappelle-moi de payer le loyer demain/); assert.equal(await p.in((root) => root.querySelectorAll('.it:last-child .card').length), 0, 'pas de fiche vide');
    const kept = JSON.stringify(await p.evaluate(() => Object.entries(localStorage).filter(([key]) => /kiwiAi/i.test(key)))); assert.doesNotMatch(kept.replace(/"q":"[^"]*"/g, ''), /"type":"memory"/, 'la liste ne reste pas dans la conversation gardée');
    await p.ask('oublie ça'); assert.match(await k.text(LAST), /D’accord, on laisse/);
  });
  await test('le serveur dit non : la ligne reste, avec la raison', async () => {
    await p.in((root, app) => app.go('memory')); await k.until(/congé/, PAGE); await p.setRequestInterception(true); const no = (r) => (/agent\/save/.test(r.url()) ? r.respond({ status: 503, contentType: 'application/json', body: '{}' }) : r.continue()); p.on('request', no);
    await k.tap('Effacer : Le chef', PAGE + ' .bin'); const t = await k.until(/n’est pas passé/, PAGE); assert.match(t, /Le chef est en congé/); assert.equal(memo().notes.length, 1); p.off('request', no); await p.setRequestInterception(false); p.errors.splice(0);
    await k.tap('Effacer : Le chef', PAGE + ' .bin'); await k.until(/Effacé/, PAGE); assert.deepEqual(memo().notes, []);
  });
  await test('les conversations de l’appareil s’effacent en deux doigts, jamais en un', async () => {
    await k.tap('Tout effacer', PAGE + ' button'); await k.until(/Effacer pour de bon/, PAGE); assert.ok(await p.in((root, app) => app.shelf.list().length) > 0); await k.tap('Non', PAGE + ' button'); await k.until(/Tout effacer/, PAGE); assert.ok(await p.in((root, app) => app.shelf.list().length) > 0);
    await k.tap('Tout effacer', PAGE + ' button'); await k.tap('Oui', PAGE + ' button'); await k.until(/Aucune conversation/, PAGE); assert.equal(await p.in((root, app) => app.shelf.list().length), 0); assert.doesNotMatch(JSON.stringify(await p.evaluate(() => Object.values(localStorage))), /vendredi/);
    await p.ask('combien hier ?'); assert.equal(await p.in((root) => root.querySelectorAll('.it').length), 1, 'une conversation neuve');
  });
  assert.deepEqual(p.errors, []); await p.close();

  await test('un numéro CNSS se voit sur la fiche et ne part jamais avec les faits', async () => {
    const shop = await openShop(V.L.env, atlas, { now: NOW }), who = (await shop.team()).members[0]; shop.memo = async () => ({ notes: [{ id: 'aaa', text: 'le code de l’alarme change en mars', at: 1 }], people: { [who.id]: { cnss: '123456789', family: 2 } }, tax: { regime: 'ae', at: 5 } });
    const r = await runTool(shop, 'memory', {}, 'fr'); assert.equal(r.card.people[0].cnss, '123456789'); assert.equal(r.card.people[0].name, who.name); assert.doesNotMatch(JSON.stringify(r.facts), /123456789/); assert.deepEqual(r.facts.payslip_details_for, [who.name]); assert.equal(r.facts.tax_answers, 1);
  });
  await test('le gérant n’a ni la page ni la réponse', async () => {
    const W2 = await openPreview({ owner: false }); try { const q = await W2.page({}), t = await q.in((root) => ({ page: [...root.querySelectorAll('.rail [data-v="memory"]')].some((x) => getComputedStyle(x).display !== 'none') })); assert.equal(t.page, false); await q.ask('qu’est-ce que tu retiens de moi ?'); assert.match(clean(await q.in((root) => root.querySelector('.it:last-child').innerText)), /réservés au propriétaire/); } finally { await W2.stop(); }
  });
  await test('cinq langues, et ce qui y ressemble sans l’être', async () => {
    const W = (await words(await openShop(V.L.env, atlas, { now: NOW }))).card, read = (q) => { const u = understand(q, W, null), c = u.calls[0]; return u.sure ? (u.reply ? '«' + u.reply + '»' : c ? [c.name, c.args.kind || c.args.topic || '', c.args.about || c.args.text || ''].join(':') : '') : '?'; };
    for (const [q, want] of [
      ['qu’est-ce que tu retiens de moi ?', 'memory::'], ['que sais-tu de moi ?', 'memory::'], ['what do you remember about me?', 'memory::'], ['ماذا تتذكر عني؟', 'memory::'], ['شنو عاقل عليا؟', 'memory::'], ['chno 3a9el 3liya?', 'memory::'], ['montre mes notes', 'memory:note:'], ['my reminders', 'memory:reminder:'], ['oublie tout', 'memory::'],
      ['oublie que je ferme le vendredi', 'memory::je ferme le vendredi'], ['forget that I close on Fridays', 'memory::I close on Fridays'], ['انس أنني أغلق يوم الجمعة', 'memory::أغلق يوم الجمعة'], ['nsa belli kansed nhar jem3a', 'memory::kansed nhar jem3a'], ['arrête de me rappeler de commander le café', 'memory::commander le café'], ['supprime mon objectif de janvier', 'memory:goal:'],
      ['n’oublie pas de payer le loyer demain', 'change:reminder:Payer le loyer'], ['don’t forget to order coffee tomorrow', 'change:reminder:Order coffee'], ['لا تنس أن تذكرني بالكراء غدا', 'change:reminder:الكراء'], ['ما تنساش تفكرني نخلص الكرا غدا', 'change:reminder:نخلص الكرا'], ['n’oublie pas que je ferme le vendredi', 'change:note:Je ferme le vendredi'], ['don’t forget that I close on Fridays', 'change:note:I close on Fridays'], ['9eyed belli kansed nhar jem3a', 'change:note:Kansed nhar jem3a'], ['سجل أن المورد يأتي يوم الثلاثاء', 'change:note:المورد يأتي يوم الثلاثاء'],
      ['qu’est-ce que tu sais faire ?', '«who»'], ['laisse tomber', '«dropped»'], ['never mind', '«dropped»'], ['efface la dépense de 200 dh', 'how_to:drop_expense:'], ['امسح مصروف 200 درهم', 'how_to:drop_expense:'], ['retire 2 cafés du stock', 'how_to:count_stock:'], ['faire l’inventaire', 'how_to:count_stock:'], ['j’ai jeté 3 tajines', 'how_to:count_stock:'], ['combien de tables sont ouvertes ?', 'how_to:tables:'],
      ['tu te souviens de mes ventes de novembre ?', 'sales::'], ['j’ai oublié une facture dans ma TVA d’octobre', 'taxes::'], ['supprime le tajine', 'change:hide:'], ['laisse-moi voir les ventes d’hier', 'sales::'],
    ]) assert.equal(read(q), want, q);
    assert.deepEqual(near('le vendredi', [{ id: 1, text: 'Je ferme le vendredi' }, { id: 2, text: 'Hicham a la clé' }]).map((x) => x.id), [1]); assert.deepEqual(near('الجمعة', [{ id: 1, text: 'أغلق يوم الجمعة' }]).map((x) => x.id), [1]); assert.deepEqual(near('que le les', [{ id: 1, text: 'le café' }]), []);
  });
} finally { await V.stop(); }
console.log(`${bad ? '✗' : '✓'} kiwi-ai · ce que je retiens : ${n} parcours sur ${n + bad}`); if (bad) process.exitCode = 1;
