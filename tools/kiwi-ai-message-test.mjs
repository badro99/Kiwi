/* Kiwi AI · les messages WhatsApp : un seul texte relu en entier, le bon prénom pour chacun, et personne relancé deux fois.
 *
 *   node tools/kiwi-ai-message-test.mjs
 *
 * Le vrai écran, la vraie route d'écriture, sur les deux commerces fictifs. Aucune IA, aucun message envoyé. */
import assert from 'node:assert/strict';
import { openPreview } from './kiwi-ai/preview.mjs';
import { openShop } from '../functions/api/agent/_shop-data.js';
import { runTool } from '../assets/kiwi-ai/core/tools.mjs';
import { NOW } from './kiwi-ai/world.mjs';
import { waNumber } from '../assets/kiwi-ai/core/phone.mjs';

const V = await openPreview(), M = V.L.shops.atlas.merchant, N = V.L.shops.nour.merchant; let n = 0, bad = 0; const jobs = [], test = (name, fn) => jobs.push([name, fn]);
const ready = async (p) => p.evaluate(() => { window.__wa = []; window.open = (u) => { window.__wa.push(String(u)); return null; }; }), links = (p) => p.evaluate(() => window.__wa.map((u) => ({ to: new URL(u).pathname.slice(1), text: new URL(u).searchParams.get('text') })));
const card = (p) => p.in((root) => { const c = [...root.querySelectorAll('.wa')].pop(), ta = c.querySelector('textarea'); return { boxes: root.querySelectorAll('.wa').length, text: ta.value, hidden: ta.scrollHeight - ta.clientHeight, to: (c.querySelector('.to b') || {}).textContent, at: (c.querySelector('.to small') || {}).textContent, open: c.querySelector('.solid').textContent, rows: [...c.querySelectorAll('.row')].map((r) => [r.querySelector('b').textContent, (r.querySelector('small') || {}).textContent || '']), now: (c.querySelector('[aria-current] b') || {}).textContent }; });
const press = (p) => p.in((root) => [...root.querySelectorAll('.wa')].pop().querySelector('.solid').click()), sent = (merchant) => JSON.parse((V.L.shops.atlas.db || V.L.db).prepare('SELECT data FROM store_docs WHERE merchant = ? AND feature = ?').get(merchant, 'outreach')?.data || '{"sent":{}}').sent;
const wipe = () => (V.L.shops.atlas.db || V.L.db).prepare("DELETE FROM store_docs WHERE feature = 'outreach'").run();

