/* Kiwi AI · la porte. La même que les Rapports (functions/api/reports.js) : la session du patron sur
 * SA boutique, ou un opérateur nommé. Une caisse appairée et un employé n'ouvrent rien : derrière,
 * il y a les salaires, le résultat et les impôts. Un gérant voit les ventes, pas l'argent du patron. */
import { entitledMerchant, isOperator } from '../../auth/_lib.js';
import { sessionTier, tierRank } from '../../auth/_session-tier.js';
import { legacyBucketFor } from '../_sales-scope.js';
import { sessionMay } from '../_permissions.js';
import { runTool, cleanArgs } from '../../../assets/kiwi-ai/core/tools.mjs';
import { home } from '../../../assets/kiwi-ai/core/home.mjs';
import { words } from '../../../assets/kiwi-ai/core/known.mjs';
import { aimsAsleep, now } from '../../../assets/kiwi-ai/core/do.mjs';
import { fileData } from '../../../assets/kiwi-ai/core/files.mjs';
import { Ask } from '../../../assets/kiwi-ai/core/sales.mjs';

const SLUG = /^[a-z0-9][a-z0-9_-]{0,63}$/;
export const LANGS = ['fr', 'en', 'ar', 'dj', 'az'];
/* Le corps d'une demande, borné : une question et six messages tiennent dans quarante mille signes. */
export async function bodyOf(request, max = 40000) {
  if (Number(request.headers.get('content-length')) > max * 4) return null;
  try { const s = await request.text(); if (s.length > max) return null; const b = JSON.parse(s); return b && typeof b === 'object' && !Array.isArray(b) ? b : null; } catch (_) { return null; }
}

export async function aiDoor(request, env, asked) {
  const merchant = String(asked || '').slice(0, 64);
  if (!SLUG.test(merchant)) return { status: 400, error: 'merchant' };
  if (!env || !env.DB || !env.AUTH_SECRET) return { status: 503, error: 'db' };
  if ((await entitledMerchant(request, env, merchant)) !== merchant) return { status: 403, error: 'forbidden' };
  /* Une session, toujours : les boutiques de démonstration s'ouvrent sans compte ailleurs, pas ici (leur assistant répond dans le navigateur, et l'IA gratuite est partagée). */
  const op = await isOperator(request, env).catch(() => false), who = op ? { tier: 'owner' } : await sessionTier(request, env);
  if (who.unavailable || tierRank(who.tier) < tierRank('manager')) return { status: 403, error: 'manager' };
  const owner = who.tier === 'owner';
  const legacy = await legacyBucketFor(request, env, merchant);
  /* Les droits que le patron a donnés ou retirés à cette personne, jugés sur CETTE boutique. */
  const seen = new Map(), may = (perm) => { if (!seen.has(perm)) seen.set(perm, sessionMay(request, env, merchant, perm, true).then((r) => !!(r && r.ok), () => false)); return seen.get(perm); };
  return { merchant, owner, may, buckets: legacy && SLUG.test(legacy) && legacy !== merchant ? [merchant, legacy] : [merchant] };
}

/* Ce qu'un gérant peut demander, et le droit qu'il lui faut. Tout le reste (bénéfice, coûts, salaires,
 * impôts, fichiers, objectif) est au patron, et un outil absent d'ici est fermé. '' : aucun chiffre du commerce. */
const RIGHT = {
  sales: (a) => (/margin/.test(a.order || '') ? null : 'reports.revenue'), why_changed: 'reports.revenue', cancellations: 'reports.revenue', forecast: 'reports.revenue', goal: 'reports.revenue', today_list: 'reports.revenue', home: 'reports.revenue',
  stock: (a) => (a.what === 'value' || a.what === 'dead' ? null : 'reports.revenue'), customers: 'customers.edit', shop_info: (a) => (a.what === 'plan' ? null : a.what === 'drawer' ? 'reports.revenue' : ''), how_to: '', calc: '', tax_rule: '', words: '',
  /* Un prix calculé pour garder la marge en dirait le coût, et « ce qui ne se vend pas » la liste du stock qui dort : au patron seulement. */
  change: (a) => (a.ingredient || a.target_margin_pct != null || aimsAsleep(a) ? null : { price: 'catalog.price', promo: 'catalog.price', hide: 'catalog.edit', show: 'catalog.edit' }[a.kind] || null), message: (a) => (a.kind === 'supplier_order' ? 'purchases.create' : 'customers.edit'),
};
/* Ce qu'il voit de la réponse, champ par champ : un champ qui n'est pas écrit ici ne sort pas, donc une
 * nouveauté (un coût, une marge) reste cachée tant que personne n'a décidé de la montrer. */
