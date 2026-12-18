/* Kiwi · pressing · collection and delivery rounds (Fable, 2 Dec 2026, scorecard 917).
 *
 * The page used to say « no rounds yet ». A pressing now plans its passages:
 * a COLLECTE (fetch the clothes at the customer's) or a LIVRAISON (bring a
 * ready order back), each with an address, a day and a slot. Passages of the
 * same day and slot form a round; the round goes to the driver as one
 * WhatsApp message (wa.me, free) listing the stops in order with a map link
 * for each address, and each stop is ticked « Fait » when done.
 *
 * Stored in the store document `pressing-rounds` (functions/api/store.js),
 * mirrored by KiwiCloudDoc like every shop document: the owner's phone and the
 * counter see the same rounds. A removed stop leaves a tombstone so a stale
 * copy cannot bring it back; done stops older than 30 days are dropped.
 * Mounted by assets/pressing-dashboard.js on its « Collecte & livraison » page. */

const FEATURE = 'pressing-rounds';
const PREFIX = 'kiwiPressingRounds:';
const KEEP_DAYS = 30;
const SLOTS = ['matin', 'aprem', 'soir'];
let state = null, cloud = null, host = null, ctx = null, draft = null;

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function L(fr, en, ar) { const l = (ctx && ctx.lang && ctx.lang()) || 'fr'; return l === 'en' ? en : l === 'ar' ? ar : fr; }
function slug() { try { return String((window.KiwiCloudDoc && window.KiwiCloudDoc.currentSlug && window.KiwiCloudDoc.currentSlug()) || (window.KiwiVenue && window.KiwiVenue.getVenue && window.KiwiVenue.getVenue()) || ''); } catch (_) { return ''; } }
const localKey = () => PREFIX + slug();
const uid = () => 'st-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
function today() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/* ── the document ── */
export function safeDoc(doc, now = Date.now()) {
  doc = doc && typeof doc === 'object' ? doc : {};
  const cut = now - KEEP_DAYS * 86400000;
  const stops = (Array.isArray(doc.stops) ? doc.stops : []).filter((s) => s && typeof s.id === 'string' && s.id)
    .map((s) => ({
      id: s.id.slice(0, 60), kind: s.kind === 'collecte' ? 'collecte' : 'livraison',
      name: String(s.name || '').slice(0, 80), phone: String(s.phone || '').slice(0, 24), address: String(s.address || '').slice(0, 300),
      day: DAY.test(s.day) ? s.day : '', slot: SLOTS.includes(s.slot) ? s.slot : 'matin', orderId: String(s.orderId || '').slice(0, 60),
      note: String(s.note || '').slice(0, 200), done: +s.done || 0, deleted: +s.deleted || 0, createdAt: +s.createdAt || 0, updatedAt: +s.updatedAt || 0,
    }))
    .filter((s) => !((s.done || s.deleted) && (s.updatedAt || 0) < cut));
  const driver = String((doc.settings && doc.settings.driverPhone) || '').slice(0, 24);
  return { stops: stops.slice(0, 600), settings: { driverPhone: driver } };
}
/* Two copies of the same shop: per stop, the latest change wins; a tombstone wins over an older edit. */
export function mergeDocs(a, b) {
  a = safeDoc(a); b = safeDoc(b);
  const by = Object.create(null);
  a.stops.concat(b.stops).forEach((s) => { const o = by[s.id]; if (!o || (s.updatedAt || 0) >= (o.updatedAt || 0)) by[s.id] = s; });
  return safeDoc({ stops: Object.keys(by).map((k) => by[k]), settings: { driverPhone: a.settings.driverPhone || b.settings.driverPhone } });
}
/* Rounds: the live stops grouped by day and slot, oldest first; a past day still open is « late ». */
export function rounds(doc, day = today()) {
  const live = safeDoc(doc).stops.filter((s) => !s.deleted && s.day);
  const groups = Object.create(null);
  live.forEach((s) => { const k = s.day + '|' + s.slot; (groups[k] = groups[k] || []).push(s); });
  return Object.keys(groups).map((k) => {
    const [d, slot] = k.split('|'), stops = groups[k].sort((x, y) => (x.createdAt || 0) - (y.createdAt || 0));
    const open = stops.filter((s) => !s.done).length;
    return { key: k, day: d, slot, stops, open, late: d < day && open > 0, past: d < day && !open };
  }).filter((r) => !r.past).sort((x, y) => (x.day + SLOTS.indexOf(x.slot)).localeCompare(y.day + SLOTS.indexOf(y.slot)));
}
/* wa.me wants international digits: a Moroccan 06/07 number becomes 2126/2127. */
export function waNumber(phone) {
  let d = String(phone || '').replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1); else if (d.startsWith('00')) d = d.slice(2); else if (/^0[5-7]\d{8}$/.test(d)) d = '212' + d.slice(1);
  return /^\d{8,15}$/.test(d) ? d : '';
}
const mapLink = (address) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(address);
function slotLabel(slot) {
  return slot === 'matin' ? L('Matin (9h-12h)', 'Morning (9-12)', 'صباحًا (9-12)') : slot === 'aprem' ? L('Après-midi (14h-18h)', 'Afternoon (2-6 pm)', 'بعد الظهر (14-18)') : L('Soir (18h-21h)', 'Evening (6-9 pm)', 'مساءً (18-21)');
}
function dayLabel(d) {
  const l = (ctx && ctx.lang && ctx.lang()) || 'fr';
  try { return new Date(d + 'T12:00:00').toLocaleDateString(l === 'en' ? 'en-GB' : l === 'ar' ? 'ar-MA-u-nu-latn' : 'fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }); } catch (_) { return d; }
}
const kindLabel = (k) => k === 'collecte' ? L('Collecte', 'Collection', 'جمع') : L('Livraison', 'Delivery', 'توصيل');
/* The driver's message: one round, its stops in order, a map link each. */
export function roundMessage(round, labels = { kind: kindLabel, slot: slotLabel, day: dayLabel }) {
  const lines = [L('Tournée', 'Round', 'جولة') + ' · ' + labels.day(round.day) + ' · ' + labels.slot(round.slot)];
  round.stops.filter((s) => !s.done).forEach((s, i) => {
    lines.push('', (i + 1) + '. ' + labels.kind(s.kind) + ' · ' + (s.name || '-') + (s.phone ? ' · ' + s.phone : '') + (s.orderId ? ' · ' + L('commande', 'order', 'طلب') + ' ' + s.orderId : ''));
    lines.push('   ' + s.address, '   ' + mapLink(s.address));
    if (s.note) lines.push('   ' + L('Note', 'Note', 'ملاحظة') + ' : ' + s.note);
  });
  return lines.join('\n');
}

/* ── storage ── */
function readLocal() { if (!slug()) return safeDoc(null); try { return safeDoc(JSON.parse(localStorage.getItem(localKey()) || 'null')); } catch (_) { return safeDoc(null); } }
function writeLocal(doc) { state = safeDoc(doc); if (slug()) { try { localStorage.setItem(localKey(), JSON.stringify(state)); } catch (_) {} } paint(); }
function save() { writeLocal(state); if (cloud) Promise.resolve(cloud.bind()).then(() => cloud.push(0)).catch(() => {}); }
function initCloud() {
  if (cloud || !window.KiwiCloudDoc || typeof window.KiwiCloudDoc.attach !== 'function') return;
  cloud = window.KiwiCloudDoc.attach({ feature: FEATURE, slug, localKey, read: () => state, write: writeLocal, merge: mergeDocs, isEmpty: (d) => !d || !(d.stops || []).length });
  Promise.resolve(cloud.bind()).catch(() => {});
}
function touch(id, patch) { const s = state.stops.find((x) => x.id === id); if (!s) return; Object.assign(s, patch, { updatedAt: Date.now() }); save(); }

/* ── the page ── */
function css() {
  if (document.getElementById('kiwi-pressing-rounds-css')) return;
  const s = document.createElement('style'); s.id = 'kiwi-pressing-rounds-css';
  /* Boutons, cartes, onglets et pastilles viennent du gabarit de page : ici seulement la grille des champs et les arrêts. */
  s.textContent = '.prd{display:grid;gap:16px;grid-template-columns:repeat(2,minmax(0,1fr));align-items:stretch}.prd>.kpg-card{margin-top:0!important}@media (max-width:1320px){.prd{grid-template-columns:minmax(0,1fr)}}'
    + '.prd-form{display:grid;gap:12px}.prd-form label{display:grid;gap:6px;font-size:13px;font-weight:500;color:var(--n-500)}'
    + '.prd-form input,.prd-form textarea,.prd-form select{min-height:42px;padding:8px 12px;border-radius:10px;border:1px solid var(--n-300);background:var(--surface);color:var(--ink);font:inherit;font-size:14px;box-sizing:border-box;width:100%}'
    + '.prd-form textarea{min-height:64px;resize:vertical}.prd-form .kb{justify-self:start}.prd-two{display:grid;grid-template-columns:1fr 1fr;gap:12px}@media (max-width:520px){.prd-two{grid-template-columns:1fr}}'
    + '.prd-round{display:grid;gap:8px;padding:16px;border-radius:12px;border:1px solid var(--n-200)}.prd-round+.prd-round{margin-top:12px}.prd-round.is-late{border-color:color-mix(in srgb,var(--warning) 45%,var(--n-200))}'
    + '.prd-round-head{display:flex;flex-wrap:nowrap;gap:8px 12px;align-items:center;justify-content:space-between}.prd-round-head>div:first-child{flex:1 1 auto;min-width:0}.prd-round-head>.prd-send{flex:0 0 auto;flex-wrap:nowrap}.prd-send .kb{white-space:nowrap}@media (max-width:520px){.prd-round-head{flex-wrap:wrap}.prd-round-head>div:first-child{flex:1 1 100%}.prd-round-head>.prd-send{flex:1 1 100%;justify-content:flex-end}}.prd-round-head b{font-size:14px;font-weight:600}.prd-round-head small{display:block;margin-top:2px;font-size:13px;color:var(--n-500)}'
    + '.prd-send{display:flex;gap:8px;align-items:center}'
    + '.prd-driver{display:grid;gap:6px;font-size:13px;font-weight:500;color:var(--n-500);margin-bottom:16px}'
    + '.prd-driver input{min-height:42px;width:100%;max-width:240px;padding:8px 12px;border-radius:10px;border:1px solid var(--n-300);background:var(--surface);color:var(--ink);font:inherit;font-size:14px;direction:ltr;box-sizing:border-box}'
    + '.prd-stop{display:grid;grid-template-columns:auto 1fr auto;gap:12px;align-items:start;padding:12px 0;border-top:1px solid var(--n-100)}.prd-stop.is-done{opacity:.55}'
    + '.prd-n{width:28px;height:28px;border-radius:50%;display:grid;place-items:center;background:var(--atlas);color:var(--paper,#F7F5F0);font-size:12px;font-weight:600}'
    + '.prd-stop p{margin:4px 0 0;font-size:13px;line-height:1.45;color:var(--n-500);overflow-wrap:anywhere}.prd-stop a:not(.kb){color:var(--atlas)}'
    + '.prd-stop .kpg-badge{margin-inline-end:8px}'
    + '.prd-acts{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}'
    + '.prd-empty{margin:0;font-size:14px;color:var(--n-500)}'
    + '@media (max-width:520px){.prd-stop{grid-template-columns:auto 1fr}.prd-acts{grid-column:2;justify-content:flex-start}}';
  document.head.appendChild(s);
}
/* Les quinze prochains jours : un menu dans la langue de la page, jamais un « mm/jj/aaaa » du navigateur. */
function dayOptions(current) {
  const out = [], base = new Date(); base.setHours(12, 0, 0, 0);
  for (let i = 0; i < 15; i++) { const d = new Date(base.getTime() + i * 86400000); out.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')); }
  if (DAY.test(current) && !out.includes(current)) out.unshift(current);
  return out.map((d) => '<option value="' + d + '"' + (d === current ? ' selected' : '') + '>' + esc(dayLabel(d)) + '</option>').join('');
}
function blankDraft() { return { kind: 'collecte', orderId: '', name: '', phone: '', address: '', day: today(), slot: 'matin', note: '' }; }

function formHTML() {
  const d = draft, ready = (ctx && ctx.readyOrders && ctx.readyOrders()) || [];
  const seg = (name, items, cur) => '<div data-kpg-lens role="group">' + items.map((x) => '<button type="button" data-kpg-item class="' + (x[0] === cur ? 'on' : '') + '" data-prd-' + name + '="' + x[0] + '" aria-pressed="' + (x[0] === cur) + '">' + esc(x[1]) + '</button>').join('') + '</div>';
  return '<section class="kpg-card"><div class="kpg-card-head"><h2>' + esc(L('Ajouter un passage', 'Add a stop', 'إضافة محطة')) + '</h2></div><div class="prd-form">'
    + seg('kind', [['collecte', L('Collecte chez le client', 'Collect at the customer', 'جمع عند الزبون')], ['livraison', L('Livraison d’une commande', 'Deliver an order', 'توصيل طلب')]], d.kind)
    + (d.kind === 'livraison' ? '<label>' + esc(L('Commande prête', 'Ready order', 'طلب جاهز')) + '<select data-prd-field="orderId"><option value="">' + esc(ready.length ? L('Choisir une commande prête (facultatif)', 'Pick a ready order (optional)', 'اختر طلبًا جاهزًا (اختياري)') : L('Aucune commande prête', 'No ready order', 'لا طلبات جاهزة')) + '</option>'
      + ready.map((o) => '<option value="' + esc(o.id) + '"' + (o.id === d.orderId ? ' selected' : '') + '>' + esc((o.ref ? o.ref + ' · ' : '') + (o.name || '')) + '</option>').join('') + '</select></label>' : '')
    + '<div class="prd-two"><label>' + esc(L('Client', 'Customer', 'الزبون')) + '<input data-prd-field="name" autocomplete="off" value="' + esc(d.name) + '"></label>'
    + '<label>' + esc(L('Téléphone', 'Phone', 'الهاتف')) + '<input data-prd-field="phone" type="tel" inputmode="tel" dir="ltr" value="' + esc(d.phone) + '"></label></div>'
    + '<label>' + esc(L('Adresse', 'Address', 'العنوان')) + '<textarea data-prd-field="address" rows="2">' + esc(d.address) + '</textarea></label>'
    + '<div class="prd-two"><label>' + esc(L('Jour', 'Day', 'اليوم')) + '<select data-prd-field="day">' + dayOptions(d.day) + '</select></label>'
    + '<label>' + esc(L('Note pour le livreur', 'Note for the driver', 'ملاحظة للسائق')) + '<input data-prd-field="note" value="' + esc(d.note) + '"></label></div>'
    + seg('slot', SLOTS.map((s) => [s, slotLabel(s)]), d.slot)
    + '<button type="button" class="kb sm" data-prd-add>' + esc(L('Ajouter à la tournée', 'Add to the round', 'أضف إلى الجولة')) + '</button>'
    + '<p class="prd-empty" data-prd-msg role="status"></p></div></section>';
}
function roundsHTML() {
  const list = rounds(state);
  const body = list.length ? list.map((r) => {
    const wa = waNumber(state.settings.driverPhone);
    const href = 'https://wa.me/' + wa + '?text=' + encodeURIComponent(roundMessage(r));
    return '<div class="prd-round' + (r.late ? ' is-late' : '') + '" data-prd-round="' + esc(r.key) + '"><div class="prd-round-head"><div><b>' + esc(dayLabel(r.day) + ' · ' + slotLabel(r.slot)) + '</b><br><small>'
      + esc(r.open + ' ' + L(r.open > 1 ? 'passages à faire' : 'passage à faire', r.open === 1 ? 'stop to do' : 'stops to do', 'محطات متبقية')) + '</small></div>'
      + ((r.late || r.open) ? '<div class="prd-send">' + (r.late ? '<span class="kpg-badge bad">' + esc(L('En retard', 'Late', 'متأخرة')) + '</span>' : '')
        + (r.open ? '<a class="kb sm" target="_blank" rel="noopener" data-prd-wa href="' + esc(href) + '">' + esc(L('Envoyer au livreur', 'Send to the driver', 'أرسل إلى السائق')) + '</a>' : '') + '</div>' : '') + '</div>'
      + r.stops.map((s, i) => '<div class="prd-stop' + (s.done ? ' is-done' : '') + '" data-prd-stop="' + esc(s.id) + '"><span class="prd-n">' + (i + 1) + '</span><div><span class="kpg-badge neutral">' + esc(kindLabel(s.kind)) + '</span><b>' + esc(s.name || '-') + '</b>'
        + (s.phone ? ' · <a href="tel:' + esc(s.phone.replace(/[^\d+]/g, '')) + '" dir="ltr">' + esc(s.phone) + '</a>' : '')
        + '<p>' + esc(s.address) + ' · <a target="_blank" rel="noopener" href="' + esc(mapLink(s.address)) + '">' + esc(L('Carte', 'Map', 'الخريطة')) + '</a>' + (s.orderId ? ' · ' + esc(L('commande', 'order', 'طلب')) + ' ' + esc(s.orderId) : '') + (s.note ? '<br>' + esc(s.note) : '') + '</p></div>'
        + '<div class="prd-acts"><button type="button" class="kb sm" data-prd-done="' + esc(s.id) + '">' + esc(s.done ? L('Rouvrir', 'Reopen', 'إعادة فتح') : L('Fait', 'Done', 'تم')) + '</button><button type="button" class="kb sm" data-prd-del="' + esc(s.id) + '">' + esc(L('Retirer', 'Remove', 'إزالة')) + '</button></div></div>').join('')
      + '</div>';
  }).join('') : '<p class="prd-empty">' + esc(L('Aucun passage prévu. Ajoutez une collecte ou une livraison : elle rejoint la tournée de son jour et de son créneau.', 'No stop planned. Add a collection or a delivery: it joins the round of its day and slot.', 'لا محطات مبرمجة. أضف جمعًا أو توصيلًا: ينضم إلى جولة يومه وفترته.')) + '</p>';
  return '<section class="kpg-card"><div class="kpg-card-head"><h2>' + esc(L('Tournées', 'Rounds', 'الجولات')) + '</h2></div>'
    + '<label class="prd-driver">' + esc(L('WhatsApp du livreur', 'Driver’s WhatsApp', 'واتساب السائق')) + '<input data-prd-driver type="tel" inputmode="tel" placeholder="06 00 00 00 00" value="' + esc(state.settings.driverPhone) + '"></label>'
    + body + '</section>';
}
function paint() {
  if (!host || !host.isConnected) return;
  if (host.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;   // never repaint under the cashier's fingers
  host.innerHTML = '<div class="prd">' + formHTML() + roundsHTML() + '</div>';
}
function onInput(e) {
  const f = e.target.getAttribute && e.target.getAttribute('data-prd-field');
  if (f) {
    draft[f] = e.target.value;
    if (f === 'orderId') { const o = ((ctx && ctx.readyOrders && ctx.readyOrders()) || []).find((x) => x.id === e.target.value); if (o) { draft.name = o.name || draft.name; draft.phone = o.phone || draft.phone; document.activeElement.blur(); paint(); } }
    return;
  }
  if (e.target.hasAttribute && e.target.hasAttribute('data-prd-driver') && e.type === 'change') { state.settings.driverPhone = String(e.target.value || '').slice(0, 24); e.target.blur(); save(); }
}
function onClick(e) {
  const t = e.target.closest ? e.target.closest('button') : null; if (!t || !host.contains(t)) return;
  const say = (m) => { const el = host.querySelector('[data-prd-msg]'); if (el) el.textContent = m; };
  if (t.hasAttribute('data-prd-kind')) { draft.kind = t.getAttribute('data-prd-kind'); if (draft.kind === 'collecte') draft.orderId = ''; paint(); return; }
  if (t.hasAttribute('data-prd-slot')) { draft.slot = t.getAttribute('data-prd-slot'); paint(); return; }
  if (t.hasAttribute('data-prd-add')) {
    if (!draft.address.trim()) return say(L('L’adresse manque : le livreur doit savoir où aller.', 'The address is missing: the driver needs to know where to go.', 'العنوان ناقص: يجب أن يعرف السائق إلى أين يذهب.'));
    if (!DAY.test(draft.day)) return say(L('Choisissez le jour du passage.', 'Pick the day of the stop.', 'اختر يوم المحطة.'));
    const now = Date.now();
    state.stops.push({ id: uid(), kind: draft.kind, name: draft.name.trim(), phone: draft.phone.trim(), address: draft.address.trim(), day: draft.day, slot: draft.slot, orderId: draft.kind === 'livraison' ? draft.orderId : '', note: draft.note.trim(), done: 0, deleted: 0, createdAt: now, updatedAt: now });
    const keep = { day: draft.day, slot: draft.slot, kind: draft.kind };
    draft = Object.assign(blankDraft(), keep);
    if (document.activeElement && host.contains(document.activeElement)) document.activeElement.blur();
    save(); say(L('Passage ajouté à la tournée.', 'Stop added to the round.', 'أضيفت المحطة إلى الجولة.'));
    return;
  }
  const done = t.getAttribute('data-prd-done'); if (done) { const s = state.stops.find((x) => x.id === done); touch(done, { done: s && s.done ? 0 : Date.now() }); return; }
  const del = t.getAttribute('data-prd-del'); if (del) { touch(del, { deleted: Date.now() }); return; }
}

/* ctx: { lang(), readyOrders() → [{ id, ref, name, phone }] } */
export function mount(el, context) {
  ctx = context || ctx || {};
  if (!state) state = readLocal();
  if (!draft) draft = blankDraft();
  initCloud();
  css();
  if (host !== el) {
    host = el;
    el.addEventListener('input', onInput); el.addEventListener('change', onInput); el.addEventListener('click', onClick);
  }
  paint();
}
export function snapshot() { return safeDoc(state); }
