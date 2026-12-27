/* Invented online orders: three to confirm (one with a long name, many items, a large amount), one confirmed, one declined. */
const T = Date.UTC(2026, 11, 16, 10);
const line = (title, quantity, unitCents, o = {}) => ({ title, quantity, unitCents, size: 'TU', color: '', ...o });
const order = (id, number, status, customer, lines, o = {}) => ({ id, number, status, createdTs: T - Number(id.slice(-1)) * 3600000, customer,
  lines, totalCents: lines.reduce((n, l) => n + l.unitCents * l.quantity, 0) + (o.deliveryCents || 0), ...o });
const orders = [
  order('wo-1', 'W-1041', 'pending', { name: 'Fatima Zahra El Idrissi Ben Abdelkader', phone: '0600000001', city: 'Casablanca', address: '12 rue des Orangers, appartement 4, résidence Les Jardins', note: 'Sonner deux fois' }, [line('Caftan Signature Mansour', 1, 350000, { size: 'M', color: 'Émeraude' }), line('Foulard soie', 3, 24000), line('Babouche brodée femme', 2, 35000, { size: '38' }), line('Broche perles', 2, 18000), line('Cabas berbère', 1, 42000)], { deliveryCents: 3500, discountCents: 20000 }),
  order('wo-2', 'W-1042', 'pending', { name: 'Omar Test', phone: '0600000002', city: 'Rabat', address: '3 avenue Demo' }, [line('Châle laine', 1, 32000)]),
  order('wo-3', 'W-1043', 'pending', { name: 'Salma Demo', phone: '0600000003', city: 'Tanger', address: '8 rue Exemple' }, [line('Takchita Mariage', 1, 450000, { size: 'L' })], { deliveryCents: 0 }),
  order('wo-4', 'W-1039', 'confirmed', { name: 'Youssef Demo', phone: '0600000004', city: 'Marrakech', address: '5 derb Exemple' }, [line('Babouche enfant', 2, 18000, { size: '28' })]),
  order('wo-5', 'W-1038', 'declined', { name: 'Nadia Demo', phone: '0600000005', city: 'Fès', address: '9 rue Exemple' }, [line('Mdamma dorée', 1, 65000)], { reason: 'Adresse introuvable' }),
];
const pieces = [
  { slug: 'lampe-atlas', name: 'Lampe Atlas en laiton', marque: 'Atelier Demo', photo: '' },
  { slug: 'plateau-fes', name: 'Grand plateau de service en cuivre martelé de Fès', marque: 'Atelier Demo', photo: '' },
  { slug: 'tapis-beni', name: 'Tapis Beni Ourain', marque: 'Atelier Demo', photo: '' },
];
export default {
  stores: ['boutique'],
  /* « Relier » n'existe que pour l'établissement dont le site est sur mesure (CUSTOM_SITES) : la page se mesure donc chez lui, données inventées. */
  storage: { kiwiLiveMerchant: 'maison-demo' },
  routes: {
    'GET /api/shop/orders': { ok: true, enabled: true, orders },
    'GET /api/store': { ok: true, rev: 3, data: { site: 'https://demo.example/boutique/', links: {}, enabled: true, name: 'Maison Mansour', slug: 'maison-demo', shipping: { feeMAD: 35, freeFromMAD: 500 }, coupons: { BIENVENUE: 10 }, bundles: { 2: 5, 3: 10 }, accent: '#0B6E4F' } },
    'GET /api/receivables': { ok: true, merchant: 'maison-demo', summary: { collectedCents: 1250000, collectedCount: 14, dueCents: 480000, dueCount: 5, toConfirmCount: 3, returnedCents: 90000, returnedCount: 1 } },
    'GET /api/channel/keys': { ok: true, keys: [] },
  },
  prepare: async (page) => {
    await page.evaluate((p) => {
      window.KiwiCloudDoc = window.KiwiCloudDoc || {}; window.KiwiCloudDoc.currentSlug = () => 'la-maison-en-vogue';
      const f = window.fetch.bind(window);
      window.fetch = (u, o) => String(u).endsWith('pieces.json') ? Promise.resolve(new Response(JSON.stringify({ pieces: p }), { status: 200, headers: { 'Content-Type': 'application/json' } })) : f(u, o);
    }, pieces);
    await page.addStyleTag({ content: '.wl img{opacity:0}' });
  },
  steps: ['[data-action="wo-tab"][data-arg="orders"]', '[data-action="wo-filter"][data-arg="confirmed"]', '[data-action="wo-filter"][data-arg="declined"]', '[data-action="wo-tab"][data-arg="link"]', '[data-action="wo-tab"][data-arg="settings"]'],
};
