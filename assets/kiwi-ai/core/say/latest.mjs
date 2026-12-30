/* Kiwi AI · « la dernière facture de Volailles Chaouia » : celle-là, pas le total de l'année ; « les 3 meilleurs clients » : trois, pas quatre. */
import { writer } from './writer.mjs';
export function latestWords(lang) {
  const u = writer(lang), n = u.n, m = u.m, L = lang === 'ar' || lang === 'dj' ? '، ' : ', ';
  const lastBill = (f) => {
    const x = (f.last_bills || []).slice(-1)[0], w = f.for; if (!x || !w) return ''; const d = u.d(x.date), p = x.note ? ` (${x.note})` : '';
    return { fr: `Votre dernière facture chez **${w}** : **${m(x.amount)}**${p}, le ${d}.`, en: `Your last bill from **${w}**: **${m(x.amount)}**${p}, on ${d}.`, ar: `آخر فاتورة من **${w}**: **${m(x.amount)}**${p}، بتاريخ ${d}.`, dj: `آخر فاتورة من عند **${w}**: **${m(x.amount)}**${p}، نهار ${d}.`, az: `Lekher fatora men 3end **${w}**: **${m(x.amount)}**${p}, nhar ${d}.` }[lang];
  };
  const top = (f, k) => {
    const B = (f.best || []).slice(0, k), c = B.length; if (c < 2) return ''; const all = B.map((x, i) => `${i + 1}. **${x.name}** (${m(x.spent)})`).join(L), P = f.period ? ` (${f.period})` : '';
    const t = { fr: `vos ${n(c)} meilleurs clients${P} : ${all}.`, en: `your ${n(c)} best customers${P}: ${all}.`, ar: `أفضل ${c === 2 ? 'زبونين' : `${n(c)} زبناء`} عندك${P}: ${all}.`, dj: `أحسن ${n(c)} د الكليان عندك${P}: ${all}.`, az: `a7sen ${n(c)} d les clients 3endek${P}: ${all}.` }[lang]; return t[0].toUpperCase() + t.slice(1);
  };
  return { expenses: { last_bill: lastBill }, customers: { top } };
}
