/* Kiwi AI · les fichiers. Un doigt : le serveur donne les chiffres, l'appareil fabrique le fichier, puis il part.
 * Enregistré sur un ordinateur ; la feuille de partage sur un téléphone (WhatsApp, Mail, Fichiers). Kiwi n'envoie rien. */
import { WORKSHOP } from 'kiwi:files';
import { h, icon, mark } from './dom.mjs';
import { box, btn, cap, initials, row, tabs } from './parts.mjs';
import { writer } from '../core/say.mjs';
import { addMonth, monthEnd, monthName, quarterName, quarterOf } from '../core/period.mjs';

/* L'atelier (assets/kiwi-ai/files) arrive au premier fichier, et reste. */
let shop = null; const workshop = () => (shop = shop || import(WORKSHOP).catch((e) => { shop = null; throw e; }));
/* L'app iPhone change un lien de fichier en feuille de partage (app/src/native-files.js) : le lien suffit. */
const inApp = () => !!HTMLAnchorElement.prototype.__kiwiShareArmed;
/* « saved » : enregistré. « shared » : parti. « ready » : le téléphone veut un doigt de plus avant d'ouvrir le partage. */
export async function hand(file) {
  if (!inApp() && matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return 'shared'; } catch (_) { return 'ready'; } }
  const u = URL.createObjectURL(file), a = h('a', { href: u, download: file.name, style: { display: 'none' } }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); return inApp() ? 'ready' : 'saved';
}
const weight = (n, x) => (n < 1e6 ? `${x.u.n(Math.max(1, Math.round(n / 1000)))} Ko` : `${x.u.n(n / 1e6, 1)} Mo`).replace(/Ko|Mo/, (s) => (x.lang === 'fr' ? s : s === 'Ko' ? 'KB' : 'MB'));
const NAME = { pdf: 'PDF', xlsx: 'Excel' };

