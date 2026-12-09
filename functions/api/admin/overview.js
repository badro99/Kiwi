// GET /api/admin/overview — la vue d'ensemble de Kiwi, pas celle d'un client.
//
// La console s'ouvrait sur la liste des clients : une ligne par établissement,
// le chiffre du jour de chacun, et rien qui réponde aux quatre questions qu'on
// se pose en ouvrant son propre back-office — combien de clients avons-nous,
// combien gagnons-nous, combien font-ils, et où sont-ils. Cette route les
// calcule. Réservée à l'opérateur, comme tout /api/admin/*.
//
// TROIS RÈGLES D'HONNÊTETÉ, parce que ce sont NOS chiffres et qu'on les
// regardera pour décider :
//
//  1. Les démos ne comptent pas. Un établissement que personne n'a réclamé
//     (aucun compte ne le possède) est une donnée de démonstration ; il est
//     compté à part et jamais additionné aux clients réels.
//  2. Les ventes sorties des livres ne comptent pas. `void_ts` non NULL a déjà
//     retiré la ligne du chiffre d'affaires du commerçant ; elle ne peut pas
//     revenir dans le nôtre.
//  3. Ce qu'on ne sait pas est dit, pas estimé. Un établissement sans ville
//     n'est pas rangé dans « autre », il est compté comme non situé. Un palier
//     sans tarif et sans montant convenu n'est pas compté zéro dans le MRR, il
//     sort dans `untariffed`. Les colonnes pas encore appliquées en base sont
//     annoncées dans `columns` pour que la vue dise « colonne absente » plutôt
//     que d'afficher un zéro qui ressemble à un fait.

import { isOperator, slugMerchant, accountSlug, json } from '../../auth/_lib.js';
import { businessDayStart, businessDayWindows } from '../_business-day.js';
import policy from '../../../assets/admin-policy.js';

/* Le tarif public, tel qu'il est vendu (voir CLAUDE.md § Phase 1). Ultimate est
 * SUR DEVIS : il n'a pas de prix ici, et c'est exactement pourquoi
 * merchant_config.mrr existe — l'opérateur y inscrit le montant convenu. Un
 * établissement Ultimate sans montant saisi n'est pas compté 0, il est compté
 * comme non tarifé et la vue le réclame. */
const TIER_PRICE = { basic: 150, plus: 300, pro: 399, ultra: 1499 };
/* Le tarif annuel : un abonné annuel paie ce montant par mois d'engagement
 * (une facture de 12 fois cela par an). Ultra n'a pas d'offre annuelle. */
const ANNUAL_PRICE = { basic: 99, plus: 249, pro: 349 };
const TIER_ORDER = ['basic', 'plus', 'pro', 'ultra', 'ultimate'];

const DAY = 86400000;

/* Une requête qui peut porter sur une colonne pas encore appliquée. On tente,
 * et on retombe sur la version sans elle plutôt que de rendre 500 : une base en
 * retard d'un ALTER doit dégrader la vue, pas la fermer. Le booléen rendu dit
 * laquelle des deux a répondu, et il remonte jusqu'à l'écran. */
