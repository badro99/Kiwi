/* Invented records for the trade workspaces (assets/trade-workspaces.js): every sheet kept by hand, in every trade.
 * The records live in localStorage, so the page is filled by writing them there, from the page's own schemas.
 * Names and amounts are invented. Each list has a long name, a late row, a finished row and an empty cell. */
const TITLES = {
  tables: ['Comptoir 1', 'Borne extérieure', 'Terrasse du port, emplacement Marché central de la médina', 'Mariage Alaoui', 'Anniversaire Kenza'],
  kds: ['Cmd 214', 'Cmd 215', 'Fournée de baguettes du matin, deuxième passage', 'Cmd 217', 'Cmd 218'],
  channels: ['Cmd web 88', 'Cmd appli 91', 'Cmd téléphone 93', 'Cmd web 95'],
  waste: ['Croissants', 'Pain complet, lot du soir', 'Msemen', 'Baguettes tradition'],
  delivery: ['Liv 31', 'Liv 32', 'Livraison bouquet mariage Hôtel Atlas Palace Marrakech', 'Liv 34'],
  quotes: ['Devis 2026-14', 'Devis 2026-15', 'Devis mariage 300 invités, buffet, service et location complète', 'Devis 2026-17'],
  deposits: ['Acompte mariage Alaoui', 'Solde séminaire Atlas', 'Acompte anniversaire Kenza'],
  vehicle: ['Contrôle gaz', 'Contrôle eau', 'Chaîne du froid, chambre froide du camion', 'Contrôle groupe'],
  returns: ['Lait demi-écrémé 1 L', 'Yaourt nature, carton de 24, lot déformé', 'Paracétamol 500 mg', 'Roman policier, édition brochée'],
  credit: ['Salma Bennani', 'Youssef El Amrani'],
  suppliers: ['Laiterie du Nord', 'Grossiste Atlas Distribution Maroc', 'Fruits et légumes Souss', 'Boissons Tanger'],
  weighed: ['Olives vertes', 'Dattes Medjoul', 'Amandes', 'Farine en vrac'],
  prescriptions: ['Ord 4512', 'Ord 4513', 'Ord 4514', 'Ord 4515'],
  insurers: ['Dossier CNSS 771', 'Dossier CNOPS 772', 'Dossier mutuelle 773', 'Dossier CNSS 774'],
  expiries: ['Amoxicilline 1 g', 'Sirop contre la toux', 'Collyre apaisant', 'Vaccin grippe, boîte de dix doses'],
  drugs: ['Doliprane 1000 mg', 'Augmentin 1 g', 'Spasfon', 'Ventoline'],
  payers: ['CNSS', 'CNOPS', 'Mutuelle Wafa', 'Saham Assurance'],
  duty: ['Dr Idrissi', 'Dr Chraibi', 'Dr Benjelloun', 'Dr Tazi'],
  bookorders: ['Les Misérables', 'Le Petit Prince', 'Une histoire de la littérature marocaine contemporaine, tome 2', 'Atlas du Maroc'],
  schoollists: ['École Ibn Khaldoun, CE2', 'Collège Averroès, 6e', 'Lycée Lyautey, seconde', 'École Al Massira, CM1'],
  flowerorders: ['Cmd 71', 'Cmd 72', 'Cmd 73', 'Cmd 74'],
  freshness: ['Roses rouges', 'Pivoines roses', 'Eucalyptus', 'Tulipes blanches importées de Hollande, caisse de 50'],
  appointments: ['RDV 301', 'RDV 302', 'RDV 303', 'RDV 304'],
  services: ['Massage relaxant aux huiles essentielles', 'Hammam et gommage', 'Soin du visage', 'Manucure'],
  practitioners: ['Imane Berrada', 'Karim Lahlou', 'Nadia Fassi Fihri', 'Hamza Ouazzani'],
  clients: ['Salma Bennani', 'Youssef El Amrani', 'Fatima Zahra El Idrissi Ben Abdelkader', 'Rania Cherkaoui'],
  products: ['Huile d’argan 50 ml', 'Savon noir', 'Gant kessa', 'Rhassoul'],
  packages: ['Cure 5 massages', 'Carte cadeau 500', 'Cure hammam x10', 'Cure visage x3'],
  formulas: ['Blond cendré Salma', 'Châtain doré Rania', 'Balayage miel', 'Noir bleuté'],
  chairs: ['Fauteuil 1', 'Fauteuil 2', 'Fauteuil 3', 'Poste lavage'],
  shop: ['Bouteille d’eau', 'Serviette', 'Pack 10 séances coaching', 'Pass visiteur journée'],
  checkins: ['Entrée Karim', 'Entrée Salma', 'Entrée invité', 'Entrée Hamza'],
  renewals: ['Renouvellement Karim', 'Renouvellement Salma', 'Renouvellement Rania', 'Renouvellement Hamza'],
  workflows: ['Dossier Atlas Import', 'Chantier rue des Orangers', 'Dossier Cherkaoui', 'Commande spéciale'],
};
const POOL = { phone: ['0612345678', '0661203344', '0522334455', ''], customer: ['Salma Bennani', 'Youssef El Amrani', 'Rania Cherkaoui', 'Hamza Ouazzani'], address: ['12 rue de la Liberté, Tanger', 'Place du Marché, Casablanca', '', 'Avenue Mohammed V, Rabat'], note: ['', 'À rappeler avant midi', '', ''] };
const TEXT = ['Atlas', 'Nord', 'Principal', 'Standard'];