/* La prime d'ancienneté, une ligne par taux : « 5 % pour Nadia, Salma et Hicham ». */
const seniority = (d, x) => { const by = new Map(); for (const s of d.kind === 'payslip' ? d.slips || [d] : []) if (s.bonus) by.set(s.bonus.pct, [...(by.get(s.bonus.pct) || []), s.bonus.name]); return [...by].map(([p, who]) => x.w('seniority', { p: x.u.p(p), a: x.u.list(who) })); };
/* Les boutons d'un fichier, et la ligne qui dit où il en est. c : { kind, from, to, person }. */
export function fileActs(c, x, formats = ['pdf', 'xlsx'], label) {
  const B = formats.map((f, i) => btn(NAME[f] || x.w(label || 'folder'), { kind: i ? 'soft' : 'solid', ic: 'download', onclick: () => go(f) })), acts = h('div', { class: 'acts' }, B), line = h('div', { class: 'act', role: 'status' }), el = h('div', { class: 'files' }, acts, line); let busy = false;
  const state = (cls, ic, a, b, ...more) => h('div', { class: ['state', cls] }, ic, h('span', null, h('b', null, a), b ? h('small', { dir: 'auto' }, b) : null), ...more), put = (...k) => { line.replaceChildren(...k.filter(Boolean)); line.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
  const oops = (text) => put(h('div', { class: 'oops' }, icon('info'), h('span', null, text)));
  function finished(d, out, file, how) {
    const again = how === 'saved' ? null : h('button', { type: 'button', class: 'undo', onclick: async () => { const r = await hand(file); if (r !== 'ready') finished(d, out, file, r); } }, x.w('send')), mine = d.missing.filter((k) => !(k === 'personCnss' && c.person));
    put(state('ok', icon('check_circle'), x.w({ saved: 'fileSaved', shared: 'fileShared' }[how] || 'fileReady'), `${out.name} · ${weight(out.data.length, x)}`, again), out.left ? h('p', { class: 'fine' }, x.w('photosLeft', { n: out.left })) : null,
      ...seniority(d, x).map((t) => h('p', { class: 'fine' }, t)),
      mine.length ? h('div', { class: 'gaps' }, h('p', { class: 'fine' }, x.w('blank', { a: x.u.list(mine.map((k) => x.w('b_' + k))) })), x.host && x.host.page && mine.some((k) => k !== 'personCnss') ? btn(x.w('fillIn'), { cls: 'sm', onclick: () => x.openPage('identity') }) : null) : null);
  }
  async function go(as) {
    if (busy) return; busy = true; for (const b of B) b.disabled = true; put(state('work', mark('work'), x.w(as === 'zip' ? 'makingFolder' : 'making')));
    try {
      const [[r], { make }] = await Promise.all([x.call([{ name: 'file_data', args: { kind: c.kind, from: c.from, to: c.to, ...(c.person ? { person: c.person.id } : {}) } }]), workshop()]), d = r && r.file;
      if (!d) return oops(r && r.ask === 'offline' ? x.w('offline') : (r && r.ask && r.ask !== 'failed' && x.say('file', r)) || x.w('fileFailed')); if (as === 'simpl' && !d.simpl) return oops(x.w(d.shop.if ? 'simplNone' : 'simplIf'));
      const out = await make(d, as, { day: writer(d.lang).dy(d.made), photo: x.billPhoto }), file = new File([out.data], out.name, { type: out.type });
      /* Prêt d'abord : la feuille de partage peut rester ouverte longtemps, l'écran n'attend pas qu'on la ferme. */
      finished(d, out, file, 'ready'); const how = hand(file); how.then((r) => { if (r !== 'ready') finished(d, out, file, r); });
    } catch (e) { console.error('kiwi-ai file', e); oops(x.w(navigator.onLine === false ? 'offline' : 'fileFailed')); } finally { busy = false; for (const b of B) b.disabled = false; }
  }
  el.go = go; return el;
}

/* Le bulletin d'une personne : ce que la page Équipe ne sait pas se complète ici, et le net se recalcule. */
function person(c, x) {
  const p = c.person, say = h('p', { class: 'fine hint', role: 'alert', hidden: true }), tell = (t, cls) => { say.hidden = !t; say.className = 'fine hint ' + (cls || ''); say.textContent = t || ''; };
  const no = h('input', { type: 'text', inputmode: 'numeric', maxlength: 14, dir: 'ltr', placeholder: x.w('cnssHint') }), fam = h('select', null, [0, 1, 2, 3, 4, 5, 6].map((n) => h('option', { value: n }, x.u.n(n)))); no.value = p.cnss || ''; fam.value = String(Math.min(6, p.family || 0));
  async function save(body) {
    tell(''); no.disabled = fam.disabled = true; const s = await x.save({ op: 'person', id: p.id, ...body }); no.disabled = fam.disabled = false; if (!s.ok) return tell(x.w(s.error === 'cnss' ? 'cnssBad' : s.error === 'offline' ? 'offline' : s.status === 403 ? 'noRight' : 'saveFailed'));
    const [r] = await x.call([{ name: 'file', args: { kind: 'payslip', person: p.name, period: String(c.to).slice(0, 7) } }]), n = r && r.card && r.card.person; if (n && n.id === p.id) Object.assign(p, n); sub.textContent = x.w('netGross', { a: x.u.e(p.net), b: x.u.e(p.gross) }); tell(x.w('noted'), 'won'); x.keep();
  }
  no.addEventListener('change', () => { const v = no.value.replace(/\D/g, ''); if (v && (v.length < 7 || v.length > 10)) return tell(x.w('cnssBad')); if (v !== (p.cnss || '')) save({ cnss: v }); }); fam.addEventListener('change', () => save({ family: Number(fam.value) }));
  const line = row({ ic: h('span', { class: 'ini' }, initials(p.name)), name: p.name, sub: x.w('netGross', { a: x.u.e(p.net), b: x.u.e(p.gross) }) }), sub = line.querySelector('small');
  return box(`${x.u.name('file', 'payslip')} · ${c.title}`, { x, cls: 'file' }, line, h('div', { class: 'spend' }, h('label', { class: 'fld' }, h('span', null, x.w('cnssNo')), no), h('label', { class: 'fld' }, h('span', null, x.w('family')), h('span', { class: 'sel' }, fam, icon('expand_more')))), h('p', { class: 'fine' }, x.w('familyWhy')), say, fileActs(c, x, ['pdf']));
}
export const FILES = {
  file(c, x) {
    if (c.person) return person(c, x);
    if (c.people) return box(`${x.u.name('file', 'payslip')} · ${c.title}`, { x, cls: 'file' }, h('div', { class: 'rows' }, c.people.map((p) => row({ ic: h('span', { class: 'ini' }, initials(p.name)), name: p.name, val: x.u.e(p.net), end: icon('chevron_right', 'flip'), onclick: () => x.run('file', { kind: 'payslip', person: p.name, period: String(c.to).slice(0, 7) }, p.name) }))), fileActs(c, x, ['pdf'], 'allSlips'));
    if (c.kind === 'accountant') return box(null, { x, cls: 'file' }, row({ ic: 'folder', name: x.u.name('file', c.kind), sub: cap(c.title) }), h('p', { class: 'fine' }, c.photos ? x.w('folderPics', { n: c.photos }) : x.w('folderIn')), fileActs(c, x, ['zip']));
    return box(null, { x, cls: 'file' }, row({ ic: 'description', name: x.u.name('file', c.kind), sub: cap(c.title) }), fileActs(c, x, c.formats || ['pdf']));
  },
};
/* La page des impôts : le dossier du mois, du trimestre ou de l'année. Jusqu'en mars, l'année est celle qu'il clôture. */
export function forBooks(x) {
  const now = x.today.slice(0, 7), back = addMonth(now, -3), m = addMonth(now, -1), [qy, q] = quarterOf(back), y = back.slice(0, 4), first = `${qy}-${String(q * 3 - 2).padStart(2, '0')}`, short = (t) => cap(t).replace(' ' + now.slice(0, 4), '');
  const P = [[short(monthName(m, x.lang)), m + '-01', monthEnd(m)], [short(quarterName(qy, q, x.lang)), first + '-01', monthEnd(addMonth(first, 2))], [y, y + '-01-01', y + '-12-31']];
  const put = (i) => fileActs({ kind: 'accountant', from: P[i][1], to: P[i][2] }, x, ['zip']); let acts = put(0); const seg = tabs(P.map((p) => p[0]), (i) => { const n = put(i); acts.replaceWith(n); acts = n; });
  return h('section', { class: 'card file books' }, h('header', null, h('h3', null, x.w('forBooks'))), h('div', { class: 'cbody' }, h('p', { class: 'fine' }, x.w('forBooksWhy')), seg, acts));
}
/* Sous les lignes à recopier : le fichier que le portail importe, avec sa réserve. */
export function simplActs(c, x) { const el = fileActs({ kind: 'vat', from: c.from, to: c.to }, x, ['simpl'], 'simplBtn'); el.querySelector('.btn').className = 'btn soft sm'; return h('div', { class: 'simpl' }, h('p', { class: 'fine' }, x.w('simplWhy')), el); }
