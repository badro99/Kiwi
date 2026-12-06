/* Le centre de notifications du serveur garde ses 100 dernières notices et
 * n'en perd plus aucune au-delà : l'excédent passe dans l'archive de
 * l'appareil (même cloison marchand + employé, 500 au plus) et « Voir plus »
 * la relit 50 par 50. Le test exécute les vraies fonctions de
 * l'app serveur (là où tools/serveur-source.cjs les trouve) dans un bac à
 * sable ; sur l'ancien code, la 101e notice effaçait la plus ancienne. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ts = require('../app/node_modules/typescript');

function pick(file, names) {
  const text = fs.readFileSync(file, 'utf8');
  const ast = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const out = {};
  for (const n of ast.statements) if (ts.isFunctionDeclaration(n) && names.includes(n.name.text)) out[n.name.text] = text.slice(n.getStart(ast), n.end);
  for (const name of names) assert.ok(out[name], name + ' introuvable dans ' + file);
  return names.map((name) => out[name]).join('\n');
}
const serveurSource = require('./serveur-source.cjs');
const code = ['saveServiceHistory', 'serviceNotify', 'renderNotifications', 'employeePick'].map((name) => pick(serveurSource.fileOf(name), [name])).join('\n');

function sandbox(key = 'kiwi-service-notifications:amira-cafe:sara') {
  const store = new Map();
  const list = {
    dataset: {}, innerHTML: '', more: null,
    querySelectorAll: () => [],
    querySelector(sel) {
      if (sel !== '[data-notification-more]' || !this.innerHTML.includes('data-notification-more')) return null;
      const self = this;
      return { addEventListener(_, fn) { self.more = fn; } };
    },
  };
  const ctx = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
    },
    window: {}, document: { visibilityState: 'visible' }, employeeLanguage: 'fr',
    serviceNotifications: [], serviceEventSeen: new Set(), serviceHistoryKey: key,
    currentTab: 'tables', serviceUnread: 0, tables: {}, serviceHistoryDurable: true,
    loadServiceHistory() {}, updateNotificationBadge() {}, toast() {}, employeeTranslation: (text) => text,
    $: (sel) => (sel === '#notification-list' ? list : null),
    esc: (s) => String(s), notificationIcon: () => 'bell', notificationOrigin: () => 'Salle',
    notificationRelativeTime: () => 'maintenant', serviceTableId: (v) => v, setTab() {}, openTableDetail() {},
  };
  vm.createContext(ctx);
  vm.runInContext(code + '\nthis.api = { serviceNotify, saveServiceHistory, renderNotifications };', ctx);
  ctx.renderNotifications = ctx.api.renderNotifications;
  const archive = () => JSON.parse(store.get(ctx.serviceHistoryKey + ':archive') || '[]');
  const cards = () => (list.innerHTML.match(/class="notification-card/g) || []).length;
  return { ctx, store, list, archive, cards, notify: (i) => ctx.api.serviceNotify('Table ' + i, 'Appel', { id: 'n' + i, ts: 1000 + i }) };
}

// 1. 130 notices : 100 vivantes, 30 archivées, les plus récentes de l'excédent d'abord.
{
  const s = sandbox();
  for (let i = 1; i <= 130; i++) s.notify(i);
  assert.equal(s.ctx.serviceNotifications.length, 100, '100 notices vivantes');
  assert.equal(JSON.parse(s.store.get(s.ctx.serviceHistoryKey)).length, 100, '100 notices écrites');
  const arch = s.archive();
  assert.equal(arch.length, 30, "l'excédent n'est pas perdu");
  assert.deepEqual(arch.slice(0, 3).map((n) => n.id), ['n30', 'n29', 'n28'], 'plus récentes d\'abord');
  assert.equal(arch.at(-1).id, 'n1', 'la toute première notice reste lisible');
  assert.ok(arch.every((n) => n.unread === false), 'une notice archivée ne compte pas comme non lue');
  // Un nouvel enregistrement ne double rien.
  s.ctx.api.saveServiceHistory();
  assert.equal(s.archive().length, 30, 'pas de doublon dans l\'archive');
  // 2. « Voir plus » : 100 cartes et un bouton, puis 130 et plus de bouton.
  s.ctx.api.renderNotifications();
  assert.equal(s.cards(), 100);
  assert.match(s.list.innerHTML, /Voir plus · 30 plus anciennes/);
  s.ctx.employeeLanguage = 'en';
  s.ctx.api.renderNotifications();
  assert.match(s.list.innerHTML, /Show more · 30 older/, 'le bouton est traduit à la source');
  s.ctx.employeeLanguage = 'fr';
  s.list.more();
  assert.equal(s.cards(), 130, 'les 30 archivées s\'affichent');
  assert.ok(!s.list.innerHTML.includes('data-notification-more'), 'plus rien à relire');
}

// 3. L'archive garde 500 notices au plus, 50 de plus par « Voir plus ».
{
  const s = sandbox();
  for (let i = 1; i <= 700; i++) s.notify(i);
  const arch = s.archive();
  assert.equal(arch.length, 500, 'archive bornée à 500');
  assert.equal(arch[0].id, 'n600', 'la plus récente de l\'archive suit la liste vivante');
  s.ctx.api.renderNotifications();
  s.list.more();
  assert.equal(s.cards(), 150);
  assert.match(s.list.innerHTML, /Voir plus · 450 plus anciennes/);
  // 4. Un autre employé sur l'appareil repart de zéro, sur sa propre archive.
  s.ctx.serviceHistoryKey = 'kiwi-service-notifications:amira-cafe:karim';
  s.ctx.serviceNotifications.length = 0;
  s.ctx.api.renderNotifications();
  assert.equal(s.list.dataset.archiveShown, '0', 'le compte affiché repart de zéro');
  assert.match(s.list.innerHTML, /Aucune notification/, "l'archive de Sara n'apparaît pas chez Karim");
}

// 5. Sans historique chargé, la liste reste bornée à 100 comme avant.
{
  const s = sandbox('');
  for (let i = 1; i <= 120; i++) s.notify(i);
  assert.equal(s.ctx.serviceNotifications.length, 100, 'garde-fou sans clé');
}

// 6. Rattrapage à la connexion (Jon's Burgers, 3 déc.) : chaque connexion empilait l'historique
//    en toasts, « Table 1 · Table libérée » vingt fois. Un avis de rattrapage est rangé, sans toast ni pastille.
{
  const s = sandbox();
  let toasts = 0;
  s.ctx.toast = () => { toasts++; };
  for (let i = 1; i <= 20; i++) s.ctx.api.serviceNotify('Table 1', 'Table libérée', { id: 'q' + i, ts: 1000 + i, quiet: true });
  assert.equal(toasts, 0, 'aucun toast pour le rattrapage');
  assert.equal(s.ctx.serviceUnread, 0, 'aucune pastille pour le rattrapage');
  assert.equal(s.ctx.serviceNotifications.length, 20, 'les avis restent lisibles dans la liste');
  assert.ok(s.ctx.serviceNotifications.every((n) => n.unread === false));
  s.ctx.api.serviceNotify('Table 2', 'Addition demandée', { id: 'live', ts: Date.now() });
  assert.equal(toasts, 1, 'un avis en direct fait toujours son toast');
  assert.equal(s.ctx.serviceUnread, 1);
  const src = fs.readFileSync(serveurSource.fileOf('ingestServiceEvents'), 'utf8');
  const ingest = src.slice(src.indexOf('function ingestServiceEvents'), src.indexOf('function pollServiceSync'));
  assert.ok(ingest.indexOf('const catchUp = !serviceEventSince') < ingest.indexOf('serviceEventSince = data.now'), 'le rattrapage se lit avant de bouger le curseur');
  const calls = ingest.match(/serviceNotify\([^;]*?\}\)/gs) || [];
  assert.equal(calls.length, 3);
  assert.ok(calls.every((c) => /\bquiet\b/.test(c)), 'chaque avis de salle porte quiet');
  const app = fs.readFileSync(serveurSource.fileOf('toast'), 'utf8');
  const toastSrc = app.slice(app.indexOf('function toast(msg'), app.indexOf('function toast(msg') + 900);
  assert.match(toastSrc, /stack\.children\.length >= 3/, 'trois toasts au plus');
  assert.match(toastSrc, /addEventListener\('click'/, 'un toucher ferme le toast');
}

// 7. r22 serveur#B0 · l'historique refusé par l'appareil le dit une fois, son état est
//    tenu et annoncé (kiwi:local-save), le retour aussi ; sur l'ancien code, rien.
{
  const s = sandbox();
  const said = [], events = [];
  let refuse = true;
  s.ctx.toast = (m) => { if (/sauvegard/.test(m)) said.push(m); };
  s.ctx.window = { dispatchEvent: (e) => events.push(JSON.parse(JSON.stringify(e.detail))) };
  s.ctx.CustomEvent = class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } };
  const set = s.ctx.localStorage.setItem;
  s.ctx.localStorage.setItem = (k, v) => { if (refuse && k === s.ctx.serviceHistoryKey) throw new Error('QuotaExceededError'); set(k, v); };
  s.notify(1);
  assert.deepEqual(said, ['Notifications non sauvegardées sur cet appareil. Gardez cette page ouverte.'], 'un historique refusé le dit à l’employé');
  assert.equal(s.ctx.serviceHistoryDurable, false, 'et son état est tenu');
  assert.deepEqual(events, [{ store: 'service-history', key: s.ctx.serviceHistoryKey, durable: false }], 'et annoncé à la page');
  s.notify(2);
  assert.equal(said.length, 1, 'un second refus ne répète pas le message');
  assert.equal(events.length, 1, 'ni l’annonce');
  refuse = false;
  s.notify(3);
  assert.equal(s.ctx.serviceHistoryDurable, true, 'le stockage revenu, l’état repasse à enregistré');
  assert.deepEqual(events.at(-1), { store: 'service-history', key: s.ctx.serviceHistoryKey, durable: true }, 'et la page l’apprend');
  assert.deepEqual(JSON.parse(s.store.get(s.ctx.serviceHistoryKey)).map((n) => n.id).sort(), ['n1', 'n2', 'n3'], 'les notices gardées en mémoire sont alors écrites');
}

// Archive pleine (rework serveur, étape 10) : elle se resserre avant d'abandonner ; un vrai refus se dit
// UNE fois. Sur l'ancien code, le message revenait à chaque notice.
{
  const s = sandbox();
  const said = [];
  s.ctx.toast = (m) => { if (/sauvegard/.test(m)) said.push(m); };
  const set = s.ctx.localStorage.setItem;
  let limit = 0;   // 0 : l'archive refuse tout
  s.ctx.localStorage.setItem = (k, v) => { if (k.endsWith(':archive') && JSON.parse(v).length > limit) throw new Error('QuotaExceededError'); set(k, v); };
  for (let i = 1; i <= 104; i++) s.notify(i);
  assert.equal(said.length, 1, 'archive refusée : un seul message pour quatre notices de trop (' + said.length + ')');
  assert.equal(s.ctx.serviceNotifications.length, 100, 'la liste vivante reste à 100');
  limit = 100;   // de la place pour 100, pas pour 500
  s.notify(105);
  assert.equal(s.ctx.serviceNotifications.length, 100, 'l’archive se resserre (100 au lieu de 500) et prend l’excédent');
  assert.deepEqual(s.archive().map((n) => n.id), ['n5'], 'la notice de trop y entre (les quatre d’avant n’avaient pas de place)');
  assert.equal(said.length, 1, 'et rien de plus n’est dit');
}

console.log('✓ serveur-notice-archive-test : 100 notices vivantes, excédent archivé sans perte ni doublon, « Voir plus » 50 par 50, cloison par employé');
