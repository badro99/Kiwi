/* Hôtel · le poste de réception et sa passation.
 *
 * Chaque réceptionniste ouvre son poste avec un fond de caisse, encaisse au
 * comptoir (folios, départs : les ventes du canal « hotel »,
 * assets/hotel/folio-actions.js), puis le clôture : espèces comptées, écart, et
 * une note pour le poste suivant. Le poste suivant voit cette note en ouvrant
 * le sien et se voit proposer les espèces comptées comme fond.
 *
 *   · Le document `receptionshifts` vit sur le serveur (/api/store, hôtel
 *     seulement), partagé par les postes de la réception, écrit en
 *     comparer-et-échanger : un appareil qui écrit depuis une vieille copie est
 *     refusé et reçoit l'état courant, qu'il affiche.
 *   · Les totaux viennent des ventes que le tableau de bord connaît déjà
 *     (KiwiSales) : le canal « hotel », entre l'ouverture et maintenant, par
 *     moyen. Le restaurant de l'hôtel n'y entre pas.
 *   · Une clôture ne bloque jamais, écart compris (règle du propriétaire) :
 *     l'écart est écrit sur la passation, le patron le voit.
 *   · Les totaux se rafraîchissent en place (texte seulement) : on ne redessine
 *     pas le formulaire sous les doigts de la réceptionniste.
 *   · En démo, le document reste sur l'appareil.
 * tools/reception-shift-test.mjs, tools/reception-shift-browser-test.mjs */

export const FEATURE = 'receptionshifts';
export const KEEP = 60;

