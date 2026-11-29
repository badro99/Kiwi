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
const BIRTHDAY_AHEAD = 7;
/* Clés techniques, jamais du texte lu : en table, pour la garde i18n. */
const KIND = { avoir: 'avoir', birthday: 'birthday', winback: 'winback', vip: 'vip', fresh: 'fresh' };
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
  'Leur argent, à utiliser avant la date': ['Their money, to use before the date', 'فلوسهم، خاصهم يستعملوها قبل التاريخ'],
  'Dans les 7 prochains jours': ['In the next 7 days', 'فالسبع أيام الجايين'],
  'Plus vus depuis 60 jours': ['Not seen for 60 days', 'ما جاوش هادي 60 يوم'],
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
  },
  en: {
    avoir: 'Hello {first}, it’s {shop}. Your credit note {code} of {amount} expires on {date}. Come and see us before then to use it. See you soon!',
    birthday: 'Happy birthday {first}! Everyone at {shop} is giving you {pct}% off until {until}. Just show this message at the till.',
    winback: 'Hello {first}, we miss you at {shop}! To welcome you back, {pct}% off until {until}. Just show this message at the till.',
    vip: 'Hello {first}, thank you for your loyalty. At {shop} you have {pct}% off until {until}. Just show this message at the till.',
    fresh: 'Hello {first}, thank you for your first visit to {shop}! On your next purchase, {pct}% off until {until}. Just show this message at the till.',
  },
  ar: {
    avoir: 'السلام {first}، معاك {shop}. البون ديالك {code} ديال {amount} غادي يسالي نهار {date}. دوز عندنا قبل هاد النهار باش تستافد منو. مرحبا بيك ديما!',
    birthday: 'عيد ميلاد سعيد {first}! الفريق ديال {shop} كيهديك {pct}% ديال التخفيض حتى {until}. غير وري هاد الميساج فالكاسة.',
    winback: 'السلام {first}، توحشناك ف{shop}! باش ترجع عندنا، عندك {pct}% ديال التخفيض حتى {until}. غير وري هاد الميساج فالكاسة.',
    vip: 'السلام {first}، شكرا على الثقة ديالك. ف{shop} عندك {pct}% ديال التخفيض حتى {until}. غير وري هاد الميساج فالكاسة.',
    fresh: 'السلام {first}، شكرا على أول زيارة ليك ل{shop}! فالشرية الجاية عندك {pct}% ديال التخفيض حتى {until}. غير وري هاد الميساج فالكاسة.',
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
  /* « Lalla Khadija », « Si Mohamed » : la formule de politesse reste avec le prénom. */
  if (parts.length > 1 && /^(lalla|si|sidi|moulay|mme|mr|m\.)$/i.test(parts[0])) return parts[0] + ' ' + parts[1];
  return parts[0];
}
export function messageFor(kind, lang, vars) {
  const set = MESSAGES[lang] || MESSAGES.fr;
  const text = set[kind] || '';
  return text.replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null && vars[k] !== '' ? String(vars[k]) : '')).replace(/\s+([,.!])/g, '$1').replace(/\s{2,}/g, ' ').trim();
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
    const last = Number(c.lastSeen || 0), first = Number(c.firstSeen || 0);
    const seg = segment ? segment(c) : '';
    let kind = '';
    if (last && now - last >= WINBACK_DAYS * DAY) kind = KIND.winback;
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
const st = { attached: false, doc: { sent: {}, offer: null }, slug: '', cloud: null, avoirDays: 14, lang: '', queue: null, pos: 0, kind: '', lastKey: '' };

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
  return buildQueues({ clients: w.clients, avoirs, sent: st.doc.sent, offer: offer() || (preview ? { id: 'preview', pct: 10, until: Date.now() + OFFER_DAYS * DAY } : null), avoirDays: st.avoirDays, segment: seg || ((c) => ((c.vip || (Number(c.visits) || 0) >= 8) ? 'vip' : 'reg')) });
}

