/* Scorecard « Fiscal invoice for stays » (2 Dec 2026). Under the dossier's
 * pre-invoice: « Factures du séjour ». Once every room has left and the
 * pre-invoice is saved, one gesture issues a numbered invoice per payer
 * (functions/api/hotel/_stay-invoice.js). Each invoice opens in the
 * invoicing register, which prints it and corrects it by credit note: an
 * issued invoice is never reopened here. */
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const RATES = [10, 20, 14, 7];
/* Its own words, English and Arabic: hotel-language.js is at its size pin. */
export const T = {
  "FACTURES DU SÉJOUR": { en: "STAY INVOICES", ar: "فواتير الإقامة" },
  "Une facture numérotée par payeur.": { en: "One numbered invoice per payer.", ar: "فاتورة مرقّمة لكل دافع." },
  "La préfacture enregistrée devient la facture : TVA par taux et taxe de séjour sur sa propre ligne. Une facture émise ne se modifie plus, elle se corrige par un avoir.": { en: "The saved pre-invoice becomes the invoice: VAT by rate and the tourist tax on its own line. An issued invoice can no longer change; it is corrected by a credit note.", ar: "تصبح الفاتورة الأولية المحفوظة هي الفاتورة: الضريبة على القيمة المضافة حسب السعر وضريبة الإقامة في سطرها الخاص. لا تُعدَّل الفاتورة بعد إصدارها، بل تُصحَّح بإشعار دائن." },
  "TVA hébergement": { en: "VAT on lodging", ar: "الضريبة على الإيواء" },
  "TVA consommations et suppléments": { en: "VAT on charges and extras", ar: "الضريبة على الاستهلاكات والإضافات" },
  "Taxe de séjour · MAD par personne et par nuit": { en: "Tourist tax · MAD per person per night", ar: "ضريبة الإقامة · درهم لكل شخص في الليلة" },
  "Émettre les factures · {n} payeur(s)": { en: "Issue the invoices · {n} payer(s)", ar: "إصدار الفواتير · {n} دافع" },
  "Enregistrez d’abord la préfacture, puis émettez les factures.": { en: "Save the pre-invoice first, then issue the invoices.", ar: "احفظ الفاتورة الأولية أولًا، ثم أصدر الفواتير." },
  "Facturable après le départ de toutes les chambres : {list}.": { en: "Can be invoiced once every room has left: {list}.", ar: "تُفوتر بعد مغادرة كل الغرف: {list}." },
  "Toutes les factures du séjour sont émises. Une correction passe par un avoir, depuis la facture.": { en: "Every invoice of this stay is issued. A correction goes through a credit note, from the invoice.", ar: "صدرت كل فواتير الإقامة. يتم أي تصحيح بإشعار دائن من الفاتورة." },
  "Ouvrir la facture": { en: "Open the invoice", ar: "فتح الفاتورة" },
  "Émise": { en: "Issued", ar: "صادرة" },
  "Annulée par avoir": { en: "Cancelled by credit note", ar: "ملغاة بإشعار دائن" },
  "Non émise": { en: "Not issued", ar: "غير صادرة" },
  "Émettre {n} facture(s) ?": { en: "Issue {n} invoice(s)?", ar: "إصدار {n} فاتورة؟" },
  "Chaque facture reçoit son numéro et ne se modifie plus. Une correction passe par un avoir.": { en: "Each invoice gets its number and can no longer change. A correction goes through a credit note.", ar: "تأخذ كل فاتورة رقمها ولا تُعدَّل بعد ذلك. يتم أي تصحيح بإشعار دائن." },
  "Émettre": { en: "Issue", ar: "إصدار" },
  "Factures émises": { en: "Invoices issued", ar: "صدرت الفواتير" },
  "Non émise pour {name} : {reason}": { en: "Not issued for {name}: {reason}", ar: "لم تصدر لـ {name}: {reason}" },
  "l’ICE du compte est invalide, corrigez-le dans le répertoire puis enregistrez de nouveau la préfacture": { en: "the account's ICE is invalid; correct it in the directory, then save the pre-invoice again", ar: "رقم ICE للحساب غير صالح، صحّحه في الدليل ثم احفظ الفاتورة الأولية من جديد" },
  "réessayez": { en: "try again", ar: "أعد المحاولة" },
  "Le dossier a changé depuis la préfacture. Enregistrez-la de nouveau.": { en: "The file changed since the pre-invoice. Save it again.", ar: "تغيّر الملف منذ الفاتورة الأولية. احفظها من جديد." },
  "Taxe de séjour invalide.": { en: "Invalid tourist tax.", ar: "ضريبة إقامة غير صالحة." },
  "Émission refusée. Aucune facture n’a été créée.": { en: "Issue refused. No invoice was created.", ar: "رُفض الإصدار. لم تُنشأ أي فاتورة." },
  "Le registre des factures n’est pas disponible sur cet écran.": { en: "The invoice register is not available on this screen.", ar: "سجل الفواتير غير متاح في هذه الشاشة." },
};
const words = (hx, lang) => (fr, vars) => hx((lang && lang() !== 'fr' && T[fr] && T[fr][lang()]) || fr, vars);
const LEFT = ['completed', 'no_show', 'cancelled'];

