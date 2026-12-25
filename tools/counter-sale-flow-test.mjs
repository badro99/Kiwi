import serveurTestSource from './serveur-test-source.cjs';
import caisseTestSource from './caisse-test-source.cjs';
/* Vente au comptoir · le comptoir ne joue plus au client absent
 * ───────────────────────────────────────────────────────────────────────────
 * Trois défauts signalés depuis la salle, le même jour, et qui se tiennent :
 *
 * 1. « Marquer prêt » puis « Remettre au client » s'affichaient sur une vente
 *    saisie AU COMPTOIR. Le client est devant la caisse : les deux boutons
 *    n'informent personne et ajoutent deux gestes au coup de feu.
 * 2. L'app serveur annonçait « commande envoyée · cuisine » sans rien envoyer.
 * 3. Le même envoi sautait SILENCIEUSEMENT les lignes sans identifiant.
 *
 * (2) et (3) sont le même défaut vu deux fois : une sortie anticipée qui
 * répondait `{ ok: true }` à un lot vide. C'est le plus grave de la liste,
 * parce que le produit AFFIRME avoir fait une chose qu'il n'a pas faite.
 *
 * Le lot d'envoi et l'étiquette composée sont exécutés ; le reste lit les
 * sources (pas de DOM ici, le vrai parcours navigateur est couvert ailleurs). Ce qu'il empêche, c'est la régression par
 * réécriture — que quelqu'un remette `ok: true` sur le chemin vide, ou
 * rebranche les deux boutons sur une vente du comptoir. */
import fs from 'fs';
import assert from 'assert';
import queueTestSource from './queue-test-source.cjs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const { declaration } = createRequire(import.meta.url)('./js-declarations.cjs');

let checks = 0;
async function check(name, fn) { await fn(); checks++; console.log(`✓ ${name}`); }

const serveur = serveurTestSource(fs.readFileSync(new URL('../kiwi-serveur.html', import.meta.url), 'utf8'));
const caisse = caisseTestSource(fs.readFileSync(new URL('../kiwi-caisse.html', import.meta.url), 'utf8'));

/* ── 1 · l'envoi cuisine ne peut plus mentir ─────────────────────────────── */

/* Le vrai lot d'envoi (assets/serveur/orders.js), exécuté : on juge ce qu'il
 * RÉPOND et ce qu'il ENVOIE, pas les lignes du fichier. */
const sendBatch = (() => {
  const src = fs.readFileSync(new URL('../assets/serveur/orders.js', import.meta.url), 'utf8');
  const body = declaration(src.slice(src.indexOf('function svSendOrderBatch(')), 'svSendOrderBatch');
  return (lines) => {
    const posts = [], pendingStore = new Map();
    const ctx = vm.createContext({
      tableOrders: { T4: lines }, tables: { T4: { orderNo: '' } }, activeRole: { name: 'Nadia' },
      serviceTableSessions: new Map(), serviceStateVersion: new Map(), serviceBillAwaiting: new Map(),
      SV_SEND_TIMEOUT_MS: 1000, Promise, Date, Math, Object, Array, JSON, Number, String,
      svReadPending: (id) => pendingStore.get(id) || null,
      svWritePending: (id, p) => pendingStore.set(id, p),
      svForgetPending: (id) => pendingStore.delete(id),
      svCourseAsk: () => null, svSlug: () => 'cafe-banc', svKnownOffline: () => false,
      svSetTable: () => {}, serviceOrderRef: (o) => '#' + o.number,
      svFetchJson: (url, init) => { const b = JSON.parse(init.body); posts.push(b);
        return Promise.resolve({ status: 200, data: { ok: true, number: 41, lines: b.lines } }); },
    });
    vm.runInContext(body, ctx);
    return ctx.svSendOrderBatch('T4').then((res) => ({ res, posts, lines }));
  };
})();

