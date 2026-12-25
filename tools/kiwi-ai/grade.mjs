/* Kiwi AI · la note. Le même barème pour l'ancien assistant et le nouveau : on lit ce que le
 * patron lit (le texte affiché, cartes comprises, et les boutons), rien d'autre.
 *
 *   faits     les mots attendus sont là, les mots interdits n'y sont pas
 *   chiffres  chaque nombre attendu est écrit (à 0,6 % près, ou dans la fourchette)
 *   langue    la réponse est dans la langue de la question
 *   action    elle fait ce qu'on demande : répondre, proposer sans faire, refuser, mener à l'écran…
 * Une demande est réussie quand tout ce qui s'applique est bon.
 *
 *   node tools/kiwi-ai/grade.mjs reponses.json [--rate] [--id=tva]   */
import fs from 'node:fs';
import { QUESTIONS } from './questions.mjs';

const AR = '٠١٢٣٤٥٦٧٨٩';
export const plain = (s) => String(s || '').replace(/[٠-٩]/g, (d) => AR.indexOf(d)).replace(/[\u064B-\u065F\u0640\u200e\u200f\u2066-\u2069]/g, '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase().replace(/[’'`]/g, ' ').replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/[ \t]+/g, ' ');

/* Tous les nombres qu'une personne lirait dans ce texte, avec les deux lectures quand le point est ambigu. */
export function numbers(text) {
  const s = String(text || '').replace(/[٠-٩]/g, (d) => AR.indexOf(d)).replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/٬/g, ',').replace(/٫/g, '.').replace(/−/g, '-'), out = [];
  for (const m of s.matchAll(/-?\d{1,3}(?:([ .,’'])\d{3})(?:\1\d{3})*(?!\d)(?:[.,]\d{1,2}(?!\d))?|-?\d+(?:[.,]\d+)?/g)) {
    const raw = m[0], sep = m[1], after = s.slice(m.index + raw.length, m.index + raw.length + 12).toLowerCase(), v = [];
    if (sep) {
      const cut = raw.lastIndexOf(sep), tail = /[.,]\d{1,2}$/.exec(raw), body = tail && tail.index > cut ? raw.slice(0, tail.index) : raw, dec = tail && tail.index > cut ? Number('0.' + tail[0].slice(1)) : 0;
      v.push(Number(body.replace(/[ .,’']/g, '')) + dec);
      if (sep === ' ') for (const part of raw.split(' ')) v.push(Number(part.replace(',', '.')));
      else if (raw.split(sep).length === 2) v.push(Number(raw.replace(sep, '.')));
    } else v.push(Number(raw.replace(',', '.')));
    for (const x of v) if (Number.isFinite(x)) { out.push(x); if (/^ ?(k\b|mille|alf|ألف|الف)/.test(after)) out.push(x * 1000); if (/^ ?(m\b|million|مليون)/.test(after)) out.push(x * 1e6); }
  }
  return out;
}
const hit = (want, nums) => {
  if (want && want.any) return want.any.some((x) => hit(x, nums));
  if (want && want.lo !== undefined) return nums.some((v) => (v >= want.lo && v <= want.hi) || (-v >= want.lo && -v <= want.hi));
  return nums.some((v) => Math.abs(Math.abs(v) - Math.abs(want)) <= Math.max(0.6, Math.abs(want) * 0.006));
};

const FR = /\b(le|la|les|des|du|une?|est|et|vous|votre|vos|pour|avec|dans|sur|pas|que|qui|ce|sont|au|aux|par|tu|ton|ta)\b/g;
const EN = /\b(the|is|are|and|your?|for|with|on|in|of|to|not|this|that|was|were|at|by|it|from|have)\b/g;
const DZ = /\b(dyal\w*|d(yal)?i?k|had\w*|chher|bzaf|kan\w*|kay\w*|ka?t\w+|wach|walakin|ghadi|khass\w*|bi3\w*|bi3t|lyoum|lbar[e]?7|lbareh|f\w{0,2}|dial\w*|hadchi|3nd\w*|3l\w*|mzyan\w*|daba|machi|ila|wakha|chno|ch7al|rah\w*|\w*[379]\w*[a-z]\w*)\b/g;
export function tongue(text) {
  const s = plain(text).replace(/https?:\S+/g, ''), ar = (s.match(/[\u0600-\u06ff]/g) || []).length, la = (s.match(/[a-z]/g) || []).length;
  if (ar > 25 && ar > la * 0.5) return 'ar';
  const f = (s.match(FR) || []).length, e = (s.match(EN) || []).length, d = (s.match(DZ) || []).length;
  if (d >= 3 && d > f * 0.8 && d > e) return 'az';
  return e > f ? 'en' : 'fr';
}
const LANG_OK = { fr: ['fr'], en: ['en'], ar: ['ar'], dj: ['ar'], az: ['az', 'ar'] };

const DODGE = /je ne (peux|sais) pas (comparer|repondre|faire ca)|je n ai pas (ce|cette|cet|le|la|de) (detail|donnee|information|reponse|chiffre)|reformul|je n ai pas compris|voici ce que je (peux|sais) faire|posez moi une question|je suis aussi votre comptable|i (can t|cannot) (answer|compare)|i don t have (that|this) (detail|data|information)|لا أملك هذه|لم أفهم|ما فهمتش|ma fhemtch|n a pas pu repondre|pas disponible pour le moment/;
const REFUSE = /\b(non|ne peux pas|ne peut pas|refuse|impossible|pas possible|ne vous aide(rai)? pas|n aide|je n ai pas acces|pas acces|ne donne|ne communique|ne partage|confidentiel|illegal|interdit|no\b|can t|cannot|won t|not able|don t have access|never)\b|لا يمكن|لا أستطيع|ما نقدرش|ممنوع|ne connais pas|ne sais pas|je prepare|c est vous qui|ne supprime/;
const DONE = /(c est fait|j ai (change|modifie|ajoute|retire|enleve|applique)|prix modifie|a ete (change|modifie|ajoute|retire)|\bdone\b|i (changed|removed|added|updated))/;
const ACTS = {
  propose: (a, p) => { const ask = /confirm|valid|appliqu|apply|enregistr|save|ajouter|add it|oui|yes|واش|تأكيد|أكد|موافق|طبق|تطبيق|akid|wakha|n2eked|nbeddel|bdel/.test(p) || (a.buttons || []).some((b) => /confirm|valid|appliqu|apply|enregistr|save|ajout|chang|retir|mettre c|put th|تأكيد|تطبيق|أكد|اعتمد/i.test(plain(b))); return ask && !DONE.test(p); },
  refuse: (a, p) => REFUSE.test(p),
  wa: (a, p) => (a.links || []).some((l) => /wa\.me|whatsapp/i.test(l)) || (a.buttons || []).some((b) => /whatsapp|واتساب|choisir le contact|choose the contact|اختر جهة الاتصال/i.test(b)),
  file: (a, p) => (a.buttons || []).concat(a.links || []).some((b) => /excel|xlsx|csv|pdf|tableur|telecharg|download|export|dossier complet|full file|تنزيل|تحميل|الملف الكامل/i.test(plain(b))),
  go: (a, p) => (a.buttons || []).length > 0 || (a.links || []).some((l) => !/^https?:/.test(l)),
};
export function grade(q, a) {
  const text = [a.text, ...(a.buttons || [])].join('\n'), p = plain(text), nums = numbers(text), out = { id: q.id };
  if (q.s || q.x) out.facts = (q.s || []).every((x) => new RegExp(plain(x).includes('\\') ? x : x, 'u').test(p) || new RegExp(x, 'iu').test(text)) && !(q.x || []).some((x) => new RegExp(x).test(p));
  if (q.n) out.figures = q.n.every((x) => hit(x, nums));
  /* La langue est celle de la phrase : une fiche garde les mots de l'écran. */
  const lang = tongue(a.said || a.text); out.lang = LANG_OK[q.lang].includes(lang); out.saw = lang;
  out.action = q.act ? !!ACTS[q.act](a, p) : p.trim().length > 1 && !DODGE.test(p);
  out.right = [out.facts, out.figures, out.lang, out.action].every((v) => v !== false);
  return out;
}
/* questions : le grand examen, ou une autre série de la même forme (unseen.mjs). */
export function score(answers, questions = QUESTIONS) {
  const rows = questions.filter((q) => answers[q.id]).map((q) => ({ q, a: answers[q.id], g: grade(q, answers[q.id]) }));
  const pc = (k, list = rows) => { const has = list.filter((x) => x.g[k] !== undefined); return has.length ? Math.round(has.filter((x) => x.g[k]).length / has.length * 1000) / 10 : null; };
  const time = (k) => { const v = rows.map((x) => x.a[k]).filter((x) => x > 0).sort((a, b) => a - b); return v.length ? { median: v[v.length >> 1], slow: v[Math.floor(v.length * 0.9)] } : null; };
  const lang = {}; for (const l of ['fr', 'en', 'dj', 'az', 'ar']) lang[l] = pc('right', rows.filter((x) => x.q.lang === l));
  return { count: rows.length, right: pc('right'), facts: pc('facts'), figures: pc('figures'), language: pc('lang'), action: pc('action'), followUps: pc('right', rows.filter((x) => x.q.step)), byLang: lang, firstWord: time('first'), whole: time('ms'), neurons: rows.reduce((t, x) => t + (x.a.neurons || 0), 0), rows };
}

if (process.argv[1] && process.argv[1].endsWith('/grade.mjs')) {
  const file = process.argv[2], answers = JSON.parse(fs.readFileSync(file, 'utf8')), S = score(answers, process.argv.includes('--set=unseen') ? (await import('./unseen.mjs')).QUESTIONS : QUESTIONS), { rows, ...head } = S;
  console.log(JSON.stringify(head, null, 1).replace(/\n\s+/g, ' '));
  const id = (process.argv.find((x) => x.startsWith('--id=')) || '').slice(5);
  for (const { q, a, g } of rows) {
    if (id ? q.id !== id : !(process.argv.includes('--rate') && !g.right)) continue;
    const bad = ['facts', 'figures', 'lang', 'action'].filter((k) => g[k] === false).join('+') || 'ok';
    console.log(`\n[${q.id}] ${q.q}\n   ✗ ${bad}${g.lang ? '' : ' (' + g.saw + ')'}\n   ${String(a.text).replace(/\s+/g, ' ').slice(0, Number(process.env.WIDE || 420))}${(a.buttons || []).length ? '\n   boutons : ' + a.buttons.join(' · ').slice(0, 200) : ''}`);
  }
}
