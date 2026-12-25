/* ═══════════════════════════════════════════════════════════════════════════
 * Le relais d'impression prévient l'équipe Kiwi AVANT que le commerçant appelle.
 * ---------------------------------------------------------------------------
 * Pasta Corner, 26 nov. 2026 : l'imprimante a cessé de lire ses données à
 * 14 h 39, le pont Android 1.0.5 est resté bloqué douze minutes, tickets et
 * tiroir compris. Le serveur le voyait (tickets réclamés jamais acquittés,
 * ticket réclamé 131 s après son dépôt), mais personne n'était prévenu : on l'a
 * appris par le commerçant.
 *
 * Trois signaux, tous lus là où le serveur passe déjà (aucune tâche planifiée) :
 *   stuck    · un ticket réclamé n'a pas été acquitté dans le bail de 30 s
 *              (le tour du pont le marque « uncertain ») ;
 *   slow     · un ticket réclamé plus de 15 s après son dépôt (le pont était
 *              occupé ou bloqué ailleurs) ;
 *   offline  · une caisse dépose et aucun pont n'est en ligne (relay-offline) ;
 *   printer  · le pont répond, l'imprimante non : le ticket est revenu en file
 *              après plusieurs essais. Jusqu'au 25 déc. 2026 ces reprises
 *              passaient pour un pont lent, ou pour « aucun pont » ;
 *   direct   · l'appli iPad n'a pas joint son imprimante, et aucun pont n'est là
 *              pour prendre le relais : on nomme l'imprimante (25 déc. 2026).
 *
 * Chacun ouvre (ou réveille) UNE tâche opérateur par commerce et par journée de
 * service (coupure à 5 h, comme la caisse) : operator_tasks, signal_key
 * « print:AAAA-MM-JJ ». La console la montre dans sa file. Le courriel
 * d'alerte (SUPPORT_ALERT_EMAIL via MAIL_WEBHOOK, le canal du support) part
 * seulement quand la tâche naît ou se rouvre, jamais à chaque ticket.
 * Rien ici ne doit ralentir ni casser le relais : tout est rattrapé, et
 * l'appelant le lance hors de la réponse (waitUntil).
 * ═══════════════════════════════════════════════════════════════════════════ */

import { sendMail } from '../../auth/_lib.js';
import { alertRecipients } from '../_support-triage.js';

export const SLOW_CLAIM_MS = 15000;
/* Une tâche déjà touchée il y a moins de 5 min n'est pas réécrite : un pont
   bloqué produit un signal par tour, la file n'a besoin que du premier. */
const TOUCH_EVERY_MS = 5 * 60 * 1000;
const DAY_MS = 86400000, CUT_MS = 5 * 3600000;
const ACTOR = 'system:print-watch';

const COPY = {
  stuck: {
    title: 'Impression bloquée',
    priority: 1,
    what: (d) => `${d.count} ticket(s) pris par le pont sans confirmation d'impression en 30 s.`,
  },
  slow: {
    title: 'Impression lente',
    priority: 2,
    what: (d) => `Ticket récupéré par le pont ${Math.round(d.waitMs / 1000)} s après son envoi (attendu : moins de 5 s).`,
  },
  silent: {
    title: 'Pont d’impression muet',
    priority: 1,
    what: (d) => `Le pont ne répond plus depuis ${Math.round(d.silentMs / 60000)} min, en plein service (dernier ticket il y a ${Math.round(d.sinceJobMs / 60000)} min).`,
  },
  waiting: {
    title: 'Tickets en attente',
    priority: 1,
    what: (d) => `${d.count} ticket(s) en attente depuis plus d’une minute : aucun pont ne les prend.`,
  },
  offline: {
    title: 'Pont d’impression hors ligne',
    priority: 1,
    what: () => 'Une caisse a envoyé un ticket et aucun pont d’impression ne répond depuis 45 s.',
  },
  printer: {
    title: 'Imprimante injoignable',
    priority: 1,
    what: (d) => `Le pont répond, mais l'imprimante ${d.target || ''} non : ${d.count || 1} ticket(s) en file${d.error ? ' (' + bridgeWhy(d.error) + ')' : ''}.`.replace(/ {2,}/g, ' '),
    advice: 'À faire : appeler le commerce. Vérifier que cette imprimante est allumée, qu’elle a du papier et son câble réseau, et que la tablette du pont est sur le même Wi-Fi. Le ticket sort tout seul dès qu’elle répond, dans les 10 min.',
  },
  direct: {
    title: 'Imprimante injoignable',
    priority: 1,
    what: (d) => `${d.printer} ne répond pas à la caisse, après deux essais directs${WHY[d.reason] ? ' (' + WHY[d.reason] + ')' : ''}.`,
    advice: 'À faire : appeler le commerce. Vérifier que cette imprimante est allumée, qu’elle a du papier et son câble réseau, puis que l’appareil de caisse est sur le même Wi-Fi. En attendant, un bon de cuisine sort à l’imprimante du comptoir.',
  },
};
const WHY = { timeout: 'aucune réponse', refused: 'connexion refusée : occupée par un autre appareil', unreachable: 'absente du réseau', 'local-network-denied': 'l’accès au réseau local est refusé dans les réglages de l’iPad' };
const ADVICE = 'À faire : appeler le commerce. Vérifier que l’imprimante est allumée, a du papier et répond sur le réseau, puis redémarrer l’app Kiwi Print Bridge sur la tablette (version 1.0.7 ou plus).';

