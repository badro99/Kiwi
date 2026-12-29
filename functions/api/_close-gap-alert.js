// Kiwi · prévenir le patron quand une caisse ferme avec un écart.
//
// Demandé par un commerçant le 29 nov. 2026 : « quand il y a un écart lors de
// la clôture, il me faut un message, un mail, je ne sais pas quoi ». L'écart
// n'existait que sur le Z et au tableau de bord : personne ne le voyait le soir.
//
// Appelé par functions/api/cash-sessions.js quand une clôture ENTRE au registre
// (première écriture de cet identifiant : une caisse qui renvoie la même
// clôture depuis sa file ne prévient pas deux fois). Deux canaux, chacun
// facultatif, aucun ne bloque la clôture (close-never-blocks), plus la cloche
// du tableau de bord (closesToCheck, en bas) :
//  - la notification sur le téléphone du patron (app Kiwi Pro, jetons
//    `push_tokens` rôle `dashboard`, comme le point du matin) ;
//  - un courriel à l'adresse de contact du compte propriétaire
//    (contact_email, sinon l'adresse de connexion).
// Un fichier préfixé `_` n'est pas routé.
import { sendMail, storeOwner } from '../auth/_lib.js';
import { apnsConfigured, sendApnsToTokens } from './push/_dispatch.js';
import { businessDate, merchantCutoff, merchantZone } from './_business-day.js';
import { OWNER_ACTOR_ID } from './_owner-approvals.js';
import { DateTimeFormat } from './_cached-clock.js';
import Catalog from '../../assets/permissions-catalog.js';
import { blindCountOn } from './_blind-count.js';

/* Sous un dirham, c'est de la monnaie, pas un écart. */
export const GAP_ALERT_MIN_CENTS = 100;

const WORDS = {
  fr: {
    short: 'il manque', over: 'en trop', title: 'Écart à la clôture',
    expected: 'Attendu', counted: 'compté', by: 'Clôture faite par', reason: 'Motif',
    reasons: { counting: 'erreur de comptage', change: 'erreur de monnaie rendue', unrecorded: 'vente ou sortie non saisie', other: 'autre' },
    exact: 'Caisse juste, écart 0 MAD',
    uncounted: 'Caisse fermée sans compter', due: '{mad} attendus', nobody: 'Personne n’a compté le tiroir à la clôture.',
  },
  en: {
    short: 'short by', over: 'over by', overFirst: true, title: 'Till closed with a difference',
    expected: 'Expected', counted: 'counted', by: 'Closed by', reason: 'Reason',
    reasons: { counting: 'counting error', change: 'wrong change given', unrecorded: 'sale or cash out not entered', other: 'other' },
    exact: 'Till balanced, difference 0 MAD',
    uncounted: 'Till closed without a count', due: '{mad} expected', nobody: 'Nobody counted the drawer at closing.',
  },
  ar: {
    short: 'نقص', over: 'زيادة', overFirst: true, comma: '، ', title: 'فرق عند إقفال الصندوق',
    expected: 'المتوقع', counted: 'المعدود', by: 'أقفله', reason: 'السبب',
    reasons: { counting: 'خطأ في العدّ', change: 'خطأ في ردّ الباقي', unrecorded: 'بيع أو سحب لم يُسجَّل', other: 'سبب آخر' },
    exact: 'الصندوق مضبوط، الفرق 0 MAD',
    uncounted: 'أُقفل الصندوق دون عدّ', due: 'المتوقع {mad}', nobody: 'لم يَعُدّ أحد نقود الصندوق عند الإقفال.',
  },
};

export function mad(cents) {
  const v = Math.abs(Number(cents) || 0) / 100;
  const text = Number.isInteger(v) ? String(v) : v.toFixed(2).replace('.', ',');
  return text.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' MAD';
}

