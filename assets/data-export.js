/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · Réglages › « Exporter mes données ».
 *
 * La ligne appelait export-csv, dont le seul gestionnaire était un toast
 * (« Export CSV généré · 22 lignes ») posé par la démo des règlements : aucun
 * fichier ne sortait (note Fable du 30 nov. 2026, 2/10). Elle ouvre maintenant
 * une feuille qui télécharge les vrais CSV du serveur (/api/reports, mêmes
 * fichiers que la page Rapports) sur les douze derniers mois : ventes par
 * journée, articles, clients, moyens de paiement, TVA. Chaque fichier se
 * télécharge seul, ou tous d'un geste. Un échec dit lequel, jamais un succès.
 *
 * La démo n'a rien à exporter : ses chiffres sont des exemples, la feuille le
 * dit. Ce que la feuille ne contient pas (codes du personnel, mots de passe)
 * n'est jamais exporté, par construction : /api/reports ne les lit pas.
 * ─────────────────────────────────────────────────────────────────────────── */
(() => {
  'use strict';
  const Kiwi = window.Kiwi;
  if (!Kiwi || !Kiwi.handlers) return;
  const lang = () => (window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang()) || 'fr';
  const pick = (o) => (o && (o[lang()] != null ? o[lang()] : o.fr)) || '';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const merchant = () => { try { return window.KiwiCloudDoc?.currentSlug?.() || ''; } catch (_) { return ''; } };
  const isReal = () => { try { return !!window.KiwiEnv?.isReal?.(); } catch (_) { return false; } };

  const FILES = [
    { report: 'summary', label: { fr: 'Ventes par journée', en: 'Sales by day', ar: 'المبيعات حسب اليوم' } },
    { report: 'products', label: { fr: 'Articles vendus', en: 'Items sold', ar: 'المنتجات المبيعة' } },
    { report: 'customers', label: { fr: 'Clients', en: 'Customers', ar: 'الزبناء' } },
    { report: 'payments', label: { fr: 'Moyens de paiement', en: 'Payment methods', ar: 'وسائل الأداء' } },
    { report: 'vat', label: { fr: 'TVA par taux', en: 'VAT by rate', ar: 'الضريبة حسب النسبة' } },
  ];

  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  function period(now = new Date()) {
    const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 364);
    return { from: iso(from), to: iso(now) };
  }
  function url(report, p) {
    const q = new URLSearchParams({ merchant: merchant(), report, site: merchant(), from: p.from, to: p.to, format: 'csv', lang: lang() });
    return '/api/reports?' + q.toString();
  }
  async function download(report, p) {
    const res = await fetch(url(report, p), { credentials: 'same-origin' });
    if (!res.ok) throw new Error(report);
    const blob = await res.blob();
    const named = (res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = named ? named[1] : `kiwi-${report}-${p.from}_${p.to}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return a.download;
  }

  function open() {
    if (!isReal()) {
      Kiwi.toast(pick({ fr: 'Démo : rien à exporter, ces chiffres sont des exemples.', en: 'Demo: nothing to export, these figures are examples.', ar: 'عرض تجريبي: لا شيء للتصدير، هذه الأرقام أمثلة.' }), { type: 'info', force: true });
      return;
    }
    if (!merchant()) {
      Kiwi.toast(pick({ fr: 'Export indisponible : établissement introuvable. Rechargez la page.', en: 'Export unavailable: business not found. Reload the page.', ar: 'التصدير غير متاح: لم يُعثر على المحل. أعد تحميل الصفحة.' }), { type: 'warning', force: true });
      return;
    }
    const p = period();
    const row = (f) => `<div style="display:flex;align-items:center;gap:12px;padding:12px 0;border-top:1px solid var(--n-200);">
        <span style="flex:1;font-size:14px;color:var(--ink);">${esc(pick(f.label))}</span>
        <span data-x-state="${f.report}" style="font-size:12px;color:var(--n-500);"></span>
        <button class="kb ghost" type="button" data-x-one="${f.report}">${esc(pick({ fr: 'Télécharger', en: 'Download', ar: 'تنزيل' }))}</button>
      </div>`;
    const m = Kiwi.modal({
      tag: pick({ fr: 'MES DONNÉES', en: 'MY DATA', ar: 'بياناتي' }),
      title: pick({ fr: 'Exporter mes données', en: 'Export my data', ar: 'تصدير بياناتي' }),
      width: 500,
      body: `<p style="font-size:13.5px;color:var(--n-600);line-height:1.55;margin:0 0 10px;">${esc(pick({
        fr: `Fichiers CSV lisibles dans Excel, du ${p.from} au ${p.to}. Les mêmes que la page Rapports.`,
        en: `CSV files that open in Excel, from ${p.from} to ${p.to}. The same as the Reports page.`,
        ar: `ملفات CSV تُفتح في Excel، من ${p.from} إلى ${p.to}. نفس ملفات صفحة التقارير.` }))}</p>${FILES.map(row).join('')}`,
      foot: `<button class="kb atlas" type="button" data-x-all style="width:100%;justify-content:center;padding:12px;font-size:15px;">${esc(pick({ fr: 'Tout télécharger', en: 'Download all', ar: 'تنزيل الكل' }))}</button>`,
    });
    const mark = (report, ok) => {
      const s = m.el.querySelector(`[data-x-state="${report}"]`);
      if (s) { s.textContent = ok ? pick({ fr: 'Téléchargé', en: 'Downloaded', ar: 'تم التنزيل' }) : pick({ fr: 'Échec', en: 'Failed', ar: 'فشل' }); s.style.color = ok ? 'var(--atlas)' : 'var(--danger, #b42318)'; }
    };
    const run = async (reports, btn) => {
      if (btn) btn.disabled = true;
      const failed = [];
      for (const r of reports) {
        try { await download(r, p); mark(r, true); } catch (_) { mark(r, false); failed.push(r); }
      }
      if (btn) btn.disabled = false;
      if (failed.length) {
        const names = failed.map((r) => pick(FILES.find((f) => f.report === r).label)).join(', ');
        Kiwi.toast(pick({ fr: 'Fichier non téléchargé', en: 'File not downloaded', ar: 'لم يتم تنزيل الملف' }), { type: 'warning', force: true, desc: names });
      } else {
        Kiwi.toast(pick({ fr: reports.length > 1 ? `${reports.length} fichiers téléchargés` : 'Fichier téléchargé', en: reports.length > 1 ? `${reports.length} files downloaded` : 'File downloaded', ar: reports.length > 1 ? `تم تنزيل ${reports.length} ملفات` : 'تم تنزيل الملف' }), { type: 'success', force: true });
      }
    };
    m.el.addEventListener('click', (e) => {
      const one = e.target.closest('[data-x-one]');
      if (one && !one.disabled) { run([one.dataset.xOne], one); return; }
      const all = e.target.closest('[data-x-all]');
      if (all && !all.disabled) run(FILES.map((f) => f.report), all);
    });
  }

  Kiwi.handlers['export-my-data'] = open;
})();
