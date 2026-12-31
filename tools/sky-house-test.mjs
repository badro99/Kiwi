/* Under the living sky, what answers, keeps or refuses is called Kiwi: « Le serveur n’a pas répondu » is the waiter, in a restaurant.
   The sentences are read from the shipped files themselves, so a new one that slips through is seen here. */
import assert from 'node:assert/strict'; import fs from 'node:fs'; import vm from 'node:vm'; import test from 'node:test';

const src = fs.readFileSync(new URL('../assets/sky/words.js', import.meta.url), 'utf8');
function words(lang) { const g = { document: { documentElement: { lang }, addEventListener() {} }, Intl, Map, Object, Array, Date, RegExp, String }; g.window = g; vm.runInNewContext(src, g); return g.KiwiSkyWords; }
const FILES = ['assets/stock/strings.js', 'assets/notifications-feed.js', 'assets/past-sales.js', 'assets/dashboard-pwa.js', 'assets/briefing.js', 'assets/sale-sheet.js', 'assets/menu-catalog/state.js', 'assets/pages-pro/boutique-promos-returns.js', 'assets/stock/alerts.js'];
/* every quoted sentence of those files that names the machine */
const quoted = (re) => FILES.flatMap((f) => [...fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8').matchAll(/'((?:[^'\\\n]|\\.){8,260})'|"((?:[^"\\\n]|\\.){8,260})"/g)].map((m) => (m[1] || m[2]).replace(/\\(['"])/g, '$1')).filter((t) => re.test(t) && /\s/.test(t)));

test('no shipped sentence says « serveur » for the machine', () => {
  const say = words('fr'), L = quoted(/[Ll]e serveur (?:n[’']a|a refusé|ne répond|les a)|(?:par|sur|côté) (?:le )?serveur|serveur (?:Kiwi|injoignable)|[Hh]istorique serveur|registre serveur|[Ee]nvoi au serveur|envoie au serveur/);
  assert.ok(L.length >= 10, `${L.length} sentences read`); const left = L.map((t) => say(t)).filter((t) => /serveur/i.test(t)); assert.deepEqual(left, []);
  assert.equal(say('Le serveur n’a pas répondu. Réessayez dans un instant.'), 'Kiwi n’a pas répondu. Réessayez dans un instant.');
  assert.equal(say('La facture est analysée sur le serveur Kiwi pour pré-remplir les lignes.'), 'Votre facture est envoyée à Kiwi, qui remplit les lignes pour vous.');
});
test('the same in English and in Arabic', () => {
  const en = words('en'), ar = words('ar'), E = quoted(/\b[Tt]he server (?:did|is not|refused)|(?:by|on) the server|Kiwi's server|server history/), A = quoted(/خادم/);
  assert.ok(E.length >= 8 && A.length >= 8, `${E.length} and ${A.length} sentences read`); assert.deepEqual(E.map((t) => en(t)).filter((t) => /server/i.test(t)), []); assert.deepEqual(A.map((t) => ar(t)).filter((t) => /خادم/.test(t)), []);
  assert.equal(en('The server did not answer. Try again in a moment.'), 'Kiwi did not answer. Try again in a moment.'); assert.equal(ar('لم يستجب الخادم. أعد المحاولة بعد قليل.'), 'لم يستجب Kiwi. أعد المحاولة بعد قليل.');
});
test('a waiter stays a waiter, and what someone typed is left alone', () => {
  const say = words('fr'); for (const t of ['Serveur', 'Serveur prévenu · à servir en salle.', 'Dire au serveur que la table 4 est allergique', 'Ce rapport se remplit tout seul dès que la caisse ou le serveur envoie des commandes en cuisine.', 'Le serveur a oublié le pain', 'Chef serveur, midi']) assert.equal(say(t), t);
  assert.equal(words('en')('Ask the server for the bill'), 'Ask the server for the bill');
});
