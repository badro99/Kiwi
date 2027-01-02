/* Dépenses · le rendu. Des fonctions pures qui rendent du HTML à partir de la
 * vue du mois (engine.js › monthView) et de l'état de la page ; aucun
 * stockage, aucun réseau. Tout texte du commerçant (fournisseur, note, motif de
 * caisse) passe par esc(). Les chiffres portent data-cents : la vérité du
 * montant, lisible par les tests et par un lecteur d'écran via aria-label. */
import { tr, lang } from './strings.js?v=13';

export const CAT_ICON = {
  meat: 'kebab_dining', produce: 'eco', grocery: 'local_grocery_store', drinks: 'local_drink',
  hygiene: 'cleaning_services', packaging: 'inventory', supplier: 'local_shipping', energy: 'bolt',
  rent: 'storefront', repairs: 'handyman', transport: 'two_wheeler', staff: 'group',
  marketing: 'campaign', social: 'thumb_up', equipment: 'skillet', taxes: 'gavel', other: 'more_horiz',
};

export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (name) => `<i data-icon="${name}" aria-hidden="true"></i>`;
export const catLabel = (c) => tr('cat.' + c) || tr('cat.other');

export function locale() {
  const l = lang();
  return l === 'en' ? 'en-GB' : l === 'ar' ? 'ar-MA-u-nu-latn' : 'fr-FR';
}

/* 41250 → « 412,50 » ; 30000 → « 300 ». Les centimes n'apparaissent que
   quand il y en a. */
export function money(cents) {
  const v = Math.round(Number(cents) || 0) / 100;
  const frac = Math.round(Number(cents) || 0) % 100 !== 0;
  try {
    return new Intl.NumberFormat(locale(), { minimumFractionDigits: frac ? 2 : 0, maximumFractionDigits: 2 }).format(v);
  } catch (_) { return frac ? v.toFixed(2) : String(Math.round(v)); }
}
const plain = (cents) => `${money(cents)} ${tr('cur')}`;

const utc = (day) => { const [y, m, d] = day.split('-').map(Number); return Date.UTC(y, m - 1, d || 1); };
export function dayLabel(day, opts) {
  try { return new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', ...(opts || { weekday: 'long', day: 'numeric', month: 'long' }) }).format(utc(day)); }
  catch (_) { return day; }
}
export function monthLabel(month) {
  try { return new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(utc(month + '-01')); }
  catch (_) { return month; }
}

const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ٕͯٔ]/g, '').toLowerCase();

export function filterRows(rows, filter) {
  const f = filter || {};
  const q = fold(f.q).trim();
  return rows.filter((r) => (!f.cat || r.category === f.cat) && (!f.day || r.date === f.day)
    && (!q || fold([r.supplier, r.note, catLabel(r.category)].join(' ')).includes(q)));
}

const isRaw = (r) => r.source === 'till' && !!r.guessed;
const titleOf = (r) => (isRaw(r) ? (r.note || tr('tillWithdrawal')) : (r.supplier || r.note || catLabel(r.category)));
/* La même ligne, en mots : pour un autre dessin de la page (assets/sky/spend.js). */
export const lineOf = (r) => ({ id: r.id, date: r.date, day: dayLabel(r.date), cents: r.amountCents, cat: r.category, title: titleOf(r), how: isRaw(r) ? '' : tr('m.' + r.method), raw: isRaw(r) });

function rowHtml(r) {
  const raw = isRaw(r);
  const title = titleOf(r);
  const bits = [esc(catLabel(r.category))];
  if (!raw) bits.push(esc(tr('m.' + r.method)));
  if (!raw && r.supplier && r.note) bits.push(esc(r.note));
  const badges = [];
  if (r.source === 'till') badges.push(`<span class="kpg-badge warn">${esc(tr('till'))}</span>`);
  if (r.source === 'stock') badges.push(`<span class="kpg-badge neutral">${esc(tr('stock'))}</span>`);
  if (raw) badges.push(`<span class="kpg-badge neutral">${esc(tr('guessed'))}</span>`);
  if (r.source === 'scan') badges.push(`<span class="kpg-badge good">${esc(tr('scanned'))}</span>`);
  if (r.receiptKey) badges.push(`<span class="kpg-badge neutral" title="${esc(tr('withPhoto'))}">${icon('receipt')}</span>`);
  return `<button type="button" class="xp-row kpg-row" data-xp-act="open" data-id="${esc(r.id)}" data-cents="${r.amountCents}" data-source="${esc(r.source)}">
    <span class="xp-row-ico">${icon(CAT_ICON[r.category] || 'more_horiz')}</span>
    <span class="xp-row-main"><span class="xp-row-t">${esc(title)}</span>
      <span class="xp-row-s">${bits.map((b) => `<span>${b}</span>`).join('')}${badges.join('')}</span></span>
    <span class="xp-row-amt">${esc(plain(r.amountCents))}</span>
  </button>`;
}

