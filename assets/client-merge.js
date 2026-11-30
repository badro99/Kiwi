/* Même client · fusion manuelle de deux fiches, tableau de bord seulement.
 *
 * Owner, 30 nov. 2026 : un client déjà au carnet (saisi en caisse) s'inscrit
 * ensuite par le QR de la carte fidélité, et le carnet le compte deux fois.
 * Rien ne fusionne seul : le patron coche les deux fiches, voit les deux côte à
 * côte, choisit celle qu'il garde (et le nom, le téléphone, l'e-mail à garder),
 * puis confirme. Le serveur fait la fusion (functions/api/_client-merge.js) :
 * visites, dépenses, points et tampons additionnés sans compter deux fois un
 * même achat, carte Wallet et avoirs rattachés à la fiche gardée, l'autre
 * téléphone recopié dans les notes. Module ES chargé à la demande par
 * assets/clients-directory.js ; ce qu'il lit lui est passé en argument. */

import { deadlineFetch } from './request-deadline.mjs';

const L = {
  fr: { title: 'Même client', sub: 'Deux fiches pour la même personne. Choisissez celle à garder, l’autre y sera fusionnée.',
    pickSub: 'Choisissez l’autre fiche de cette personne.', search: 'Nom ou téléphone', likely: 'Probablement la même personne', none: 'Aucune autre fiche ne correspond.',
    keep: 'Fiche gardée', merged: 'Fusionnée', wallet: 'Carte fidélité QR', caisse: 'Caisse', dashboard: 'Tableau de bord', other: 'Fiche',
    since: 'Client depuis', visit: 'visite', visits: 'visites', points: 'points', stamps: 'tampons', name: 'Nom', phone: 'Téléphone', email: 'E-mail',
    choose: 'À garder', after: 'Après la fusion', otherPhone: 'L’autre numéro est recopié dans les notes.', otherEmail: 'L’autre e-mail est recopié dans les notes.',
    sum: 'Un achat déjà compté sur les deux fiches n’est compté qu’une fois.', wallet2: 'La carte fidélité suit la fiche gardée.',
    irreversible: 'La fusion ne peut pas être annulée.', cancel: 'Annuler', go: 'Fusionner les deux fiches', confirm: 'Confirmer la fusion',
    done: 'Fiches fusionnées', denied: 'Seuls le propriétaire et un responsable peuvent fusionner des fiches.', failed: 'Fusion impossible pour le moment. Réessayez.',
    conflict: 'Une des deux fiches a changé entre-temps. Actualisez puis réessayez.', uncertain: 'Fusion non confirmée. Actualisez le carnet avant de réessayer.' },
  en: { title: 'Same customer', sub: 'Two profiles for the same person. Choose the one to keep, the other is merged into it.',
    pickSub: 'Choose this person’s other profile.', search: 'Name or phone', likely: 'Probably the same person', none: 'No other profile matches.',
    keep: 'Kept profile', merged: 'Merged', wallet: 'QR loyalty card', caisse: 'Till', dashboard: 'Dashboard', other: 'Profile',
    since: 'Customer since', visit: 'visit', visits: 'visits', points: 'points', stamps: 'stamps', name: 'Name', phone: 'Phone', email: 'E-mail',
    choose: 'Keep', after: 'After the merge', otherPhone: 'The other number is copied into the notes.', otherEmail: 'The other e-mail is copied into the notes.',
    sum: 'A purchase counted on both profiles is counted once.', wallet2: 'The loyalty card follows the kept profile.',
    irreversible: 'A merge cannot be undone.', cancel: 'Cancel', go: 'Merge both profiles', confirm: 'Confirm merge',
    done: 'Profiles merged', denied: 'Only the owner or a manager can merge profiles.', failed: 'Merge unavailable right now. Try again.',
    conflict: 'One of the profiles changed meanwhile. Refresh and try again.', uncertain: 'Merge not confirmed. Refresh the book before retrying.' },
  ar: { title: 'نفس العميل', sub: 'ملفان لنفس الشخص. اختر الملف الذي تحتفظ به، وسيُدمج الآخر فيه.',
    pickSub: 'اختر الملف الآخر لهذا الشخص.', search: 'الاسم أو الهاتف', likely: 'على الأرجح نفس الشخص', none: 'لا يوجد ملف آخر مطابق.',
    keep: 'الملف المحتفظ به', merged: 'سيُدمج', wallet: 'بطاقة الوفاء QR', caisse: 'الصندوق', dashboard: 'لوحة التحكم', other: 'ملف',
    since: 'عميل منذ', visit: 'زيارة', visits: 'زيارات', points: 'نقاط', stamps: 'أختام', name: 'الاسم', phone: 'الهاتف', email: 'البريد',
    choose: 'للاحتفاظ', after: 'بعد الدمج', otherPhone: 'يُنسخ الرقم الآخر في الملاحظات.', otherEmail: 'يُنسخ البريد الآخر في الملاحظات.',
    sum: 'الشراء المحسوب في الملفين يُحسب مرة واحدة.', wallet2: 'بطاقة الوفاء تتبع الملف المحتفظ به.',
    irreversible: 'لا يمكن التراجع عن الدمج.', cancel: 'إلغاء', go: 'دمج الملفين', confirm: 'تأكيد الدمج',
    done: 'تم دمج الملفين', denied: 'الدمج للمالك أو المسؤول فقط.', failed: 'تعذر الدمج حالياً. أعد المحاولة.',
    conflict: 'تغيّر أحد الملفين في الأثناء. حدّث ثم أعد المحاولة.', uncertain: 'الدمج غير مؤكد. حدّث الدفتر قبل إعادة المحاولة.' },
};
export const sameClientLabels = (lang) => L[lang] || L.fr;

