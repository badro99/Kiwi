/* La caisse boutique et maison · « WhatsApp » : les relances clients depuis la
 * tablette (propriétaire, 28 novembre 2026).
 *
 * La tablette du comptoir a WhatsApp. Cet écran prépare les messages qui valent
 * la peine d'être envoyés aujourd'hui, et les envoie un par un :
 *
 *   · Avoirs qui expirent   l'argent du client, à utiliser avant une date.
 *   · Anniversaires         les 7 prochains jours.
 *   · À reconquérir         plus vus depuis 60 jours.
 *   · Fidèles               les meilleurs clients (segment VIP du carnet).
 *   · Nouveaux              première visite ce mois-ci.
 *
 * Rien ne part tout seul : « Ouvrir WhatsApp » ouvre la conversation avec le
 * texte déjà écrit, la vendeuse appuie sur Envoyer, la file passe au client
 * suivant. Gratuit : un lien wa.me, aucune API payante.
 *
 * Deux règles de consentement. Une OFFRE (remise, anniversaire, retour) ne va
 * qu'aux clients qui ont accepté WhatsApp sur leur fiche. Un rappel d'AVOIR
 * concerne l'argent que le client a déjà chez nous : il part à tout client qui
 * a laissé son numéro.
 *
 * Le journal des envois (`outreach`, functions/api/store.js) est partagé entre
 * les tablettes du magasin : un client relancé sur l'une ne l'est pas une
 * seconde fois sur l'autre. Il ne garde que des identifiants de fiche, jamais
 * un nom ni un numéro.
 *
 * Les phrases de l'écran vivent ici (caisse-lang.js est gelé en taille) ; les
 * messages aux clients aussi, en français, anglais et darija. */

const DAY = 86400000;
const NO_EXPIRY_YEAR = 2900;   // functions/api/store-credits.js range « sans limite » en 2999
const SENT_KEEP_MS = 180 * DAY;
const SENT_MAX = 3000;
const OFFER_DAYS = 7;
const WINBACK_DAYS = 60;
const NEW_DAYS = 30;
/* « À reconquérir » suit la règle unique du carnet (functions/api/_rules-segments.js) : trois fois le rythme du métier. */
const winbackDays = () => { try { const r = window.KiwiClients && window.KiwiClients.segmentRules && window.KiwiClients.segmentRules(); return (r && r.dormantDays) || WINBACK_DAYS; } catch (_) { return WINBACK_DAYS; } };
const BIRTHDAY_AHEAD = 7;
/* Clés techniques, jamais du texte lu : en table, pour la garde i18n. */
const KIND = { avoir: 'avoir', birthday: 'birthday', winback: 'winback', vip: 'vip', fresh: 'fresh', note: 'note', retention: 'retention' };
const ORDER = [KIND.avoir, KIND.birthday, KIND.winback, KIND.vip, KIND.fresh];
const LANGS = ['fr', 'ar', 'en'];
const LEVEL = { warn: 'warn', success: 'success' };
const FEATURE = 'outreach';
const LOCAL = 'kiwi:outreach:v1:';

const PHRASES = {
  'WhatsApp': ['WhatsApp', 'واتساب'],
  'Relances WhatsApp': ['WhatsApp follow-ups', 'رسائل واتساب للزبناء'],
  'Des messages prêts, envoyés depuis cette tablette. « Ouvrir WhatsApp » écrit le texte, vous appuyez sur Envoyer.': ['Ready-made messages, sent from this tablet. "Open WhatsApp" writes the text, you press Send.', 'رسائل واجدة، كتمشي من هاد التابليت. «حل واتساب» كيكتب الميساج، وانت كتبرك على إرسال.'],
  'Avoirs qui expirent': ['Credit notes expiring', 'بونات قربات تسالي'],
  'Anniversaires': ['Birthdays', 'أعياد الميلاد'],
  'À reconquérir': ['Win back', 'زبناء غابو'],
  'Clients fidèles': ['Loyal customers', 'الزبناء الأوفياء'],
  'Nouveaux clients': ['New customers', 'زبناء جداد'],
  'Offre du tableau de bord': ['Dashboard offer', 'عرض من لوحة التحكم'],
  'Leur argent, à utiliser avant la date': ['Their money, to use before the date', 'فلوسهم، خاصهم يستعملوها قبل التاريخ'],
  'Dans les 7 prochains jours': ['In the next 7 days', 'فالسبع أيام الجايين'],
  'Plus vus depuis {n} jours': ['Not seen for {n} days', 'ما جاوش هادي {n} يوم'],
  'Vos meilleurs clients': ['Your best customers', 'أحسن الزبناء ديالك'],
  'Première visite ce mois-ci': ['First visit this month', 'أول زيارة هاد الشهر'],
  'à relancer': ['to message', 'للإرسال'],
  'Préparer': ['Prepare', 'وجّد'],
  'Rien à envoyer': ['Nothing to send', 'والو للإرسال'],
  'Remise offerte': ['Discount offered', 'التخفيض'],
  'jusqu’au': ['until', 'حتى'],
  'Langue du message': ['Message language', 'لغة الميساج'],
  'sous {n} j': ['within {n} d', 'فـ {n} أيام'],
  'Ouvrir WhatsApp': ['Open WhatsApp', 'حل واتساب'],
  'Passer': ['Skip', 'دوز'],
  'Terminer': ['Done', 'سالي'],
  'Annuler le dernier': ['Undo last', 'رجع الأخير'],
  'Message prêt dans WhatsApp, appuyez sur Envoyer.': ['Message ready in WhatsApp, press Send.', 'الميساج واجد فواتساب، برك على إرسال.'],
  'Impossible d’ouvrir WhatsApp sur cet appareil.': ['WhatsApp could not be opened on this device.', 'ما قدرناش نحلو واتساب فهاد الجهاز.'],
  'Tout est envoyé. Bravo.': ['Everything is sent. Well done.', 'كلشي تصيفط. برافو.'],
  'Envoyés récemment': ['Recently sent', 'تصيفطو مؤخرا'],
  'Aucun envoi pour l’instant.': ['Nothing sent yet.', 'حتى حاجة ما تصيفطات باقي.'],
  'Les offres ne partent qu’aux clients qui ont accepté WhatsApp sur leur fiche. Un rappel d’avoir concerne l’argent du client : il part à tout client qui a laissé son numéro.': ['Offers only go to customers who accepted WhatsApp on their record. A credit note reminder is about the customer\'s own money: it goes to every customer who left a number.', 'العروض كتمشي غير للزبناء اللي قبلو واتساب فالفيشة ديالهم. التذكير بالبون كيخص الفلوس ديال الزبون: كيمشي لأي زبون خلا الرقم ديالو.'],
  'Avoir {code} · {amount} · expire le {date}': ['Credit {code} · {amount} · expires {date}', 'البون {code} · {amount} · كيسالي {date}'],
  'Anniversaire le {date}': ['Birthday on {date}', 'عيد الميلاد نهار {date}'],
  'Dernière visite il y a {n} jours': ['Last visit {n} days ago', 'آخر زيارة هادي {n} يوم'],
  '{n} visites': ['{n} visits', '{n} زيارات'],
  'Première visite il y a {n} jours': ['First visit {n} days ago', 'أول زيارة هادي {n} يوم'],
  '{n} sur {total}': ['{n} of {total}', '{n} من {total}'],
  'Choisissez une remise pour préparer cette offre.': ['Pick a discount to prepare this offer.', 'ختار التخفيض باش توجد هاد العرض.'],
  'Retour': ['Back', 'رجوع'],
  'Choisissez une remise': ['Pick a discount', 'ختار التخفيض'],
  'message prêt': ['message ready', 'ميساج واجد'],
  'messages prêts': ['messages ready', 'ميساجات واجدين'],
  'Valable jusqu’au': ['Valid until', 'صالح حتى'],
  'Aperçu du message': ['Message preview', 'شوف الميساج قبل'],
  'Attend une remise': ['Waiting for a discount', 'كيتسنى التخفيض'],
  'Rien aujourd’hui': ['Nothing today', 'والو اليوم'],
  'Personne à relancer ici aujourd’hui.': ['Nobody to message here today.', 'حتى زبون ما خاصو ميساج هنا اليوم.'],
  'Préparer 1 message': ['Prepare 1 message', 'وجّد ميساج واحد'],
  'Préparer {n} messages': ['Prepare {n} messages', 'وجّد {n} ميساجات'],
  'Choisissez d’abord une remise': ['Pick a discount first', 'ختار التخفيض قبل'],
  'et 1 autre client, chacun à son prénom': ['and 1 more customer, each by first name', 'وزبون آخر، كل واحد بسميتو'],
  'et {n} autres clients, chacun à son prénom': ['and {n} more customers, each by first name', 'و{n} زبناء آخرين، كل واحد بسميتو'],
  '1 message préparé': ['1 message prepared', 'ميساج واحد توجد'],
  '{n} messages préparés': ['{n} messages prepared', '{n} ميساجات توجدو'],
  'Message': ['Message', 'الميساج'],
  'Message WhatsApp': ['WhatsApp message', 'ميساج واتساب'],
  'Message libre': ['Free message', 'ميساج حر'],
  'Rappel d’avoir': ['Credit reminder', 'تذكير بالبون'],
  'Anniversaire': ['Birthday', 'عيد الميلاد'],
  'Vous nous manquez': ['We miss you', 'توحشناك'],
  'Merci fidélité': ['Loyalty thanks', 'شكرا على الثقة'],
  'Bienvenue': ['Welcome', 'مرحبا'],
  'Accepte les offres WhatsApp': ['Accepts WhatsApp offers', 'قابل العروض فواتساب'],
  'N’a pas accepté les offres WhatsApp : un message simple ou un rappel d’avoir seulement.': ['Has not accepted WhatsApp offers: a plain message or a credit reminder only.', 'ما قبلش العروض فواتساب: غير ميساج عادي ولا تذكير بالبون.'],
  'Pas de numéro WhatsApp valide sur cette fiche.': ['No valid WhatsApp number on this record.', 'ما كاينش رقم واتساب صحيح فهاد الفيشة.'],
};
const tr = (s, vars) => {
  const C = typeof window !== 'undefined' ? window.KiwiCaisseLang : null;
  let lang = 'fr';
  try { lang = (C && C.get && C.get()) || 'fr'; } catch (_) { lang = 'fr'; }
  const own = PHRASES[s];
  let out = own && (lang === 'en' || lang === 'ar') ? own[lang === 'en' ? 0 : 1] : (C && typeof C.tr === 'function' && !own ? C.tr(s) : s);
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (vars[k] == null ? m : String(vars[k])));
  return out;
};
const tillLang = () => { try { const l = window.KiwiCaisseLang && window.KiwiCaisseLang.get && window.KiwiCaisseLang.get(); return LANGS.indexOf(l) >= 0 ? l : 'fr'; } catch (_) { return 'fr'; } };