export function listHtml(rows, filter) {
  const shown = filterRows(rows, filter);
  if (!shown.length) return `<p class="xp-none">${esc(tr('noMatch'))}</p>`;
  const days = new Map();
  shown.forEach((r) => { if (!days.has(r.date)) days.set(r.date, []); days.get(r.date).push(r); });
  return [...days.entries()].map(([day, list]) => `<div class="xp-group">
    <div class="xp-group-h"><span>${esc(dayLabel(day))}</span><span>${esc(plain(list.reduce((s, r) => s + r.amountCents, 0)))}</span></div>
    ${list.map(rowHtml).join('')}
  </div>`).join('');
}

/* Les actions de la page, dans l'en-tête (docs/specs/page-template.md) : la
   principale, une seule, est toujours la dernière. */
export function actionsHtml() {
  return `<button type="button" class="kb" data-xp-act="csv" title="${esc(tr('csvHint'))}">${icon('download')}<span>${esc(tr('csv'))}</span></button>
    <button type="button" class="kb" data-xp-act="add">${icon('add')}<span>${esc(tr('add'))}</span></button>
    <button type="button" class="kb atlas" data-xp-act="scan">${icon('document_scanner')}<span>${esc(tr('scan'))}</span></button>`;
}

/* m.period : le choix de la période, chez un supermarché (range.js). Ailleurs, le mois seul, comme avant. */
function barHtml(m) {
  return `<div class="kpg-toolbar" data-zone="toolbar">${m.period || ''}${m.range ? '</div>' : `
    <div class="kpg-step">
      <button type="button" class="kb-icon sm" data-xp-act="prev" aria-label="${esc(tr('prevMonth'))}">${icon('chevron_left')}</button>
      <b>${esc(monthLabel(m.month))}</b>
      <button type="button" class="kb-icon sm" data-xp-act="next" aria-label="${esc(tr('nextMonth'))}"${m.canNext ? '' : ' disabled'}>${icon('chevron_right')}</button>
    </div>
  </div>`}`;
}

function figuresHtml(v) {
  const k = v.keep || { cents: v.leftCents, note: '' }, over = k.cents != null && k.cents < 0;
  const top = v.byCategory[0];
  const unit = `<span class="u">${esc(tr('cur'))}</span>`;
  const share = v.inCents <= 0 ? esc(v.words ? v.words.noIn : tr('insightNoIn')) : k.note ? esc(tr(k.note)) : '';
  /* une seule catégorie : « 100 % » n'apprend rien */ const where = top && v.outCents > 0 && top.cents < v.outCents ? (v.words ? v.words.top : tr('insightTop')).replace('{cat}', () => esc(catLabel(top.category))).replace('{pct}', Math.round((top.cents / v.outCents) * 100)) : '';
  return `<div class="kx-kpi-strip cols-3" data-zone="figures">
    <div class="kx-kpi${over ? ' warn' : ''}"><div class="l">${esc(tr(over ? 'short' : 'left'))}</div><div class="v" data-xp="left" data-cents="${k.cents == null ? '' : k.cents}">${k.cents == null ? '…' : money(Math.abs(k.cents)) + unit}</div><div class="d">${share}</div></div>
    <div class="kx-kpi"><div class="l">${esc(tr('in'))}</div><div class="v" data-xp="in" data-cents="${v.inCents}">${money(v.inCents)}${unit}</div></div>
    <div class="kx-kpi"><div class="l">${esc(tr('out'))}</div><div class="v" data-xp="out" data-cents="${v.outCents}">${money(v.outCents)}${unit}</div><div class="d">${where}</div></div>
  </div>`;
}