const MOMENT = {
  avoir: { icon: 'redeem', title: 'Avoirs qui expirent', sub: 'Leur argent, à utiliser avant la date' },
  birthday: { icon: 'cake', title: 'Anniversaires', sub: 'Dans les 7 prochains jours' },
  winback: { icon: 'history', title: 'À reconquérir', sub: 'Plus vus depuis 60 jours' },
  vip: { icon: 'favorite', title: 'Clients fidèles', sub: 'Vos meilleurs clients' },
  fresh: { icon: 'person_add', title: 'Nouveaux clients', sub: 'Première visite ce mois-ci' },
};
const needsOffer = (kind) => kind !== KIND.avoir;

function css() {
  if (document.getElementById('wr-css')) return;
  const s = document.createElement('style'); s.id = 'wr-css';
  s.textContent = '.wr{display:grid;gap:16px;padding:4px 2px 24px;max-width:980px;flex:1 1 auto;width:100%;box-sizing:border-box;align-content:start}'
    + '.wr-head h3{margin:0;font-size:20px;font-weight:650;color:var(--ink,#0A0F0D)}.wr-head p{margin:6px 0 0;font-size:13px;line-height:1.45;color:var(--n-600,#5b625f)}'
    + '.wr-bar{display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;padding:12px 14px;border:1px solid var(--n-200,#e3e1dc);border-radius:16px;background:var(--surface,#F7F5F0)}'
    + '.wr-bar label{font-size:12px;font-weight:600;color:var(--n-600,#5b625f)}.wr-chips{display:inline-flex;gap:6px;flex-wrap:wrap;justify-self:start;align-self:start}'
    + '.wr-chip{border:1px solid var(--n-200,#e3e1dc);background:var(--paper,#F7F5F0);color:var(--ink,#0A0F0D);border-radius:999px;padding:7px 12px;font:600 13px inherit;min-height:36px;cursor:pointer}'
    + '.wr-chip[aria-pressed="true"]{background:var(--atlas,#0B6E4F);border-color:var(--atlas,#0B6E4F);color:#F7F5F0}'
    + '.wr-bar input[type="date"]{border:1px solid var(--n-200,#e3e1dc);border-radius:10px;padding:7px 10px;font:500 13px inherit;background:var(--paper,#F7F5F0);color:var(--ink,#0A0F0D);min-height:36px}'
    + '.wr-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px}'
    + '.wr-card{display:grid;gap:10px;align-content:start;border:1px solid var(--n-200,#e3e1dc);border-radius:18px;padding:16px;background:var(--surface,#F7F5F0)}'
    + '.wr-card.is-ready{border-color:rgba(11,110,79,.35);box-shadow:0 14px 30px -26px rgba(11,110,79,.5)}'
    + '.wr-card-top{display:flex;align-items:center;justify-content:space-between;gap:8px}.wr-card-top svg,.wr-card-top i{width:22px;height:22px;color:var(--atlas,#0B6E4F)}'
    + '.wr-count{font:700 26px/1 var(--mono,inherit);color:var(--ink,#0A0F0D)}.wr-card h4{margin:0;font-size:15px;font-weight:650}.wr-card p{margin:0;font-size:12px;color:var(--n-600,#5b625f);line-height:1.4}'
    + '.wr-go{border:0;border-radius:12px;background:var(--atlas,#0B6E4F);color:#F7F5F0;font:650 14px inherit;padding:11px 14px;min-height:44px;cursor:pointer}.wr-go:disabled{background:var(--n-200,#e3e1dc);color:var(--n-500,#7b827f);cursor:default}'
    + '.wr-q{display:grid;gap:14px;align-content:start;max-width:640px;border:1px solid var(--n-200,#e3e1dc);border-radius:20px;padding:18px;background:var(--surface,#F7F5F0)}'
    + '.wr-q-top{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:13px;color:var(--n-600,#5b625f)}'
    + '.wr-prog{height:6px;border-radius:3px;background:var(--n-200,#e3e1dc);overflow:hidden}.wr-prog b{display:block;height:100%;background:var(--atlas,#0B6E4F);transition:width .31s cubic-bezier(0.34,1.45,0.5,1)}'
    + '.wr-who{display:grid;gap:3px}.wr-who strong{font-size:18px;font-weight:650;color:var(--ink,#0A0F0D)}.wr-who span{font:500 13px var(--mono,inherit);color:var(--n-600,#5b625f)}.wr-why{font-size:13px;color:var(--atlas,#0B6E4F);font-weight:600}'
    + '.wr-q textarea{width:100%;box-sizing:border-box;min-height:120px;border:1px solid var(--n-200,#e3e1dc);border-radius:14px;padding:12px;font:400 15px/1.5 inherit;background:var(--paper,#F7F5F0);color:var(--ink,#0A0F0D);resize:vertical}'
    + '.wr-q textarea[dir="rtl"]{font-family:"IBM Plex Sans Arabic",inherit}'
    + '.wr-acts{display:flex;flex-wrap:wrap;gap:10px}.wr-acts .wr-go{flex:1 1 220px;display:inline-flex;align-items:center;justify-content:center;gap:8px}.wr-acts .wr-go i,.wr-acts .wr-go svg{width:18px;height:18px}'
    + '.wr-sec{border:1px solid var(--n-200,#e3e1dc);border-radius:12px;background:var(--paper,#F7F5F0);color:var(--ink,#0A0F0D);font:600 14px inherit;padding:11px 14px;min-height:44px;cursor:pointer}'
    + '.wr-log h4{margin:0 0 8px;font-size:13px;font-weight:650;color:var(--n-600,#5b625f)}.wr-log ul{margin:0;padding:0;list-style:none;display:grid;gap:6px}.wr-log li{display:flex;justify-content:space-between;gap:10px;font-size:13px}.wr-log time{font:500 12px var(--mono,inherit);color:var(--n-500,#7b827f)}'
    + '.wr-note{font-size:12px;line-height:1.5;color:var(--n-500,#7b827f)}.wr-done{text-align:center;padding:24px;font-size:15px;font-weight:600;color:var(--atlas,#0B6E4F)}';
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

function paint(panel, d) {
  const esc = d.esc;
  if (st.queue) return paintQueue(panel, d);
  const q = queues(d, true);   // sans remise choisie, les cartes comptent quand même qui attend
  const o = offer();
  const lang = st.lang || tillLang();
  const pctChips = [5, 10, 15, 20].map((p) => '<button type="button" class="wr-chip" data-wr-pct="' + p + '" aria-pressed="' + (o && o.pct === p) + '">' + p + ' %</button>').join('');
  const dayChips = [7, 14, 30].map((n) => '<button type="button" class="wr-chip" data-wr-days="' + n + '" aria-pressed="' + (st.avoirDays === n) + '">' + esc(tr('sous {n} j', { n })) + '</button>').join('');
  const langChips = LANGS.map((l) => '<button type="button" class="wr-chip" data-wr-lang="' + l + '" aria-pressed="' + (lang === l) + '">' + (l === 'fr' ? 'FR' : l === 'en' ? 'EN' : 'عربي') + '</button>').join('');
  const cards = ORDER.map((kind) => {
    const m = MOMENT[kind], n = q[kind].length, blocked = needsOffer(kind) && !o;
    const extra = kind === KIND.avoir && n ? ' · ' + esc(moneyText(q[kind].reduce((s, it) => s + it.amount, 0), lang)) : '';
    return '<div class="wr-card' + (n && !blocked ? ' is-ready' : '') + '" data-wr-card="' + kind + '">'
      + '<div class="wr-card-top"><i data-icon="' + m.icon + '"></i><span class="wr-count">' + n + '</span></div>'
      + '<h4>' + esc(tr(m.title)) + '</h4><p>' + esc(tr(m.sub)) + extra + '</p>'
      + (blocked && n ? '<p>' + esc(tr('Choisissez une remise pour préparer cette offre.')) + '</p>' : '')
      + '<button type="button" class="wr-go" data-wr-start="' + kind + '"' + (n && !blocked ? '' : ' disabled') + '>' + esc(!n ? tr('Rien à envoyer') : blocked ? tr('Choisissez une remise') : tr('Préparer')) + '</button></div>';
  }).join('');
  const recent = Object.entries(st.doc.sent || {}).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const names = new Map(clientsOf(d).map((c) => [String(c.id), c.name]));
  const log = recent.length ? '<ul>' + recent.map(([key, ts]) => {
    const [kind, id] = key.split(':');
    return '<li><span>' + esc((names.get(id) || '·') + ' · ' + tr((MOMENT[kind] || {}).title || '')) + '</span><time>' + esc(new Date(ts).toLocaleString(lang === 'en' ? 'en-GB' : 'fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })) + '</time></li>';
  }).join('') + '</ul>' : '<p class="wr-note">' + esc(tr('Aucun envoi pour l’instant.')) + '</p>';
  panel.innerHTML = '<div class="wr">'
    + '<div class="wr-head"><h3>' + esc(tr('Relances WhatsApp')) + '</h3><p>' + esc(tr('Des messages prêts, envoyés depuis cette tablette. « Ouvrir WhatsApp » écrit le texte, vous appuyez sur Envoyer.')) + '</p></div>'
    + '<div class="wr-bar"><label>' + esc(tr('Remise offerte')) + '</label><span class="wr-chips">' + pctChips + '</span>'
    + '<label for="wr-until">' + esc(tr('jusqu’au')) + '</label><input id="wr-until" type="date" data-wr-until value="' + (o ? isoDay(o.until) : isoDay(Date.now() + OFFER_DAYS * DAY)) + '" min="' + isoDay(Date.now()) + '">'
    + '<label>' + esc(tr('Langue du message')) + '</label><span class="wr-chips">' + langChips + '</span></div>'
    + '<div class="wr-bar"><label>' + esc(tr('Avoirs qui expirent')) + '</label><span class="wr-chips">' + dayChips + '</span></div>'
    + '<div class="wr-grid">' + cards + '</div>'
    + '<div class="wr-log"><h4>' + esc(tr('Envoyés récemment')) + '</h4>' + log + '</div>'
    + '<p class="wr-note">' + esc(tr('Les offres ne partent qu’aux clients qui ont accepté WhatsApp sur leur fiche. Un rappel d’avoir concerne l’argent du client : il part à tout client qui a laissé son numéro.')) + '</p>'
    + '</div>';
  d.icons();
}

function paintQueue(panel, d) {
  const esc = d.esc;
  const list = st.queue, item = list[st.pos];
  const lang = st.lang || tillLang();
  if (!item) {
    panel.innerHTML = '<div class="wr"><div class="wr-q"><div class="wr-done">' + esc(tr('Tout est envoyé. Bravo.')) + '</div>'
      + '<div class="wr-acts"><button type="button" class="wr-go" data-wr-close>' + esc(tr('Terminer')) + '</button>'
      + (st.lastKey ? '<button type="button" class="wr-sec" data-wr-undo>' + esc(tr('Annuler le dernier')) + '</button>' : '') + '</div></div></div>';
    d.icons(); return;
  }
  const text = messageOf(item, { lang, shop: shopName(d), offer: offer() });
  panel.innerHTML = '<div class="wr"><div class="wr-q">'
    + '<div class="wr-q-top"><span>' + esc(tr((MOMENT[item.kind] || {}).title || '')) + '</span><span>' + esc(tr('{n} sur {total}', { n: st.pos + 1, total: list.length })) + '</span></div>'
    + '<div class="wr-prog"><b style="width:' + Math.round((st.pos / list.length) * 100) + '%"></b></div>'
    + '<div class="wr-who"><strong>' + esc(item.client.name || '') + '</strong><span dir="ltr">' + esc(phoneText(item.client.phone)) + '</span><span class="wr-why">' + esc(whyOf(item, tillLang())) + '</span></div>'
    + '<span class="wr-chips">' + LANGS.map((l) => '<button type="button" class="wr-chip" data-wr-lang="' + l + '" aria-pressed="' + (lang === l) + '">' + (l === 'fr' ? 'FR' : l === 'en' ? 'EN' : 'عربي') + '</button>').join('') + '</span>'
    + '<textarea data-wr-text dir="' + (lang === 'ar' ? 'rtl' : 'ltr') + '" aria-label="' + esc(tr('Relances WhatsApp')) + '">' + esc(text) + '</textarea>'
    + '<div class="wr-acts"><button type="button" class="wr-go" data-wr-send><i data-icon="send"></i><span>' + esc(tr('Ouvrir WhatsApp')) + '</span></button>'
    + '<button type="button" class="wr-sec" data-wr-skip>' + esc(tr('Passer')) + '</button>'
    + (st.lastKey ? '<button type="button" class="wr-sec" data-wr-undo>' + esc(tr('Annuler le dernier')) + '</button>' : '')
    + '<button type="button" class="wr-sec" data-wr-close>' + esc(tr('Retour')) + '</button></div>'
    + '</div></div>';
  d.icons();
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
      if ((b = t('[data-wr-pct]'))) { const until = Date.parse((panel.querySelector('[data-wr-until]') || {}).value || '') || 0; setOffer(Number(b.dataset.wrPct), until ? until + 20 * 3600000 : 0); paint(panel, d); return; }
      if ((b = t('[data-wr-days]'))) { st.avoirDays = Number(b.dataset.wrDays) || 14; paint(panel, d); return; }
      if ((b = t('[data-wr-lang]'))) { st.lang = b.dataset.wrLang; paint(panel, d); return; }
      if ((b = t('[data-wr-start]'))) {
        const kind = b.dataset.wrStart;
        st.queue = (queues(d)[kind] || []).slice(); st.pos = 0; st.kind = kind; st.lastKey = '';
        paint(panel, d); return;
      }
      if (t('[data-wr-close]')) { st.queue = null; st.pos = 0; paint(panel, d); return; }
      if (t('[data-wr-skip]')) { st.pos++; paint(panel, d); return; }
      if (t('[data-wr-undo]')) {
        if (st.lastKey) { delete st.doc.sent[st.lastKey]; save(); st.lastKey = ''; st.pos = Math.max(0, st.pos - 1); }
        paint(panel, d); return;
      }
      if (t('[data-wr-send]')) {
        const item = st.queue && st.queue[st.pos];
        if (!item) return;
        const text = ((panel.querySelector('[data-wr-text]') || {}).value || '').trim();
        const url = waLink(item.client.phone, text);
        if (!url || !openWhatsApp(url)) { d.toast(tr('Impossible d’ouvrir WhatsApp sur cet appareil.'), 4000, LEVEL.warn); return; }
        st.doc.sent[item.key] = Date.now(); st.lastKey = item.key; save();
        d.toast(tr('Message prêt dans WhatsApp, appuyez sur Envoyer.'), 3500, LEVEL.success);
        st.pos++; paint(panel, d);
      }
    });
    panel.addEventListener('change', (e) => {
      if (e.target && e.target.matches && e.target.matches('[data-wr-until]')) {
        const until = Date.parse(e.target.value || '');
        const o = offer();
        if (until && o) { setOffer(o.pct, until + 20 * 3600000); paint(panel, d); }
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
export const __test = { st, KIND, ORDER, PHRASES, MESSAGES };