/* L'erreur rendue par le pont, en clair. Une tablette passée sur un autre Wi-Fi que
   l'imprimante est la panne la plus longue à trouver : le message d'Android la trahit
   (« failed to connect to /192.168.1.196 … from /192.168.100.200 »). */
export function bridgeWhy(error) {
  const e = String(error || ''), nets = /to \/?(\d+\.\d+\.\d+)\.\d+\b.*from \/?(\d+\.\d+\.\d+)\.\d+/.exec(e);
  if (nets && nets[1] !== nets[2]) return `la tablette est sur un autre réseau, ${nets[2]}.x, que l'imprimante, ${nets[1]}.x`;
  if (/ECONNREFUSED|refused/i.test(e)) return 'connexion refusée : imprimante occupée par un autre appareil';
  return 'aucune réponse';
}

export function serviceDay(t) {
  return new Date(Math.floor((t - CUT_MS) / DAY_MS) * DAY_MS).toISOString().slice(0, 10);
}

export function incidentDetail(kind, d, t) {
  const copy = COPY[kind];
  const lines = [copy.what(d)];
  if (d.bridge) lines.push('Pont : ' + d.bridge + (d.version ? ' · ' + d.version : '') + '.');
  if (d.target && kind !== 'printer') lines.push('Imprimante : ' + d.target + '.');
  lines.push('Constaté à ' + new Date(t).toISOString().slice(11, 16) + ' UTC.');
  lines.push(copy.advice || ADVICE);
  return lines.join('\n');
}

