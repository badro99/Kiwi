/* Commerces inventés pour les captures du site (tools/capture-site-shots.mjs).
 *
 * La démo livrée n'a un tableau de bord que pour le restaurant (Café Atlas) et
 * la boutique (Maison Mansour). Pour l'épicerie, la déco, l'hôtel et le
 * pressing, la capture ouvre le vrai tableau de bord d'un commerçant, servi par
 * les réponses d'API fabriquées ici : une matinée de ventes, la veille pour la
 * comparaison, un carnet de clients, et pour l'hôtel ses chambres et ses
 * séjours. Les chiffres affichés sont donc calculés par Kiwi, pas dessinés.
 * Aucun nom, prix ni client ne vient d'un commerce réel. */
import { hotelPerformance, performanceWindow, occupancyForecast, roomInventory } from '../functions/api/hotel/_performance.js';

const DAY = 86400000;
const L = (fr, en, ar) => ({ fr, en, ar });

/* [nom, catégorie, prix, coût, poids] */
const STORES = {
  epicerie: {
    name: 'Épicerie Al Baraka', perDay: 118, cash: 0.78, items: [
      [L('Pain rond', 'Round bread', 'خبز مدور'), L('Boulangerie', 'Bakery', 'مخبزة'), 1.5, 1.2, 9],
      [L('Lait demi-écrémé 1 L', 'Semi-skimmed milk 1 L', 'حليب 1 لتر'), L('Frais', 'Fresh', 'طازج'), 8, 6.9, 8],
      [L('Œufs, plateau de 30', 'Eggs, tray of 30', 'بيض 30 حبة'), L('Frais', 'Fresh', 'طازج'), 42, 37, 4],
      [L('Huile de table 5 L', 'Cooking oil 5 L', 'زيت المائدة 5 لتر'), L('Épicerie', 'Grocery', 'بقالة'), 89, 80, 3],
      [L('Sucre 2 kg', 'Sugar 2 kg', 'سكر 2 كغ'), L('Épicerie', 'Grocery', 'بقالة'), 15, 13.2, 5],
      [L('Thé vert 200 g', 'Green tea 200 g', 'شاي أخضر 200 غ'), L('Épicerie', 'Grocery', 'بقالة'), 18, 14, 4],
      [L('Farine 5 kg', 'Flour 5 kg', 'دقيق 5 كغ'), L('Épicerie', 'Grocery', 'بقالة'), 36, 31, 3],
      [L('Eau minérale 5 L', 'Mineral water 5 L', 'ماء معدني 5 لتر'), L('Boissons', 'Drinks', 'مشروبات'), 13, 10.5, 6],
      [L('Olives vertes 500 g', 'Green olives 500 g', 'زيتون أخضر 500 غ'), L('Frais', 'Fresh', 'طازج'), 16, 11, 4],
      [L('Lessive 3 kg', 'Laundry powder 3 kg', 'مسحوق غسيل 3 كغ'), L('Entretien', 'Household', 'تنظيف'), 52, 43, 2],
    ], basket: [1, 4],
  },
  maison: {
    name: 'Dar Zellige', perDay: 26, cash: 0.34, items: [
      [L('Tapis berbère 160 × 230', 'Berber rug 160 × 230', 'زربية أمازيغية 160 × 230'), L('Tapis', 'Rugs', 'زرابي'), 1890, 1020, 2],
      [L('Vase en céramique', 'Ceramic vase', 'مزهرية خزفية'), L('Décoration', 'Decor', 'ديكور'), 320, 145, 6],
      [L('Service à thé, 12 pièces', 'Tea set, 12 pieces', 'طقم شاي 12 قطعة'), L('Arts de la table', 'Tableware', 'أدوات المائدة'), 480, 235, 5],
      [L('Lampe en laiton', 'Brass lamp', 'مصباح نحاسي'), L('Luminaires', 'Lighting', 'إنارة'), 690, 340, 3],
      [L('Coussin brodé', 'Embroidered cushion', 'وسادة مطرزة'), L('Textile', 'Textiles', 'نسيج'), 180, 78, 8],
      [L('Miroir doré', 'Gold mirror', 'مرآة ذهبية'), L('Décoration', 'Decor', 'ديكور'), 750, 390, 2],
      [L('Plateau gravé', 'Engraved tray', 'صينية منقوشة'), L('Arts de la table', 'Tableware', 'أدوات المائدة'), 260, 120, 5],
      [L('Bougie parfumée', 'Scented candle', 'شمعة معطرة'), L('Décoration', 'Decor', 'ديكور'), 95, 38, 8],
    ], basket: [1, 3],
  },
  pressing: {
    name: 'Pressing Al Amal', perDay: 44, cash: 0.58, items: [
      [L('Chemise', 'Shirt', 'قميص'), L('Pressing', 'Pressing', 'كي'), 15, 4, 10],
      [L('Costume 2 pièces', 'Two-piece suit', 'بدلة قطعتين'), L('Nettoyage à sec', 'Dry cleaning', 'تنظيف جاف'), 60, 19, 5],
      [L('Djellaba', 'Djellaba', 'جلابة'), L('Tenues traditionnelles', 'Traditional wear', 'ملابس تقليدية'), 45, 14, 6],
      [L('Caftan', 'Caftan', 'قفطان'), L('Tenues traditionnelles', 'Traditional wear', 'ملابس تقليدية'), 90, 30, 3],
      [L('Robe', 'Dress', 'فستان'), L('Nettoyage à sec', 'Dry cleaning', 'تنظيف جاف'), 40, 13, 5],
      [L('Pantalon', 'Trousers', 'سروال'), L('Pressing', 'Pressing', 'كي'), 18, 5, 8],
      [L('Couette 2 places', 'Double duvet', 'لحاف لشخصين'), L('Linge de maison', 'Household linen', 'بياضات'), 70, 24, 3],
      [L('Rideaux, la paire', 'Curtains, pair', 'زوج ستائر'), L('Linge de maison', 'Household linen', 'بياضات'), 85, 28, 2],
    ], basket: [1, 4],
  },
  hotel: {
    name: 'Riad Yasmina', perDay: 34, cash: 0.3, items: [
      [L('Petit-déjeuner', 'Breakfast', 'فطور'), L('Restaurant', 'Restaurant', 'مطعم'), 85, 27, 8],
      [L('Dîner au patio', 'Patio dinner', 'عشاء في الفناء'), L('Restaurant', 'Restaurant', 'مطعم'), 240, 78, 5],
      [L('Hammam et gommage', 'Hammam and scrub', 'حمام وتقشير'), L('Spa', 'Spa', 'سبا'), 320, 90, 4],
      [L('Thé à la menthe', 'Mint tea', 'أتاي بالنعناع'), L('Bar', 'Bar', 'مشروبات'), 25, 5, 7],
      [L('Transfert aéroport', 'Airport transfer', 'نقل المطار'), L('Services', 'Services', 'خدمات'), 250, 150, 3],
      [L('Massage 60 min', '60 min massage', 'تدليك 60 دقيقة'), L('Spa', 'Spa', 'سبا'), 450, 160, 2],
    ], basket: [1, 2],
  },
};
const PEOPLE = L(
  ['Salma Idrissi', 'Youssef Tahiri', 'Hind Lahlou', 'Karim Bennis', 'Nadia Amrani', 'Omar Berrada', 'Imane Chraibi', 'Mehdi Alaoui', 'Sofia Naciri', 'Rachid Fassi', 'Leïla Mansouri', 'Anas Kettani', 'Zineb Ouazzani', 'Hamza Sefrioui'],
  ['Salma Idrissi', 'Youssef Tahiri', 'Hind Lahlou', 'Karim Bennis', 'Nadia Amrani', 'Omar Berrada', 'Imane Chraibi', 'Mehdi Alaoui', 'Sofia Naciri', 'Rachid Fassi', 'Leila Mansouri', 'Anas Kettani', 'Zineb Ouazzani', 'Hamza Sefrioui'],
  ['سلمى الإدريسي', 'يوسف الطاهري', 'هند لحلو', 'كريم بنيس', 'نادية العمراني', 'عمر برادة', 'إيمان الشرايبي', 'مهدي العلوي', 'صوفيا الناصري', 'رشيد الفاسي', 'ليلى المنصوري', 'أنس الكتاني', 'زينب الوزاني', 'حمزة الصفريوي']);

