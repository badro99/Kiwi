/* Hôtel · la carte « Taxe de séjour » de la page Réception (vrai hôtel).
 *
 * Le taux de l'hôtel, par personne et par nuit, et, s'il le veut, un taux par
 * catégorie de chambre : un seul réglage, que la caisse, les factures du
 * séjour et le relevé lisent (functions/api/hotel/tourist-tax.js). Les
 * exonérés se notent sur la réservation. Le relevé du mois est le relevé
 * interne de Kiwi (une ligne par séjour, nuitées taxées et montant) pour
 * préparer la déclaration : il ne remplace pas le formulaire de la commune.
 *
 * Réservé au propriétaire (et à l'opérateur) : sans droit de lire le relevé,
 * la carte ne s'affiche pas. tools/hotel-tourist-tax-test.mjs */

const T = {
  'Taxe de séjour': ['Tourist tax', 'ضريبة الإقامة'],
  '{amount} par personne et par nuit': ['{amount} per person per night', '{amount} لكل شخص في الليلة'],
  'Aucun taux enregistré : la caisse et les factures ne comptent pas de taxe.': ['No rate saved: the till and the invoices charge no tax.', 'لا يوجد سعر محفوظ: الصندوق والفواتير لا تحسب أي ضريبة.'],
  'Un seul réglage pour la caisse, les factures du séjour et le relevé. Les exonérés se notent sur la réservation.': ['One setting for the till, the stay invoices and the statement. Exempt guests are noted on the booking.', 'إعداد واحد للصندوق وفواتير الإقامة والكشف. يُسجَّل المعفيون في الحجز.'],
  'Taux de l’hôtel (MAD)': ['Hotel rate (MAD)', 'سعر الفندق (درهم)'],
  '{type} (MAD, vide = taux de l’hôtel)': ['{type} (MAD, empty = hotel rate)', '{type} (درهم، فارغ = سعر الفندق)'],
  'Enregistrer le taux': ['Save the rate', 'حفظ السعر'],
  'Taux enregistré': ['Rate saved', 'تم حفظ السعر'],
  'Taux non enregistré. Vérifiez le montant et la connexion.': ['Rate not saved. Check the amount and the connection.', 'لم يُحفظ السعر. تحقق من المبلغ والاتصال.'],
  'Relevé du mois': ['Monthly statement', 'كشف الشهر'],
  'Télécharger le relevé (CSV)': ['Download the statement (CSV)', 'تحميل الكشف (CSV)'],
  '{n} nuitées taxées · {amount}': ['{n} taxed person-nights · {amount}', '{n} ليلة خاضعة للضريبة · {amount}'],
  'Relevé indisponible pour le moment.': ['Statement unavailable right now.', 'الكشف غير متاح حالياً.'],
  'Relevé interne de Kiwi pour préparer la déclaration à la commune. Il ne remplace pas son formulaire.': ['Kiwi’s internal statement to prepare the declaration to the municipality. It does not replace its form.', 'كشف داخلي من Kiwi لتحضير التصريح للجماعة. لا يعوّض استمارتها.'],
};
const lang = () => { const l = globalThis.window?.KiwiI18n?.getLang?.() || 'fr'; return l === 'en' || l === 'ar' ? l : 'fr'; };
export function tr(fr, vars) {
  const l = lang(), row = T[fr];
  let s = l === 'fr' || !row ? fr : row[l === 'en' ? 0 : 1];
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] == null ? m : String(vars[k])));
  return s;
}
export const WORDS = T;
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const money = (cents) => (Math.round(Number(cents) || 0) / 100).toLocaleString(lang() === 'ar' ? 'ar-MA-u-nu-latn' : lang() === 'en' ? 'en-GB' : 'fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' MAD';
/* « 25 », « 25,5 », « 25.50 » → centimes ; vide → null ; illisible ou négatif → NaN. */
export function centsOf(text) {
  const t = String(text == null ? '' : text).trim().replace(/\s/g, '').replace(',', '.');
  if (!t) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return NaN;
  return Math.round(Number(t) * 100);
}
export const previousMonth = (now) => { const d = new Date(now); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };

const CSS = '.hx-tax{display:grid;gap:10px}.hx-tax-title{margin:0;font-size:18px;font-weight:600;line-height:1.3}'
  + '.hx-tax-sub{font-size:13px;line-height:1.5;color:var(--ink-2,#3d4541)}.hx-tax-sub b{font-weight:600;color:var(--ink,#0A0F0D)}'
  + '.hx-tax-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px}'
  + '.hx-tax-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.hx-tax-row input[type=month]{font:inherit;padding:8px 10px;border-radius:10px;border:1px solid var(--line,rgba(10,15,13,.14));background:transparent;color:inherit}'
  + '.hx-tax>.hx-btn{justify-self:start}';
function styleOnce() {
  if (typeof document === 'undefined' || document.getElementById('hx-tax-css')) return;
  const st = document.createElement('style'); st.id = 'hx-tax-css'; st.textContent = CSS; document.head.appendChild(st);
}

/* La page se redessine : la carte est remontée avec ce qui a été lu et tapé. */
const memo = { key: '', data: null, month: '', typed: {}, summary: null, denied: false };
export function mount(host, deps = {}) {
  if (!host || host.__kiwiTax) return host && host.__kiwiTax;
  styleOnce();
  const w = globalThis.window || {};
  const slug = deps.slug || (w.KiwiCloudDoc && w.KiwiCloudDoc.currentSlug && w.KiwiCloudDoc.currentSlug()) || '';
  if (memo.key !== slug) { memo.key = slug; memo.data = null; memo.month = ''; memo.typed = {}; memo.summary = null; memo.denied = false; }
  /* Refusée une fois (pas le propriétaire) : plus de requête à chaque redessin de la page. */
  if (memo.denied) { host.remove?.(); return null; }
  const f = deps.fetch || ((...a) => fetch(...a));
  const toast = deps.toast || ((m, o) => { try { w.Kiwi && w.Kiwi.toast && w.Kiwi.toast(m, o); } catch (_) {} });
  const month = () => memo.month || (memo.month = previousMonth(deps.now ? deps.now() : Date.now()));
  const base = '/api/hotel/tourist-tax?merchant=' + encodeURIComponent(slug);
  let busy = false;
  const typed = (k, fallback) => (memo.typed[k] != null ? memo.typed[k] : fallback);
  const asText = (c) => (c == null ? '' : String(c / 100).replace('.', ','));

  function paint() {
    const d = memo.data;
    if (!d) { host.innerHTML = ''; return; }
    const rates = d.rates || { defaultCents: 0, byType: {} };
    const sum = memo.summary;
    host.innerHTML = `<div class="block hx-tax" data-hxt>
      <span class="hx-kicker">${esc(tr('Taxe de séjour'))}</span>
      <h3 class="hx-tax-title" data-hxt-title>${rates.defaultCents > 0 || Object.keys(rates.byType).length ? esc(tr('{amount} par personne et par nuit', { amount: money(rates.defaultCents) })) : esc(tr('Aucun taux enregistré : la caisse et les factures ne comptent pas de taxe.'))}</h3>
      <div class="hx-tax-sub">${esc(tr('Un seul réglage pour la caisse, les factures du séjour et le relevé. Les exonérés se notent sur la réservation.'))}</div>
      <div class="hx-room-form hx-tax-form">
        <label><span>${esc(tr('Taux de l’hôtel (MAD)'))}</span><input data-hxt-default inputmode="decimal" dir="ltr" autocomplete="off" value="${esc(typed('default', asText(rates.defaultCents)))}"></label>
        ${(d.types || []).map((t) => `<label><span>${esc(tr('{type} (MAD, vide = taux de l’hôtel)', { type: t.name }))}</span><input data-hxt-type="${esc(t.id)}" inputmode="decimal" dir="ltr" autocomplete="off" value="${esc(typed('type:' + t.id, asText(rates.byType[t.id])))}"></label>`).join('')}
      </div>
      <button type="button" class="hx-btn atlas" data-hxt-save${busy ? ' disabled' : ''}>${esc(tr('Enregistrer le taux'))}</button>
      <span class="hx-kicker">${esc(tr('Relevé du mois'))}</span>
      <div class="hx-tax-row">
        <input type="month" data-hxt-month value="${esc(month())}" aria-label="${esc(tr('Relevé du mois'))}">
        <a class="hx-btn ghost" data-hxt-csv href="${esc(base + '&month=' + month() + '&format=csv')}" download>${esc(tr('Télécharger le relevé (CSV)'))}</a>
      </div>
      <div class="hx-tax-sub" data-hxt-sum>${sum ? (sum.error ? esc(tr('Relevé indisponible pour le moment.')) : `<b>${esc(tr('{n} nuitées taxées · {amount}', { n: sum.personNights, amount: money(sum.cents) }))}</b>`) : ''}</div>
      <div class="hx-tax-sub">${esc(tr('Relevé interne de Kiwi pour préparer la déclaration à la commune. Il ne remplace pas son formulaire.'))}</div>
    </div>`;
    host.querySelectorAll('[data-hxt-default],[data-hxt-type]').forEach((el) => el.addEventListener('input', () => {
      memo.typed[el.hasAttribute('data-hxt-default') ? 'default' : 'type:' + el.getAttribute('data-hxt-type')] = el.value;
    }));
    host.querySelector('[data-hxt-save]').addEventListener('click', save);
    host.querySelector('[data-hxt-month]').addEventListener('change', (e) => { if (/^\d{4}-\d{2}$/.test(e.target.value)) { memo.month = e.target.value; memo.summary = null; paint(); summary(); } });
  }
  async function summary() {
    const m = month();
    try {
      const r = await f(base + '&month=' + m, { credentials: 'same-origin', cache: 'no-store' });
      const b = await r.json().catch(() => ({}));
      if (m !== month()) return;
      memo.summary = r.ok && b.statement ? { personNights: b.statement.personNights, cents: b.statement.cents } : { error: true };
    } catch (_) { memo.summary = { error: true }; }
    const el = host.querySelector('[data-hxt-sum]');
    if (el) el.innerHTML = memo.summary.error ? esc(tr('Relevé indisponible pour le moment.')) : `<b>${esc(tr('{n} nuitées taxées · {amount}', { n: memo.summary.personNights, amount: money(memo.summary.cents) }))}</b>`;
  }
  async function save() {
    if (busy) return;
    const def = centsOf(typed('default', asText(memo.data.rates.defaultCents)));
    const byType = {}; let bad = !(def === null || Number.isFinite(def));
    for (const t of memo.data.types || []) {
      const c = centsOf(typed('type:' + t.id, asText(memo.data.rates.byType[t.id])));
      if (c === null) continue;
      if (!Number.isFinite(c)) bad = true; else byType[t.id] = c;
    }
    if (bad) { toast(tr('Taux non enregistré. Vérifiez le montant et la connexion.'), { type: 'error' }); return; }
    busy = true; paint();
    try {
      const r = await f('/api/hotel/tourist-tax', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'rates', merchant: slug, defaultCents: def || 0, byType }) });
      const b = await r.json().catch(() => ({}));
      if (!r.ok || !b.rates) throw new Error(b.error || 'http-' + r.status);
      memo.data = { ...memo.data, rates: b.rates }; memo.typed = {};
      toast(tr('Taux enregistré'), { type: 'success' });
      summary();
    } catch (_) { toast(tr('Taux non enregistré. Vérifiez le montant et la connexion.'), { type: 'error' }); }
    busy = false; paint();
  }
  async function load() {
    try {
      /* Le relevé d'abord : s'il est refusé (pas le propriétaire), la carte ne s'affiche pas. */
      const probe = await f(base + '&month=' + month(), { credentials: 'same-origin', cache: 'no-store' });
      if (!probe.ok) { memo.denied = true; host.remove?.(); return; }
      const sb = await probe.json().catch(() => ({}));
      memo.summary = sb.statement ? { personNights: sb.statement.personNights, cents: sb.statement.cents } : { error: true };
      const r = await f(base, { credentials: 'same-origin', cache: 'no-store' });
      const b = await r.json().catch(() => ({}));
      if (!r.ok || !b.rates) { memo.denied = true; host.remove?.(); return; }
      memo.data = { rates: b.rates, types: Array.isArray(b.types) ? b.types : [] };
      paint();
    } catch (_) { host.remove?.(); }
  }
  host.__kiwiTax = { paint, reload: load };
  if (memo.data) { paint(); } else load();
  return host.__kiwiTax;
}
