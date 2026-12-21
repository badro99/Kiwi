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

const PRICING = { fr: 'https://kiwi-os.com/fr/#pricing', en: 'https://kiwi-os.com/en/#pricing', ar: 'https://kiwi-os.com/ar/#pricing' };
const WHATSAPP = 'https://wa.me/212624495159';
const MONTHS = {
  fr: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'ماي', 'يونيو', 'يوليوز', 'غشت', 'شتنبر', 'أكتوبر', 'نونبر', 'دجنبر'],
};
const dayOf = (iso, lang) => { const [, m, d] = iso.split('-').map(Number); return `${d === 1 && lang === 'fr' ? '1er' : d} ${MONTHS[lang][m - 1]}`; };

/* L'arabe est écrit pour un commerçant marocain, pas traduit du français. */
const COPY = {
  fr: {
    hello: 'Bonjour,',
    j3: ['Votre essai Kiwi se termine dans 3 jours',
      (end) => `Votre essai gratuit de Kiwi se termine dans 3 jours, le ${end} au soir.`,
      'Pour garder votre tableau de bord ouvert, choisissez votre formule :',
      "Quoi qu'il arrive, votre caisse continue d'encaisser et vos données restent les vôtres."],
    j0: ['Dernier jour de votre essai Kiwi',
      'Votre essai gratuit de Kiwi se termine ce soir.',
      "Dès demain, le tableau de bord passe en lecture seule jusqu'à l'activation : vous voyez tout, vous ne modifiez plus rien. Votre caisse, elle, continue d'encaisser.",
      'Choisissez votre formule ici :'],
    ask: "Une question, ou envie d'activer tout de suite ? Écrivez-nous sur WhatsApp :",
    sign: "L'équipe Kiwi",
  },
  en: {
    hello: 'Hello,',
    j3: ['Your Kiwi trial ends in 3 days',
      (end) => `Your free Kiwi trial ends in 3 days, on the evening of ${end}.`,
      'To keep your dashboard open, choose your plan:',
      'Whatever you decide, your till keeps taking payments and your data stays yours.'],
    j0: ['Last day of your Kiwi trial',
      'Your free Kiwi trial ends tonight.',
      'From tomorrow the dashboard is read-only until you activate a plan: you can see everything but change nothing. Your till keeps taking payments.',
      'Choose your plan here:'],
    ask: 'Got a question, or want to activate right away? Message us on WhatsApp:',
    sign: 'The Kiwi team',
  },
  ar: {
    hello: 'السلام عليكم،',
    j3: ['بقيت 3 أيام على نهاية تجربتك مع Kiwi',
      (end) => `تنتهي تجربتك المجانية مع Kiwi بعد 3 أيام، مساء ${end}.`,
      'لتبقى لوحة التحكم مفتوحة، اختر الباقة التي تناسبك:',
      'ومهما كان قرارك، الكاشير يبقى شغالا وبياناتك تبقى ملكك.'],
    j0: ['اليوم آخر يوم في تجربتك مع Kiwi',
      'تجربتك المجانية مع Kiwi تنتهي هذا المساء.',
      'ابتداء من الغد، تبقى لوحة التحكم للاطلاع فقط إلى أن تفعّل اشتراكك: ترى كل شيء لكن لا تستطيع التعديل. أما الكاشير فيواصل البيع بشكل عادي.',
      'اختر باقتك من هنا:'],
    ask: 'عندك سؤال، أو تريد التفعيل الآن؟ راسلنا على واتساب:',
    sign: 'فريق Kiwi',
  },
};

export function trialReminder(kind, end, language = 'fr') {
  const lang = COPY[language] ? language : 'fr';
  const c = COPY[lang];
  const foot = ['', `${c.ask} ${WHATSAPP}`, '', c.sign];
  if (kind === 'j3') {
    const [subject, ends, choose, whatever] = c.j3;
    return { subject, text: [c.hello, '', ends(dayOf(end, lang)), '', choose, PRICING[lang], '', whatever, ...foot].join('\n') };
  }
  const [subject, tonight, tomorrow, choose] = c.j0;
  return { subject, text: [c.hello, '', tonight, '', tomorrow, '', choose, PRICING[lang], ...foot].join('\n') };
}

/* La langue choisie à l'inscription (functions/api/account/signup-profile.js).
 * Sans profil lisible, le français, comme avant : un rappel part toujours. */
async function languageOf(env, accountId) {
  try {
    const row = await env.DB.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'signup-profile'").bind('account:' + accountId).first();
    const lang = row && JSON.parse(row.data).lang;
    return COPY[lang] ? lang : 'fr';
  } catch (_) { return 'fr'; }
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
      `SELECT mc.merchant, mc.trial_end, a.id AS account_id, a.email, a.contact_email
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
    const res = await sendMail(env, { to, ...trialReminder(kind, r.trial_end, await languageOf(env, r.account_id)) });
    if (res && res.ok) { out.sent++; continue; }
    out.failed++;
    try { await env.DB.prepare('DELETE FROM push_morning_sent WHERE merchant = ? AND day = ?').bind(r.merchant, key).run(); } catch (_) {}
  }
  return out;
}