/* Un tirage reproductible : la même commande donne la même image. */
function dice(seed) {
  let s = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
/* L'affluence d'une journée de commerce, heure par heure, de 8 h à 21 h. */
const RUSH = [3, 5, 7, 9, 10, 8, 6, 6, 8, 11, 12, 11, 8, 4];

function draw(store, trade, locale, now, seed) {
  const rnd = dice(trade + seed);
  const total = RUSH.reduce((a, b) => a + b, 0);
  const pool = store.items.flatMap((it, i) => Array(it[4]).fill(i));
  const midnight = new Date(now); midnight.setHours(0, 0, 0, 0);
  const rows = [];
  for (let back = 8; back >= 0; back--) {
    const day = midnight.getTime() - back * DAY;
    const size = Math.round(store.perDay * (back === 0 ? 1.1 : 0.92 + rnd() * 0.12));
    for (let i = 0; i < size; i++) {
      let slot = rnd() * total, h = 0;
      while (slot > RUSH[h]) slot -= RUSH[h++];
      const ts = Math.round(day + (8 + h + rnd()) * 3600000);
      if (ts > now - 60000) continue;
      const lines = [];
      const count = store.basket[0] + Math.floor(rnd() * (store.basket[1] - store.basket[0] + 1));
      while (lines.length < count) {
        const it = store.items[pool[Math.floor(rnd() * pool.length)]];
        if (lines.some((l) => l.name === it[0][locale])) continue;
        const qty = it[2] < 50 && rnd() < 0.35 ? 2 : 1;
        lines.push({ name: it[0][locale], qty, total: it[2] * qty, cat: it[1][locale], itemId: 'i' + store.items.indexOf(it), unitCost: it[3] });
      }
      const amount = lines.reduce((a, l) => a + l.total, 0);
      rows.push({ ts, amount, amount_cents: Math.round(amount * 100), method: rnd() < store.cash ? 'cash' : 'card', label: '', channel: 'counter', lines, seller: PEOPLE[locale][Math.floor(rnd() * 2)] });
    }
  }
  rows.sort((a, b) => a.ts - b.ts);
  rows.forEach((r, i) => { r.cursor = i + 1; r.id = `${trade}-${i + 1}`; r.ref = `T-${String(1001 + i)}`; });
  return rows;
}

/* Le premier tirage qui ressemble à une bonne journée ordinaire : un peu mieux
 * que la veille à la même heure, sans écart de vitrine. Les ventes ne dépendent
 * pas de la langue : les trois images montrent les mêmes chiffres. */
function ledger(store, trade, locale, now) {
  const part = (rows, back, later = 0) => rows.filter((r) => r.ts <= now - back * DAY + later * 3600000 && r.ts > now - back * DAY - 9 * 3600000);
  const sum = (rows) => rows.reduce((a, r) => a + r.amount, 0);
  const between = (x, lo, hi) => x >= lo && x <= hi;
  for (let seed = 0; seed < 20000; seed++) {
    const rows = draw(store, trade, locale, now, seed);
    const a = part(rows, 0), b = part(rows, 1), card = (l) => l.filter((r) => r.method === 'card').length / l.length;
    /* Le graphique compare à l'heure entamée, l'objectif à la semaine passée : mêmes bornes sages. */
    if (!between(sum(a) / sum(part(rows, 1, 1)), 1.02, 1.12) || !between(sum(a) / sum(part(rows, 7)), 1.02, 1.2)) continue;
    if (between(sum(a) / sum(b), 1.05, 1.16) && between(a.length / b.length, 1.01, 1.09) && between(card(a) - card(b), -0.04, 0.06)) return rows;
  }
  throw new Error('aucun tirage ne convient pour ' + trade);
}

/* Le carnet : les habitués d'abord, puis deux visages nouveaux du jour. */
function book(trade, locale, now) {
  const rnd = dice(trade + 'clients');
  return PEOPLE[locale].map((name, i) => {
    const visits = i < 10 ? 3 + Math.floor(rnd() * 9) : 1;
    const history = Array.from({ length: visits }, (_, v) => ({ ts: now - (i + 1) * 1500000 - v * (2 + Math.floor(rnd() * 5)) * DAY, amount: 60 + Math.round(rnd() * 240), method: 'card', ref: `${trade}-c${i}-${v}` })).map((h) => ({ ...h, createdAt: h.ts }));
    return { id: `${trade}-c${i}`, name, phone: '', points: visits * 12, stamps: 0, visits, spend: history.reduce((a, h) => a + h.amount, 0), purchase_history: history,
      firstSeen: history[visits - 1].ts, lastSeen: history[0].ts, first_seen: history[visits - 1].ts, last_seen: history[0].ts, updated_ts: 1, srv_ts: 1 };
  });
}

function hotel(locale, now) {
  const ymd = (t) => new Date(t).toLocaleDateString('en-CA');
  const type = { id: 'type:double', name: L('Chambre double', 'Double room', 'غرفة مزدوجة')[locale], rate: 980, maxGuests: 2, public: true, updatedAt: 1 };
  const rooms = Array.from({ length: 14 }, (_, i) => ({ id: 'room:' + (i + 1), n: i + 1, typeId: type.id, typeName: type.name, floorId: 'f0', rate: null, status: i > 10 ? 'sale' : 'occ', hk: i > 10 ? 'dirty' : 'clean', guest: null, updatedAt: 1 }));
  const doc = { v: 4, rooms, roomTypes: [type], floors: [{ id: 'f0', name: 'Patio', order: 0, updatedAt: 1 }], views: [], customCharacteristics: [], folios: {}, roomAudits: [], baseRate: 980, updatedAt: 2 };
  const stays = [];
  const stay = (room, from, nights, rate) => stays.push({ id: `s-${stays.length}`, check_in: ymd(now + from * DAY), check_out: ymd(now + (from + nights) * DAY), status: from < 0 ? (from + nights <= 0 ? 'completed' : 'checked_in') : 'confirmed', total: rate * nights, raw_json: '{}', room });
  for (let r = 1; r <= 7; r++) stay(r, -2, 4, 980 + (r % 3) * 110);
  for (let r = 8; r <= 12; r++) stay(r, 0, 2, 1050 + (r % 2) * 130);
  for (let r = 8; r <= 10; r++) stay(r, -3, 3, 940);
  return { doc, stays };
}

/* Un marchand complet : ce que l'API répond, et ce que son navigateur a déjà. */
export function syntheticStore(trade, locale, now) {
  const store = STORES[trade];
  const merchant = 'site-' + trade;
  const type = trade === 'hotel' ? 'hotel' : 'boutique';
  const owner = PEOPLE[locale][0];
  const code = String(1000 + Math.floor(Math.random() * 9000));
  const sales = ledger(store, trade, locale, now);
  const clients = book(trade, locale, now);
  const routes = {
    'GET /api/me': { authenticated: true, onboarded: true, name: owner, business: store.name, type: trade, stores: [{ merchant, name: store.name, type: trade }] },
    'GET /api/config': { name: store.name, type: trade, plan: 'pro', planExplicit: true, features: { crm: true, loyalty: true }, pins: [{ name: owner, role: 'owner' }] },
    'POST /api/pin/verify': (body) => (body.pin === code ? { ok: true, staff: { id: 'st_owner', name: owner, role: 'owner' }, merchant } : null),
    'GET /api/feed': (_, q) => {
      if (q.get('changes') === '1') return { merchant, changes: [], complete: true };
      if (q.get('voids') === '1') return { merchant, sales: [], voided: [] };
      const limit = Math.min(500, Number(q.get('limit')) || 50);
      const page = sales.filter((s) => s.cursor > (Number(q.get('since')) || 0)).slice(0, limit);
      return { merchant, sales: page, cursor: page.length ? page[page.length - 1].cursor : Number(q.get('since')) || 0, limit, voided: [], changeFence: 0, tillSeen: now, now };
    },
    'GET /api/clients': { merchant, clients, cursor: 1, more: false },
    'POST /api/store': { ok: true, rev: 3 },
    'POST /api/config': { ok: true },
    'GET /api/operations': (_, q) => (q.get('view') === 'whoami' ? { merchant, kind: 'owner', role: 'owner' } : { orders: [] }),
  };
  const storage = { kiwiLiveMerchant: merchant, kiwiDemos: '0', ['kiwiFirstSale:' + merchant]: '1', kiwiKpiLayout: JSON.stringify({ boutique: ['tx', 'panier', 'revenue', 'profit', 'ratio'] }) };
  if (trade === 'hotel') {
    const { doc, stays } = hotel(locale, now);
    const inventory = roomInventory(doc);
    routes['GET /api/store'] = (_, q) => (q.get('feature') === 'rooms' ? { ok: true, rev: 2, data: doc } : null);
    routes['GET /api/hotel/performance'] = (_, q) => {
      const w = performanceWindow(q.get('from'), q.get('to'));
      return { ok: true, coverage: 'ledger', ...hotelPerformance(stays, w, inventory), ...(q.get('forecast') === '1' ? { forecast: occupancyForecast(stays, inventory, w.from) } : {}) };
    };
    storage['kiwi:hotel-rooms:v2:v-' + merchant] = JSON.stringify(doc);
  }
  return { merchant, type, code, clients, routes, storage };
}
