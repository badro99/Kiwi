/* Supermarché · la page Inventaire de la caisse.
 *
 * La page boutique parle de tailles, de couleurs et d'étiquettes à imprimer. Un
 * petit supermarché reçoit des articles déjà codés et les compte : ici, chaque
 * ligne porte son − N +, et les deux gestes du métier sont en tête, Réception et
 * Comptage (assets/market-stock.js, le même écran qu'au tableau de bord).
 * Rien de ceci ne s'allume pour une boutique (market.js › isMarket). */
import { openStockScan, pendingStock, stepHtml, wireSteps, flushSteps } from '../market-stock.js?v=2';
import { groceryPhoto } from '../market-form.js?v=28';

const tr = (s) => (globalThis.window?.KiwiCaisseLang ? window.KiwiCaisseLang.tr(s) : s);
const lang = () => { try { const l = window.KiwiCaisseLang.get(); return l === 'en' || l === 'ar' ? l : 'fr'; } catch (_) { return 'fr'; } };

/* d : { cat(), merchant(), actor(), money, allowed(), camera(), blind(), art(p), esc, repaint() } */
export function marketInventory(d) {
  function open(mode, code) {
    const cat = d.cat(); if (!cat) return;
    flushSteps();
    const may = d.allowed();
    openStockScan({
      cat, merchant: d.merchant(), mode, code, lang: lang(), money: d.money, actor: d.actor(), photo: groceryPhoto, camera: d.camera(),
      mayCreate: may, mayCount: may, blindCount: () => d.blind(),
      onClose: () => d.repaint(),
    });
  }
  /* La rangée des gestes. Une saisie laissée en route se dit sur son bouton. */
  function tools() {
    const left = (m) => { const n = pendingStock(d.merchant(), m); return n ? ` <span class="mki-n">${n}</span>` : ''; };
    return `<button class="bq-btn primary" id="mki-in"><i data-icon="barcode_scanner"></i>${tr('Réception')}${left('in')}</button>
      <button class="bq-btn" id="mki-count"><i data-icon="checklist"></i>${tr('Comptage')}${d.allowed() ? left('count') : ''}</button>
      <button class="bq-btn" id="bqi-moves"><i data-icon="history"></i>${tr('Mouvements')}</button>`;
  }
  function row(p, det, low) {
    const e = d.esc, one = det.variants.length === 1 ? det.variants[0] : null, by = p.soldBy === 'kg' ? 'kg' : p.soldBy === 'l' ? 'L' : '';
    const n = det.variants.reduce((s, v) => s + (Number(v.ledgerStock ?? v.stock) || 0), 0);
    const state = n <= 0 ? ['out', tr('Épuisé')] : n <= low ? ['low', tr('Stock bas')] : null;
    return `<div class="bqi-row mki-row" data-inv-open="${e(p.id)}"><span class="bqi-art">${d.art(p)}</span>
      <span class="bqi-info"><b>${e(p.name)}</b><span>${e(det.category ? det.category.name : tr('Sans rayon'))}${state ? ` · <em class="mki-${state[0]}">${e(state[1])}</em>` : ''}</span></span>
      <span class="bqi-price">${d.money(p.priceMAD)}${by ? `<small> / ${by}</small>` : ''}</span>
      ${one && d.allowed() ? `${stepHtml(one, p.name, lang())}<span class="mki-u">${by}</span>` : `<span class="bqi-stock mki-only">${n}${by ? ' ' + by : ''}</span>`}</div>`;
  }
  function wire(panel) {
    css();
    const on = (id, fn) => { const b = panel.querySelector(id); if (b) b.onclick = fn; };
    on('#mki-in', () => open('in')); on('#mki-count', () => (d.allowed() ? open('count') : d.blind()));
    wireSteps(panel.querySelector('.bqi-list'), { cat: d.cat(), actor: d.actor() });
  }
  return { open, tools, row, wire };
}

function css() {
  if (document.getElementById('mki-css')) return;
  const s = document.createElement('style'); s.id = 'mki-css';
  s.textContent = `
  #pos-boutique .mki-row{display:grid;grid-template-columns:44px minmax(0,1fr) auto auto 20px;gap:12px;align-items:center;padding:8px 14px}
  #pos-boutique .mki-row .bqi-price{min-width:96px;text-align:end;white-space:nowrap}#pos-boutique .mki-row .bqi-price small{font-size:.82em;opacity:.75}
  #pos-boutique .mki-row .bqi-art{display:grid;place-items:center;overflow:hidden}#pos-boutique .mki-row .bqi-art :is(img,svg){position:static!important;inset:auto!important;width:40px!important;height:40px!important;margin:0!important;object-fit:contain!important;object-position:center!important;transform:none!important}
  #pos-boutique .mki-row em{font-style:normal;font-weight:600}.mki-out{color:var(--danger,#B4452E)}.mki-low{color:var(--k-warn-ink,#8A5A0B)}
  .mki-u{font-size:13px;color:var(--k-ink-2,#56605B)}.mki-n{display:inline-grid;place-items:center;min-width:22px;height:22px;margin-inline-start:4px;padding:0 6px;border-radius:11px;background:rgba(255,255,255,.22);font-size:13px;font-weight:600;font-variant-numeric:tabular-nums}
  #mki-count .mki-n{background:var(--k-surface-3,#E4E0D6)}
  @media (max-width:640px){#pos-boutique .mki-row{grid-template-columns:44px minmax(0,1fr) auto;row-gap:8px}#pos-boutique .mki-row .bqi-price{grid-column:3;grid-row:1;min-width:0}#pos-boutique .mki-row .mks-step{grid-column:2 / -1;grid-row:2;justify-self:end}.mki-u{display:none}}`;
  document.head.appendChild(s);
}
