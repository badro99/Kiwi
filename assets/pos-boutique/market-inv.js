/* Supermarché · la page Inventaire de la caisse.
 *
 * La page boutique parle de tailles, de couleurs et d'étiquettes à imprimer. Un
 * petit supermarché reçoit des articles déjà codés et les compte : ici, chaque
 * ligne montre son stock (il se change dans la fiche, jamais d'un appui sur la
 * liste), et les deux gestes du métier sont en tête, Réception et
 * Comptage (assets/market-stock.js, le même écran qu'au tableau de bord).
 * Rien de ceci ne s'allume pour une boutique (market.js › isMarket). */
import { openStockScan, pendingStock } from '../market-stock.js?v=42';
import { outWords } from '../market-out.js?v=1';
import { tops, topId, countOf, shelfProducts, shelfLine, subPills } from '../market-shelf.js?v=17';
export * from '../market-shelf.js?v=17';
import { groceryPhoto } from '../market-form.js?v=123';

const tr = (s) => (globalThis.window?.KiwiCaisseLang ? window.KiwiCaisseLang.tr(s) : s);
const lang = () => { try { const l = window.KiwiCaisseLang.get(); return l === 'en' || l === 'ar' ? l : 'fr'; } catch (_) { return 'fr'; } };

/* Les dates limites notées à la réception (assets/market-stock.js) : ce qui est périmé, ou le sera sous sept jours. */
const DATES = {
  fr: { pill: 'Dates limites', gone: 'Périmé', till: (d) => `À vendre avant le ${d}`, day: 'fr-FR' },
  en: { pill: 'Use-by dates', gone: 'Expired', till: (d) => `Sell before ${d}`, day: 'en-GB' },
  ar: { pill: 'تواريخ الصلاحية', gone: 'منتهي الصلاحية', till: (d) => `يباع قبل ${d}`, day: 'ar-MA' },
};
const byName = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
/* d : { cat(), merchant(), actor(), money, allowed(), camera(), blind(), art(p), esc, repaint() } */
export function marketInventory(d) {
  function open(mode, code, okOut) {
    const cat = d.cat(); if (!cat) return;
    const may = d.allowed();
    if (mode === 'out' && !may && !okOut) { askOut(); return; }
    openStockScan({
      cat, merchant: d.merchant(), mode, code, lang: lang(), money: d.money, actor: d.actor(), photo: groceryPhoto, camera: d.camera(),
      mayCreate: may, mayCount: may, blindCount: () => d.blind(), mayOut: may || !!okOut, askOut,
      onClose: () => d.repaint(), ...(d.pay && mode !== 'count' ? { onPay: (supplier, amount) => d.pay(supplier, amount) } : {}),
    });
  }
  /* Sortir de la marchandise sans la vendre : la personne au comptoir demande le code du responsable. */
  function askOut() {
    const go = () => open('out', '', true);
    if (typeof window.requireManager === 'function') window.requireManager(outWords(lang()).outAsk, go); else go();
  }
  /* La rangée des gestes. Une saisie laissée en route se dit sur son bouton. */
  function tools() {
    const left = (m) => { const n = pendingStock(d.merchant(), m); return n ? ` <span class="mki-n">${n}</span>` : ''; };
    return `<button class="bq-btn primary" id="mki-in"><i data-icon="barcode_scanner"></i>${tr('Réception')}${left('in')}</button>
      <button class="bq-btn" id="mki-count"><i data-icon="checklist"></i>${tr('Comptage')}${d.allowed() ? left('count') : ''}</button>
      <button class="bq-btn" id="mki-out"><i data-icon="arrow_upward"></i>${d.esc(outWords(lang()).outAsk)}${left('out')}</button>
      <button class="bq-btn" id="bqi-moves"><i data-icon="history"></i>${tr('Mouvements')}</button>`;
  }
  /* Les pastilles : les rayons, puis les sous-catégories de celui qui est ouvert. */
  function pills(cat, filter, all, before) {
    const e = d.esc, one = (id, label, n, on) => `<button class="bqi-pill ${on ? 'on' : ''}" data-f="${e(id)}">${e(label)} · ${n}</button>`, open = topId(cat, filter), subs = subPills(cat, filter, lang(), one), late = soon.size;
    return one('all', tr('Tous'), all, filter === 'all') + before + (late || filter === 'mk-dlc' ? one('mk-dlc', DATES[lang()].pill, late, filter === 'mk-dlc') : '') + tops(cat).map((c) => one(c.id, c.name, countOf(cat, c.id), open === c.id)).join('') + (subs ? `<span class="mki-subs">${subs}</span>` : '');
  }
  const list = (cat, filter, q) => shelfProducts(cat, filter, q).sort((a, b) => byName.compare(String(a.name || ''), String(b.name || '')));
  let soon = new Map();   // article → son lot le plus pressé
  function dates() {
    const cat = d.cat(), lots = window.KiwiInventoryConsumption?.expiring?.({ horizonDays: 7, item: (id) => { const p = cat.getProduct(id); return p ? { id, name: p.product.name, retail: true, currentStock: p.stock } : null; } }) || [];
    soon = new Map(); lots.forEach((l) => { const was = soon.get(l.itemId); if (!was || l.expiresAt < was.expiresAt) soon.set(l.itemId, l); });
    return soon.size;
  }
  function dated(p, by) {
    const l = soon.get(p.id), w = DATES[lang()]; if (!l) return '';
    const say = l.status === 'expired' ? w.gone : w.till(new Intl.DateTimeFormat(w.day, { day: 'numeric', month: 'short' }).format(l.expiresAt));
    return ` · <em class="mki-${l.status === 'expired' ? 'out' : 'low'}">${d.esc(say)} (${l.remainingQty}${by ? ' ' + by : ''})</em>`;
  }
  const left = (p) => (d.cat().getProduct(p.id)?.variants || []).reduce((s, v) => s + (Number(v.ledgerStock ?? v.stock) || 0), 0);
  /* « Stock bas » et « Épuisés » se touchent : la liste ne montre plus que ce qu'il faut racheter. */
  function only(list, filter, lowAt) {
    if (filter === 'mk-low') return list.filter((p) => { const n = left(p); return n > 0 && n <= lowAt(p); });
    if (filter === 'mk-dlc') return list.filter((p) => soon.has(p.id));
    return filter === 'mk-out' ? list.filter((p) => left(p) <= 0) : list;
  }
  const tally = (list, lowAt) => ({ dates: dates(), low: only(list, 'mk-low', lowAt).length, sizesOut: only(list, 'mk-out', lowAt).length });   // des articles, comme la liste
  function row(p, det, low) {
    const e = d.esc, by = p.soldBy === 'kg' ? 'kg' : p.soldBy === 'l' ? 'L' : '';
    const n = det.variants.reduce((s, v) => s + (Number(v.ledgerStock ?? v.stock) || 0), 0);
    const state = n <= 0 ? ['out', tr('Épuisé')] : n <= low ? ['low', tr('Stock bas')] : null;
    return `<div class="bqi-row mki-row" data-inv-open="${e(p.id)}"><span class="bqi-art">${d.art(p)}</span>
      <span class="bqi-info"><b>${e(p.name)}</b><span>${e(shelfLine(d.cat(), p, lang()))}${state ? ` · <em class="mki-${state[0]}">${e(state[1])}</em>` : ''}${dated(p, by)}</span></span>
      <span class="bqi-price">${d.money(p.priceMAD)}${by ? `<small> / ${by}</small>` : ''}</span>
      <span class="bqi-stock mki-only">${n}${by ? ' ' + by : ''}</span></div>`;
  }
  function wire(panel, filter, pick) {
    css();
    const tiles = panel.querySelectorAll('.bqi-kpi');
    [['mk-low', tiles[1]], ['mk-out', tiles[2]]].forEach(([f, el]) => {
      const on = filter === f;
      if (!el || (!on && !(parseInt(el.querySelector('.v').textContent, 10) > 0))) return;
      el.setAttribute('role', 'button'); el.tabIndex = 0; el.setAttribute('aria-pressed', String(on));
      el.onclick = () => pick(on ? 'all' : f);
      el.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); } };
    });
    const on = (id, fn) => { const b = panel.querySelector(id); if (b) b.onclick = fn; };
    on('#mki-in', () => open('in')); on('#mki-out', () => open('out')); on('#mki-count', () => (d.allowed() ? open('count') : d.blind()));
  }
  return { open, tools, pills, list, only, tally, row, wire };
}