const CSS = '.sm-sub{color:var(--n-500);font-size:13.5px;line-height:1.5;margin:0 0 14px;}'
  + '.sm-pair{display:grid;grid-template-columns:1fr 1fr;gap:10px;}'
  + '.sm-card{position:relative;display:flex;flex-direction:column;gap:6px;padding:14px;border:1px solid var(--n-200);border-radius:16px;background:var(--surface);cursor:pointer;min-width:0;}'
  + '.sm-card input{position:absolute;opacity:0;pointer-events:none;}'
  + '.sm-card.on{border-color:var(--atlas);box-shadow:0 0 0 2px color-mix(in srgb,var(--atlas) 30%,transparent);}'
  + '.sm-card:focus-within{outline:2px solid var(--atlas);outline-offset:2px;}'
  + '.sm-src{align-self:flex-start;font-size:11px;font-weight:600;padding:3px 9px;border-radius:999px;background:var(--n-100);color:var(--n-600);}'
  + '.sm-src.wallet{background:var(--mint-soft,#E3F7EC);color:#075238;}'
  + '.sm-nm{font-weight:600;font-size:15px;overflow-wrap:anywhere;}'
  + '.sm-ln{font-size:13px;color:var(--n-600);overflow-wrap:anywhere;font-variant-numeric:tabular-nums;}'
  + '.sm-st{font-size:12.5px;color:var(--n-500);font-variant-numeric:tabular-nums;}'
  + '.sm-role{margin-top:4px;font-size:12px;font-weight:600;color:var(--n-500);}.sm-card.on .sm-role{color:var(--atlas);}'
  + '.sm-fields{margin-top:14px;display:flex;flex-direction:column;gap:10px;}'
  + '.sm-field{display:flex;flex-direction:column;gap:6px;font-size:12.5px;color:var(--n-600);}'
  + '.sm-opts{display:flex;flex-wrap:wrap;gap:6px;}'
  + '.sm-opt{border:1px solid var(--n-200);background:var(--surface);color:var(--ink);border-radius:999px;padding:7px 12px;font:inherit;font-size:13px;cursor:pointer;max-width:100%;overflow-wrap:anywhere;text-align:start;min-height:36px;}'
  + '.sm-opt[aria-pressed="true"]{border-color:var(--atlas);background:color-mix(in srgb,var(--atlas) 10%,transparent);color:var(--atlas);font-weight:600;}'
  + '.sm-after{margin-top:14px;padding:12px 14px;border-radius:14px;background:var(--n-100);font-size:13px;line-height:1.55;}'
  + '.sm-after b{display:block;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--n-500);margin-bottom:4px;}'
  + '.sm-after .sm-tot{font-weight:600;color:var(--ink);font-variant-numeric:tabular-nums;}'
  + '.sm-warn{margin:12px 0 0;font-size:12.5px;color:var(--n-500);}'
  + '.sm-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:16px;flex-wrap:wrap;}'
  + '.sm-q{width:100%;box-sizing:border-box;padding:11px 12px;border:1px solid var(--n-200);border-radius:10px;font-size:14px;background:var(--surface);color:var(--ink);}'
  + '.sm-list{display:flex;flex-direction:column;margin-top:10px;max-height:46vh;overflow:auto;border:1px solid var(--n-200);border-radius:14px;}'
  + '.sm-row{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:12px 14px;border:0;border-top:1px solid var(--n-200);background:var(--surface);color:var(--ink);font:inherit;font-size:13.5px;text-align:start;cursor:pointer;}'
  + '.sm-row:first-child{border-top:0;}.sm-row:hover{background:color-mix(in srgb,var(--atlas) 5%,var(--surface));}'
  + '.sm-row small{display:block;color:var(--n-500);font-size:12px;margin-top:2px;}'
  + '.sm-hint{font-size:11px;font-weight:600;color:var(--atlas);white-space:nowrap;}'
  + '.sm-empty{padding:18px;text-align:center;color:var(--n-500);font-size:13px;}'
  + '@media(max-width:560px){.sm-pair{grid-template-columns:1fr;}.sm-q{font-size:16px;}}';

