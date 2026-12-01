/* Les deux rappels de fin d'essai : trois jours avant, puis le dernier jour.
 *
 * Lancés par le cron du matin (functions/api/push/morning.js), indépendamment
 * des notifications iOS : un commerçant sans iPhone reçoit quand même son
 * e-mail. Une ligne push_morning_sent par rappel (« trial-j3:<fin> »,
 * « trial-j0:<fin> ») empêche tout doublon entre les deux passages du cron ;
 * un envoi raté rend sa ligne pour que le passage suivant réessaie.
 *
 * Le texte ne reprend RIEN de ce qui a été saisi à l'inscription (ni nom ni
 * commerce) : l'adresse n'est peut-être pas confirmée (ac301d46a).
 * Seuls les essais automatiques (status 'pending') sont relancés ; un essai
 * posé à la main sur un magasin actif reste l'affaire de l'opérateur.
 * tools/trial-lifecycle-test.mjs */
import { sendMail } from '../auth/_lib.js';
import { moroccoDay } from './_trial.js';
import { addBusinessDays } from './_business-day.js';

const PRICING = 'https://kiwi-os.com/#pricing';
const WHATSAPP = 'https://wa.me/212624495159';
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const frDate = (iso) => { const [, m, d] = iso.split('-').map(Number); return `${d === 1 ? '1er' : d} ${MONTHS[m - 1]}`; };

export function trialReminder(kind, end) {
  const foot = [
    '',
    `Une question, ou envie d'activer tout de suite ? Écrivez-nous sur WhatsApp : ${WHATSAPP}`,
    '',
    "L'équipe Kiwi",
  ];
  if (kind === 'j3') return {
    subject: 'Votre essai Kiwi se termine dans 3 jours',
    text: [
      'Bonjour,',
      '',
      `Votre essai gratuit de Kiwi se termine dans 3 jours, le ${frDate(end)} au soir.`,
      '',
      'Pour garder votre tableau de bord ouvert, choisissez votre formule :',
      PRICING,
      '',
      "Quoi qu'il arrive, votre caisse continue d'encaisser et vos données restent les vôtres.",
      ...foot,
    ].join('\n'),
  };
  return {
    subject: 'Dernier jour de votre essai Kiwi',
    text: [
      'Bonjour,',
      '',
      "Votre essai gratuit de Kiwi se termine ce soir.",
      '',
      "Dès demain, le tableau de bord passe en lecture seule jusqu'à l'activation : vous voyez tout, vous ne modifiez plus rien. Votre caisse, elle, continue d'encaisser.",
      '',
      'Choisissez votre formule ici :',
      PRICING,
      ...foot,
    ].join('\n'),
  };
}

async function claim(env, merchant, key, now) {
  const r = await env.DB.prepare('INSERT OR IGNORE INTO push_morning_sent (merchant, day, sent_ts) VALUES (?, ?, ?)')
    .bind(merchant, key, now).run();
  return Number(r && r.meta && r.meta.changes || 0) > 0;
}

export async function runTrialReminders(env, now = Date.now()) {
  const out = { sent: 0, failed: 0 };
  if (!env || !env.DB) return out;
  const today = moroccoDay(now);
  const due = { [addBusinessDays(today, 2)]: 'j3', [today]: 'j0' };
  let rows = [];
  try {
    rows = (await env.DB.prepare(
      `SELECT mc.merchant, mc.trial_end, a.email, a.contact_email
         FROM merchant_config mc JOIN accounts a ON a.id = mc.account_id
        WHERE mc.status = 'pending' AND mc.subscription_kind = 'trial' AND mc.trial_end IN (?, ?)`
    ).bind(...Object.keys(due)).all()).results || [];
  } catch (_) { return out; }
  for (const r of rows) {
    const kind = due[r.trial_end];
    const to = String(r.contact_email || '').trim() || String(r.email || '').trim();
    if (!kind || !to) continue;
    const key = `trial-${kind}:${r.trial_end}`;
    try { if (!(await claim(env, r.merchant, key, now))) continue; } catch (_) { continue; }
    const res = await sendMail(env, { to, ...trialReminder(kind, r.trial_end) });
    if (res && res.ok) { out.sent++; continue; }
    out.failed++;
    try { await env.DB.prepare('DELETE FROM push_morning_sent WHERE merchant = ? AND day = ?').bind(r.merchant, key).run(); } catch (_) {}
  }
  return out;
}
