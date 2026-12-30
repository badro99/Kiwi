/* Kiwi AI · une question tapée, dictée, un bouton, ou une photo (scan.mjs).
 *
 * 1. Le navigateur lit la question (core/intent.mjs) ; le serveur de Kiwi calcule, et la phrase s'écrit ici.
 * 2. Si la personne l'a permis (demandé une fois), l'IA relit la même question (/api/ai/chat), le brouillon de Kiwi sous les yeux : elle
 *    dit s'il est complet, ce qui manque, ou quoi chercher, jamais le résultat. core/read/tandem.mjs réunit les deux. Trois secondes au plus
 *    quand les règles étaient sûres : après, leur réponse part.
 * 3. Ce qui demande de réfléchir va à l'IA entière, dans le même flux.
 * 4. En mode privé, ou quand l'IA manque, Kiwi répond seul, ou montre ce qu'il a compris de plus proche, et le dit. */
import { h, icon } from './dom.mjs';
import { btn } from './parts.mjs';
import { streamChat } from './net.mjs';
import { scanner } from './scan.mjs';
import { understand } from '../core/intent.mjs';
import { norm, tongue } from '../core/read/norm.mjs';
import { answer, heldFrom, hint } from '../core/brain.mjs';
import { offers, starters } from '../core/next.mjs';
import { gesture, nod } from '../core/read/gesture.mjs';
import { doubtful, holds } from '../core/read/both.mjs';
import { draft, review, weave } from '../core/read/tandem.mjs';
import { astray } from '../core/read/uncarried.mjs';

/* Une question en retour qui porte une liste : chaque réponse devient un bouton. */
const LIST = { 'several-items-match': 'which_one', 'which-person': 'team', 'person-unknown': 'team', 'which-supplier': 'suppliers', 'supplier-unknown': 'suppliers', 'nothing-to-order-from-them': 'others', 'client-unknown': ['near', 'who_owes'], 'category-unknown': 'categories', 'item-unknown': ['near', 'categories'], 'item-not-sold': 'near', 'ingredient-unknown': 'near', 'expense-unknown': 'suppliers', 'too-many-items': 'categories', 'which-item': 'some_items' };
const SLOT = { change: 'items', message: 'to', customers: 'name', team: 'person', salary: 'person', file: 'person' }, FIELD = { suppliers: 'supplier', categories: 'category' };
/* Le choix touché, à sa place dans la demande : un rayon remplace les articles ; un article de la carte se lit dans sa fiche. */
function pickOne(one, field, v) {
  if (field !== 'categories') { const slot = one.r.info.slot || (field === 'suppliers' && one.name !== 'message' ? 'supplier' : SLOT[one.name] || FIELD[field] || 'item'); return [one.name, { ...one.args, [slot]: slot === 'items' ? [v] : v }]; }
  if (one.name === 'change') return ['change', { ...one.args, items: undefined, category: v }]; if (one.name === 'item' && !['price', 'percent', 'add', 'ingredient'].some((k) => one.args[k] != null)) return ['sales', { by: 'item', category: v, period: 'last_30_days' }]; if (one.name === 'item') return ['item', { ...one.args, item: 'all', category: v }];
  return [one.name, { ...one.args, item: undefined, category: v }];
}
const DEAD = new Set(['offline', 'failed']);
/* Le temps laissé à la relecture d'une phrase déjà comprise, et ce qui ne se prépare pas d'avance. */
const SECOND = 3000, PREPARES = new Set(['change', 'message', 'file']);
const online = () => typeof navigator === 'undefined' || navigator.onLine !== false;

