/* Kiwi Facturation · export XML UBL 2.1 et note « facture électronique au Maroc ».
 *
 * Chargé à la demande par assets/invoicing.js (une ligne : `ubl(what)`), qui
 * l'appelle à chaque changement de vue et à chaque clic sur un bouton d'ici.
 * Le module ne lit aucune variable globale : tout ce qu'il touche lui est passé.
 *
 *   view:list    pose « Export XML (UBL) » et la note DGI dans la barre du registre
 *   view:detail  pose « XML UBL » sur une facture ou un avoir émis
 *   ubl-doc      télécharge le document ouvert
 *   ubl-period   demande une période, télécharge le zip
 *   ubl-info     ouvre la note sur la facture électronique au Maroc
 *
 * Sur un compte réel, le XML vient du serveur (GET /api/invoices?format=ubl) :
 * il est construit depuis la pièce figée à l'émission, jamais depuis l'écran.
 * En démonstration, le même module (ubl.mjs) le construit ici, sur le document
 * de démonstration ; l'export d'une période reste réservé au compte réel.
 *
 * La note dit ce qui est publié et ce qui ne l'est pas, avec ses sources. Elle
 * n'annonce ni date d'obligation ni amende : aucun texte publié n'en fixe au
 * jour de sa vérification (VERIFIED). À relire avant de changer cette date. */
import { ublDocument, ublFileName, saleInvoiceDoc } from './ubl.mjs?v=3';

const VERIFIED = '2026-12-05';
const SOURCES = {
  cgi: 'https://www.finances.gov.ma/Publication/dgi/2025/CGI-2026-FR.pdf',
  dgi: 'https://www.tax.gov.ma',
  billx: 'https://billx.io/fr/blog/facturation-electronique-maroc-2026',
  le360: 'https://fr.le360.ma/economie/facturation-electronique-le-detail-du-calendrier-de-mise-en-place_2EQSNG2DTVB6PGBBHQ6OCFT6CY/',
  ubl: 'https://docs.oasis-open.org/ubl/UBL-2.1.html',
};

