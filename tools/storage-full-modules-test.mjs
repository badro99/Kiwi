/* Stockage plein, pour les modules qui rangent eux-mêmes leur document (ordonnances, stock, équipe,
 * plan de salle, retours…). Chacun avalait l'échec : la saisie disparaissait de l'écran, l'ancienne
 * copie partait au serveur à sa place, et rien ne le disait (20 déc. 2026). La garde est dans
 * cloud-doc.js, une fois pour tous ; un document attaché demain sans y être déclaré fait rougir. */
import { SHOP, attachedFeatures, settle, shop, page, score } from './store-page-harness.mjs';

const { ok, done } = score('storage-full-modules-test');
const jobs = [], run = (fn) => jobs.push(fn());
const TEXT = /stockage/i, row = (id, name = id) => ({ id, name, updatedAt: 1 });
const names = (doc) => ((doc && doc.list) || []).map((r) => r.id + '=' + r.name).sort().join();
const fullFor = (disk) => (k, v, m) => disk.full && !/^kiwiDoc/.test(k) && v.length > (m.get(k) || '').length;
const warning = (p) => p.nodes.find((n) => TEXT.test(n.textContent || ''));

/* Pharmacie : l'ordonnance au tableau de bord, la fiche médicament à la caisse. Vrais modules. */
for (const [who, nav, till] of [['tableau de bord', 'prescriptions', false], ['caisse', 'stock', true]]) run(async () => {
  const s = await shop('pharmacie'), disk = { full: false };
  const store = new Map(till ? [['kiwiPairedVenue', JSON.stringify({ merchant: SHOP, venueId: 'v1', type: 'pharmacie' })]] : []);
  s.put('workspaces', { trade: 'pharmacie', records: { [nav]: [row('o1')] } }, 5);
  const start = async () => {
    const p = page(s, { files: [till ? 'pos-workspaces.js' : 'trade-workspaces.js'], type: 'pharmacie', till, dashboard: !till, locked: false, store, full: fullFor(disk) });
    const W = p.window.KiwiPosWorkspaces || p.window.KiwiTradeWorkspaces;
    let h = null; if (till) W.bind(); else { h = p.window.KiwiCloudDoc.attach({ feature: 'workspaces', read: W.read, write: W.write, merge: W.merge, localKey: () => 'kiwi:workspaces:v1:v1' }); h.bind(); }
    await settle(150);
    return Object.assign(p, { ids: () => (W.read().records[nav] || []).map((r) => r.id).sort().join(), add: (r) => { if (till) return W.upsert(nav, r); const d = W.read(); d.records[nav].unshift(r); W.write(d); h.push(0); } });
  };
  const p = await start(); disk.full = true; p.add({ ...row('o2'), updatedAt: Date.now() });
  ok(p.ids() === 'o1,o2', who + ' : la saisie reste à l’écran : ' + p.ids());
  ok(warning(p) && p.fire('beforeunload').prevented, who + ' : la page dit que l’appareil ne l’a pas, et quitter prévient');
  await settle(800);
  ok(s.doc('workspaces').records[nav].length === 2 && !warning(p), who + ' : elle arrive au serveur, et l’alerte s’efface');
  const sent = s.posts('workspaces').length, again = await start();
  ok(again.ids() === 'o1,o2' && s.posts('workspaces').length === sent, who + ' : rouverte, les deux fiches, rien n’est renvoyé (' + again.ids() + ')');
});

/* Chaque document de la garde, avec un module qui range comme les vrais : setItem, erreur avalée. */
const KEYS = { promotions: 'kiwiStarter:v1:promos', agentactions: 'kiwi:agent-actions:v1:' + SHOP, floorplan: 'kiwiPlanDeSalle:v1', reservations: 'kiwiTillReservations:' + SHOP, stock: 'kiwi:stockOverlay:' + SHOP, waitlist: 'kiwiTillWaitlist:' + SHOP,
  dayreports: 'kiwi:dayreports:v1:' + SHOP, rooms: 'kiwi:hotel-rooms:v2:v1', returns: 'kiwi:bqReturns', outreach: 'kiwi:outreach:v1:' + SHOP, team: 'kiwiTeamV2:custom', 'pressing-catalog': 'kiwi:pressing-catalog:v1:' + SHOP,
  'pressing-rounds': 'kiwiPressingRounds:' + SHOP, opentickets: 'kiwi:openTickets:v1:' + SHOP, retailcredit: 'kiwi:retailCredit:v1:' + SHOP, workspaces: 'kiwi:workspaces:v1:v1',
  services: 'kiwiStarter:v1:services', terminals: 'kiwiStarter:v1:terminaux', appointments: 'kiwiStarter:v1:appointments', practitioners: 'kiwiStarter:v1:practitioners' };