function css() {
  if (document.getElementById('mki-css')) return;
  const s = document.createElement('style'); s.id = 'mki-css';
  s.textContent = `
  #pos-boutique .mki-row{display:grid;grid-template-columns:44px minmax(0,1fr) auto 84px;gap:12px;align-items:center;padding:8px 14px}
  #pos-boutique .mki-row .bqi-price{min-width:96px;text-align:end;white-space:nowrap}#pos-boutique .mki-row .bqi-price small{font-size:.82em;opacity:.75}
  #pos-boutique .mki-row .bqi-art{display:grid;place-items:center;overflow:hidden}#pos-boutique .mki-row .bqi-art img,#pos-boutique .mki-row .bqi-art svg{position:static!important;inset:auto!important;width:40px!important;height:40px!important;margin:0!important;object-fit:contain!important;object-position:center!important;transform:none!important}
  #pos-boutique .mki-row em{font-style:normal;font-weight:600}.mki-out{color:var(--danger,#B4452E)}.mki-low{color:var(--k-warn-ink,#8A5A0B)}
  #pos-boutique .mki-row .mki-only{text-align:end;white-space:nowrap}.mki-n{display:inline-grid;place-items:center;min-width:22px;height:22px;margin-inline-start:4px;padding:0 6px;border-radius:11px;background:rgba(255,255,255,.22);font-size:13px;font-weight:600;font-variant-numeric:tabular-nums}
  #pos-boutique .bqi-kpi[role=button]{cursor:pointer}#pos-boutique .bqi-kpi[aria-pressed=true]{box-shadow:inset 0 0 0 2px var(--k-accent,#0B6E4F)}
  .mki-subs{display:flex;flex-wrap:wrap;gap:8px;flex-basis:100%;padding-top:2px}#pos-boutique .bqi-pills:has(.mki-subs){flex-wrap:wrap}#bqi-pills .mki-subs .bqi-pill{border-style:dashed}#bqi-pills .mki-subs .bqi-pill.on{border-style:solid}
  .mki-facts{padding:16px 20px 12px}.mki-edit{margin-bottom:14px}#pos-boutique .bqi-form:has(.mki-edit) .bqi-fg label,.mki-form .bqi-fg label{text-transform:none;letter-spacing:0;font-size:12.5px;font-weight:600}.mki-edit .bqx-pf-f{display:grid;gap:6px;margin:0 0 14px}.mki-edit .msf-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 12px}@media(max-width:560px){.mki-edit .msf-grid{grid-template-columns:minmax(0,1fr)}}.mki-edit .msf-l{display:block;margin-bottom:6px;font-size:12.5px;font-weight:600;color:var(--k-ink-2,#56605B)}.mki-edit .bqi-fg{margin:0}.mki-edit .bqi-fg.msf-lab{text-transform:none;letter-spacing:0}
  #mki-count .mki-n{background:var(--k-surface-3,#E4E0D6)}
  @media (max-width:640px){#pos-boutique .mki-row{grid-template-columns:44px minmax(0,1fr) auto;row-gap:8px}#pos-boutique .mki-row .bqi-price{grid-column:3;grid-row:1;min-width:0}#pos-boutique .mki-row .mki-only{grid-column:2 / -1;grid-row:2}}`;
  document.head.appendChild(s);
}