const L = {
  fr: {
    doc: 'XML UBL', period: 'Export XML (UBL)', info: 'Facture électronique : où en est le Maroc ?',
    periodTitle: 'Exporter une période en XML UBL 2.1',
    periodBody: 'Un fichier XML par facture et par avoir émis, réunis dans un zip, avec une note de lecture. Les brouillons et les devis ne sont pas exportés.',
    from: 'Du', to: 'Au', download: 'Télécharger', badPeriod: 'Choisissez une date de début et une date de fin dans l’ordre.',
    demoPeriod: 'Sur un compte réel, cet export télécharge le zip de la période. En démonstration, ouvrez une facture émise et utilisez « XML UBL ».',
    ready: 'Fichier XML prêt', zipReady: 'Export de la période prêt', failed: 'Export impossible pour le moment.',
    close: 'Fermer', verified: 'Vérifié le 5 décembre 2026.',
    sections: [
      ['Ce que la loi prévoit', 'L’article 145-IX du Code général des impôts, introduit par la loi de finances 2018, prévoit que les contribuables soumis à l’IS, à l’IR selon le résultat net réel ou simplifié, et à la TVA utilisent un système de facturation conforme à des critères techniques fixés par l’administration. Les modalités d’application, secteur par secteur, sont renvoyées à un texte réglementaire.'],
      ['Ce que la DGI n’a pas encore publié', 'À la date de vérification, nous n’avons trouvé aucun texte d’application publié : pas de format de fichier, pas de plateforme de dépôt, pas de seuil, pas de calendrier officiel. Consultez tax.gov.ma pour la situation du jour.'],
      ['Ce que rapporte la presse', 'Un déploiement par étapes est évoqué : d’abord environ 1 655 grandes entreprises (plus de 200 millions de dirhams de chiffre d’affaires), puis les PME et ETI en 2027 et 2028, et les très petites entreprises après 2028. Ce calendrier vient d’articles de presse, pas d’un texte publié.'],
      ['Une date ou une amende vous est annoncée ?', 'Demandez le texte publié qui la fixe. Tant qu’il n’existe pas, aucun logiciel ne peut se dire « conforme DGI » pour la facture électronique, Kiwi compris.'],
      ['Ce que Kiwi fait déjà', 'Numéros attribués par le serveur à l’émission, sans trou ni doublon. ICE vérifié par sa clé de contrôle, IF, RC et patente sur la facture. Avoir toujours lié à la facture d’origine. TVA par taux. Export XML UBL 2.1 (norme ISO/IEC 19845), par facture ou par période, lisible par un logiciel comptable ou un prestataire. Cet export n’est pas un dépôt auprès de la DGI.'],
      ['Et ensuite', 'Quand la DGI publiera son format et sa plateforme, Kiwi s’alignera sur ce qui est publié. Vos factures émises restent dans Kiwi, numérotées et complètes, prêtes à être reprises.'],
    ],
    sourcesTitle: 'Sources',
    sources: [['cgi', 'Code général des impôts 2026, article 145 (DGI)'], ['dgi', 'Portail de la DGI, tax.gov.ma'], ['billx', 'BILLX, 19 novembre 2026 : état des textes publiés'], ['le360', 'Le360, 3 juin 2026, reprenant Challenge : calendrier évoqué'], ['ubl', 'OASIS, UBL 2.1']],
  },
  en: {
    doc: 'UBL XML', period: 'XML export (UBL)', info: 'E-invoicing in Morocco: where things stand',
    periodTitle: 'Export a period as UBL 2.1 XML',
    periodBody: 'One XML file per issued invoice and credit note, bundled in a zip with a short readme. Drafts and quotes are not exported.',
    from: 'From', to: 'To', download: 'Download', badPeriod: 'Pick a start date and an end date, in that order.',
    demoPeriod: 'On a live account this downloads the period as a zip. In the demo, open an issued invoice and use “UBL XML”.',
    ready: 'XML file ready', zipReady: 'Period export ready', failed: 'Export unavailable right now.',
    close: 'Close', verified: 'Checked on 5 December 2026.',
    sections: [
      ['What the law says', 'Article 145-IX of the General Tax Code, added by the 2018 finance law, provides that taxpayers subject to corporate tax, to income tax on actual or simplified net profit, and to VAT use an invoicing system that meets technical criteria set by the tax administration. How and when it applies, sector by sector, is left to a regulation.'],
      ['What the DGI has not published yet', 'As of the date checked, we found no published implementing text: no file format, no filing platform, no threshold and no official timetable. Check tax.gov.ma for the current position.'],
      ['What the press reports', 'A phased roll-out has been reported: about 1,655 large companies first (revenue above 200 million dirhams), then SMEs and mid-sized companies in 2027 and 2028, and very small businesses after 2028. This timetable comes from press articles, not from a published text.'],
      ['Someone quoted you a deadline or a fine?', 'Ask for the published text that sets it. Until one exists, no software can call itself “DGI compliant” for e-invoicing, Kiwi included.'],
      ['What Kiwi already does', 'Numbers assigned by the server at issue, with no gaps and no duplicates. ICE checked against its check digits, plus IF, RC and patente on the invoice. Every credit note linked to its original invoice. VAT by rate. UBL 2.1 XML export (ISO/IEC 19845), per invoice or per period, readable by accounting software or a service provider. This export is not a filing with the DGI.'],
      ['What comes next', 'When the DGI publishes its format and platform, Kiwi will follow what is published. Your issued invoices stay in Kiwi, numbered and complete, ready to be carried over.'],
    ],
    sourcesTitle: 'Sources',
    sources: [['cgi', 'General Tax Code 2026, article 145 (DGI, French)'], ['dgi', 'DGI portal, tax.gov.ma'], ['billx', 'BILLX, 19 November 2026: status of published texts (French)'], ['le360', 'Le360, 3 June 2026, citing Challenge: reported timetable (French)'], ['ubl', 'OASIS, UBL 2.1']],
  },
  ar: {
    doc: 'XML ‏UBL', period: 'تصدير XML ‏(UBL)', info: 'الفاتورة الإلكترونية في المغرب: أين وصل الأمر؟',
    periodTitle: 'تصدير فترة بصيغة XML ‏UBL 2.1',
    periodBody: 'ملف XML لكل فاتورة ولكل فاتورة دائنة صادرة، مجموعة في ملف zip مع ورقة توضيحية. المسودات وعروض الأسعار لا تُصدَّر.',
    from: 'من', to: 'إلى', download: 'تحميل', badPeriod: 'اختر تاريخ البداية ثم تاريخ النهاية بالترتيب.',
    demoPeriod: 'في الحساب الفعلي يُحمَّل ملف zip للفترة. في النسخة التجريبية، افتح فاتورة صادرة واستعمل «XML ‏UBL».',
    ready: 'ملف XML جاهز', zipReady: 'تصدير الفترة جاهز', failed: 'التصدير غير متاح الآن.',
    close: 'إغلاق', verified: 'تم التحقق في 5 دجنبر 2026.',
    sections: [
      ['ماذا يقول القانون', 'تنص المادة 145-IX من المدونة العامة للضرائب، المضافة بقانون المالية لسنة 2018، على أن الملزمين الخاضعين للضريبة على الشركات، وللضريبة على الدخل حسب نظام النتيجة الصافية الحقيقية أو المبسطة، وللضريبة على القيمة المضافة، يستعملون نظام فوترة يستوفي معايير تقنية تحددها الإدارة. أما كيفيات التطبيق، قطاعاً بعد قطاع، فمتروكة لنص تنظيمي.'],
      ['ما لم تنشره المديرية العامة للضرائب بعد', 'إلى تاريخ التحقق، لم نجد أي نص تطبيقي منشور: لا صيغة ملف، ولا منصة إيداع، ولا عتبة، ولا جدول زمني رسمي. راجعوا tax.gov.ma لمعرفة الوضع الحالي.'],
      ['ما تتداوله الصحافة', 'يجري الحديث عن تطبيق على مراحل: أولاً نحو 1655 مقاولة كبرى (رقم معاملات يفوق 200 مليون درهم)، ثم المقاولات الصغرى والمتوسطة في 2027 و2028، ثم المقاولات الصغيرة جداً بعد 2028. هذا الجدول مصدره مقالات صحفية، وليس نصاً منشوراً.'],
      ['قيل لكم إن هناك أجلاً أو غرامة؟', 'اطلبوا النص المنشور الذي يحددها. ما دام غير موجود، لا يمكن لأي برنامج أن يقول إنه «مطابق لمتطلبات المديرية» في الفاتورة الإلكترونية، بما في ذلك Kiwi.'],
      ['ما يقوم به Kiwi اليوم', 'أرقام يمنحها الخادم عند الإصدار، بلا انقطاع ولا تكرار. التعريف الموحد للمقاولة ICE مُتحقَّق منه بمفتاح المراقبة، مع التعريف الضريبي والسجل التجاري والضريبة المهنية على الفاتورة. كل فاتورة دائنة مرتبطة بفاتورتها الأصلية. الضريبة على القيمة المضافة حسب كل سعر. تصدير XML ‏UBL 2.1 (المعيار ISO/IEC 19845)، لكل فاتورة أو لفترة كاملة، يقرؤه برنامج المحاسبة أو مقدم الخدمة. هذا التصدير ليس إيداعاً لدى المديرية.'],
      ['وماذا بعد', 'حين تنشر المديرية صيغتها ومنصتها، سيلتزم Kiwi بما يُنشر. فواتيركم الصادرة تبقى في Kiwi، مرقمة وكاملة، جاهزة للنقل.'],
    ],
    sourcesTitle: 'المصادر',
    sources: [['cgi', 'المدونة العامة للضرائب 2026، المادة 145 (بالفرنسية)'], ['dgi', 'بوابة المديرية العامة للضرائب، tax.gov.ma'], ['billx', 'BILLX، 19 نونبر 2026: وضع النصوص المنشورة (بالفرنسية)'], ['le360', 'Le360، 3 يونيو 2026، نقلاً عن Challenge: الجدول المتداول (بالفرنسية)'], ['ubl', 'OASIS، UBL 2.1']],
  },
};