/* ── Les messages aux clients ─────────────────────────────────────────────
 * Écrits pour être lus sur un téléphone : courts, au prénom, une seule chose à
 * faire. Le darija est écrit en darija, pas traduit du français. */
const MESSAGES = {
  fr: {
    avoir: 'Bonjour {first}, c’est {shop}. Votre avoir {code} de {amount} expire le {date}. Passez nous voir avant cette date pour en profiter. À très vite !',
    birthday: 'Joyeux anniversaire {first} ! Toute l’équipe de {shop} vous offre {pct} % de remise jusqu’au {until}. Montrez simplement ce message en caisse.',
    winback: 'Bonjour {first}, vous nous manquez chez {shop} ! Pour votre retour, {pct} % de remise jusqu’au {until}. Montrez simplement ce message en caisse.',
    vip: 'Bonjour {first}, merci pour votre fidélité. Chez {shop}, vous avez {pct} % de remise jusqu’au {until}. Montrez simplement ce message en caisse.',
    fresh: 'Bonjour {first}, merci pour votre première visite chez {shop} ! Sur votre prochain achat, {pct} % de remise jusqu’au {until}. Montrez simplement ce message en caisse.',
    note: 'Bonjour {first}, c’est {shop}.',
  },
  en: {
    avoir: 'Hello {first}, it’s {shop}. Your credit note {code} of {amount} expires on {date}. Come and see us before then to use it. See you soon!',
    birthday: 'Happy birthday {first}! Everyone at {shop} is giving you {pct}% off until {until}. Just show this message at the till.',
    winback: 'Hello {first}, we miss you at {shop}! To welcome you back, {pct}% off until {until}. Just show this message at the till.',
    vip: 'Hello {first}, thank you for your loyalty. At {shop} you have {pct}% off until {until}. Just show this message at the till.',
    fresh: 'Hello {first}, thank you for your first visit to {shop}! On your next purchase, {pct}% off until {until}. Just show this message at the till.',
    note: 'Hello {first}, it’s {shop}.',
  },
  ar: {
    avoir: 'السلام {first}، معاك {shop}. البون ديالك {code} ديال {amount} غادي يسالي نهار {date}. دوز عندنا قبل هاد النهار باش تستافد منو. مرحبا بيك ديما!',
    birthday: 'عيد ميلاد سعيد {first}! الفريق ديال {shop} كيهديك {pct}% ديال التخفيض حتى {until}. غير وري هاد الميساج فالكاسة.',
    winback: 'السلام {first}، معاك {shop}. توحشناك بزاف! باش ترجع عندنا، عندك {pct}% ديال التخفيض حتى {until}. غير وري هاد الميساج فالكاسة.',
    vip: 'السلام {first}، معاك {shop}. شكرا على الثقة ديالك! عندك {pct}% ديال التخفيض حتى {until}. غير وري هاد الميساج فالكاسة.',
    fresh: 'السلام {first}، معاك {shop}. شكرا على أول زيارة ليك عندنا! فالشرية الجاية عندك {pct}% ديال التخفيض حتى {until}. غير وري هاد الميساج فالكاسة.',
    note: 'السلام {first}، معاك {shop}.',
  },
};
const MONTHS = {
  fr: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'ماي', 'يونيو', 'يوليوز', 'غشت', 'شتنبر', 'أكتوبر', 'نونبر', 'دجنبر'],
};
export function dayText(ts, lang) {
  const d = new Date(ts);
  const m = (MONTHS[lang] || MONTHS.fr)[d.getMonth()];
  return lang === 'en' ? d.getDate() + ' ' + m : d.getDate() + ' ' + m;
}
export function moneyText(amount, lang) {
  const n = Math.round(Number(amount) * 100) / 100;
  const s = (Number.isInteger(n) ? String(n) : n.toFixed(2)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return lang === 'ar' ? s + ' درهم' : s + ' MAD';
}
export function firstName(name) {
  const s = String(name || '').trim().replace(/\s+/g, ' ');
  if (!s) return '';
  const parts = s.split(' ');
  /* « Lalla Khadija », « Si Mohamed », « Dr. Nabil » : la formule de politesse reste avec le prénom. */
  if (parts.length > 1 && /^(lalla|si|sidi|moulay|mme|mr|m\.|dr\.?|pr\.?)$/i.test(parts[0])) return parts[0] + ' ' + parts[1];
  return parts[0];
}
export function messageFor(kind, lang, vars) {
  const set = MESSAGES[lang] || MESSAGES.fr;
  const text = set[kind] || '';
  const out = text.replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null && vars[k] !== '' ? String(vars[k]) : '')).replace(/\s+([,.])/g, '$1').replace(/\s{2,}/g, ' ').trim();
  /* Le français met une espace fine insécable avant « ! », l'anglais et le darija aucune. */
  return lang === 'fr' ? out.replace(/\s*!/g, '\u202F!') : out.replace(/\s+!/g, '!');
}

/* Le numéro tel que WhatsApp l'attend : indicatif pays, sans + ni espaces.
   Un 06/07 marocain devient 2126…, un numéro étranger garde son indicatif. */
export function waDigits(phone) {
  try { if (window.KiwiPhone && window.KiwiPhone.whatsapp) return window.KiwiPhone.whatsapp(phone) || ''; } catch (_) {}
  const d = String(phone || '').replace(/[^\d+]/g, '');
  if (/^0[567]\d{8}$/.test(d)) return '212' + d.slice(1);
  if (/^\+[1-9]\d{6,14}$/.test(d)) return d.slice(1);
  if (/^00[1-9]\d{6,14}$/.test(d)) return d.slice(2);
  if (/^212[567]\d{8}$/.test(d)) return d;
  return '';
}
export function waLink(phone, text) {
  const n = waDigits(phone);
  return n ? 'https://wa.me/' + n + '?text=' + encodeURIComponent(text || '') : '';
}

/* La clé d'un envoi : un rappel par avoir et par date d'expiration, une offre
   par offre enregistrée, un anniversaire par année. */
export function sentKey(kind, clientId, ref) { return kind + ':' + clientId + ':' + (ref || ''); }

function birthdayIn(birthday, now) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(birthday || ''));
  if (!m) return null;
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  for (let y = today.getFullYear(); y <= today.getFullYear() + 1; y++) {
    const at = new Date(y, Number(m[2]) - 1, Number(m[3])).getTime();
    const days = Math.round((at - today.getTime()) / DAY);
    if (days >= 0) return { at, days, year: y };
  }
  return null;
}

/* Les files du jour. Fonction pure : clients, avoirs, journal, offre, horloge
   en entrée ; une file par moment en sortie, déjà filtrée de ce qui est parti. */
export function buildQueues({ clients = [], avoirs = [], sent = {}, offer = null, now = Date.now(), avoirDays = 14, segment = null } = {}) {
  const out = {}; ORDER.forEach((k) => { out[k] = []; });
  const byId = new Map();
  clients.forEach((c) => { if (c && c.id && !c.deleted) byId.set(String(c.id), c); });
  const canReach = (c) => !!(c && waDigits(c.phone));
  const consented = (c) => canReach(c) && (c.consent === true || c.consent === 1 || c.consent === '1');
  const fresh = (key) => !sent[key];

  avoirs.forEach((a) => {
    if (!a || a.status && a.status !== 'active') return;
    const balance = Number(a.balance != null ? a.balance : (a.balanceCents || 0) / 100) || 0;
    const until = a.until instanceof Date ? a.until.getTime() : Number(a.until || a.expiresAt || 0);
    if (balance <= 0 || !until || new Date(until).getFullYear() >= NO_EXPIRY_YEAR) return;
    const left = until - now;
    if (left < 0 || left > avoirDays * DAY) return;
    const c = byId.get(String(a.holderId || a.customerId || ''));
    if (!canReach(c)) return;
    const key = sentKey(KIND.avoir, c.id, a.code + '@' + new Date(until).toISOString().slice(0, 10));
    if (!fresh(key)) return;
    out[KIND.avoir].push({ kind: KIND.avoir, key, client: c, code: a.code, amount: balance, until, sort: until });
  });

  const pct = offer && Number(offer.pct) > 0 ? Number(offer.pct) : 0;
  const offerRef = offer && offer.id ? offer.id : '';
  byId.forEach((c) => {
    if (!consented(c)) return;
    const b = pct ? birthdayIn(c.birthday, now) : null;
    if (b && b.days <= BIRTHDAY_AHEAD) {
      const key = sentKey(KIND.birthday, c.id, String(b.year));
      if (fresh(key)) out[KIND.birthday].push({ kind: KIND.birthday, key, client: c, at: b.at, sort: b.at });
    }
    if (!pct) return;
    /* Une seule offre par client et par offre : l'anniversaire passe devant, et
       une offre déjà envoyée sous un autre moment compte aussi. */
    if (b && b.days <= BIRTHDAY_AHEAD) return;
    if ([KIND.winback, KIND.vip, KIND.fresh].some((k) => sent[sentKey(k, c.id, offerRef)])) return;
    /* Un seul journal pour les deux écrans : une offre préparée cette semaine depuis la Fidélisation du tableau de bord vaut une offre d'ici. */
    if (Object.entries(sent).some(([k, ts]) => k.startsWith(KIND.retention + ':' + c.id + ':') && Number(ts) > now - OFFER_DAYS * DAY)) return;
    const last = Number(c.lastSeen || 0), first = Number(c.firstSeen || 0);
    const seg = segment ? segment(c) : '';
    let kind = '';
    if (seg ? seg === 'win' : (last && now - last >= WINBACK_DAYS * DAY)) kind = KIND.winback;
    else if (seg === 'vip') kind = KIND.vip;
    else if (first && now - first <= NEW_DAYS * DAY && (Number(c.visits) || 0) <= 2) kind = KIND.fresh;
    if (!kind) return;
    const key = sentKey(kind, c.id, offerRef);
    if (!fresh(key)) return;
    out[kind].push({ kind, key, client: c, last, first, visits: Number(c.visits) || 0, sort: kind === KIND.vip ? -(Number(c.spend) || 0) : last || first });
  });
  out[KIND.avoir].sort((a, b) => a.sort - b.sort);
  out[KIND.birthday].sort((a, b) => a.sort - b.sort);
  out[KIND.winback].sort((a, b) => b.sort - a.sort);   // le plus récent d'abord : le plus facile à faire revenir
  out[KIND.vip].sort((a, b) => a.sort - b.sort);
  out[KIND.fresh].sort((a, b) => b.sort - a.sort);
  return out;
}

