/* Kiwi AI · le PDF d'un document. Du papier blanc au nom de la boutique, fait pour être lu, imprimé et signé ; Kiwi
 * tient dans une ligne en bas de page. Tout se dessine sur l'appareil, rien n'est envoyé ailleurs.
 *
 *   pdf(doc, { jsPDF, fonts, day }) → Uint8Array      fonts : { regular, bold, arabic? } en base64 */
import { say } from './words.mjs';

const INK = [10, 15, 13], MUTED = [93, 98, 96], ATLAS = [11, 110, 79], RIAD = [5, 59, 44], LINE = [224, 226, 221], SOFT = [241, 247, 243], M = 14, PT = 0.3528;   // un point vaut 0,3528 mm
const AR = /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff]/, DAY = /^\d{4}-\d{2}-\d{2}$/, nb = (v, d) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/\u202f/g, '\u00a0').replace('-', '−');
export const needsArabic = (doc) => AR.test(JSON.stringify(doc));

export function pdf(input, { jsPDF, fonts, day }) {
  /* Les bulletins d'une équipe sortent ensemble, chacun avec son en-tête et ses numéros de page. */
  const all = input.slips || [input], from = []; let doc = all[0];
  const w = say('fr'), P = new jsPDF({ unit: 'mm', format: 'a4', compress: true, putOnlyUsedFonts: true }); let y = 0, land = false;
  for (const [file, name, style, data] of [['r.ttf', 'Inter', 'normal', fonts.regular], ['b.ttf', 'Inter', 'bold', fonts.bold], ...(fonts.arabic ? [['a.ttf', 'Plex', 'normal', fonts.arabic]] : [])]) { P.addFileToVFS(file, data); P.addFont(file, name, style); }
  P.setProperties({ title: `${input.title} · ${input.period}`, author: input.shop.name, creator: 'Kiwi' });
  const W = () => P.internal.pageSize.getWidth(), H = () => P.internal.pageSize.getHeight(), room = () => W() - 2 * M, floor = () => H() - 16;

  /* L'arabe a sa police. Un signe que la police n'a pas (un emoji dans un nom d'article) part au lieu de laisser un carré. */
  const has = (c) => { const m = P.getFont().metadata, map = m && m.cmap && m.cmap.unicode && m.cmap.unicode.codeMap; return !map || !!map[c]; };
  const face = (s, bold) => P.setFont(AR.test(s) && fonts.arabic ? 'Plex' : 'Inter', bold && !(AR.test(s) && fonts.arabic) ? 'bold' : 'normal');
  const safe = (s) => { let out = ''; for (const c of String(s == null ? '' : s).replace(/\u202f/g, '\u00a0')) { if (AR.test(c) || has(c.codePointAt(0))) { out += c; continue; } const b = c.normalize('NFD')[0]; if (b !== c && has(b.codePointAt(0))) out += b; } return out.replace(/ {2,}/g, ' ').trim(); };
  const set = (s, size, { bold = false, color = INK } = {}) => { face(s, bold); P.setFontSize(size); P.setTextColor(...color); return safe(s); };
  const text = (s, x, at, size, o = {}) => { const t = set(s, size, o); if (t) P.text(t, x, at, { align: o.align || 'left' }); };
  const lines = (s, width, size, bold) => { const t = set(s, size, { bold }); return t ? P.splitTextToSize(t, width) : ['']; };
  const rule = (x1, at, x2, color = LINE, thick = 0.18) => { P.setDrawColor(...color); P.setLineWidth(thick); P.line(x1, at, x2, at); };
  const page = (wide) => { P.addPage('a4', wide ? 'landscape' : 'portrait'); land = !!wide; y = M + 4; };
  const need = (h) => { if (y + h > floor()) page(land); };
  const para = (s, size, { color = INK, bold = false, x = M, width = room(), gap = 1.6 } = {}) => { const h = size * PT * 1.42; for (const l of lines(s, width, size, bold)) { need(h); y += h; text(l, x, y - h * 0.28, size, { color, bold }); } y += gap; };

  /* ── l'en-tête : qui, quoi, quand ── */
  function head() {
    const me = doc.shop, left = room() * 0.58; P.setFillColor(...ATLAS); P.rect(0, 0, W(), 2.4, 'F'); y = 13;
    const name = lines(me.name, left, 15, true); name.forEach((l) => { text(l, M, y + 3.2, 15, { bold: true, color: RIAD }); y += 6.4; });
    /* Ce qui manque à l'identité se voit, avec la place pour l'écrire. */
    const id = [['ICE', me.ice, 'ice'], ['IF', me.if, 'if'], ['RC', me.rc], ['Patente', me.patente], ['CNSS', me.cnss, 'cnss']].filter(([, v, k]) => v || (k && doc.missing.includes(k))).map(([k, v]) => `${k} ${v || w('fill')}`).join('  ·  ');
    for (const s of [me.legalName !== me.name ? me.legalName : '', me.address, me.phone, doc.kind === 'payslip' ? '' : id].filter(Boolean)) for (const l of lines(s, left, 8.4)) { text(l, M, y + 2.4, 8.4, { color: MUTED }); y += 4; }
    const bottom = y; let r = 13; for (const l of lines(doc.title, room() * 0.4, 11.5, true)) { text(l, W() - M, r + 2.8, 11.5, { bold: true, align: 'right' }); r += 5.2; } text(doc.period, W() - M, r + 2.6, 9.6, { color: MUTED, align: 'right' }); y = Math.max(bottom, r + 5) + 4;
  }
  /* ── le chiffre que l'on cherche ── */
  function hero() {
    const h = doc.hero; if (!h) return; const box = h.note ? 27 : 22; need(box + 4); P.setFillColor(...SOFT); P.roundedRect(M, y, room(), box, 2.4, 2.4, 'F'); P.setFillColor(...ATLAS); P.roundedRect(M, y, 1.4, box, 0.7, 0.7, 'F');
    text(h.label, M + 6.5, y + 7, 8.8, { color: MUTED }); const v = h.kind === 'count' ? nb(h.value, 0) : nb(h.value, h.value % 1 ? 2 : 0); text(v, M + 6.5, y + 17.4, 25, { bold: true, color: RIAD }); if (h.kind !== 'count') { set(v, 25, { bold: true }); const at = M + 6.5 + P.getTextWidth(v) + 2; text('MAD', at, y + 17.4, 10, { color: MUTED }); }
    if (h.note) text(h.note, M + 6.5, y + 23.4, 8.8, { color: INK }); y += box + 6;
  }
  function figures() {
    for (const [label, v, how] of doc.figures) { const strong = how === 'total'; need(7); if (strong) rule(M, y, W() - M, ATLAS, 0.35); text(label, M, y + 4.6, 9.4, { bold: strong, color: INK }); text(how === 'count' ? nb(v, 0) : nb(v, 2), W() - M, y + 4.6, 9.4, { bold: strong, align: 'right' }); y += 6.6; if (!strong) rule(M, y, W() - M); }
    if (doc.figures.length) y += 5;
  }
  /* Trois colonnes d'identité côte à côte ; une valeur inconnue devient une ligne à remplir à la main. */
  function pairs() {
    const L = doc.pairs || []; if (!L.length) return; const gap = 5, cw = (room() - gap * (L.length - 1)) / L.length, blocks = L.map(([title, rows]) => ({ title, rows: rows.map(([k, v]) => [k, v ? lines(v, cw - 8, 9, true) : null]) })), h = Math.max(...blocks.map((b) => 12 + b.rows.reduce((s, [, v]) => s + 5.4 + (v ? v.length : 1) * 4.1, 0))); need(h + 4);
    blocks.forEach((b, i) => { const x = M + i * (cw + gap); let at = y + 6; P.setFillColor(...SOFT); P.roundedRect(x, y, cw, h, 2, 2, 'F'); text(b.title, x + 4, at, 9.2, { bold: true, color: ATLAS }); at += 2; for (const [k, v] of b.rows) { at += 4.4; text(k, x + 4, at, 7.4, { color: MUTED }); if (v) for (const l of v) { at += 4.1; text(l, x + 4, at, 9, { bold: true }); } else { at += 4.1; P.setLineDashPattern([0.4, 0.8], 0); rule(x + 4, at, x + cw - 4, MUTED, 0.2); P.setLineDashPattern([], 0); } at += 1; } }); y += h + 6;
  }

  /* ── les tableaux ── */
  const show = (kind, v) => (v == null || v === '' ? '' : kind === 'date' && DAY.test(v) ? v.split('-').reverse().join('/') : typeof v !== 'number' ? String(v) : !v ? '0' : kind === 'mad' ? nb(v, 2) : kind === 'pct' ? nb(v, v % 1 ? 2 : 0) + '\u00a0%' : nb(v, v % 1 ? 1 : 0));
  const right = (c) => ['mad', 'pct', 'n'].includes(c.kind), pad = 1.5;
  /* La feuille se tourne d'elle-même : debout tant que tout tient sans se serrer, couchée sinon. */
  function plan(t) {
    const keep = t.columns.map((c, i) => [c, i]).filter(([c]) => c.paper !== false), C = keep.map(([c]) => c);
    const rows = t.rows.slice(0, 1000).map((r) => ({ cells: keep.map(([c, i]) => show(c.kind, r[i])), bold: !!(t.strong && t.strong.includes(String(r[0]))) })), sums = t.rows.length > 1 && C.some((c) => c.sum) ? keep.map(([c, i], k) => (c.sum ? show(c.kind, Math.round(t.rows.reduce((s, r) => s + (Number(r[i]) || 0), 0) * 100) / 100) : k ? '' : w('total'))) : null;
    /* Les largeurs : un chiffre, une date, un code ne se coupent jamais ; le texte se partage le reste. */
    let size, col, spare, wide; const width = (s, bold) => { const x = set(s, size, { bold }); return x ? P.getTextWidth(x) : 0; };
    const fit = (space, from, down, roomy) => { for (size = from; ; size -= 0.3) {
      col = C.map((c, k) => { const body = Math.max(0, ...rows.map((r) => width(r.cells[k], r.bold)), sums ? width(sums[k], true) : 0), word = Math.max(...c.label.split(' ').map((s) => width(s, true))); return { fixed: c.kind !== 'text', want: Math.max(body, word) + 2 * pad, min: Math.max(word, 12) + 2 * pad }; });
      spare = space - col.reduce((s, c) => s + (c.fixed ? c.want : 0), 0); const least = col.reduce((s, c) => s + (c.fixed ? 0 : Math.max(Math.min(c.want, 17), c.want * roomy)), 0); if (spare >= least) return true; if (size - 0.3 < down) return false;
    } }, upright = 210 - 2 * M, flat = 297 - 2 * M; wide = !fit(upright, 8.4, 7.8, 0.8); const space = wide ? flat : upright; if (wide) fit(flat, 8.1, 5.6, 0.45);
    const soft = col.filter((c) => !c.fixed), want = soft.reduce((s, c) => s + c.want, 0); if (want <= spare) { const extra = (spare - want) / col.length; for (const c of col) c.w = c.want + (soft.length ? 0 : extra); if (soft.length) { const each = Math.min(spare - want, 60) / soft.length; for (const c of soft) c.w = c.want + each; } } else { for (const c of col) c.w = c.want; let left = spare, open = [...soft].sort((a, b) => a.want - b.want); while (open.length) { const fair = left / open.length, c = open.shift(); c.w = Math.min(c.want, fair); left -= c.w; } }
    /* Une table étroite garde ses chiffres contre le bord droit : le vide va à la dernière colonne de texte. */
    const over = space - col.reduce((s, c) => s + c.w, 0); if (over > 0.1) (soft[soft.length - 1] || col[0]).w += over;
    return { t, C, rows, sums, size, col, wide };
  }
  function table({ t, C, rows, sums, size, col, wide }) {
    if (wide !== land) page(wide); else if (y > M + 5) y += 2;
    const lh = size * PT * 1.28, wrap = (cells, bold, label) => cells.map((s, k) => (col[k].fixed && !label ? [s] : lines(s, col[k].w - 2 * pad + 0.4, size, bold))), height = (L) => Math.max(...L.map((l) => l.length)) * lh + 2.5;
    const draw = (L, { bold, color, top }) => { const h = height(L); let x = M; L.forEach((l, k) => { const r = right(C[k]); l.forEach((s, i) => text(s, r ? x + col[k].w - pad : x + pad, y + 1.25 + lh * (i + 0.76), size, { bold, color, align: r ? 'right' : 'left' })); x += col[k].w; }); if (top) rule(M, y, W() - M, ATLAS, 0.35); y += h; };
    const labels = wrap(C.map((c) => c.label), true, true), hh = height(labels), title = (more) => { text(t.title + (more ? ' (suite)' : ''), M, y + 4.4, 11, { bold: true, color: RIAD }); y += 7.6; }, top = () => { P.setFillColor(...SOFT); P.rect(M, y, room(), hh, 'F'); draw(labels, { bold: true, color: RIAD }); };
    const body = rows.map((r) => ({ L: wrap(r.cells, r.bold), bold: r.bold })), firsts = body.slice(0, 3).reduce((s, r) => s + height(r.L), 0); if (y + 7.6 + hh + firsts > floor()) page(land); title(false); top();
    body.forEach((r, i) => { const h = height(r.L), last = i === body.length - 1 || (i && i === body.length - 3), rest = last ? body.slice(i).reduce((s, x) => s + height(x.L), 0) + (sums ? size * PT * 1.28 + 2.5 : 0) : h; if (y + rest > floor()) { page(land); title(true); top(); } draw(r.L, { bold: r.bold }); rule(M, y, W() - M); });
    if (sums) { const L = wrap(sums, true); draw(L, { bold: true, color: RIAD, top: true }); } y += 2.4; if (t.rows.length > rows.length) para(w('inExcel', { n: nb(t.rows.length, 0) }), 8, { color: MUTED }); if (t.note) para(t.note, 8, { color: MUTED }); y += 4;
  }

  const block = (title, list, size) => { if (!list || !list.length) return; need(14); text(title, M, y + 4, 9.6, { bold: true, color: RIAD }); y += 6.4; for (const s of list) { need(5); P.setFillColor(...ATLAS); P.circle(M + 1.1, y + 2.1, 0.55, 'F'); para(s, size, { x: M + 4, width: room() - 4, gap: 0.7 }); } y += 4; };
  function signature() { const s = doc.signed; if (!s) return; need(34); y += 4; const half = room() / 2; text(s.left, M, y + 4, 8.4, { color: MUTED }); text(s.made, M, y + 9, 9.4, { bold: true }); text(s.right, M + half, y + 4, 8.4, { color: MUTED }); P.setDrawColor(...LINE); P.setLineWidth(0.25); P.roundedRect(M + half, y + 6, half, 22, 2, 2, 'S'); y += 32; }

  function draw() {
    head(); const T = doc.tables.filter((t) => t.only !== 'xlsx').map(plan);
    /* Un bulletin se lit de haut en bas et finit par le net ; les autres documents commencent par le chiffre. */
    if (doc.kind === 'payslip') { pairs(); T.forEach(table); hero(); if (doc.small) para(doc.small, 8, { color: MUTED }); signature(); return; }
    /* Les feuilles debout d'abord, puis les couchées : on ne tourne le dossier qu'une fois. */
    hero(); block(w('check'), doc.alerts, 8.8); figures(); T.filter((p) => !p.wide).forEach(table); block(w('good'), doc.notes, 8.4); T.filter((p) => p.wide).forEach(table);
  }
  all.forEach((d, i) => { doc = d; if (i) page(false); from.push(P.getNumberOfPages()); draw(); });

  from.push(P.getNumberOfPages() + 1); all.forEach((d, k) => { const n = from[k + 1] - from[k]; for (let i = 1; i <= n; i++) { P.setPage(from[k] + i - 1); const at = H() - 8; if (i > 1) text([d.shop.name, d.title, d.period].join(' · '), M, 10, 7.4, { color: MUTED }); rule(M, at - 4.4, W() - M); text(w('made', { d: day }), M, at, 7.4, { color: MUTED }); if (n > 1 || !input.slips) text(w('page', { a: i, b: n }), W() - M, at, 7.4, { color: MUTED, align: 'right' }); } });
  return new Uint8Array(P.output('arraybuffer'));
}