const pick = (lang) => L[String(lang || 'fr').slice(0, 2)] || L.fr;

const CSS = `.inv-ubl-info{max-width:640px;max-height:min(80vh,760px);overflow:auto}.inv-ubl-info:focus{outline:none}
.inv-ubl-info h5{margin:18px 0 6px;font-size:14px;font-weight:600;color:var(--ink,#0A0F0D)}
.inv-ubl-info p{margin:0;line-height:1.55;font-size:14px}
.inv-ubl-info ul{margin:6px 0 0;padding-inline-start:18px;line-height:1.6;font-size:13px}
.inv-ubl-info a{color:var(--atlas,#0B6E4F)}
.inv-ubl-info .inv-ubl-verified{margin-top:14px;font-size:12px;opacity:.7}`;

function ensureStyle(doc) {
  if (doc.getElementById('inv-ubl-style')) return;
  const s = doc.createElement('style');
  s.id = 'inv-ubl-style';
  s.textContent = CSS;
  doc.head.appendChild(s);
}

function button(name, label, icon, esc) {
  return `<button class="inv-btn" type="button" data-inv-act="${name}">${icon || ''}${esc(label)}</button>`;
}

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function nameFrom(res, fallback) {
  const m = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') || '');
  return m ? m[1] : fallback;
}