/** Writes the invented sheets of the current trade, then lets the page read them. */
export const fill = async (page, { late = true } = {}) => page.evaluate(({ TITLES, POOL, TEXT, late }) => {
  const W = window.KiwiTradeWorkspaces, S = window.KiwiTradeSchema; if (!W || !S) return 0;
  const v0 = window.KiwiVenue.getCurrentVenueData() || {}, trade = v0.subtype || v0.type, t = ({ boulangerie: 'bakery', gym: 'sport' })[trade] || trade;
  const defs = Object.values(S.defs).filter((d) => d.trade === t); if (!defs.length) return 0;
  const records = {}, now = Date.now(), H = 3600000, day = (n) => new Date(now + n * 24 * H).toISOString().slice(0, 10), stamp = (n) => new Date(now + n * H).toISOString().slice(0, 16);
  defs.forEach((d) => {
    const titles = TITLES[d.nav] || ['Élément 1', 'Élément 2', 'Élément 3', 'Élément 4'], n = Math.min(4, titles.length);
    records[d.nav] = Array.from({ length: n }, (_, i) => {
      const values = {};
      d.fields.forEach((f) => {
        const k = i + 1; let v = '';
        if (f.id === 'title') v = titles[i];
        else if (f.type === 'select') v = (f.values || [])[i % (f.values || [1]).length]?.value ?? '';
        else if (f.type === 'checkbox') v = i !== 2;
        else if (f.type === 'money') v = f.id === 'paid' ? [0, 100, 0, 400][i] : [350, 1250, 9800, 80][i];
        else if (f.type === 'number') v = f.id === 'rate' ? [100, 80, 70, 90][i] : f.id === 'items' ? 3 + i : [2, 6, 12, 1][i];
        else if (f.type === 'date') v = day(f.id === 'date' ? -k : late && i === 0 ? -3 : k * 3);
        else if (f.type === 'datetime-local') v = stamp(late && i === 0 ? -20 : k * 6);
        else if (f.type === 'tel') v = POOL.phone[i];
        else if (f.type === 'textarea') v = i === 1 ? 'Préférences : lumière douce' : '';
        else if (f.type === 'relation' || f.type === 'product') v = '';
        else v = (POOL[f.id] || TEXT)[i % 4] ?? '';
        if (f.type === 'text' && f.id !== 'title' && i === 3 && f.id !== 'lot') v = '';
        values[f.id] = v;
      });
      if (d.calc) for (const [id, pair] of Object.entries(d.calc)) { void id; void pair; }
      return { id: 'tw-demo-' + d.nav + '-' + i, title: values.title, note: i === 1 ? 'À suivre de près' : '', values, status: Math.min(i, (d.stages || []).length - 1), createdAt: now - i * H, updatedAt: now - i * H, deletedAt: 0 };
    });
  });
  /* A link to another sheet points at a row that exists. */
  defs.forEach((d) => d.fields.filter((f) => f.type === 'relation').forEach((f) => { const to = records[f.relation] || []; records[d.nav].forEach((r, i) => { if (to.length) r.values[f.id] = to[i % to.length].id; }); }));
  W.write({ trade: t, records });
  return defs.length;
}, { TITLES, POOL, TEXT, late });