export function asker(app) {
  let now = null;
  /* La langue de la réponse est celle de la question : devinée dès l'envoi, puis celle que la lecture a trouvée (run.a.speak). Une photo n'en a pas. */
  function begin(text, pics = 0, lang = pics ? app.x.lang : tongue(norm(text), app.x.lang)) { stop(); app.go('talk'); const T = app.talk(), me = T.user(text, pics), run = { T, a: T.answer(lang), ctl: new AbortController(), shots: me.shots }; now = run; app.working(true); app.toEnd(run.a); return run; }
  const end = (run) => { if (now === run) { now = null; app.working(false); } };
  function stop() { if (!now) return; const run = now; now = null; app.working(false); run.ctl.abort(); run.a.halt(); }
  const gone = (run) => run.ctl.signal.aborted;

  /* Les fiches, la suite, et ce que la conversation retient. */
  function show(run, parts, text, turn) {
    const { a, T } = run, { w, lang } = a.speak(turn.lang).x; if (text) a.say(text); const good = parts.filter((p) => p.r.card); good.forEach((p) => a.card(p.r.card));
    const one = parts.length === 1 && parts[0], key = one && one.r.ask && one.r.info && [].concat(LIST[one.r.ask] || []).find((k) => Array.isArray(one.r.info[k]) && one.r.info[k].length), list = key && one.r.info[key];
    if (list) a.chips(list.slice(0, 8).map((v) => (typeof v === 'object' ? v.name : v)).filter(Boolean).map((v) => ({ label: v, go: () => direct(...pickOne(one, key, v), v, lang) })));
    else if (one && one.r.info && one.r.info.empty) a.chips([{ label: w('addGoods'), go: () => app.x.openPage('menu') }]);
    else if (one && one.r.ask === 'tax-profile-missing') a.chips([{ label: w('start'), go: () => app.go('tax') }]);
    const main = good[good.length - 1] || parts[0]; a.done(main && { ...main.r, args: main.args, focus: main.focus }, main && main.name);
    T.keep({ q: turn.q, text: text || '', lang: turn.lang, calls: parts.map((p) => ({ name: p.name, args: p.args })), cards: good.map((p) => p.r.card), focus: turn.focus || null, about: turn.about ?? null, held: heldFrom(parts) }); app.saved(T); app.toEnd(a, true);
  }

  /* Un bouton ou une question déjà comprise : la recherche part telle quelle. */
  async function direct(name, args, label, lang = app.x.lang) {
    const run = begin(label, 0, lang), { x } = run.a; run.a.step(name); const [r] = await x.call([{ name, args }]); if (gone(run)) return; end(run);
    if (DEAD.has(r.ask)) return run.a.fail(r.ask, () => direct(name, args, label, lang)); show(run, [{ name, args: r.args || args, r }], x.say(name, r), { q: label, lang: x.lang });
  }

  /* La fiche à valider de la dernière réponse, si elle attend encore. */
  function open_() { const el = app.mem.act, box = el && el.isConnected && el.closest('.it'); return box && box === box.parentNode.lastElementChild ? el : null; }
  async function ask(text) {
    const q = String(text || '').trim().slice(0, 1200); if (!q) return;
    const act = now ? null : open_(), can = act && act.can(), g = can && gesture(q); if (g && g === can) { act.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); return act[g](); }
    if (can === 'press' && nod(q)) { const r = begin(q); end(r); return show(r, [], r.a.x.w('notYet'), { q, lang: r.a.x.lang }); }
    const run = begin(q), again = () => ask(q), W = await app.words(); if (gone(run)) return;
    if (!W) { end(run); return run.a.fail(online() ? 'failed' : 'offline', again); }
    const U = understand(q, W, run.T.prev, { screen: app.x.lang }); run.a.speak(U.lang);
    /* Un bonjour, la phrase d'un de nos boutons, le mode privé, une panne : rien ne part, et rien n'attend. */
    if (U.sure && (U.reply || U.conf >= 0.99 || app.cloud() !== true || !online())) return local(run, q, U);
    return cloud(run, q, U, W);
  }
  /* Kiwi répond : la recherche, la phrase, la fiche. early : la même recherche, partie d'avance. or : la lecture des règles, quand celle de l'IA ne mène à rien. */
  async function local(run, q, U, early = null, or = null) {
    U.calls.forEach((c) => run.a.step(c.name)); const same = (calls) => early && early.key === JSON.stringify(calls), r = await answer(U, (calls, lang) => (same(calls) ? early.got : app.x.call(calls, lang))); if (gone(run)) return;
    if (or && r.parts.length && r.parts.every((p) => p.r.ask && !DEAD.has(p.r.ask))) { const mine = await answer(or, (calls, lang) => (same(calls) ? early.got : app.x.call(calls, lang))); if (gone(run)) return; if (mine.parts.length && !mine.parts.some((p) => p.r.ask)) return local(run, q, or, early); }
    /* L'IA a écrit un nom que la boutique ne connaît pas : le grand modèle cherche le bon avant que Kiwi dise « je ne trouve pas ». Cette phrase-là reste en réserve. */
    if (online() && app.cloud() === true) { const W = await app.words(); if (gone(run)) return; if (W && astray(r.parts, U, W)) return cloud(run, q, { ...U, sure: false, deep: true }, W, true, { ...U, by: 'last' }); }
    end(run); const down = r.parts.length && r.parts.every((p) => DEAD.has(p.r.ask)); if (down) return run.a.fail(r.parts[0].r.ask, () => ask(q)); show(run, r.parts, r.text, { q, lang: U.lang, focus: U.focus, about: U.about });
  }

  /* La permission : dans l'app iPhone, sa propre feuille s'ouvre au premier envoi ; ailleurs, la nôtre, une fois par compte. */
  function allowed(run, what = 'ask') {
    if (window.KiwiNativePrivacy) return true; const c = app.cloud(what); if (c != null) return c; const { w } = run.a.x, it = { ask: ['aiTitle', 'aiText', 'aiAlso'], photo: ['aiTitlePhoto', 'aiTextPhoto', 'aiAlsoPhoto'] }[what];
    return new Promise((ok) => {
      const pick = (yes) => { box.remove(); run.a.rest(false); app.setCloud(yes); ok(yes); }, box = h('section', { class: 'card agree' }, h('span', { class: 'ri' }, icon('verified_user')), h('div', null, h('h3', null, w(it[0])), h('p', null, w(it[1])), h('p', null, w(it[2])), h('p', { class: 'fine' }, w('aiOnce'), ' ', h('a', { href: '/privacy.html', target: '_blank', rel: 'noopener' }, w('aiPolicy')))), h('div', { class: 'acts' }, btn(w('aiYes'), { kind: 'solid', onclick: () => pick(true) }), btn(w('aiNo'), { onclick: () => pick(false) })));
      run.a.rest(true); run.a.note(box); app.reveal(box); run.ctl.signal.addEventListener('abort', () => { box.remove(); ok(null); });
    });
  }
  /* La réponse que l'IA seule a choisie, montrée à l'IA avant de l'être au patron. Pas de nouvelles en trois secondes : elle reste. */
  async function sureOf(run, q, U, V, W) {
    V.calls.forEach((c) => run.a.step(c.name)); const got = app.x.call(V.calls, V.lang), r = await answer(V, () => got), early = { key: JSON.stringify(V.calls), got }; if (gone(run) || !r.text || r.parts.some((p) => p.r.ask)) return { V, early };
    let C = null; const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), SECOND); run.ctl.signal.addEventListener('abort', () => ctl.abort());
    try { await streamChat(app.o, { lang: V.lang, q, history: run.T.said(), read: true, many: true, check: { call: V.calls[0], focus: V.focus || null, said: r.text } }, (e) => { if (e.check) C = e.check; }, ctl.signal); } catch (_) { /* elle reste */ } finally { clearTimeout(timer); }
    return { V: review(U, V, C, W, run.T.prev), early };
  }
  /* deep : la relecture a dit que la réponse trouvée (spare) était à côté ; le grand modèle prend la question, et elle revient s'il ne peut pas. */
  async function cloud(run, q, U, W, deep = false, spare = null) {
    const { a, T } = run, again = () => ask(q); if (!online()) { end(run); return a.fail('offline', again); }
    if (!U.sure) { const yes = await allowed(run); if (gone(run)) return; if (!yes) return alone(run, q, U, 'alone'); }
    /* La recherche des règles part en même temps que la relecture : si les deux disent pareil, la réponse est déjà là. */
    const early = !deep && U.sure && !U.calls.some((c) => PREPARES.has(c.name)) ? { key: JSON.stringify(U.calls), got: app.x.call(U.calls, U.lang) } : null; if (U.sure && !deep) U.calls.forEach((c) => a.step(c.name));
    let text = '', done = null, err = null, V = null, half = false, gen = false, unclear = false, timer = 0; const got = [], ctl = new AbortController(), wait = (ms) => { clearTimeout(timer); timer = setTimeout(() => { err = 'busy'; ctl.abort(); }, ms); }; run.ctl.signal.addEventListener('abort', () => ctl.abort()); wait(U.sure && !deep ? SECOND : 75000);
    try {
      await streamChat(app.o, deep ? { lang: U.lang, q, history: T.said() } : { lang: U.lang, q, history: T.said(), guess: hint(U), read: true, keep: holds(U), general: true, many: true, draft: draft(U) }, (e) => {
        if (gone(run) || ctl.signal.aborted) return; if ('read' in e) { const S = weave(U, e.read, W, run.T.prev); if (S.sure) { V = S; ctl.abort(); } else if (S.half && holds(U)) { half = true; ctl.abort(); } else if (S.unclear) { unclear = true; ctl.abort(); } else wait(75000); return; } if (e.general) gen = true; if (e.step) a.step(e.step); if (e.reset) { text = ''; gen = false; a.say(''); } if (e.text) { text += e.text; a.say(text); app.toEnd(a, true); } if (e.card) got.push({ name: e.name, args: e.args || {}, r: { card: e.card, facts: e.facts || {}, args: e.args || {} } }); if (e.done) done = e.done; if (e.error) err = e.error;
      }, ctl.signal);
    } catch (e) { if (gone(run)) return; if (!V && !unclear && !half) err = err || (e && e.name === 'NotAllowedError' ? 'refused' : online() ? 'failed' : 'offline'); } finally { clearTimeout(timer); }
    if (gone(run)) return; if (spare && !text.trim()) return local(run, q, spare);
    /* Le moteur n'avait que la moitié, et aucune recherche ne sait dire le reste : l'IA entière, sa réponse à lui en réserve. */
    if (half) return cloud(run, q, U, W, true, U);
    if (V && doubtful(U, V)) { const X = await sureOf(run, q, U, V, W); if (gone(run)) return; if (X.V.sure) return local(run, q, X.V, X.early, U.sure ? U : null); return cloud(run, q, U, W, true, V); }
    if (V) return local(run, q, V, early, U.sure && V.by === 'ai' ? U : null);
    if (unclear) { end(run); const { w, lang: l } = a.speak(U.lang).x, near = offers([...(U.maybe || []), 'why_changed', 'sales', 'expenses', 'profit'], l); show(run, [], w('unclear'), { q, lang: U.lang }); return a.chips(near.slice(0, 4).map((s) => ({ label: s.label, go: () => direct(s.name, s.args, s.label, l) }))); }
    if (U.sure && !text.trim()) return local(run, q, U, early);
    if (err === 'refused') return alone(run, q, U, 'alone'); if (err === 'quota') return alone(run, q, U, 'quotaOut');
    end(run); if (!err && (!done || !text.trim() && !got.length)) err = 'cut'; if (err && !text.trim()) return a.fail(err === 'busy' ? 'busyNow' : err === 'offline' ? 'offline' : 'aiFailed', again);
    /* Les recherches de l'IA servent à comprendre « et hier ? » juste après. */
    const { a: box } = run, isGen = gen || !!(done && done.general); box.say(text); got.forEach((p) => box.card(p.r.card)); if (err) box.fail('cutShort', again); else { const main = got[got.length - 1]; box.done(main ? main.r : null, main && main.name, isGen ? { general: true } : null); }
    T.keep({ q, text, lang: U.lang, calls: done ? done.calls.filter((c) => c.name !== 'calc').slice(-3) : got.map((p) => ({ name: p.name, args: p.args })), cards: got.map((p) => p.r.card), focus: null, held: heldFrom(got), ...(isGen && !err ? { general: true } : {}) }); app.saved(T); app.toEnd(a, true);
  }
  /* Sans IA : la réponse la plus proche, dite comme telle, ou des questions que Kiwi sait traiter. */
  async function alone(run, q, U, why) {
    const { w, lang: l } = run.a.speak(U.lang).x, near = !U.deep && U.calls && U.calls.length && U.conf >= 0.45; let r = null; if (near) { r = await answer(U, (calls, lang) => app.x.call(calls, lang)); if (gone(run)) return; }
    end(run); const turn = { q, lang: U.lang }, on = why === 'alone' ? [{ label: w('turnOn'), cls: 'main', go: () => app.turnOn(() => ask(q)) }] : [];
    if (r && r.text && !r.parts.some((p) => p.r.ask)) { show(run, r.parts, `${w(why === 'alone' ? 'closest' : why)}\n\n${r.text}`, turn); if (on.length) run.a.chips(on); return; }
    const near2 = offers(U.maybe, l), more = starters(app.card || {}, l).filter((s) => !near2.some((o) => o.label === s.label)); show(run, [], w(why), turn); run.a.chips([...on, ...[...near2, ...more].slice(0, 4).map((s) => ({ label: s.label, go: () => direct(s.name, s.args, s.label, l) }))]);
  }
  /* Une photo lue : ses fiches (celles déjà à l'écran ne se redessinent pas), et la conversation qui les garde. */
  function record(run, cards, text, turn, shown = 0) { const { a, T } = run; a.say(text); cards.slice(shown).forEach((c) => a.card(c)); a.done(null); T.keep({ q: turn.q, text, lang: turn.lang, calls: [], cards, focus: null }); app.saved(T); }
  /* Une phrase dictée part seule quand Kiwi la comprend sans IA. « applique » se relit : ce mot-là enregistre. */
  async function sure(text) { const act = open_(); if (act && act.can() && gesture(text)) return false; const W = await app.words(); return !!W && understand(text, W, app.mem.talk && app.mem.talk.prev, { screen: app.x.lang }).sure; }
  return { ask, direct, stop, sure, busy: () => !!now, photos: scanner(app, { begin, end, gone, allowed, record }) };
}