const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const digits = (p) => String(p || '').replace(/\D/g, '').slice(-9);
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const firstName = (s) => fold(s).split(/\s+/)[0] || '';
const FIELDS = ['name', 'phone', 'email'];

/* Les deux valeurs sont-elles la même ? Un même numéro écrit autrement n'est pas un choix. */
export function sameValue(key, a, b) {
  if (key === 'phone') return digits(a) === digits(b);
  return fold(a) === fold(b);
}

/* La fiche gardée par défaut : celle qui n'est pas née d'une inscription QR (la
   plus ancienne histoire du client), sinon la plus ancienne, sinon la plus active. */
export function defaultKeep(a, b) {
  const wa = a.source === 'wallet', wb = b.source === 'wallet';
  if (wa !== wb) return wa ? b.id : a.id;
  const fa = Number(a.firstSeen) || Infinity, fb = Number(b.firstSeen) || Infinity;
  if (fa !== fb) return fa < fb ? a.id : b.id;
  return (Number(b.visits) || 0) > (Number(a.visits) || 0) ? b.id : a.id;
}

/* Ce que le serveur reçoit : la fiche absorbée (from), la gardée (to) et les champs
   pour lesquels le patron a choisi la valeur de la fiche absorbée (prefer). */
export function mergeRequest(keepId, a, b, picks) {
  const to = keepId === a.id ? a : b, from = to === a ? b : a;
  const prefer = FIELDS.filter((k) => picks && picks[k] === from.id && from[k] && !sameValue(k, from[k], to[k]));
  return { from: from.id, to: to.id, prefer };
}

/* Probablement la même personne : même numéro, ou même prénom. Ces fiches passent en tête. */
export function likelyTwin(a, b) {
  if (!a || !b || a.id === b.id) return false;
  if (digits(a.phone).length >= 8 && digits(a.phone) === digits(b.phone)) return true;
  if (a.email && fold(a.email) === fold(b.email)) return true;
  return !!firstName(a.name) && firstName(a.name) === firstName(b.name);
}

