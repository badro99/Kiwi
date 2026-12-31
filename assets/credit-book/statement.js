/* Carnet de crédit · le relevé WhatsApp d'un client.
 *
 * Un texte court, poli, dans la langue du client (français, arabe, darija, anglais) :
 * les derniers achats et règlements, puis le reste à régler en gras (*…*,
 * la mise en gras de WhatsApp) et la prochaine échéance. Le total est celui du
 * serveur (owedCents), jamais la somme des lignes listées : la liste est
 * tronquée, le solde ne l'est pas.
 *
 * Module pur : rien du DOM, rien du réseau. Le plafond n'y figure pas, c'est
 * une règle du commerce, pas une information pour le client. Kiwi n'envoie
 * rien : l'écran ouvre wa.me et le patron appuie sur Envoyer. */

const MAX_LINES = 8;

const WORDS = {
  fr: { title: 'Relevé de compte', hello: (n) => `Bonjour${n ? ' ' + n : ''},`, intro: (d) => `voici votre relevé au ${d}.`,
    debt: 'Achat', pay: 'Règlement', older: (n) => `(${n} opération${n > 1 ? 's' : ''} plus ancienne${n > 1 ? 's' : ''})`,
    rest: 'Reste à régler', clear: 'Votre compte est à jour, merci !', next: 'Prochaine échéance', thanks: 'Merci de votre confiance.' },
  ar: { title: 'كشف الحساب', hello: (n) => `السلام عليكم${n ? ' ' + n : ''}،`, intro: (d) => `إليكم كشف حسابكم بتاريخ ${d}.`,
    debt: 'شراء', pay: 'دفعة', older: (n) => `(${n} ${n === 1 ? 'عملية أقدم' : n === 2 ? 'عمليتان أقدم' : n <= 10 ? 'عمليات أقدم' : 'عملية أقدم'})`,
    rest: 'المبلغ المتبقي', clear: 'حسابكم مسدَّد بالكامل، شكرًا لكم!', next: 'الموعد القادم', thanks: 'شكرًا على ثقتكم.' },
  en: { title: 'Account statement', hello: (n) => `Hello${n ? ' ' + n : ''},`, intro: (d) => `here is your statement as of ${d}.`,
    debt: 'Purchase', pay: 'Payment', older: (n) => `(${n} older transaction${n > 1 ? 's' : ''})`,
    rest: 'Balance due', clear: 'Your account is settled, thank you!', next: 'Next instalment', thanks: 'Thank you for your trust.' },
  darija: { title: 'الحساب ديالك', hello: (n) => `السلام${n ? ' ' + n : ''}،`, intro: (d) => `هادا الحساب ديالك لنهار ${d}.`,
    debt: 'شرا', pay: 'خلاص', older: (n) => `(${n} ديال العمليات قبل هادو)`,
    rest: 'باقي عليك', clear: 'الحساب ديالك خالص، الله يبارك!', next: 'الموعد الجاي', thanks: 'شكرا على الثقة.' },
};

/* Le rappel du comptoir : très poli, c'est un voisin ou une cliente fidèle. Mêmes langues que le relevé, jamais
 * celle de la caisse. `note` : une boutique (« à régler »), sinon le carnet du quartier. */
const REMIND = {
  fr: (n, s, m, note) => `Bonjour ${n}, j'espère que vous allez bien.\nPetit rappel de ${s || (note ? 'votre boutique' : 'votre épicerie')} : il reste ${m} ${note ? 'à régler' : 'sur le carnet'}, quand ça vous arrange, aucune urgence.\n${note ? 'Merci' : 'Baraka Allah o fik'}, et bonne journée.`,
  ar: (n, s, m) => `السلام عليكم ${n}، أتمنى أن تكونوا بخير.\nتذكير لطيف من ${s || 'المحل'}: بقي ${m} في حسابكم. عندما يناسبكم، لا استعجال.\nبارك الله فيكم، ونتمنى لكم يومًا سعيدًا.`,
  darija: (n, s, m) => `السلام ${n}، لاباس عليك؟\nغير تذكير صغير من ${s || 'المحل'}: باقي ${m} فالكريدي. وقتما تيسر ليك، ما كاين زربة.\nالله يبارك فيك، ونهارك مبروك.`,
  en: (n, s, m, note) => `Hello ${n}, I hope you are well.\nA gentle reminder from ${s || (note ? 'your shop' : 'your grocery')}: ${m} ${note ? 'is still to pay' : 'remains on your tab'}. Whenever convenient, there is no rush.\nThank you, and have a lovely day.`,
};
export function reminderText(opts) {
  const o = opts || {};
  return (REMIND[o.lang] || REMIND.fr)(String(o.name || ''), String(o.shop || ''), String(o.money || ''), o.note === true);
}

