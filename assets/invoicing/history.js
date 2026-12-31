/* Exports: getSaleInvoices, rowsFor, stats, paintStats, legacyDocs, paintNotices, tabsHtml, newLabel, visibleRows, paintRegister, paintAll, renderList, csvCell, exportCsv.
 * Reads: explicit dependencies passed per call; window APIs declared in split.json.
 * The entry owns screen state. No sibling module or private global is read. */
export function getSaleInvoices({cache, dayIn, ownData, today}, self, args) {
function getSaleInvoices() {
    try {
      const cached = ownData() ? cache.sales : (window.KiwiInvoice?.getCachedInvoices?.() || {});
      return Object.values(cached).map((doc) => {
        const id = String(doc.number || (doc.seq ? ('F-' + doc.seq) : 'Facture'));
        const customer = (doc.customer && doc.customer.name) || 'Client de passage';
        const contact = (doc.customer && doc.customer.ice) ? ('ICE ' + doc.customer.ice) : 'Vente comptoir';
        const issueDate = doc.issuedTs ? dayIn(doc.issuedTs) : today();
        const total = (doc.totals && Number(doc.totals.ttc)) || 0;
        return {id, customer, contact, issueDate, dueDate: issueDate, total, isSaleInvoice: true, rawDoc: doc};
      });
    } catch (_) { return []; }
  }
return getSaleInvoices.apply(self, args);
}
export function rowsFor({cache}, self, args) {
function rowsFor(ty) { return cache[ty] || []; }
return rowsFor.apply(self, args);
}
export function stats({registerStats}, self, args) {
function stats() { return registerStats; }
return stats.apply(self, args);
}
export function paintStats({T, TYPES, esc, getSaleInvoices, money, overlay, rowsFor, stats}, self, args) {
function paintStats() {
    const box = overlay?.querySelector('[data-inv-stats]'); if (!box) return;
    const t = T(), s = stats() || {outstanding:null, late:null, paidMonth:null, waiting:'·', lateCount:'·', total:'·'};
    const total = s.total;
    box.innerHTML = `<article class="inv-stat"><div class="inv-stat-label">${esc(t.outstanding)}</div><div class="inv-stat-value" data-stat="outstanding">${s.outstanding == null ? '·' : money(s.outstanding)} <small>${esc(t.cur)}</small></div><div class="inv-stat-note">${s.waiting} ${esc(t.awaiting)}</div></article>
      <article class="inv-stat alert"><div class="inv-stat-label">${esc(t.overdue)}</div><div class="inv-stat-value" data-stat="overdue">${s.late == null ? '·' : money(s.late)} <small>${esc(t.cur)}</small></div><div class="inv-stat-note">${s.lateCount} ${esc(t.needsFollowup)}</div></article>
      <article class="inv-stat"><div class="inv-stat-label">${esc(t.paidMonth)}</div><div class="inv-stat-value" data-stat="paid">${s.paidMonth == null ? '·' : money(s.paidMonth)} <small>${esc(t.cur)}</small></div><div class="inv-stat-note">${esc(t.collected)}</div></article>
      <article class="inv-stat"><div class="inv-stat-label">${esc(t.documents)}</div><div class="inv-stat-value" data-stat="docs">${total}</div><div class="inv-stat-note">${esc(t.totalDocs)}</div></article>`;
  }
return paintStats.apply(self, args);
}
export function legacyDocs({lsGet, ownData, venueId}, self, args) {
function legacyDocs() {
    if (!ownData()) return [];
    try {
      const a = JSON.parse(lsGet('kiwi:invoices:v1:' + venueId()) || '[]');
      return Array.isArray(a) ? a.filter(x => x && x.id != null && Array.isArray(x.items)) : [];
    } catch (_) { return []; }
  }
return legacyDocs.apply(self, args);
}
export function paintNotices({T, authBlocked, esc, legacyDocs, offline, overlay, tpl}, self, args) {
function paintNotices() {
    const box = overlay?.querySelector('[data-inv-notices]'); if (!box) return;
    const t = T(), parts = [];
    const legacy = legacyDocs();
    if (legacy.length) {
      // A document the server set aside says which one and why, so the owner can redo it (importSkip, stored by actImportLegacy).
      // Every reason depends on the document alone: when all are held, no button offers a retry that can only fail again.
      // Each held row carries its own way out (heldAct): redo it in the composer, send it again at an accepted VAT rate, or delete the device copy.
      const held = legacy.filter((d) => d.importSkip), bad = (d) => heldLine(d), why = (d) => heldWhy(t, tpl, d);
      const rate = (d) => d.importSkip === 'unsupported-tax-rate' ? `<label class="inv-legacy-rate"><select data-inv-held-rate aria-label="${esc(t.heldRateLabel)}">${[20, 14, 10, 7, 0].map((r) => `<option value="${r}">${r} %</option>`).join('')}</select><button class="inv-btn small" type="button" data-activation=write data-inv-act="held-rate">${esc(t.heldRateBtn)}</button></label>` : '';
      const acts = (d) => `<span class="inv-legacy-acts">${rate(d)}<button class="inv-btn small" type="button" data-inv-act="held-redo">${esc(t.heldRedo)}</button><button class="inv-btn small danger" type="button" data-inv-act="held-del">${esc(t.heldDelete)}</button></span>`;
      const all = held.length === legacy.length, list = held.length ? `<div class="inv-legacy-held" data-inv-legacy-why><div class="inv-legacy-held-top"><p class="inv-legacy-held-h">${esc(tpl(t.legacyHeld, {n: held.length}))}</p><button class="inv-btn small" type="button" data-inv-act="held-csv">${esc(t.heldCsv)}</button></div><ul>${held.map((d) => `<li data-held="${esc(heldRef(d))}"><span class="inv-legacy-ref">${esc(String(d.id).trim())}</span><span class="inv-legacy-who">${esc(String(d.customer || ''))}</span><span class="inv-legacy-reason">${esc(why(d))}</span>${acts(d)}</li>`).join('')}</ul></div>` : '';
      parts.push(`<div class="inv-banner${held.length ? ' has-held' : ''}" data-inv-legacy><div class="inv-banner-copy"><strong>${esc(legacy.length === 1 ? t.legacyOne : tpl(t.legacyBanner, {n: legacy.length}))}</strong><span>${esc(all ? t.legacyFix : t.legacyHint)}</span></div>${all ? '' : `<button data-activation=write class="inv-btn small primary" type="button" data-inv-act="import-legacy">${esc(t.legacyImport)}</button>`}${list}</div>`);
    }
    if (authBlocked) parts.push(`<div class="inv-banner warn" role="status" data-inv-auth>${esc(t.authError)}</div>`);
    else if (offline) parts.push(`<div class="inv-banner warn" role="status" data-inv-offline>${esc(t.offline)}</div>`);
    box.innerHTML = parts.join('');
  }
return paintNotices.apply(self, args);
}
export function tabsHtml({T, esc, tab}, self, args) {
function tabsHtml() {
    const t = T();
    return [['invoice', t.tabInvoices], ['quote', t.tabQuotes], ['credit_note', t.tabCredits], ['sales', t.sales]]
      .map(([k, l]) => `<button class="inv-tab${tab === k ? ' on' : ''}" type="button" role="tab" aria-selected="${tab === k}" data-lens-item data-inv-act="tab" data-v="${k}">${esc(l)}</button>`).join('');
  }
return tabsHtml.apply(self, args);
}
export function newLabel({T, tab}, self, args) {
function newLabel() { return tab === 'quote' ? T().newQuote : T().newInvoice; }
return newLabel.apply(self, args);
}
export function visibleRows({filter, getSaleInvoices, query, rowsFor, tab}, self, args) {
function visibleRows() {
    const q = query.trim().toLowerCase();
    if (tab === 'sales') {
      return getSaleInvoices().sort((a,b) => Number(b.rawDoc.issuedTs) - Number(a.rawDoc.issuedTs) || b.id.localeCompare(a.id)).filter(r => !q || String(r.id).toLowerCase().includes(q) || String(r.customer).toLowerCase().includes(q));
    }
    return rowsFor(tab).filter(r => {
      if (tab === 'invoice') {
        const ds = r.displayStatus;
        const ok = filter === 'all' || (filter === 'draft' && ds === 'draft') || (filter === 'paid' && ds === 'paid')
          || (filter === 'overdue' && ds === 'overdue') || (filter === 'collect' && (ds === 'issued' || ds === 'partial' || ds === 'overdue'));
        if (!ok) return false;
      }
      return !q || String(r.number).toLowerCase().includes(q) || String(r.customer.name).toLowerCase().includes(q) || String(r.customer.ice).includes(q);
    });
  }
return visibleRows.apply(self, args);
}
export function paintRegister({ICON, NO_OF, T, esc, filter, fmtDate, loadingList, loadingMore, money, newLabel, nextCursor, overlay, rowsFor, statusHtml, tab, tpl, visibleRows}, self, args) {
function paintRegister() {
    const root = overlay?.querySelector('[data-inv-list]'); if (!root || !root.querySelector('[data-inv-table]')) return;
    const t = T();
    root.querySelector('[data-inv-filters]').innerHTML = tab === 'invoice'
      ? [['all', t.fAll], ['collect', t.fCollect], ['overdue', t.fOverdue], ['paid', t.fPaid], ['draft', t.fDraft]].map(([k, l]) => `<button class="inv-filter${filter === k ? ' on' : ''}" type="button" data-inv-act="filter" data-v="${k}">${esc(l)}</button>`).join('')
      : '';
    const newBtn = root.querySelector('[data-inv-act="new"]');
    if (newBtn) { newBtn.hidden = tab === 'credit_note'; newBtn.querySelector('[data-new-label]').textContent = newLabel(); }
    const rows = visibleRows();
    let html;
    if (loadingList && !rows.length && tab !== 'sales') {
      html = `<div class="inv-empty"><p>${esc(t.loading)}</p></div>`;
    } else if (rows.length) {
      const dueHead = tab === 'quote' ? t.colValid : t.colDue;
      html = `<div class="inv-table-wrap" tabindex="0" role="region" aria-label="${esc(t.title)}"><table class="inv-table"><thead><tr><th>${esc(t.colNo)}</th><th>${esc(t.colCustomer)}</th><th>${esc(t.colIssued)}</th><th>${esc(tab === 'credit_note' ? '' : dueHead)}</th><th>${esc(t.colStatus)}</th><th>${esc(t.colAmount)}</th></tr></thead><tbody>${rows.map(r => {
        if (r.isSaleInvoice) {
          return `<tr data-inv-act="sale-open" data-inv-sale-open="${esc(r.id)}" data-id="${esc(r.id)}" tabindex="0"><td><span class="inv-no">${esc(r.id)}</span></td><td><span class="inv-customer">${esc(r.customer)}</span><span class="inv-customer-sub">${esc(r.contact || '·')}</span></td><td class="inv-date" data-label="${esc(t.colIssued)}">${esc(fmtDate(r.issueDate))}</td><td class="inv-date" data-label="${esc(t.colDue)}">${esc(fmtDate(r.dueDate))}</td><td>${statusHtml('invoice', 'paid')}</td><td class="inv-money">${money(Math.round((Number(r.total) || 0) * 100))} MAD${r.rawDoc.number ? `<button class="inv-sale-xml" type="button" data-inv-act="ubl-sale" data-id="${esc(r.id)}" aria-label="XML UBL, ${esc(r.id)}">XML</button>` : ''}</td></tr>`;
        }
        const due = r.type === 'quote' ? (r.validUntil || r.dueDate) : r.dueDate;
        const sub = r.type === 'credit_note' && r.originalNumber ? tpl(t.creditOn, {n: r.originalNumber}) : (r.customer.ice ? 'ICE ' + r.customer.ice : '·');
        const left = r.type === 'invoice' && (r.displayStatus === 'partial' || r.displayStatus === 'overdue') && r.balanceCents > 0 && r.balanceCents < r.ttcCents ? `<span class="inv-customer-sub">${esc(tpl(t.balanceLeft, {amount: money(r.balanceCents) + ' MAD'}))}</span>` : '';
        return `<tr data-inv-act="open" data-id="${esc(r.id)}" data-type="${esc(r.type)}" tabindex="0"><td><span class="inv-no">${esc(NO_OF(r))}</span></td><td><span class="inv-customer">${esc(r.customer.name)}</span><span class="inv-customer-sub">${esc(sub)}</span></td><td class="inv-date" data-label="${esc(t.colIssued)}">${esc(fmtDate(r.issueDate))}</td><td class="inv-date" data-label="${esc(dueHead)}">${esc(r.type === 'credit_note' ? '·' : fmtDate(due))}</td><td>${statusHtml(r.type, r.displayStatus)}</td><td class="inv-money">${money(r.ttcCents)} MAD${left}</td></tr>`;
      }).join('')}</tbody></table></div>`;
    } else {
      const hasAny = tab === 'sales' ? false : rowsFor(tab).length > 0;
      const msg = tab === 'sales' ? [t.salesSub, ''] : hasAny ? [t.emptyFilter, ''] : ({invoice: [t.emptyInvoice, t.emptyInvoiceSub], quote: [t.emptyQuote, t.emptyQuoteSub], credit_note: [t.emptyCredit, t.emptyCreditSub]}[tab]);
      html = `<div class="inv-empty"><div class="inv-empty-mark">${ICON.invoice}</div><h4>${esc(msg[0])}</h4><p>${esc(msg[1])}</p>${tab === 'credit_note' || hasAny ? '' : `<button class="inv-btn primary" type="button" data-inv-act="new">${ICON.plus}${esc(newLabel())}</button>`}</div>`;
    }
    if (nextCursor[tab] && !(loadingList && !rows.length)) {
      html += `<div class="inv-more"><button class="inv-btn" type="button" data-inv-act="more"${loadingMore ? ' disabled aria-busy="true"' : ''}>${esc(loadingMore ? t.loading : t.loadMore)}</button></div>`;
    }
    root.querySelector('[data-inv-table]').innerHTML = html;
  }
return paintRegister.apply(self, args);
}
export function paintAll({currentView, overlay, paintNotices, paintRegister, paintStats}, self, args) {
function paintAll() { if (!overlay || currentView !== 'list') return; paintNotices(); paintStats(); paintRegister(); }
return paintAll.apply(self, args);
}
export function renderList({ICON, T, esc, newLabel, overlay, ownData, paintAll, query, show, tabsHtml}, self, args) {
function renderList() {
    const t = T();
    overlay.querySelector('[data-inv-list]').innerHTML = `<div class="inv-toolbar"><div class="inv-toolbar-copy"><h3>${esc(t.overview)}</h3><p>${esc(t.overviewSub)}</p></div><div class="inv-toolbar-actions"><button data-activation=money class="inv-btn" type="button" data-inv-act="export">${ICON.export}${esc(t.export)}</button><button data-activation=money class="inv-btn" type="button" data-inv-act="export-all" aria-live="polite">${ICON.export}${esc(t.exportAll)}</button><button class="inv-btn primary" type="button" data-inv-act="new">${ICON.plus}<span data-new-label>${esc(newLabel())}</span></button></div></div>
      <div data-inv-notices></div>
      <div class="inv-stats" data-inv-stats></div>
      <section class="inv-register"><div class="inv-tabs" role="tablist" data-lens-demo>${tabsHtml()}</div><div class="inv-register-head"><div class="inv-filters" data-inv-filters></div><input class="inv-search" type="search" value="${esc(query)}" data-inv-search placeholder="${esc(t.search)}" aria-label="${esc(t.search)}"></div><div data-inv-table></div></section>
      <p class="inv-foot-note">${esc(ownData() ? t.serverNote : t.demoNote)}</p>`;
    show('list'); paintAll();
  }
return renderList.apply(self, args);
}
export function csvCell({}, self, args) {
function csvCell(v, asText) {
    let s = String(v == null ? '' : v);
    if (asText && /^\d+$/.test(s)) return '="' + s + '"';
    /* Même cité, un tableur exécute une cellule qui commence par = + - @ : les
       noms de clients sont des données non fiables. */
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }
return csvCell.apply(self, args);
}
export function exportCsv({NO_OF, T, api, normRow, dayIn, filter, query, overlay, csvCell, csvMoney, statusLabel, tab, toast, today, visibleRows}, self, args) {
function exportCsv(full = false, suppliedRows) {
    const t = T();
    if (full) return (async () => {
      const button = overlay?.querySelector('[data-inv-act="export-all"]');
      if (button?.disabled) return;
      if (button) { button.disabled = true; button.setAttribute('aria-busy', 'true'); }
      const rows = [], seen = new Set(), cursors = new Set();
      let cursor;
      try {
        do {
          const page = await api('GET', {type: tab, ...(cursor ? {cursor} : {})});
          const batch = tab === 'sales' ? page.invoices : page.docs;
          if (!Array.isArray(batch)) throw new Error('invalid-export-page');
          for (const raw of batch) {
            const key = tab === 'sales' ? raw.saleId : raw.id;
            if (seen.has(key)) continue;
            seen.add(key);
            rows.push(tab === 'sales' ? raw : normRow(raw));
          }
          if (button) button.textContent = t.exportProgress.replace('{n}', rows.length);
          cursor = page.nextCursor;
          if (cursor && cursors.has(cursor)) throw new Error('repeated-export-cursor');
          if (cursor) cursors.add(cursor);
        } while (cursor);
        const filtered = visibleRowsForExport(rows);
        return exportCsv(false, filtered);
      } catch (_) { toast(t.exportFailed); }
      finally { if (button) { button.disabled = false; button.removeAttribute('aria-busy'); button.textContent = t.exportAll; } }
    })();
    function visibleRowsForExport(rows) {
      if (tab === 'sales') return filterExportRows({filter, query, tab, getSaleInvoices: () => rows.map(r => {
        const d = r.snapshot;
        return {id: d.number || ('F-' + d.seq), customer: d.customer?.name || '', issueDate: d.issuedTs ? dayIn(d.issuedTs) : today(), dueDate: d.issuedTs ? dayIn(d.issuedTs) : today(), total: d.totals?.ttc || 0, rawDoc: d};
      }), rowsFor: () => []}, null, []);
      return filterExportRows({filter, query, tab, rowsFor: () => rows}, null, []);
    }
    const rows = suppliedRows || visibleRows();
    let head, body;
    if (tab === 'sales') {
      head = [t.colNo, t.colCustomer, t.colIssued, t.colDue, t.colStatus, t.colAmount];
      body = rows.map(r => [r.id, r.customer, r.issueDate, r.dueDate, t.stPaid, csvMoney(Math.round((Number(r.total) || 0) * 100))]);
    } else if (tab === 'quote') {
      head = [t.colNo, t.colCustomer, 'ICE', t.colIssued, t.colValid, t.colStatus, t.colAmount];
      body = rows.map(r => [NO_OF(r), r.customer.name, r.customer.ice, r.issueDate, r.validUntil || r.dueDate, statusLabel(r.type, r.displayStatus), csvMoney(r.ttcCents)]);
    } else if (tab === 'credit_note') {
      head = [t.colNo, t.docInvoice, t.colCustomer, 'ICE', t.colIssued, t.colStatus, t.colAmount];
      body = rows.map(r => [NO_OF(r), r.originalNumber, r.customer.name, r.customer.ice, r.issueDate, statusLabel(r.type, r.displayStatus), csvMoney(r.ttcCents)]);
    } else {
      head = [t.colNo, t.colCustomer, 'ICE', t.colIssued, t.colDue, t.colStatus, t.colAmount, t.balance];
      body = rows.map(r => [NO_OF(r), r.customer.name, r.customer.ice, r.issueDate, r.dueDate, statusLabel(r.type, r.displayStatus), csvMoney(r.ttcCents), csvMoney(r.balanceCents)]);
    }
    const iceCol = head.indexOf('ICE');
    const csv = '﻿' + [head].concat(body).map((row, ri) => row.map((v, ci) => csvCell(v, ri > 0 && ci === iceCol && iceCol >= 0)).join(';')).join('\r\n');
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'kiwi-' + ({invoice: 'factures', quote: 'devis', credit_note: 'avoirs', sales: 'factures-vente'}[tab]) + '-' + today() + '.csv';
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); toast(t.exported);
    return csv;
  }