await check('an empty send batch is never reported as a successful kitchen send', async () => {
  /* Le défaut exact : un lot vide répondait `{ ok: true }`, et l'appelant ne
   * teste que `res.ok`. Des lignes attendaient, aucune n'a pu partir ⇒ échec franc. */
  const { res, posts } = await sendBatch([{ name: 'Tajine', qty: 2, price: 90 }, { name: 'Thé', qty: 1, price: 15 }]);
  assert.deepEqual({ ...res }, { ok: false, error: 'unsendable-lines', dropped: 2 });
  assert.equal(posts.length, 0, 'nothing reaches the kitchen queue');
  /* Rien n'attendait : pas un échec, mais pas un envoi non plus. */
  const idle = await sendBatch([{ id: 'tajine', name: 'Tajine', qty: 2, sentQty: 2, price: 90 }]);
  assert.equal(idle.res.ok, true); assert.equal(idle.res.nothing, true); assert.equal(idle.posts.length, 0);
});

await check('a line without an id is counted instead of being silently dropped', async () => {
  const { res, posts, lines } = await sendBatch([{ id: 'tajine', name: 'Tajine', qty: 2, price: 90 }, { name: 'Plat libre', qty: 1, price: 40 }]);
  assert.equal(posts.length, 1);
  assert.deepEqual(posts[0].lines.map((l) => [l.id, l.qty]), [['tajine', 2]], 'only the priced line leaves');
  assert.equal(res.ok, true); assert.equal(res.dropped, 1, 'the partial send says what stayed behind');
  assert.equal(res.nothing, undefined);
  assert.equal(lines[0].sentQty, 2, 'the acknowledged line is marked sent');
  assert.equal(lines[1].sentQty, undefined, 'the dropped line still awaits');
  assert.match(serveur, /'unsendable-lines':/, 'the failure has a message for the waiter');
});