export function openSameClient(opts) {
  const { Kiwi, clients, book, lang, ids, fmt, currency, done } = opts;
  const T = sameClientLabels(lang);
  if (!document.getElementById('sm-css')) {
    const st = document.createElement('style'); st.id = 'sm-css'; st.textContent = CSS; document.head.appendChild(st);
  }
  const rows = clients.list(book);
  const byId = (id) => rows.filter((r) => r.id === id)[0];
  const a = byId(ids[0]), b = ids[1] && byId(ids[1]);
  if (!a) return null;
  return b ? compare(a, b) : pick(a);

  function pick(first) {
    const m = Kiwi.modal({ title: T.title, width: 520, body: '<p class="sm-sub">' + esc(T.pickSub) + '</p>'
      + '<input class="sm-q" type="search" autocomplete="off" placeholder="' + esc(T.search) + '" aria-label="' + esc(T.search) + '">'
      + '<div class="sm-list" role="list"></div>' });
    const q = m.el.querySelector('.sm-q'), list = m.el.querySelector('.sm-list');
    const paint = () => {
      const needle = fold(q.value), nd = digits(q.value);
      const found = rows.filter((r) => r.id !== first.id && (!needle
        || fold(r.name).indexOf(needle) >= 0 || (nd.length >= 3 && digits(r.phone).indexOf(nd) >= 0) || fold(r.email).indexOf(needle) >= 0))
        .sort((x, y) => (likelyTwin(first, y) ? 1 : 0) - (likelyTwin(first, x) ? 1 : 0)).slice(0, 40);
      list.innerHTML = found.length ? found.map((r) => '<button type="button" class="sm-row" role="listitem" data-sm-id="' + esc(r.id) + '"><span>'
        + esc(r.name || r.phone || r.id) + '<small>' + esc([r.phone, r.email].filter(Boolean).join(' · ')) + '</small></span>'
        + (likelyTwin(first, r) ? '<span class="sm-hint">' + esc(T.likely) + '</span>' : '') + '</button>').join('')
        : '<div class="sm-empty">' + esc(T.none) + '</div>';
    };
    q.addEventListener('input', paint);
    list.addEventListener('click', (e) => {
      const row = e.target.closest('[data-sm-id]'); if (!row) return;
      const other = byId(row.getAttribute('data-sm-id')); if (!other) return;
      m.close(); compare(first, other);
    });
    paint();
    setTimeout(() => { try { q.focus(); } catch (_) {} }, 60);
    return m;
  }

  function compare(x, y) {
    let keep = defaultKeep(x, y), armed = false, busy = false;
    const picks = {};
    const resetPicks = () => { FIELDS.forEach((k) => { picks[k] = keep; }); };
    resetPicks();
    const kept = () => (keep === x.id ? x : y), gone = () => (keep === x.id ? y : x);
    const src = (r) => (r.source === 'wallet' ? 'wallet' : r.source === 'caisse' ? 'caisse' : r.source === 'dashboard' ? 'dashboard' : 'other');
    const day = (ts) => { try { return ts ? new Date(ts).toLocaleDateString(lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; } catch (_) { return ''; } };
    const visits = (n) => (Number(n) || 0) + ' ' + ((Number(n) || 0) === 1 ? T.visit : T.visits);
    const loyalty = (r) => [(Number(r.points) || 0) ? fmt(r.points) + ' ' + T.points : '', (Number(r.stamps) || 0) ? (Number(r.stamps) || 0) + ' ' + T.stamps : ''].filter(Boolean).join(' · ');
    const card = (r) => '<label class="sm-card' + (r.id === keep ? ' on' : '') + '" data-sm-card="' + esc(r.id) + '">'
      + '<input type="radio" name="sm-keep" value="' + esc(r.id) + '"' + (r.id === keep ? ' checked' : '') + '>'
      + '<span class="sm-src ' + src(r) + '">' + esc(T[src(r)]) + '</span>'
      + '<span class="sm-nm">' + esc(r.name || '·') + '</span>'
      + (r.phone ? '<span class="sm-ln">' + esc(r.phone) + '</span>' : '') + (r.email ? '<span class="sm-ln">' + esc(r.email) + '</span>' : '')
      + '<span class="sm-st">' + visits(r.visits) + ' · ' + fmt(r.spend || 0) + ' ' + esc(currency) + (loyalty(r) ? ' · ' + loyalty(r) : '') + '</span>'
      + (r.firstSeen ? '<span class="sm-st">' + esc(T.since) + ' ' + esc(day(r.firstSeen)) + '</span>' : '')
      + '<span class="sm-role">' + esc(r.id === keep ? T.keep : T.merged) + '</span></label>';
    const choices = () => FIELDS.filter((k) => x[k] && y[k] && !sameValue(k, x[k], y[k])).map((k) => '<div class="sm-field"><span>' + esc(T[k]) + ' · ' + esc(T.choose) + '</span><div class="sm-opts">'
      + [kept(), gone()].map((r) => '<button type="button" class="sm-opt" data-sm-field="' + k + '" data-sm-from="' + esc(r.id) + '" aria-pressed="' + (picks[k] === r.id) + '">' + esc(r[k]) + '</button>').join('')
      + '</div></div>').join('');
    const value = (k) => { const own = picks[k] === x.id ? x : y, other = own === x ? y : x; return own[k] || other[k] || ''; };
    const after = () => {
      const points = (Number(x.points) || 0) + (Number(y.points) || 0), stamps = (Number(x.stamps) || 0) + (Number(y.stamps) || 0);
      const lost = ['phone', 'email'].filter((k) => x[k] && y[k] && !sameValue(k, x[k], y[k])).map((k) => ' ' + esc(k === 'phone' ? T.otherPhone : T.otherEmail)).join('');
      return '<div class="sm-after"><b>' + esc(T.after) + '</b>'
        + '<div class="sm-tot">' + esc(value('name') || '·') + (value('phone') ? ' · ' + esc(value('phone')) : '') + '</div>'
        + '<div class="sm-tot">' + visits((Number(x.visits) || 0) + (Number(y.visits) || 0)) + ' · '
        + fmt((Number(x.spend) || 0) + (Number(y.spend) || 0)) + ' ' + esc(currency)
        + (points ? ' · ' + fmt(points) + ' ' + T.points : '') + (stamps ? ' · ' + stamps + ' ' + T.stamps : '') + '</div>'
        + '<div>' + esc(T.sum) + lost + (x.source === 'wallet' || y.source === 'wallet' ? ' ' + esc(T.wallet2) : '') + '</div></div>';
    };
    const body = () => '<p class="sm-sub">' + esc(T.sub) + '</p><div class="sm-pair" role="radiogroup" aria-label="' + esc(T.keep) + '">' + card(x) + card(y) + '</div>'
      + '<div class="sm-fields">' + choices() + '</div>' + after()
      + '<p class="sm-warn">' + esc(T.irreversible) + '</p>'
      + '<div class="sm-actions"><button type="button" class="cd-exp" data-dismiss>' + esc(T.cancel) + '</button>'
      + '<button type="button" class="cd-exp cd-new" data-sm-go>' + esc(armed ? T.confirm : T.go) + '</button></div>';
    const m = Kiwi.modal({ title: T.title, width: 600, body: '<div class="sm-root">' + body() + '</div>' });
    const root = m.el.querySelector('.sm-root');
    const repaint = () => { root.innerHTML = body(); };
    root.addEventListener('change', (e) => {
      if (e.target.name !== 'sm-keep' || busy) return;
      keep = e.target.value; armed = false; resetPicks(); repaint();
      const r = root.querySelector('input[name="sm-keep"]:checked'); if (r) try { r.focus(); } catch (_) {}
    });
    root.addEventListener('click', async (e) => {
      const opt = e.target.closest('[data-sm-field]');
      if (opt && !busy) { picks[opt.getAttribute('data-sm-field')] = opt.getAttribute('data-sm-from'); armed = false; repaint(); return; }
      const go = e.target.closest('[data-sm-go]');
      if (!go || busy) return;
      if (!armed) { armed = true; repaint(); return; }
      busy = true; go.disabled = true;
      let response = null;
      try {
        response = await deadlineFetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ merchant: book, merge: mergeRequest(keep, x, y, picks) }) });
        const result = await response.json().catch(() => null);
        if (!response.ok || !result || result.ok !== true) throw new Error('merge-refused');
        if (clients.bookId() !== book) return;
        m.close();
        if (clients.pull) clients.pull(() => {});
        if (Kiwi.toast) Kiwi.toast(T.done, { type: 'success' });
        if (done) done(keep);
      } catch (_) {
        busy = false; armed = false; repaint();
        const status = response && response.status;
        /* Sans réponse lisible (délai, corps illisible), la fusion a pu passer : on ne dit pas « impossible ».
           Réessayer reste sûr, le serveur rejoue une fusion déjà faite. */
        if (Kiwi.toast) Kiwi.toast(status === 403 || status === 401 ? T.denied : status === 409 ? T.conflict : status && !response.ok ? T.failed : T.uncertain, { type: 'error' });
      }
    });
    return m;
  }
}