return exportCsv.apply(self, args);
}

const filterExportRows = visibleRows;

/* ── Held device invoices (note Fable du 30 nov. 2026) ───────────────────────
 * The server keeps a refused device invoice aside with its reason (paintNotices
 * lists it). Each one can now be redone in the composer, imported again at an
 * accepted VAT rate, exported with the others, or deleted from the device.
 * Keyed as the server keys it (control characters, spaces, 40 characters). */
const HELD_LINES = 200;
export function heldRef(d) { return String(d?.id ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, 40); }
const finite = (v) => v !== '' && v != null && Number.isFinite(Number(v));
/** The line the server could not read: its own answer (importLine, importField), else the first line with a price or quantity that is not a number at or above 0. */
export function heldLine(d) {
  if (!d || d.importSkip !== 'invalid-lines') return null;
  const items = Array.isArray(d.items) ? d.items : [];
  let n = Number(d.importLine) || 0, f = d.importField === 'qty' ? 'qty' : 'price';
  if (!n) {
    const i = items.findIndex((it) => it && typeof it === 'object' && (it.description || Number(it.price) > 0) && (!(finite(it.price) && Number(it.price) >= 0) || !(finite(it.qty) && Number(it.qty) >= 0)));
    if (i < 0) return null;
    n = i + 1; f = finite(items[i].price) && Number(items[i].price) >= 0 ? 'qty' : 'price';
  }
  /* `n` counts the lines the composer shows (empty rows left out), `r` the raw line the server read. */
  const shown = heldItems(d).indexOf(items[n - 1]);
  return {n: shown >= 0 ? shown + 1 : n, r: n, f, d: String(items[n - 1]?.description || '·').replace(/\s+/g, ' ').trim().slice(0, 40) || '·'};
}
/** Removes one held invoice from the device copy, by its server key. */
export function heldDrop({legacyDocs, lsSet, lsDel, venueId}, self, [ref]) {
  const key = 'kiwi:invoices:v1:' + venueId(), rest = legacyDocs().filter((d) => heldRef(d) !== ref);
  if (rest.length) lsSet(key, JSON.stringify(rest)); else lsDel(key);
  return rest;
}
/** Why the server kept this one aside, in words (the list and the CSV say the same). */
export function heldWhy(t, tpl, d) {
  const line = heldLine(d);
  if (line) return tpl(t.whyLineAt, {n: line.n, d: line.d, f: line.f === 'qty' ? t.fieldQty : t.fieldPrice});
  const n = heldItems(d).length;
  return tpl({'unsupported-tax-rate': t.whyRate, 'too-many-lines': t.whyMany, 'invalid-lines': t.whyLines, 'no-lines': t.whyEmpty, 'rest': n === 1 ? t.whyRest1 : t.whyRest}[d.importSkip] || t.whyOther, {r: String(d.taxRate ?? ''), n});
}
/* La forme qui s'accorde avec n (arabe : duel, 11 à 99, centaine ronde). */
const plural = (t, key, n) => (n === 1 && t[key + '1']) || (n === 2 && t[key + '2']) || (n % 100 >= 11 && t[key + '11']) || (n >= 100 && n % 100 <= 2 && t[key + '100']) || t[key];
const readable = (v) => finite(v) && Number(v) >= 0;
/** Every line a redo carries whose price or quantity cannot be read, whatever
 *  the reason the server gave (a « suite » or a too-long invoice too): {i, f, v}
 *  with `i` its place in the composer. A missing quantity counts as 1, as the
 *  redo fills it; a missing or unreadable price is never filled in silently. */