/* The live invoice of each payer: issued and not cancelled by a credit note. */
export function liveInvoices(invoices) {
  return (invoices || []).filter(i => i && i.number && i.status !== 'cancelled' && i.status !== 'draft');
}
export function payersToInvoice(data) {
  const draft = data?.saved?.draft, live = new Set(liveInvoices(data?.invoices).map(i => i.payer));
  return (draft?.payers || []).filter(p => p.amountCents > 0 && !live.has(p.id));
}

export function panelHtml({ data, tx: hx, lang, money }) {
  const tx = words(hx, lang);
  const invoices = data?.invoices || [], names = new Map((data?.source?.payers || []).map(p => [p.id, p.name]));
  const todo = payersToInvoice(data), open = (data?.source?.rooms || []).filter(r => !LEFT.includes(r.status));
  const s = data?.invoiceSettings || { stayVat: 10, serviceVat: 10, touristTaxCents: 0 };
  const status = i => i.status === 'cancelled' ? tx('Annulée par avoir') : i.number ? tx('Émise') : tx('Non émise');
  const list = invoices.length ? `<div class="hx-dossier-rooms">${invoices.map(i => `<article${i.status === 'cancelled' ? ' style="opacity:.55"' : ''}><b dir="ltr">${esc(i.number || '')}</b><span>${esc(names.get(i.payer) || i.payer)} · <bdi dir="ltr">${money(i.ttcCents)} MAD</bdi> · ${esc(status(i))}</span>${i.number ? `<button type="button" class="hx-btn ghost" data-hx-invoice-open="${esc(i.id)}">${tx('Ouvrir la facture')}</button>` : ''}</article>`).join('')}</div>` : '';
  let action;
  if (!data?.saved || data.stale) action = `<p class="hx-billing-notice">${tx('Enregistrez d’abord la préfacture, puis émettez les factures.')}</p>`;
  else if (!todo.length) action = `<p class="hx-billing-notice">${tx('Toutes les factures du séjour sont émises. Une correction passe par un avoir, depuis la facture.')}</p>`;
  else if (open.length) action = `<p class="hx-billing-notice">${tx('Facturable après le départ de toutes les chambres : {list}.', { list: esc(open.map(r => r.code || r.id).join(', ')) })}</p>`;
  else {
    const rate = (name, v) => `<select name="${name}">${RATES.map(r => `<option value="${r}"${r === v ? ' selected' : ''}>${r} %</option>`).join('')}</select>`;
    action = `<form data-hx-invoice-form class="hx-room-form hx-type-form">
      <label><span>${tx('TVA hébergement')}</span>${rate('stayVat', s.stayVat)}</label>
      <label><span>${tx('TVA consommations et suppléments')}</span>${rate('serviceVat', s.serviceVat)}</label>
      <label><span>${tx('Taxe de séjour · MAD par personne et par nuit')}</span><input name="touristTax" inputmode="decimal" dir="ltr" value="${(Number(s.touristTaxCents || 0) / 100).toFixed(2)}"></label>
      <p role="status" data-hx-invoice-error></p>
      <div class="hx-room-form-actions"><button data-activation=write type="submit" class="hx-btn atlas" data-hx-invoice-issue>${tx('Émettre les factures · {n} payeur(s)', { n: todo.length })}</button></div></form>`;
  }
  return `<section class="hx-billing" data-hx-stay-invoices><header class="hx-commercial-hero"><div><span class="hx-commercial-eyebrow">${tx('FACTURES DU SÉJOUR')}</span><h2>${tx('Une facture numérotée par payeur.')}</h2><p>${tx('La préfacture enregistrée devient la facture : TVA par taux et taxe de séjour sur sa propre ligne. Une facture émise ne se modifie plus, elle se corrige par un avoir.')}</p></div><div style="display:grid;gap:6px"><small>${tx('Factures émises')}</small><strong dir="ltr" style="font-size:28px;font-weight:600">${liveInvoices(invoices).length} / ${(data?.saved?.draft?.payers || []).filter(p => p.amountCents > 0).length || liveInvoices(invoices).length}</strong></div></header>${list}${action}</section>`;
}