const T = {
  'Poste de réception': ['Front desk shift', 'وردية الاستقبال'],
  'Aucun poste ouvert': ['No shift open', 'لا توجد وردية مفتوحة'],
  'Ouvrir mon poste': ['Open my shift', 'افتح ورديتي'],
  'Réceptionniste': ['Receptionist', 'موظف الاستقبال'],
  'Fond de caisse (MAD)': ['Opening cash (MAD)', 'رصيد الصندوق الافتتاحي (درهم)'],
  '{name} tient la réception depuis {time}': ['{name} has been on the desk since {time}', '{name} في الاستقبال منذ {time}'],
  'Fond': ['Float', 'الرصيد الافتتاحي'],
  'Espèces': ['Cash', 'نقداً'],
  'Carte': ['Card', 'بطاقة'],
  'Autres': ['Other', 'أخرى'],
  'encaissements': ['payments', 'عمليات تحصيل'],
  'Clôturer et passer la main': ['Close and hand over', 'أغلق وسلّم الوردية'],
  'Espèces attendues': ['Expected cash', 'النقد المتوقع'],
  'Espèces comptées (MAD)': ['Cash counted (MAD)', 'النقد المعدود (درهم)'],
  'Écart': ['Difference', 'الفرق'],
  'Note pour le poste suivant': ['Note for the next shift', 'ملاحظة للوردية التالية'],
  'Ex. Ch. 12 part à 6h, taxi réservé': ['E.g. Room 12 leaves at 6am, taxi booked', 'مثلاً: الغرفة 12 تغادر الساعة 6، سيارة الأجرة محجوزة'],
  'Annuler': ['Cancel', 'إلغاء'],
  'Clôturer le poste': ['Close the shift', 'أغلق الوردية'],
  'Dernière passation · {name} · {when}': ['Last handover · {name} · {when}', 'آخر تسليم · {name} · {when}'],
  'Note du poste précédent': ['Note from the previous shift', 'ملاحظة الوردية السابقة'],
  'Espèces comptées': ['Cash counted', 'النقد المعدود'],
  'Poste ouvert': ['Shift opened', 'فُتحت الوردية'],
  'Poste clôturé · écart {gap}': ['Shift closed · difference {gap}', 'أُغلقت الوردية · الفرق {gap}'],
  'Poste clôturé': ['Shift closed', 'أُغلقت الوردية'],
  'Le poste vient de changer sur un autre appareil. Voici son état.': ['The shift just changed on another device. Here is where it stands.', 'تغيّرت الوردية للتو على جهاز آخر. هذه حالتها الآن.'],
  'Poste non enregistré. Vérifiez la connexion et réessayez.': ['Shift not saved. Check the connection and try again.', 'لم تُحفظ الوردية. تحقق من الاتصال وأعد المحاولة.'],
  'Poste de réception indisponible pour le moment.': ['Front desk shift unavailable right now.', 'وردية الاستقبال غير متاحة حالياً.'],
  'Comptez les espèces avant de clôturer.': ['Count the cash before closing.', 'عُدّ النقد قبل الإغلاق.'],
};
const lang = () => { const l = globalThis.window?.KiwiI18n?.getLang?.() || 'fr'; return l === 'en' || l === 'ar' ? l : 'fr'; };
export function say(fr, vars) {
  const l = lang(), row = T[fr];
  let s = l === 'fr' || !row ? fr : row[l === 'en' ? 0 : 1];
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] == null ? m : String(vars[k])));
  return s;
}
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const centsOf = (s) => (s && s.amountCents != null ? Math.round(Number(s.amountCents)) : Math.round((Number(s && s.amount) || 0) * 100));
const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
export const money = (cents) => (Math.round(Number(cents) || 0) / 100).toLocaleString(lang() === 'ar' ? 'ar-MA' : lang() === 'en' ? 'en-GB' : 'fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + ' MAD';
const signed = (cents) => (cents > 0 ? '+' : cents < 0 ? '−' : '') + money(Math.abs(cents));
const hm = (ts) => { const d = new Date(Number(ts) || 0); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
const when = (ts) => { const d = new Date(Number(ts) || 0); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + ' ' + hm(ts); };

/* ─── le document, en fonctions pures ─────────────────────────────────── */
export function emptyDoc(doc) {
  return { open: doc && doc.open ? doc.open : null, log: doc && Array.isArray(doc.log) ? doc.log : [] };
}
export function openShift(doc, { by, floatCents, at }) {
  const d = emptyDoc(doc);
  return { open: { id: 'shift-' + Math.round(Number(at) || Date.now()), by: clean(by, 80) || 'Réception',
    floatCents: Math.max(0, Math.round(Number(floatCents) || 0)), openedAt: Math.round(Number(at) || Date.now()) }, log: d.log };
}
/* Les encaissements de la réception pendant le poste : canal « hotel », par moyen. */
export function shiftTotals(sales, from, to) {
  const out = { cashCents: 0, cardCents: 0, otherCents: 0, count: 0 };
  (Array.isArray(sales) ? sales : []).forEach((s) => {
    const ts = Number(s && s.ts) || 0, c = centsOf(s);
    if (!s || s.channel !== 'hotel' || !(c > 0) || ts < from || ts > to) return;
    if (s.method === 'cash') out.cashCents += c; else if (s.method === 'card' || s.method === 'tap') out.cardCents += c; else out.otherCents += c;
    out.count += 1;
  });
  return out;
}
export function closeShift(doc, { by, countedCents, note, at, totals }) {
  const d = emptyDoc(doc);
  if (!d.open) return d;
  const t = totals || { cashCents: 0, cardCents: 0, otherCents: 0, count: 0 };
  const expected = d.open.floatCents + t.cashCents, counted = Math.max(0, Math.round(Number(countedCents) || 0));
  const record = { id: d.open.id, by: d.open.by, closedBy: clean(by, 80) || d.open.by, openedAt: d.open.openedAt, closedAt: Math.round(Number(at) || Date.now()),
    floatCents: d.open.floatCents, cashCents: t.cashCents, cardCents: t.cardCents, otherCents: t.otherCents, count: t.count,
    expectedCents: expected, countedCents: counted, gapCents: counted - expected, note: clean(note, 500) };
  return { open: null, log: [record].concat(d.log.filter((x) => x && x.id !== record.id)).slice(0, KEEP) };
}
export const suggestedFloat = (doc) => { const last = emptyDoc(doc).log[0]; return last ? Math.max(0, Number(last.countedCents) || 0) : 0; };

/* ─── l'accès au document ─────────────────────────────────────────────── */
function io(deps) {
  const w = globalThis.window || {};
  const real = deps.real != null ? deps.real : !!(w.KiwiEnv && w.KiwiEnv.isReal && w.KiwiEnv.isReal());
  const slug = deps.slug || (w.KiwiCloudDoc && w.KiwiCloudDoc.currentSlug && w.KiwiCloudDoc.currentSlug()) || '';
  const KEY = 'kiwiReceptionShifts:demo';
  if (!real) {
    return {
      async load() { let d = null; try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) {} return { doc: emptyDoc(d && d.doc), rev: (d && d.rev) || 0 }; },
      async save(doc, rev) { try { localStorage.setItem(KEY, JSON.stringify({ doc, rev: rev + 1 })); } catch (_) {} return { ok: true, rev: rev + 1, doc }; },
    };
  }
  const f = deps.fetch || ((...a) => fetch(...a));
  return {
    async load() {
      const r = await f('/api/store?merchant=' + encodeURIComponent(slug) + '&feature=' + FEATURE, { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(b.error || 'http-' + r.status), { code: b.error || 'http-' + r.status });
      return { doc: emptyDoc(b.data), rev: Number(b.rev) || 0 };
    },
    async save(doc, rev) {
      const r = await f('/api/store', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ merchant: slug, feature: FEATURE, data: doc, baseRev: rev }) });
      const b = await r.json().catch(() => ({}));
      if (r.status === 409 && b.error === 'stale') return { ok: false, stale: true, rev: Number(b.rev) || 0, doc: emptyDoc(b.data) };
      if (!r.ok) return { ok: false };
      return { ok: true, rev: Number(b.rev) || rev + 1, doc: b.data ? emptyDoc(b.data) : doc }; // le serveur refait la clôture (fond, heure, encaissements) : on garde sa version
    },
  };
}