await check('"Lancer la commande" only announces the kitchen when something left', () => {
  /* `nothing` doit être traité AVANT le succès, sinon le drapeau « non
   * envoyée » est effacé et le serveur repart au plan de salle. */
  assert.match(serveur, /if \(res\.ok && res\.nothing\) \{/);
  assert.match(serveur, /rien de nouveau à envoyer/);
  /* Envoi partiel : ce qui est resté à quai doit être dit. */
  assert.match(serveur, /res\.dropped > 0[\s\S]{0,120}NON envoyée\(s\)/);
});

await check('the dirty flag survives a send that sent nothing', () => {
  /* Le retour anticipé doit rendre la main AVANT `svLinesSent` (qui retire le drapeau « à envoyer », orders.js). */
  /* On part de l'appel réseau, pas du début de la branche : le chemin de
   * démonstration (SV_DEMO) efface lui aussi le drapeau, plus haut, et
   * fausserait la comparaison de position. */
  const handler = serveur.slice(serveur.indexOf('svSendOrder(sentId).then((res) => {'));
  const nothingAt = handler.indexOf('res.ok && res.nothing');
  const clearAt = handler.indexOf('svLinesSent(sentId)');
  assert.ok(nothingAt > 0 && clearAt > 0 && nothingAt < clearAt,
    'the nothing-sent branch must return before the table is marked sent');
});

/* ── 2 · la vente au comptoir se termine en étant payée ───────────────────── */

await check('provenance is known at creation, not only once the queue answers', () => {
  assert.match(caisse, /opChannel: 'caisse',/);
  assert.match(caisse, /function vrapIsCounterSale\(o\) \{/);
  /* OrderPro reste OrderPro : seul 'kiwi' désigne le client à distance. */
  assert.match(caisse, /if \(o\.opChannel\) return o\.opChannel !== 'kiwi';/);
});

await check('a counter sale offers neither "Marquer prêt" nor "Remettre au client"', () => {
  assert.match(caisse, /const readyBtn = \(!ready && o\.status !== 'held' && !counterSale\)/);
  assert.match(caisse, /\} else if \(!o\.pickedUp\) \{\s*if \(!counterSale\) \{/);
  assert.match(caisse, /if \(o\.opId\) action \+= .*data-vrap-archive/,
    'a legacy paid counter sale still offers audited removal from live tracking');
  /* …et une commande OrderPro les garde : c'est tout l'intérêt de la
   * distinction, le client absent doit toujours être prévenu puis constaté. */
  assert.match(caisse, /data-vrap-handover="\$\{o\.num\}">Remettre au client<\/button>/);
});

await check('paying a counter sale hands it over, so no session is left open', () => {
  assert.match(caisse, /if \(vrapIsCounterSale\(o\)(?: \|\| o\.offPlan)?\) \{\s*\n\s*o\.pickedUp = true;/);
  /* `served` part alors par le chemin habituel — celui-là même qu'empruntait
   * « Remettre » — donc la session takeout se ferme comme avant. */
  assert.match(caisse, /const remoteStatus = o\.pickedUp \? 'served' : /);
  /* On ne ment pas sur l'état cuisine au passage. */
  assert.ok(!/o\.pickedUpAt = vrapHandoverTime\(o\.pickedUpTs\);\s*\n\s*if \(o\.status !== 'ready'\) o\.status = 'ready';/.test(caisse),
    'payment must not fake a ready kitchen state');
});

await check('the server still accepts served straight from accepted', () => {
  /* Le point d'appui de tout ce qui précède : sans lui, encaisser une vente
   * encore en cuisine répondrait 409 et la carte resterait EN COURS. */
  const queue = queueTestSource();
  assert.match(queue, /served:\s*\['ready', 'accepted'\],/);
});


/* ── 3 · annuler un article déjà en cuisine, sans remboursement ───────────── */

await check('removing a cooking takeaway line uses the audited one-tap cancellation', () => {
  /* Le défaut : `changeCartLineQty` retirait la ligne du panier sans rien dire.
   * La brigade continuait de préparer un plat sorti de l'addition. */
  assert.match(caisse, /if \(delta < 0 && line\.sent && editing && editing\.status !== 'held' && \(editing\.opId \|\| !storeIsReal\(\)\)\) \{\s*\n\s*cancelCaisseLineImmediately\(null, line, \{ orderId: editing\.opId \|\| '', cart: true \}\);/);
  /* `held` = pas encore payée donc pas encore partie en cuisine : rien à
   * annuler, la ligne se retire comme dans un panier neuf. */
  assert.match(caisse, /editing\.status !== 'held'/);
});

await check('a takeaway void names its order, since it has no table', () => {
  assert.match(caisse, /\.\.\.\(scope\.orderId \|\| line\.canonicalOrderId \|\| owner\?\.id \? \{ orderId: scope\.orderId \|\| line\.canonicalOrderId \|\| owner\.id \} : \{\}\)/);
  assert.match(caisse, /\.\.\.\(tableId \? \{ table: tableId, reopened: reopenedNote\(tableId, line\) \} : \{\}\)/);
  /* Le serveur sait déjà viser une commande par son id — rien de neuf côté API. */
  const queue = queueTestSource();
  assert.match(queue, /if \(b\.voidLine\.orderId\) \{/);
});

await check('the line leaves the cart only once the kitchen has been told', () => {
  const confirm = caisse.slice(caisse.indexOf('async function cancelCaisseLineImmediately('));
  const postAt = confirm.indexOf('await postCaisseCancellation({');
  const removeAt = confirm.indexOf('currentOrder().replaceCart(applyGroupedLineQtyDelta(cart, line, -1));');
  assert.ok(postAt > 0 && removeAt > postAt,
    'the local removal must follow the server call, never precede it');
  /* Un échec réseau rend la main AVANT de toucher au panier : l'addition ne
   * doit jamais perdre une ligne que la cuisine n'a pas vue partir. */
  assert.match(confirm, /catch \(err\) \{[\s\S]{0,460}?return;\s*\n\s*\}/);
});

await check('cancelling an item is not a refund path', () => {
  /* La garde qui rend tout cela vrai : `voidLine` ne vise que des commandes
   * NON encaissées. Tant qu'aucun argent n'est pris, il n'y a rien à rendre —
   * et une fois encaissé, rendre l'argent EST un remboursement, par
   * définition. Ce contrôle fige la frontière plutôt que de la franchir. */
  const queue = queueTestSource();
  /* On vise les marqueurs UNIQUES du gestionnaire : le bloc d'autorisation,
   * plus haut, commence par les mêmes mots et donnerait une tranche vide. */
  const voidBlock = queue.slice(queue.indexOf("if (b && b.voidLine && typeof b.voidLine === 'object')"), queue.indexOf("if (b && b.editLine && typeof b.editLine === 'object')"));
  assert.ok(voidBlock.includes('paid_ts IS NULL'),
    'voidLine must stay scoped to unpaid orders');
  assert.ok(!/rf-confirm|Rembourser/.test(voidBlock),
    'the item cancellation must not reach into the refund modal');
});


/* ── 4 · une ligne de journal doit désigner quelque chose ─────────────────── */

await check('a room sale is labelled like a takeaway one: Table 5 #56, never a bare number', () => {
  assert.match(caisse, /function tableSaleLabel\(tableId, ref\) \{/);
  assert.match(caisse, /return `Table \$\{id\} #\$\{num\}`;/);
  assert.match(caisse, /function settledOrderLabel\(tableId\) \{\s*\n\s*return tableSaleLabel\(tableId, settledOrderRef\(tableId\)\);/);
});

await check('the raw ticket number stays the stored value, and the label stays a view', () => {
  /* Pourquoi cela compte : `t.orderNo` est COMPARÉ à `order.num` et TRANSFÉRÉ
   * tel quel d'une table à l'autre. Y coller le nom de la table ferait voyager
   * l'ancienne table avec le ticket lors d'un changement de table. */
  assert.match(caisse, /if \(t\) tableSettlement\(\)\.project\(t, \{ orderNo: label \}\);/);
  assert.match(caisse, /String\(tables\[order\.table\]\.orderNo\) === String\(order\.num\)/);
  const ref = caisse.slice(caisse.indexOf('function settledOrderRef(tableId) {'));
  assert.ok(!/Table \$\{/.test(ref.slice(0, ref.indexOf('function closeCardModal'))),
    'settledOrderRef must return the bare reference, never a composed label');
});

await check('a table with no ticket yet does not render "Table 5 #5"', () => {
  /* `settledOrderRef` se rabat sur l'id de la table : recomposer donnerait
   * « Table 5 #5 ». On dit simplement « Table 5 ». */
  assert.match(caisse, /if \(!num \|\| num === id\) return `Table \$\{id\}`;/);
});

await check('the receipt carries the same label as the journal', () => {
  /* Un seul chemin : `entry.label` alimente la ligne de journal ET
   * `receiptSaleFrom`, donc le ticket client. Corriger l'étiquette corrige les
   * deux surfaces à la fois. */
  assert.match(caisse, /label: entry\.label,/);
  const receipt = fs.readFileSync(new URL('../assets/receipt.js', import.meta.url), 'utf8');
  /* Le ticket part du même libellé ; seule la mention « · part N » est dite dans
   * la langue du papier (tools/split-language-test.mjs). */
  assert.match(receipt, /var shown = str\(sale\.label, 60\)[\s\S]*label: shown,/);
  assert.match(receipt, /if \(doc\.meta\.label\) row\('', doc\.meta\.label\);/);
});

await check('the journal escapes a label that now carries a merchant-typed table name', () => {
  assert.match(caisse, /<span class="jr-entry-label">\$\{rpEsc\(e\.label\)\}\$\{refundedTag\}<\/span>/);
});


/* Exécution réelle de la composition : une assertion de texte source dirait
 * seulement que la fonction existe, pas ce qu'elle rend. */
await check('the composed label renders as the counter reads it', async () => {
  const vm = await import('node:vm');
  const start = caisse.indexOf('    function tableSaleLabel(tableId, ref) {');
  const end = caisse.indexOf('    function settledOrderLabel(tableId) {');
  const context = vm.createContext({});
  vm.runInContext(caisseTestSource.withSettlement(caisse.slice(start, end)), context);
  const label = context.tableSaleLabel;
  assert.equal(label('5', '56'), 'Table 5 #56');
  assert.equal(label('T2', 'OP-14'), 'Table T2 #OP-14');   // OrderPro garde sa provenance
  assert.equal(label('5', '5'), 'Table 5');                 // pas de « Table 5 #5 »
  assert.equal(label('5', ''), 'Table 5');
  assert.equal(label('', '79'), '79');                      // à emporter : inchangé
  assert.equal(label('', ''), 'Commande');
  assert.equal(label('  5  ', '  56  '), 'Table 5 #56');
});

console.log(`\nVente au comptoir : ${checks} contrôles passés.`);