const F = (...l) => new Set(l.join(' ').split(' ')), DAY = 'type title name from to today weekday period rows id key', SUM = 'total tickets change change_pct amount';
const ROW = 'level items urgent first ask tool args what days before until lo hi special people back usual sizes item missed text date pct need done goal'; // une ligne de la liste du matin
const SEEN = {
  sales: F(DAY, SUM, 'size pieces same_hours rows_are given in_progress average_ticket tips counted_until_same_hour best weakest hours sold share_pct payments average_per_day weekdays average_per_open_day refunds count discounts sorted_by split what seller channel asked by_app all_delivery no_sale_with_this_name refunds_with_no_channel items live hero sub avg was against series l v d seriesBy value n rowKind share'),
  why_changed: F(DAY, SUM, 'compared_with usual now effect average_ticket moments moment items_moved item items sold main_causes causes kind last_sold_at usually_sold_after_that people usually_present direction hero was against versusDay'),
  stock: F(DAY, 'made_to_order can_make limited_by dishes sold_today left_in_this_size pieces items_left empty_in_this_size to_order supplier items in_stock days_left order covers_until enough_of missing_sizes item empty_sizes sold_last_60_days sold_per_week sales_missed_per_month_estimate suggested_order stock best_sellers_60_days sold ingredient unit minimum used_per_day needed_until date quantity enough order_suggestion sizes weeks_left groups have per_day need low short until size color empty week weeks single sleeping_unknown most_money_in worth long_in_stock worth_beyond_a_month in_no_recipe used asleep'),
  cancellations: F(DAY, SUM, 'hours cancelled_tickets share_of_tickets_pct by_person cancelled paid_in_cash share_pct tickets_served hero value cash'),
  customers: F(DAY, 'known_customers_who_came tickets tickets_with_a_name in_progress total clients best visits spent last_visit_days_ago top_10_share_of_known_sales_pct active_last_30_days rule people spent_in_the_past list if_one_in_four_comes_back_once can_be_written_to new_clients came_back_already total_owed none owes since client first_visit kind phone consent hero ids points phone_known active_last_30_days new_this_month with_a_phone came_today at'),
  /* Qui travaille et combien de tables sont assises : oui. Ce qu'elles ont commandé (ordered, ordered_so_far) : au patron. */
  shop_info: F(DAY, 'bookings guests to_confirm done did_not_come cancelled part until next next_one booked wait first person when working_since came at came_at nothing tables_occupied longest table tables minutes planned weekday note people team job on_shift since on_break planned_today not_planned now none items hidden_right_now categories list price item day today open_now closes_at opens_at open_that_day periods special week open open_drawers since_day opening_float cash_sales cash_tips cash_refunds cash_put_in cash_taken_out handover_difference should_hold closed_day closed_at counted difference till_day drawers opened_at opened_by closed_by still_open not_counted missing over kind hero sub paused cats on closed value'),
  forecast: F(DAY, SUM, 'tickets_about with_tables sellers_usual tickets_each planned schedule_filled for range last_same_days date trend_last_3_weeks_pct how likely_best_sellers item about special days hero lo hi done series d v next items already_sold'),
  goal: F(DAY, 'month goal chosen_by expected_without_effort same_month_last_year month_before open_days per_open_day per_weekday target done done_pct left days_left needed_per_day on_track expected perDay need week w saved last'),
  today_list: F(DAY, SUM, ROW, 'what_matters_most_first importance nothing'), home: F(DAY, SUM, ROW, 'avg hours h v u now expected tiles kitchen shelves'),
  change: F('proposal item price_now new_price change now after status sold_last_30_days type kind promo id rows name src from to on category and_more promo_percent_off unchanged_once_rounded same check'),
  message: F('to message lines item quantity unit phone_known status name owes people left_out_no_phone_or_no_consent left_out_written_recently already_written_on type kind list phone text id'),
};
const SIGNALS = new Set(['yesterday', 'month', 'order', 'sizes', 'lost', 'debts', 'tomorrow', 'goal']), WHOLE = new Set(['sizes', 'args']);
const signal = (x) => !x || !x.id || !(x.level || x.importance) || SIGNALS.has(x.id);
const pick = (v, allow) => (Array.isArray(v) ? v.filter(signal).map((x) => pick(x, allow)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => allow.has(k)).map(([k, x]) => [k, WHOLE.has(k) ? x : pick(x, allow)])) : v);
/* who : { owner, may(droit) }. Les réglages sont nettoyés une fois, AVANT d'être jugés, et ce sont ceux-là qui partent. */
export async function lookup(shop, name, raw, lang, who) {
  /* L'écran relit un prix avant de l'appliquer. Ce n'est pas un outil du modèle : il n'est pas dans TOOLS. */
  if (name === 'now') return who && (who.owner || (who.may && (await who.may('catalog.price') || await who.may('catalog.edit')))) ? now(shop, raw && raw.ids) : { ask: 'owner-only' };
  if (!who || !who.owner) shop = Object.assign(Object.create(shop), { debtors: shop.creditors || shop.debtors });
  /* Les lignes d'un fichier ; le navigateur en fait le PDF ou l'Excel. Salaires, clients, factures : au patron seul, et jamais au modèle. */
  if (name === 'file_data') { if (!who || !who.owner) return { ask: 'owner-only' }; try { return { file: await fileData(shop, raw || {}, lang) }; } catch (e) { if (!(e instanceof Ask)) throw e; return { ask: e.code, info: e.info }; } }
  const args = cleanArgs(name, raw);
  if (!who || !who.owner) {
    const rule = Object.prototype.hasOwnProperty.call(RIGHT, name) ? RIGHT[name] : null, need = typeof rule === 'function' ? rule(args) : rule;
    if (need === null || (need && !(who && who.may && await who.may(need)))) return { ask: 'owner-only' };
  }
  /* Les noms de la boutique, pour que la question se lise dans le navigateur. Un gérant n'y trouve ni fournisseurs ni statut fiscal, et les clients seulement s'il y a droit. */
  if (name === 'words') { const own = !!(who && who.owner), r = await words(shop, {}, lang, own ? {} : { suppliers: false, tax: false, clients: await who.may('customers.edit') }); return { card: r.card, args: {} }; }
  const r = name === 'home' ? await home(shop, lang === 'dj' ? 'ar' : lang === 'az' ? 'fr' : lang) : await runTool(shop, name, args, lang);
  if ((who && who.owner) || !SEEN[name]) return r;
  return { ...(r.ask ? { ask: r.ask, info: r.info } : { facts: pick(r.facts, SEEN[name]), card: pick(r.card, SEEN[name]) }), args };
}
