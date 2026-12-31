// Kiwi AI · les lignes d'un commerce, lues dans D1 pour les recherches de l'assistant.
//
// Une « boutique » ouverte ici répond à une douzaine de questions simples (les
// tickets par heure, les articles vendus, les dépenses, l'équipe…), déjà
// additionnées par la base. Les recherches de assets/kiwi-ai/core/ n'en savent
// pas plus : elles tournent aussi sur la boutique de démonstration, dans le
// navigateur, qui répond aux mêmes questions.
//
// Les ventes passent par les requêtes des Rapports (_reports-sql.js) : mêmes
// ventes comptées, mêmes remboursements, même journée commerciale, donc les
// mêmes chiffres que le reste du tableau de bord. L'appelant a déjà prouvé que
// le commerce est le sien (tenantFor) ; rien ici ne choisit un commerce.
//
// Un code du personnel ne sort jamais d'ici : l'équipe est relue champ par champ.
import { baseCte, LINES_CTE } from '../_reports-sql.js';
import { catalogCosts } from '../_reports-costs.js';
import { businessBoundary, addBusinessDays, businessDate, validZone, DEFAULT_CUTOFF, DEFAULT_ZONE } from '../_business-day.js';
import { firstSaleTs, rowsFor, overheadsOf } from '../_overheads.js';
import { payrollFigures } from '../_payroll-rule.js';
import { carnetDebtors, clientDebtors } from '../_credit-accounts.js';
import { invoiceDebtors } from '../invoices/_summary.js';
import { owing } from '../../../assets/kiwi-ai/core/owing.mjs';
import { calendarFeatures, nextRamadan } from '../_forecast-calendar.js';
import { loadParts } from '../_catalog-parts.js';
import { Countries } from '../_country.js';
import { LIVE, settleDebts } from '../_ledger.js';
import { OPEN_STATUSES, effectiveDue } from '../_cheques.js';
import Charges from '../../../assets/charges-engine.js';
import Former from '../../../assets/team/former.js';
import PayRule from '../../../assets/team/pay-rule.js';
import { vatShare } from '../../../assets/kiwi-ai/core/settle.mjs';
import { hoursOf, within as inHours } from '../../../assets/kiwi-ai/core/clock.mjs';
import { covers } from '../../../assets/kiwi-ai/core/channel.mjs';

const parse = (s, /** @type {any} */ d = null) => { try { const v = JSON.parse(s); return v == null ? d : v; } catch (_) { return d; } };
const str = (v, n = 80) => String(v == null ? '' : v).slice(0, n);
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
/* Un vieux document garde parfois une ligne vide, un article sans nom, une liste devenue autre chose. C'est écarté ici, une fois : plus loin, un
 * article est un objet qui a un nom, un stock a une unité (« unité », comme la page Stock), une recette a des quantités. */
const things = (L) => (Array.isArray(L) ? L.filter((x) => x && typeof x === 'object' && !Array.isArray(x)) : []), object = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const named = (L) => things(L).filter((x) => /^(?:string|number)$/.test(typeof x.name) && String(x.name).trim()).map((x) => (typeof x.name === 'string' ? x : { ...x, name: String(x.name) }));
const each = (o, fn) => Object.fromEntries(Object.entries(object(o)).map(([k, v]) => [k, fn(object(v))]));
const CLEAN = {
  stock: (d) => ({ ...d, items: named(d.items).map((x) => (x.unit && typeof x.unit === 'string' ? x : { ...x, unit: 'unité' })) }),
  costs: (d) => ({ ...d, recipes: each(d.recipes, (r) => ({ ...r, lines: things(r.lines).map((l) => ({ ...l, qty: num(l.qty) })) })) }),
  hours: (d) => ({ ...d, week: each(d.week, (x) => ({ ...x, periods: things(x.periods) })), exceptions: things(d.exceptions).map((x) => ({ ...x, periods: things(x.periods) })) }),
};

/* Quatre ans et un mois de charges au plus, comme la règle partagée (_overheads.js, 1 500 jours). */
const MAX_COST_DAYS = 1490;
/* [from, to] découpé par mois : [[2026-11-01, 2026-11-30], [2026-12-01, 2026-12-24]]. */
export function monthsOf(from, to) { const out = []; for (let a = from; a <= to;) { const [y, m] = a.split('-').map(Number), end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); out.push([a, end < to ? end : to]); a = addBusinessDays(end, 1); } return out; }
/* Les mêmes documents relus pour chaque mois : la même demande ne part qu'une fois. Lectures seules. */
function readOnce(db) {
  const seen = new Map(), st = (sql, args) => ({ bind: (...x) => st(sql, x), ...Object.fromEntries(['first', 'all'].map((k) => [k, (...c) => { const key = JSON.stringify([k, sql, args, c]); if (!seen.has(key)) seen.set(key, db.prepare(sql).bind(...args)[k](...c)); return seen.get(key); }])) });
  return { prepare: (sql) => st(sql, []) };
}