async function fetchFile(params, merchant, t) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 30000);
  try {
    const res = await fetch('/api/invoices?' + new URLSearchParams(Object.assign({ merchant, format: 'ubl' }, params)).toString(),
      { credentials: 'same-origin', signal: ctl.signal });
    if (!res.ok) {
      let message = '';
      try { message = (await res.json()).message || ''; } catch (_) {}
      const e = new Error(message || t.failed); e.__text = true; throw e;
    }
    return { blob: await res.blob(), name: nameFrom(res, 'kiwi-ubl') };
  } catch (err) {
    if (err && err.__text) throw err;
    const e = new Error(t.failed); e.__text = true; throw e;
  } finally { clearTimeout(timer); }
}

function previousMonth(today) {
  const [y, m] = String(today).split('-').map(Number);
  const first = new Date(Date.UTC(m === 1 ? y - 1 : y, m === 1 ? 11 : m - 2, 1));
  const last = new Date(Date.UTC(y, m - 1, 0));
  return [first.toISOString().slice(0, 10), last.toISOString().slice(0, 10)];
}

function infoHtml(t, esc) {
  const sections = t.sections.map(([h, p]) => `<h5>${esc(h)}</h5><p>${esc(p)}</p>`).join('');
  const sources = t.sources.map(([key, label]) => `<li><a href="${esc(SOURCES[key])}" target="_blank" rel="noopener noreferrer">${esc(label)}</a></li>`).join('');
  return `<div class="inv-sheet inv-ubl-info" role="dialog" aria-modal="true" aria-labelledby="inv-ubl-title" tabindex="-1">
    <h4 class="inv-sheet-title" id="inv-ubl-title">${esc(t.info)}</h4>
    ${sections}
    <h5>${esc(t.sourcesTitle)}</h5><ul>${sources}</ul>
    <p class="inv-ubl-verified" data-verified="${VERIFIED}">${esc(t.verified)}</p>
    <div class="inv-sheet-actions"><button class="inv-btn primary" type="button" data-ubl-close>${esc(t.close)}</button></div>
  </div>`;
}

function openInfo(ctx, t) {
  const { overlay, esc } = ctx;
  ensureStyle(overlay.ownerDocument);
  overlay.querySelector('[data-ubl-info-sheet]')?.remove();
  const back = overlay.ownerDocument.createElement('div');
  back.className = 'inv-sheet-back';
  back.setAttribute('data-ubl-info-sheet', '');
  back.innerHTML = infoHtml(t, esc);
  const opener = overlay.ownerDocument.activeElement;
  const close = () => { back.remove(); if (opener && opener.focus) opener.focus(); };
  back.addEventListener('click', (e) => {
    if (e.target === back || e.target.closest('[data-ubl-close]')) { e.stopPropagation(); close(); }
  });
  back.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  overlay.appendChild(back);
  requestAnimationFrame(() => back.querySelector('.inv-ubl-info').focus({ preventScroll: true })); // ouvre en haut, pas sur « Fermer »
}