/** A data file for one nav: the trades that own the page, and the sheets written before it opens. */
export const twData = (stores) => ({ stores, prepare: async (page) => { await fill(page); const t = await page.evaluate(() => { const v = window.KiwiVenue?.getCurrentVenueData?.() || {}; return v.subtype || v.type || ''; }); if (/traiteur|pizzeria/.test(t)) await till(page); } });

/** The counter's own books (events, delivery orders, credit book), read by the « Depuis la caisse » card: invented, local, read-only. */
export const till = (page) => page.evaluate(() => {
  const d = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), iso = (n) => new Date(Date.now() - n * 864e5).toISOString();
  const tr = (amount, paid, due) => ({ amount, paid, due: d(due), pct: paid ? 30 : 70 });
  const doc = { verticals: {
    traiteur: { data: { events: [
      { id: 'ev-1', status: 'devis', devisRef: 'D-2026-14', name: 'Mariage Alaoui', client: 'Famille Alaoui', date: d(20), guests: 220, tranches: [tr(12000, false, 5), tr(28000, false, 20)] },
      { id: 'ev-2', status: 'devis', devisRef: 'D-2026-15', name: 'Séminaire Atlas, deux jours, déjeuners et pauses café', client: 'Atlas Conseil', date: d(9), guests: 60, tranches: [tr(9000, false, 4)] },
      { id: 'ev-3', status: 'confirme', name: 'Anniversaire Kenza', client: 'Kenza Berrada', date: d(6), guests: 40, tranches: [tr(2500, true, -10), tr(5000, false, -3)] },
      { id: 'ev-4', status: 'acompte', name: 'Cocktail inauguration', client: 'Galerie Médina', date: d(12), guests: 90, tranches: [tr(4000, true, -2), tr(6000, false, 8)] },
    ] } },
    pizzeria: { customers: [], data: { orders: [
      { id: 'P-301', mode: 'livraison', createdAt: Date.now() - 36e5, address: 'Rue Moulay Youssef 12', zoneSnap: { label: 'Centre', fee: 10 }, lines: [{ unit: 70, qty: 2 }], jobs: [{ status: 'four' }, { status: 'file' }], pay: { paid: 0 } },
      { id: 'P-302', mode: 'livraison', createdAt: Date.now() - 18e5, address: 'Avenue Hassan II 4', zoneSnap: { label: 'Corniche', fee: 15 }, lines: [{ unit: 85, qty: 1 }], jobs: [{ status: 'prete' }], delivery: { departedAt: Date.now() - 6e5 }, pay: { paid: 100 } },
    ] } },
    epicerie: { data: { carnet: [
      { id: 'c-1', name: 'Fatima-Zahra Benkirane', phone: '0612345678', hist: [{ id: 'h1', type: 'debt', amt: 12.5, at: iso(3) }] },
      { id: 'c-2', name: 'Si Mohammed El Alaoui, quincaillerie du marché central', phone: '0661000000', hist: [{ id: 'h2', type: 'debt', amt: 350, at: iso(45) }, { id: 'h4', type: 'pay', amt: 250, at: iso(10) }, { id: 'h5', type: 'debt', amt: 80.75, at: iso(2) }] },
    ] } },
  } };
  window.KiwiEnv = Object.assign(window.KiwiEnv || {}, { isReal: () => true });
  const VS = window.KiwiVerticalState; if (VS && VS.store) VS.store.get = () => doc;
  return !!VS;
});
