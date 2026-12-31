/* Carnet de crédit · le tableau de bord du patron (sidebar « Carnet de crédit »,
 * nav-credit).
 *
 * Ce que doivent les clients, lu au serveur dans les carnets existants
 * (l'ardoise de l'épicerie, les notes « compte client » de la boutique) par
 * GET /api/credit/book : total dû, débiteurs, balance âgée (pas encore dû,
 * 1-30, 31-60, 61-90, 90 j et plus), la liste triable par montant ou par
 * retard, et la fiche de chaque client (son historique, son échéancier, son
 * plafond).
 *
 * « À relancer aujourd'hui », pensé pour le téléphone du patron : qui est dû
 * ou en retard, un rappel WhatsApp (wa.me) prêt à envoyer dans la langue du
 * client (français, arabe, darija), poli et court, avec le montant et le nom
 * du commerce. Kiwi n'envoie rien : le patron appuie sur Envoyer. Le rappel
 * est noté (« relancé à 10:42 ») pour ne pas relancer deux fois la même journée
 * d'activité (la journée de la caisse, qui finit à 5 h, pas à minuit).
 *
 * Une dette sans échéance devient due après le délai du commerce (30 jours par
 * défaut, réglable ici par le patron). Une vente passée au-delà du plafond sans
 * l'accord d'un responsable est signalée (functions/api/_credit-audit.js).
 *
 * Les échéances se règlent toutes seules : un règlement noté à la caisse est
 * versé sur les lignes par ordre de date (functions/api/_credit-accounts.js).
 * La démo montre un carnet d'exemple et n'écrit rien. */