function confirmSheet(kit, title, desc, label) {
  return new Promise(resolve => {
    const modal = kit.modal({ title, desc, body: `<form class="hx-room-form hx-proof-form"><div class="hx-proof-actions"><button type="submit" class="hx-btn atlas">${esc(label)}</button></div></form>` });
    let done = false;
    const finish = v => { if (done) return; done = true; observer.disconnect(); modal.close(); resolve(v); };
    const observer = new MutationObserver(() => { if (!modal.el.classList.contains('in') || !modal.el.isConnected) finish(false); });
    observer.observe(modal.el, { attributes: true, attributeFilter: ['class', 'style'] });
    modal.el.querySelector('form').onsubmit = e => { e.preventDefault(); finish(true); };
  });
}

function issueError(tx, code) {
  if (code === 'invoice-needs-saved-draft' || code === 'draft-stale') return tx('Le dossier a changé depuis la préfacture. Enregistrez-la de nouveau.');
  if (code === 'invoice-tourist-tax-invalid') return tx('Taxe de séjour invalide.');
  if (code === 'invoice-rooms-open') return tx('Facturable après le départ de toutes les chambres : {list}.', { list: '' });
  return tx('Émission refusée. Aucune facture n’a été créée.');
}

export function wirePanel({ host, data, kit, tx: hx, lang, merchant, dossierId, request, reopen, isCurrent = () => true }) {
  const tx = words(hx, lang);
  host.querySelectorAll('[data-hx-invoice-open]').forEach(b => {
    b.onclick = () => {
      if (window.KiwiInvoicing?.open) window.KiwiInvoicing.open(b.dataset.hxInvoiceOpen);
      else kit.toast?.(tx('Le registre des factures n’est pas disponible sur cet écran.'), { type: 'warn' });
    };
  });
  const form = host.querySelector('[data-hx-invoice-form]');
  if (!form) return;
  const say = msg => { const el = form.querySelector('[data-hx-invoice-error]'); if (el) el.textContent = msg; };
  form.onsubmit = async e => {
    e.preventDefault(); if (form.__saving) return;
    const raw = String(form.elements.touristTax.value || '0').trim().replace(',', '.');
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(raw) || Number(raw) > 200) { say(tx('Taxe de séjour invalide.')); return; }
    const todo = payersToInvoice(data);
    if (!await confirmSheet(kit, tx('Émettre {n} facture(s) ?', { n: todo.length }), tx('Chaque facture reçoit son numéro et ne se modifie plus. Une correction passe par un avoir.'), tx('Émettre')) || !isCurrent()) return;
    form.__saving = true; say(tx('Enregistrement serveur…'));
    try {
      const res = await request('/api/hotel/billing-draft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        action: 'issue-invoices', merchant, dossierId, rev: data.rev, payers: todo.map(p => p.id),
        settings: { stayVat: Number(form.elements.stayVat.value), serviceVat: Number(form.elements.serviceVat.value), touristTaxCents: Math.round(Number(raw) * 100) } }) });
      const body = await res.json().catch(() => ({}));
      if (!isCurrent()) return;
      if (!res.ok) { say(issueError(tx, body.error)); return; }
      const names = new Map((data.source?.payers || []).map(p => [p.id, p.name]));
      const done = (body.invoices || []).filter(i => i.number), failed = (body.invoices || []).filter(i => i.error);
      const desc = done.map(i => i.number + ' · ' + (names.get(i.payer) || '')).concat(failed.map(i => tx('Non émise pour {name} : {reason}', { name: names.get(i.payer) || i.payer,
        reason: i.error === 'invalid-ice' ? tx('l’ICE du compte est invalide, corrigez-le dans le répertoire puis enregistrez de nouveau la préfacture') : tx('réessayez') }))).join(' · ');
      kit.toast?.(tx('Factures émises'), { type: failed.length ? 'warn' : 'success', desc });
      reopen();
    } catch (_) { say(tx('Réponse non reçue. Réessayez sans modifier les champs pour conserver la même référence.')); }
    finally { form.__saving = false; }
  };
}

/* The dossier's one call, after the pre-invoice and the agency block. */
export function mountPanel(o) {
  const box = document.createElement('div');
  box.innerHTML = panelHtml(o); o.host.appendChild(box);
  wirePanel({ ...o, host: box });
}