export async function openShop(env, merchant, /** @type {any} */ { now = Date.now(), buckets } = {}) {
  const db = env.DB, memo = new Map(), calm = { ...env, DB: readOnce(db) };
  const once = (key, fn) => { if (!memo.has(key)) memo.set(key, fn()); return memo.get(key); };
  const rows = async (sql, ...args) => ((await db.prepare(sql).bind(...args).all()) || {}).results || [];
  const soft = async (fn, d) => { try { return await fn(); } catch (_) { return d; } };

  const cfg = (await soft(() => db.prepare('SELECT * FROM merchant_config WHERE merchant = ?').bind(merchant).first(), null)) || {};
  const zone = validZone(cfg.timezone) || DEFAULT_ZONE, c0 = cfg.business_cutoff;
  const cutoff = Number.isInteger(c0) && c0 >= 0 && c0 <= 12 ? c0 : DEFAULT_CUTOFF;
  const today = businessDate(now, cutoff, zone), country = Countries.normalize(cfg.country);
  const flags = parse(cfg.features, {}) || {}, mine = [...new Set([merchant, ...(buckets || [])])].slice(0, 2);
  const starts = new Map(), start = (day) => { let v = starts.get(day); if (v === undefined) starts.set(day, v = businessBoundary(day, cutoff, zone)); return v; };
  /* L'heure d'une tranche UTC, comme hourClock (_reports-period.js), en ne cherchant le début que d'une journée à la fois : quinze fois moins de calcul sur un an. */
  const hours = new Map(), clock = (h) => {
    let r = hours.get(h); if (r) return r;
    const ts = h * 3600000; let day = new Date(ts - cutoff * 3600000).toISOString().slice(0, 10);
    while (ts < start(day)) day = addBusinessDays(day, -1); while (ts >= start(addBusinessDays(day, 1))) day = addBusinessDays(day, 1);
    r = { day, hour: (cutoff + Math.floor((ts - start(day)) / 3600000)) % 24 }; hours.set(h, r); return r;
  };

  /* Les ventes de [from, to] en journées commerciales, bornées à maintenant. */
  const costs = () => once('costs', () => soft(() => catalogCosts(env, [{ merchant }]), []));
  async function query(from, to, tail, extra = [], withCosts = false) {
    const cur = { from: start(from), to: Math.min(start(addBusinessDays(to, 1)), Math.max(now, start(from))) };
    const base = baseCte({ sites: [{ buckets: mine, cur, prev: { from: cur.from, to: cur.from }, atSale: flags.revenueAtSale === true }], costs: withCosts ? await costs() : [] });
    return rows(base.sql + tail, ...base.args, ...extra);
  }
  /* Une taille vendue de plus qu'elle n'a été reçue se lit −1 sur les pages de stock : le dernier comptage et ce qui l'a suivi. `stock`, lui, s'arrête à zéro. */
  const under = (c) => { const by = new Map(); for (const v of c.variants || []) if (v && !(num(v.stock) > 0)) by.set(v.id, { v, n: num(v.base ?? v.stock), at: num(v.baseAt || v.stockAt) }); for (const m of c.moves || []) { const s = m && by.get(m.vid); if (s && num(m.at) > s.at) s.n += num(m.d); } for (const { v, n } of by.values()) if (n < 0) v.under = Math.round(n); return c; };
  const timed = (list) => list.map((r) => ({ ...r, ...clock(r.h) }));
  const CENTS = `SUM(CASE WHEN rf = 0 THEN 1 ELSE 0 END) AS n, SUM(CASE WHEN rf = 0 THEN c ELSE 0 END) AS pos, SUM(rf) AS nref, SUM(CASE WHEN rf = 1 THEN -c ELSE 0 END) AS neg,
    SUM(CASE WHEN rf = 0 THEN disc ELSE 0 END) AS disc, SUM(CASE WHEN rf = 0 AND tip > 0 THEN tip ELSE 0 END) AS tips`;
  /* Les filtres permis, chacun une colonne fixe et une valeur liée. */
  const COLS = { seller: (t) => `${t}seller_id`, channel: (t) => `COALESCE(${t}channel, '')`, client: (t) => `${t}client_id`, method: (t) => `COALESCE(${t}method, '')` };
  /* Un canal couvre plusieurs noms (« livraison » : Glovo, Yassir…) : une liste écrite dans le code (core/channel.mjs), jamais du texte reçu. t : la table, « s. ». */
  const where = (f = {}, t = '') => {
    const sql = [], args = [];
    for (const k of Object.keys(f)) {
      if (!COLS[k] || f[k] == null) continue; const col = COLS[k](t);
      if (k === 'channel') { const { names, more } = covers(f[k]), one = `${col} IN (${names.map((x) => `'${x.replace(/[^a-z-]/g, '')}'`).join(', ')})`; sql.push(more ? `(${one} OR ${col} LIKE 'pf%')` : one); } else { sql.push(`${col} = ?`); args.push(String(f[k])); }
    }
    if (Number(f.before) > 0) { sql.push(`${t}ts < ?`); args.push(Number(f.before)); }
    return { sql: sql.map((x) => ' AND ' + x).join(''), args };
  };

  /* Toute période demandée tient dans la vie du commerce : pas avant sa première vente, pas après aujourd'hui, quatre ans au plus. « 1900 » ne lance pas mille lectures. */
  const within = async (a, b, sold = true) => { const to = b > today ? today : b, first = sold ? await shop.firstDay() : null; return [[a, addBusinessDays(today, -MAX_COST_DAYS), first || a].sort().pop(), to]; };
  const shop = {
    merchant, name: str(cfg.name) || merchant, type: str(cfg.type, 40), city: str(cfg.city, 60), plan: str(cfg.plan, 20), country, currency: Countries.currencyOf(country) || 'MAD',
    zone, cutoff, now, today, hour: Math.floor((now - start(today)) / 3600000) + cutoff, minute: Math.floor(((now - start(today)) % 3600000) / 60000), flags,
    calendar: { features: calendarFeatures, nextRamadan },
    start, businessDay: (ts) => businessDate(ts, cutoff, zone),
    /* 14:05, à l'heure du commerce. */
    hm: (ts) => { const m = Math.floor((ts - start(businessDate(ts, cutoff, zone))) / 60000) + cutoff * 60; return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; },

    /* Les tickets, par heure : { day, hour, weekday, n, pos, neg, nref, disc, tips, k? } en centimes. */
    tickets: ({ from, to, by, filter }) => once('t' + JSON.stringify([from, to, by, filter]), async () => {
      const w = where(filter), k = by && COLS[by] ? `${COLS[by]('')} AS k, ${by === 'seller' ? 'MAX(seller_name)' : "''"} AS nm, ` : '';
      return timed(await query(from, to, ` SELECT ${k}CAST(ts / 3600000 AS INTEGER) AS h, ${CENTS} FROM s WHERE 1 = 1${w.sql} GROUP BY h${k ? ', k' : ''}`, w.args));
    }),
    /* Les plus gros tickets d'une période : { cents, ts, day, nm }. */
    topTickets: ({ from, to, filter, days, hours }) => once('g' + JSON.stringify([from, to, filter, days, hours]), async () => {
      const w = where(filter); return (await query(from, to, ` SELECT ts, c, seller_name AS nm FROM s WHERE rf = 0 AND c > 0${w.sql} ORDER BY c DESC, ts DESC LIMIT ${days || hours ? 400 : 5}`, w.args)).map((r) => ({ cents: r.c, ts: r.ts, day: businessDate(r.ts, cutoff, zone), nm: str(r.nm, 60) })).filter((r) => (!days || days.includes(r.day)) && (!hours || inHours(hoursOf(hours), cutoff)(clock(Math.floor(r.ts / 3600000)).hour))).slice(0, 5);
    }),
    /* Les articles : { k, cat, q, net, cost, costed, tickets, loose, day?, hour? } ; net et cost en centimes, retours déduits ; loose : vendu au poids. */
    lines: ({ from: from0, to: to0, by = 'item', time = false, item, cat, filter }) => once('l' + JSON.stringify([from0, to0, by, time, item, cat, filter]), async () => {
      const [from, to] = await within(from0, to0); if (from > to) return [];
      /* Au-delà de six semaines, mois par mois : la même somme, trois fois plus vite, et un mois déjà lu ne se relit pas. */
      const parts = monthsOf(from, to);
      if (parts.length > 1 && addBusinessDays(from, 45) < to) {
        const by_ = new Map(), plus = (x, y) => (x == null ? y : y == null ? x : x + y);
        for (const list of await Promise.all(parts.map(([a, b]) => shop.lines({ from: a, to: b, by, time, item, cat, filter })))) for (const r of list) {
          const key = time ? r.k + '\u0000' + r.day + r.hour : r.k, x = by_.get(key); if (!x) { by_.set(key, { ...r }); continue; }
          for (const k of ['q', 'net', 'cost', 'costed', 'tickets']) x[k] = plus(x[k], r[k]); x.loose = x.loose || r.loose; x.cat = r.cat || x.cat; x.id = r.id || x.id; if (r.nm) x.nm = r.nm;
        }
        return [...by_.values()];
      }
      /* Le filtre vaut pour les ventes et pour les retours : sinon les retours de toute l'équipe se retirent des ventes d'une seule personne. */
      const w = where(filter, 's.'), args = [...w.args, ...w.args], f = w.sql;
      let cte = f ? LINES_CTE.replace('WHERE s.rf = 0', 'WHERE s.rf = 0' + f).replace('WHERE s.rf = 1', 'WHERE s.rf = 1' + f) : LINES_CTE;
      /* Par taille : l'article, sa variante et son nom complet, séparés par un signe que personne ne tape (core/sizes.mjs les relit). */
      if (by === 'variant') cte = cte.replaceAll(' AS ln', " AS ln, CAST(COALESCE(json_extract(j.value, '$.v'), '') AS TEXT) AS vid");
      /* « qui vend le plus de desserts ? » : la personne ou le canal du ticket, à côté de chaque ligne. */
      if (by === 'seller' || by === 'channel') cte = cte.replace(/([01]) AS rf,/g, "$1 AS rf, COALESCE(s.seller_id, '') AS sid, COALESCE(s.seller_name, '') AS snm, COALESCE(s.channel, '') AS chan,");
      let tail = '';
      if (item) { tail += ' AND lower(name) = lower(?)'; args.push(String(item)); }
      if (cat) { tail += ' AND lower(cat) = lower(?)'; args.push(String(cat)); }
      const key = by === 'cat' ? 'cat' : by === 'seller' ? 'sid' : by === 'channel' ? 'chan' : by === 'variant' ? 'name || char(31) || vid || char(31) || ln' : 'name';
      const r = await query(from, to, `${cte} SELECT ${key} AS k, MAX(cat) AS cat, MAX(iid) AS id, ${by === 'seller' ? 'MAX(snm) AS nm, ' : ''}${time ? 'CAST(ts / 3600000 AS INTEGER) AS h, ' : ''}SUM(qq) AS q, SUM(net) AS net, SUM(cost) AS cost,
        SUM(CASE WHEN uc IS NOT NULL THEN net ELSE 0 END) AS costed, COUNT(DISTINCT CASE WHEN rf = 0 THEN id END) AS tickets, MAX(rf = 0 AND q <> CAST(q AS INTEGER)) AS loose FROM v WHERE 1 = 1${tail} GROUP BY ${key}${time ? ', h' : ''}`, args, true);
      return time ? timed(r) : r;
    }),
    /* Le dernier jour où chacun de ces articles s'est vendu, sur quatorze mois : une lecture par mois, la plus récente d'abord, et plus rien dès que tous
     * sont retrouvés. Une lecture par article, c'était 2 691 requêtes pour 200 articles endormis, et D1 en refuse plus de mille. */
    lastSold: (names) => once('z' + JSON.stringify(names), async () => {
      const low = (s) => String(s).replace(/[A-Z]/g, (c) => c.toLowerCase()), left = new Map(names.slice(0, 40).map((n) => [low(n), n])), out = new Map(), [from, to] = await within(addBusinessDays(today, -420), today);
      for (const [a, b] of monthsOf(from, to).reverse()) {
        if (!left.size) break; const ask = [...left.keys()];
        const got = await query(a, b, `${LINES_CTE} SELECT k, MAX(h) AS h FROM (SELECT lower(name) AS k, CAST(ts / 3600000 AS INTEGER) AS h, SUM(qq) AS q FROM v WHERE lower(name) IN (${ask.map(() => '?').join(', ')}) GROUP BY lower(name), h) WHERE q > 0 GROUP BY k`, ask);
        for (const r of timed(got)) { out.set(left.get(r.k), r.day); left.delete(r.k); }
      }
      return out;
    }),
    /* Les encaissements par moyen, un ticket partagé compté sur chacun ; `back` : ce qui a été rendu sur ce moyen, la part
     * rendue en avoir sur « credit », comme les Rapports (_reports-sql.js › refundMethods). */
    methods: ({ from, to, time = false, filter }) => once('m' + JSON.stringify([from, to, time, filter]), async () => { const w = where(filter), h = time ? 'CAST(ts / 3600000 AS INTEGER) AS h, ' : '', r = await query(from, to, ` SELECT ${time ? 'h, ' : ''}m AS k, SUM(a) AS cents, SUM(n) AS n, SUM(r) AS back FROM (
        SELECT ${h}COALESCE(method, '') AS m, c AS a, 1 AS n, 0 AS r FROM s WHERE rf = 0${w.sql} AND (payment_parts IS NULL OR payment_parts = '' OR payment_parts = '[]')
        UNION ALL SELECT ${h}COALESCE(json_extract(p.value, '$.method'), '') AS m, CAST(COALESCE(json_extract(p.value, '$.amountCents'), 0) AS INTEGER) AS a, 1 AS n, 0 AS r
          FROM s, json_each(CASE WHEN json_valid(s.payment_parts) THEN s.payment_parts ELSE '[]' END) p WHERE s.rf = 0${w.sql} AND s.payment_parts IS NOT NULL AND s.payment_parts <> '' AND s.payment_parts <> '[]'
        UNION ALL SELECT ${h}COALESCE(method, '') AS m, 0 AS a, 0 AS n, -b AS r FROM s WHERE rf = 1${w.sql} AND b < 0
        UNION ALL SELECT ${h}'credit' AS m, 0 AS a, 0 AS n, b - c AS r FROM s WHERE rf = 1${w.sql} AND b - c > 0) GROUP BY ${time ? 'h, ' : ''}m ORDER BY cents DESC`, [...w.args, ...w.args, ...w.args, ...w.args]); return time ? timed(r) : r; }),
    /* La première vente : avant elle, Kiwi ne sait rien. */
    firstDay: () => once('first', async () => { const r = await rows(`SELECT MIN(ts) AS t FROM sales WHERE merchant IN (${mine.map(() => '?').join(',')}) AND void_ts IS NULL AND ts <= ?`, ...mine, now); return r[0] && r[0].t ? businessDate(r[0].t, cutoff, zone) : null; }),
    /* Les tickets annulés, par personne et moyen. */
    voids: async ({ from, to, hours: within1 }) => { const r = await rows(`SELECT COALESCE(NULLIF(void_actor_id, ''), seller_id, '') AS id, MAX(COALESCE(NULLIF(seller_name, ''), void_actor, '')) AS name, COALESCE(method, '') AS method, COUNT(*) AS n,
        SUM(COALESCE(amount_cents, amount * 100)) AS cents, MIN(CAST(ts / 3600000 AS INTEGER)) AS h0, MAX(CAST(ts / 3600000 AS INTEGER)) AS h1
      FROM sales WHERE merchant = ? AND void_ts IS NOT NULL AND ts >= ? AND ts < ? GROUP BY id, COALESCE(method, '')${within1 ? ', CAST(ts / 3600000 AS INTEGER)' : ''}`, merchant, start(from), start(addBusinessDays(to, 1))); return within1 ? r.filter((x) => inHours(hoursOf(within1), cutoff)(clock(x.h0).hour)) : r; },

    /* Tous les noms que les ventes portent, vendeurs et annulations, équipe ou pas, depuis la première : une question peut remonter à quelqu'un parti
     * il y a deux ans, et la réponse d'avant l'écrit. Pour les cacher au modèle (_mask.js), jamais pour les montrer. */
    sellers: () => once('sellers', async () => { const at = mine.map(() => '?').join(','); return (await rows(`SELECT DISTINCT n FROM (SELECT seller_name AS n FROM sales WHERE merchant IN (${at}) UNION SELECT void_actor FROM sales WHERE merchant IN (${at}) AND void_ts >= 0) WHERE n <> ''`, ...mine, ...mine)).map((r) => str(r.n, 80)).filter(Boolean); }),
    doc: (feature) => once('d' + feature, async () => { const d = parse(((await rows('SELECT data FROM store_docs WHERE merchant = ? AND feature = ?', merchant, feature))[0] || {}).data, null); return CLEAN[feature] && d ? CLEAN[feature](object(d)) : d; }),
    /* Un plat archivé n'est plus à la carte, mais ses ventes restent lisibles sous son nom (`old`). « Épuisé jusqu'à 18 h » finit à 18 h. */
    menu: () => once('menu', async () => {
      const d = parse(((await rows('SELECT data FROM menus WHERE merchant = ?', merchant))[0] || {}).data); if (!d || !Array.isArray(d.items)) return null;
      const all = named(d.items); return { ...d, cats: things(d.cats), items: all.filter((i) => !i.archived).map((i) => (i.avail === false && i.availUntil > 0 && i.availUntil <= now ? { ...i, avail: true } : i)), old: all.filter((i) => i.archived).map((i) => i.name) };
    }),
    catalog: () => once('catalog', () => soft(async () => { const r = await loadParts(db, merchant, await db.prepare('SELECT data FROM catalogs WHERE merchant = ?').bind(merchant).first()), c = r && r.data ? parse(r.data) : null; return c && under({ ...object(c), products: named(c.products), variants: things(c.variants), categories: named(c.categories), moves: things(c.moves) }); }, null)),
    /* Le coût d'une unité, le même que dans les Rapports : { id: {…}, name: {…} } en dirhams. */
    unitCosts: () => once('uc', async () => { const o = { id: {}, name: {} }; for (const r of await costs()) if (r.k != null) (r.t === 'i' ? o.id : o.name)[r.t === 'i' ? r.i : r.n] = r.k; return o; }),
    /* La TVA du ticket (Réglages) et les taux datés par rayon (Mois comptable). */
    vat: () => once('vat', async () => {
      const v = ((await shop.doc('receipt')) || {}).vat, list = (((await shop.doc('monthreport')) || {}).taxPeriods || []).filter((x) => x && x.category && /^\d{4}-\d{2}-\d{2}$/.test(x.effectiveFrom || ''));
      return { rate: v && v.mode === 'rate' && Number(v.rate) > 0 ? Number(v.rate) : null, included: !v || v.included !== false, periods: list.map((x) => ({ cat: String(x.category), from: x.effectiveFrom, rate: num(x.rate) })) };
    }),
    /* L'équipe : jamais un code, un mot de passe ni un téléphone. `left` : ceux qui sont partis, pour les mois où ils étaient là. `past` : ce que
     * valait la paie avant chaque changement ; `until` : la fin du contrat ou le dernier jour travaillé (core/crew.mjs). */
    team: () => once('team', async () => {
      const d = (await shop.doc('team')) || {}, here = (Array.isArray(d.members) ? d.members : []).filter((x) => x && x.id && !Former.isOver(x, today)), rate = (x) => ({ pay: num(x.baseSalary), hourly: num(x.hourlyRate), week: num(x.contractHours) || 44 });
      const one = (x) => { const last = str(x.lastDay, 10), past = PayRule.history(x).slice(-60).map((s) => ({ before: s.before, ...rate(s) })); return { id: str(x.id), first: str(x.firstName, 40), name: str(`${x.firstName || ''} ${x.lastName || ''}`.trim(), 80), job: str(x.function, 40), contract: str(x.contract, 20), from: str(x.startDate, 10), until: [str(x.endDate, 10), last].filter(Boolean).sort()[0] || '', ...rate(x), ...(last ? { last } : {}), ...(past.length ? { past } : {}) }; };
      return { members: here.map(one), left: Former.everyone(d).filter((x) => !here.includes(x)).map(one), hours: d.hours && typeof d.hours === 'object' ? d.hours : {}, shifts: d.shifts && typeof d.shifts === 'object' ? d.shifts : {} };
    }),
    /* La règle de paie d'Équipe, prêtée aux calculs : la même que les Rapports. */
    payRule: payrollFigures,
    /* Qui a pointé et n'est pas reparti : un nom et une heure, jamais un appareil ni un lieu. */
    onShift: () => once('shift', async () => { const L = ((await shop.doc('attendance')) || {}).entries, E = Array.isArray(L) ? L : []; return { used: E.length > 0, rows: E.filter((e) => e && !e.outTs && num(e.inTs) > now - 20 * 36e5 && num(e.inTs) <= now).map((e) => ({ id: str(e.staffId), since: num(e.inTs), paused: (Array.isArray(e.breaks) ? e.breaks : []).some((b) => b && b.inTs && !b.outTs) })) }; }),
    /* Le premier pointage de chaque journée, par personne, et ses allées et venues : des heures, jamais un appareil ni un lieu. */
    punches: () => once('punches', async () => { const L = ((await shop.doc('attendance')) || {}).entries, m = new Map(), all = new Map(); for (const e of Array.isArray(L) ? L : []) { const ts = num(e && e.inTs), out = num(e && e.outTs); if (!(ts > 0) || ts > now) continue; const k = `${str(e.staffId)} ${businessDate(ts, cutoff, zone)}`; if (!m.has(k) || ts < m.get(k)) m.set(k, ts); if (out > ts && out <= now) all.set(k, [...(all.get(k) || []), { in: ts, out, breaks: (Array.isArray(e.breaks) ? e.breaks : []).map((b) => [num(b && b.inTs), num(b && b.outTs)]).filter(([x, y]) => x > 0 && y > x) }]); } return { used: m.size > 0, spans: (id, day) => all.get(`${id} ${day}`) || [], at: (id, day) => { const ts = m.get(`${id} ${day}`); return ts ? shop.hm(ts) : null; } }; }),
    /* Les tables assises en ce moment, et ce qu'elles ont commandé (functions/api/order/_queue-tables.js les ouvre et les ferme). null : cette base n'en tient pas. */
    tables: () => once('tables', () => soft(async () => (await rows(`SELECT s.table_no AS no, s.opened_ts AS since, (SELECT COALESCE(SUM(o.total), 0) FROM orders o WHERE o.merchant = s.merchant AND o.session_id = s.id AND o.cancel_ts IS NULL AND o.status <> 'rejected') AS total
      FROM table_sessions s WHERE s.merchant = ? AND s.status = 'open' AND s.mode = 'table' AND s.opened_ts >= ? ORDER BY s.opened_ts LIMIT 200`, merchant, now - 20 * 36e5)).map((r) => ({ no: str(r.no, 24), since: num(r.since), total: num(r.total) })).filter((r) => r.no), null)),
    /* La caisse : ses ouvertures, mouvements, passations et clôtures des huit derniers jours. */
    drawer: () => once('drawer', () => soft(() => rows('SELECT terminal_id, session_id, event_type, expected_cents, counted_cents, gap_cents, movement_kind, movement_amount_cents, actor_id, occurred_ts FROM cash_session_events WHERE merchant = ? AND terminal_id <> \'historique\' AND occurred_ts >= ? ORDER BY occurred_ts', merchant, now - 8 * 864e5), [])),
    /* Les espèces encaissées depuis cette heure, un ticket partagé compté pour sa part en espèces. */
    cashSince: (ts) => once('cash' + ts, async () => { const r = (await query(businessDate(ts, cutoff, zone), today, ` SELECT COALESCE(SUM(CASE WHEN rf = 0 THEN a ELSE 0 END), 0) AS sales, COALESCE(SUM(CASE WHEN rf = 1 THEN -a ELSE 0 END), 0) AS refunds, COALESCE(SUM(t), 0) AS tips FROM (
        SELECT rf, c AS a, CASE WHEN rf = 0 AND tip > 0 THEN tip ELSE 0 END AS t FROM s WHERE ts >= ? AND method = 'cash' AND (payment_parts IS NULL OR payment_parts IN ('', '[]'))
        UNION ALL SELECT s.rf, CAST(COALESCE(json_extract(p.value, '$.amountCents'), 0) AS INTEGER), 0 FROM s, json_each(CASE WHEN json_valid(s.payment_parts) THEN s.payment_parts ELSE '[]' END) p WHERE s.ts >= ? AND s.payment_parts IS NOT NULL AND s.payment_parts NOT IN ('', '[]') AND json_extract(p.value, '$.method') = 'cash')`, [ts, ts]))[0] || {}; return { sales: num(r.sales), refunds: num(r.refunds), tips: num(r.tips) }; }),
    spent: (from, to) => once('x' + from + to, async () => ((await rowsFor(env, merchant, from, to)).rows || []).filter((r) => r.date >= from && r.date <= to)),
    /* Mois par mois. Les salaires partent du mois de la première vente, comme dans les Rapports (_overheads.js › first). */
    overheads: (from0, to0) => once('o' + from0 + to0, async () => {
      const [from, to] = await within(from0, to0, false), env = calm, first = await once('firstTs', () => firstSaleTs(calm, mine));
      const parts = monthsOf(from, to);
      if (parts.length === 1) return overheadsOf(env, merchant, from, to, { now, first });
      const loaded = await rowsFor(env, merchant, from, to), all = await Promise.all(parts.map(([a, b]) => overheadsOf(env, merchant, a, b, { now, loaded, first }))), by = new Map(), sum = (k) => all.reduce((t, o) => t + num(o[k]), 0);
      for (const o of all) for (const x of o.list) by.set(x.cat, (by.get(x.cat) || 0) + x.cents);
      return { list: [...by].map(([cat, cents]) => ({ cat, cents })).sort((a, b) => b.cents - a.cents), total: sum('total'), goods: sum('goods'), fixed: sum('fixed'), staff: sum('staff'), extras: { total: all.reduce((t, o) => t + num((o.extras || {}).total), 0) } };
    }),
    /* Les factures saisies, avec leur TVA : la liste de la page Dépenses, sans les supprimées ni un retrait compté deux fois. Un retrait nu et un paiement de Stock n'ont pas de facture. */
    bills: async (from, to) => [...(await shop.spent(from, to)).filter((e) => !/^(?:cash|sup):/.test(e.id)), ...(await shop.byCheque()).filter((e) => e.date >= from && e.date <= to)],
    /* Une facture notée dans Kiwi AI et payée par chèque (_bills.js) : la dépense est le chèque, sur la page Fournisseurs ; sa TVA vit ici,
     * au jour du chèque. Annulé ou revenu impayé, il ne paie rien. */
    byCheque: () => once('bychq', async () => {
      const m = await shop.memo(), L = Object.entries(m.bills || {}).flatMap(([k, b]) => (b.pays || []).map((p, i) => ({ k, b, p, i })).filter((x) => x.p.chq)); if (!L.length) return [];
      const st = new Map((await soft(() => rows("SELECT idem_key, status FROM cheques WHERE merchant = ? AND idem_key LIKE 'kiwi-%' LIMIT 2000", merchant), [])).map((c) => [/^kiwi-(.+)-[a-z0-9]+$/.exec(c.idem_key)?.[1], c.status]));
      return L.filter(({ p }) => st.has(p.id) && !['cancelled', 'rejected', 'in_litigation'].includes(st.get(p.id))).map(({ k, b, p, i }) => ({ id: `${p.id}_${k}_${i + 1}`, date: p.date, amountCents: num(p.cents), vatCents: num(p.vatCents), supplier: str(b.supplier), category: str(b.category, 24), method: 'cheque', note: [str(b.note, 200), p.cents < b.cents ? 'Acompte' : ''].filter(Boolean).join(' · '), createdAt: num(((m.paid || {})[p.id] || {}).at), source: b.scan ? 'scan' : 'manual' }));
    }),
    suppliers: () => once('sup', () => soft(() => rows('SELECT id, name, phone, ice, terms_days FROM suppliers WHERE merchant = ? AND archived = 0 LIMIT 400', merchant), [])),
    /* Ce qu'on doit à chaque fournisseur : les lignes vivantes du grand livre, réglées par la même règle que la page Fournisseurs
     * (_ledger.js › settleDebts). Une facture notée dans Kiwi AI (`bill`) apporte sa date limite et sa TVA. Un chèque donné depuis Kiwi AI
     * règle d'abord les factures de son plan ; annulé dans Chèques, elles redeviennent dues, comme une dette ordinaire. Sans grand livre : rien. */
    owed: () => once('owed', () => soft(async () => {
      const [L, S, m, wait] = await Promise.all([rows(`SELECT id, idem_key, party_id, entry_date, created_at, direction, kind, amount_cents, purchase_order_id, expense_id, ref, note FROM money_ledger WHERE merchant = ? AND party_type = 'supplier' AND ${LIVE} ORDER BY party_id, entry_date, created_at, rowid LIMIT 20000`, merchant), shop.suppliers(), shop.memo(),
        rows("SELECT COUNT(*) AS n FROM money_ledger WHERE merchant = ? AND party_type = 'supplier' AND status = 'pending' AND archived = 0 AND deleted_ts IS NULL", merchant)]);
      const by = new Map(), B = m.bills || {}, P = m.paid || {}, has = (o, k) => Object.prototype.hasOwnProperty.call(o, k), plan = (r) => { const k = /^chqi:kiwi-(.+)-[a-z0-9]+$/.exec(r.idem_key); return k && has(P, k[1]) ? k[1] : null; }, sum = (A, f) => A.reduce((t, x) => t + num(f(x)), 0); for (const r of L) { const k = String(r.party_id); if (by.has(k)) by.get(k).push(r); else by.set(k, [r]); }
      const list = S.flatMap((s) => {
        const all = by.get(String(s.id)); if (!all) return []; const cents = sum(all, (r) => (r.direction === 'in' ? 1 : -1) * num(r.amount_cents)); if (!cents) return [];
        const live = new Set(all.map(plan).filter(Boolean)), billOf = (r) => { const k = r.direction === 'in' && /^kiwi:([A-Za-z0-9_-]+):/.exec(r.idem_key); return k && has(B, k[1]) ? { k: k[1], b: B[k[1]] } : null; };
        const mine = all.map((r) => { const p = r.direction === 'out' && plan(r), x = billOf(r), less = p ? sum(P[p].parts || [], (y) => y.cents) : x ? sum((x.b.pays || []).filter((y) => y.chq && live.has(y.id)), (y) => y.cents) : 0; return less ? { ...r, amount_cents: Math.max(0, num(r.amount_cents) - less) } : r; });
        const src = [...mine].sort((a, b) => String(a.entry_date).localeCompare(String(b.entry_date)) || a.created_at - b.created_at).filter((r) => r.direction === 'in');
        const debts = settleDebts(mine, 'supplier').map((d, i) => { const r = src[i], x = billOf(r), b = x && x.b, dead = b && (b.pays || []).some((y) => y.chq && !live.has(y.id)); return { id: str(r.id), date: d.date, cents: d.left, total: b ? num(b.cents) : d.amount, kind: str(r.kind, 20), ref: str(r.ref, 60), note: str(r.note, 120), ...(b && !dead ? { bill: x.k, due: b.due || null, vatCents: num(b.vatCents), category: str(b.category, 20), vat: (c) => vatShare(b, c) } : { ...(b ? { due: b.due || null } : {}), vat: () => 0 }) }; }).filter((d) => d.cents > 0);
        return [{ id: String(s.id), name: str(s.name), phone: str(s.phone, 30), terms: num(s.terms_days), cents, debts }];
      });
      return { list, waiting: num((wait[0] || {}).n) };
    }, { list: [], waiting: 0 })),
    /* Les chèques et les effets encore en route : donnés à un fournisseur et pas encore débités, reçus d'un client et pas encore
     * encaissés. Sans échéance, un chèque se présente à vue (_cheques.js › effectiveDue). */
    cheques: () => once('chq', () => soft(async () => {
      const L = await rows(`SELECT id, kind, direction, amount_cents, number, bank, drawer_name, drawer_bank, party_type, party_id, party_name, reception_date, due_date, status FROM cheques WHERE merchant = ? AND status IN (${OPEN_STATUSES.map(() => '?').join(',')}) LIMIT 1000`, merchant, ...OPEN_STATUSES), /** @type {any} */ S = L.length ? new Map((await shop.suppliers()).map((s) => [String(s.id), s.name])) : null;
      return L.map((c) => ({ id: str(c.id), given: c.direction === 'issued', cents: num(c.amount_cents), date: str(effectiveDue(c), 10), status: str(c.status, 20), lcn: c.kind === 'lcn', number: str(c.number, 30), bank: str(c.direction === 'issued' ? c.bank : c.drawer_bank, 40), name: str(c.party_name || (c.party_type === 'supplier' && S.get(String(c.party_id))) || c.drawer_name) })).filter((c) => c.cents > 0 && c.date).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : b.cents - a.cents));
    }, [])),
    /* Les charges fixes d'un mois, par la règle de la page Charges : la version en vigueur ce mois-là ; un trimestre ou une année, ramenés au mois. */
    engine: () => Charges,
    charges: async (month) => { const d = await once('charges', async () => Charges.normalize(await shop.doc('charges'))); return d.lines.map((l) => ({ name: str(l.label), cat: str(l.cat, 24), freq: l.freq, cents: Math.round(Charges.monthlyOf(l, month) * 100) })).filter((l) => l.cents > 0); },
    /* Ce qu'on a payé chaque chose, livraison par livraison. */
    purchases: (from, to) => once('p' + from + to, () => soft(async () => (await rows(`SELECT o.supplier, o.supplier_id, o.created_ts AS ts, l.label, l.item_id, l.unit, l.unit_cents, COALESCE(NULLIF(l.received_qty, 0), l.qty) AS qty
        FROM purchase_orders o JOIN purchase_order_lines l ON l.merchant = o.merchant AND l.number = o.number
        WHERE o.merchant = ? AND o.created_ts >= ? AND o.created_ts < ? AND o.status <> 'cancelled' ORDER BY o.created_ts LIMIT 20000`, merchant, start(from), start(addBusinessDays(to, 1)))).map((r) => ({ ...r, day: businessDate(r.ts, cutoff, zone) })), [])),
    /* Le carnet : assez pour reconnaître et écrire à quelqu'un. Les numéros restent sur la fiche affichée, le modèle ne les voit pas. */
    clients: () => once('cl', () => rows('SELECT id, name, phone, visits, COALESCE(spend_cents, spend * 100) AS cents, first_seen AS first, last_seen AS last, consent, points FROM clients WHERE merchant = ? AND COALESCE(deleted, 0) = 0 LIMIT 20000', merchant)),
    carnets: () => [once('debt1', () => carnetDebtors(env, merchant, shop.businessDay)), once('debt2', () => clientDebtors(env, merchant, shop.businessDay)), once('debt3', () => invoiceDebtors(env, merchant))],
    /* Leurs noms, pour les cacher au modèle : ici un carnet qui ne se lit pas est une erreur, jamais une liste vide. */
    /* Pour les cacher au modèle : le nom entier, si long soit-il, sinon sa fin partirait. */
    debtorNames: async () => (await Promise.all(shop.carnets())).flat().map((d) => String((d && d.name) || '').trim()).filter(Boolean),
    debtors: () => once('debt', async () => owing((await Promise.all(shop.carnets().map((p) => p.catch(() => [])))).flat())),
    /* Le registre des factures est au patron seul : un gérant n'a que les carnets de crédit. */
    creditors: () => once('debtc', async () => owing((await Promise.all(shop.carnets().slice(0, 2).map((p) => p.catch(() => [])))).flat())),
    /* Ce que le patron a dit à Kiwi AI : son régime d'impôt, son objectif, ses notes. */
    /* Le journal des messages envoyés, celui des relances de la caisse (assets/pos-boutique/relances.js) : « sorte:client:offre » → l'heure. Rend le dernier envoi de chaque client : { ts, day }. */
    written: () => once('written', async () => { const out = new Map(); for (const [k, ts] of Object.entries(((await shop.doc('outreach')) || {}).sent || {})) { const id = k.split(':')[1], t = num(ts); if (id && t <= now && t > (out.get(id) || { ts: 0 }).ts) out.set(id, { ts: t, day: businessDate(t, cutoff, zone) }); } return out; }),
    memo: () => once('memo', async () => (await shop.doc('kiwiai')) || {}),
  };
  return shop;
}