/* Le texte d'une alerte, dans la langue de l'appareil. Pur : testé à part. */
export function gapMessage(lang, ev) {
  const w = WORDS[lang] || WORDS.fr;
  if (ev.countedCents == null) return { title: w.uncounted + ' · ' + w.due.replace('{mad}', mad(ev.expectedCents)),
    body: w.nobody + (ev.by ? ' ' + w.by + ' ' + String(ev.by).slice(0, 60) + '.' : '') };
  const gap = Number(ev.gapCents) || 0;
  const side = gap < 0 ? w.short + ' ' + mad(gap) : w.overFirst ? w.over + ' ' + mad(gap) : mad(gap) + ' ' + w.over;
  const lines = [w.expected + ' ' + mad(ev.expectedCents) + (w.comma || ', ') + w.counted + ' ' + mad(ev.countedCents) + '.'];
  if (ev.by) lines.push(w.by + ' ' + String(ev.by).slice(0, 60) + '.');
  if (ev.reason && w.reasons[ev.reason]) lines.push(w.reason + ' : ' + w.reasons[ev.reason] + '.');
  return { title: gap === 0 ? w.exact : w.title + ' · ' + side, body: lines.join(' ') };
}

async function ownerDevices(env, merchant) {
  const base = "FROM push_tokens WHERE merchant = ? AND role = 'dashboard' AND platform = 'ios'";
  // push_tokens.lang is in prod since migration 0002: no column fallback.
  try {
    return (await env.DB.prepare(`SELECT token, lang ${base}`).bind(merchant).all()).results || [];
  } catch (_) { return []; }
}

/* L'adresse du propriétaire : le registre d'abord (merchant_config.account_id),
   sinon le compte qui a réservé ce slug à l'inscription. */
async function ownerMail(env, merchant) {
  const pick = 'SELECT COALESCE(NULLIF(TRIM(contact_email), \'\'), email) AS mail, business FROM accounts';
  try {
    const aid = await storeOwner(env, merchant);
    const row = aid
      ? await env.DB.prepare(pick + ' WHERE id = ?').bind(aid).first()
      : await env.DB.prepare(pick + ' WHERE business_slug = ?').bind(merchant).first();
    return row && row.mail ? { to: String(row.mail), shop: String(row.business || '') } : null;
  } catch (_) { return null; }
}