(() => {
  'use strict';
  if (!window.Kiwi) return;
  const { handlers } = window.Kiwi;
  const L = (fr, en, ar) => { const l = window.KiwiI18n?.getLang?.(); return l === 'en' ? en : l === 'ar' ? ar : fr; };
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (title, desc, bad) => { try { window.Kiwi.toast(title, { desc: desc || '', type: bad ? 'error' : 'info' }); } catch (_) {} };
  const num = (n, d) => window.KiwiNumber?.format(n, { minimumFractionDigits: d || 0, maximumFractionDigits: d == null ? 2 : d }) ?? String(n);
  const mad = (cents) => num(Math.round(Number(cents) || 0) / 100) + ' MAD';
  /* In the figures the currency sits in .u, so a long amount is never cut. */
  const madU = (cents) => esc(num(Math.round(Number(cents) || 0) / 100)) + '<span class="u">MAD</span>';
  const shopFull = () => { try { return (window.KiwiVenue?.getCurrentVenueData?.() || {}).fullDisplay || shopName(); } catch (_) { return ''; } };
  const slug = () => { try { return window.KiwiCloudDoc?.currentSlug?.() || ''; } catch (_) { return ''; } };
  const real = () => { try { return !!window.KiwiEnv?.isReal?.(); } catch (_) { return false; } };
  const shopName = () => { try { return String(window.KiwiVenue?.getCurrentVenueData?.()?.name || '').trim(); } catch (_) { return ''; } };
  const DAY = 86400000;
  const localDay = (ts) => { const d = new Date(ts); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const plusDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);
  const uiLocale = () => L('fr-FR', 'en-GB', 'ar-MA-u-nu-latn');
  const fmtDay = (day, locale) => { try { return new Intl.DateTimeFormat(locale || uiLocale(), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(day + 'T00:00:00Z')); } catch (_) { return day; } };
  const fmtShort = (day) => { try { return new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(day + 'T00:00:00Z')); } catch (_) { return day; } };
  const fmtTime = (ts) => { try { return new Intl.DateTimeFormat(uiLocale(), { hour: '2-digit', minute: '2-digit' }).format(new Date(ts)); } catch (_) { return ''; } };
  const fmtWhen = (ts) => { try { return new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(ts)); } catch (_) { return ''; } };
  const idOf = (c) => c.source + ':' + c.key;
  /* L'arabe accorde le nom au nombre : يوم واحد، يومان/يومين، 3 à 10 أيام،
     11 à 99 يومًا، et 100, 101, 102 reprennent يوم. `gen` : après un nom
     (تأخير يومين). */
  function arDays(n, gen) {
    n = Math.abs(Math.round(Number(n) || 0));
    if (n === 1) return 'يوم واحد';
    if (n === 2) return gen ? 'يومين' : 'يومان';
    const r = n % 100;
    return n + (r >= 3 && r <= 10 ? ' أيام' : r >= 11 ? ' يومًا' : ' يوم');
  }
  const BUCKETS = [
    ['notDue', () => L('Pas encore dû', 'Not due yet', 'لم يحن أجله')],
    ['d1_30', () => L('1 à 30 j', '1 to 30 d', '1 إلى 30 يومًا')],
    ['d31_60', () => L('31 à 60 j', '31 to 60 d', '31 إلى 60 يومًا')],
    ['d61_90', () => L('61 à 90 j', '61 to 90 d', '61 إلى 90 يومًا')],
    ['d90p', () => L('90 j et plus', '90 d and more', '90 يومًا فأكثر')],
  ];
  /* Material Symbols, Outlined 400 (assets/icons/material/). */
  const P = {
    chat: 'M240-400h320v-80H240v80Zm0-120h480v-80H240v80Zm0-120h480v-80H240v80ZM80-80v-720q0-33 23.5-56.5T160-880h640q33 0 56.5 23.5T880-800v480q0 33-23.5 56.5T800-240H240L80-80Zm126-240h594v-480H160v525l46-45Zm-46 0v-480 480Z',
    search: 'M784-120 532-372q-30 24-69 38t-83 14q-109 0-184.5-75.5T120-580q0-109 75.5-184.5T380-840q109 0 184.5 75.5T640-580q0 44-14 83t-38 69l252 252-56 56ZM380-400q75 0 127.5-52.5T560-580q0-75-52.5-127.5T380-760q-75 0-127.5 52.5T200-580q0 75 52.5 127.5T380-400Z',
    refresh: 'M480-160q-134 0-227-93t-93-227q0-134 93-227t227-93q69 0 132 28.5T720-690v-110h80v280H520v-80h168q-32-56-87.5-88T480-720q-100 0-170 70t-70 170q0 100 70 170t170 70q77 0 139-44t87-116h84q-28 106-114 173t-196 67Z',
    warn: 'm40-120 440-760 440 760H40Zm138-80h604L480-720 178-200Zm330.5-51.5Q520-263 520-280t-11.5-28.5Q497-320 480-320t-28.5 11.5Q440-297 440-280t11.5 28.5Q463-240 480-240t28.5-11.5ZM440-360h80v-200h-80v200Zm40-100Z',
    info: 'M440-280h80v-240h-80v240Zm68.5-331.5Q520-623 520-640t-11.5-28.5Q497-680 480-680t-28.5 11.5Q440-657 440-640t11.5 28.5Q463-600 480-600t28.5-11.5ZM480-80q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-80q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Zm0-320Z',
    check: 'M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z',
    add: 'M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z',
    del: 'M280-120q-33 0-56.5-23.5T200-200v-520h-40v-80h200v-40h240v40h200v80h-40v520q0 33-23.5 56.5T680-120H280Zm400-600H280v520h400v-520ZM360-280h80v-360h-80v360Zm160 0h80v-360h-80v360ZM280-720v520-520Z',
  };
  const ic = (k) => `<svg class="cb-i" viewBox="0 -960 960 960" aria-hidden="true" fill="currentColor"><path d="${P[k]}"/></svg>`;
  /* Le relevé WhatsApp (assets/credit-book/statement.js), chargé dès
     l'ouverture de la page : wa.me doit s'ouvrir dans le geste du clic. */
  let STMT = null;
  import('../credit-book/statement.js?v=3').then((m) => { STMT = m; }).catch(() => {});

  const state = { tab: 'due', sort: 'late', query: '', loaded: false, error: '', book: null, demo: false, open: null, detail: null, draft: null, saving: false, drawer: null };

  function css() {
    if (document.getElementById('cb-css')) return;
    const style = document.createElement('style');
    style.id = 'cb-css';
    style.textContent = `
.cb-page{display:block}
.cb-i{width:18px;height:18px;flex:none}
.cb-age{display:flex;height:14px;border-radius:7px;overflow:hidden;background:var(--surface-2,rgba(10,15,13,.06))}
.cb-age span{display:block;height:100%}
.cb-b-notDue{background:var(--atlas,#0B6E4F)}.cb-b-d1_30{background:var(--warning,#D99A2B);opacity:.6}.cb-b-d31_60{background:var(--warning,#D99A2B)}.cb-b-d61_90{background:var(--danger,#C94A3A);opacity:.7}.cb-b-d90p{background:var(--danger,#C94A3A)}
.cb-note+.cb-limit{margin-top:12px}
.cb-legend{display:grid;gap:12px 24px;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));margin-top:12px;font-size:13px}
@media(max-width:520px){.cb-legend{grid-template-columns:1fr}}
.cb-legend div{display:grid;grid-template-columns:10px minmax(0,1fr);align-items:center;gap:2px 8px;min-width:0}.cb-legend div>span{min-width:0}
.cb-legend i{width:10px;height:10px;border-radius:3px;flex:none}
.cb-legend b{grid-column:2;font-weight:600;font-variant-numeric:tabular-nums}
.cb-late{color:var(--danger,#C94A3A)}
.cb-acts{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between}
.cb-wa{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 16px;border-radius:12px;border:1px solid var(--atlas,#0B6E4F);background:var(--atlas,#0B6E4F);color:var(--paper,#F7F5F0);font:inherit;font-size:14px;font-weight:600;cursor:pointer}
.cb-wa.again{background:transparent;color:var(--atlas,#0B6E4F)}
.cb-wa[disabled]{opacity:.45;cursor:not-allowed}
@media(max-width:560px){.cb-acts .cb-wa{flex:1 1 100%}}
.cb-note{margin:0;font-size:13px;color:var(--ink-3,#667);line-height:1.5}
.cb-sum{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:14px}
.cb-sum div{padding:10px 12px;border-radius:12px;background:var(--surface-2,rgba(10,15,13,.05))}
.cb-sum small{display:block;font-size:12px;color:var(--ink-3,#667)}.cb-sum b{font-size:16px;font-weight:600;font-variant-numeric:tabular-nums}
.cb-sec{margin:18px 0 8px;font-size:14px;font-weight:600}
.cb-ed{display:grid;gap:8px}
.cb-ed-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr) 40px;gap:6px;align-items:center}
.cb-ed-row .cb-ed-note{grid-column:1/3}
.cb-ed input{min-height:40px;padding:0 10px;border-radius:10px;border:1px solid var(--line,rgba(10,15,13,.16));font:inherit;font-size:14px;background:var(--paper,#F7F5F0);color:inherit;min-width:0}
.cb-ed-del{width:40px;height:40px;display:grid;place-items:center;border-radius:10px;border:1px solid var(--line,rgba(10,15,13,.12));background:transparent;color:var(--ink-3,#667);cursor:pointer}
.cb-ed-foot{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;font-size:13px}
.cb-err{color:var(--danger,#C94A3A)}
.cb-hist{list-style:none;margin:0;padding:0;display:grid}
.cb-hist li{display:flex;gap:10px;justify-content:space-between;padding:9px 0;border-top:1px solid var(--line,rgba(10,15,13,.08));font-size:13px}
.cb-hist li span:last-child{font-variant-numeric:tabular-nums;white-space:nowrap}
.cb-hist .pay{color:var(--atlas,#0B6E4F)}
.cb-btn{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 14px;border-radius:10px;border:1px solid var(--line,rgba(10,15,13,.16));background:transparent;font:inherit;font-size:14px;color:inherit;cursor:pointer}
.cb-btn.go{background:var(--atlas,#0B6E4F);border-color:var(--atlas,#0B6E4F);color:var(--paper,#F7F5F0)}
.cb-limit{display:flex;gap:8px;align-items:center}
.cb-langs{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.cb-langs .cb-btn{min-height:44px;border-color:transparent}.cb-langs .cb-btn[aria-pressed=true]{background:var(--surface-2,rgba(10,15,13,.07));font-weight:600}
.cb-limit input{min-height:40px;padding:0 10px;border-radius:10px;border:1px solid var(--line,rgba(10,15,13,.16));font:inherit;width:140px;background:var(--paper,#F7F5F0);color:inherit}
.kpg .cb-name{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;min-height:36px;padding:0 10px;margin-inline-start:-10px;border-radius:10px;cursor:pointer;font-family:inherit;font-size:14px;font-weight:500;line-height:1.2;color:var(--ink,#0A0F0D)}.kpg .cb-name:hover{background:var(--n-100)}
.kpg .cb-name:focus-visible{outline:2px solid var(--atlas,#0B6E4F);outline-offset:2px}
.kpg .cb-lang,.kpg .cb-sort{max-width:100%}
.kpg .cb-table .cb-lang [data-kpg-item]{padding-inline:7px}
.kpg .cb-table small{display:block;font-size:13px;font-weight:400;color:var(--n-500)}
@media(min-width:641px){
.kpg .cb-table{width:100%;border-collapse:collapse}
.kpg .cb-table th{padding:0 8px 10px;font-size:13px;font-weight:500;text-align:start;color:var(--n-500);border-bottom:1px solid var(--n-200)}
.kpg .cb-table td{padding:12px 8px;font-size:14px;vertical-align:middle;border-bottom:1px solid var(--n-100)}
.kpg .cb-table tr:last-child td{border-bottom:0}
.kpg .cb-table td.k,.kpg .cb-table th.k{text-align:end;white-space:nowrap}
.kpg .cb-table td.cb-n{white-space:nowrap}
.kpg .cb-table td.cb-act .kb{padding-inline:10px}
.cb-actcol{display:grid;gap:8px;justify-items:end}
@media(max-width:640px){.cb-actcol{justify-items:stretch}}
.kpg .cb-table td .kpg-badge{margin-inline-end:6px}
.kpg .cb-table th:first-child,.kpg .cb-table td:first-child{padding-inline-start:0}
.kpg .cb-table th:last-child,.kpg .cb-table td:last-child{padding-inline-end:0}
.kpg .cb-table td.cb-act{text-align:end;white-space:nowrap}
}
@media(max-width:640px){.kpg .cb-table td.cb-act{flex:1 1 100%;order:5}.kpg .cb-table td.cb-act .kb{width:100%}}
`;
    document.head.appendChild(style);
  }

  /* ── le carnet d'exemple (démo seulement) ── */
  /* Le carnet d'exemple suit les règles du serveur (functions/api/_credit-accounts.js
     present) : une échéance compte à sa date, une dette sans échéance compte
     depuis l'achat plus le délai de 30 jours. « En retard » et « À relancer »
     disent donc la même chose. */
  function demoBook() {
    const today = localDay(Date.now());
    const TERM = 30;
    const bucketOf = (late) => (late <= 0 ? 'notDue' : late <= 30 ? 'd1_30' : late <= 60 ? 'd31_60' : late <= 90 ? 'd61_90' : 'd90p');
    /* rows : [montant, jours avant l'échéance (négatif : passée)] ; loose : [montant, jours depuis l'achat]. */
    const c = (key, name, phone, rows, loose, extra) => {
      const buckets = { notDue: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90p: 0 };
      let daysLate = 0, dueCents = 0, nextDue = '';
      const dues = [];
      const add = (amount, due) => {
        const late = daysBetween(due, today);
        buckets[bucketOf(late)] += amount;
        daysLate = Math.max(daysLate, late);
        if (late >= 0) { dueCents += amount; dues.push(due); } else if (!nextDue || due < nextDue) nextDue = due;
      };
      const pending = rows.map(([amount, inDays], i) => ({ id: key + '-r' + i, amountCents: amount, originalCents: amount, dueDate: plusDays(today, inDays), note: '', origin: i ? 'owner' : 'till' }));
      pending.forEach((r) => add(r.amountCents, r.dueDate));
      loose.forEach(([amount, ago]) => add(amount, plusDays(plusDays(today, -ago), TERM)));
      const scheduled = rows.reduce((n, [a]) => n + a, 0), unscheduled = loose.reduce((n, [a]) => n + a, 0);
      return { source: 'carnet', key, name, phone, owedCents: scheduled + unscheduled, scheduledCents: scheduled, unscheduledCents: unscheduled,
        limitCents: null, lang: '', remindedTs: 0, remindedDay: '', rev: 1, hasSchedule: rows.length > 0, lastPayTs: Date.now() - 6 * DAY,
        daysLate, buckets, nextDue, dueCents, dueDate: dues.sort()[0] || '', unapproved: 0, pending, ...extra };
    };
    const customers = [
      c('d-rkia', 'Mme Rkia', '0661442187', [[12000, -4], [5400, 26]], [], { lang: 'darija', limitCents: 30000 }),
      c('d-driss', 'Hajj Driss', '0670331209', [[9800, 0]], [], { lang: 'ar' }),
      c('d-cafe', 'Café Rif', '0539940321', [[100000, -38]], [[108000, 41]], { limitCents: 150000, unapproved: 1 }),
      c('d-mustapha', 'Mustapha (menuisier)', '0662784533', [], [[10300, 38]], {}),
      c('d-fatiha', 'Fatiha', '', [], [[2700, 6]], {}),
    ];
    const summary = { owedCents: 0, debtors: customers.length, buckets: { notDue: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90p: 0 }, dueToday: 0, dueTodayCents: 0, overLimit: 0, unapproved: 0 };
    for (const x of customers) {
      summary.owedCents += x.owedCents;
      for (const b of Object.keys(summary.buckets)) summary.buckets[b] += x.buckets[b];
      if (x.dueCents) { summary.dueToday++; summary.dueTodayCents += x.dueCents; }
      if (x.limitCents != null && x.owedCents > x.limitCents) summary.overLimit++;
      if (x.unapproved) summary.unapproved++;
    }
    return { today, termDays: TERM, summary, customers };
  }

  /* Rating 22, creditbook#A2 : chaque appel a une échéance (lecture 15 s,
     écriture 20 s) et ne jette jamais. Un réseau coupé ou une échéance rend
     { status: 0 } : la page dit « indisponible » / « non enregistré » au lieu
     de rester en lecture ou de laisser un enregistrement bloqué. */
  async function api(method, query, body) {
    const url = '/api/credit/book?merchant=' + encodeURIComponent(slug()) + (query || '');
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    let timer = null;
    const deadline = new Promise((resolve) => { timer = setTimeout(() => { try { ctl && ctl.abort(); } catch (_) {} resolve({ status: 0, body: { error: 'timeout' } }); }, method === 'GET' ? 15000 : 20000); });
    const call = (async () => {
      try {
        const res = await fetch(url, method === 'GET' ? { credentials: 'same-origin', headers: { Accept: 'application/json' }, signal: ctl?.signal }
          : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ merchant: slug(), ...body }), signal: ctl?.signal });
        const j = await res.json().catch(() => ({}));
        return { status: res.status, body: j || {} };
      } catch (_) { return { status: 0, body: { error: 'network' } }; }
    })();
    try { return await Promise.race([call, deadline]); } finally { clearTimeout(timer); }
  }

  async function load() {
    if (!real()) { state.demo = true; state.book = state.book && state.demo ? state.book : demoBook(); state.loaded = true; return; }
    state.demo = false;
    try {
      const r = await api('GET');
      if (r.status !== 200) throw new Error(r.body.error || String(r.status));
      state.book = r.body; state.error = '';
    } catch (e) {
      state.error = String(e && e.message || e);
    }
    state.loaded = true;
  }

  /* ── le rappel WhatsApp : un brouillon, jamais un envoi ── */
  const firstName = (name) => String(name || '').trim().split(/\s+/).slice(0, 2).join(' ');
  /* Un registre par modèle : l'arabe reste en arabe standard du début à la
     fin, la darija reste en darija. Les deux prochaines échéances suivent le
     montant dû, quand il y en a. */
  function waText(c, lang) {
    const latin = lang === 'fr' || lang === 'en', shop = shopName() || (lang === 'fr' ? 'votre commerce' : lang === 'en' ? 'your shop' : 'المحل');
    const amount = mad(c.dueCents || c.owedCents);
    const name = firstName(c.name);
    const date = c.dueDate || '';
    /* Une date convenue (une échéance) ou seulement le délai du commerce
       (dette sans échéance) : on ne dit pas « convenu » de ce qui ne l'a pas été. */
    const agreed = !!date && (c.pending || []).some((r) => r.dueDate === date);
    const loc = lang === 'fr' ? 'fr-FR' : lang === 'en' ? 'en-GB' : 'ar-MA-u-nu-latn';
    const coming = (c.pending || []).filter((r) => r.dueDate > ((state.book && state.book.today) || '')).slice(0, 2);
    const next = coming.map((r) => fmtDay(r.dueDate, loc) + ' · ' + mad(r.amountCents)).join(latin ? ', ' : '، ');
    const two = coming.length === 2;
    if (lang === 'ar') {
      return `السلام عليكم ${name}، نرجو أن تكونوا بخير. نذكّركم بلطف من ${shop} بأن مبلغ ${amount} ما زال مستحقًا${date ? (agreed ? `، وكان موعده المتفق عليه ${fmtDay(date, loc)}` : `، وهو مستحق منذ ${fmtDay(date, loc)}`) : ''}.${next ? ` ${two ? 'الموعدان القادمان' : 'الموعد القادم'}: ${next}.` : ''} مع خالص الشكر والتقدير.`;
    }
    if (lang === 'darija') {
      return `السلام ${name}، لاباس عليك؟ غير تذكير صغير من ${shop}: باقي ${amount} فالكريدي${date ? (agreed ? `، كنا متافقين على ${fmtDay(date, loc)}` : `، خاصو يتخلص من ${fmtDay(date, loc)}`) : ''}.${next ? ` ${two ? 'الموعدين الجايين' : 'الموعد الجاي'}: ${next}.` : ''} ملي تقدر الله يخليك، وشكرا بزاف.`;
    }
    if (lang === 'en') {
      return `Hello ${name}, I hope you are well. A gentle reminder from ${shop}: ${amount} is still to pay${date ? (agreed ? `, planned for ${fmtDay(date, loc)}` : `, since ${fmtDay(date, loc)}`) : ''}.${next ? ` Next payment${two ? 's' : ''}: ${next}.` : ''} Thank you, and have a lovely day.`;
    }
    return `Bonjour ${name}, j’espère que vous allez bien. Petit rappel de ${shop} : ${amount} reste${date ? (agreed ? ` à régler, prévu le ${fmtDay(date, loc)}` : ` à régler depuis le ${fmtDay(date, loc)}`) : ' à régler'}.${next ? ` ${two ? 'Prochaines échéances' : 'Prochaine échéance'} : ${next}.` : ''} Merci beaucoup et bonne journée.`;
  }
  /* 06… / 07… / 05… marocains → 2126…, +33… → 33… */
  function waNumber(phone) {
    let d = String(phone || '').replace(/\D/g, '');
    if (d.startsWith('00')) d = d.slice(2);
    if (d.length === 10 && d.startsWith('0')) d = '212' + d.slice(1);
    return d.length >= 8 ? d : '';
  }
  const langOf = (c) => c.lang || (window.KiwiI18n?.getLang?.() === 'ar' ? 'darija' : 'fr');
  /* La journée d'activité du commerce (5 h), donnée par le serveur. */
  const remindedToday = (c) => c.remindedTs > 0 && (c.remindedDay ? c.remindedDay === state.book?.today : localDay(c.remindedTs) === localDay(Date.now()));
  const findCustomer = (id) => (state.book?.customers || []).find((c) => idOf(c) === id) || null;

  /* ── l'affichage ── */
  function lateLabel(c) {
    if (c.dueDate && c.dueDate === state.book.today) return `<span class="kpg-badge warn">${esc(L('Dû aujourd’hui', 'Due today', 'مستحق اليوم'))}</span>`;
    if (c.daysLate > 0) return `<span class="kpg-badge bad">${esc(L(`${c.daysLate} j de retard`, `${c.daysLate} d late`, `تأخير ${arDays(c.daysLate, true)}`))}</span>`;
    if (c.nextDue) return `<span class="kpg-badge neutral">${esc(L('Prochaine échéance', 'Next due', 'الموعد القادم'))} · ${esc(fmtShort(c.nextDue))}</span>`;
    return '';
  }
  function langSeg(c) {
    const l = langOf(c);
    const b = (k, t) => `<button type="button" data-kpg-item class="${l === k ? 'on' : ''}" aria-pressed="${l === k}" data-action="credit-lang" data-arg="${esc(idOf(c) + '|' + k)}">${esc(t)}</button>`;
    return `<div class="cb-lang" data-kpg-lens role="group" aria-label="${esc(L('Langue du rappel', 'Reminder language', 'لغة التذكير'))}">${b('fr', 'FR')}${b('ar', 'عربي')}${b('darija', 'Darija')}${b('en', 'EN')}</div>`;
  }
  /* La même langue sur la fiche : un client sans échéance n'a pas de ligne « À relancer », et son relevé part d'ici. */
  const sheetLangs = (c) => `<div class="cb-langs" role="group" aria-label="${esc(L('Langue de ses messages', 'Language of their messages', 'لغة رسائله'))}">${[['fr', 'Français'], ['darija', 'الدارجة'], ['ar', 'العربية'], ['en', 'English']]
    .map(([k, t]) => `<button type="button" class="cb-btn" aria-pressed="${langOf(c) === k}" lang="${k === 'darija' ? 'ar' : k}" data-action="credit-lang" data-arg="${esc(idOf(c) + '|' + k)}">${t}</button>`).join('')}</div>`;
  const unapprovedPill = (c) => (c.unapproved > 0 ? `<span class="kpg-badge warn">${esc(L('Plafond dépassé sans accord', 'Limit passed without approval', 'تجاوز السقف دون موافقة'))}</span>` : '');
  const TH = (t, k) => `<th${k ? ' class="k"' : ''}>${esc(t)}</th>`;
  const cl = () => ({ cust: L('Client', 'Customer', 'زبون'), state: L('État', 'Status', 'الحالة'), due: L('À relancer', 'To remind', 'للتذكير'), lang: L('Langue', 'Language', 'اللغة'), owed: L('Total dû', 'Total owed', 'مجموع الديون'), limit: L('Plafond', 'Limit', 'السقف') });
  function dueCard(c) {
    const again = remindedToday(c);
    const phone = waNumber(c.phone);
    const k = cl();
    return `<tr>
      <td data-l="${esc(k.cust)}"><button type="button" class="cb-name" data-action="credit-open" data-arg="${esc(idOf(c))}">${esc(c.name || L('Client', 'Customer', 'زبون'))}</button></td>
      <td data-l="${esc(k.state)}">${lateLabel(c)}${unapprovedPill(c)}${again ? `<span class="kpg-badge good">${ic('check')}${esc(L('Relancé à', 'Reminded at', 'تم التذكير على'))} ${esc(fmtTime(c.remindedTs))}</span>` : ''}</td>
      <td class="k" data-l="${esc(k.due)}">${esc(mad(c.dueCents))}<small>${esc(L('sur', 'of', 'من أصل'))} ${esc(mad(c.owedCents))}</small></td>
      <td class="cb-act"><div class="cb-actcol">${langSeg(c)}<button type="button" class="kb sm${again ? ' again' : ''}" data-action="credit-wa" data-arg="${esc(idOf(c))}"${phone ? '' : ' disabled'} title="${esc(phone ? '' : L('Aucun numéro sur la fiche', 'No number on file', 'لا يوجد رقم'))}">${ic('chat')}${esc(again ? L('Relancer encore', 'Remind again', 'تذكير مرة أخرى') : L('Rappel WhatsApp', 'WhatsApp reminder', 'تذكير واتساب'))}</button></div></td>
    </tr>`;
  }
  function listRow(c) {
    const over = c.limitCents != null && c.owedCents > c.limitCents;
    const k = cl();
    const badges = `${lateLabel(c)}${c.unscheduledCents > 0 && c.hasSchedule ? `<span class="kpg-badge neutral">${esc(mad(c.unscheduledCents))} ${esc(L('sans date', 'without a date', 'بدون تاريخ'))}</span>` : ''}${over ? `<span class="kpg-badge warn">${esc(L('Au-dessus du plafond', 'Over the limit', 'فوق السقف'))}</span>` : ''}${unapprovedPill(c)}${c.source === 'client' ? `<span class="kpg-badge neutral">${esc(L('Compte client', 'Customer account', 'حساب الزبون'))}</span>` : ''}`;
    return `<tr>
      <td data-l="${esc(k.cust)}"><button type="button" class="cb-name" data-action="credit-open" data-arg="${esc(idOf(c))}">${esc(c.name || L('Client', 'Customer', 'زبون'))}</button></td>
      <td data-l="${esc(k.state)}"${badges ? '' : ' class="z"'}>${badges}</td>
      <td data-l="${esc(k.limit)}" class="cb-n${c.limitCents != null ? '' : ' z'}">${c.limitCents != null ? esc(mad(c.limitCents)) : ''}</td>
      <td class="k" data-l="${esc(k.owed)}">${esc(mad(c.owedCents))}</td>
    </tr>`;
  }
  function ageingCard(s) {
    const total = Object.values(s.buckets).reduce((n, v) => n + v, 0) || 1;
    return `<section class="kpg-card"><header class="kpg-card-head"><h2>${esc(L('Ancienneté des créances', 'Ageing', 'أعمار الديون'))}</h2></header>
      <div class="cb-age" role="img" aria-label="${esc(BUCKETS.map(([k, t]) => t() + ' ' + mad(s.buckets[k])).join(', '))}">${BUCKETS.map(([k]) => s.buckets[k] > 0 ? `<span class="cb-b-${k}" style="width:${(s.buckets[k] / total * 100).toFixed(2)}%"></span>` : '').join('')}</div>
      <div class="cb-legend">${BUCKETS.map(([k, t]) => `<div><i class="cb-b-${k}"></i><span>${esc(t())}</span><b>${esc(mad(s.buckets[k]))}</b></div>`).join('')}</div></section>`;
  }
  /* Un vrai pluriel, dans les trois langues (l'arabe accorde le nom au nombre). */
  function unapprovedLine(n) {
    const ar = n === 1 ? 'تجاوز زبون واحد' : n === 2 ? 'تجاوز زبونان' : `تجاوز ${n} ${n % 100 >= 3 && n % 100 <= 10 ? 'زبائن' : 'زبونًا'}`;
    return L(n === 1 ? '1 client est passé au-delà de son plafond sans l’accord d’un responsable, ces 30 derniers jours.'
      : `${n} clients sont passés au-delà de leur plafond sans l’accord d’un responsable, ces 30 derniers jours.`,
    n === 1 ? '1 customer went past their limit without a manager’s approval in the last 30 days.'
      : `${n} customers went past their limit without a manager’s approval in the last 30 days.`,
    `${ar} السقف دون موافقة مسؤول خلال الثلاثين يومًا الأخيرة.`);
  }
  function termCard(b) {
    const ledger = (() => { try { const W = window.KiwiTradeWorkspaces; return !!W?.config?.('credit') && (!W.oldBook || W.oldBook()); } catch (_) { return false; } })();
    return `<section class="kpg-card"><header class="kpg-card-head"><h2>${esc(L('Dette sans échéance', 'Debt without a date', 'دين بلا موعد'))}</h2></header>
      <p class="cb-note">${esc(L('Sans date convenue, une dette devient due ce nombre de jours après l’achat, puis entre dans « À relancer ».', 'Without an agreed date, a debt falls due this many days after the purchase, then joins “To remind”.', 'دون موعد متفق عليه، يصبح الدين مستحقًا بعد هذا العدد من الأيام من الشراء، ثم يدخل قائمة «للتذكير».'))}</p>
      <div class="cb-limit"><input inputmode="numeric" data-cb-term value="${esc(b.termDays == null ? 30 : b.termDays)}" aria-label="${esc(L('Délai en jours', 'Term in days', 'المهلة بالأيام'))}"><span>${esc(L('jours', 'days', 'يومًا'))}</span>
        <button type="button" class="kb sm" data-action="credit-term-save">${esc(L('Enregistrer', 'Save', 'حفظ'))}</button></div>
      ${ledger ? `<p class="cb-note"><button type="button" class="kb sm" data-action="credit-ledger">${esc(L('Ardoises et avances', 'Tabs and advances', 'الديون والتسبيقات'))}</button></p>` : ''}</section>`;
  }
  function render() {
    css();
    const b = state.book;
    let body;
    if (!state.loaded) body = `<p class="cb-note">${esc(L('Chargement du carnet…', 'Loading the credit book…', 'جارٍ تحميل دفتر الديون…'))}</p>`;
    else if (!b) body = `<div class="kx-empty" data-zone="content"><h3>${esc(state.error === 'forbidden' ? L('Le carnet de crédit s’ouvre avec le code du patron ou d’un gérant.', 'The credit book opens with the owner or a manager code.', 'يُفتح دفتر الديون برمز صاحب المحل أو المسيّر.') : L('Carnet indisponible pour le moment. Réessayez dans un instant.', 'Credit book unavailable right now. Try again in a moment.', 'دفتر الديون غير متاح حاليًا. حاول بعد قليل.'))}</h3></div>`;
    else {
      const s = b.summary;
      const late = s.buckets.d1_30 + s.buckets.d31_60 + s.buckets.d61_90 + s.buckets.d90p;
      const tab = (k, t) => `<button type="button" data-kpg-item class="${state.tab === k ? 'on' : ''}" aria-pressed="${state.tab === k}" data-action="credit-tab" data-arg="${k}">${esc(t)}</button>`;
      const sortB = (k, t) => `<button type="button" data-kpg-item class="${state.sort === k ? 'on' : ''}" aria-pressed="${state.sort === k}" data-action="credit-sort" data-arg="${k}">${esc(t)}</button>`;
      const k = cl();
      let main, tools = '';
      if (state.tab === 'due') {
        const due = b.customers.filter((c) => c.dueCents > 0).sort((x, y) => (Number(remindedToday(x)) - Number(remindedToday(y))) || y.daysLate - x.daysLate || y.dueCents - x.dueCents);
        main = due.length ? `<section class="kpg-card"><header class="kpg-card-head"><h2>${esc(L('À relancer', 'To remind', 'للتذكير'))}</h2><span>${esc(L('Le message s’ouvre dans WhatsApp, prêt à envoyer : rien ne part sans vous.', 'The message opens in WhatsApp, ready to send: nothing goes out without you.', 'تُفتح الرسالة في واتساب جاهزة للإرسال: لا شيء يُرسل بدونك.'))}</span></header>
            <table class="kpg-rows cb-table"><thead><tr>${TH(k.cust)}${TH(k.state)}${TH(k.due, 1)}<th>${esc(L('Rappel', 'Reminder', 'التذكير'))}</th></tr></thead><tbody>${due.map(dueCard).join('')}</tbody></table></section>`
          : `<div class="kx-empty"><h3>${esc(L('Personne à relancer aujourd’hui.', 'Nobody to remind today.', 'لا أحد للتذكير اليوم.'))}</h3></div>`;
      } else {
        const fold = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/gi, 'oe').toLowerCase(); /* « creme » finds « Crème » */
        const q = fold(state.query.trim());
        const rows = b.customers.filter((c) => c.owedCents > 0 || c.limitCents != null).filter((c) => !q || fold(c.name).includes(q) || String(c.phone).includes(q))
          .sort(state.sort === 'amount' ? (x, y) => y.owedCents - x.owedCents : (x, y) => y.daysLate - x.daysLate || y.owedCents - x.owedCents);
        tools = `<div class="kpg-toolbar" data-zone="toolbar"><label class="kpg-search"><svg class="cb-i" viewBox="0 -960 960 960" aria-hidden="true" fill="currentColor"><path d="${P.search}"/></svg><input type="search" data-cb-search value="${esc(state.query)}" placeholder="${esc(L('Chercher un client', 'Search a customer', 'ابحث عن زبون'))}" aria-label="${esc(L('Chercher un client', 'Search a customer', 'ابحث عن زبون'))}"></label>
          <div class="cb-sort" data-kpg-lens role="group" aria-label="${esc(L('Trier', 'Sort', 'ترتيب'))}">${sortB('late', L('Par retard', 'By lateness', 'حسب التأخر'))}${sortB('amount', L('Par montant', 'By amount', 'حسب المبلغ'))}</div></div>`;
        main = rows.length ? `<section class="kpg-card"><header class="kpg-card-head"><h2>${esc(L('Tous les débiteurs', 'All debtors', 'كل المدينين'))}</h2></header>
            <table class="kpg-rows cb-table"><thead><tr>${TH(k.cust)}${TH(k.state)}${TH(k.limit)}${TH(k.owed, 1)}</tr></thead><tbody>${rows.map(listRow).join('')}</tbody></table></section>`
          : `<div class="kx-empty"><h3>${esc(L('Aucun client ne vous doit d’argent.', 'No customer owes you money.', 'لا يوجد زبون مدين لك.'))}</h3></div>`;
      }
      body = `<div class="kpg-tabs" data-zone="tabs" data-kpg-lens role="group" aria-label="${esc(L('Sections du carnet', 'Credit book sections', 'أقسام الدفتر'))}">${tab('due', L('À relancer', 'To remind', 'للتذكير') + (s.dueToday ? ' (' + s.dueToday + ')' : ''))}${tab('all', L('Tous les débiteurs', 'All debtors', 'كل المدينين'))}</div>
        ${tools}
        ${state.demo ? `<div class="kpg-notice" data-zone="notice">${ic('info')}<div><b>${esc(L('Exemple', 'Example', 'مثال'))}</b><p>${esc(L('Votre vrai carnet apparaît ici dès la première vente à crédit.', 'Your real book shows here from the first credit sale.', 'يظهر دفترك الحقيقي هنا منذ أول بيع بالكريدي.'))}</p></div></div>` : ''}
        ${s.unapproved ? `<div class="kpg-notice warn" data-zone="notice">${ic('warn')}<div><b>${esc(L('Plafond dépassé', 'Limit exceeded', 'تجاوز السقف'))}</b><p>${esc(unapprovedLine(s.unapproved))}</p></div></div>` : ''}
        <div class="kx-kpi-strip" data-zone="figures">
          <div class="kx-kpi"><div class="l">${esc(L('Total dû', 'Total owed', 'مجموع الديون'))}</div><div class="v">${madU(s.owedCents)}</div></div>
          <div class="kx-kpi"><div class="l">${esc(L('Débiteurs', 'Debtors', 'المدينون'))}</div><div class="v">${esc(num(s.debtors, 0))}</div></div>
          <div class="kx-kpi${late ? ' warn' : ''}"><div class="l">${esc(L('En retard', 'Overdue', 'متأخر'))}</div><div class="v">${madU(late)}</div></div>
          <div class="kx-kpi"><div class="l">${esc(L('À relancer aujourd’hui', 'To remind today', 'للتذكير اليوم'))}</div><div class="v">${esc(num(s.dueToday, 0))}</div></div>
        </div>
        <div data-zone="content">${main}${ageingCard(s)}${termCard(b)}</div>`;
    }
    window.Kiwi.appPage('credit', {
      title: L('Carnet de crédit', 'Credit book', 'دفتر الديون'),
      subtitle: [shopFull(), L(`Délai ${state.book && state.book.termDays != null ? state.book.termDays : 30} jours`, `${state.book && state.book.termDays != null ? state.book.termDays : 30} day term`, `مهلة ${state.book && state.book.termDays != null ? state.book.termDays : 30} يومًا`)].filter(Boolean).join(' · '),
      actions: state.book ? `<button type="button" class="kb" data-action="credit-refresh">${ic('refresh')}${esc(L('Actualiser', 'Refresh', 'تحديث'))}</button>` : '',
      body: `<div class="cb-page" data-cb-page>${body}</div>`,
    });
    const search = document.querySelector('[data-cb-search]');
    if (search) search.addEventListener('input', () => {
      state.query = search.value;
      const at = search.selectionStart;
      render();
      const again = document.querySelector('[data-cb-search]');
      if (again) { again.focus(); try { again.setSelectionRange(at, at); } catch (_) {} }
    });
  }

  /* Après une attente, on ne redessine que si le carnet est encore à l'écran :
     appPage() y ramènerait quelqu'un qui est parti (24 déc. 2026). */
  const repaint = () => { if (window.Kiwi.activePage === 'credit') render(); };
  handlers['nav-credit'] = async () => {
    state.loaded = false;
    render();
    try { await load(); } catch (_) { state.loaded = true; }
    try { repaint(); } catch (_) {}
  };
  handlers['credit-refresh'] = async () => { await load(); repaint(); };
  handlers['credit-ledger'] = () => { try { window.KiwiTradeWorkspaces?.render?.('credit'); } catch (_) {} };
  handlers['credit-term-save'] = async () => {
    const input = document.querySelector('[data-cb-term]');
    const days = Number(String(input ? input.value : '').trim());
    if (!Number.isSafeInteger(days) || days < 0 || days > 365) { toast(L('Délai entre 0 et 365 jours', 'Term between 0 and 365 days', 'المهلة بين 0 و365 يومًا'), '', true); return; }
    if (state.demo) { state.book.termDays = days; toast(L('Démo : rien n’est enregistré', 'Demo: nothing is saved', 'عرض تجريبي: لا شيء يُحفظ'), ''); return; }
    const r = await api('POST', '', { action: 'settings', termDays: days });
    if (r.status === 200) { toast(L('Délai enregistré', 'Term saved', 'تم حفظ المهلة'), ''); await load(); repaint(); return; }
    toast(r.status === 403 ? L('Seul le patron fixe le délai', 'Only the owner sets the term', 'وحده صاحب المحل يحدد المهلة') : L('Délai non enregistré', 'Term not saved', 'لم تُحفظ المهلة'), '', true);
  };
  handlers['credit-tab'] = (el, arg) => { const k = typeof el === 'string' ? el : arg; state.tab = k === 'all' ? 'all' : 'due'; render(); };
  handlers['credit-sort'] = (el, arg) => { const k = typeof el === 'string' ? el : arg; state.sort = k === 'amount' ? 'amount' : 'late'; render(); };

  async function savePrefs(c, patch) {
    if (state.demo) return { ok: true, remindedTs: patch.reminded ? Date.now() : c.remindedTs };
    const r = await api('POST', '', { action: 'prefs', source: c.source, customer: c.key, ...patch });
    return r.status === 200 ? r.body : null;
  }
  handlers['credit-lang'] = async (el, arg) => {
    const raw = typeof el === 'string' ? el : arg;
    const [id, lang] = String(raw || '').split('|');
    const c = findCustomer(id);
    if (!c || !['fr', 'ar', 'darija', 'en'].includes(lang)) return;
    c.lang = lang;
    render();
    /* La fiche garde ce qui y est déjà tapé : seuls les quatre boutons changent. */
    state.drawer?.el?.querySelectorAll('.cb-langs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.arg === id + '|' + lang)));
    if (!await savePrefs(c, { lang })) toast(L('Langue non enregistrée', 'Language not saved', 'لم تُحفظ اللغة'), '', true);
  };
  handlers['credit-wa'] = async (el, arg) => {
    const c = findCustomer(typeof el === 'string' ? el : arg);
    if (!c) return;
    const num = waNumber(c.phone);
    if (!num) { toast(L('Aucun numéro sur la fiche', 'No number on file', 'لا يوجد رقم في البطاقة'), ''); return; }
    const lang = langOf(c);
    /* Ouvert tout de suite, dans le geste : un navigateur bloque une fenêtre
       ouverte après une attente. */
    try { window.open('https://wa.me/' + num + '?text=' + encodeURIComponent(waText(c, lang)), '_blank', 'noopener'); } catch (_) {}
    const out = await savePrefs(c, { reminded: true, lang });
    if (out) { c.remindedTs = out.remindedTs || Date.now(); c.remindedDay = state.book?.today || ''; c.lang = lang; repaint(); }
    else toast(L('Rappel ouvert, mais non noté', 'Reminder opened, but not recorded', 'فُتح التذكير لكن لم يُسجَّل'), '', true);
  };

  /* Le relevé : achats et règlements récents, le reste à régler du serveur,
     la prochaine échéance, dans la langue choisie pour le client. Un
     brouillon wa.me, rien n'est envoyé par Kiwi. */
  handlers['credit-statement'] = () => {
    const d = state.detail;
    if (!d) return;
    const c = d.customer;
    const num = waNumber(c.phone);
    if (!num) { toast(L('Aucun numéro sur la fiche', 'No number on file', 'لا يوجد رقم في البطاقة'), ''); return; }
    if (!STMT) { toast(L('Un instant, le relevé se prépare', 'One moment, the statement is loading', 'لحظة، الكشف قيد التحضير'), ''); return; }
    const text = STMT.statementText({ lang: langOf(findCustomer(state.open) || c), shop: shopName(), name: c.name, owedCents: c.owedCents,
      history: d.history || [], pending: c.pending || [], today: d.today || state.book?.today || '', money: mad });
    try { window.open('https://wa.me/' + num + '?text=' + encodeURIComponent(text), '_blank', 'noopener'); } catch (_) {}
  };

  /* ── la fiche d'un client : échéancier, plafond, historique ── */
  const toCents = (v) => { const n = Number(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };
  const draftTotal = () => (state.draft || []).reduce((n, r) => n + (toCents(r.amount) || 0), 0);
  const sig = (rows) => (rows || []).map((r) => [r.amount, r.dueDate, r.note].join('|')).join('\n');
  function drawerBody() {
    const d = state.detail, c = d.customer;
    const rows = state.draft;
    const over = draftTotal() - c.owedCents;
    const editor = rows ? `<div class="cb-ed" data-cb-editor data-was="${esc(sig(draftFrom(c)))}">
        ${rows.map((r, i) => `<div class="cb-ed-row">
          <input inputmode="decimal" data-cb-f="amount" data-i="${i}" value="${esc(r.amount)}" aria-label="${esc(L('Montant (MAD)', 'Amount (MAD)', 'المبلغ (درهم)'))}">
          <input type="date" data-cb-f="dueDate" data-i="${i}" value="${esc(r.dueDate)}" aria-label="${esc(L('Date', 'Date', 'التاريخ'))}">
          <button type="button" class="cb-ed-del" data-action="credit-row-del" data-arg="${i}" aria-label="${esc(L('Retirer la ligne', 'Remove the row', 'حذف السطر'))}">${ic('del')}</button>
          <input class="cb-ed-note" data-cb-f="note" data-i="${i}" value="${esc(r.note)}" maxlength="120" placeholder="${esc(L('Note (facultatif)', 'Note (optional)', 'ملاحظة (اختياري)'))}">
        </div>`).join('')}
        <div class="cb-ed-foot"><button type="button" class="cb-btn" data-action="credit-row-add">${ic('add')}${esc(L('Ajouter une échéance', 'Add a payment date', 'إضافة موعد'))}</button>
          <span data-cb-rest class="${over > 0 ? 'cb-err' : ''}">${over > 0 ? esc(L('Montant supérieur au solde du client', 'Amount above the customer balance', 'المبلغ أكبر من رصيد الزبون')) : esc(mad(-over) + ' ' + L('sans date', 'without a date', 'بدون تاريخ'))}</span></div>
        <div><button type="button" class="cb-btn go" data-action="credit-save"${state.saving ? ' disabled' : ''}>${esc(L('Enregistrer l’échéancier', 'Save the schedule', 'حفظ الجدول'))}</button></div>
      </div>`
      : c.owedCents > 0 ? `<p class="cb-note">${esc(L('Aucune échéance. Fixez des dates avec le client : chaque règlement noté à la caisse les solde dans l’ordre.', 'No payment dates yet. Agree dates with the customer: every payment taken at the till settles them in order.', 'لا مواعيد بعد. اتفق مع الزبون على مواعيد: كل دفعة تُسجَّل في الصندوق تُسدّدها بالترتيب.'))}</p>
        <button type="button" class="cb-btn go" data-action="credit-seed">${esc(L('Créer un échéancier', 'Create a schedule', 'إنشاء جدول دفع'))}</button>` : '';
    const hist = (d.history || []).map((h) => ({ ts: h.ts, label: h.kind === 'debt' ? (h.label || L('Achat à crédit', 'Credit purchase', 'شراء بالكريدي')) : L('Règlement', 'Payment', 'دفعة'), cents: h.kind === 'debt' ? h.cents : -h.cents }))
      .concat((d.events || []).filter((e) => !['collected', 'schedule', 'limit-used', 'settings'].includes(e.kind)).map((e) => ({ ts: e.ts, label: { 'limit-override': L('Plafond dépassé, accord de ', 'Limit passed, approved by ', 'تجاوز السقف بموافقة ') + (e.actor || ''), 'limit-unapproved': L('Vente au-delà du plafond, sans accord', 'Sale past the limit, no approval', 'بيع فوق السقف دون موافقة'), reminded: L('Rappel WhatsApp', 'WhatsApp reminder', 'تذكير واتساب'), promise: L('Promesse prise à la caisse', 'Promise taken at the till', 'وعد سُجّل في الصندوق'), limit: L('Plafond modifié', 'Limit changed', 'تغيير السقف') }[e.kind] || e.kind, cents: null })))
      .sort((a, b) => b.ts - a.ts).slice(0, 30);
    return `<div class="cb-sum" data-owed="${Number(c.owedCents) || 0}" data-late="${Number(c.daysLate) || 0}" data-last="${c.lastPayTs ? localDay(c.lastPayTs) : ''}" data-next="${esc(c.nextDue || '')}">
        <div><small>${esc(L('Doit', 'Owes', 'عليه'))}</small><b>${esc(mad(c.owedCents))}</b></div>
        <div><small>${esc(L('En retard', 'Overdue', 'متأخر'))}</small><b class="${c.daysLate > 0 ? 'cb-late' : ''}">${esc(c.daysLate > 0 ? L(c.daysLate + ' j', c.daysLate + ' d', arDays(c.daysLate)) : L('Non', 'No', 'لا'))}</b></div>
        <div><small>${esc(L('Dernier règlement', 'Last payment', 'آخر دفعة'))}</small><b>${esc(c.lastPayTs ? fmtShort(localDay(c.lastPayTs)) : '·')}</b></div>
        <div><small>${esc(L('Sans date', 'Without a date', 'بدون تاريخ'))}</small><b>${esc(mad(c.unscheduledCents))}</b></div>
      </div>
      <div class="cb-acts"><button type="button" class="cb-wa" data-action="credit-statement"${waNumber(c.phone) ? '' : ' disabled'} title="${esc(waNumber(c.phone) ? '' : L('Aucun numéro sur la fiche', 'No number on file', 'لا يوجد رقم'))}">${ic('chat')}${esc(L('Envoyer le relevé', 'Send the statement', 'إرسال كشف الحساب'))}</button></div>
      ${waNumber(c.phone) ? sheetLangs(findCustomer(state.open) || c) : ''}
      <h4 class="cb-sec">${esc(L('Échéancier', 'Payment schedule', 'جدول الدفع'))}</h4>${editor}
      ${(d.collected || []).length ? `<p class="cb-note">${esc(L('Déjà encaissé', 'Already collected', 'تم تحصيله'))} : ${d.collected.slice(0, 4).map((r) => esc(mad(r.originalCents) + ' · ' + fmtShort(r.dueDate))).join(', ')}</p>` : ''}
      <h4 class="cb-sec">${esc(L('Plafond de crédit', 'Credit limit', 'سقف الكريدي'))}</h4>
      <div class="cb-limit"><input inputmode="decimal" data-cb-limit value="${c.limitCents == null ? '' : esc(typed(c.limitCents))}" placeholder="${esc(L('Aucun', 'None', 'بدون'))}" aria-label="${esc(L('Plafond en MAD', 'Limit in MAD', 'السقف بالدرهم'))}">
        <button type="button" class="cb-btn" data-action="credit-limit-save">${esc(L('Enregistrer', 'Save', 'حفظ'))}</button></div>
      <p class="cb-note">${esc(L('Au-delà, la caisse demande le code d’un responsable.', 'Beyond it, the till asks for a manager code.', 'بعده، يطلب الصندوق رمز المسؤول.'))}</p>
      <h4 class="cb-sec">${esc(L('Historique', 'History', 'السجل'))}</h4>
      <ul class="cb-hist">${hist.map((h) => `<li data-ts="${Number(h.ts) || 0}" data-cents="${h.cents == null ? '' : h.cents}" data-t="${esc(h.label)}"><span>${esc(fmtWhen(h.ts))} · ${esc(h.label)}</span><span class="${h.cents != null && h.cents < 0 ? 'pay' : ''}">${h.cents == null ? '' : esc((h.cents < 0 ? '− ' : '+ ') + mad(Math.abs(h.cents)))}</span></li>`).join('') || `<li><span>${esc(L('Rien pour l’instant', 'Nothing yet', 'لا شيء بعد'))}</span><span></span></li>`}</ul>`;
  }
  function paintDrawer() {
    const host = state.drawer?.el?.querySelector('.kiwi-drawer-body');
    if (host) host.innerHTML = drawerBody();
  }
  /* « 11,50 », jamais « 11.5 » : ce qu'on relit dans une case s'écrit comme partout. */
  const typed = (cents) => { const n = (Number(cents) || 0) / 100; return n % 1 ? n.toFixed(2).replace('.', L(',', '.', ',')) : String(n); };
  function draftFrom(customer) {
    return customer.pending.length ? customer.pending.map((r) => ({ id: r.id, amount: typed(r.amountCents), dueDate: r.dueDate, note: r.note || '' })) : null;
  }
  handlers['credit-open'] = async (el, arg) => {
    const c = findCustomer(typeof el === 'string' ? el : arg);
    if (!c) return;
    state.open = idOf(c);
    if (state.demo) state.detail = { customer: c, seed: [{ amountCents: c.owedCents, dueDate: plusDays(state.book.today, 7) }], collected: [], history: [{ kind: 'debt', cents: c.owedCents, ts: Date.now() - 9 * DAY, label: L('Courses', 'Groceries', 'مشتريات') }], events: [] };
    else {
      const r = await api('GET', '&source=' + encodeURIComponent(c.source) + '&customer=' + encodeURIComponent(c.key));
      if (r.status !== 200) { toast(L('Fiche indisponible', 'Record unavailable', 'البطاقة غير متاحة'), '', true); return; }
      state.detail = r.body;
    }
    state.draft = draftFrom(state.detail.customer);
    state.drawer = window.Kiwi.drawer({ title: c.name || L('Client', 'Customer', 'زبون'), subtitle: c.phone || '', body: drawerBody(), width: 460 });
    state.drawer.el.addEventListener('input', (e) => {
      const f = e.target?.dataset?.cbF;
      if (!f || !state.draft) return;
      const row = state.draft[Number(e.target.dataset.i)];
      if (row) row[f] = e.target.value;
      const rest = state.drawer.el.querySelector('[data-cb-rest]');
      const over = draftTotal() - state.detail.customer.owedCents;
      if (rest) { rest.className = over > 0 ? 'cb-err' : ''; rest.textContent = over > 0 ? L('Montant supérieur au solde du client', 'Amount above the customer balance', 'المبلغ أكبر من رصيد الزبون') : mad(-over) + ' ' + L('sans date', 'without a date', 'بدون تاريخ'); }
    });
  };
  handlers['credit-seed'] = () => {
    const d = state.detail;
    if (!d) return;
    const seed = (d.seed && d.seed[0]) || { amountCents: d.customer.owedCents, dueDate: plusDays(state.book.today, 7) };
    state.draft = [{ id: '', amount: typed(seed.amountCents), dueDate: seed.dueDate, note: '' }];
    paintDrawer();
  };
  handlers['credit-row-add'] = () => {
    if (!state.draft) return;
    const rest = Math.max(0, state.detail.customer.owedCents - draftTotal());
    const last = state.draft.reduce((m, r) => (r.dueDate > m ? r.dueDate : m), state.book.today);
    state.draft.push({ id: '', amount: rest ? typed(rest) : '', dueDate: plusDays(last, last === state.book.today ? 7 : 30), note: '' });
    paintDrawer();
  };
  handlers['credit-row-del'] = (el, arg) => {
    const i = Number(typeof el === 'string' ? el : arg);
    if (!state.draft || !(i >= 0)) return;
    state.draft.splice(i, 1);
    paintDrawer();
  };
  async function reloadOpen() {
    await load();
    repaint();
    const c = state.open && findCustomer(state.open);
    if (c && !state.demo) {
      const r = await api('GET', '&source=' + encodeURIComponent(c.source) + '&customer=' + encodeURIComponent(c.key));
      if (r.status === 200) { state.detail = r.body; state.draft = draftFrom(r.body.customer); paintDrawer(); }
    }
  }
  handlers['credit-save'] = async () => {
    const d = state.detail;
    if (!d || !state.draft || state.saving) return;
    const rows = state.draft.map((r) => ({ ...(r.id ? { id: r.id } : {}), amountCents: toCents(r.amount), dueDate: r.dueDate, note: r.note }));
    if (rows.some((r) => !(r.amountCents > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(r.dueDate || ''))) { toast(L('Chaque ligne demande un montant et une date', 'Each row needs an amount and a date', 'كل سطر يحتاج مبلغًا وتاريخًا'), '', true); return; }
    if (draftTotal() > d.customer.owedCents) { toast(L('Montant supérieur au solde du client', 'Amount above the customer balance', 'المبلغ أكبر من رصيد الزبون'), '', true); return; }
    if (state.demo) { toast(L('Démo : rien n’est enregistré', 'Demo: nothing is saved', 'عرض تجريبي: لا شيء يُحفظ'), ''); return; }
    state.saving = true;
    const r = await api('POST', '', { action: 'schedule', source: d.customer.source, customer: d.customer.key, rows, baseRev: d.customer.rev });
    state.saving = false;
    if (r.status === 200) { toast(L('Échéancier enregistré', 'Schedule saved', 'تم حفظ الجدول'), ''); await reloadOpen(); return; }
    toast(r.body.error === 'credit-schedule-changed' ? L('La fiche a changé entre-temps, relue', 'The record changed meanwhile, reloaded', 'تغيّرت البطاقة، أُعيد تحميلها')
      : r.body.error === 'schedule-exceeds-balance' ? L('Montant supérieur au solde du client', 'Amount above the customer balance', 'المبلغ أكبر من رصيد الزبون')
      : L('Échéancier non enregistré', 'Schedule not saved', 'لم يُحفظ الجدول'), '', true);
    if (r.body.error === 'credit-schedule-changed') await reloadOpen();
  };
  handlers['credit-limit-save'] = async () => {
    const d = state.detail;
    const input = state.drawer?.el?.querySelector('[data-cb-limit]');
    if (!d || !input) return;
    const raw = String(input.value || '').trim();
    const limitCents = raw === '' ? null : toCents(raw);
    if (limitCents !== null && !(limitCents >= 0)) { toast(L('Plafond invalide', 'Invalid limit', 'سقف غير صالح'), '', true); return; }
    if (state.demo) { d.customer.limitCents = limitCents; toast(L('Démo : rien n’est enregistré', 'Demo: nothing is saved', 'عرض تجريبي: لا شيء يُحفظ'), ''); return; }
    const r = await api('POST', '', { action: 'limit', source: d.customer.source, customer: d.customer.key, limitCents });
    if (r.status === 200) { toast(L('Plafond enregistré', 'Limit saved', 'تم حفظ السقف'), ''); await reloadOpen(); return; }
    toast(r.status === 403 ? L('Seul le patron fixe un plafond', 'Only the owner sets a limit', 'وحده صاحب المحل يحدد السقف') : L('Plafond non enregistré', 'Limit not saved', 'لم يُحفظ السقف'), '', true);
  };
})();