const LOCALE = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA-u-nu-latn', darija: 'ar-MA-u-nu-latn' };

const defaultMoney = (cents) => {
  const v = Math.round(Number(cents) || 0) / 100;
  const s = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 }).format(v);
  return s.replace(/[  ]/g, ' ') + ' MAD';
};

export const firstName = (name) => String(name || '').trim().split(/\s+/).slice(0, 2).join(' ');

/* 06… / 07… / 05… marocains → 2126…, 00 33… → 33…. Vide si trop court. */
export function waNumber(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 10 && d.startsWith('0')) d = '212' + d.slice(1);
  return d.length >= 8 ? d : '';
}

/* opts : { lang, shop, name, owedCents, history: [{kind:'debt'|'pay', cents, ts, label}],
 *          pending: [{dueDate, amountCents}], today: 'AAAA-MM-JJ', money?, timeZone? } */
export function statementText(opts) {
  const o = opts || {};
  const lang = WORDS[o.lang] ? o.lang : 'fr';
  const w = WORDS[lang];
  const money = typeof o.money === 'function' ? o.money : defaultMoney;
  const tz = o.timeZone ? { timeZone: o.timeZone } : {};
  const short = (ts) => { try { return new Intl.DateTimeFormat(LOCALE[lang], { day: 'numeric', month: 'short', ...tz }).format(new Date(ts)); } catch (_) { return ''; } };
  const long = (day) => { try { return new Intl.DateTimeFormat(LOCALE[lang], { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(day + 'T00:00:00Z')); } catch (_) { return day; } };
  const today = /^\d{4}-\d{2}-\d{2}$/.test(o.today || '') ? o.today : new Date().toISOString().slice(0, 10);
  const sep = ' · ';

  const hist = (Array.isArray(o.history) ? o.history : [])
    .filter((h) => h && (h.kind === 'debt' || h.kind === 'pay') && Number(h.cents) > 0)
    .slice().sort((a, b) => (Number(a.ts) || 0) - (Number(b.ts) || 0));
  const shown = hist.slice(-MAX_LINES);
  const hidden = hist.length - shown.length;
  const lines = shown.map((h) => {
    const label = String(h.label || '').trim().slice(0, 40);
    const what = (h.kind === 'debt' ? w.debt : w.pay) + (label && h.kind === 'debt' ? ' (' + label + ')' : '');
    return [short(Number(h.ts) || 0), what, (h.kind === 'pay' ? '− ' : '') + money(h.cents)].filter(Boolean).join(sep);
  });

  const owed = Math.max(0, Math.round(Number(o.owedCents) || 0));
  const next = (Array.isArray(o.pending) ? o.pending : [])
    .filter((r) => r && r.dueDate >= today && Number(r.amountCents) > 0)
    .sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0))[0];

  const out = [];
  out.push('*' + w.title + (o.shop ? sep + String(o.shop).trim() : '') + '*');
  out.push(w.hello(firstName(o.name)) + ' ' + w.intro(long(today)));
  if (lines.length) {
    out.push('');
    if (hidden > 0) out.push(w.older(hidden));
    out.push(...lines);
  }
  out.push('');
  if (owed > 0) {
    out.push('*' + w.rest + ' : ' + money(owed) + '*');
    if (next) out.push(w.next + ' : ' + long(next.dueDate) + sep + money(Math.min(owed, Math.round(Number(next.amountCents)))));
  } else {
    out.push(w.clear);
  }
  out.push(w.thanks);
  /* L'arabe ne met pas d'espace avant les deux-points. */
  const text = out.join('\n');
  return lang === 'fr' ? text : text.replace(/ : /g, ': ');  /* l'anglais non plus */
}

export default { statementText, reminderText, waNumber, firstName };