/* ─── la carte, en haut de la page Réception ──────────────────────────── */
const CSS = '.hx-shift{display:grid;gap:10px}.hx-shift-title{margin:0;font-size:18px;font-weight:600;line-height:1.3}'
  + '.hx-shift-sub{font-size:13px;line-height:1.5;color:var(--ink-2,#3d4541)}.hx-shift-sub b{font-weight:600;color:var(--ink,#0A0F0D)}.hx-shift-sum{font-size:14px}'
  + '.hx-shift-note{margin:4px 0 0;padding:8px 12px;border-inline-start:3px solid var(--atlas,#0B6E4F);background:color-mix(in srgb,var(--atlas,#0B6E4F) 7%,transparent);border-radius:8px;font-size:13px;line-height:1.5;color:var(--ink,#0A0F0D)}'
  + '.hx-shift-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px}.hx-shift-wide{grid-column:1/-1}'
  + '.hx-shift-form textarea{width:100%;box-sizing:border-box;font:inherit;padding:10px 12px;border-radius:10px;border:1px solid var(--line,rgba(10,15,13,.14));background:transparent;color:inherit;resize:vertical}'
  + '.hx-shift-actions{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}.hx-shift>.hx-btn{justify-self:start}';
function styleOnce() {
  if (typeof document === 'undefined' || document.getElementById('hx-shift-css')) return;
  const st = document.createElement('style'); st.id = 'hx-shift-css'; st.textContent = CSS; document.head.appendChild(st);
}
/* La page Réception se redessine quand ses données changent : la carte est
   remontée, mais garde le document déjà lu (30 s) et ce que la réceptionniste
   a tapé, pour ne rien lui effacer sous les doigts. */
