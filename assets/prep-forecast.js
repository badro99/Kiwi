/* « À préparer demain » : la liste de ce que la cuisine prépare demain, article
 * par article, avec une fourchette tirée des erreurs passées du commerce.
 *
 * Les chiffres viennent de /api/forecast (functions/api/forecast.js), calculés
 * en JavaScript pur sur les ventes du commerce, une fois par journée. Un
 * commerce dont aucun modèle ne bat « comme la semaine dernière » d'une marge
 * nette n'a pas de liste : la carte le dit, chiffres à l'appui, et attend.
 *
 * Deux montages, un seul code :
 *   · mountDashboard(win) : une carte devant la rangée « Pour vous » de
 *     l'accueil (chargée par assets/oppo-cards.js, comme les Meilleurs vendeurs) ;
 *   · mountTill(win)      : la caisse 2027. Un contrôle livré caché
 *     (#open-prep-forecast) que la ligne « À préparer demain » de Plus presse
 *     (TILL_KIT_MORE, caisse-app.js) ; il ouvre une <k-sheet>. L'ancienne
 *     caisse n'en montre rien.
 * La démo (Café Atlas) montre une liste fixe, marquée comme telle. */

export const STR = {
  fr: {
    title: 'À préparer demain', titleRetail: 'Ventes prévues sur 7 jours', demo: 'Exemple',
    sub: (d) => `Prévision pour ${d}, sur vos propres ventes`,
    range: (a, b) => `${a} à ${b}`,
    proof: (m, n, days) => `Testée sur vos ${days} derniers jours : ${m} % d’écart moyen, contre ${n} % pour « comme la semaine dernière ».`,
    history: (days) => `La liste arrive après quatre semaines de ventes détaillées. Jours mesurés pour l’instant : ${days}.`,
    noModel: (n) => `Sur vos ventes, aucune prévision ne fait encore nettement mieux que « comme la semaine dernière » (${n} % d’écart). Kiwi refait le test chaque semaine et n’affichera une liste que quand elle sera fiable.`,
    unavailable: 'Prévision indisponible pour le moment.',
    more: (n) => `+ ${n} autres articles`, open: 'Voir la liste',
    notes: {
      holiday: 'Demain est un jour férié', holidayNew: 'Demain est un jour férié que vos ventes n’ont pas encore connu : vérifiez la liste',
      eve: 'Demain est une veille de fête', ramadan: 'Ramadan : la liste suit vos jours de Ramadan',
      ramadanNew: 'Ramadan : votre historique n’en a pas encore, la liste suit vos jours habituels, ajustez le service de la journée',
      ramadanSoon: (n) => `Ramadan commence dans ${n} jour${n > 1 ? 's' : ''}`, school: 'Vacances scolaires',
      payday: 'Fin de mois, jour de paie', friday: 'Vendredi',
      kinds: { fitr: 'Aïd al-Fitr', adha: 'Aïd al-Adha', mawlid: 'Mawlid', hijri: 'Nouvel An de l’Hégire', national: 'Fête nationale' },
    },
  },
  en: {
    title: 'Prep for tomorrow', titleRetail: 'Expected sales, next 7 days', demo: 'Example',
    sub: (d) => `Forecast for ${d}, from your own sales`,
    range: (a, b) => `${a} to ${b}`,
    proof: (m, n, days) => `Tested on your last ${days} days: ${m}% average error, against ${n}% for “same as last week”.`,
    history: (days) => `The list arrives after four weeks of detailed sales. Days measured so far: ${days}.`,
    noModel: (n) => `On your sales, no forecast beats “same as last week” by a clear margin yet (${n}% error). Kiwi re-runs the test every week and only shows a list once it is reliable.`,
    unavailable: 'Forecast unavailable right now.',
    more: (n) => `+ ${n} more items`, open: 'See the list',
    notes: {
      holiday: 'Tomorrow is a public holiday', holidayNew: 'Tomorrow is a holiday your sales have not seen yet: check the list',
      eve: 'Tomorrow is the eve of a holiday', ramadan: 'Ramadan: the list follows your Ramadan days',
      ramadanNew: 'Ramadan: your history has none yet, the list follows your usual days, adjust the daytime service',
      ramadanSoon: (n) => `Ramadan starts in ${n} day${n > 1 ? 's' : ''}`, school: 'School holidays',
      payday: 'End of month, payday', friday: 'Friday',
      kinds: { fitr: 'Eid al-Fitr', adha: 'Eid al-Adha', mawlid: 'Mawlid', hijri: 'Islamic New Year', national: 'National holiday' },
    },
  },
  ar: {
    title: 'ما نحضّره غداً', titleRetail: 'المبيعات المتوقعة خلال 7 أيام', demo: 'مثال',
    sub: (d) => `توقّع ليوم ${d}، محسوب من مبيعاتك أنت`,
    range: (a, b) => `من ${a} إلى ${b}`,
    proof: (m, n, days) => `جرّبناه على آخر ${days} يوماً من مبيعاتك: خطأ متوسط ${m}٪، مقابل ${n}٪ لطريقة «مثل الأسبوع الماضي».`,
    history: (days) => `تظهر القائمة بعد أربعة أسابيع من المبيعات المفصّلة. الأيام المحسوبة حتى الآن: ${days}.`,
    noModel: (n) => `على مبيعاتك، لا يوجد بعدُ توقّع يتفوّق بوضوح على «مثل الأسبوع الماضي» (خطأ ${n}٪). يعيد Kiwi الاختبار كل أسبوع، ولن يعرض القائمة إلا حين تصبح موثوقة.`,
    unavailable: 'التوقّع غير متاح حالياً.',
    more: (n) => `و${n} أصناف أخرى`, open: 'عرض القائمة',
    notes: {
      holiday: 'غداً يوم عطلة', holidayNew: 'غداً عطلة لم تمرّ بها مبيعاتك بعد، راجع القائمة',
      eve: 'غداً ليلة عيد', ramadan: 'رمضان: القائمة مبنية على أيام رمضان عندك',
      ramadanNew: 'رمضان: سجلّك لا يضمّ رمضان بعد، فالقائمة مبنية على أيامك العادية، خفّف تحضير النهار',
      ramadanSoon: (n) => `يبدأ رمضان بعد ${n} ${n > 2 && n < 11 ? 'أيام' : 'يوماً'}`, school: 'عطلة مدرسية',
      payday: 'آخر الشهر، يوم الأجرة', friday: 'الجمعة',
      kinds: { fitr: 'عيد الفطر', adha: 'عيد الأضحى', mawlid: 'المولد النبوي', hijri: 'رأس السنة الهجرية', national: 'عيد وطني' },
    },
  },
};

