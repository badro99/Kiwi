/* Kiwi AI · la photo d'une facture devient une dépense.
 *
 * La photo est ouverte ici, réduite, et ne part que si la personne l'a permis. Le serveur la fait recopier par l'IA, vérifie
 * les sommes, la date et l'ICE, et rend une fiche par papier (functions/api/ai/bill.js). Rien n'est enregistré avant le bouton.
 * Sans IA (mode privé, limite du jour, panne), la photo sert quand même : une fiche à remplir, qui la garde. */
import { h, icon } from './dom.mjs';
import { btn } from './parts.mjs';
import { readBill } from './net.mjs';
import { keep, load, readable, slices, thumb, turn } from './photo.mjs';

const MOST = 8, READS = 3;
/* run : { begin(text, n), end, gone, allowed, record } viennent de ask.mjs. */
export function scanner(app, { begin, end, gone, allowed, record }) {
  /* Une facture ne s'arrondit pas : les centimes restent. */
  const mad = (v) => { const n = Math.round(v * 100) / 100; return app.x.u.n(n, Number.isInteger(n) ? 0 : 2) + '\u00a0' + app.x.cur; };
  const w = (k, v) => app.x.w(k, v), online = () => navigator.onLine !== false;
  /* Une fiche vide, pour remplir soi-même ce que la photo montre. */
  const blank = () => ({ type: 'propose', kind: 'expense', id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), row: { date: app.x.today, amountCents: 0, supplier: '', category: 'other', method: '', note: '', vatCents: 0, source: 'scan' }, scan: { kind: 'invoice', ice: '', doubts: [], hand: true } });
  const shotOf = (c) => ({ keep: keep(c), thumb: thumb(c) }), hold = (card, c) => { app.shots.set(card.id, shotOf(c)); return card; };

  /* Une photo, lue jusqu'à trois fois : de travers, elle est redressée, et les petites lettres se lisent mieux. */
  async function read(run, i, c, say) {
    let best = null; for (let n = 1; ; n++) {
      const r = await readBill(app.o, { lang: app.x.lang, again: n > 1, ...slices(c) }, run.ctl.signal); if (gone(run)) return null; if (r.error) return best || r; best = r;
      if (!r.turn || n === READS) return { ...r, c }; say(w('turning')); c = turn(c, r.turn); run.shots[i].set(thumb(c)); best = { ...r, c };
    }
  }
  async function photos(files) {
    const all = [...(files || [])], L = all.filter(readable).slice(0, MOST); if (!all.length) return;
    const n = Math.max(1, L.length), q = w('photoQ', { n }), run = begin(q, n), { a } = run, turned = { q, lang: app.x.lang, pics: n }, made = [], cards = [], lines = [], again = () => photos(files);
    const stop = (text, cards_ = [], chips = []) => { end(run); record(run, cards_, text, turned); a.chips(chips); }, pick = { label: w('retake'), cls: 'main', go: () => app.pick() };
    a.tell(w('opening')); if (!L.length) { run.shots.forEach((s) => s.fail()); return stop(w('badFile'), [], [pick]); }
    for (let i = 0; i < L.length; i++) { try { const c = await load(L[i]); if (gone(run)) return; run.shots[i].set(thumb(c)); made.push([i, c]); } catch (_) { if (gone(run)) return; run.shots[i].fail(); } }
    if (!made.length) return stop(w('badFile'), [], [pick]);
    /* La même photo, à remplir soi-même : dit pourquoi, sans rien perdre. */
    const byHand = (why, rest = made, chips = []) => { const C = rest.map(([, c]) => hold(blank(), c)); stop(w(why), C, chips); };
    if (!online()) { end(run); a.fail('offline', again); return a.chips([{ label: w('byHand'), go: () => hand(made) }]); }
    const yes = await allowed(run, 'photo'); if (gone(run)) return; if (!yes) return byHand('scanAlone', made, [{ label: w('turnOn'), cls: 'main', go: () => app.turnOn(again) }]);
    const left = []; let err = null;
    for (const [k, [i, c]] of made.entries()) {
      const say = (t) => a.tell(t); say(made.length > 1 ? w('readingOf', { a: app.x.u.n(k + 1), b: app.x.u.n(made.length) }) : w('reading'));
      run.shots[i].read(true); const r = err && err !== 'unreadable' ? { error: err } : await read(run, i, c, say); run.shots[i].read(false); if (gone(run) || !r) return; if (r.error) { err = r.error; left.push([i, c]); continue; }
      const got = r.papers.map((p) => paper(p, r.c, cards)).filter(Boolean), many = made.length > 1 || got.filter((g) => g.card).length > 1; got.forEach((g) => { if (g.card && many) { g.card.fold = true; if (got.length > 1) g.card.scan.part = true; } }); got.forEach((g) => { if (g.text) lines.push(g.text); if (g.card) { cards.push(g.card); if (made.length > 1) a.card(g.card); } });
    }
    if (err === 'refused') return byHand('scanAlone', left, []); if (err === 'quota') { if (!cards.length) return byHand('scanQuota', left); lines.push(w('scanQuota')); left.forEach(([, c]) => cards.push(hold(blank(), c))); }
    else if (err && !cards.length && !lines.length) { end(run); if (err === 'unreadable') return stop(w('badPhoto'), [], [pick, { label: w('byHand'), go: () => hand(left) }]); a.fail(err === 'offline' ? 'offline' : err === 'busy' ? 'busyNow' : 'aiFailed', again); return a.chips([{ label: w('byHand'), go: () => hand(left) }]); }
    else if (left.length) { lines.push(w(err === 'unreadable' ? 'badPhoto' : 'aiFailed')); left.forEach(([, c]) => cards.push(hold(blank(), c))); }
    if (all.length > L.length) lines.push(w('tooMany', { n: app.x.u.n(MOST) }));
    finish(run, turned, cards, lines, pick);
  }
  /* Un papier : une fiche, ou une phrase quand il n'y a rien à enregistrer. */
  function paper(p, c, before) {
    const x = app.x, a = p.supplier || w('someone'); if (p.kind === 'other') return { text: w('notBill') }; if (p.kind === 'quote') return { text: w('quoteIs', { a }) };
    if (p.kind === 'credit') return { text: `${w('creditIs', { a, m: mad(p.total) })}${p.vat > 0 ? ' ' + w('creditVat', { v: mad(p.vat) }) : ''}` };
    /* Le même papier deux fois dans le même envoi : la deuxième fiche le dit. */
    const card = p.card, same = before.find((b) => b.row.amountCents === card.row.amountCents && b.row.date === card.row.date && b.row.supplier === card.row.supplier); if (same) { card.id += '_2'; card.twin = true; card.scan.same = same.row.note === card.row.note; } return { card: hold(card, c) };
  }
  function finish(run, turned, cards, lines, pick) {
    const { a } = run, x = app.x, read_ = cards.filter((c) => !c.scan.hand), total = read_.reduce((t, c) => t + c.row.amountCents, 0) / 100, marks = read_.reduce((t, c) => t + c.scan.doubts.length, 0), one = read_.length === 1 && read_[0];
    const says = [one ? w(one.row.supplier ? 'gotIt' : 'gotBare', { k: w('scan_' + one.scan.kind), a: one.row.supplier, m: mad(total) }) : read_.length ? w('gotMany', { n: x.u.n(read_.length), m: mad(total) }) : '', marks ? w('doubts', { n: x.u.n(marks) }) : ''].filter(Boolean).join(' ');
    if (one && one.row.supplier) turned.q = `${w('scan_' + one.scan.kind)} · ${one.row.supplier}`;
    end(run); const shown = a.box.querySelectorAll('.card.propose').length; record(run, cards, [says, ...new Set(lines)].filter(Boolean).join('\n\n'), turned, shown); if (!cards.length) return a.chips([pick]);
    /* La TVA du mois où ces factures comptent, pas toujours celle du mois en cours : la date peut encore se corriger, on regarde à l'appui. */
    const now = x.today.slice(0, 7), won = cards.filter((c) => c.scan.vat && c.row.vatCents > 0), back = () => { const L = new Map(won.map((c) => { const m = String(c.row.date || now).slice(0, 7), to = (c.scan.into || {})[m]; return to ? [to.month, to.name] : [m, x.u.month(m)]; })), [m, name] = [...L][0]; return L.size === 1 && m < now && m >= '2026' ? { period: m, label: w('vatFor', { p: name }) } : { period: now, label: w('vatNow') }; };
    if (cards.length > 1) every(run, cards); a.chips([{ label: w('another'), go: () => app.pick() }, ...(won.length ? [{ label: back().label, go: () => { const b = back(); x.run('taxes', { what: 'vat', period: b.period }, b.label); } }] : [])]);
  }
  /* Plusieurs fiches prêtes : un seul bouton, qui n'appuie que sur celles qu'on peut enregistrer. */
  function every(run, cards) {
    const acts = () => [...run.a.box.querySelectorAll('.propose .act')].filter((el) => el.can && el.can() === 'press'), el = h('div', { class: 'act every' }); let shown = -1; const draw = () => { const n = acts().length; if (n === shown) return; shown = n; el.hidden = n < 2; el.replaceChildren(btn(w('saveAll', { n: app.x.u.n(n) }), { kind: 'solid', ic: 'done_all', onclick: press })); };
    async function press() { el.classList.add('busy'); for (const b of acts()) await b.press(); el.classList.remove('busy'); draw(); }
    Object.assign(el, { press, can: () => (el.hidden ? null : 'press') }); run.a.note(el); draw(); new MutationObserver(draw).observe(run.a.box, { subtree: true, attributes: true, attributeFilter: ['hidden'], childList: true }); app.x.pending(el);
  }
  function hand(made) { const q = w('byHand'), run = begin(q, 0, app.x.lang); end(run); record(run, made.map(([, c]) => hold(blank(), c)), w('byHandNow'), { q, lang: app.x.lang }); }
  return photos;
}

/* La photo dans la bulle : un cadre qui attend, puis l'image, qui s'ouvre en grand d'un doigt. */
export function shotButton(x) {
  const el = h('button', { type: 'button', class: 'shot wait', 'aria-label': x.w('seePhoto'), disabled: true }); let url = null; el.addEventListener('click', () => url && x.view(url));
  return { el, set(u) { url = u; el.disabled = false; el.classList.remove('wait'); el.replaceChildren(h('img', { src: u, alt: '' })); }, read(on) { el.classList.toggle('read', on); }, fail() { el.classList.remove('wait'); el.classList.add('bad'); el.replaceChildren(icon('block')); } };
}