function when(at, zone) {
  try {
    return new DateTimeFormat('fr-FR', { timeZone: zone, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      .format(new Date(at)).replace(',', ' à');
  } catch (_) { return ''; }
}

/* Une clôture SANS comptage n'a pas d'écart à montrer, et c'est là qu'un manque
   se cacherait. Le patron est prévenu quand quelqu'un d'autre que lui ferme sans
   compter un tiroir qui doit contenir de l'argent, dans un commerce qui compte
   d'habitude (au moins un comptage dans les 30 jours) : celui qui ne compte
   jamais n'est pas dérangé tous les soirs, son rapport dit « non compté ». */
export const UNCOUNTED_LOOKBACK_MS = 30 * 86400000;
async function uncountedMatters(env, merchant, ev) {
  if (!(Number(ev.expectedCents) >= GAP_ALERT_MIN_CENTS) || ev.byOwner) return false;
  try {
    if (ev.byId) {
      const pin = await env.DB.prepare('SELECT role FROM staff_pins WHERE id = ? AND merchant = ? LIMIT 1').bind(String(ev.byId).slice(0, 96), merchant).first();
      if (pin && Catalog.ownerTitle(pin.role)) return false;
    }
    return !!(await env.DB.prepare("SELECT 1 AS yes FROM cash_session_events WHERE merchant = ? AND occurred_ts > ? AND event_type = 'close' AND counted_cents IS NOT NULL LIMIT 1")
      .bind(merchant, (Number(ev.at) || Date.now()) - UNCOUNTED_LOOKBACK_MS).first());
  } catch (_) { return false; }
}

/**
 * @param {any} env
 * @param {string} merchant
 * @param {{ gapCents: number | null, expectedCents: number | null, countedCents: number | null, by?: string, reason?: string, byId?: string, byOwner?: boolean, terminalId?: string, at?: number, ref?: string }} ev
 */
export async function alertCloseGap(env, merchant, ev) {
  const gap = Number(ev && ev.gapCents) || 0;
  const uncounted = !!ev && ev.gapCents == null && ev.countedCents == null;
  /* Un commerce qui compte à l'aveugle (_blind-count.js) apprend chaque résultat, zéro compris : téléphone et cloche. Le courriel reste pour un vrai écart. */
  const small = !uncounted && Math.abs(gap) < GAP_ALERT_MIN_CENTS;
  if (!env || !env.DB || !merchant || (small && !(await blindCountOn(env.DB, merchant)))) return { sent: 0, mailed: false, skipped: 'no-gap' };
  if (ev.ref) await noteSeen(env, merchant, ev);
  if (uncounted && !(await uncountedMatters(env, merchant, ev))) return { sent: 0, mailed: false, skipped: 'uncounted' };
  const out = { sent: 0, mailed: false };

  if (apnsConfigured(env)) {
    const devices = await ownerDevices(env, merchant);
    if (devices.length) {
      try {
        const r = await sendApnsToTokens(env, merchant, devices, (d) => ({
          ...gapMessage(d.lang, ev),
          data: { kiwi: { kind: 'close-gap', nav: 'close-gap', ref: String(ev.ref || ''), gapCents: uncounted ? null : gap } },
        }));
        out.sent = r.sent;
      } catch (_) {}
    }
  }

  const owner = env.MAIL_WEBHOOK && !small ? await ownerMail(env, merchant) : null;
  if (owner) {
    const zone = await merchantZone(env, merchant).catch(() => undefined);
    const m = gapMessage('fr', ev);
    const stamp = ev.at ? when(ev.at, zone) : '';
    const text = [
      'Bonjour,',
      '',
      'La caisse' + (owner.shop ? ' de ' + owner.shop : '') + ' a été clôturée ' + (uncounted ? 'sans compter le tiroir' : 'avec un écart') + (stamp ? ' le ' + stamp : '') + '.',
      '',
      uncounted ? 'Attendu : ' + mad(ev.expectedCents) : m.title.replace(WORDS.fr.title + ' · ', 'Écart : '),
      m.body,
      ev.terminalId ? 'Poste : ' + String(ev.terminalId).slice(0, 80) : '',
      '',
      'Le détail est dans le rapport du jour, au tableau de bord Kiwi.',
    ].filter((l, i, a) => l !== '' || (a[i - 1] !== '' && i > 0)).join('\n');
    try {
      const r = await sendMail(env, { to: owner.to, subject: '[Kiwi] ' + m.title + (owner.shop ? ' · ' + owner.shop : ''), text }, 6000);
      out.mailed = !!(r && r.ok);
    } catch (_) {}
  }
  return out;
}

/* Le troisième canal (25 déc. 2026) : la cloche du tableau de bord (notifications.js). Son texte annonçait
   « les écarts de clôture », et seuls les rapports en désaccord avec les ventes y arrivaient : l'argent
   manquant du tiroir, jamais. Ce qui part au téléphone et par courriel s'y retrouve donc : une ligne par
   clôture, trois jours, jusqu'au « C'est vérifié » du patron, gardé avec ceux des autres clôtures (_z-review.js).

   Le registre ne garde que ce que la caisse DÉCLARE : son auteur, son heure. Ce que le serveur a vu à la
   réception (l'heure, et l'auteur quand un code l'a prouvé) est donc noté à part, dans `seen` : la cloche ne
   nomme et n'excuse que quelqu'un de prouvé, et une clôture reçue aujourd'hui y vient même datée d'il y a dix
   jours (une caisse restée hors ligne, ou une date écrite exprès). Sans cette note, la ligne reste, sans nom. */
const DAY_MS = 86400000, BELL_MS = 3 * 86400000, KEEP_MS = 30 * 86400000, BELL_MAX = 12, CHECKED_FEATURE = 'z-reviewed';
const REF = /^[A-Za-z0-9._:-]{1,96}$/;
/* `closes` et `seen` sont lus par identifiant de clôture, que la caisse choisit : « constructor » n'est pas une clôture vérifiée. */
const own = (map, key) => (map && typeof map === 'object' && Object.hasOwn(map, key) ? map[key] : null);

/* Une entrée de plus dans un des deux tiroirs du document, celles de plus de trente jours s'en vont, en une seule écriture. */
async function keep(db, merchant, drawer, ref, entry, now) {
  const text = JSON.stringify(entry);
  await db.prepare(`INSERT INTO store_docs (merchant, feature, data, rev, updated_ts)
    VALUES (?1, ?2, json_object(?3, json_object(?4, json(?5))), 1, ?6)
    ON CONFLICT (merchant, feature) DO UPDATE SET data = json_set(store_docs.data, '$.' || ?3, (
        SELECT json_group_object(k, json(v)) FROM (
          SELECT key AS k, value AS v FROM json_each(store_docs.data, '$.' || ?3) WHERE type = 'object' AND key <> ?4 AND json_extract(value, '$.at') >= ?7
          UNION ALL SELECT ?4, ?5))),
      rev = store_docs.rev + 1, updated_ts = excluded.updated_ts`)
    .bind(merchant, CHECKED_FEATURE, drawer, ref, text, now, now - KEEP_MS).run();
}
async function noteSeen(env, merchant, ev) {
  if (!REF.test(String(ev.ref || ''))) return;
  const now = Date.now();
  try { await keep(env.DB, merchant, 'seen', ev.ref, { at: now, id: String(ev.byId || '').slice(0, 96), name: String(ev.by || '').slice(0, 60) }, now); } catch (_) { /* la ligne viendra sans nom */ }
}

export async function closesToCheck(db, merchant, now = Date.now()) {
  const env = { DB: db }, out = [], since = now - BELL_MS, blind = await blindCountOn(db, merchant), min = blind ? 0 : GAP_ALERT_MIN_CENTS;
  let rows, doc = {};
  const closesSql = `SELECT id, expected_cents AS expected, counted_cents AS counted, gap_cents AS gap, gap_reason AS reason, occurred_ts AS at
      FROM cash_session_events WHERE merchant = ? AND event_type = 'close' AND (counted_cents IS NULL OR ABS(gap_cents) >= ?)`;
  try {
    rows = (await db.prepare(closesSql + ' AND occurred_ts >= ? ORDER BY counted_cents IS NULL, occurred_ts DESC LIMIT 60').bind(merchant, min, since).all()).results || [];
  } catch (_) { return out; }
  try { doc = JSON.parse((await db.prepare('SELECT data FROM store_docs WHERE merchant = ? AND feature = ?').bind(merchant, CHECKED_FEATURE).first()).data) || {}; } catch (_) {}
  const late = Object.keys(doc.seen || {}).filter((id) => Number((own(doc.seen, id) || {}).at) >= since && !rows.some((r) => r.id === id));
  if (late.length) {
    try { rows = rows.concat((await db.prepare(closesSql + ' AND id IN (SELECT value FROM json_each(?)) LIMIT 60').bind(merchant, min, JSON.stringify(late)).all()).results || []); } catch (_) {}
  }
  if (!rows.length) return out;
  const zone = await merchantZone(env, merchant), cutoff = await merchantCutoff(env, merchant);
  for (const row of rows) {
    if (out.length >= BELL_MAX) break;
    if (own(doc.closes, row.id)) continue;
    const at = Number(row.at) || 0, uncounted = row.counted == null, who = own(doc.seen, row.id) || {};
    /* Rien à vérifier : une information des dernières 24 heures, pas une tâche (comptage à l'aveugle seulement). */
    const exact = !uncounted && Math.abs(Number(row.gap) || 0) < GAP_ALERT_MIN_CENTS;
    if (exact && Math.max(at, Number(who.at) || 0) < now - DAY_MS) continue;
    if (uncounted && !(await uncountedMatters(env, merchant, { gapCents: null, countedCents: null, expectedCents: row.expected, byId: who.id, byOwner: who.id === OWNER_ACTOR_ID, at }))) continue;
    out.push({ ref: row.id, at, day: businessDate(at, cutoff, zone), cents: uncounted ? null : Number(row.gap) || 0, expected: Number(row.expected) || 0,
      counted: uncounted ? null : Number(row.counted) || 0, by: String(who.name || '').slice(0, 60), reason: row.reason || '', ...(exact ? { exact: true } : {}) });
  }
  return out.sort((a, b) => b.at - a.at);
}

/* « C'est vérifié » sur une clôture : un vrai identifiant de clôture de ce commerce, rien d'autre. */
export async function closeChecked(db, merchant, ref, by, now = Date.now()) {
  if (!REF.test(ref)) return { ok: false, error: 'close' };
  if (!(await db.prepare("SELECT 1 AS yes FROM cash_session_events WHERE merchant = ? AND id = ? AND event_type = 'close'").bind(merchant, ref).first())) return { ok: false, error: 'close' };
  await keep(db, merchant, 'closes', ref, { at: now, by: by === 'operator' ? 'operator' : 'owner' }, now);
  return { ok: true, close: ref };
}