const OWN = { 'pressing-orders': 'réserve IndexedDB et message', promotions: 'mémoire et message', briefing: 'mémoire et message' };

run(async () => {
  for (const [feature, key] of Object.entries(KEYS)) {
    const kept = { list: [row('a')] }, sent = [], disk = { full: false }, store = new Map();
    const server = { owner: '', async call(url, init = {}) { // un serveur réduit : ces documents ont chacun leurs règles, ce n'est pas le sujet
      if (init.method === 'POST') { const b = JSON.parse(init.body); sent.push(names(b.data)); kept.list = b.data.list; return Response.json({ ok: true, rev: 1 + sent.length }); }
      return Response.json({ feature, rev: 1 + sent.length, data: JSON.parse(JSON.stringify(kept)) });
    } };
    const open = async () => {
      const p = page(server, { files: [], locked: false, store, full: fullFor(disk) }), disk_ = p.window.localStorage;
      const read = () => JSON.parse(disk_.getItem(key) || 'null') || { list: [] }, write = (d) => { try { disk_.setItem(key, JSON.stringify(d)); } catch (_) {} };
      const h = p.window.KiwiCloudDoc.attach({ feature, read, write }); await h.bind();
      return Object.assign(p, { read, add: (r) => { const d = read(); d.list.push(r); write(d); h.push(0); } });
    };
    const p = await open(); disk.full = true; p.add(row('b'));
    const said = !!warning(p), shown = names(p.read()); await settle(30);
    const again = await open(); await settle(20);
    ok(said && shown === 'a=a,b=b' && sent.join(' ') === 'a=a,b=b' && !warning(p) && names(again.read()) === 'a=a,b=b', `${feature} : dit ${said}, écran ${shown}, envoyé ${sent.join(' ') || 'rien'}, rouvert ${names(again.read())}`);
  }
});

run(async () => { // Une promotion garde son propre message ; rouverte, la caisse ne reprend pas l'ancien prix.
  const s = await shop(), disk = { full: false }, store = new Map();
  const start = async () => { const p = page(s, { files: ['promo-rules.js', 'promos.js'], locked: false, store, full: fullFor(disk) }), P = p.window.KiwiPromos; P.use('v1'); P.cloud(); await P.cloud().bind(); await settle(80); return P; };
  const P = await start();
  P.save({ id: 'p1', name: 'Soldes', kind: 'percent', value: 10 }); await settle(150);
  disk.full = true; P.save({ ...P.get('p1'), name: 'Soldes d’hiver, deuxième démarque', value: 50 }); await settle(150);
  ok(s.doc('promotions').promos[0].value === 50 && !P.durable(), 'la remise de 50 part au serveur');
  const again = await start();
  ok(again.get('p1').value === 50, 'rouverte : 50, pas l’ancienne remise (' + again.get('p1').value + ')');
});

run(async () => { // Le message de réussite de la caisse se tait, une erreur passe.
  const s = await shop(), disk = { full: false }, p = page(s, { files: [], locked: false, full: fullFor(disk) }), doc = p.window.document;
  const stack = doc.createElement('div'); stack.id = 'toast-stack'; doc.body.appendChild(stack);
  const toast = (text, kind) => { const t = doc.createElement('div'); t.className = 'toast' + (kind ? ' is-' + kind : ''); t.textContent = text; stack.appendChild(t); return p.nodes.includes(t); };
  p.box = p.window.KiwiStore.define('suppliers', { cloud: true, blank: () => ({ list: [] }) }); p.box.get(); await settle(80);
  ok(toast('Fiche enregistrée'), 'en temps normal, le message passe');
  disk.full = true; p.box.set({ list: [row('a')] });
  ok(!toast('Fiche enregistrée') && !toast('Vendu', 'success'), 'aucun « enregistré » à côté de l’alerte');
  ok(toast('Impression impossible') && toast('Non enregistré') && toast('Code refusé', 'danger') && toast('Table 4 choisie'), 'une erreur ou une simple information passe');
});

{ // Tout document attaché dans assets/ est couvert par la garde, ou dit comment il s'en passe.
  const p = page({ call: async () => Response.json({}) }, { files: [], locked: false }), of = p.window.KiwiCloudDoc._storage.featureOf || (() => "");
  const found = attachedFeatures();
  const bare = found.filter((f) => !OWN[f] && !(KEYS[f] && of(KEYS[f]) === f));
  ok(found.length > 15 && !bare.length, 'documents sans garde : ' + bare.join(', '));
}
await Promise.all(jobs);
done();