const memo = { key: '', doc: null, rev: 0, at: 0, closing: false, typed: {} };
export function forget() { memo.doc = null; memo.rev = 0; memo.at = 0; memo.closing = false; memo.typed = {}; }
export function mount(host, deps = {}) {
  if (!host || host.__kiwiShift) return host && host.__kiwiShift;
  styleOnce();
  const w = globalThis.window || {};
  /* Un autre hôtel (vue opérateur) : rien de la mémoire du précédent. */
  const key = deps.slug || (w.KiwiCloudDoc && w.KiwiCloudDoc.currentSlug && w.KiwiCloudDoc.currentSlug()) || '';
  if (memo.key !== key) { forget(); memo.key = key; }
  const store = io(deps);
  const sales = deps.sales || (() => { try { return (w.KiwiSales && w.KiwiSales.list && w.KiwiSales.list()) || []; } catch (_) { return []; } });
  const who = deps.who || (() => clean(w.__kiwiStaffName || (w.KiwiMe && w.KiwiMe.name) || '', 80));
  const toast = deps.toast || ((m, o) => { try { w.Kiwi && w.Kiwi.toast && w.Kiwi.toast(m, o); } catch (_) {} });
  const now = deps.now || (() => Date.now());
  let doc = emptyDoc(memo.doc), rev = memo.rev, closing = memo.closing, busy = false, timer = null;
  const keep = () => { memo.doc = doc; memo.rev = rev; memo.at = Date.now(); memo.closing = closing; };
  const typed = (k, fallback) => (memo.typed[k] != null ? memo.typed[k] : fallback);

  const totalsNow = () => (doc.open ? shiftTotals(sales(), doc.open.openedAt, now()) : null);
  const figures = (t) => `${say('Fond')} <b data-hxs-float>${esc(money(doc.open.floatCents))}</b> · ${say('Espèces')} <b data-hxs-cash>${esc(money(t.cashCents))}</b> · ${say('Carte')} <b data-hxs-card>${esc(money(t.cardCents))}</b>${t.otherCents ? ` · ${say('Autres')} <b>${esc(money(t.otherCents))}</b>` : ''} · <span data-hxs-count>${t.count}</span> ${say('encaissements')}`;
  const lastHtml = (h) => h ? `<div class="hx-shift-last" data-hxs-last>
      <div class="hx-shift-sub">${esc(say('Dernière passation · {name} · {when}', { name: h.closedBy || h.by, when: when(h.closedAt) }))} · ${esc(say('Espèces comptées'))} ${esc(money(h.countedCents))}${h.gapCents ? ` · ${esc(say('Écart'))} ${esc(signed(h.gapCents))}` : ''}</div>
      ${h.note ? `<blockquote class="hx-shift-note" data-hxs-prev-note>${esc(h.note)}</blockquote>` : ''}
    </div>` : '';

  function paint() {
    const last = doc.log[0];
    if (!doc.open) {
      host.innerHTML = `<div class="block hx-shift" data-hxs-state="closed">
        <span class="hx-kicker">${esc(say('Poste de réception'))}</span>
        <h3 class="hx-shift-title">${esc(say('Aucun poste ouvert'))}</h3>
        ${lastHtml(last)}
        <div class="hx-room-form hx-shift-form">
          <label><span>${esc(say('Réceptionniste'))}</span><input data-hxs-who maxlength="80" autocomplete="off" value="${esc(typed('who', who()))}"></label>
          <label><span>${esc(say('Fond de caisse (MAD)'))}</span><input data-hxs-float-in inputmode="decimal" dir="ltr" value="${esc(typed('float', String(suggestedFloat(doc) / 100)))}"></label>
        </div>
        <button type="button" class="hx-btn atlas" data-hxs-open${busy ? ' disabled' : ''}>${esc(say('Ouvrir mon poste'))}</button>
      </div>`;
      return;
    }
    const t = totalsNow(), expected = doc.open.floatCents + t.cashCents;
    host.innerHTML = `<div class="block hx-shift" data-hxs-state="open">
      <span class="hx-kicker">${esc(say('Poste de réception'))}</span>
      <h3 class="hx-shift-title">${esc(say('{name} tient la réception depuis {time}', { name: doc.open.by, time: hm(doc.open.openedAt) }))}</h3>
      <div class="hx-shift-sub" data-hxs-figures>${figures(t)}</div>
      ${last && last.note && last.closedAt <= doc.open.openedAt + 60000 ? `<div class="hx-shift-last"><div class="hx-shift-sub">${esc(say('Note du poste précédent'))}</div><blockquote class="hx-shift-note" data-hxs-prev-note>${esc(last.note)}</blockquote></div>` : ''}
      ${closing ? `<div class="hx-shift-sub hx-shift-sum">${esc(say('Espèces attendues'))} <b data-hxs-expected>${esc(money(expected))}</b> · ${esc(say('Écart'))} <b data-hxs-gap>·</b></div>
        <div class="hx-room-form hx-shift-form" data-hxs-close-form>
          <label><span>${esc(say('Espèces comptées (MAD)'))}</span><input data-hxs-count-in inputmode="decimal" dir="ltr" autocomplete="off" value="${esc(typed('count', ''))}"></label>
          <label class="hx-shift-wide"><span>${esc(say('Note pour le poste suivant'))}</span><textarea data-hxs-note maxlength="500" rows="2" placeholder="${esc(say('Ex. Ch. 12 part à 6h, taxi réservé'))}">${esc(typed('note', ''))}</textarea></label>
        </div>
        <div class="hx-shift-actions"><button type="button" class="hx-btn ghost" data-hxs-cancel>${esc(say('Annuler'))}</button><button type="button" class="hx-btn atlas" data-hxs-close${busy ? ' disabled' : ''}>${esc(say('Clôturer le poste'))}</button></div>`
        : `<button type="button" class="hx-btn ghost" data-hxs-closing>${esc(say('Clôturer et passer la main'))}</button>`}
    </div>`;
  }
  /* Les chiffres seuls, en place : le formulaire reste tel que la réceptionniste l'a laissé. */
  function refreshFigures() {
    if (!doc.open || !host.isConnected) return;
    const t = totalsNow(), box = host.querySelector('[data-hxs-figures]');
    if (box) box.innerHTML = figures(t);
    const exp = host.querySelector('[data-hxs-expected]'); if (exp) exp.textContent = money(doc.open.floatCents + t.cashCents);
    gapPreview();
  }
  function gapPreview() {
    const input = host.querySelector('[data-hxs-count-in]'), out = host.querySelector('[data-hxs-gap]');
    if (!input || !out || !doc.open) return;
    const raw = String(input.value || '').replace(',', '.').trim();
    if (!raw) { out.textContent = '·'; return; }
    const t = totalsNow();
    out.textContent = signed(Math.round(parseFloat(raw) * 100) - (doc.open.floatCents + t.cashCents));
  }
  async function write(next, okText) {
    busy = true;
    try {
      const r = await store.save(next, rev);
      if (r.ok) { doc = emptyDoc(r.doc); rev = r.rev; closing = false; memo.typed = {}; toast(okText, { type: 'success' }); }
      else if (r.stale) { doc = r.doc; rev = r.rev; closing = false; memo.typed = {}; toast(say('Le poste vient de changer sur un autre appareil. Voici son état.'), { type: 'warn' }); }
      else toast(say('Poste non enregistré. Vérifiez la connexion et réessayez.'), { type: 'warn' });
    } catch (_) { toast(say('Poste non enregistré. Vérifiez la connexion et réessayez.'), { type: 'warn' }); }
    busy = false; keep(); paint();
  }
  host.addEventListener('click', (e) => {
    if (busy) return;
    if (e.target.closest('[data-hxs-open]')) {
      const name = clean((host.querySelector('[data-hxs-who]') || {}).value, 80) || who();
      const fl = Math.round((parseFloat(String((host.querySelector('[data-hxs-float-in]') || {}).value || '0').replace(',', '.')) || 0) * 100);
      write(openShift(doc, { by: name, floatCents: fl, at: now() }), say('Poste ouvert'));
      return;
    }
    if (e.target.closest('[data-hxs-closing]')) { closing = true; keep(); paint(); const i = host.querySelector('[data-hxs-count-in]'); if (i) i.focus(); return; }
    if (e.target.closest('[data-hxs-cancel]')) { closing = false; memo.typed = {}; keep(); paint(); return; }
    if (e.target.closest('[data-hxs-close]')) {
      const raw = String((host.querySelector('[data-hxs-count-in]') || {}).value || '').replace(',', '.').trim();
      if (!raw || !(parseFloat(raw) >= 0)) { toast(say('Comptez les espèces avant de clôturer.'), { type: 'warn' }); return; }
      const totals = totalsNow(), counted = Math.round(parseFloat(raw) * 100);
      const next = closeShift(doc, { by: who() || doc.open.by, countedCents: counted, note: (host.querySelector('[data-hxs-note]') || {}).value, at: now(), totals });
      const gap = next.log[0].gapCents;
      write(next, gap ? say('Poste clôturé · écart {gap}', { gap: signed(gap) }) : say('Poste clôturé'));
    }
  });
  host.addEventListener('input', (e) => {
    const k = e.target.matches('[data-hxs-who]') ? 'who' : e.target.matches('[data-hxs-float-in]') ? 'float' : e.target.matches('[data-hxs-count-in]') ? 'count' : e.target.matches('[data-hxs-note]') ? 'note' : '';
    if (k) memo.typed[k] = e.target.value;
    if (k === 'count') gapPreview();
  });

  const fresh = memo.doc && Date.now() - memo.at < 30000;
  if (fresh) paint();
  else host.innerHTML = `<div class="block hx-shift" data-hxs-state="loading"><span class="hx-kicker">${esc(say('Poste de réception'))}</span></div>`;
  const ready = fresh ? Promise.resolve() : store.load().then((r) => { doc = r.doc; rev = r.rev; keep(); paint(); }, () => {
    host.innerHTML = `<div class="block hx-shift" data-hxs-state="error"><span class="hx-kicker">${esc(say('Poste de réception'))}</span><div class="hx-shift-sub">${esc(say('Poste de réception indisponible pour le moment.'))}</div></div>`;
  });
  timer = setInterval(() => { if (!host.isConnected) { clearInterval(timer); return; } refreshFigures(); }, deps.everyMs || 20000);
  host.__kiwiShift = { ready, refresh: refreshFigures, state: () => ({ doc, rev }) };
  return host.__kiwiShift;
}