async function tryAll(env, queries, binds = []) {
  const list = Array.isArray(queries) ? queries : [queries];
  for (let i = 0; i < list.length; i++) {
    if (!list[i]) continue;
    try {
      const r = await env.DB.prepare(list[i]).bind(...binds).all();
      return { rows: r.results || [], full: i === 0, index: i };
    } catch (_) {}
  }
  throw new Error('overview-source-unavailable');
}

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!(await isOperator(request, env))) return json({ error: 'forbidden' }, 403);
  if (!env.DB) return json({ error: 'no-db' }, 503);

  const now = Date.now();
  const dayStart = businessDayStart(now);
  const d7 = now - 7 * DAY;
  const d30 = now - 30 * DAY;

  try {
    /* ── 1. Le parc : un établissement par ligne, et qui le possède ─────────
     * Même construction que /api/admin/clients — l'union de ce qui apparaît
     * dans la config, dans les comptes et dans les ventes — pour que les deux
     * écrans ne puissent pas compter deux nombres différents de clients. */
    const stores = new Map();  // slug → { city, plan, mrr, accountId, status }
    const store = (m) => {
      let s = stores.get(m);
      if (!s) { s = { merchant: m, city: '', plan: '', mrr: null, accountId: '', status: 'active' }; stores.set(m, s); }
      return s;
    };

    const cfg = await tryAll(env, [
      'SELECT merchant, plan, account_id, status, city, mrr, subscription_kind, billing_cycle, subscription_start, subscription_end, trial_start, trial_end FROM merchant_config',
      'SELECT merchant, plan, account_id, status, city, mrr FROM merchant_config',
      'SELECT merchant, plan, account_id, status FROM merchant_config',
    ]);
    const columns = { city: cfg.index < 2, mrr: cfg.index < 2, lifecycle: cfg.full };
    for (const c of cfg.rows) {
      const s = store(c.merchant);
      s.plan = (c.plan || '').toLowerCase();
      s.accountId = c.account_id || '';
      s.status = c.status || 'active';
      s.subscription_kind = c.subscription_kind || 'paid';
      s.billing_cycle = c.billing_cycle || 'monthly';
      s.subscription_start = c.subscription_start || '';
      s.subscription_end = c.subscription_end || '';
      s.trial_start = c.trial_start || '';
      s.trial_end = c.trial_end || '';
      s.city = (c.city || '').trim();
      s.mrr = (c.mrr == null || c.mrr === '') ? null : Number(c.mrr);
    }

    /* Les comptes. Chacun tient au moins l'établissement avec lequel il s'est
     * inscrit, retrouvé par slug — c'est le rattachement historique, gardé pour
     * qu'un compte qui n'a jamais synchronisé soit quand même un client. */
    const accts = await env.DB.prepare(
      'SELECT id, email, business, status, created_ts FROM accounts').all();
    const accounts = new Map();
    for (const a of (accts.results || [])) {
      accounts.set(a.id, a);
      const s = store(await accountSlug(env, a.business || a.email, a.id));
      if (!s.accountId) s.accountId = a.id;
    }

    /* Les ventes révèlent des établissements que ni la config ni les comptes ne
     * connaissent (une caisse appairée avant tout compte). Ils existent, donc
     * ils apparaissent — en démo, faute de propriétaire. */
    const perStore = await tryAll(env, [
      `SELECT merchant,
              COALESCE(SUM(CASE WHEN ts >= ? THEN COALESCE(amount_cents, amount * 100) ELSE 0 END),0) / 100.0 AS today,
              COALESCE(SUM(CASE WHEN ts >= ? THEN COALESCE(amount_cents, amount * 100) ELSE 0 END),0) / 100.0 AS w,
              COALESCE(SUM(CASE WHEN ts >= ? THEN COALESCE(amount_cents, amount * 100) ELSE 0 END),0) / 100.0 AS m,
              COALESCE(SUM(CASE WHEN ts >= ? AND COALESCE(amount_cents, amount * 100) > 0 THEN 1 ELSE 0 END),0) AS mcount,
              COALESCE(SUM(COALESCE(amount_cents, amount * 100)),0) / 100.0 AS total,
              COALESCE(SUM(CASE WHEN COALESCE(amount_cents, amount * 100) > 0 THEN 1 ELSE 0 END),0) AS tcount,
              MAX(ts)                                                   AS last_ts
         FROM sales WHERE void_ts IS NULL GROUP BY merchant`,
      `SELECT merchant,
              COALESCE(SUM(CASE WHEN ts >= ? THEN amount ELSE 0 END),0) AS today,
              COALESCE(SUM(CASE WHEN ts >= ? THEN amount ELSE 0 END),0) AS w,
              COALESCE(SUM(CASE WHEN ts >= ? THEN amount ELSE 0 END),0) AS m,
              COALESCE(SUM(CASE WHEN ts >= ? AND amount > 0 THEN 1 ELSE 0 END),0) AS mcount,
              COALESCE(SUM(amount),0)                                   AS total,
              COALESCE(SUM(CASE WHEN amount > 0 THEN 1 ELSE 0 END),0)   AS tcount,
              MAX(ts)                                                   AS last_ts
         FROM sales WHERE void_ts IS NULL GROUP BY merchant`,
    ], [dayStart, d7, d30, d30]);
    const voidAware = true; // Both supported amount schemas exclude voided sales.
    const salesOf = new Map();
    for (const r of perStore.rows) {
      store(r.merchant);
      salesOf.set(r.merchant, r);
    }

    /* ── 2. Réel ou démo ────────────────────────────────────────────────────
     * Un établissement est réel quand un compte existant le possède. Un compte
     * supprimé laisse un magasin orphelin : il retombe en démo, ce qui est
     * exact — plus personne ne le paie. */
    let real = [], demo = [];
    for (const s of stores.values()) {
      const owner = s.accountId && accounts.get(s.accountId);
      if (owner) { s.owner = owner; real.push(s); } else demo.push(s);
    }

    /* Un CLIENT n'est pas un établissement : une même personne peut en tenir
     * deux. Compter les lignes donnerait « 8 clients » pour 6 personnes. */
    const owners = new Set(real.map((s) => s.accountId));
    let suspendedAccounts = 0, activeAccounts = 0;
    for (const id of owners) {
      const a = accounts.get(id);
      if (a && a.status === 'suspended') suspendedAccounts++; else activeAccounts++;
    }
    const newAccounts30 = [...owners]
      .filter((id) => { const a = accounts.get(id); return a && (a.created_ts || 0) >= d30; }).length;

    /* ── 3. Ce que font nos clients ─────────────────────────────────────────*/
    const gmv = { today: 0, d7: 0, d30: 0, all: 0, count30: 0, countAll: 0, basket30: 0, activeToday: 0, silent7: 0 };
    let demoGmv30 = 0;
    for (const s of real) {
      const r = salesOf.get(s.merchant);
      if (!r) { gmv.silent7++; continue; }
      gmv.today += r.today || 0;
      gmv.d7 += r.w || 0;
      gmv.d30 += r.m || 0;
      gmv.all += r.total || 0;
      gmv.count30 += r.mcount || 0;
      gmv.countAll += r.tcount || 0;
      if ((r.today || 0) > 0) gmv.activeToday++;
      if ((r.last_ts || 0) < d7) gmv.silent7++;
    }
    for (const s of demo) demoGmv30 += (salesOf.get(s.merchant) || {}).m || 0;
    gmv.basket30 = gmv.count30 ? Math.round(gmv.d30 / gmv.count30) : 0;

    /* La courbe des 30 jours. Groupée en SQL par (magasin, jour) — au plus
     * trente lignes par établissement — puis partagée réel/démo ici, parce que
     * SQL ne connaît pas la règle « un magasin sans propriétaire est une démo ». */
    // D1 has no IANA timezone conversion. Bind real civil-day windows so the
    // Ramadan offset changes are also correct within the thirty-day series.
    const days = businessDayWindows(now);
    const windows = `WITH days(d, start_ts, end_ts) AS (VALUES ${days.map(() => '(?, ?, ?)').join(',')})`;
    const perDay = await tryAll(env, [
      `${windows} SELECT merchant, d, COALESCE(SUM(COALESCE(amount_cents, amount * 100)),0) / 100.0 AS amount
         FROM sales JOIN days ON ts >= start_ts AND ts < end_ts WHERE void_ts IS NULL GROUP BY merchant, d`,
      `${windows} SELECT merchant, d, COALESCE(SUM(amount),0) AS amount
         FROM sales JOIN days ON ts >= start_ts AND ts < end_ts WHERE void_ts IS NULL GROUP BY merchant, d`,
    ], days.flatMap(day => [day.d, day.from, day.to]));
    const realSet = new Set(real.map((s) => s.merchant));
    const byDay = new Map();
    for (const r of perDay.rows) {
      if (!realSet.has(r.merchant)) continue;
      byDay.set(r.d, (byDay.get(r.d) || 0) + (r.amount || 0));
    }
    // Trente entrées, y compris les jours sans vente : une courbe qui saute les
    // jours creux dessine une activité qui n'a pas eu lieu.
    const series = days.map(({ d }) => ({ d, amount: byDay.get(d) || 0 }));

    /* ── 4. Ce que NOUS faisons ─────────────────────────────────────────────
     * Le montant convenu (mrr) l'emporte sur le tarif du palier : c'est lui qui
     * porte les Ultimate sur devis et les remises accordées. Ni l'un ni
     * l'autre ⇒ non tarifé, compté nulle part, réclamé à l'écran. Un
     * établissement suspendu ne facture plus : il sort du MRR et se compte à
     * part, sinon un client parti resterait du chiffre d'affaires. */
    const tiers = new Map();
    const mrr = { total: 0, custom: 0, customStores: 0, untariffed: 0, suspended: 0, suspendedAmount: 0, excluded: 0, contributions: /** @type {{ merchant: any, name: any, plan: any, status: string, amount: number | null }[]} */ ([]) };
    for (const s of real) {
      const suspended = s.status === 'suspended' ||
        (s.owner && s.owner.status === 'suspended');
      const plan = TIER_PRICE[s.plan] ? s.plan : (s.plan === 'ultimate' ? 'ultimate' : (s.plan || ''));
      // Le montant convenu s'entend dans la périodicité de facturation : 2 500 en
      // annuel, c'est 2 500 MAD par an, soit ≈ 208,33 MAD au MRR — jamais 2 500.
      const agreed = Number.isFinite(s.mrr) && s.mrr > 0
        ? (s.billing_cycle === 'annual' ? Math.round(s.mrr / 12 * 100) / 100 : s.mrr) : null;
      const listed = TIER_PRICE[plan] || null;
      // L'abonné annuel est compté à son tarif annuel mensualisé, pas au tarif mensuel.
      const priced = s.billing_cycle === 'annual' && ANNUAL_PRICE[plan] ? ANNUAL_PRICE[plan] : listed;
      const amount = agreed != null ? agreed : priced;

      const key = plan || '·';
      let t = tiers.get(key);
      if (!t) { t = { plan: key, stores: 0, amount: 0, unit: listed, untariffed: 0, suspended: 0 }; tiers.set(key, t); }
      t.stores++;

      if (suspended) { mrr.suspended++; if (amount) mrr.suspendedAmount += amount; t.suspended++; mrr.contributions.push({merchant:s.merchant,name:s.owner.business||s.merchant,plan:s.plan,status:'suspended',amount:null}); continue; }
      const commercial = policy.commercial({...s, store_status:s.status, status:s.owner.status}, now);
      const eligible = columns.lifecycle && ['active', 'unpriced'].includes(commercial);
      mrr.contributions.push({merchant:s.merchant, name:s.owner.business || s.merchant, plan:s.plan, status:columns.lifecycle ? commercial : 'unknown', amount:eligible && amount != null ? amount : null});
      if (!eligible) { mrr.excluded++; continue; }
      if (amount == null) { mrr.untariffed++; t.untariffed++; continue; }
      mrr.total += amount;
      t.amount += amount;
      if (agreed != null) { mrr.custom += agreed; mrr.customStores++; }
    }
    const tierList = [...tiers.values()].sort(
      (a, b) => (TIER_ORDER.indexOf(a.plan) + 1 || 99) - (TIER_ORDER.indexOf(b.plan) + 1 || 99));

    /* ── 5. Où nous sommes ──────────────────────────────────────────────────
     * Une ville par établissement, saisie par l'opérateur. Ce qui n'est pas
     * saisi est compté comme non situé et rendu tel quel : un classement bâti
     * sur la moitié du parc, présenté comme complet, décide de vrais budgets. */
    const cityMap = new Map();
    let untagged = 0;
    for (const s of real) {
      const raw = (s.city || '').trim();
      if (!raw) { untagged++; continue; }
      const key = raw.toLocaleLowerCase('fr');
      let c = cityMap.get(key);
      if (!c) { c = { city: raw, stores: 0, clients: new Set(), gmv30: 0 }; cityMap.set(key, c); }
      c.stores++;
      c.clients.add(s.accountId);
      c.gmv30 += (salesOf.get(s.merchant) || {}).m || 0;
    }
    const cities = [...cityMap.values()]
      .map((c) => ({ city: c.city, stores: c.stores, clients: c.clients.size, gmv30: c.gmv30 }))
      .sort((a, b) => b.stores - a.stores || b.gmv30 - a.gmv30 || a.city.localeCompare(b.city, 'fr'));

    /* Les cinq plus gros sur trente jours. Cinq, pas quinze : c'est un repère,
     * la recherche du roster est faite pour trouver quelqu'un en particulier. */
    const top = real
      .map((s) => ({
        merchant: s.merchant,
        name: (s.owner && s.owner.business) || s.merchant,
        city: s.city || '',
        plan: s.plan || '',
        gmv30: (salesOf.get(s.merchant) || {}).m || 0,
      }))
      .sort((a, b) => b.gmv30 - a.gmv30)
      .slice(0, 5);

    return json({
      now, dayStart,
      columns,                 // city / mrr appliquées en base, ou pas encore
      voidAware,               // les ventes de test sont-elles exclues du calcul
      clients: {
        accounts: owners.size,
        active: activeAccounts,
        suspended: suspendedAccounts,
        stores: real.length,
        suspendedStores: mrr.suspended,
        new30: newAccounts30,
        demo: demo.length,
        demoGmv30,
      },
      gmv, series,
      mrr: { ...mrr, tiers: tierList, prices: TIER_PRICE, annualPrices: ANNUAL_PRICE },
      cities, untagged,
      top,
    });
  } catch (e) {
    return json({ error: 'query-failed', detail: String(e) }, 500);
  }
}
