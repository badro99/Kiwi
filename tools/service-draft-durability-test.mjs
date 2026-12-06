#!/usr/bin/env node
import serveurTestSource from './serveur-test-source.cjs';
import serveurSource from './serveur-source.cjs';
import caisseTestSource from './caisse-test-source.cjs';
/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · Ce qui est saisi survit, ce qui est imprimé dit vrai
 *                                                (ticket #0066, parties 1 et 2)
 *
 * 1 · LE PANIER QUI N'EXISTAIT QUE DANS LA MÉMOIRE DU TÉLÉPHONE. Les lignes
 *     saisies mais pas encore envoyées ne vivaient nulle part ailleurs que
 *     dans `tableOrders`. Un rechargement, un onglet que l'iOS recycle, une
 *     tablette qui s'éteint : la commande en cours disparaissait, et le
 *     serveur la resaisissait de mémoire devant le client. Pire, le LOT déjà
 *     enregistré — une commande validée devant le client mais pas encore
 *     accusée par la cuisine — était bien écrit sur le disque et plus jamais
 *     relu tout seul.
 *
 * 2 · LE NUMÉRO QUI N'ÉTAIT PAS UN NUMÉRO. Hors ligne, le bon sortait sur le
 *     papier avec le compteur LOCAL du comptoir, indiscernable d'un numéro de
 *     serveur. Au retour du réseau la commande recevait son vrai numéro, et
 *     papier, cuisine et caisse désignaient trois choses différentes.
 * ─────────────────────────────────────────────────────────────────────────── */
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SERVEUR = serveurTestSource(fs.readFileSync(path.join(ROOT, 'kiwi-serveur.html'), 'utf8'));
const CAISSE = caisseTestSource(fs.readFileSync(path.join(ROOT, 'kiwi-caisse.html'), 'utf8'));
const RELAY = fs.readFileSync(path.join(ROOT, 'assets/kitchen-relay.js'), 'utf8');

let passed = 0;
const failures = [];
function ok(cond, msg) {
  if (cond) passed++;
  else { failures.push(msg); console.error(`  ✗ ${msg}`); }
}

console.log('■ Service · le brouillon survit, le numéro ne ment pas');

/* ═══ 1 · le vrai code de brouillon, exécuté ══════════════════════════════ */
function draftSandbox(storageBehaviour = {}) {
  const map = new Map();
  const localStorage = {
    get length() { return map.size; },
    key(i) { return [...map.keys()][i] ?? null; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { if (storageBehaviour.full) throw new Error('QuotaExceededError'); map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
  };
  const sandbox = {
    localStorage, JSON, Date, Object, Array, Number, String, Math, console,
    setTimeout: (fn) => { fn(); return 0; }, clearTimeout() {},
    liveEmployeeState: { merchant: 'santos', staffId: 'emp-7' },
    currentUser: 'yasmine',
    svSlug: () => 'santos',
    tableOrders: {},
    /* Le drapeau « à envoyer » et le compteur d'uid du noyau : la reprise remet l'un et recale l'autre. */
    dirtyOrders: new Set(), lineSeq: 0,
    newLineUid() { return 'ln' + (++sandbox.lineSeq); },
  };
  vm.createContext(sandbox);
  // Les vraies fonctions, découpées du fichier expédié.
  const drafts = serveurSource.core('    const SV_DRAFT_TTL =', '    /* Dit au serveur')
    + serveurSource.functions(['svDraftsKey', 'svDraftLines', 'svSaveDrafts', 'svTouchDrafts', 'svRestoreDrafts']);
  vm.runInContext(drafts, sandbox, { filename: 'serveur-drafts.js' });
  return sandbox;
}

{
  const s = draftSandbox();
  s.tableOrders['5'] = [
    { uid: 'a', name: 'Tajine', qty: 2, sentQty: 0, sourceLocal: true },
    { uid: 'b', name: 'Thé', qty: 1, sentQty: 1, sourceLocal: true },
    { uid: 'c', name: 'Salade', qty: 1, sentQty: 0, sourceCanonical: true },
  ];
  s.svSaveDrafts();
  const raw = JSON.parse(s.localStorage.getItem('kiwi:service-drafts-v1:santos:emp-7'));
  ok(!!raw, 'le brouillon est écrit sur le disque, pas seulement en mémoire');
  ok(raw.tables['5'].length === 1 && raw.tables['5'][0].uid === 'a',
    'et seules les lignes RÉELLEMENT en attente y sont : le reste viendra de la synchro');
  ok(!raw.tables['5'].some((l) => l.uid === 'b'), 'une ligne déjà partie en cuisine n\'est pas un brouillon');
  ok(!raw.tables['5'].some((l) => l.uid === 'c'),
    'une ligne venue du serveur non plus — la réécrire fabriquerait une commande fantôme');

  // Le rechargement.
  s.tableOrders = {};
  const restored = s.svRestoreDrafts();
  ok(restored === 1, 'après un rechargement, la saisie est reprise');
  ok(s.tableOrders['5'] && s.tableOrders['5'][0].name === 'Tajine', 'avec le plat que le client a commandé');
  ok(s.tableOrders['5'][0].sourceLocal === true,
    'et toujours marquée comme brouillon local, pour que la fusion canonique la reconnaisse');
  /* 26 nov. 2026 : la saisie revenait sans « Lancer la commande » (le bouton ne s'affiche que pour une
     table marquée à envoyer), « Encaisser » la refusait et la cuisine ne recevait jamais rien. */
  ok(s.dirtyOrders.has('5'), 'la table reprise est de nouveau marquée « à envoyer » : « Lancer » reste proposé');
  s.tableOrders = {}; s.dirtyOrders.clear(); s.lineSeq = 0;
  s.localStorage.setItem(s.svDraftsKey(), JSON.stringify({ at: Date.now(), tables: { 5: [{ uid: 'ln7', id: 'it', name: 'Tajine', qty: 1, sentQty: 0, sourceLocal: true }] } }));
  s.svRestoreDrafts();
  ok(s.newLineUid() === 'ln8', 'le prochain plat ne reprend pas l\'identifiant d\'une ligne revenue (ln7 puis ln8)');
}

{
  const s = draftSandbox();
  s.tableOrders['5'] = [{ uid: 'a', name: 'Tajine', qty: 1, sentQty: 0, sourceLocal: true }];
  s.svSaveDrafts();
  // Une ligne déjà en mémoire ne doit pas être doublée par la restauration.
  s.svRestoreDrafts();
  ok(s.tableOrders['5'].length === 1,
    'une restauration sur un panier déjà chargé ne double pas les plats — ce serait une commande fausse dans l\'autre sens');
}

{
  const s = draftSandbox();
  s.localStorage.setItem('kiwi:service-drafts-v1:santos:emp-7', JSON.stringify({
    at: Date.now() - 13 * 60 * 60 * 1000,
    tables: { 5: [{ uid: 'a', name: 'Tajine', qty: 1, sentQty: 0, sourceLocal: true }] },
  }));
  ok(s.svRestoreDrafts() === 0,
    'un brouillon d\'hier n\'est pas repris : il ferait surgir des plats que personne n\'attend');
  ok(s.localStorage.getItem('kiwi:service-drafts-v1:santos:emp-7') === null, 'et il est effacé');
}

{
  const s = draftSandbox();
  s.tableOrders['5'] = [{ uid: 'a', name: 'Tajine', qty: 1, sentQty: 0, sourceLocal: true }];
  s.svSaveDrafts();
  // La tablette est partagée : le brouillon appartient à celui qui l'a saisi.
  s.liveEmployeeState = { merchant: 'santos', staffId: 'emp-9' };
  s.tableOrders = {};
  ok(s.svRestoreDrafts() === 0, 'le brouillon de Yasmine ne s\'ouvre pas dans la session de Karim');
  ok(s.svDraftsKey().indexOf('emp-9') > 0, 'chaque opérateur a sa propre clé');
}

{
  const s = draftSandbox({ full: true });
  s.tableOrders['5'] = [{ uid: 'a', name: 'Tajine', qty: 1, sentQty: 0, sourceLocal: true }];
  let threw = false;
  try { s.svSaveDrafts(); } catch (_) { threw = true; }
  ok(!threw, 'un stockage saturé n\'interrompt pas la saisie : on ne casse pas un service pour un quota');
  ok(s.tableOrders['5'].length === 1, 'et le panier reste utilisable en mémoire');
}

{
  const s = draftSandbox();
  s.tableOrders['5'] = [{ uid: 'a', name: 'Tajine', qty: 1, sentQty: 1, sourceLocal: true }];
  s.svSaveDrafts();
  ok(s.localStorage.getItem('kiwi:service-drafts-v1:santos:emp-7') === null,
    'quand tout est parti en cuisine, la clé est retirée au lieu de traîner');
}

/* ═══ Le lot enregistré est enfin vidé tout seul ══════════════════════════ */
{
  const drain = SERVEUR.slice(SERVEUR.indexOf('function svDrainPendingBatches()'), SERVEUR.indexOf('function startServiceSync()'));
  ok(/kiwi:service-pending-v1:/.test(drain), 'le balayage cherche les lots réellement enregistrés');
  ok(/prefix \+ merchant \+ ':' \+ operator \+ ':'/.test(drain),
    'et seulement ceux de CE commerce et de CET opérateur');
  ok(/svSendOrder\(id\)/.test(drain),
    'chaque lot repart par le même chemin, avec sa référence d\'origine : c\'est la même commande, pas une seconde');
  ok(/pending\.createdAt \|\| 0\) > SV_DRAFT_TTL/.test(drain),
    'un lot d\'un service terminé n\'est pas rejoué — il enverrait en cuisine des plats d\'hier');
  ok(/svDrainAt < 4000/.test(drain), 'et le balayage ne se répète pas en boucle');

  const boot = SERVEUR.slice(SERVEUR.indexOf('function startServiceSync()'), SERVEUR.indexOf('function stopServiceSync()'));
  ok(/svRestoreDrafts\(\)/.test(boot), 'le démarrage reprend les brouillons');
  ok(/svDrainPendingBatches\(\)/.test(boot), 'et vide les lots en attente — c\'est ce qui manquait');
  ok(/addEventListener\('online', \(\) => \{ try \{ svDrainPendingBatches/.test(SERVEUR),
    'le retour du réseau aussi, sans attendre le prochain tour d\'horloge');
  ok(/addEventListener\('pagehide'/.test(SERVEUR) && /visibilityState === 'hidden'/.test(SERVEUR),
    'et l\'onglet qui disparaît écrit une dernière fois : l\'iOS ne prévient pas plus tard');
  ok(/svTouchDrafts\(\);\n      const id = activeTableId;/.test(SERVEUR),
    'chaque modification de la commande déclenche l\'enregistrement');
}

/* ═══ Un vidage tombé dans la fenêtre de 4 s est reporté, pas perdu ═══════
 * Juge, 21 nov. : seuls le démarrage et l'événement 'online' vidaient les lots.
 * Un appel à moins de 4 s du précédent était jeté ; après un vidage raté, un
 * « Lancer » non confirmé attendait un nouveau tap ou un redémarrage (le wifi de
 * terrasse sans internet ne déclenche jamais 'online'). Exécuté, horloge et
 * minuteries à la main. */
{
  const src = SERVEUR.slice(SERVEUR.indexOf('function svDrainPendingBatches()'), SERVEUR.indexOf('function startServiceSync()'));
  const timers = [];
  const sent = [];
  const keys = ['kiwi:service-pending-v1:santos:emp-7:4'];
  const box = {
    clock: 100000, SV_DEMO: false, SV_DRAFT_TTL: 864e5, currentUser: '',
    svDrainAt: 0, svDrainTimer: 0, svSendFlights: new Map(),
    liveEmployeeState: { merchant: 'santos', staffId: 'emp-7' },
    svBrowseMode: () => false, svSlug: () => 'santos', toast: () => {},
    localStorage: { get length() { return keys.length; }, key: (i) => keys[i] },
    svReadPending: () => ({ createdAt: box.clock, ref: 'r1' }),
    svSendOrder: (id) => { sent.push(id); return Promise.resolve({ ok: false }); },
    svSendOrderBatch: (id) => { sent.push(id); return Promise.resolve({ ok: false }); },
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
  };
  box.Date = { now: () => box.clock };
  vm.createContext(box);
  vm.runInContext(src + '\nglobalThis.drain = svDrainPendingBatches;', box, { filename: 'drain.js' });

  box.drain();
  ok(sent.length === 1, 'un premier vidage part tout de suite');
  box.clock += 1000;
  box.drain();
  ok(sent.length === 1 && timers.length === 1 && timers[0].ms > 2900 && timers[0].ms <= 3100,
    `un appel 1 s plus tard n'est plus jeté : un vidage est prévu à la fin de la fenêtre (${timers.length} minuterie, ${timers[0] && timers[0].ms} ms)`);
  box.clock += 500;
  box.drain();
  ok(timers.length === 1, 'un second appel dans la fenêtre ne prévoit pas un deuxième vidage');
  box.clock += timers[0].ms;
  timers[0].fn();
  ok(sent.length === 2, 'à la fin de la fenêtre, le lot repart sans geste ni redémarrage');
  box.clock += 5000;
  box.drain();
  ok(sent.length === 3 && timers.length === 1, 'la fenêtre se rouvre après le vidage reporté');
  box.svSendFlights.set('4', Promise.resolve());
  box.clock += 5000;
  box.drain();
  ok(sent.length === 3, 'un lot dont le « Lancer » est encore en vol n\'est pas renvoyé en même temps');

  const poll = SERVEUR.slice(SERVEUR.indexOf('function pollServiceSync()'), SERVEUR.indexOf('function svSyncMark('));
  /* Exécuté : un tour de synchro dont les deux lectures répondent vide aussi les
   * lots (le réseau répond, c'est le moment) ; un tour raté ne les touche pas. */
  const seen = [];
  let ordersOk = true;
  const pbox = {
    SV_DEMO: false, shiftStart: 1, liveEmployeeState: { merchant: 'santos' }, svSlug: () => 'santos',
    activeRole: { restricted: false }, window: {}, svFetchCarte() {}, SV_POLL_TIMEOUT_MS: 1,
    serviceEventSince: 0, serviceOrderSince: 0, servicePlanTick: 0, SV_POLL_SKIP: {}, encodeURIComponent,
    svFetchJson: () => Promise.resolve({ ok: true, data: { ok: true } }), ingestServiceEvents() {},
    pollServiceOrders: () => Promise.resolve({ ok: ordersOk }), ingestServiceOrders() {},
    svSyncMark: (v) => seen.push('mark:' + v), svDrainPendingBatches: () => seen.push('drain'),
  };
  vm.createContext(pbox);
  vm.runInContext(poll + '\nglobalThis.poll = pollServiceSync;', pbox, { filename: 'poll.js' });
  pbox.poll();
  await new Promise((r) => setTimeout(r, 0));
  ok(seen.join() === 'mark:true,drain', 'une synchro réussie vide aussi les lots : le réseau répond, c\'est le moment');
  seen.length = 0; ordersOk = false;
  pbox.poll();
  await new Promise((r) => setTimeout(r, 0));
  ok(seen.join() === 'mark:false', 'une synchro ratée le dit et ne relance pas les lots');
}

/* ═══ 2 · le numéro provisoire, exécuté ═══════════════════════════════════ */
function ticketNoFn() {
  const sandbox = { String, console };
  vm.createContext(sandbox);
  const src = CAISSE.slice(CAISSE.indexOf('    function ticketNo(o) {'), CAISSE.indexOf('\n    }\n', CAISSE.indexOf('    function ticketNo(o) {')) + 6);
  vm.runInContext(src + '\nglobalThis.ticketNo = ticketNo;\nfunction orderServerInitials(){return "";}', sandbox, { filename: 'ticketno.js' });
  return sandbox.ticketNo;
}

{
  const ticketNo = ticketNoFn();
  ok(ticketNo({ num: 64, opNum: 3 }) === '3', 'en ligne, le numéro affiché est celui du serveur — inchangé');
  ok(ticketNo({ num: 64, provisionalNumber: true }) === 'L64',
    'hors ligne, le numéro porte sa marque : il ne peut plus être pris pour un numéro de serveur');
  ok(ticketNo({ num: 64, opNum: 3, provisionalNumber: true }) === '3',
    'et dès que le vrai numéro arrive, c\'est lui qui parle');
  ok(ticketNo({ num: 64 }) === '64',
    'un bon qui n\'a pas encore tenté le relais garde son compteur : on ne marque que ce qu\'on SAIT provisoire');
  ok(ticketNo({ num: 7, opNum: 12, opChannel: 'kiwi', type: 'takeaway' }) === 'OPD-12',
    'les préfixes OrderPro continuent de fonctionner');
}

{
  const relay = CAISSE.slice(CAISSE.indexOf('function relayToKitchen(order)'), CAISSE.indexOf("/* ═══════ REVENIR À LA SALLE"));
  ok(/order\.provisionalNumber = true;/.test(relay), 'un relais sans numéro marque le bon comme provisoire');
  ok(/order\.provisionalNumber = false;/.test(relay), 'et l\'arrivée du vrai numéro lève la marque');
  ok(/=== 'L' \+ String\(order\.num\)/.test(relay),
    'la table reconnaît son ancien libellé provisoire, sinon elle garderait « L64 » pour toujours');
  ok(/reconcileReceiptOrderNumber\(order\)/.test(relay), 'et le ticket client déjà figé est réparé');
}

/* La reprise de file annonce enfin ce qu'elle a appris. */
{
  const post = RELAY.slice(RELAY.indexOf('function post(body, isRetry)'), RELAY.indexOf('/* Poser un bon.'));
  ok(/isRetry && j && j\.ok && j\.number != null/.test(post),
    'une reprise qui obtient le numéro canonique ne le jette plus');
  ok(/kiwi:kitchen-relay-number/.test(post), 'elle l\'annonce sous un nom que la caisse peut écouter');
  ok(/id: body\.create\.id/.test(post), 'avec l\'identité du bon concerné');

  const listener = CAISSE.slice(CAISSE.indexOf("window.addEventListener('kiwi:kitchen-relay-number'"), CAISSE.indexOf("/* ═══════ REVENIR À LA SALLE"));
  ok(/opTickets\.get\(String\(detail\.id\)\)/.test(listener), 'la caisse retrouve le bon par son identité, pas par son numéro');
  ok(/order\.opNum != null\) return;/.test(listener), 'et ne réécrit jamais un numéro déjà canonique');
  ok(/reconcileReceiptOrderNumber\(order\)/.test(listener), 'le ticket client est repris');
  ok(/numéro définitif/.test(listener),
    'et le comptoir l\'apprend : le papier « L64 » est déjà sur la planche, il faut pouvoir le rapprocher');
}

if (failures.length) {
  console.error(`\n✗ ${failures.length} échec(s) sur ${passed + failures.length} contrôles`);
  process.exit(1);
}
console.log(`  ✓ ${passed} contrôles`);