function calloutHtml(rows) {
  const raw = rows.filter((r) => r.source === 'till' && r.guessed);
  if (!raw.length) return '';
  const head = raw.length === 1 ? tr('toComplete1') : tr('toCompleteN', { n: raw.length });
  /* Ce que le motif a permis de classer se garde d'un geste ; « Divers »
     reste à compléter à la main. */
  const sure = raw.filter((r) => r.category !== 'other').length;
  return `<div class="xp-callout" role="status" data-zone="notice">${icon('point_of_sale')}
    <p><b>${esc(head)}</b>${esc(tr('toCompleteSub'))}</p>
    <span class="xp-callout-acts">${sure ? `<button type="button" class="kb sm" data-xp-act="accept-guesses">${esc(sure === 1 ? tr('accept1') : tr('acceptN', { n: sure }))}</button>` : ''}
    <button type="button" class="kb sm" data-xp-act="complete-first">${esc(tr('completeFirst'))}</button></span>
  </div>`;
}

function uncountedHtml(list) {
  if (!list.length) return '';
  const bank = list.filter((e) => e.kind === 'bank');
  const other = list.filter((e) => e.kind !== 'bank');
  const sum = (l) => l.reduce((s, e) => s + e.amountCents, 0);
  const out = [];
  if (bank.length) out.push(bank.length === 1 ? tr('deposits1', { amount: plain(sum(bank)) }) : tr('depositsN', { n: bank.length, amount: plain(sum(bank)) }));
  if (other.length) out.push(tr('movedN', { n: other.length, amount: plain(sum(other)) }));
  return `<p class="xp-aside">${icon('account_balance')}<span>${esc(out.join(' '))}</span></p>`;
}

function catsHtml(v, filter) {
  if (!v.byCategory.length) return '';
  const max = v.byCategory[0].cents || 1;
  return `<section class="kpg-card">
    <div class="kpg-card-head"><h2>${esc(tr('whereH'))}</h2><span>${esc(v.rows.length === 1 ? tr('count1') : tr('countN', { n: v.rows.length }))}</span></div>
    <div class="xp-cats">${v.byCategory.map((c) => `<button type="button" class="xp-cat" data-xp-filter="${esc(c.category)}" aria-pressed="${filter.cat === c.category}">
      <span class="xp-cat-ico">${icon(CAT_ICON[c.category] || 'more_horiz')}</span>
      <span class="xp-cat-name">${esc(catLabel(c.category))}</span>
      <span class="xp-cat-amt">${esc(plain(c.cents))}</span>
      <span class="xp-cat-track"><i style="--w:${((c.cents / max) * 100).toFixed(1)}%"></i></span>
      <span class="xp-cat-pct">${v.outCents > 0 ? Math.round((c.cents / v.outCents) * 100) : 0} %</span>
    </button>`).join('')}</div>
  </section>`;
}

function daysHtml(v, m) {
  if (m.range && (v.byDay.length < 2 || v.byDay.length > 62)) return '';   // un seul jour, ou trop pour se lire
  const max = Math.max(1, ...v.byDay.map((d) => d.outCents));
  const last = v.byDay.length;
  return `<section class="kpg-card">
    <div class="kpg-card-head"><h2>${esc(tr('daysH'))}</h2><span>${m.filter.day ? esc(tr('dayFilter', { day: dayLabel(m.filter.day, { day: 'numeric', month: 'long' }) })) : ''}</span></div>
    <div class="xp-days">${v.byDay.map((d, i) => {
      const cls = ['xp-day', d.outCents > 0 ? 'has' : '', d.day === m.today ? 'today' : '', d.day > m.today ? 'future' : ''].filter(Boolean).join(' ');
      const h = d.outCents > 0 ? Math.max(4, (d.outCents / max) * 100) : 0;
      return `<button type="button" class="${cls}" data-xp-day="${d.day}" aria-pressed="${m.filter.day === d.day}" aria-label="${esc(dayLabel(d.day, { day: 'numeric', month: 'long' }) + ' · ' + plain(d.outCents))}" style="--h:${h.toFixed(1)}%;--i:${i}"${d.day > m.today ? ' disabled' : ''}><i></i></button>`;
    }).join('')}</div>
    <div class="xp-days-axis">${(m.axis || [1, Math.ceil(last / 2), last]).map((x) => `<span>${esc(x)}</span>`).join('')}</div>
  </section>`;
}

