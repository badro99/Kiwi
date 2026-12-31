/* Kiwi · le rappel WhatsApp sur la page « Crédit clients » / « Acomptes » de la caisse (assets/retail-balances.js).
 *
 * L'ancienne caisse d'épicerie l'avait ; la caisse du supermarché, que les vraies épiceries utilisent, ne
 * l'avait pas, et le site le promet « dans la langue du client » (31 déc. 2026). La langue choisie reste sur
 * la fiche du client : même choix au carnet du patron et sur les autres caisses. Rien ne part tout seul :
 * WhatsApp s'ouvre avec le texte, la personne appuie. */
import { reminderText, firstName, waNumber } from './statement.js?v=3';
import { langOf, saveLang, refreshLimits, tillIsReal } from './till-credit.js?v=38';

const LANGS = [['fr', 'Français'], ['darija', 'الدارجة'], ['ar', 'العربية'], ['en', 'English']];

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const number = (phone) => (window.KiwiPhone && window.KiwiPhone.whatsapp(phone)) || waNumber(phone);
const shopName = () => { try { return String((window.KiwiPlatform?.pairedVenue?.() || {}).name || window.KiwiConfig?.name || ''); } catch (_) { return ''; } };

/* La feuille arrive avant le bouton : rien ne s'affiche nu. Sans réseau ni cache, le bouton vient quand même. */
let sheet = null;
const styled = () => sheet || (sheet = new Promise((go) => {
  const l = el('link'); l.rel = 'stylesheet'; l.href = 'assets/credit-book/remind.css?v=2'; l.onload = l.onerror = go; document.head.appendChild(l); setTimeout(go, 1500);
}));

/* o : { merchant, customer, name, phone, money, note, tr } */
export async function mount(host, o) {
  if (!host || !number(o.phone)) return;
  await styled(); if (!host.isConnected) return;
  const tr = o.tr || ((s) => s), first = window.KiwiCaisseLang?.get?.();
  const lang = () => langOf(o.merchant, 'client', o.customer) || ({ ar: 'darija', en: 'en' })[first] || 'fr';
  const box = el('div', 'krb-remind'), open = el('button', 'krb-remind-open');
  open.type = 'button'; open.dataset.krbRemind = ''; open.setAttribute('aria-expanded', 'false');
  const mark = el('i'); mark.dataset.icon = 'chat'; open.append(mark, el('span', '', tr('Rappel WhatsApp')));
  box.appendChild(open); host.replaceChildren(box);
  if (tillIsReal()) refreshLimits(o.merchant);   // la langue notée ailleurs arrive avant qu'on appuie
  open.addEventListener('click', () => {
    const was = box.querySelector('.krb-remind-box');
    if (was) { was.remove(); open.setAttribute('aria-expanded', 'false'); return; }
    open.setAttribute('aria-expanded', 'true');
    const area = el('div', 'krb-remind-box'), langs = el('div', 'krb-remind-langs'), field = el('textarea'), go = el('button', 'krb-go', tr('Ouvrir WhatsApp'));
    langs.setAttribute('role', 'group'); langs.setAttribute('aria-label', tr('Langue du rappel'));
    field.setAttribute('aria-label', tr('Rappel WhatsApp')); go.type = 'button'; go.dataset.krbRemindGo = '';
    const write = () => {
      const l = lang();
      langs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.krbLang === l)));
      field.dir = l === 'ar' || l === 'darija' ? 'rtl' : 'ltr'; field.lang = l === 'darija' ? 'ar' : l;
      field.value = reminderText({ lang: l, name: firstName(o.name), shop: shopName(), money: o.money, note: o.note });
    };
    LANGS.forEach(([k, label]) => {
      const b = el('button', '', label); b.type = 'button'; b.dataset.krbLang = k; b.lang = k === 'darija' ? 'ar' : k;
      b.addEventListener('click', () => { saveLang(o.merchant, 'client', o.customer, k); write(); });
      langs.appendChild(b);
    });
    go.addEventListener('click', () => { try { window.open(`https://wa.me/${number(o.phone)}?text=${encodeURIComponent(field.value)}`, '_blank', 'noopener'); } catch (_) {} });
    area.append(langs, field, go); box.appendChild(area); write();
  });
}
export default { mount };
