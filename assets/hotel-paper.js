/* Hôtel · papier A4 du dossier, à la manière de la réception.
 *
 * Hôtel Chellah (Tanger), 30 nov. 2026 : la réception imprime ses documents en
 * noir et blanc et veut retrouver la feuille de son ancien logiciel. En-tête de
 * l'hôtel, le voyageur à gauche, le compte facturé à droite (adresse, ICE),
 * « Résa n° » et la date, puis une ligne par nuit : Date · Qté · Libellé avec la
 * chambre · Montant TTC · Cumul, les encaissements en négatif dans la même
 * colonne. En bas : totaux, net à payer, somme en lettres, signature du client,
 * conditions de règlement, mentions légales de l'hôtel, date d'impression, page.
 *
 * Améliorations pour le noir et blanc : aucun aplat gris foncé (illisible à la
 * photocopie, coûteux en toner), des filets noirs fins à la place ; chiffres
 * tabulaires alignés à droite ; en-tête de tableau répété sur chaque page ;
 * une ligne ne se coupe jamais entre deux pages.
 *
 * Ce module ne fabrique que la PROFORMA : elle se lit sur la préfacture
 * enregistrée du dossier, ne porte aucun numéro fiscal et le dit. Aucune donnée
 * n'est recalculée ici : montants, payeurs et encaissements viennent du
 * brouillon que le serveur a validé. */