test('douze clients, un seul texte : tout se lit, et chaque appui ouvre la conversation du suivant avec son prénom', async () => {
  wipe(); const p = await V.page(); await ready(p); await p.ask('écris un message aux clients qui ne viennent plus'); let c = await card(p);
  assert.equal(c.boxes, 1); assert.equal(c.at, '1 sur 12'); assert.ok(c.hidden <= 1, 'le texte dépasse de sa case'); const [a, b] = c.rows.map((r) => r[0]); assert.equal(c.now, a); assert.ok(c.text.includes(a.split(' ')[0]));
  await press(p); await p.settle(300); c = await card(p); assert.equal(c.now, b); assert.equal(c.at, '2 sur 12'); assert.ok(c.text.includes(b.split(' ')[0]) && !c.text.includes(a.split(' ')[0])); assert.equal(c.rows[0][1], 'WhatsApp ouvert');
  await press(p); await p.settle(300); const L = await links(p); assert.equal(L.length, 2); assert.ok(L[0].text.includes(a.split(' ')[0]) && L[1].text.includes(b.split(' ')[0])); assert.ok(L.every((x) => /^212\d{9}$/.test(x.to)), JSON.stringify(L.map((x) => x.to.length))); assert.notEqual(L[0].to, L[1].to); assert.deepEqual(p.errors, []); await p.close();
});
test('le patron change le texte : le changement suit pour tous, le prénom aussi', async () => {
  wipe(); const p = await V.page(); await ready(p); await p.ask('écris un message aux clients qui ne viennent plus'); const [a, b] = (await card(p)).rows.map((r) => r[0].split(' ')[0]);
  await p.in((root, app, t) => { const ta = root.querySelector('.wa textarea'); ta.value = t; ta.dispatchEvent(new Event('input', { bubbles: true })); ta.dispatchEvent(new Event('change', { bubbles: true })); }, `Salut ${a}, le couscous du vendredi revient. On vous garde une table ?`);
  await press(p); await p.settle(300); assert.equal((await card(p)).text, `Salut ${b}, le couscous du vendredi revient. On vous garde une table ?`);
  /* Un prénom enlevé ne revient pas, et un prénom caché dans un mot n'est pas touché. */
  await p.in((root, app, t) => { const ta = root.querySelector('.wa textarea'); ta.value = t; ta.dispatchEvent(new Event('input', { bubbles: true })); }, `Bonjour, ${b}ation à midi demain.`); await press(p); await p.settle(300); assert.equal((await card(p)).text, `Bonjour, ${b}ation à midi demain.`); assert.deepEqual(p.errors, []); await p.close();
});
test('un client déjà relancé n’est pas proposé deux fois, et la caisse le sait', async () => {
  wipe(); const p = await V.page(); await ready(p); await p.ask('écris un message aux clients qui ne viennent plus'); const who = (await card(p)).now; await press(p); await p.settle(900); const log = sent(M), keys = Object.keys(log); assert.equal(keys.length, 1); assert.match(keys[0], /^retention:[\w-]+:kiwiai$/); assert.ok(!JSON.stringify(log).includes(who.split(' ')[0]), 'un nom dans le journal');
  const look = async (args) => runTool(await openShop(V.L.env, M, { now: Date.now() > NOW ? Date.now() : NOW + 60000 }), 'message', { kind: 'win_back', ...args }, 'fr'), r = await look({}); assert.equal(r.facts.people, 11); assert.equal(r.facts.left_out_written_recently, 1); assert.ok(!r.facts.to.includes(who));
  const named = await look({ to: who }); assert.equal(named.facts.people, 1); assert.ok(named.facts.already_written_on, 'nommé par le patron, il passe, et on le dit'); await p.close();
});
test('tous déjà relancés : Kiwi le dit au lieu de recommencer', async () => {
  const shop = await openShop(V.L.env, M, { now: NOW }), { clients } = await import('../assets/kiwi-ai/core/people.mjs'), lost = (await clients(shop, { what: 'lost' }, 'fr')).card.rows; const db = V.L.shops.atlas.db || V.L.db; wipe();
  db.prepare("INSERT INTO store_docs(merchant, feature, data, rev, updated_ts) VALUES(?, 'outreach', ?, 1, ?)").run(M, JSON.stringify({ sent: Object.fromEntries(lost.map((c) => [`winback:${c.id}:offre`, NOW - 3 * 864e5])), offer: null }), NOW);
  const r = await runTool(await openShop(V.L.env, M, { now: NOW }), 'message', { kind: 'win_back' }, 'fr'); assert.equal(r.ask, 'already-written'); assert.equal(r.info ? r.info.people : r.people, 12); wipe();
});
test('la route : un client d’une autre boutique, un inconnu ou un nom bizarre n’entrent pas', async () => {
  const p = await V.page(), save = (body) => p.evaluate((b) => fetch('/api/agent/save', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then(async (r) => [r.status, (await r.json()).error || null]), body), other = (await (await openShop(V.L.env, N, { now: NOW })).clients())[0].id;
  assert.deepEqual(await save({ merchant: M, op: 'wrote', id: other }), [404, 'gone']); assert.deepEqual(await save({ merchant: M, op: 'wrote', id: 'inconnu-123' }), [404, 'gone']); assert.deepEqual(await save({ merchant: M, op: 'wrote', id: '__proto__' }), [400, 'id']); assert.deepEqual(sent(M), {}); await p.close();
});
test('les ardoises : le prénom et le montant de chacun, même après un changement', async () => {
  const p = await V.page({ shop: 'nour' }); await ready(p); await p.ask('écris un rappel à tous ceux qui me doivent de l’argent'); let c = await card(p); assert.equal(c.boxes, 1); assert.ok(c.rows.length >= 2); const [A, B] = c.rows; const cents = (t) => t.replace(/[^\d,]/g, '').replace(',', '.');
  assert.ok(c.text.includes(A[0].split(' ')[0]) && c.text.replace(/\s/g, '').includes(String(Number(cents(A[1])))));
  await p.in((root) => { const ta = root.querySelector('.wa textarea'); ta.value = ta.value + ' Merci !'; ta.dispatchEvent(new Event('input', { bubbles: true })); }); await press(p); await p.settle(300); c = await card(p); assert.ok(c.text.endsWith(' Merci !') && c.text.includes(B[0].split(' ')[0])); assert.ok(c.text.replace(/\s/g, '').includes(String(Number(cents(B[1]))))); assert.deepEqual(p.errors, []); await p.close();
});
test('en arabe, sur un petit téléphone, rien ne déborde', async () => {
  for (const o of [{ lang: 'ar' }, { view: 'small' }, { view: 'small', lang: 'ar' }]) { const p = await V.page(o); await ready(p); await p.ask('écris un message aux clients qui ne viennent plus'); const w = await p.in((root) => { const c = root.querySelector('.wa'), b = c.querySelector('.solid'); return { over: [...c.querySelectorAll('*')].some((e) => e.getBoundingClientRect().right > c.getBoundingClientRect().right + 1 || e.getBoundingClientRect().left < c.getBoundingClientRect().left - 1), tall: b.getBoundingClientRect().height }; }); assert.equal(w.over, false); assert.ok(w.tall < 52, 'le bouton passe à la ligne'); await p.close(); }
});
test('les numéros : comme on les écrit au Maroc, comme WhatsApp les ouvre', async () => {
  for (const t of ['06 61 23 45 67', '0661-23-45-67', '+212 661 23 45 67', '00212661234567', '212661234567', '+212 (0)6 61 23 45 67', '661234567', '06.61.23.45.67']) assert.equal(waNumber(t), '212661234567', t);
  assert.equal(waNumber('0522 30 40 50'), '212522304050'); assert.equal(waNumber('+33 6 12 34 56 78'), '33612345678'); assert.equal(waNumber('0033612345678'), '33612345678'); for (const t of ['', null, '12', '0661', 'appeler le soir', '06612345678901234']) assert.equal(waNumber(t), '', String(t));
});
for (const [name, fn] of jobs) { try { await fn(); n++; console.log('✓', name); } catch (e) { bad++; console.log('✗', name, '\n  ', e.stack.split('\n').slice(0, 4).join('\n   ')); } }
await V.stop(); console.log(`${n} bons, ${bad} mauvais`); process.exit(bad ? 1 : 0);