export function heldBadLines(d) {
  const items = heldItems(d), out = items.map((it, i) => (!readable(it.price) ? {i, f: 'price', v: it.price} : it.qty != null && it.qty !== '' && !readable(it.qty) ? {i, f: 'qty', v: it.qty} : null)).filter(Boolean);
  const line = heldLine(d), at = line ? items.indexOf((Array.isArray(d.items) ? d.items : [])[line.r - 1]) : -1;
  if (at >= 0 && !out.some((b) => b.i === at)) out.push({i: at, f: line.f, v: d.items[line.r - 1]?.[line.f === 'qty' ? 'qty' : 'price']});
  return out.sort((a, b) => a.i - b.i);
}
/** Marks the rows to fix in the composer: red outline, the field aria-invalid,
 *  the reason written under the row (not only in a toast). Typing a readable
 *  number in that field lifts the mark. Returns the first field to focus. */
export function heldMark({t, tpl, root}, bad) {
  const rows = root.querySelectorAll('[data-inv-lines] [data-line]');
  let first = null;
  for (const b of bad) {
    const row = rows[b.i]; if (!row) continue;
    const input = row.querySelector(b.f === 'qty' ? '[data-l="qty"]' : '[data-l="unit"]'); if (!input) continue;
    const id = 'inv-held-why-' + b.i, note = document.createElement('p');
    note.className = 'inv-held-why'; note.id = id;
    note.textContent = tpl(t.heldRowWhy, {f: b.f === 'qty' ? t.fieldQty : t.fieldPrice, v: String(b.v ?? '').trim().slice(0, 20) || t.heldEmpty});
    row.classList.add('is-held-bad'); row.appendChild(note);
    input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', id); input.dataset.heldV = String(b.v ?? '').slice(0, 20);
    const lift = () => {
      const v = String(input.value).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
      if (v === '' || !readable(v)) return;
      input.removeAttribute('aria-invalid'); input.removeAttribute('aria-describedby'); note.remove();
      if (!row.querySelector('[aria-invalid="true"]')) row.classList.remove('is-held-bad');
      input.removeEventListener('input', lift);
    };
    input.addEventListener('input', lift);
    first = first || input;
  }
  return first;
}
/** The rows still marked, for the autosaved draft: reopened, they are marked again. */
export function heldPending(root) {
  const rows = [...(root ? root.querySelectorAll('[data-inv-lines] [data-line]') : [])];
  return rows.flatMap((row, i) => [...row.querySelectorAll('[aria-invalid="true"]')].map((input) => ({i, f: input.matches('[data-l="qty"]') ? 'qty' : 'price', v: input.dataset.heldV || ''})));
}
/** Before a save: a row still marked stops it, its field takes the focus and says why. */
export function heldBlock({t, tpl, toast, root}) {
  const input = root && root.querySelector('[data-inv-lines] [aria-invalid="true"]'); if (!input) return false;
  const rows = [...root.querySelectorAll('[data-inv-lines] [data-line]')], n = rows.indexOf(input.closest('[data-line]')) + 1;
  input.focus(); input.select?.();
  toast(tpl(t.heldFixFirst, {n, f: input.matches('[data-l="qty"]') ? t.fieldQty : t.fieldPrice}));
  return true;
}
/** The lines a redo can carry: objects with a description or a price, in order; a line holding only an unreadable price is kept too, to be fixed, never dropped. */
export function heldItems(d) { return (Array.isArray(d?.items) ? d.items : []).filter((it) => it && typeof it === 'object' && (it.description || Number(it.price) > 0 || (it.price != null && String(it.price).trim() !== '' && !(finite(it.price) && Number(it.price) >= 0)))); }
/** A redo was saved: the device copy goes, unless the redo carried only the
 *  first `taken` lines of a longer invoice. Then the rest stays on the device,
 *  held as « suite de la facture », for a second invoice. Returns the lines left. */