(() => {
  'use strict';
  if (typeof window === 'undefined' || window.KiwiHotelPaper) return;

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /* 1 234,50 : espace fine insécable pour les milliers, virgule décimale. */
  const money = (cents) => {
    const n = Math.round(Number(cents) || 0), neg = n < 0, a = Math.abs(n);
    const int = String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return (neg ? '-' : '') + int + ',' + String(a % 100).padStart(2, '0');
  };
  const day = (ymd) => (/^\d{4}-\d{2}-\d{2}$/.test(String(ymd || '')) ? ymd.slice(8, 10) + '/' + ymd.slice(5, 7) + '/' + ymd.slice(0, 4) : '');
  const METHOD = { cash: 'Espèces', card: 'Carte', transfer: 'Virement', cheque: 'Chèque' };

  const CSS = `
@page { size:A4; margin:12mm 12mm 16mm; @bottom-right { content:"Page " counter(page) " / " counter(pages); font:9px Arial, Helvetica, sans-serif; color:#000; } }
* { box-sizing:border-box; }
html, body { margin:0; background:#fff; color:#000; }
body { font:11px/1.4 Arial, Helvetica, sans-serif; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
.sheet { display:flex; flex-direction:column; min-height:269mm; }
.hd { display:flex; align-items:flex-end; gap:14px; padding-bottom:8px; border-bottom:1.5px solid #000; }
.hd img { max-height:22mm; max-width:70mm; object-fit:contain; filter:grayscale(1) brightness(.5) contrast(2); }
.hd .nm { font-size:20px; font-weight:700; letter-spacing:.02em; text-transform:uppercase; line-height:1.1; }
.hd { flex-wrap:wrap; }
.hd .ct { margin-top:3px; font-size:10.5px; flex-basis:100%; }
.hd.logo { flex-direction:column; align-items:flex-start; gap:4px; }
.parties { display:grid; grid-template-columns:1fr 1fr; gap:24px; margin:14px 0 18px; min-height:24mm; }
.parties .to { padding:8px 10px; border:1px solid #000; }
.parties b { font-size:12px; }
.ref { display:grid; grid-template-columns:1fr auto 1fr; align-items:end; margin-bottom:8px; }
.ref .k { display:inline-block; min-width:16mm; }
.ref h1 { margin:0; font-size:20px; font-weight:400; letter-spacing:.01em; }
.ref h1 b { font-weight:700; }
.meta { display:grid; grid-template-columns:repeat(4,1fr); border:1px solid #000; margin-bottom:10px; }
.meta div { padding:5px 8px; border-left:1px solid #000; }
.meta div:first-child { border-left:0; }
.meta small { display:block; font-size:9px; text-transform:uppercase; letter-spacing:.06em; }
table { width:100%; border-collapse:collapse; }
thead { display:table-header-group; }
th { padding:6px 6px; font-size:10px; font-weight:700; text-transform:uppercase; letter-spacing:.05em; text-align:left; border-top:1.5px solid #000; border-bottom:1.5px solid #000; }
td { padding:5px 6px; border-bottom:.5px solid #999; vertical-align:top; }
tr { break-inside:avoid; }
.n { text-align:right; white-space:nowrap; font-variant-numeric:tabular-nums; }
.c { text-align:center; }
tr.pay td { font-style:normal; }
tr.pay td.lb { padding-left:16px; }
.grow { flex:1; min-height:8mm; }
.foot { border:1px solid #000; padding:10px 12px 0; break-inside:avoid; }
.sum { display:grid; grid-template-columns:auto 1fr auto; gap:18px; align-items:start; }
.tot td { border:1px solid #000; padding:4px 10px; }
.tot th { border:1px solid #000; padding:3px 10px; text-align:right; }
.net { text-align:right; font-size:12px; }
.net b { display:block; font-size:18px; margin-top:2px; font-variant-numeric:tabular-nums; }
.words { margin:10px 0 0; }
.words u { text-underline-offset:2px; }
.words p { margin:3px 0 0 10px; font-weight:700; }
.sig { width:58mm; height:22mm; border:1px solid #000; position:relative; justify-self:end; }
.sig span { position:absolute; right:6px; bottom:4px; font-size:10px; }
.terms { margin:10px 0 2px; }
.thanks { text-align:center; margin:6px 0 8px; }
.legal { margin:0 -12px; padding:6px 12px; border-top:1px solid #000; text-align:center; font-size:9.5px; line-height:1.5; }
.printed { display:flex; justify-content:space-between; margin-top:4px; font-size:9px; }
.notice { font-size:9.5px; margin:0 0 8px; }
`;

  /* input : { saved, data, seller, roomLabel(roomId), boardLabel(key), words(cents), now(Date) } */
  function proforma(input) {
    const saved = input.saved || {}, d = saved.draft || {}, data = input.data || {}, src = data.source || {};
    const seller = input.seller || {};
    const rooms = Array.isArray(src.rooms) ? src.rooms : [];
    const roomLabel = typeof input.roomLabel === 'function' ? input.roomLabel : (id) => id;
    const boardLabel = typeof input.boardLabel === 'function' ? input.boardLabel : () => '';
    const words = typeof input.words === 'function' ? input.words : () => '';
    const now = input.now instanceof Date ? input.now : new Date();
    const lines = Array.isArray(d.lines) ? d.lines : [];
    const payers = Array.isArray(d.payers) ? d.payers : [];

    /* Le voyageur à gauche ; à droite, le compte qui paie (agence, société). */
    const guest = rooms.find((r) => r && r.name)?.name || payers.find((p) => p.kind === 'individual')?.name || '';
    const account = payers.find((p) => p && p.kind && p.kind !== 'individual');
    const codes = [...new Set(rooms.map((r) => r && r.code).filter(Boolean))];
    const firstIn = rooms.map((r) => r && r.checkIn).filter(Boolean).sort()[0] || '';

    /* Encaissements détaillés : les règlements de compte connus du serveur. */
    const pays = (Array.isArray(src.accountPayments) ? src.accountPayments : [])
      .filter((p) => p && !p.voidedAt && Number(p.amountCents) > 0)
      .map((p) => ({ date: String(p.date || ''), qty: 1, label: 'Encaissement ' + (METHOD[p.method] || 'règlement') + (p.reference ? ' · ' + p.reference : ''), amount: -Math.round(p.amountCents), pay: true }));
    const rows = lines.map((l) => {
      const room = l.roomId ? roomLabel(l.roomId) : '';
      const board = l.board && l.board !== 'room_only' ? boardLabel(l.board) : '';
      const label = [l.kind === 'lodging' && board ? board : l.label, room].filter(Boolean).join(' ');
      return { date: String(l.date || ''), qty: l.quantity || 1, label, amount: Math.round(l.amountCents) || 0, pay: false };
    }).concat(pays).map((r, i) => ({ ...r, i }))
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.pay - b.pay) || a.i - b.i));
    let run = 0;
    const body = rows.map((r) => {
      run += r.amount;
      return `<tr${r.pay ? ' class="pay"' : ''}><td>${esc(day(r.date))}</td><td class="c">${esc(r.qty)}</td><td class="lb">${esc(r.label)}</td><td class="n">${money(r.amount)}</td><td class="n">${money(run)}</td></tr>`;
    }).join('');

    const total = Math.round(Number(d.totalCents) || 0);
    const itemised = -pays.reduce((s, p) => s + p.amount, 0);
    const paid = Number.isSafeInteger(d.paidCents) ? d.paidCents : itemised;
    const net = total - paid;
    const inWords = words(total);

    const contact = [seller.phone ? 'Tél : ' + esc(seller.phone) : '', seller.email ? 'Email : ' + esc(seller.email) : ''].filter(Boolean).join('&nbsp;&nbsp;·&nbsp;&nbsp;');
    const legal1 = [seller.legalName || seller.name, [seller.address, seller.city].filter(Boolean).join(' - ')].filter(Boolean).map(esc).join('&nbsp;&nbsp;');
    const ids = [['RC', seller.rc], ['CNSS', seller.cnss], ['IF', seller.fiscal], ['Patente', seller.patente], ['ICE', seller.ice]]
      .filter(([, v]) => v).map(([k, v]) => k + ' ' + esc(v)).join(' - ');
    const bank = seller.bank || seller.rib || '';
    const printed = now.toLocaleDateString('fr-FR', { timeZone: 'Africa/Casablanca' }) + ' ' + now.toLocaleTimeString('fr-FR', { timeZone: 'Africa/Casablanca', hour12: false });

    return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Facture proforma${codes.length ? ' ' + esc(codes.join(', ')) : ''}</title><style>${CSS}</style></head><body><div class="sheet">