function fixedHtml(f) {
  if (!f) return '';
  const after = f.afterFixedCents;
  return `<section class="kpg-card">
    <div class="kpg-card-head"><h2>${esc(tr('fixedH'))}</h2></div>
    <p class="xp-soft-note">${esc(tr('fixedSub'))}</p>
    <div class="xp-fixed">
      <div><b>${esc(tr('fixedCharges'))}</b><span>${esc(plain(f.chargesCents))}</span></div>
      <div><b>${esc(tr('fixedSalaries'))}</b><span>${esc(plain(Math.max(0, f.salariesCents - f.advancesCents)))}</span></div>
      <div class="total${after < 0 ? ' neg' : ''}"><b>${esc(tr('fixedAfter'))}</b><span data-xp="after-fixed" data-cents="${after}">${esc(plain(after))}</span></div>
    </div>
  </section>`;
}

const fileInput = () => `<input class="xp-file" type="file" accept="image/*" capture="environment" data-xp-file tabindex="-1" aria-hidden="true">`;

/* Avant que la caisse réponde : ni héros ni zéros, seulement la barre du mois. */
export function loadingHtml(m) {
  return `<div class="xp">${barHtml(m)}
    <section class="kpg-card xp-loading" data-zone="content" aria-busy="true"><p class="xp-soft-note">${esc(tr('loading'))}</p></section>${fileInput()}</div>`;
}

export function emptyHtml(m) {
  return `<div class="xp">${barHtml(m)}
    <div class="xp-content" data-zone="content"><section class="kx-empty xp-empty">
      <span class="ico">${icon('receipt_long')}</span>
      <h3>${esc(tr('emptyH'))}</h3>
      <p>${esc(tr('emptyP'))}</p>
      <div class="xp-actions">
        <button type="button" class="kb" data-xp-act="add">${icon('add')}<span>${esc(tr('add'))}</span></button>
        <button type="button" class="kb atlas" data-xp-act="scan">${icon('document_scanner')}<span>${esc(tr('scan'))}</span></button>
      </div>
      ${m.status === 'error' ? `<p class="xp-soft-note">${esc(tr('historyOff'))}</p>` : ''}
    </section>${m.charges || ''}</div>${fileInput()}</div>`;
}

export function pageHtml(m) {
  const v = m.view;
  const chips = [];
  if (m.filter.cat) chips.push(`<button type="button" class="kb sm" data-xp-filter="${esc(m.filter.cat)}">${esc(catLabel(m.filter.cat))} ${icon('close')}</button>`);
  if (m.filter.day) chips.push(`<button type="button" class="kb sm" data-xp-day="${esc(m.filter.day)}">${esc(dayLabel(m.filter.day, { day: 'numeric', month: 'long' }))} ${icon('close')}</button>`);
  const tools = `<label class="kpg-search">${icon('search')}<input type="search" data-xp-search value="${esc(m.filter.q || '')}" placeholder="${esc(tr('search'))}" aria-label="${esc(tr('search'))}"></label>${chips.length ? `<span class="kpg-chips">${chips.join('')}</span>` : ''}`;
  const notes = calloutHtml(v.rows) + (m.status === 'error' ? `<p class="xp-aside" data-zone="notice">${icon('info')}<span>${esc(tr('historyOff'))}</span></p>` : '');
  return `<div class="xp${m.enter ? ' xp-enter' : ''}">
    ${barHtml(m)}
    ${notes}
    ${figuresHtml(v)}
    <div class="xp-content" data-zone="content">
      ${uncountedHtml(m.uncounted)}
      <div class="xp-grid2">
        <div class="xp-col">${catsHtml(v, m.filter)}${daysHtml(v, m)}${m.charges ? '' : fixedHtml(v.fixed)}</div>
        <section class="kpg-card">
          <div class="kpg-card-head"><h2>${esc(tr('listH'))}</h2></div>
          <div class="kpg-toolbar">${tools}</div>
          <div class="xp-list-body">${listHtml(v.rows, m.filter)}</div>
        </section>
      </div>
      ${m.charges || ''}
    </div>
    ${fileInput()}
  </div>`;
}