export function messageOf(item, { lang, shop, offer }) {
  const c = item.client || {};
  const vars = { first: firstName(c.name), shop: shop || '', pct: offer ? offer.pct : '', until: offer && offer.until ? dayText(offer.until, lang) : '' };
  if (item.kind === KIND.avoir) Object.assign(vars, { code: item.code, amount: moneyText(item.amount, lang), date: dayText(item.until, lang) });
  return messageFor(item.kind, lang, vars);
}

/* Le journal : { sent: { clé: horodatage } }. On garde six mois et 3 000 envois. */
export function pruneSent(sent, now = Date.now()) {
  const keep = Object.entries(sent || {}).filter(([, ts]) => Number(ts) > now - SENT_KEEP_MS).sort((a, b) => b[1] - a[1]).slice(0, SENT_MAX);
  return Object.fromEntries(keep);
}
export function mergeOutreach(a, b) {
  const sent = Object.assign({}, (a && a.sent) || {});
  Object.entries((b && b.sent) || {}).forEach(([k, ts]) => { if (!sent[k] || Number(ts) > Number(sent[k])) sent[k] = Number(ts); });
  const oa = a && a.offer, ob = b && b.offer;
  const offer = !oa ? ob || null : !ob ? oa : (Number(ob.at) > Number(oa.at) ? ob : oa);
  return { sent: pruneSent(sent), offer: offer || null };
}

/* ── L'écran ──────────────────────────────────────────────────────────────── */
const st = { one: null, attached: false, doc: { sent: {}, offer: null }, slug: '', cloud: null, avoirDays: 14, lang: '', queue: null, pos: 0, kind: '', lastKey: '', pick: '', until: 0, sentNow: 0 };

function localKey() { return LOCAL + (st.slug || 'local'); }
function readLocal() { try { const d = JSON.parse(localStorage.getItem(localKey()) || 'null'); return d && typeof d === 'object' ? { sent: d.sent || {}, offer: d.offer || null } : { sent: {}, offer: null }; } catch (_) { return { sent: {}, offer: null }; } }
function writeLocal(doc) {
  if (doc) st.doc = mergeOutreach({ sent: {}, offer: null }, doc);
  try { localStorage.setItem(localKey(), JSON.stringify(st.doc)); } catch (_) {}
}
function attachCloud(d) {
  const slug = (d.slug && d.slug()) || '';
  if (st.attached && slug === st.slug) return;
  st.attached = true; st.slug = slug; st.cloud = null;
  st.doc = readLocal();
  if (d.demo || !slug || !window.KiwiCloudDoc || typeof window.KiwiCloudDoc.attach !== 'function') return;
  try {
    st.cloud = window.KiwiCloudDoc.attach({
      feature: FEATURE, slug: () => st.slug, localKey: () => localKey(),
      read: () => st.doc, write: (doc) => { writeLocal(doc); }, merge: mergeOutreach,
      isEmpty: (doc) => !doc || (!Object.keys(doc.sent || {}).length && !doc.offer),
    });
    st.cloud.bind();
  } catch (_) { st.cloud = null; }
}
function save() {
  st.doc.sent = pruneSent(st.doc.sent);
  writeLocal();
  try { if (st.cloud) st.cloud.push(); } catch (_) {}
}
function offer() {
  const o = st.doc.offer;
  if (o && Number(o.pct) > 0 && Number(o.until) > Date.now() - DAY) return o;
  return null;
}
function setOffer(pct, until) {
  const now = Date.now();
  const end = until || (offer() && offer().until) || now + OFFER_DAYS * DAY;
  st.doc.offer = { id: 'o' + now.toString(36), pct: Number(pct) || 0, until: end, at: now };
  save();
}