<header class="hd${seller.logo ? ' logo' : ''}">${seller.logo ? `<img src="${esc(seller.logo)}" alt="${esc(seller.name || seller.legalName || '')}">` : `<div class="nm">${esc(seller.name || seller.legalName || '')}</div>`}${contact ? `<div class="ct">${contact}</div>` : ''}</header>
<section class="parties"><div><b>${esc(guest)}</b></div>${account ? `<div class="to"><b>${esc(account.name)}</b>${account.address ? `<br>${esc(account.address)}` : ''}${account.ice ? `<br>ICE ${esc(account.ice)}` : ''}</div>` : '<div></div>'}</section>
<section class="ref"><div><div><span class="k">Résa n°</span> : ${esc(codes.join(', '))}</div><div><span class="k">Date</span> : ${esc(day(firstIn))}</div></div><h1>Facture <b>Proforma</b></h1><div></div></section>
<section class="meta"><div><small>Client</small>${esc(account ? account.name : guest)}</div><div><small>Réf.</small>${esc(codes.join(', '))}</div><div><small>Date</small>${esc(now.toLocaleDateString('fr-FR', { timeZone: 'Africa/Casablanca' }))}</div><div><small>Observ. / Voucher</small>${esc(d.note || '')}</div></section>
<p class="notice">Document non fiscal : il ne vaut ni facture ni reçu de paiement.</p>
<table><thead><tr><th style="width:22mm">Date</th><th class="c" style="width:12mm">Qté</th><th>Libellé</th><th class="n" style="width:28mm">Mt TTC</th><th class="n" style="width:28mm">Cumul</th></tr></thead><tbody>${body}</tbody></table>
<div class="grow"></div>
<section class="foot">
  <div class="sum">
    <table class="tot"><thead><tr><th>Total TTC</th><th>Déjà réglé</th></tr></thead><tbody><tr><td class="n"><b>${money(total)}</b></td><td class="n">${money(paid)}</td></tr></tbody></table>
    <div></div>
    <div class="net">Net à payer (Dh) :<b>${money(net)}</b></div>
  </div>
  <div class="sum" style="margin-top:6px">
    <div class="words">${inWords ? `<u>Arrêtée la présente facture proforma à la somme de :</u><p>*** ${esc(inWords.charAt(0).toUpperCase() + inWords.slice(1))} ***</p>` : ''}</div>
    <div></div>
    <div class="sig"><span>Signature client</span></div>
  </div>
  <p class="terms">Règlement sur présentation de la facture - Bills are due upon delivery of the invoice.</p>
  <p class="thanks">Nous vous remercions de votre visite</p>
  ${legal1 || ids || bank ? `<div class="legal">${legal1 ? legal1 + '<br>' : ''}${ids ? ids + '<br>' : ''}${bank ? 'Banques : ' + esc(bank) : ''}</div>` : ''}