function uuid() {
  try { return crypto.randomUUID(); } catch (_) { return 'pw-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
}

/* Ouvre, réveille ou laisse la tâche du jour. Renvoie 'created' | 'reopened' |
   'touched' | 'quiet' | 'failed'. Ne lève jamais. */
export async function raisePrintIncident(env, merchant, kind, d = {}, t = Date.now()) {
  if (!env || !env.DB || !merchant || !COPY[kind]) return 'failed';
  const copy = COPY[kind];
  const signal = 'print:' + serviceDay(t);
  const title = copy.title + ' · ' + merchant;
  const detail = incidentDetail(kind, d, t).slice(0, 2000);
  try {
    const prior = await env.DB.prepare(
      'SELECT id, status, priority, updated_ts FROM operator_tasks WHERE merchant = ? AND signal_key = ?'
    ).bind(merchant, signal).first();
    let outcome;
    if (!prior) {
      const id = 'pw_' + uuid().replace(/-/g, '').slice(0, 24);
      const mutation = uuid();
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO operator_tasks (id, merchant, signal_key, title, detail, priority, source_ts, mutation_id, created_ts, updated_ts, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`
        ).bind(id, merchant, signal, title, detail, copy.priority, t, mutation, t, t, ACTOR),
        env.DB.prepare(
          `INSERT INTO operator_task_events (id, task_id, merchant, actor_id, actor, action, detail, ts)
           SELECT ?, id, merchant, ?, ?, 'created', ?, ? FROM operator_tasks WHERE id = ? AND mutation_id = ?`
        ).bind(mutation, ACTOR, 'Veille impression', title, t, id, mutation),
      ]);
      outcome = 'created';
    } else if (t - Number(prior.updated_ts || 0) < TOUCH_EVERY_MS) {
      return 'quiet';
    } else {
      const reopen = prior.status === 'resolved' || prior.status === 'snoozed';
      const mutation = uuid();
      await env.DB.batch([
        env.DB.prepare(
          `UPDATE operator_tasks SET title = ?, detail = ?, priority = MIN(priority, ?), source_ts = ?, updated_ts = ?,
             status = CASE WHEN status IN ('resolved', 'snoozed') THEN 'open' ELSE status END,
             snoozed_until = CASE WHEN status IN ('resolved', 'snoozed') THEN NULL ELSE snoozed_until END,
             version = version + 1, mutation_id = ?
           WHERE id = ?`
        ).bind(title, detail, copy.priority, t, t, mutation, prior.id),
        env.DB.prepare(
          `INSERT INTO operator_task_events (id, task_id, merchant, actor_id, actor, action, detail, ts)
           SELECT ?, id, merchant, ?, ?, ?, ?, ? FROM operator_tasks WHERE id = ? AND mutation_id = ?`
        ).bind(mutation, ACTOR, 'Veille impression', reopen ? 'reopened' : 'signal', kind, t, prior.id, mutation),
      ]);
      outcome = reopen ? 'reopened' : 'touched';
    }
    if (outcome === 'created' || outcome === 'reopened') await mailTeam(env, merchant, title, detail);
    return outcome;
  } catch (_) {
    return 'failed';
  }
}

async function mailTeam(env, merchant, title, detail) {
  const to = alertRecipients(env);
  if (!to.length || !env.MAIL_WEBHOOK) return;
  const text = detail + '\n\nÀ suivre dans la console Kiwi, file des tâches (' + merchant + '). Ce courriel part une fois par incident et par journée.';
  try { await Promise.all(to.map((address) => sendMail(env, { to: address, subject: '[IMPRESSION] ' + title, text }, 6000))); } catch (_) {}
}

/* Le pont annonce sa version dans son User-Agent à chaque tour. La version
   enregistrée à l'appairage restait figée : la console montrait 1.0.5 sur une
   tablette mise à jour. */
/* Android : « kiwi-print-bridge-android/1.0.6 ». Node et Rust : « kiwi-printer-bridge/1.4.4 ».
   Le pont Node ajoute « node » depuis 1.4.7 (celui qui sait se mettre à jour seul). */
const UA_ANDROID = /kiwi-print-bridge-android\/(\d{1,3}\.\d{1,3}\.\d{1,3})\b/i;
const UA_DESKTOP = /kiwi-printer-bridge\/(\d{1,3}\.\d{1,3}\.\d{1,3})\b/i;
export function bridgeVersionFrom(request) {
  const ua = String(request && request.headers && request.headers.get('User-Agent') || '');
  let m = UA_ANDROID.exec(ua);
  if (m) return { platform: 'android', version: m[1] };
  m = UA_DESKTOP.exec(ua);
  if (!m) return null;
  return /\bnode\b/i.test(ua.slice(m.index + m[0].length)) ? { platform: 'desktop', version: m[1], runtime: 'node' } : { platform: 'desktop', version: m[1] };
}

/* La dernière version de l'app Android, celle de /downloads/kiwi-print-bridge.apk.
   À relever avec versionName dans bridge/android/app/build.gradle (le test
   android-print-bridge-test tient les deux ensemble). */
export const ANDROID_BRIDGE_LATEST = '1.0.12';
export const ANDROID_BRIDGE_URL = 'https://kiwi-os.com/downloads/kiwi-print-bridge.apk';
/* Empreinte et taille de downloads/kiwi-print-bridge.apk (print-watch-test les
   recalcule sur le fichier). À partir de 1.0.8 le pont télécharge l'APK, refuse
   tout fichier qui n'a pas exactement cette empreinte, puis s'installe seul au
   calme. Une offre sans empreinte retombe sur la notification de 1.0.7. */
export const ANDROID_BRIDGE_SHA256 = '9c7c4e76b9c8889de36433362198b29336f7d42c3d40f37eccaab2d10ae65225';
export const ANDROID_BRIDGE_SIZE = 610083;

export function olderThan(version, latest) {
  const a = String(version || '').split('.').map(Number), b = String(latest).split('.').map(Number);
  if (a.length !== 3 || a.some((n) => !Number.isInteger(n))) return false;
  for (let i = 0; i < 3; i++) { if (a[i] !== b[i]) return a[i] < b[i]; }
  return false;
}

/* Le pont Node (Mac, Linux, Raspberry), celui de /downloads/kiwi-printer-bridge.js,
   copie de bridge/server.js (bridge-self-update-test tient la copie, l'empreinte,
   la taille et la version ensemble). À partir de 1.4.7 il se remplace seul quand
   un service le relance (bridge/server.js › maybeSelfUpdate). Le pont Rust
   (1.5 et plus) ne dit pas « node » et n'en reçoit pas. */
export const NODE_BRIDGE_LATEST = '1.4.8';
export const NODE_BRIDGE_URL = 'https://kiwi-os.com/downloads/kiwi-printer-bridge.js';
export const NODE_BRIDGE_SHA256 = 'af3eda4a84b1054ae48b7df9f678fd57f7f4418d04e48365c058a21c33b940cc';
export const NODE_BRIDGE_SIZE = 69551;

export function updateOffer(seen) {
  if (seen && seen.platform === 'desktop' && seen.runtime === 'node' && olderThan(seen.version, NODE_BRIDGE_LATEST)) {
    return { version: NODE_BRIDGE_LATEST, url: NODE_BRIDGE_URL, sha256: NODE_BRIDGE_SHA256, size: NODE_BRIDGE_SIZE };
  }
  if (!seen || seen.platform !== 'android' || !olderThan(seen.version, ANDROID_BRIDGE_LATEST)) return null;
  return { version: ANDROID_BRIDGE_LATEST, url: ANDROID_BRIDGE_URL, sha256: ANDROID_BRIDGE_SHA256, size: ANDROID_BRIDGE_SIZE };
}

/* Pour la console : la dernière version que ce pont devrait avoir, ou null s'il
   est à jour ou qu'on ne sait pas le comparer. La plateforme est celle de
   l'appairage (process.platform du pont Node : darwin, linux, win32 ; android).
   Le pont Rust commence à 1.5.0 : une version 1.5 ou plus n'est pas comparée
   au fichier Node. */
export function latestFor(platform, version) {
  const p = String(platform || '').toLowerCase();
  if (p === 'android') return olderThan(version, ANDROID_BRIDGE_LATEST) ? ANDROID_BRIDGE_LATEST : null;
  if (['darwin', 'linux', 'win32'].includes(p) && olderThan(version, '1.5.0')) return olderThan(version, NODE_BRIDGE_LATEST) ? NODE_BRIDGE_LATEST : null;
  return null;
}

/* Mesures que le pont envoie avec son accusé (ouverture et écriture, en ms) :
   gardées sur la ligne du ticket pour distinguer imprimante lente, réseau
   lent et pont lent. Colonnes de la migration 0039 ; sans elles (prod en
   retard sur schema.sql), l'accusé passe quand même. */
export async function saveTiming(env, merchant, bridgeId, id, timing) {
  if (!timing || typeof timing !== 'object') return;
  const ms = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 ? Math.min(n, 600000) : null; };
  const connect = ms(timing.connectMs), write = ms(timing.writeMs);
  if (connect == null && write == null) return;
  try {
    await env.DB.prepare(
      'UPDATE print_jobs SET connect_ms = ?, write_ms = ?, reused = ? WHERE id = ? AND merchant = ? AND bridge_id = ?'
    ).bind(connect, write, timing.reused ? 1 : 0, id, merchant, bridgeId).run();
  } catch (_) {}
}