function shopName(d) {
  try { if (d.shop) { const n = d.shop(); if (n) return n; } } catch (_) {}
  try { const pv = JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null'); if (pv && pv.name) return pv.name; } catch (_) {}
  return 'Kiwi';   // comme le reçu WhatsApp de la caisse (checkout.js) quand le magasin n'a pas de nom

}
function rawClients(d) {
  try { if (d.clients) return d.clients() || []; } catch (_) {}
  try { return window.KiwiClients && window.KiwiClients.list ? window.KiwiClients.list() : []; } catch (_) { return []; }
}
function rawAvoirs(d) { try { return (d.avoirs && d.avoirs()) || []; } catch (_) { return []; } }
function world(d) { return d.demo ? demoWorld(rawClients(d), rawAvoirs(d)) : { clients: rawClients(d), avoirs: rawAvoirs(d) }; }
function clientsOf(d) { return world(d).clients; }
function queues(d, preview) {
  const w = world(d);
  const avoirs = w.avoirs;
  const seg = window.KiwiClients && window.KiwiClients.segment ? (c) => window.KiwiClients.segment(c) : null;
  return buildQueues({ clients: w.clients, avoirs, sent: st.doc.sent, offer: offer() || (preview ? { id: 'preview', pct: 10, until: Date.now() + OFFER_DAYS * DAY } : null), avoirDays: st.avoirDays, segment: seg || ((c) => ((c.vip || (Number(c.visits) || 0) >= 8) ? 'vip' : '')) });
}

const MOMENT = {
  avoir: { icon: 'redeem', title: 'Avoirs qui expirent', sub: 'Leur argent, à utiliser avant la date' },
  birthday: { icon: 'cake', title: 'Anniversaires', sub: 'Dans les 7 prochains jours' },
  winback: { icon: 'history', title: 'À reconquérir', sub: 'Plus vus depuis {n} jours' },
  vip: { icon: 'favorite', title: 'Clients fidèles', sub: 'Vos meilleurs clients' },
  fresh: { icon: 'person_add', title: 'Nouveaux clients', sub: 'Première visite ce mois-ci' },
  note: { icon: 'chat', title: 'Message libre', sub: '' },
  /* Écrite par la Fidélisation du tableau de bord (customer-retention.js) dans ce même journal. */
  retention: { icon: 'campaign', title: 'Offre du tableau de bord', sub: '' },
};
const needsOffer = (kind) => kind !== KIND.avoir;
const PCT_SLOT = '⁣PCT⁣';   // la place de la remise dans l'aperçu, tant qu'aucune n'est choisie

/* L'écran est peint sur les jetons Design 2027 (assets/kit/tokens-2027.css),
   avec leur valeur claire en secours : la même page en clair et en sombre, et
   sur une caisse qui n'a pas encore la peau 2027. Les rangées de pastilles sont
   des pistes de la lentille (data-lens-demo) : l'élément actif garde son propre
   fond tant que la lentille ne l'a pas pris. */
function css() {
  if (document.getElementById('wr-css')) return;
  const s = document.createElement('style'); s.id = 'wr-css';
  const surf = 'background:var(--k-surface-1,#FFFDFA);border-radius:var(--k-r-3,20px);box-shadow:0 0 0 1px var(--k-line,#E2DDD2),0 18px 40px -34px rgba(10,15,13,.45)';
  s.textContent = ''
    + '.wr{display:grid;gap:var(--k-space-6,24px);width:100%;max-width:1180px;margin-inline:auto;flex:1 1 auto;box-sizing:border-box;align-content:start;padding:var(--k-space-8,32px) var(--k-space-8,32px) var(--k-space-12,48px);color:var(--k-ink-1,#0A0F0D);font-family:var(--k-font,inherit)}'
    + '.wr *{box-sizing:border-box}:where(.wr) button{font:inherit;color:inherit}.wr section,.wr header,.wr nav,.wr aside{margin:0}.wr .wr-log{padding:0}'   /* tokens.css donne 96 px à toute <section> ; pos-mobile.css vise les classes en -main, -grid et -head : seule .wr-head (le libellé à côté du bouton menu) en porte une */
    + '.wr svg[data-material-symbol],.wr i[data-icon]{flex:none}'
    /* En-tête */
    + '.wr-head{display:flex;align-items:center;margin-bottom:-14px}.wr-intro{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;flex-wrap:wrap;padding-bottom:4px}'
    + '.wr-eyebrow{display:inline-flex;align-items:center;gap:6px;font-size:var(--k-fs-footnote,13px);font-weight:600;color:var(--k-accent-ink,#0B6E4F)}.wr-eyebrow svg,.wr-eyebrow i{width:16px;height:16px}'
    + '.wr-intro h2{margin:0;font-size:var(--k-fs-title,28px);line-height:var(--k-lh-title,1.15);letter-spacing:var(--k-track-title,-.01em);font-weight:var(--k-fw-title,600)}'
    + '.wr-intro p{margin:10px 0 0;max-width:58ch;font-size:var(--k-fs-callout,15px);line-height:1.45;color:var(--k-ink-2,#454B47)}'
    + '.wr-tally{display:inline-flex;align-items:baseline;gap:8px;padding:10px 18px;border-radius:999px;background:var(--k-accent-tint,#E2EFE8);color:var(--k-accent-ink,#0B6E4F)}'
    + '.wr-tally b{font-size:24px;line-height:1;font-weight:600;font-variant-numeric:tabular-nums}.wr-tally span{font-size:var(--k-fs-footnote,13px);font-weight:600}'
    + '.wr-tally.is-zero{background:var(--k-surface-2,#EFECE5);color:var(--k-ink-2,#454B47)}'
    /* L'offre */
    + '.wr-offer{display:flex;flex-wrap:wrap;gap:20px 44px;align-items:flex-end;padding:22px 26px;' + surf + '}'
    + '.wr-field{display:grid;gap:10px;justify-items:start}.wr-lab{font-size:var(--k-fs-footnote,13px);font-weight:600;color:var(--k-ink-3,#666B65)}'
    + '.wr-seg{display:inline-flex;gap:2px;padding:3px;border-radius:999px;background:var(--k-surface-2,#EFECE5)}'
    + '.wr-seg-i{border:0;background:transparent;border-radius:999px;padding:0 14px;min-height:40px;min-width:52px;font-size:var(--k-fs-callout,15px);font-weight:600;color:var(--k-ink-2,#454B47);cursor:pointer;font-variant-numeric:tabular-nums;transition:color var(--k-dur-2,160ms) ease}'
    + '.wr-seg-i.on{background:var(--k-accent,#0B6E4F);color:#F7F5F0}.wr-seg[data-kw-lens] .wr-seg-i.on{background:transparent}'
    + '.wr-seg-i:focus-visible,.wr-row:focus-visible,.wr-cta:focus-visible,.wr-link:focus-visible,.wr-back:focus-visible,.wr-date:focus-within{outline:var(--k-focus-w,2px) solid var(--k-accent,#0B6E4F);outline-offset:2px}'
    + '.wr-ar{font-family:"IBM Plex Sans Arabic",var(--k-font,inherit)}'
    + '.wr-seg.is-small .wr-seg-i{min-height:32px;min-width:0;padding:0 12px;font-size:var(--k-fs-footnote,13px)}'
    + '.wr-seg.is-calling{animation:wr-call .9s ease 2}@keyframes wr-call{50%{box-shadow:0 0 0 4px var(--k-accent-tint,#E2EFE8)}}'
    + '.wr-date{position:relative;display:inline-flex;align-items:center;gap:8px;min-height:46px;padding:0 16px 0 12px;border-radius:999px;background:var(--k-surface-2,#EFECE5);font-size:var(--k-fs-callout,15px);font-weight:600;cursor:pointer}'
    + '.wr-date svg,.wr-date i{width:18px;height:18px;color:var(--k-ink-3,#666B65)}.wr-date input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;border:0}'
    /* Les moments et l'aperçu */
    + '.wr-split{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:24px;align-items:stretch}'
    + '.wr-moments{display:grid;gap:4px;align-content:start;padding:10px;' + surf + '}'
    + '.wr-row{display:grid;grid-template-columns:44px minmax(0,1fr) auto 36px;align-items:center;gap:12px;width:100%;text-align:start;border:0;background:transparent;border-radius:14px;padding:12px 14px;min-height:72px;cursor:pointer;transition:background var(--k-dur-2,160ms) ease}'
    + '.wr-row:hover{background:var(--k-surface-2,#EFECE5)}.wr-row.on{background:var(--k-accent-tint,#E2EFE8)}'
    + '.wr-ic{display:grid;place-items:center;width:44px;height:44px;border-radius:13px;background:var(--k-surface-2,#EFECE5);color:var(--k-accent-ink,#0B6E4F)}.wr-ic svg,.wr-ic i{width:22px;height:22px}'
    + '.wr-row.on .wr-ic{background:var(--k-surface-1,#FFFDFA)}.wr-ic.is-urgent{background:var(--k-warning-tint,#FBEBCB);color:var(--k-warning,#8A5300)}'
    + '.wr-row-t{display:grid;gap:2px;min-width:0}.wr-row-t b{font-size:var(--k-fs-body,17px);font-weight:600;line-height:1.25}'
    + '.wr-row-t small{font-size:var(--k-fs-footnote,13px);color:var(--k-ink-3,#666B65);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    + '.wr-row-t small.is-wait{color:var(--k-warning,#8A5300);font-weight:600}'
    + '.wr-faces{display:flex;align-items:center}.wr-faces .wr-av+.wr-av{margin-inline-start:-8px}'
    + '.wr-av{display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--k-surface-3,#E4E0D6);color:var(--k-ink-2,#454B47);font-size:11px;font-weight:600;box-shadow:0 0 0 2px var(--k-surface-1,#FFFDFA)}'
    + '.wr-row.on .wr-av{box-shadow:0 0 0 2px var(--k-accent-tint,#E2EFE8)}'
    + '.wr-n{text-align:end;font-size:22px;font-weight:600;font-variant-numeric:tabular-nums}.wr-row.is-empty .wr-n,.wr-row.is-empty .wr-row-t b{color:var(--k-ink-3,#666B65)}'
    + '.wr-group{margin:14px 14px 4px;font-size:12px;font-weight:600;color:var(--k-ink-3,#666B65)}'
    + '.wr-preview{display:grid;grid-template-rows:auto 1fr auto;gap:18px;padding:24px;' + surf + '}.wr-preview>.wr-empty{grid-row:span 2;align-content:center}'
    + '.wr-prev-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}.wr-prev-head b{display:block;font-size:var(--k-fs-heading,20px);font-weight:600}.wr-prev-head small{font-size:var(--k-fs-footnote,13px);color:var(--k-ink-3,#666B65)}'
    + '.wr-chat{display:grid;gap:14px;align-content:start;padding:20px;border-radius:16px;background-color:var(--k-surface-2,#EFECE5);background-image:radial-gradient(rgba(10,15,13,.05) 1px,transparent 1px);background-size:14px 14px}'
    + '.wr-to{display:flex;align-items:center;gap:10px;min-width:0}.wr-to .wr-av{width:36px;height:36px;font-size:13px;box-shadow:none;background:var(--k-surface-1,#FFFDFA)}.wr-to b{display:block;font-size:15px;font-weight:600}.wr-to small{font-size:12px;color:var(--k-ink-3,#666B65)}'
    + '.wr-bubble{justify-self:end;max-width:94%;padding:10px 14px;border-radius:16px 16px 4px 16px;background:var(--k-accent-tint,#E2EFE8);color:var(--k-ink-1,#0A0F0D);font-size:var(--k-fs-callout,15px);line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;box-shadow:0 1px 1px rgba(10,15,13,.06)}'
    + '.wr-bubble mark{background:var(--k-warning-tint,#FBEBCB);color:var(--k-warning,#8A5300);border-radius:6px;padding:0 6px;font-weight:600}'
    + '.wr-more{font-size:var(--k-fs-footnote,13px);color:var(--k-ink-3,#666B65);text-align:center}'
    + '.wr-cta{display:inline-flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:54px;border:0;border-radius:14px;background:var(--k-accent,#0B6E4F);color:#F7F5F0;font-size:var(--k-fs-body,17px);font-weight:600;cursor:pointer;transition:background var(--k-dur-2,160ms) ease,transform var(--k-dur-1,90ms) ease}'
    + '.wr-cta:active{transform:scale(.985);background:var(--k-accent-pressed,#08573E)}.wr-cta svg,.wr-cta i{width:20px;height:20px}'
    + '.wr-cta.is-hint{background:var(--k-surface-2,#EFECE5);color:var(--k-ink-1,#0A0F0D)}'
    + '.wr-empty{display:grid;justify-items:center;gap:10px;padding:32px 16px;text-align:center;color:var(--k-ink-3,#666B65);font-size:var(--k-fs-callout,15px)}'
    + '.wr-empty span{display:grid;place-items:center;width:52px;height:52px;border-radius:50%;background:var(--k-surface-2,#EFECE5);color:var(--k-ink-3,#666B65)}.wr-empty svg,.wr-empty i{width:26px;height:26px}'
    /* Le journal */
    + '.wr-log{display:grid;gap:12px;margin-top:8px}.wr-log h4{margin:0;font-size:var(--k-fs-callout,15px);font-weight:600}'
    + '.wr-log ul{list-style:none;margin:0;padding:8px;display:grid;gap:2px;' + surf + '}'
    + '.wr-log li{display:grid;grid-template-columns:32px minmax(0,1fr) auto auto;align-items:center;gap:14px;padding:10px 14px;font-size:var(--k-fs-callout,15px)}'
    + '.wr-log li .wr-av{width:32px;height:32px;box-shadow:none}.wr-log li b{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    + '.wr-pill{font-size:12px;font-weight:600;padding:4px 10px;border-radius:999px;background:var(--k-surface-2,#EFECE5);color:var(--k-ink-2,#454B47);white-space:nowrap}'
    + '.wr-log time{font-size:12px;color:var(--k-ink-3,#666B65);font-variant-numeric:tabular-nums;white-space:nowrap}'
    + '.wr-log-empty{display:flex;align-items:center;gap:10px;padding:14px 16px;border-radius:var(--k-r-3,20px);border:1px dashed var(--k-line,#E2DDD2);color:var(--k-ink-3,#666B65);font-size:var(--k-fs-callout,15px)}.wr-log-empty svg,.wr-log-empty i{width:20px;height:20px}'
    + '.wr-note{display:flex;gap:8px;align-items:flex-start;margin:0;max-width:80ch;font-size:var(--k-fs-footnote,13px);line-height:1.5;color:var(--k-ink-3,#666B65)}.wr-note svg,.wr-note i{width:16px;height:16px;margin-top:2px}'
    /* La file d'envoi */
    + '.wr-q-head{display:flex;align-items:center;gap:14px;flex-wrap:wrap}'
    + '.wr-back{display:inline-flex;align-items:center;gap:6px;border:0;background:var(--k-surface-2,#EFECE5);border-radius:999px;min-height:44px;padding:0 16px 0 12px;font-size:var(--k-fs-callout,15px);font-weight:600;cursor:pointer}.wr-back svg,.wr-back i{width:18px;height:18px}'
    + '.wr-q-t{display:grid;gap:2px}.wr-q-t b{font-size:var(--k-fs-heading,20px);font-weight:600}.wr-q-t small{font-size:var(--k-fs-footnote,13px);color:var(--k-ink-3,#666B65);font-variant-numeric:tabular-nums}'
    + '.wr-steps{margin-inline-start:auto;display:flex;gap:4px;flex-wrap:wrap;max-width:50%}.wr-steps i{display:block;width:22px;height:6px;border-radius:3px;background:var(--k-surface-3,#E4E0D6)}.wr-steps i.is-done{background:var(--k-accent,#0B6E4F)}.wr-steps i.is-now{background:var(--k-accent,#0B6E4F);opacity:.4}'
    + '.wr-bar{margin-inline-start:auto;width:200px;height:6px;border-radius:3px;background:var(--k-surface-3,#E4E0D6);overflow:hidden}.wr-bar b{display:block;height:100%;background:var(--k-accent,#0B6E4F)}'
    + '.wr-q-cols{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:24px;align-items:stretch}.wr-person{align-content:center}'
    + '.wr-person{display:grid;justify-items:center;text-align:center;gap:12px;padding:32px 22px;' + surf + '}'
    + '.wr-person .wr-av{width:76px;height:76px;font-size:26px;background:var(--k-accent-tint,#E2EFE8);color:var(--k-accent-ink,#0B6E4F);box-shadow:none}'
    + '.wr-person b{font-size:var(--k-fs-heading,20px);font-weight:600}.wr-phone{font-family:var(--mono,"JetBrains Mono",ui-monospace,monospace);font-size:14px;color:var(--k-ink-2,#454B47)}'
    + '.wr-tag{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;background:var(--k-surface-2,#EFECE5);font-size:var(--k-fs-footnote,13px);font-weight:600;color:var(--k-ink-2,#454B47)}.wr-tag svg,.wr-tag i{width:16px;height:16px;color:var(--k-accent-ink,#0B6E4F)}'
    + '.wr-compose{display:grid;gap:16px;padding:22px;' + surf + '}.wr-compose .wr-c-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}'
    + '.wr-bubble.is-edit{justify-self:stretch;max-width:none;padding:12px 14px;transition:box-shadow var(--k-dur-2,160ms) ease}.wr-bubble.is-edit:focus-within{box-shadow:0 0 0 2px var(--k-accent,#0B6E4F)}'
    + '.wr-edit{display:block;width:100%;min-height:150px;resize:vertical;border:0;outline:none;background:transparent;font:inherit;font-size:16px;line-height:1.5;color:inherit;padding:0}'
    + '.wr-q-more{display:flex;gap:6px;justify-content:center;flex-wrap:wrap}'
    + '.wr-link{border:0;background:transparent;min-height:44px;padding:0 16px;border-radius:12px;font-size:var(--k-fs-callout,15px);font-weight:600;color:var(--k-ink-2,#454B47);cursor:pointer}.wr-link:hover{background:var(--k-surface-2,#EFECE5)}'
    + '.wr-done{display:grid;justify-items:center;gap:10px;width:100%;max-width:560px;justify-self:center;margin-top:24px;padding:44px 28px;text-align:center;' + surf + '}.wr-done .wr-cta{max-width:380px}'
    + '.wr-done-ic{display:grid;place-items:center;width:68px;height:68px;border-radius:50%;background:var(--k-accent-tint,#E2EFE8);color:var(--k-accent-ink,#0B6E4F)}.wr-done-ic svg,.wr-done-ic i{width:34px;height:34px}'
    + '.wr-done b{font-size:var(--k-fs-title,28px);font-weight:600;letter-spacing:var(--k-track-title,-.01em)}.wr-done small{font-size:var(--k-fs-callout,15px);color:var(--k-ink-2,#454B47)}'
    + '.wr-kinds{display:flex;flex-wrap:wrap;gap:8px}.wr-kind{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 14px;border:0;border-radius:999px;background:var(--k-surface-2,#EFECE5);font-size:var(--k-fs-footnote,13px);font-weight:600;color:var(--k-ink-2,#454B47);cursor:pointer}'
    + '.wr-kind svg,.wr-kind i{width:16px;height:16px}.wr-kind.on{background:var(--k-accent,#0B6E4F);color:#F7F5F0}.wr-kind:focus-visible{outline:var(--k-focus-w,2px) solid var(--k-accent,#0B6E4F);outline-offset:2px}'
    + '.wr-one-offer{display:flex;flex-wrap:wrap;gap:16px 28px;align-items:flex-end}.wr-one-offer .wr-date{min-height:40px}'
    + '@media (max-width:860px){.wr{padding:12px 16px 40px;gap:20px}.wr-offer{padding:18px;gap:16px 24px}.wr-preview{padding:18px}.wr-moments{padding:6px}.wr-split,.wr-q-cols{grid-template-columns:1fr}.wr-person{grid-template-columns:auto minmax(0,1fr);justify-items:start;text-align:start;padding:16px;align-items:center}.wr-person .wr-av{width:56px;height:56px;font-size:20px;grid-row:span 3}.wr-steps,.wr-bar{max-width:100%;margin-inline-start:0;width:100%}}'
    + '@media (prefers-reduced-motion:reduce){.wr-seg.is-calling{animation:none}.wr-cta{transition:none}}';
  document.head.appendChild(s);
}

function whyOf(item, lang) {
  const n = (ts) => Math.max(0, Math.round((Date.now() - ts) / DAY));
  if (item.kind === KIND.avoir) return tr('Avoir {code} · {amount} · expire le {date}', { code: item.code, amount: moneyText(item.amount, lang), date: dayText(item.until, lang) });
  if (item.kind === KIND.birthday) return tr('Anniversaire le {date}', { date: dayText(item.at, lang) });
  if (item.kind === KIND.winback) return tr('Dernière visite il y a {n} jours', { n: n(item.last) });
  if (item.kind === KIND.vip) return tr('{n} visites', { n: item.visits });
  return tr('Première visite il y a {n} jours', { n: n(item.first) });
}
function phoneText(phone) {
  try { if (window.KiwiPhone && window.KiwiPhone.normalize) return window.KiwiPhone.normalize(phone) || String(phone || ''); } catch (_) {}
  return String(phone || '');
}
const isoDay = (ts) => { const d = new Date(ts); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
/* Les initiales d'un nom, pour les pastilles : « Salma Bennis » → « SB ». */
export function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '·';
  const pick = parts.length > 1 && /^(lalla|si|sidi|moulay|mme|mr|m\.|dr\.?|pr\.?)$/i.test(parts[0]) ? parts.slice(1) : parts;
  return pick.slice(0, 2).map((p) => Array.from(p)[0]).join('').toUpperCase();
}
const LANG_LABEL = { fr: 'FR', ar: 'عربي', en: 'EN' };
/* Attributs et variantes des rangées de pastilles : des clés, jamais du texte lu. */
const SEG = { pct: 'data-wr-pct', days: 'data-wr-days', lang: 'data-wr-lang', small: 'is-small' };
function segHtml(esc, attr, items, cls) {
  return '<div class="wr-seg' + (cls ? ' ' + cls : '') + '" data-lens-demo role="group">' + items.map((it) => '<button type="button" class="wr-seg-i' + (it.on ? ' on' : '') + (it.ar ? ' wr-ar' : '') + '" data-lens-item ' + attr + '="' + esc(String(it.value)) + '" aria-pressed="' + !!it.on + '">' + esc(it.label) + '</button>').join('') + '</div>';
}
function langSeg(esc, lang, cls) { return segHtml(esc, SEG.lang, LANGS.map((l) => ({ value: l, label: LANG_LABEL[l], on: lang === l, ar: l === 'ar' })), cls); }
function faces(esc, list) {
  const shown = list.slice(0, 3).map((it) => '<span class="wr-av" aria-hidden="true">' + esc(initials(it.client.name)) + '</span>').join('');
  return '<span class="wr-faces">' + shown + '</span>';
}
function untilOf(o) { return (o && o.until) || st.until || (Date.now() + OFFER_DAYS * DAY); }

/* Ce que la caisse peut envoyer maintenant, moment par moment. */
function model(d) {
  const q = queues(d, true);   // sans remise choisie, les moments comptent quand même qui attend
  const o = offer();
  const rows = ORDER.filter((kind) => kind !== KIND.avoir || !d.noAvoirs).map((kind) => ({   /* noAvoirs : un restaurant n'émet pas d'avoir */ kind, list: q[kind], n: q[kind].length, ready: q[kind].length > 0 && !(needsOffer(kind) && !o) }));
  const ready = rows.reduce((s, r) => s + (r.ready ? r.n : 0), 0);
  if (!st.pick || !rows.some((r) => r.kind === st.pick)) {
    const best = rows.find((r) => r.ready) || rows.find((r) => r.n) || rows[0];
    st.pick = best.kind;
  }
  return { rows, ready, o };
}

function tallyHtml(esc, m) {
  return '<div class="wr-tally' + (m.ready ? '' : ' is-zero') + '" data-wr-tally><b>' + m.ready + '</b><span>' + esc(tr(m.ready === 1 ? 'message prêt' : 'messages prêts')) + '</span></div>';
}
function rowsHtml(esc, m, lang) {
  const row = (r) => {
    const mo = MOMENT[r.kind];
    const sub = r.kind === KIND.avoir && r.n ? tr(mo.sub, { n: winbackDays() }) + ' · ' + moneyText(r.list.reduce((s, it) => s + it.amount, 0), lang)
      : r.n && !r.ready ? tr('Attend une remise') : tr(mo.sub, { n: winbackDays() });
    return '<button type="button" class="wr-row' + (st.pick === r.kind ? ' on' : '') + (r.n ? '' : ' is-empty') + '" data-wr-pick="' + r.kind + '" data-wr-ready="' + (r.ready ? 1 : 0) + '" aria-pressed="' + (st.pick === r.kind) + '">'
      + '<span class="wr-ic' + (r.kind === KIND.avoir && r.n ? ' is-urgent' : '') + '"><i data-icon="' + mo.icon + '"></i></span>'
      + '<span class="wr-row-t"><b>' + esc(tr(mo.title)) + '</b><small' + (r.n && !r.ready ? ' class="is-wait"' : '') + '>' + esc(sub) + '</small></span>'
      + (r.n ? faces(esc, r.list) : '<span></span>')
      + '<span class="wr-n">' + r.n + '</span></button>';
  };
  const full = m.rows.filter((r) => r.n), empty = m.rows.filter((r) => !r.n);
  return full.map(row).join('') + (empty.length ? '<div class="wr-group">' + esc(tr('Rien aujourd’hui')) + '</div>' + empty.map(row).join('') : '');
}
function previewHtml(esc, m, d, lang) {
  const r = m.rows.find((x) => x.kind === st.pick) || m.rows[0];
  const mo = MOMENT[r.kind];
  const head = '<div class="wr-prev-head"><div><b>' + esc(tr(mo.title)) + '</b><small>' + esc(tr('Aperçu du message')) + '</small></div>'
    + (r.kind === KIND.avoir ? segHtml(esc, SEG.days, [7, 14, 30].map((n) => ({ value: n, label: tr('sous {n} j', { n }), on: st.avoirDays === n })), SEG.small) : '')
    + '</div>';
  if (!r.n) {
    return head + '<div class="wr-empty"><span><i data-icon="' + mo.icon + '"></i></span>' + esc(tr('Personne à relancer ici aujourd’hui.')) + '</div>';
  }
  const item = r.list[0];
  const o = m.o || { id: 'preview', pct: PCT_SLOT, until: untilOf(null) };
  const text = messageOf(item, { lang, shop: shopName(d), offer: o });
  const body = esc(text).split(esc(PCT_SLOT)).join('<mark>…</mark>');
  const others = r.n - 1;
  const cta = r.ready
    ? '<button type="button" class="wr-cta" data-wr-start="' + r.kind + '"><i data-icon="send"></i><span>' + esc(r.n === 1 ? tr('Préparer 1 message') : tr('Préparer {n} messages', { n: r.n })) + '</span></button>'
    : '<button type="button" class="wr-cta is-hint" data-wr-call-pct><span>' + esc(tr('Choisissez d’abord une remise')) + '</span></button>';
  return head
    + '<div class="wr-chat"><div class="wr-to"><span class="wr-av">' + esc(initials(item.client.name)) + '</span><div><b>' + esc(item.client.name || '') + '</b><small dir="ltr">' + esc(phoneText(item.client.phone)) + '</small></div></div>'
    + '<div class="wr-bubble' + (lang === 'ar' ? ' wr-ar' : '') + '" dir="' + (lang === 'ar' ? 'rtl' : 'ltr') + '">' + body + '</div>'
    + (others > 0 ? '<div class="wr-more">' + esc(others === 1 ? tr('et 1 autre client, chacun à son prénom') : tr('et {n} autres clients, chacun à son prénom', { n: others })) + '</div>' : '')
    + '</div>' + cta;
}
function logHtml(esc, d, lang) {
  const recent = Object.entries(st.doc.sent || {}).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const head = '<h4>' + esc(tr('Envoyés récemment')) + '</h4>';
  if (!recent.length) return head + '<div class="wr-log-empty"><i data-icon="schedule"></i><span>' + esc(tr('Aucun envoi pour l’instant.')) + '</span></div>';
  const names = new Map(clientsOf(d).map((c) => [String(c.id), c.name]));
  return head + '<ul>' + recent.map(([key, ts]) => {
    const [kind, id] = key.split(':');
    const name = names.get(id) || '·';
    return '<li><span class="wr-av" aria-hidden="true">' + esc(initials(name)) + '</span><b>' + esc(name) + '</b><span class="wr-pill">' + esc(tr((MOMENT[kind] || {}).title || '')) + '</span><time>' + esc(new Date(ts).toLocaleString(lang === 'en' ? 'en-GB' : 'fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })) + '</time></li>';
  }).join('') + '</ul>';
}

function paint(panel, d) {
  if (st.one) return paintOne(panel, d);
  if (st.queue) return paintQueue(panel, d);
  const esc = d.esc;
  const m = model(d);
  const lang = st.lang || tillLang();
  const ui = tillLang();
  const until = untilOf(m.o);
  panel.innerHTML = '<div class="wr">'
    + '<div class="wr-head"><span class="wr-eyebrow"><i data-icon="chat"></i>' + esc(tr('WhatsApp')) + '</span></div>'
    + '<header class="wr-intro"><div><h2>' + esc(tr('Relances WhatsApp')) + '</h2>'
    + '<p>' + esc(tr('Des messages prêts, envoyés depuis cette tablette. « Ouvrir WhatsApp » écrit le texte, vous appuyez sur Envoyer.')) + '</p></div>' + tallyHtml(esc, m) + '</header>'
    + '<section class="wr-offer">'
    + '<div class="wr-field"><span class="wr-lab">' + esc(tr('Remise offerte')) + '</span>' + segHtml(esc, SEG.pct, [5, 10, 15, 20].map((p) => ({ value: p, label: p + ' %', on: !!(m.o && m.o.pct === p) })), '') + '</div>'
    + '<div class="wr-field"><span class="wr-lab">' + esc(tr('Valable jusqu’au')) + '</span><label class="wr-date" data-wr-date><i data-icon="schedule"></i><span data-wr-until-text>' + esc(dayText(until, ui)) + '</span>'
    + '<input type="date" data-wr-until value="' + isoDay(until) + '" min="' + isoDay(Date.now()) + '" aria-label="' + esc(tr('Valable jusqu’au')) + '"></label></div>'
    + '<div class="wr-field"><span class="wr-lab">' + esc(tr('Langue du message')) + '</span>' + langSeg(esc, lang, '') + '</div>'
    + '</section>'
    + '<div class="wr-split"><nav class="wr-moments" aria-label="' + esc(tr('Relances WhatsApp')) + '" data-wr-rows>' + rowsHtml(esc, m, ui) + '</nav>'
    + '<section class="wr-preview" data-wr-preview>' + previewHtml(esc, m, d, lang) + '</section></div>'
    + '<section class="wr-log" data-wr-log>' + logHtml(esc, d, ui) + '</section>'
    + '<p class="wr-note"><i data-icon="info"></i><span>' + esc(tr('Les offres ne partent qu’aux clients qui ont accepté WhatsApp sur leur fiche. Un rappel d’avoir concerne l’argent du client : il part à tout client qui a laissé son numéro.')) + '</span></p>'
    + '</div>';
  d.icons();
}
/* Repeint ce qui dépend du choix, sans toucher aux rangées de pastilles : la
   lentille garde sa piste et glisse vers la nouvelle valeur. */
function refresh(panel, d) {
  const esc = d.esc;
  const m = model(d);
  const lang = st.lang || tillLang();
  const ui = tillLang();
  const put = (sel, html, outer) => { const el = panel.querySelector(sel); if (el) { if (outer) el.outerHTML = html; else el.innerHTML = html; } };
  put('[data-wr-tally]', tallyHtml(esc, m), true);
  put('[data-wr-rows]', rowsHtml(esc, m, ui));
  put('[data-wr-preview]', previewHtml(esc, m, d, lang));
  put('[data-wr-log]', logHtml(esc, d, ui));
  d.icons();
}
function pressIn(seg, btn) {
  if (!seg) return;
  seg.querySelectorAll('.wr-seg-i').forEach((b) => { const on = b === btn; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
}

function paintQueue(panel, d) {
  const esc = d.esc;
  const list = st.queue, item = list[st.pos];
  const lang = st.lang || tillLang();
  const mo = MOMENT[st.kind] || MOMENT.avoir;
  if (!item) {
    const sent = st.sentNow || 0;
    panel.innerHTML = '<div class="wr"><div class="wr-done"><span class="wr-done-ic"><i data-icon="task_alt"></i></span>'
      + '<b>' + esc(tr('Tout est envoyé. Bravo.')) + '</b>'
      + '<small>' + esc(sent === 1 ? tr('1 message préparé') : tr('{n} messages préparés', { n: sent })) + '</small>'
      + '<button type="button" class="wr-cta" data-wr-close>' + esc(tr('Terminer')) + '</button>'
      + (st.lastKey ? '<button type="button" class="wr-link" data-wr-undo>' + esc(tr('Annuler le dernier')) + '</button>' : '') + '</div></div>';
    d.icons(); return;
  }
  const text = messageOf(item, { lang, shop: shopName(d), offer: offer() });
  const track = list.length <= 12
    ? '<div class="wr-steps" aria-hidden="true">' + list.map((_, i) => '<i class="' + (i < st.pos ? 'is-done' : i === st.pos ? 'is-now' : '') + '"></i>').join('') + '</div>'
    : '<div class="wr-bar" aria-hidden="true"><b style="width:' + Math.round((st.pos / list.length) * 100) + '%"></b></div>';
  panel.innerHTML = '<div class="wr">'
    + '<header class="wr-q-head"><button type="button" class="wr-back" data-wr-close><i data-icon="arrow_back"></i><span>' + esc(tr('Retour')) + '</span></button>'
    + '<div class="wr-q-t"><b>' + esc(tr(mo.title)) + '</b><small>' + esc(tr('{n} sur {total}', { n: st.pos + 1, total: list.length })) + '</small></div>' + track + '</header>'
    + '<div class="wr-q-cols">'
    + '<aside class="wr-person"><span class="wr-av">' + esc(initials(item.client.name)) + '</span><b>' + esc(item.client.name || '') + '</b>'
    + '<span class="wr-phone" dir="ltr">' + esc(phoneText(item.client.phone)) + '</span>'
    + '<span class="wr-tag"><i data-icon="' + mo.icon + '"></i>' + esc(whyOf(item, tillLang())) + '</span></aside>'
    + '<section class="wr-compose"><div class="wr-c-head"><span class="wr-lab">' + esc(tr('Langue du message')) + '</span>' + langSeg(esc, lang, SEG.small) + '</div>'
    + '<div class="wr-chat"><div class="wr-bubble is-edit' + (lang === 'ar' ? ' wr-ar' : '') + '"><textarea class="wr-edit' + (lang === 'ar' ? ' wr-ar' : '') + '" data-wr-text dir="' + (lang === 'ar' ? 'rtl' : 'ltr') + '" aria-label="' + esc(tr('Message')) + '">' + esc(text) + '</textarea></div></div>'
    + '<button type="button" class="wr-cta" data-wr-send><i data-icon="send"></i><span>' + esc(tr('Ouvrir WhatsApp')) + '</span></button>'
    + '<div class="wr-q-more"><button type="button" class="wr-link" data-wr-skip>' + esc(tr('Passer')) + '</button>'
    + (st.lastKey ? '<button type="button" class="wr-link" data-wr-undo>' + esc(tr('Annuler le dernier')) + '</button>' : '') + '</div>'
    + '</section></div></div>';
  d.icons();
}

/* ── Un seul client, depuis sa fiche (propriétaire, 1er déc. 2026 : « send a
 * message for one client, in the client card, same workflow »). Les mêmes
 * messages que les files, au choix pour CE client, avec un message libre en
 * plus. Mêmes règles : sans accord WhatsApp sur la fiche, pas d'offre ; un
 * rappel d'avoir et un message simple restent possibles. L'envoi entre au même
 * journal, donc une file ne relance pas une seconde fois ce client pour la
 * même offre. */
const ONE_LABEL = { note: 'Message libre', avoir: 'Rappel d’avoir', birthday: 'Anniversaire', winback: 'Vous nous manquez', vip: 'Merci fidélité', fresh: 'Bienvenue' };
const ONE_WINBACK_DAYS = 14;
const oneNeedsOffer = (kind) => kind !== KIND.avoir && kind !== KIND.note;
export function oneChoices({ client = null, avoirs = [], now = Date.now(), segment = null, noAvoirs = false } = {}) {
  const c = client || {};
  if (!c.id || !waDigits(c.phone)) return { reach: false, consent: false, list: [], pick: '' };
  const consent = c.consent === true || c.consent === 1 || c.consent === '1';
  const list = [{ kind: KIND.note, client: c }];
  let soon = null;
  if (!noAvoirs) {
    const mine = (avoirs || []).map((a) => {
      if (!a || (a.status && a.status !== 'active') || String(a.holderId || a.customerId || '') !== String(c.id)) return null;
      const amount = Number(a.balance != null ? a.balance : (a.balanceCents || 0) / 100) || 0;
      const until = a.until instanceof Date ? a.until.getTime() : Number(a.until || a.expiresAt || 0);
      return amount > 0 && until > now && new Date(until).getFullYear() < NO_EXPIRY_YEAR ? { amount, until, code: a.code } : null;
    }).filter(Boolean).sort((a, b) => a.until - b.until);
    if (mine[0]) {
      const a = mine[0];
      list.push({ kind: KIND.avoir, client: c, code: a.code, amount: a.amount, until: a.until, key: sentKey(KIND.avoir, c.id, a.code + '@' + new Date(a.until).toISOString().slice(0, 10)) });
      if (a.until - now <= 14 * DAY) soon = KIND.avoir;
    }
  }
  let pick = soon;
  if (consent) {
    const b = birthdayIn(c.birthday, now);
    if (b && b.days <= BIRTHDAY_AHEAD) { list.push({ kind: KIND.birthday, client: c, at: b.at, key: sentKey(KIND.birthday, c.id, String(b.year)) }); pick = pick || KIND.birthday; }
    const last = Number(c.lastSeen || 0), first = Number(c.firstSeen || 0), visits = Number(c.visits) || 0;
    const facts = { client: c, last, first, visits };
    if (last && now - last >= ONE_WINBACK_DAYS * DAY) list.push(Object.assign({ kind: KIND.winback }, facts));
    if (visits >= 2) list.push(Object.assign({ kind: KIND.vip }, facts));
    if (visits <= 2) list.push(Object.assign({ kind: KIND.fresh }, facts));
    if (!pick && last && now - last >= WINBACK_DAYS * DAY) pick = KIND.winback;
    if (!pick && visits >= 2 && segment && segment(c) === 'vip') pick = KIND.vip;
    if (!pick && first && now - first <= NEW_DAYS * DAY && visits <= 2) pick = KIND.fresh;
  }
  return { reach: true, consent, list, pick: pick || KIND.note };
}
/* La fiche client appelle ceci, puis ouvre l'écran WhatsApp ; `back` la rouvre. */
export function openOne(client, back) {
  st.one = client && client.id ? { client, back: typeof back === 'function' ? back : null, kind: '', pct: null, until: null } : null;
  if (st.one) st.queue = null;
}
function oneState(d) {
  const w = world(d), id = String(st.one.client.id);
  const c = w.clients.find((x) => x && String(x.id) === id) || st.one.client;
  const seg = window.KiwiClients && window.KiwiClients.segment ? (x) => window.KiwiClients.segment(x) : null;
  const ch = oneChoices({ client: c, avoirs: w.avoirs, segment: seg, noAvoirs: !!d.noAvoirs });
  if (!ch.list.some((it) => it.kind === st.one.kind)) st.one.kind = ch.pick;
  if (st.one.pct == null) { const o = offer(); st.one.pct = o ? Number(o.pct) : 10; st.one.until = o ? o.until : Date.now() + OFFER_DAYS * DAY; }
  return { c, ch, item: ch.list.find((it) => it.kind === st.one.kind) || null };
}
function paintOne(panel, d) {
  const esc = d.esc, lang = st.lang || tillLang(), ui = tillLang();
  const { c, ch, item } = oneState(d);
  const head = '<header class="wr-q-head"><button type="button" class="wr-back" data-wr-close><i data-icon="arrow_back"></i><span>' + esc(tr('Retour')) + '</span></button>'
    + '<div class="wr-q-t"><b>' + esc(tr('Message WhatsApp')) + '</b><small>' + esc(c.name || '') + '</small></div></header>';
  if (!ch.reach || !item) {
    panel.innerHTML = '<div class="wr">' + head + '<div class="wr-done"><span class="wr-done-ic"><i data-icon="chat"></i></span><small>' + esc(tr('Pas de numéro WhatsApp valide sur cette fiche.')) + '</small></div></div>';
    d.icons(); return;
  }
  const mo = MOMENT[item.kind];
  const tag = item.kind === KIND.note ? (ch.consent ? tr('Accepte les offres WhatsApp') : '') : whyOf(item, ui);
  const text = messageOf(item, { lang, shop: shopName(d), offer: { id: 'one', pct: st.one.pct, until: st.one.until } });
  const kinds = '<div class="wr-kinds" role="group" aria-label="' + esc(tr('Message')) + '">' + ch.list.map((it) => {
    const on = it.kind === item.kind;
    return '<button type="button" class="wr-kind' + (on ? ' on' : '') + '" data-wr-kind="' + it.kind + '" aria-pressed="' + on + '"><i data-icon="' + MOMENT[it.kind].icon + '"></i>' + esc(tr(ONE_LABEL[it.kind])) + '</button>';
  }).join('') + '</div>';
  const offerRow = oneNeedsOffer(item.kind)
    ? '<div class="wr-one-offer"><div class="wr-field"><span class="wr-lab">' + esc(tr('Remise offerte')) + '</span>' + segHtml(esc, SEG.pct, [5, 10, 15, 20].map((p) => ({ value: p, label: p + ' %', on: st.one.pct === p })), SEG.small) + '</div>'
      + '<div class="wr-field"><span class="wr-lab">' + esc(tr('Valable jusqu’au')) + '</span><label class="wr-date" data-wr-date><i data-icon="schedule"></i><span>' + esc(dayText(st.one.until, ui)) + '</span>'
      + '<input type="date" data-wr-until value="' + isoDay(st.one.until) + '" min="' + isoDay(Date.now()) + '" aria-label="' + esc(tr('Valable jusqu’au')) + '"></label></div></div>'
    : '';
  panel.innerHTML = '<div class="wr" data-wr-one>' + head
    + '<div class="wr-q-cols">'
    + '<aside class="wr-person"><span class="wr-av">' + esc(initials(c.name)) + '</span><b>' + esc(c.name || '') + '</b>'
    + '<span class="wr-phone" dir="ltr">' + esc(phoneText(c.phone)) + '</span>'
    + (tag ? '<span class="wr-tag"><i data-icon="' + mo.icon + '"></i>' + esc(tag) + '</span>' : '') + '</aside>'
    + '<section class="wr-compose"><div class="wr-field"><span class="wr-lab">' + esc(tr('Message')) + '</span>' + kinds + '</div>' + offerRow
    + '<div class="wr-c-head"><span class="wr-lab">' + esc(tr('Langue du message')) + '</span>' + langSeg(esc, lang, SEG.small) + '</div>'
    + '<div class="wr-chat"><div class="wr-bubble is-edit' + (lang === 'ar' ? ' wr-ar' : '') + '"><textarea class="wr-edit' + (lang === 'ar' ? ' wr-ar' : '') + '" data-wr-text dir="' + (lang === 'ar' ? 'rtl' : 'ltr') + '" aria-label="' + esc(tr('Message')) + '">' + esc(text) + '</textarea></div></div>'
    + '<button type="button" class="wr-cta" data-wr-send><i data-icon="send"></i><span>' + esc(tr('Ouvrir WhatsApp')) + '</span></button>'
    + (ch.consent ? '' : '<p class="wr-note"><i data-icon="info"></i><span>' + esc(tr('N’a pas accepté les offres WhatsApp : un message simple ou un rappel d’avoir seulement.')) + '</span></p>')
    + '</section></div></div>';
  d.icons();
}
function leaveOne(panel, d) {
  const back = st.one && st.one.back;
  st.one = null;
  if (back) back(); else paint(panel, d);
}
function sendOne(panel, d) {
  const { c, item } = oneState(d);
  if (!item) return;
  const text = ((panel.querySelector('[data-wr-text]') || {}).value || '').trim();
  const url = waLink(c.phone, text);
  if (!url || !openWhatsApp(url)) { d.toast(tr('Impossible d’ouvrir WhatsApp sur cet appareil.'), 4000, LEVEL.warn); return; }
  const now = Date.now();
  /* Une offre entre sous l'offre du magasin quand il y en a une : la file du jour ne la renverra pas. */
  const key = item.key || sentKey(item.kind, c.id, oneNeedsOffer(item.kind) ? ((offer() && offer().id) || 'one' + now.toString(36)) : now.toString(36));
  st.doc.sent[key] = now; save();
  d.toast(tr('Message prêt dans WhatsApp, appuyez sur Envoyer.'), 3500, LEVEL.success);
  leaveOne(panel, d);
}

function openWhatsApp(url) {
  try {
    const w = window.open(url, '_blank', 'noopener');
    if (w === null && !/KiwiNative|Capacitor/.test(String(window.navigator && window.navigator.userAgent))) { window.location.href = url; }
    return true;
  } catch (_) { return false; }
}

/* Le point d'entrée, appelé par la caisse quand l'onglet s'ouvre. `d` porte les
   outils de la caisse : esc, icons, toast, slug, demo, avoirs(), clients(), shop(). */
export function relancesView(panel, d) {
  if (!panel) return;
  css();
  attachCloud(d);
  if (!panel.dataset.wrWired) {
    panel.dataset.wrWired = '1';
    panel.addEventListener('click', (e) => {
      const t = (sel) => e.target.closest(sel);
      let b;
      if (st.one) {
        if ((b = t('[data-wr-kind]'))) { st.one.kind = b.dataset.wrKind; paint(panel, d); return; }
        if ((b = t('[data-wr-pct]'))) { st.one.pct = Number(b.dataset.wrPct) || 0; paint(panel, d); return; }
        if (t('[data-wr-close]')) { leaveOne(panel, d); return; }
        if (t('[data-wr-send]')) { sendOne(panel, d); return; }
      }
      if ((b = t('[data-wr-pct]'))) {
        setOffer(Number(b.dataset.wrPct), untilOf(offer()));
        pressIn(b.closest('.wr-seg'), b); refresh(panel, d); return;
      }
      if ((b = t('[data-wr-days]'))) { st.avoirDays = Number(b.dataset.wrDays) || 14; refresh(panel, d); return; }
      if ((b = t('[data-wr-lang]'))) {
        st.lang = b.dataset.wrLang;
        if (st.queue || st.one) { paint(panel, d); return; }
        pressIn(b.closest('.wr-seg'), b); refresh(panel, d); return;
      }
      if ((b = t('[data-wr-pick]'))) { st.pick = b.dataset.wrPick; refresh(panel, d); return; }
      if (t('[data-wr-call-pct]')) {
        const seg = panel.querySelector('[data-wr-pct]') && panel.querySelector('[data-wr-pct]').closest('.wr-seg');
        if (seg) { seg.classList.remove('is-calling'); void seg.offsetWidth; seg.classList.add('is-calling'); try { seg.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_) {} const first = seg.querySelector('button'); if (first) first.focus({ preventScroll: true }); }
        return;
      }
      /* Le champ date invisible couvre toute la pastille : le clic tombe sur lui,
         et un clic sur un champ date n'ouvre pas le calendrier partout (Chrome
         ne l'ouvre que sur son icône, cachée ici). On l'ouvre nous-mêmes. */
      if ((b = t('[data-wr-date]'))) {
        const input = b.querySelector('input');
        try { if (input && input.showPicker) { input.showPicker(); e.preventDefault(); } } catch (_) {}
        return;
      }
      if ((b = t('[data-wr-start]'))) {
        const kind = b.dataset.wrStart;
        st.queue = (queues(d)[kind] || []).slice(); st.pos = 0; st.kind = kind; st.lastKey = ''; st.sentNow = 0;
        paint(panel, d); return;
      }
      if (t('[data-wr-close]')) { st.queue = null; st.pos = 0; paint(panel, d); return; }
      if (t('[data-wr-skip]')) { st.pos++; paint(panel, d); return; }
      if (t('[data-wr-undo]')) {
        if (st.lastKey) { delete st.doc.sent[st.lastKey]; save(); st.lastKey = ''; st.pos = Math.max(0, st.pos - 1); st.sentNow = Math.max(0, (st.sentNow || 0) - 1); }
        paint(panel, d); return;
      }
      if (t('[data-wr-send]')) {
        const item = st.queue && st.queue[st.pos];
        if (!item) return;
        const text = ((panel.querySelector('[data-wr-text]') || {}).value || '').trim();
        const url = waLink(item.client.phone, text);
        if (!url || !openWhatsApp(url)) { d.toast(tr('Impossible d’ouvrir WhatsApp sur cet appareil.'), 4000, LEVEL.warn); return; }
        st.doc.sent[item.key] = Date.now(); st.lastKey = item.key; st.sentNow = (st.sentNow || 0) + 1; save();
        d.toast(tr('Message prêt dans WhatsApp, appuyez sur Envoyer.'), 3500, LEVEL.success);
        st.pos++; paint(panel, d);
      }
    });
    panel.addEventListener('keydown', (e) => {
      const input = e.target && e.target.matches && e.target.matches('[data-wr-until]') ? e.target : null;
      if (!input || (e.key !== 'Enter' && e.key !== ' ')) return;
      try { if (input.showPicker) { input.showPicker(); e.preventDefault(); } } catch (_) {}
    });
    panel.addEventListener('change', (e) => {
      if (e.target && e.target.matches && e.target.matches('[data-wr-until]')) {
        const day = Date.parse(e.target.value || '');
        if (!day) return;
        const until = day + 20 * 3600000;   // la remise vaut jusqu'au soir du jour choisi
        if (st.one) { st.one.until = until; paint(panel, d); return; }
        st.until = until;
        const o = offer();
        if (o) setOffer(o.pct, until);
        const label = panel.querySelector('[data-wr-until-text]');
        if (label) label.textContent = dayText(until, tillLang());
        refresh(panel, d);
      }
    });
  }
  paint(panel, d);
}

/* La démo de la caisse : ses clientes de démonstration, avec ce qu'il faut pour
   que chaque moment ait quelqu'un (un avoir qui expire, un anniversaire, une
   cliente partie depuis deux mois, une nouvelle). Jamais sur une vraie boutique :
   la caisse ne passe `demo` que pour le magasin de démonstration. */
export function demoWorld(clients, avoirs, now = Date.now()) {
  const iso = (ts) => { const x = new Date(ts); return '1990-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
  const plan = [
    { lastSeen: now - 3 * DAY, firstSeen: now - 400 * DAY, visits: 9, birthday: iso(now + 3 * DAY) },
    { lastSeen: now - 9 * DAY, firstSeen: now - 120 * DAY, visits: 4 },
    { lastSeen: now - 6 * DAY, firstSeen: now - 500 * DAY, visits: 14 },
    { lastSeen: now - 72 * DAY, firstSeen: now - 300 * DAY, visits: 3 },
    { lastSeen: now - 5 * DAY, firstSeen: now - 5 * DAY, visits: 1 },
    { lastSeen: now - 95 * DAY, firstSeen: now - 260 * DAY, visits: 6 },
  ];
  const people = (clients || []).map((c, i) => Object.assign({ consent: true, spend: c.spent || 0 }, c, plan[i] || {}));
  const credits = (avoirs || []).map((a, i) => Object.assign({}, a, { until: new Date(now + (4 + i * 3) * DAY), status: 'active' }));
  return { clients: people, avoirs: credits };
}
export const __test = { st, KIND, ORDER, PHRASES, MESSAGES, initials, ONE_LABEL, MOMENT_TITLE: (k) => (MOMENT[k] || {}).title };