</section>
<div class="printed"><span>le ${esc(printed)}</span><span>Imprimée par Kiwi</span></div>
</div></body></html>`;
  }

  function print(html, title) {
    const frame = document.createElement('iframe');
    frame.title = title;   // un cadre hors écran ; l'appelant le nomme (« Facture proforma », document en français)
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:820px;height:1160px;border:0';
    frame.srcdoc = html;
    frame.onload = () => {
      try {
        frame.contentWindow.addEventListener('afterprint', () => frame.remove(), { once: true });
        frame.contentWindow.focus();
        frame.contentWindow.print();
      } catch (_) { frame.remove(); }
    };
    document.body.appendChild(frame);
    return frame;
  }

  /* ── Le bouton « Imprimer la version enregistrée » du dossier ───────────────
   * Le dossier (assets/hotel/editors.js) imprimait sa vieille feuille. Ce module
   * prend le clic avant lui : il retrouve le dossier par la première chambre
   * listée (data-hx-open-stay), relit sur le serveur la préfacture ENREGISTRÉE
   * (la même route que le dossier) et l'imprime en proforma. Le bouton n'est
   * actif que si rien n'est en cours de saisie, donc la version relue est bien
   * celle de l'écran. En cas d'échec, l'ancienne impression part comme avant. */
  const BOARDS = { room_only: 'Logement seul', bb: 'Bed & Breakfast', hb_lunch: 'Demi-pension · déjeuner', hb_dinner: 'Demi-pension · dîner', full_board: 'Pension complète' };
  function merchantSlug() {
    try {
      return String(window.KiwiStore?.slugFor?.(window.KiwiVenue?.getVenue?.())
        || window.KiwiVenue?.getCurrentVenueData?.()?.slug
        || window.KiwiMe?.merchant || '').trim();
    } catch (_) { return ''; }
  }
  async function readJson(url) {
    const res = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body && body.error || 'read-failed');
    return body;
  }
  async function printDossier(host, stayId) {
    const merchant = merchantSlug();
    if (!merchant) throw new Error('no-merchant');
    const stays = await readJson('/api/hotel/stays?' + new URLSearchParams({ merchant, id: stayId, includeCancelled: '1' }));
    const stay = (stays.stays || []).find((b) => b && b.id === stayId);
    if (!stay) throw new Error('stay-not-found');
    const data = await readJson('/api/hotel/billing-draft?' + new URLSearchParams({ merchant, dossierId: stay.hotel?.dossierId || stay.id }));
    if (!data.saved || !data.saved.draft || !data.source) throw new Error('no-saved-draft');
    /* Le libellé de chambre tel que le dossier l'affiche (« Ch. 135 »). */
    const byStay = new Map();
    host.querySelectorAll('[data-hx-open-stay]').forEach((b) => {
      const label = String(b.closest('article')?.querySelector('span')?.textContent || '').split(' · ')[0].trim();
      if (label) byStay.set(b.dataset.hxOpenStay, label);
    });
    const byRoom = new Map((data.source.rooms || []).map((r) => [r.roomId, byStay.get(r.id)]).filter(([, v]) => v));
    let seller = {};
    try { seller = window.KiwiInvoice?.getSellerBusiness?.() || {}; } catch (_) {}
    const html = proforma({
      saved: data.saved, data, seller,
      roomLabel: (id) => byRoom.get(id) || (/^room:\d+$/.test(id) ? 'Ch. ' + id.slice(5) : ''),
      boardLabel: (k) => BOARDS[k] || '',
      words: window.KiwiInvoice?.amountWords?.amountInWordsFr,
    });
    return print(html, 'Facture proforma');
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest && e.target.closest('[data-hx-print-draft]');
      if (!btn || btn.disabled || btn.__hxPaperBusy) return;
      const host = btn.closest('[data-hx-dossier-body]');
      const stayId = host && host.querySelector('[data-hx-open-stay]')?.dataset.hxOpenStay;
      if (!stayId) return;
      e.stopPropagation();
      e.preventDefault();
      btn.__hxPaperBusy = true;
      printDossier(host, stayId)
        .catch(() => { try { if (typeof btn.onclick === 'function') btn.onclick.call(btn); } catch (_) {} })
        .finally(() => { btn.__hxPaperBusy = false; });
    }, true);
  }

  window.KiwiHotelPaper = Object.freeze({ proforma, print, money });
})();