export function heldDone({legacyDocs, lsSet, lsDel, venueId}, self, [ref, taken]) {
  const docs = legacyDocs(), doc = docs.find((d) => heldRef(d) === ref), rest = doc && taken ? heldItems(doc).slice(taken) : [];
  if (!rest.length) { heldDrop({legacyDocs, lsSet, lsDel, venueId}, self, [ref]); return 0; }
  const next = docs.map((d) => (d === doc ? {...d, items: rest, importSkip: 'rest', importLine: undefined, importField: undefined} : d));
  lsSet('kiwi:invoices:v1:' + venueId(), JSON.stringify(next));
  return rest.length;
}
export function heldAct({T, esc, tpl, toast, today, overlay, legacyDocs, lsSet, lsDel, venueId, paintNotices, renderComposer, actImportLegacy, csvMoney}, el, [a]) {
  const t = T(), docs = legacyDocs(), row = el.closest('[data-held]'), ref = row?.dataset.held, doc = docs.find((d) => heldRef(d) === ref);
  if (a === 'held-csv') {
    /* Une ligne du fichier par ligne de facture : le fichier garde tout ce que l'appareil garde. */
    const rows = docs.filter((d) => d.importSkip).flatMap((d) => {
      const reason = heldWhy(t, tpl, d), items = Array.isArray(d.items) ? d.items : [];
      const head = [heldRef(d), d.customer || '', d.issueDate || '', reason];
      if (!items.length) return [head.concat(['', '', '', '', d.taxRate ?? ''])];
      return items.map((it, i) => head.concat([i + 1, String(it?.description ?? ''), it?.qty ?? '', finite(it?.price) ? csvMoney(Math.round(Number(it.price) * 100)) : String(it?.price ?? ''), d.taxRate ?? '']));
    });
    const cell = (v) => { let x = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(x)) x = "'" + x; return '"' + x.replace(/"/g, '""') + '"'; };
    const csv = '\ufeff' + [[t.colNo, t.colCustomer, t.colIssued, t.heldColReason, t.heldColLine, t.desc, t.qty, t.unitHT, t.heldColRate]].concat(rows).map((r) => r.map(cell).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'})), link = document.createElement('a');
    link.href = url; link.download = 'kiwi-factures-a-refaire-' + today() + '.csv'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); toast(t.exported);
    return csv;
  }
  if (!doc) return;
  if (a === 'held-redo') {
    /* La nouvelle facture garde la date et la référence de l'ancienne ; une
       ligne illisible est montrée et nommée, pas remplie en silence ; au-delà
       de HELD_LINES lignes, le reste reste sur l'appareil (heldDone). */
    const all = heldItems(doc), items = all.slice(0, HELD_LINES), contact = String(doc.contact || '').trim();
    const bad = heldBadLines(doc).filter((b) => b.i < HELD_LINES);
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(doc.issueDate || '')) ? doc.issueDate : today();
    const lines = items.map((it) => ({description: String(it.description || '').slice(0, 300), qty: readable(it.qty) ? Number(it.qty) : 1, unitHT: readable(it.price) ? Math.round(Number(it.price) * 100) : 0, discountPct: 0, vatRate: [20, 14, 10, 7, 0].includes(Number(doc.taxRate)) ? Number(doc.taxRate) : 20}));
    const note = [tpl(t.heldNote, {ref}), String(doc.note || '')].filter(Boolean).join('\n').slice(0, 1000);
    renderComposer({type: 'invoice', status: 'draft', held: ref, heldTaken: all.length > HELD_LINES ? HELD_LINES : 0, customer: {name: String(doc.customer || '').slice(0, 120), email: contact.includes('@') ? contact : '', phone: contact && !contact.includes('@') ? contact.slice(0, 30) : ''}, lines, issueDate: day, note}, 'invoice');
    /* Après le focus que le composer pose sur le client (requestAnimationFrame) : la première ligne à corriger prend la main. */
    const mark = () => { const first = heldMark({t, tpl, root: overlay || document}, bad); if (first) { first.focus(); first.select?.(); } };
    if (bad.length && typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(mark));
    const b0 = bad[0], check = b0 ? tpl(t.heldCheck, {n: b0.i + 1, f: b0.f === 'qty' ? t.fieldQty : t.fieldPrice, v: String(b0.v ?? '').trim().slice(0, 20) || t.heldEmpty}) : '';
    const more = bad.length > 1 ? tpl(plural(t, 'heldMore', bad.length - 1), {n: bad.length - 1}) : '';
    toast([tpl(t.heldRedone, {ref}), check, more, all.length > HELD_LINES ? tpl(t.heldFirst, {n: HELD_LINES}) : ''].filter(Boolean).join(' '));
    return;
  }
  if (a === 'held-rate') {
    const rate = Number(row.querySelector('[data-inv-held-rate]')?.value);
    if (![20, 14, 10, 7, 0].includes(rate)) return;
    el.disabled = true; el.setAttribute('aria-busy', 'true');
    return Promise.resolve(actImportLegacy([{...doc, taxRate: rate, importSkip: undefined}])).finally(() => { el.disabled = false; el.removeAttribute('aria-busy'); });
  }
  if (a === 'held-del') {
    const box = row.querySelector('.inv-legacy-acts');
    box.innerHTML = `<span class="inv-legacy-ask" role="alert">${esc(tpl(t.heldDeleteAsk, {ref}))}</span><button class="inv-btn small danger" type="button" data-inv-act="held-del-yes">${esc(t.heldDelete)}</button><button class="inv-btn small" type="button" data-inv-act="held-del-no">${esc(t.heldKeep)}</button>`;
    box.querySelector('[data-inv-act="held-del-no"]')?.focus();
    return;
  }
  if (a === 'held-del-no') return paintNotices();
  if (a === 'held-del-yes') { heldDrop({legacyDocs, lsSet, lsDel, venueId}, null, [ref]); toast(tpl(t.heldDeleted, {ref})); return paintNotices(); }
}