function issuedExportable(doc) {
  return !!doc && (doc.type === 'invoice' || doc.type === 'credit_note') && doc.status !== 'draft' && !!doc.number;
}

export async function run(what, ctx) {
  const t = pick(ctx.lang && ctx.lang());
  const { overlay, esc, ICON = {} } = ctx;
  if (!overlay) return;
  if (what === 'view:list') {
    const bar = overlay.querySelector('[data-inv-list] .inv-toolbar-actions');
    if (!bar || bar.querySelector('[data-inv-act="ubl-period"]')) return;
    const anchor = bar.querySelector('[data-inv-act="new"]');
    const html = button('ubl-period', t.period, ICON.export, esc) + button('ubl-info', t.info, '', esc);
    if (anchor) anchor.insertAdjacentHTML('beforebegin', html); else bar.insertAdjacentHTML('beforeend', html);
    return;
  }
  if (what === 'view:detail') {
    const doc = ctx.detail && ctx.detail.doc;
    const box = overlay.querySelector('[data-inv-detail] .inv-detail-actions');
    if (!box || !issuedExportable(doc) || box.querySelector('[data-inv-act="ubl-doc"]')) return;
    const print = box.querySelector('[data-inv-act="print"]');
    const html = button('ubl-doc', t.doc, ICON.export, esc);
    if (print) print.insertAdjacentHTML('afterend', html); else box.insertAdjacentHTML('beforeend', html);
    return;
  }
  if (what === 'ubl-info') return openInfo(ctx, t);
  /* La facture faite depuis une vente : sa ligne ouvre le PDF, ce bouton donne le fichier. */
  if (what === 'ubl-sale') {
    const r = ctx.sale;
    if (!r || !r.rawDoc) return;
    try {
      if (!ctx.ownData()) { const doc = saleInvoiceDoc(r.rawDoc, r.issueDate); saveBlob(new Blob([ublDocument(doc)], { type: 'application/xml' }), ublFileName(doc)); }
      else { const file = await fetchFile({ sale: r.rawDoc.saleId }, ctx.merchantSlug(), t); saveBlob(file.blob, file.name); }
      ctx.toast(t.ready);
    } catch (err) { ctx.toast(err && err.__text ? err.message : t.failed); }
    return;
  }
  if (what === 'ubl-doc') {
    const doc = ctx.detail && ctx.detail.doc;
    if (!issuedExportable(doc)) return;
    try {
      if (!ctx.ownData()) {
        saveBlob(new Blob([ublDocument(doc)], { type: 'application/xml' }), ublFileName(doc));
      } else {
        const file = await fetchFile({ id: doc.id }, ctx.merchantSlug(), t);
        saveBlob(file.blob, file.name);
      }
      ctx.toast(t.ready);
    } catch (err) { ctx.toast(err && err.__text ? err.message : t.failed); }
    return;
  }
  if (what === 'ubl-period') {
    const [from, to] = previousMonth(ctx.today());
    const done = await ctx.openSheet({
      title: t.periodTitle, body: t.periodBody, confirm: t.download,
      notice: ctx.ownData() ? '' : t.demoPeriod,
      fields: [
        { key: 'from', label: t.from, type: 'date', value: from },
        { key: 'to', label: t.to, type: 'date', value: to },
      ],
      submit: async (v) => {
        if (!ctx.ownData()) throw ctx.textError(t.demoPeriod);
        if (!v.from || !v.to || v.from > v.to) throw ctx.textError(t.badPeriod);
        const file = await fetchFile({ from: v.from, to: v.to }, ctx.merchantSlug(), t);
        saveBlob(file.blob, file.name);
        return true;
      },
    });
    if (done) ctx.toast(t.zipReady);
  }
}

export const __test = { previousMonth, pick, VERIFIED, SOURCES };