const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (x) => (x == null ? '·' : String(Math.round(x * 100)));
export const qtyText = (q) => String(Math.max(1, Math.round(Number(q) || 0)));

export function dayLabel(iso, lang) {
  try {
    const d = new Date(iso + 'T12:00:00Z');
    const t = d.toLocaleDateString(lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
    return lang === 'ar' || lang === 'en' ? t : t.replace(/ 1 /, ' 1er ');
  } catch (_) { return iso; }
}

export function noteText(code, t) {
  const [k, a, b] = String(code).split(':');
  const N = t.notes;
  if (k === 'holiday') return (b === 'new' ? N.holidayNew : N.holiday) + (N.kinds[a] ? ' · ' + N.kinds[a] : '');
  if (k === 'eve') return N.eve + (N.kinds[a] ? ' · ' + N.kinds[a] : '');
  if (k === 'ramadan') return a === 'new' ? N.ramadanNew : N.ramadan;
  if (k === 'ramadan-soon') return N.ramadanSoon(Number(a) || 0);
  return N[k] || '';
}

/* Le contenu, commun aux deux montages. `cls` préfixe les classes (pfc ou kpf). */
export function bodyHtml(data, { lang = 'fr', cls = 'pfc', limit = 8 } = {}) {
  const t = STR[lang] || STR.fr;
  if (!data || data.ok === false) return `<p class="${cls}-empty">${esc(t.unavailable)}</p>`;
  if (!data.ready) {
    const msg = data.reason === 'no-model' ? t.noModel(pct(data.bench && data.bench.wape && data.bench.wape.naive)) : t.history((data.bench && data.bench.days) || 0);
    return `<p class="${cls}-empty">${esc(msg)}</p>`;
  }
  const items = Array.isArray(data.items) ? data.items : [];
  const shown = items.slice(0, limit);
  const notes = (data.notes || []).map((c) => noteText(c, t)).filter(Boolean);
  const rows = shown.map((it) => `<li class="${cls}-row"><span class="${cls}-n">${esc(it.name)}</span>
      <span class="${cls}-q">${esc(qtyText(it.qty))}${it.lo != null && it.hi != null && it.hi > it.lo ? `<small>${esc(t.range(it.lo, it.hi))}</small>` : ''}</span></li>`).join('');
  const b = data.bench || {};
  return `${notes.length ? `<div class="${cls}-notes">${notes.map((n) => `<span>${esc(n)}</span>`).join('')}</div>` : ''}
    <ol class="${cls}-list">${rows}</ol>
    ${items.length > shown.length ? `<div class="${cls}-more">${esc(t.more(items.length - shown.length))}</div>` : ''}
    ${b.wape && data.model ? `<p class="${cls}-proof">${esc(t.proof(pct(b.wape[data.model]), pct(b.wape.naive), b.days || 0))}</p>` : ''}`;
}

/* La démo de Café Atlas : une liste plausible, marquée « Exemple ». */
export function demoData(today) {
  const day = new Date(Date.parse((today || new Date().toISOString().slice(0, 10)) + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
  const it = (name, qty, lo, hi) => ({ name, qty, lo, hi, tier: 'A' });
  return { ok: true, demo: true, kind: 'restaurant', ready: true, model: 'gbt', day, to: day, H: 1, notes: [],
    items: [it('Thé à la menthe', 46, 37, 56), it('Café noir', 38, 30, 47), it('Msemen', 31, 24, 39), it('Jus d’orange pressée', 24, 17, 31),
      it('Harira', 19, 13, 26), it('Baghrir', 16, 10, 22), it('Tajine poulet citron', 12, 7, 17), it('Salade marocaine', 9, 5, 13),
      it('Croissant', 8, 4, 12), it('Pastilla au poulet', 5, 2, 8)],
    bench: { days: 56, wape: { naive: 0.58, gbt: 0.41 } } };
}

function realIn(win) { try { return !!(win.KiwiEnv && win.KiwiEnv.isReal && win.KiwiEnv.isReal()); } catch (_) { return false; } }
function slugIn(win) {
  try { const s = win.KiwiCloudDoc && win.KiwiCloudDoc.currentSlug ? win.KiwiCloudDoc.currentSlug() : ''; if (s) return String(s); } catch (_) {}
  try { return String((win.KiwiLive && win.KiwiLive.merchant && win.KiwiLive.merchant()) || ''); } catch (_) { return ''; }
}
function langIn(win) { const l = String(win.document.documentElement.lang || 'fr').slice(0, 2); return STR[l] ? l : 'fr'; }
const offByOperator = (win) => { try { return !!(win.KiwiConfig && win.KiwiConfig.features && win.KiwiConfig.features.prepForecast === false); } catch (_) { return false; } };

/* Une lecture par commerce et par heure au plus ; le serveur, lui, garde la journée. */
function loader(win) {
  let memo = null, memoKey = '', memoAt = 0, inflight = null;
  return function load(force) {
    if (!realIn(win)) return Promise.resolve(demoData());
    const s = slugIn(win);
    if (!s || typeof win.fetch !== 'function') return Promise.resolve(null);
    if (!force && memo && memoKey === s && Date.now() - memoAt < 3600e3) return Promise.resolve(memo);
    if (inflight && memoKey === s) return inflight;
    memoKey = s;
    inflight = win.fetch('/api/forecast?merchant=' + encodeURIComponent(s), { credentials: 'same-origin', cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((d) => { inflight = null; memo = d; memoAt = Date.now(); return d; });
    return inflight;
  };
}
/* Une boutique ne voit la carte que si elle a une liste fiable ; un restaurant la voit toujours, liste ou raison. */
export const shows = (d) => !!(d && d.ok !== false && d.kind !== 'none' && (d.kind === 'restaurant' || d.ready));

/* ── Accueil du tableau de bord ─────────────────────────────────────────── */
const DASH_CSS = `
.pfc-card[hidden]{display:none}
.pfc-chip{font-size:10.5px;font-weight:500;padding:2px 8px;border-radius:999px;background:var(--mint-soft,rgba(11,110,79,.08));color:var(--atlas);margin-inline-start:8px;vertical-align:middle}
.pfc-notes{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0 2px}
.pfc-notes span{font-size:12px;padding:4px 10px;border-radius:999px;background:var(--paper-soft);border:1px solid var(--n-200);color:var(--n-600,var(--n-500))}
.pfc-list{list-style:none;margin:12px 0 0;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:28px}
.pfc-row{display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding:10px 2px;border-bottom:1px solid var(--n-200);min-width:0}
.pfc-n{font-size:13.5px;font-weight:500;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pfc-q{font-size:20px;font-weight:500;letter-spacing:-.02em;color:var(--ink);font-variant-numeric:tabular-nums;white-space:nowrap;unicode-bidi:isolate}
.pfc-q small{display:block;font-size:11px;letter-spacing:0;color:var(--n-500);text-align:end;font-weight:400}
.pfc-more{margin-top:10px;font-size:12px;color:var(--n-500)}
.pfc-proof{margin:12px 0 0;font-size:12px;line-height:1.5;color:var(--n-500)}
.pfc-empty{margin:12px 0 2px;padding:14px 16px;border-radius:12px;background:var(--paper-soft);font-size:13px;line-height:1.55;color:var(--n-600,var(--n-500))}
@media (max-width:760px){.pfc-list{grid-template-columns:1fr}}`;

export function mountDashboard(win = globalThis.window) {
  const doc = win && win.document;
  if (!doc || win.__kiwiPrepForecast) return;
  win.__kiwiPrepForecast = true;
  const style = doc.createElement('style');
  style.id = 'pfc-css'; style.textContent = DASH_CSS; doc.head.appendChild(style);
  const load = loader(win);
  let card = null, last = null;
  function ensure() {
    if (card && card.isConnected) return card;
    const anchor = doc.querySelector('[data-oppo-band]');
    if (!anchor) return null;
    card = doc.createElement('div');
    card.className = 'block pfc-card';
    card.setAttribute('data-prep-forecast', '');
    card.hidden = true;
    anchor.parentNode.insertBefore(card, anchor);
    return card;
  }
  function paint() {
    const el = ensure();
    if (!el) return;
    const d = last;
    if (!shows(d) || offByOperator(win)) { el.hidden = true; return; }
    const lang = langIn(win), t = STR[lang];
    const title = d.kind === 'retail' ? t.titleRetail : t.title;
    el.innerHTML = `<div class="block-head"><div><div class="t">${esc(title)}${d.demo ? `<span class="pfc-chip">${esc(t.demo)}</span>` : ''}</div>
      ${d.ready ? `<div class="s">${esc(t.sub(dayLabel(d.day, lang)))}</div>` : ''}</div></div>${bodyHtml(d, { lang, cls: 'pfc', limit: 8 })}`;
    el.hidden = false;
  }
  const refresh = (force) => load(force).then((d) => { last = d; paint(); });
  win.addEventListener('kiwi:langchange', paint);
  /* La prévision se calcule à la première demande du jour (une à deux secondes de serveur) : elle
     part une fois l'accueil ouvert, jamais devant le code qu'on est en train de taper. Les réglages
     qui arrivent ensuite repeignent la carte ; seul un autre commerce la redemande. */
  let open = false;
  const start = () => { open = true; refresh(false); };
  doc.addEventListener('kiwi-config', () => { if (open) refresh(false); });
  const boot = win.KiwiDashboardBoot;
  if (boot && typeof boot.whenUnlocked === 'function') boot.whenUnlocked(start); else start();
}

/* ── Caisse 2027 ────────────────────────────────────────────────────────── */
const TILL_CSS = `
.kpf{display:flex;flex-direction:column;gap:var(--k-space-3,12px)}
.kpf-sub{color:var(--k-ink-2)}
.kpf-notes{display:flex;flex-wrap:wrap;gap:8px}
.kpf-notes span{padding:6px 12px;border-radius:999px;background:var(--k-warning-tint,var(--k-surface-2));color:var(--k-ink-1);font-size:var(--k-fs-footnote)}
.kpf-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.kpf-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:14px 16px;border-radius:var(--k-r-3,14px);background:var(--k-surface-2);border:1px solid var(--k-line);min-width:0}
.kpf-n{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:var(--k-fw-body-strong,600)}
.kpf-q{font-size:var(--k-fs-title);font-weight:var(--k-fw-title,600);font-variant-numeric:tabular-nums;white-space:nowrap;unicode-bidi:isolate;text-align:end}
.kpf-q small{display:block;font-size:var(--k-fs-footnote);font-weight:400;color:var(--k-ink-2)}
.kpf-more,.kpf-proof{color:var(--k-ink-2);font-size:var(--k-fs-footnote);margin:0}
.kpf-empty{padding:24px 8px;color:var(--k-ink-2);line-height:1.55;margin:0}`;

export function mountTill(win = globalThis.window) {
  const doc = win && win.document;
  if (!doc || win.__kiwiPrepTill) return;
  win.__kiwiPrepTill = true;
  const load = loader(win);
  let last = null, sheet = null;
  // Le contrôle livré que la ligne de Plus presse : jamais visible, il n'existe pour Plus que quand il y a quelque chose à montrer.
  const btn = doc.createElement('button');
  btn.type = 'button';
  btn.id = 'open-prep-forecast';
  btn.hidden = true;
  btn.style.display = 'none';
  btn.textContent = STR[langIn(win)].title;
  doc.body.appendChild(btn);
  function close() { if (!sheet) return; const s = sheet; sheet = null; s.removeAttribute('open'); setTimeout(() => s.remove(), 400); }
  function paint() {
    if (!sheet) return;
    const lang = langIn(win), t = STR[lang], d = last;
    sheet.setAttribute('heading', (d && d.kind === 'retail' ? t.titleRetail : t.title) + (d && d.demo ? ' · ' + t.demo : ''));
    const box = sheet.querySelector('.kpf');
    if (box) box.innerHTML = (d && d.ready ? `<p class="kpf-sub k-body">${esc(t.sub(dayLabel(d.day, lang)))}</p>` : '') + bodyHtml(d, { lang, cls: 'kpf', limit: 20 });
  }
  function open() {
    if (!win.customElements || !win.customElements.get('k-sheet')) return;
    if (!doc.getElementById('kpf-css')) { const st = doc.createElement('style'); st.id = 'kpf-css'; st.textContent = TILL_CSS; doc.head.appendChild(st); }
    if (sheet) close();
    const s = doc.createElement('k-sheet');
    s.className = 'kpf-sheet';
    s.innerHTML = '<div class="kpf"></div>';
    doc.body.appendChild(s);
    sheet = s;
    paint();
    s.addEventListener('kiwi:action', (ev) => { if ((ev.detail || {}).action === 'k.sheet.close') close(); });
    s.setAttribute('open', '');
    load(false).then((d) => { last = d; paint(); });
  }
  btn.addEventListener('click', open);
  const refresh = (force) => load(force).then((d) => {
    last = d;
    btn.textContent = STR[langIn(win)][d && d.kind === 'retail' ? 'titleRetail' : 'title'];
    if (shows(d) && !offByOperator(win)) btn.removeAttribute('hidden'); else btn.setAttribute('hidden', '');
  });
  doc.addEventListener('kiwi-config', () => refresh(true));
  refresh(false);
  return { open, close, refresh };
}
