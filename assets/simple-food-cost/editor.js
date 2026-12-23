  /* ── rendu ───────────────────────────────────────────────────────────── */
  const statusLabel = (st) => tr({ ok: 'stOk', incomplete: 'stIncomplete', stale: 'stStale', empty: 'stEmpty' }[st] || 'stEmpty');
  const visibleSheets = () => S.sheets.filter((s) => S.showArchived || !s.archived);
  /* Le panneau emprunte les pièces du gabarit de page ; seules la grille de la
     fiche et la saisie des lignes lui sont propres. */
  const ic = (name) => `<i data-icon="${name}" aria-hidden="true"></i>`;
  const badge = (tone, label) => `<span class="kpg-badge ${tone}">${esc(label)}</span>`;
  const TONE = { ok: 'good', incomplete: 'warn', stale: 'warn' };
  const btn = (act, label, attrs, cls) => `<button type="button" class="${cls || 'kb'}" data-sfc="${act}"${attrs || ''}>${esc(label)}</button>`;
  const card = (title, side, html) => `<section class="kpg-card"><div class="kpg-card-head"><h2>${esc(title)}</h2>${side ? `<span>${side}</span>` : ''}</div>${html}</section>`;
  const note = (state, html, acts, role) => `<div class="kpg-notice warn" data-zone="notice"${state ? ` data-sfc-state="${state}"` : ''}${role ? ` role="${role}"` : ''}>${ic('warning')}<div><p>${html}</p></div>${acts ? `<div class="kpg-actions">${acts}</div>` : ''}</div>`;
  const blank = (state, icon, title, body, act) => `<div data-zone="content"><div class="kx-empty" data-sfc-state="${state}"><div class="ico">${ic(icon)}</div><h3>${esc(title)}</h3>${body ? `<p>${esc(body)}</p>` : ''}${act || ''}</div></div>`;
  const unkeptNote = () => (S.draftUnkept && S.dirty && S.draft ? note('draft-unkept', esc(tr('draftUnkept')), btn('export-sheet', tr('exportSheet'), '', 'kb sm'), 'alert') : '');
  function banner() {
    const out = [];
    if (!online()) out.push(note('offline', esc(tr('offline'))));
    out.push(`<div data-sfc-unkept>${unkeptNote()}</div>`);
    if (S.exportError) out.push(note('export-error', esc(tr('exportError')), '', 'alert'));
    if (S.status === 'ready' && !S.enabled) out.push(note('readonly', esc(tr('readOnly'))));
    return out.join('');
  }
  /* L'en-tête et les onglets sont ceux d'« Analyse du menu » (finance.js) ; le
     panneau lui donne ses boutons et ses faits à chaque dessin. */
  let frame = null;
  const more = (html) => (html && frame && frame.more ? frame.more(html) : html);
  function headParts() {
    if (S.status !== 'ready') return { actions: '', facts: [] };
    if (S.draft) return editorHead();
    const list = visibleSheets(), can = editable() && list.length;
    return { facts: [],
      actions: more((list.length ? btn('export-all', tr('exportAll'), ' data-activation="money"') : '')
        + (S.sheets.some((s) => s.archived) ? btn('toggle-archived', tr(S.showArchived ? 'hideArchived' : 'showArchived')) : ''))
        + (can ? btn('new', tr('newSheet'), '', 'kb atlas') : '') };
  }
  function listView() {
    const list = visibleSheets();
    if (!list.length) return blank('empty', 'calculate', tr('empty'), tr('emptyDesc'), editable() ? btn('new', tr('newSheet'), '', 'kb atlas') : '');
    const l = (k) => ` data-l="${esc(tr(k))}"`;
    const row = (s) => {
      const c = calc(s.data);
      const portion = c.perPortion != null ? money(c.perPortion) : c.lines.length ? `<span class="sfc-unknown">${esc(tr('atLeast', { amount: money(c.knownPerPortion) }))}</span>` : '·';
      return `<tr data-sfc-row="${esc(s.id)}"><td><b>${esc(s.name)}</b>${s.archived ? `<small>${esc(tr('archived'))}</small>` : ''}</td><td class="n k">${portion}</td><td class="n"${l('colPct')}>${pct(c.pct)}</td><td>${badge(TONE[c.status] || 'neutral', statusLabel(c.status))}</td><td>${esc(when(s.updatedTs, storeZone()))}${s.updatedBy ? `<small>${esc(s.updatedBy)}</small>` : ''}</td><td class="st-acts">${s.kind === 'template' && editable() ? btn('use-template', tr('useTemplate'), ` data-id="${esc(s.id)}"`, 'kb sm') : ''}${btn('open', tr('open'), ` data-id="${esc(s.id)}"`, 'kb sm')}</td></tr>`;
    };
    const table = (rows, heading) => card(tr(heading), '', `<table class="st-table kpg-rows sfc-table"><thead><tr>${['colName', 'colPortion', 'colPct', 'colStatus', 'colUpdated'].map((k, i) => `<th${i === 1 || i === 2 ? ' class="n"' : ''}>${esc(tr(k))}</th>`).join('')}<th></th></tr></thead><tbody>${rows.map(row).join('')}</tbody></table>`);
    const sheets = list.filter((s) => s.kind !== 'template'), tpls = list.filter((s) => s.kind === 'template');
    return `<div data-zone="content">${sheets.length ? table(sheets, 'sheets') : ''}${tpls.length ? table(tpls, 'templates') : ''}<p class="st-foot">${esc(tr('sub'))}</p></div>`;
  }
  function unitOptions(selected) {
    const list = units() ? units().list() : [{ id: 'g' }, { id: 'kg' }, { id: 'ml' }, { id: 'L' }, { id: 'unité' }];
    const sel = selected || '';
    return `<option value=""${sel ? '' : ' selected'}>·</option>` + list.map((u) => `<option value="${esc(u.id)}"${u.id === sel ? ' selected' : ''}>${esc(u.id)}</option>`).join('');
  }
  const inp = (field, value, attrs) => `<input data-sfc-field="${field}" value="${esc(value == null ? '' : value)}"${attrs || ''}${editable() ? '' : ' disabled'}>`;
  /* Les champs d'une ligne n'avaient pour nom que l'en-tête de leur colonne,
     que le lecteur d'écran ne relie pas au champ (et que le téléphone masque) :
     des « Prix du lot » indiscernables d'une ligne à l'autre. Chacun porte
     désormais l'ingrédient ET le champ, « Poulet · Prix du lot », dans la
     langue de l'écran (axe, 23 octobre). */
  const lineWho = (l, i) => String((l && l.name) || '').trim() || tr('lineN', { n: i + 1 });
  const lineLabel = (l, i, key) => (key === 'lName' ? `${tr('lName')} · ${lineWho(l, i)}` : `${lineWho(l, i)} · ${tr(key)}`);
  const named = (l, i, key) => ` data-sfc-label="${key}" aria-label="${esc(lineLabel(l, i, key))}"`;
  function relabelLine(row, l, i) {
    row.querySelectorAll('[data-sfc-label]').forEach((el) => el.setAttribute('aria-label', lineLabel(l, i, el.getAttribute('data-sfc-label'))));
  }
  const numIn = (field, value, extra) => inp(field, value, ` type="number" inputmode="decimal" step="any" min="0"${extra || ''}`);
  function lineCostCell(r) {
    if (r.cost != null) return `${money(r.cost)}${r.stale ? `<small class="warn">${esc(tr('oldPrice', { days: r.age }))}</small>` : r.undated ? `<small>${esc(tr('undated'))}</small>` : ''}`;
    return `<span class="sfc-unknown">${esc(tr('unknown'))}</span><small>${esc(tr({ price: 'rPrice', packQty: 'rPackQty', useQty: 'rUseQty', unit: 'rUnit', yield: 'rYield', overflow: 'rOverflow' }[r.reason] || 'rPrice'))}</small>`;
  }
  function summary(c, d) {
    const notes = [], say = (tone, x) => notes.push(`<p class="st-foot${tone}">${esc(x)}</p>`);
    if (c.unknown.length) say(' warn', tr('incompleteNote', { n: c.unknown.length, names: c.unknown.map((r) => r.name || '·').join(', ') }));
    if (c.stale.length) say(' warn', tr('staleNote', { n: c.stale.length }));
    if (c.price == null) say('', tr('noPrice'));
    else if (c.vatOn) say('', tr('vatNote', { rate: c.vatRate }));
    const cellv = (label, v, cls) => `<div${cls ? ` class="${cls}"` : ''}><span>${esc(label)}</span><b>${v}</b></div>`;
    const portion = c.perPortion != null ? money(c.perPortion) : `<span class="sfc-unknown">${esc(c.lines.length ? tr('atLeast', { amount: money(c.knownPerPortion) }) : tr('unknown'))}</span>`;
    return `<div class="sfc-summary" data-sfc-summary data-sfc-status="${c.status}">${cellv(tr('sumFood'), money(c.food))}${cellv(tr('sumPack'), money(c.packaging))}${cellv(tr('sumTotal'), c.total != null ? money(c.total) : `<span class="sfc-unknown">${esc(tr('atLeast', { amount: money(c.known) }))}</span>`)}${cellv(tr('sumPortion'), portion, 'hl')}${cellv(tr('sumPriceHT'), money(c.priceHT))}${cellv(tr('sumPct'), pct(c.pct), 'hl')}${cellv(tr('sumContribution'), money(c.contribution))}${cellv(tr('sumSuggested'), c.target ? money(c.suggested) : '·')}</div>${notes.join('')}`;
  }
  /* Enregistrer est le seul bouton plein ; tout ce qui agit sur la fiche entière le suit. */
  function editorHead() {
    const d = S.draft, sheet = S.sheets.find((s) => s.id === S.openId) || null, it = d.menuItemId ? menuItem(d.menuItemId) : null;
    const write = ' data-activation="write"';
    return { facts: [d.name || tr('newSheet')].concat(d.kind === 'template' ? tr('kindTemplate') : [], sheet ? [tr('version', { v: sheet.version }), when(sheet.updatedTs, storeZone()), sheet.updatedBy || ''] : []),
      actions: btn('back', tr('back')) + more(
        (sheet && editable() ? btn('duplicate', tr('duplicate')) + btn('save-template', tr('saveTemplate'), write) : '')
        + (d.kind !== 'template' && it && recipeBridge() ? btn('to-recipe', tr('toRecipe')) : '')
        + (sheet ? btn('history', tr('history')) : '') + btn('export-sheet', tr('exportSheet'), ' data-activation="money"')
        + (sheet && editable() ? btn('archive', tr(sheet.archived ? 'unarchive' : 'archive'), write) : ''))
        + (editable() ? btn('save', tr(S.saving ? 'saving' : 'save'), write + (S.saving ? ' disabled' : ''), 'kb atlas') : '') };
  }
  function editorView() {
    const d = S.draft, c = calc(d), sheet = S.sheets.find((s) => s.id === S.openId) || null;
    const items = menuItems(), it = d.menuItemId ? menuItem(d.menuItemId) : null;
    const priceHint = it && isNum(it.price) && +it.price !== +d.sellingPrice ? `<small>${esc(tr('menuPriceNow', { amount: money(it.price) }))} ${editable() ? `<button type="button" class="sfc-link" data-kpg-row data-sfc="use-menu-price">${esc(tr('usePrice'))}</button>` : ''}</small>` : '';
    const conflict = S.conflict ? note('conflict', esc(tr('conflict', { who: S.conflict.updatedBy || '·', when: when(S.conflict.updatedTs, storeZone()) })), btn('take-server', tr('reloadServer'), '', 'kb sm') + btn('keep-mine', tr('keepMine'), '', 'kb sm')) : '';
    const ok = S.messageKind === 'ok';
    const msg = S.message ? `<div class="kpg-notice${ok ? '' : ' warn'}" data-zone="notice" role="status">${ic(ok ? 'check_circle' : 'warning')}<div><p>${esc(S.message)}</p></div></div>` : '';
    const lines = (d.lines || []).map((l, i) => `<tr data-sfc-line="${i}"><td>${inp('name', l.name, ` maxlength="120"${named(l, i, 'lName')}`)}</td><td data-sfc-linecost="${i}">${lineCostCell(c.lines[i])}</td><td><select data-sfc-field="type"${named(l, i, 'lType')}${editable() ? '' : ' disabled'}><option value="food"${l.type !== 'packaging' ? ' selected' : ''}>${esc(tr('food'))}</option><option value="packaging"${l.type === 'packaging' ? ' selected' : ''}>${esc(tr('packaging'))}</option></select></td><td>${numIn('packPrice', l.packPrice, named(l, i, 'lPackPrice'))}</td><td>${numIn('packQty', l.packQty, named(l, i, 'lPackQty'))}</td><td><select data-sfc-field="packUnit"${named(l, i, 'lPackUnit')}${editable() ? '' : ' disabled'}>${unitOptions(l.packUnit)}</select></td><td>${numIn('useQty', l.useQty, named(l, i, 'lUseQty'))}</td><td><select data-sfc-field="useUnit"${named(l, i, 'lUseUnit')}${editable() ? '' : ' disabled'}>${unitOptions(l.useUnit || l.packUnit)}</select></td><td>${numIn('yieldPct', l.yieldPct == null ? 100 : l.yieldPct, ' max="100"' + named(l, i, 'lYield'))}</td><td>${inp('priceDate', l.priceDate, ' type="date"' + named(l, i, 'lDate'))}</td><td class="st-acts">${editable() ? `<button type="button" class="kb-icon sm" data-sfc="remove-line" data-i="${i}" data-sfc-label="remove" aria-label="${esc(lineLabel(l, i, 'remove'))}" title="${esc(tr('remove'))}">${ic('delete')}</button>` : ''}</td></tr>`).join('');
    const lbl = ['lName', 'lCost', 'lType', 'lPackPrice', 'lPackQty', 'lPackUnit', 'lUseQty', 'lUseUnit', 'lYield', 'lDate'].map((k, i) => `--l${i + 1}:${JSON.stringify(tr(k))}`).join(';');
    const history = S.history ? `<section class="kpg-card" data-sfc-history><div class="kpg-card-head"><h2>${esc(tr('historyTitle'))}</h2>${btn('close-history', tr('close'), '', 'kb sm')}</div>${S.historyError || S.snapshotError != null ? `<div class="st-line" role="alert"><div>${esc(tr('readError'))}</div>${btn(S.historyError ? 'history' : 'view-version', tr('retryRead'), ` data-v="${S.snapshotError || ''}"`, 'kb sm')}</div>` : ''}${S.history.map((h) => `<div class="st-line"><div><b>${esc(tr('version', { v: h.version }))}</b><small>${esc(when(h.ts, storeZone()))} · ${esc(h.actor || '')}</small></div>${btn('view-version', tr('view'), ` data-v="${h.version}"`, 'kb sm')}</div>`).join('')}${S.snapshot ? snapshotView(S.snapshot) : ''}</section>` : '';
    return `${conflict}${msg}<div data-zone="content">${card(d.name || tr('newSheet'), '', `<div class="sfc-form">
        <label class="wide"><span>${esc(tr('name'))}</span>${inp('sheet.name', d.name, ' maxlength="120"')}</label>
        <label><span>${esc(tr('menuItem'))}</span><select data-sfc-field="sheet.menuItemId"${editable() ? '' : ' disabled'}><option value="">${esc(tr('none'))}</option>${items.map((x) => `<option value="${esc(x.id)}"${String(x.id) === String(d.menuItemId) ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}${d.menuItemId && !it ? `<option value="${esc(d.menuItemId)}" selected>${esc(d.menuItemName || d.menuItemId)}</option>` : ''}</select></label>
        <label><span>${esc(tr('sellingPrice'))}</span>${numIn('sheet.sellingPrice', d.sellingPrice)}${priceHint}</label>
        <label class="check"><input type="checkbox" data-sfc-field="sheet.vatIncluded"${d.vatIncluded ? ' checked' : ''}${editable() ? '' : ' disabled'}><span>${esc(tr('vatIncluded'))}</span></label>
        <label><span>${esc(tr('vatRate'))}</span>${numIn('sheet.vatRate', d.vatRate, ' max="100"')}</label>
        <label><span>${esc(tr('portions'))}</span>${numIn('sheet.portions', d.portions, ' min="1" step="1"')}</label>
        <label><span>${esc(tr('target'))}</span>${numIn('sheet.targetPct', d.targetPct, ' max="100"')}</label>
        <label class="wide"><span>${esc(tr('note'))}</span>${inp('sheet.note', d.note, ' maxlength="1000"')}</label>
      </div>`)}
      <section class="kpg-card"><div class="kpg-card-head"><h2>${esc(tr('lines'))}</h2>${editable() ? `<div class="st-acts">${btn('add-food', tr('addFood'), ' data-activation="write"', 'kb sm')}${btn('add-pack', tr('addPack'), ' data-activation="write"', 'kb sm')}</div>` : ''}</div>
      ${lines ? `<div class="st-clip" tabindex="0" role="region" aria-label="${esc(tr('lines'))}"><table class="st-table sfc-lines" style="${esc(lbl)}"><thead><tr><th>${esc(tr('lName'))}</th><th>${esc(tr('lCost'))}</th><th>${esc(tr('lType'))}</th><th>${esc(tr('lPackPrice'))}</th><th>${esc(tr('lPackQty'))}</th><th>${esc(tr('lPackUnit'))}</th><th>${esc(tr('lUseQty'))}</th><th>${esc(tr('lUseUnit'))}</th><th>${esc(tr('lYield'))}</th><th>${esc(tr('lDate'))}</th><th></th></tr></thead><tbody>${lines}</tbody></table></div>` : `<p class="st-calm">${esc(tr('stEmpty'))}</p>`}</section>
      ${card(tr('colPortion'), '', `<div data-sfc-summary-host>${summary(c, d)}</div>`)}
      ${history}</div>`;
  }
  function snapshotView(snap) {
    const c = calc(snap.data || {});
    return `<div class="sfc-snapshot" data-sfc-snapshot="${snap.version}"><p class="st-hint"><b>${esc(tr('snapshotOf', { v: snap.version, when: when(snap.ts, storeZone()), who: snap.actor || '' }))}</b> · ${esc(tr('frozen'))}</p>${summary(c, snap.data || {})}</div>`;
  }
  function zones() {
    if (S.status === 'idle' || S.status === 'loading') return blank('loading', 'calculate', tr('loading'));
    if (S.status === 'forbidden') return blank('forbidden', 'lock', tr('forbidden'));
    if (S.status === 'error' || S.status === 'offline-empty') return banner() + blank('error', 'cloud_off', tr('loadError'), '', btn('retry', tr('retry')));
    return banner() + (S.draft ? editorView() : listView());
  }
  function inner() {
    const h = headParts();
    const facts = h.facts.filter(Boolean);
    return (frame ? frame(h.actions, facts) : `<div data-zone="head"><p>${facts.map(esc).join(' · ')}</p>${h.actions}</div>`) + zones();
  }
  function paint() {
    style();
    rememberDraft();
    const root = document.querySelector('[data-sfc-root]');
    if (root) root.innerHTML = inner();
  }
  function panel(head) {
    frame = typeof head === 'function' ? head : null;
    style();
    if (S.status === 'idle' || (S.merchant && S.merchant !== merchant())) {
      S.status = 'idle'; S.sheets = []; S.draft = null; S.openId = null; S.pendingSave = false;
      setTimeout(load, 0);
    }
    return `<div class="sfc" data-sfc-root>${inner()}</div>`;
  }

  /* Pendant la saisie, seuls le coût de la ligne et le résumé se redessinent :
     le champ en cours garde le focus et le curseur. */
  function repaintFigures() {
    const root = document.querySelector('[data-sfc-root]');
    const flipped = rememberDraft();
    if (flipped && root) { const host = root.querySelector('[data-sfc-unkept]'); if (host) host.innerHTML = unkeptNote(); }
    if (!root || !S.draft) return;
    const c = calc(S.draft);
    c.lines.forEach((r, i) => { const cellEl = root.querySelector(`[data-sfc-linecost="${i}"]`); if (cellEl) cellEl.innerHTML = lineCostCell(r); });
    const host = root.querySelector('[data-sfc-summary-host]');
    if (host) host.innerHTML = summary(c, S.draft);
  }
  function readValue(el) {
    if (el.type === 'checkbox') return el.checked;
    if (el.type === 'number') return el.value === '' ? null : Number(el.value);
    return el.value;
  }
  function onInput(e) {
    const el = e.target && e.target.closest && e.target.closest('[data-sfc-field]');
    if (!el || !S.draft || !el.closest('[data-sfc-root]')) return;
    const field = el.getAttribute('data-sfc-field'), v = readValue(el);
    if (field.indexOf('sheet.') === 0) {
      const k = field.slice(6);
      S.draft[k] = v;
      if (k === 'menuItemId') {
        const it = menuItem(v);
        S.draft.menuItemName = it ? String(it.name || '') : '';
        if (it && isNum(it.price) && !isNum(S.draft.sellingPrice)) S.draft.sellingPrice = +it.price;
        S.dirty = true; paint(); return;
      }
    } else {
      const row = el.closest('[data-sfc-line]');
      const line = row && S.draft.lines[+row.getAttribute('data-sfc-line')];
      if (!line) return;
      line[field] = v;
      if (field === 'packUnit' && !line.useUnit) line.useUnit = v;
      /* le nom tapé passe dans le nom de chaque champ de la ligne, sans redessiner */
      if (field === 'name' && row.querySelectorAll) relabelLine(row, line, +row.getAttribute('data-sfc-line'));
    }
    S.dirty = true;
    repaintFigures();
  }
  /* Quitter une fiche modifiée : la question passe par ask() ; sans
     modification, on part tout de suite. */
  function leaveThen(run) {
    if (!S.dirty) return run();
    ask({ title: tr('leaveTitle'), body: tr('unsaved'), yes: tr('leaveYes') }, run);
  }
  async function onClick(e) {
    const b = e.target && e.target.closest && e.target.closest('[data-sfc]');
    if (!b || !b.closest('[data-sfc-root]')) return;
    const act = b.getAttribute('data-sfc');
    const sheet = S.sheets.find((s) => s.id === (b.getAttribute('data-id') || S.openId));
    if (act === 'retry') return load();
    if (act === 'new') return openSheet(null);
    if (act === 'open') return openSheet(sheet);
    if (act === 'use-template' && sheet) {
      const d = JSON.parse(JSON.stringify(sheet.data));
      S.openId = null; S.draft = { ...d, kind: 'sheet', name: tr('copyName', { name: sheet.name }) }; S.baseVersion = 0; S.dirty = true; S.pendingSave = false; S.history = null; S.conflict = null; S.message = '';
      return paint();
    }
    if (act === 'toggle-archived') { S.showArchived = !S.showArchived; return paint(); }
    if (act === 'export-all') return exportAll();
    if (act === 'export-sheet') return exportSheet();
    if (act === 'back') return leaveThen(() => { forgetDraft(); S.pendingSave = false; S.draft = null; S.openId = null; S.dirty = false; S.history = null; S.message = ''; S.conflict = null; paint(); });
    if (!S.draft) return;
    if (act === 'add-food' || act === 'add-pack') {
      S.draft.lines = S.draft.lines || [];
      S.draft.lines.push({ id: lineId(), name: '', type: act === 'add-pack' ? 'packaging' : 'food', packPrice: null, packQty: 1, packUnit: act === 'add-pack' ? 'unité' : 'kg', useQty: null, useUnit: act === 'add-pack' ? 'unité' : 'g', yieldPct: 100, priceDate: today() });
      S.dirty = true; return paint();
    }
    if (act === 'remove-line') { S.draft.lines.splice(+b.getAttribute('data-i'), 1); S.dirty = true; return paint(); }
    if (act === 'use-menu-price') { const it = menuItem(S.draft.menuItemId); if (it) { S.draft.sellingPrice = +it.price; S.dirty = true; paint(); } return; }
    if (act === 'to-recipe') return toRecipe();
    if (act === 'save') return save(false);
    if (act === 'keep-mine') return save(true);
    if (act === 'take-server' && S.conflict) { const srv = S.conflict; S.conflict = null; return openSheet(srv); }
    if (act === 'duplicate' && sheet) return leaveThen(async () => { const copy = await action({ action: 'duplicate', id: sheet.id, kind: 'sheet', name: tr('copyName', { name: sheet.name }) }); if (copy) openSheet(copy); });
    if (act === 'save-template' && sheet) { const copy = await action({ action: 'duplicate', id: sheet.id, kind: 'template', name: tr('templateName', { name: sheet.name }) }); if (copy) { S.message = tr('saved', { v: copy.version }); S.messageKind = 'ok'; paint(); } return; }
    if (act === 'archive' && sheet) return leaveThen(async () => { const upd = await action({ action: 'archive', id: sheet.id, archived: !sheet.archived, baseVersion: sheet.version }); if (upd) openSheet(upd); });
    if (act === 'history') return loadHistory();
    if (act === 'close-history') { S.history = null; S.snapshot = null; return paint(); }
    if (act === 'view-version') return loadSnapshot(+b.getAttribute('data-v'));
  }
  let bound = false;
  function bind() {
    if (bound) return; bound = true;
    document.addEventListener('input', onInput);
    document.addEventListener('change', onInput);
    document.addEventListener('click', onClick);
    window.addEventListener('online', () => {
      if (S.pendingSave && S.dirty && S.draft && editable()) { save(false); return; }
      if (document.querySelector('[data-sfc-root]')) paint();
    });
    window.addEventListener('offline', () => { if (document.querySelector('[data-sfc-root]')) paint(); });
    window.addEventListener('kiwi:langchange', () => { if (document.querySelector('[data-sfc-root]')) paint(); });
    /* L'option arrive avec /api/config : l'onglet apparaît sans recharger. */
    document.addEventListener('kiwi-config', () => { try { if (window.KiwiFinance && window.KiwiFinance.isActive && window.KiwiFinance.isActive()) window.KiwiFinance.render(); } catch (_) {} });
    window.addEventListener('beforeunload', (e) => { if (S.dirty && S.draft) { e.preventDefault(); e.returnValue = ''; } });
  }

  function style() {
    if (document.getElementById('sfc-css')) return;
    const s = document.createElement('style');
    s.id = 'sfc-css';
    s.textContent = `
.sfc-link{font:inherit;background:none;border:0;padding:0;color:var(--atlas);text-decoration:underline;cursor:pointer}
.sfc-unknown{color:var(--n-500);font-weight:400}
.kpg .sfc .st-foot.warn{color:var(--warning)}
[data-sfc-unkept]:empty{display:none}
.sfc-form{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
.sfc-form label{display:grid;align-content:start;gap:6px;font-size:13px;color:var(--n-600)}
.sfc-form label.wide{grid-column:1/-1}
.sfc-form label.check{display:flex;align-items:center;gap:8px;align-self:end;min-height:44px;font-size:14px;color:var(--ink)}
.sfc-form small{font-size:13px;color:var(--n-500)}
.sfc input,.sfc select{font:inherit;font-size:14px;color:var(--ink);background:var(--surface);border:1px solid var(--n-200);border-radius:12px;height:44px;padding:0 12px;min-width:0;width:100%;box-sizing:border-box}
.sfc-lines :where(input):is(input, ._), .sfc-lines :where(select):is(select, ._), .sfc-lines .kiwi-select-btn{height:40px;border-radius:10px}
.sfc :is(input,select):focus-visible{outline:2px solid var(--atlas);outline-offset:1px}
.sfc input[type=checkbox]{width:18px;height:18px;accent-color:var(--atlas)}
.sfc input:disabled,.sfc select:disabled{opacity:.7}
.sfc-lines td{vertical-align:top}
/* Le select natif caché est en position absolue : sans bloc conteneur ici il
   échappe au défilement du tableau et élargit toute la page sur tablette. */
.sfc .st-clip{position:relative}
.sfc-lines{min-width:1040px}
.kpg .sfc-lines th, .kpg .sfc-lines td{padding-inline:5px}
.sfc-lines td:nth-child(1){width:100%;min-width:110px}
.sfc-lines td:nth-child(2){min-width:84px;white-space:nowrap}
.sfc-lines td:nth-child(3){min-width:118px}
.sfc-lines td:nth-child(4){min-width:78px}
.sfc-lines td:nth-child(5),.sfc-lines td:nth-child(7),.sfc-lines td:nth-child(9){min-width:62px}
.sfc-lines td:nth-child(6),.sfc-lines td:nth-child(8){min-width:80px}
.sfc-lines td:nth-child(10){min-width:138px}
.sfc-lines .kiwi-select{min-width:100%}
.sfc-lines .kiwi-select-trigger{min-height:40px;padding:0 6px 0 10px;grid-template-columns:minmax(0,1fr) 18px;gap:4px;border-radius:10px}
.sfc-lines input{padding:0 8px}
.sfc-summary{display:grid;grid-template-columns:1fr 1fr;column-gap:40px}
.sfc-summary>div{display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid var(--n-100);font-size:14px}
.sfc-summary>div>span{color:var(--n-600)}
.sfc-summary b{font-weight:500;font-variant-numeric:tabular-nums;text-align:end}
.sfc-summary>div.hl>span{color:var(--ink)}
.sfc-summary>div.hl b{font-size:16px;font-weight:600}
.sfc-snapshot{margin-top:16px;padding-top:16px;border-top:1px solid var(--n-200)}
@media (max-width:900px){.sfc-form{grid-template-columns:1fr 1fr}}
/* Tablette (721 à 900 px) : la saisie des lignes passe en fiches de trois colonnes au lieu d'un tableau de 1 120 px à faire défiler. */
@media (max-width:900px){
.sfc-lines thead{display:none}
.sfc-lines,.sfc-lines tbody{display:block}
.sfc-lines tr{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px 10px;padding:12px 0;border-bottom:1px solid var(--n-200)}
.kpg .sfc-lines td{display:block;padding:0;border:0}
.sfc-lines tr:last-child{border-bottom:0;padding-bottom:0}
.sfc-lines td:first-child{grid-column:1/-1}
.sfc-lines td:nth-child(2)::before{content:var(--l2)}.sfc-lines td:nth-child(3)::before{content:var(--l3)}.sfc-lines td:nth-child(4)::before{content:var(--l4)}.sfc-lines td:nth-child(5)::before{content:var(--l5)}.sfc-lines td:nth-child(6)::before{content:var(--l6)}.sfc-lines td:nth-child(7)::before{content:var(--l7)}.sfc-lines td:nth-child(8)::before{content:var(--l8)}.sfc-lines td:nth-child(9)::before{content:var(--l9)}.sfc-lines td:nth-child(10)::before{content:var(--l10)}
.sfc-lines td::before{display:block;margin-bottom:4px;font-size:13px;color:var(--n-500)}
.sfc-lines td.st-acts::before{content:none}
.sfc-lines tr{position:relative}
.kpg .sfc-lines td:first-child{padding-inline-end:46px}
.kpg .sfc-lines td.st-acts{position:absolute;inset-inline-end:0;top:14px}
.sfc-lines td:nth-child(n+4):nth-child(-n+9) input{max-width:none}
.sfc-lines{min-width:0}.sfc-lines td{min-width:0!important}}
@media (max-width:720px){.sfc-form,.sfc-summary{grid-template-columns:1fr}
.sfc-lines tr{grid-template-columns:1fr 1fr}}
`;
    document.head.appendChild(s);
  }

  bind();
  window.KiwiSimpleFoodCost = { available, panel, compute, estimates, recipeSeed, tabLabel: () => tr('tab'), _state: S, _toRecipe: toRecipe, _exportRows: sheetRows };
}());
