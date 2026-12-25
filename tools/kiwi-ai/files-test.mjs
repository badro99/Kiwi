/* Kiwi AI · les fichiers : le PDF, l'Excel, le dossier du comptable et le relevé pour le portail.
 *
 *   node tools/kiwi-ai/files-test.mjs
 *
 * Ce qui compte : un fichier dit les mêmes chiffres que la fiche, ses totaux tombent juste quand on refait
 * l'addition, il s'ouvre, il part au patron seul, et un doigt suffit pour l'avoir. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { localShops } from './shop-local.mjs';
import { NOW } from './world.mjs';
import { openPreview } from './preview.mjs';
import { openShop } from '../../functions/api/agent/_shop-data.js';
import { lookup } from '../../functions/api/agent/_door.js';
import { fileData } from '../../assets/kiwi-ai/core/files.mjs';
import { runTool, TOOLS, schemas } from '../../assets/kiwi-ai/core/tools.mjs';
import { xlsx } from '../../assets/kiwi-ai/files/xlsx.mjs';
import { pdf, needsArabic } from '../../assets/kiwi-ai/files/pdf.mjs';
import { simplXml, simplZip } from '../../assets/kiwi-ai/files/simpl.mjs';
import { zip } from '../../assets/kiwi-ai/files/zip.mjs';

const L = await localShops(), open = (k, now = NOW) => openShop(L.env, L.shops[k].merchant, { now }), atlas = await open('atlas'), nour = await open('nour'), NOV = { from: '2026-11-01', to: '2026-11-30' };
const card = async (s, name, args) => (await runTool(s, name, args, 'fr')).card, cents = (v) => Math.round(v * 100), sum = (l, f) => l.reduce((t, x) => t + cents(f(x) || 0), 0) / 100;
const T = (d, id) => d.tables.find((t) => t.id === id), at = (t, head) => { const i = t.columns.findIndex((c) => c.label === head); if (i < 0) throw new Error(`pas de colonne « ${head} » : ${t.columns.map((c) => c.label).join(' / ')}`); return i; }, total = (t, head) => { const i = at(t, head); return sum(t.rows, (r) => r[i]); }, fig = (d, re) => d.figures.find(([l]) => re.test(l))[1];
/* Ouvrir une archive comme le ferait un ordinateur : la table à la fin, les tailles et l'empreinte de chaque fichier. */
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }), crc = (b) => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
function unzip(u) {
  const b = Buffer.from(u), e = b.lastIndexOf(Buffer.from('504b0506', 'hex')); assert.ok(e > 0, 'pas de table'); const n = b.readUInt16LE(e + 10), out = new Map(); let p = b.readUInt32LE(e + 16);
  for (let i = 0; i < n; i++) { assert.equal(b.readUInt32LE(p), 0x02014b50); const how = b.readUInt16LE(p + 10), sign = b.readUInt32LE(p + 16), size = b.readUInt32LE(p + 20), full = b.readUInt32LE(p + 24), nl = b.readUInt16LE(p + 28), name = b.toString('utf8', p + 46, p + 46 + nl), h = b.readUInt32LE(p + 42), s = h + 30 + b.readUInt16LE(h + 26) + b.readUInt16LE(h + 28), raw = b.subarray(s, s + size), data = how ? zlib.inflateRawSync(raw) : raw; assert.equal(data.length, full, name); assert.equal(crc(data), sign, name); assert.ok(!out.has(name), 'deux fois ' + name); out.set(name, data); p += 46 + nl + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32); }
  return out;
}
/* Les balises se ferment dans l'ordre : un tableur refuse un fichier où une seule manque. */
function tidy(xml, name) { const st = []; for (const m of String(xml).matchAll(/<(\/?)([\w:]+)((?:\s+[\w:]+="[^"<]*")*)\s*(\/?)>|<\?[^>]*\?>/g)) { if (!m[2]) continue; if (m[1]) assert.equal(st.pop(), m[2], name); else if (!m[4]) st.push(m[2]); } assert.deepEqual(st, [], name); assert.ok(!/&(?!(?:amp|lt|gt|quot|apos|#\d+);)/.test(xml), name + ' : un & nu'); }
const jsPDF = (() => { const f = fileURLToPath(new URL('../../assets/vendor/month-report/jspdf.umd.min.js', import.meta.url)), m = { exports: {} }; new Function('module', 'exports', 'require', fs.readFileSync(f, 'utf8'))(m, m.exports, createRequire(import.meta.url)); return m.exports.jsPDF; })();
const face = (f) => fs.readFileSync(new URL(`../../assets/vendor/month-report/${f}.ttf`, import.meta.url)).toString('base64'), FONTS = { regular: face('InterTight-Regular'), bold: face('InterTight-Semibold'), arabic: face('IBMPlexSansArabic-Regular') };
const paper = (d) => Buffer.from(pdf(d, { jsPDF, fonts: { ...FONTS, arabic: needsArabic(d) ? FONTS.arabic : null }, day: '24 décembre 2026' })), pages = (b) => (b.toString('latin1').match(/\/Type \/Page\b(?!s)/g) || []).length;
let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('✓', name); };

await test('chaque document est complet : autant de cases que de colonnes, aucun nombre cassé, des titres partout', async () => {
  const kinds = [[atlas, 'vat'], [nour, 'auto_entrepreneur'], [atlas, 'payroll'], [atlas, 'payslip'], [atlas, 'accountant'], [nour, 'accountant'], [atlas, 'sales'], [nour, 'sales'], [atlas, 'expenses'], [nour, 'expenses'], [atlas, 'stock'], [nour, 'stock'], [nour, 'clients'], [atlas, 'clients']]; let many = 0;
  for (const [s, kind] of kinds) for (const lang of ['fr', 'en', 'ar', 'dj']) {
    const d = await fileData(s, { kind, ...NOV }, lang), where = `${kind} ${lang}`; assert.ok(d.title && d.period && d.file && d.shop.name, where); assert.match(d.file, /^[A-Za-z0-9-]+$/, 'un nom de fichier que tous les appareils acceptent');
    for (const x of d.slips || [d]) for (const t of x.tables) { many++; assert.ok(t.title && t.rows.length, `${where} ${t.id}`); for (const r of t.rows) { assert.equal(r.length, t.columns.length, `${where} ${t.id}`); r.forEach((v, i) => { const k = t.columns[i].kind; if (v == null || v === '') return; if (/^(n|mad|pct)$/.test(k)) assert.ok(Number.isFinite(v), `${where} ${t.id} « ${t.columns[i].label} » : ${v}`); if (k === 'date') assert.match(String(v), /^\d{4}-\d{2}-\d{2}$/, `${where} ${t.id}`); }); } }
    assert.ok(!/undefined|NaN|Infinity|\[object/.test(JSON.stringify(d)), where);
    /* Les papiers des portails restent en français, les listes suivent l'écran. */
    const tax = ['vat', 'auto_entrepreneur', 'payroll', 'payslip', 'accountant'].includes(kind); assert.equal(d.lang, tax || lang === 'fr' ? 'fr' : lang === 'dj' ? 'ar' : lang, where); if (!tax && d.lang === 'ar') assert.match(d.title + d.tables[0].title, /[\u0600-\u06ff]/, where);
  }
  assert.ok(many > 150, String(many));
});
await test('la TVA : la fiche, le papier et le détail des factures disent le même montant', async () => {
  const c = await card(atlas, 'taxes', { what: 'vat', period: '2026-11' }), d = await fileData(atlas, { kind: 'vat', ...NOV }), box = (code) => { const t = T(d, 'form'); return t.rows.find((r) => String(r[0]) === String(code)); };
  assert.equal(d.hero.value, c.due); assert.equal(fig(d, /arrondie/), c.due); assert.equal(-fig(d, /à déduire/), c.in); assert.equal(total(T(d, 'deductions'), 'Montant TVA'), c.in, 'l’addition des factures'); assert.equal(box(200).at(-1), c.due); assert.equal(box(190).at(-1), c.in); assert.equal(box(132).at(-1), c.out);
  const D = T(d, 'deductions'), [ht, tva, ttc] = ['Montant hors taxe', 'Montant TVA', 'Montant TTC'].map((h) => at(D, h)); for (const r of D.rows) assert.equal(cents(r[ht]) + cents(r[tva]), cents(r[ttc]), 'hors taxe + TVA = TTC, facture ' + r[1]); assert.deepEqual(D.rows.map((r) => r[0]), D.rows.map((_, i) => i + 1));
  assert.equal(T(d, 'refused').rows.length, 3); assert.ok(d.alerts.some((a) => /factures ne sont pas comptées/.test(a)));
});
await test('l’auto-entrepreneur, la paie et les bulletins : les totaux se refont à la main', async () => {
  const a = await card(nour, 'taxes', { what: 'auto_entrepreneur' }), A = await fileData(nour, { kind: 'auto_entrepreneur', from: a.from, to: a.to }); assert.equal(A.hero.value, a.due); assert.equal(fig(A, /encaissé/), a.turnover); assert.equal(total(T(A, 'months'), 'Encaissé'), a.turnover, 'les mois s’additionnent');
  const c = await card(atlas, 'taxes', { what: 'cnss', period: '2026-11' }), P = await fileData(atlas, { kind: 'payroll', ...NOV }), S = T(P, 'staff'), g = (h) => total(S, h); assert.equal(P.hero.value, c.hero); assert.equal(fig(P, /Impôt retenu/), c.ir); assert.equal(g('Net à payer'), fig(P, /Net versé/)); assert.equal(sum([g('Brut'), g('Part employeur')], (x) => x), fig(P, /Coût total/));
  assert.equal(sum([g('CNSS'), g('AMO'), g('Part employeur')], (x) => x), fig(P, /^À verser à la CNSS/), 'part salariale + part patronale'); assert.equal(sum([g('CNSS'), g('AMO'), g('Impôt retenu'), g('Net à payer')], (x) => x), g('Brut'), 'du brut au net');
  const B = await fileData(atlas, { kind: 'payslip', ...NOV }); assert.equal(B.slips.length, S.rows.length); assert.equal(sum(B.slips, (s) => s.hero.value), g('Net à payer'));
  for (const s of B.slips) { const t = s.tables[0]; assert.equal(cents(total(t, 'Gain')) - cents(total(t, 'Retenue')), cents(s.hero.value), s.hero.note); assert.equal(s.kind, 'payslip'); }
});
await test('un bulletin porte les mentions que la loi demande, et laisse la place de ce qui manque', async () => {
  const who = (await atlas.team()).members[0], d = await fileData(atlas, { kind: 'payslip', ...NOV, person: who.id }), said = JSON.stringify([d.pairs, d.tables, d.small, d.signed, d.period, d.hero]);
  for (const k of ['Raison sociale', 'Adresse', 'Affiliation CNSS', 'Nom', 'Immatriculation CNSS', 'Emploi', 'Date d’embauche', 'Du', 'Au', 'Jours payés', 'Heures payées', 'CNSS', 'AMO', 'Impôt sur le revenu', 'Net à payer', 'Date de délivrance', 'Signature']) assert.ok(said.includes(k), 'il manque : ' + k);
  assert.deepEqual(d.missing, ['street', 'cnss', 'personCnss']); assert.equal(d.slips, undefined); assert.ok(d.file.startsWith('Bulletin-2026-11-'));
  await assert.rejects(fileData(atlas, { kind: 'payslip', ...NOV, person: 'inconnu' }), (e) => e.code === 'person-unknown'); await assert.rejects(fileData(atlas, { kind: 'payslip', from: '2020-01-01', to: '2020-01-31' }), (e) => /^no-salar/.test(e.code));
});
await test('le dossier du comptable : ventes, charges et résultat sont ceux des fiches', async () => {
  const r = await card(atlas, 'profit', { period: '2026-11' }), s = await card(atlas, 'sales', { period: '2026-11' }), d = await fileData(atlas, { kind: 'accountant', ...NOV }), J = T(d, 'days'); assert.equal(d.hero.value, s.hero); assert.equal(total(J, 'Net TTC'), d.hero.value); assert.equal(total(T(d, 'pay'), 'Reste'), d.hero.value, 'espèces + carte, ce qui a été rendu ôté'); assert.equal(total(T(d, 'pay'), 'Remboursements'), total(J, 'Remboursements')); assert.equal(total(J, 'Espèces') * 100 + total(J, 'Carte') * 100, d.hero.value * 100, 'chaque journée aussi');
  assert.equal(sum(d.figures.filter(([, , k]) => !k), (f) => f[1]) + d.hero.value, fig(d, /Résultat/), 'la colonne du résumé s’additionne'); assert.ok(Math.abs(fig(d, /Résultat/) - r.hero) < 0.02, `${fig(d, /Résultat/)} et ${r.hero}`);
  assert.equal(total(J, 'Hors taxe à 10 %'), fig(d, /hors taxe/)); assert.equal(-fig(d, /^TVA dans/), total(J, 'TVA 10 %'));
  const Y = await fileData(atlas, { kind: 'accountant', from: '2026-01-01', to: '2026-12-31' }); assert.equal(total(T(Y, 'months'), 'Net TTC'), Y.hero.value); assert.equal(total(T(Y, 'days'), 'Net TTC'), Y.hero.value); assert.equal(T(Y, 'days').only, 'xlsx', 'trois cent soixante jours : dans l’Excel, pas sur le papier'); assert.equal(T(Y, 'vat').rows.length, 12); assert.ok(Y.alerts.some((a) => /court encore/.test(a)));
});
await test('les listes : les ventes, les dépenses et le stock s’additionnent', async () => {
  for (const s of [atlas, nour]) { const v = await fileData(s, { kind: 'sales', ...NOV }), c = await card(s, 'sales', { period: '2026-11' }); assert.equal(v.hero.value, c.hero); assert.equal(total(T(v, 'days'), s === atlas ? 'Net TTC' : 'Net'), v.hero.value); assert.equal(total(T(v, 'pay'), T(v, 'pay').columns.at(-1).label), v.hero.value); assert.equal(fig(v, /Ticket moyen/), c.sub.avg); if (s === atlas) assert.equal(total(T(v, 'people'), 'Ventes'), v.hero.value); }
  const e = await fileData(atlas, { kind: 'expenses', ...NOV }), x = await card(atlas, 'expenses', { period: '2026-11' }); assert.equal(e.hero.value, x.hero); for (const id of ['costs', 'cats', 'suppliers']) assert.equal(total(T(e, id), id === 'costs' ? 'TTC' : 'Montant'), e.hero.value, id);
  const k = await fileData(nour, { kind: 'stock' }); assert.equal(total(T(k, 'shelf'), 'Valeur au prix d’achat'), k.hero.value); assert.equal(sum(T(k, 'shelf').rows, (r) => r[at(T(k, 'shelf'), 'En stock')]), fig(k, /Pièces/));
});
await test('au patron seul : ni gérant, ni modèle ; une demande bizarre ne casse rien', async () => {
  const may = async () => true, ask = (a, o) => lookup(atlas, 'file_data', a, 'fr', o); const own = await ask({ kind: 'vat', ...NOV }, { owner: true, may }); assert.equal(own.file.hero.value, 14720);
  const no = await ask({ kind: 'vat', ...NOV }, { owner: false, may }); assert.ok(!no.file && no.ask, JSON.stringify(no).slice(0, 200)); assert.ok(!('file_data' in TOOLS) && !JSON.stringify(schemas()).includes('file_data'), 'le modèle ne peut pas l’appeler');
  for (const kind of ['', '__proto__', 'constructor', 'toString', 'tout', null, {}]) assert.equal((await ask({ kind, ...NOV }, { owner: true, may })).ask, 'no-file', String(kind));
  for (const p of [{}, { from: '2026-11-30', to: '2026-11-01' }, { from: 'hier', to: 'demain' }, { from: '2026-13-01', to: '2026-13-31' }, { from: ['2026-11-01'], to: {} }]) assert.equal((await ask({ kind: 'vat', ...p }, { owner: true, may })).file.period, 'Novembre 2026', JSON.stringify(p));
  assert.equal((await lookup(nour, 'file_data', { kind: 'vat', ...NOV }, 'fr', { owner: true, may })).ask, 'no-vat-here'); assert.equal((await ask({ kind: 'auto_entrepreneur', ...NOV }, { owner: true, may })).ask, 'no-ae-here'); assert.equal((await ask({ kind: 'sales', from: '2020-01-01', to: '2020-01-31' }, { owner: true, may })).ask, 'nothing-in-file');
});
await test('l’Excel s’ouvre : de vrais nombres, de vraies dates, et des totaux qui se recalculent', async () => {
  for (const [s, kind, lang] of [[atlas, 'accountant', 'fr'], [nour, 'stock', 'ar'], [nour, 'clients', 'en'], [atlas, 'sales', 'fr']]) {
    const d = await fileData(s, { kind, ...NOV }, lang), Z = unzip(await xlsx(d, '24/12/2026')), book = String(Z.get('xl/workbook.xml')); for (const [f, x] of Z) tidy(x, `${kind} ${f}`); assert.equal((book.match(/<sheet /g) || []).length, d.tables.length + 1); if (lang === 'ar') assert.match(String(Z.get('xl/worksheets/sheet2.xml')), /rightToLeft="1"/);
    d.tables.forEach((t, i) => {
      const x = String(Z.get(`xl/worksheets/sheet${i + 2}.xml`)), cells = new Map([...x.matchAll(/<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)].map((m) => [m[1] + m[2], { t: (/t="(\w+)"/.exec(m[3]) || [])[1], v: (/<v>([^<]*)<\/v>/.exec(m[4] || '') || [])[1], f: (/<f>([^<]*)<\/f>/.exec(m[4] || '') || [])[1] }]));
      const col = (k) => { let s = ''; for (k++; k; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(65 + (k - 1) % 26) + s; return s; }, sums = [...cells].filter(([, c]) => c.f); t.columns.forEach((c, k) => { if (c.kind !== 'mad') return; const L = col(k), nums = [...cells].filter(([a, v]) => a.replace(/\d+/, '') === L && v.v != null && !v.f && v.t !== 's' && v.t !== 'inlineStr').map(([, v]) => +v.v), want = sum(t.rows, (r) => r[k]); assert.ok(nums.every(Number.isFinite)); assert.equal(sum(nums, (v) => v), want, `${kind} ${t.id} ${c.label}`); const s = sums.find(([a]) => a.replace(/\d+/, '') === L); if (c.sum !== false && s) { assert.match(s[1].f, /^SUBTOTAL\(9,/); assert.equal(cents(+s[1].v), cents(want), 'le total affiché avant recalcul'); } });
    });
  }
});
await test('le papier : une feuille par bulletin, l’arabe avec sa police, et rien qui déborde', async () => {
  const B = await fileData(atlas, { kind: 'payslip', ...NOV }), b = paper(B); assert.equal(b.toString('latin1', 0, 5), '%PDF-'); assert.equal(pages(b), B.slips.length); const one = await fileData(atlas, { kind: 'payslip', ...NOV, person: (await atlas.team()).members[0].id }); assert.equal(pages(paper(one)), 1); assert.equal(needsArabic(one), false);
  const D = await fileData(atlas, { kind: 'accountant', ...NOV }), k = pages(paper(D)); assert.ok(k >= 3 && k <= 7, `${k} pages`); const ar = structuredClone(D); ar.shop.name = 'مقهى الأطلس'; ar.tables[5].rows[0][1] = 'شركة النور للتوزيع'; assert.equal(needsArabic(ar), true); assert.ok(pages(paper(ar)) >= 3);
  assert.equal(pages(paper(await fileData(nour, { kind: 'auto_entrepreneur', ...NOV }))), 1);
});
await test('le relevé pour SIMPL-TVA : une ligne par facture déduite, les mêmes montants, et rien sans l’identifiant fiscal', async () => {
  assert.equal((await fileData(atlas, { kind: 'vat', ...NOV })).simpl, null); const m = L.shops.atlas.merchant, was = L.db.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'business'").get(m), put = (v) => (v ? L.db.prepare("INSERT OR REPLACE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, 'business', ?, 1, ?)").run(m, v, NOW) : L.db.prepare("DELETE FROM store_docs WHERE merchant = ? AND feature = 'business'").run(m));
  try {
    put(JSON.stringify({ name: 'Café Atlas', legal: { ice: '001234567000089', fiscal: '12345678', cnss: '7654321', address: '12 rue des Orangers', legalName: 'Atlas & Fils <SARL>' } })); const s = await open('atlas'), d = await fileData(s, { kind: 'vat', ...NOV }), x = simplXml(d.simpl), D = T(d, 'deductions'); assert.deepEqual(d.missing, []); tidy(x.replace('\ufeff', ''), 'simpl');
    const all = (t) => [...x.matchAll(new RegExp(`<${t}>([^<]*)</${t}>`, 'g'))].map((q) => q[1]); assert.deepEqual([all('identifiantFiscal'), all('annee'), all('periode'), all('regime')], [['12345678'], ['2026'], ['11'], ['1']]); assert.equal(all('ord').length, D.rows.length); assert.equal(sum(all('tva'), Number), total(D, 'Montant TVA')); assert.equal(sum(all('ttc'), Number), total(D, 'Montant TTC')); assert.ok(all('ice').every((i) => /^\d{15}$/.test(i))); assert.ok(all('dpai').concat(all('dfac')).every((i) => /^2026-\d\d-\d\d$/.test(i)));
    assert.deepEqual([...unzip(await simplZip(d.simpl)).keys()], ['DeclarationReleveDeduction.xml']); const slip = await fileData(s, { kind: 'payslip', ...NOV }); assert.deepEqual(slip.missing, ['personCnss']); assert.ok(paper(slip).length > 9000);
  } finally { put(was && was.data); }
});
await test('l’archive garde les noms, les accents et les octets', async () => {
  const big = new Uint8Array(70000).map((_, i) => (i * 7) & 255), Z = unzip(await zip([{ name: 'reçu été.txt', data: 'é'.repeat(4000) }, { name: 'photo.jpg', data: big, raw: true }, { name: 'vide.txt', data: '' }])); assert.deepEqual([...Z.keys()], ['reçu été.txt', 'photo.jpg', 'vide.txt']); assert.equal(String(Z.get('reçu été.txt')), 'é'.repeat(4000)); assert.ok(Z.get('photo.jpg').equals(Buffer.from(big))); assert.equal(Z.get('vide.txt').length, 0);
});

/* ── dans un vrai navigateur ── */
const V = await openPreview(), nap = (ms) => new Promise((r) => setTimeout(r, ms));
/* Ce que l'écran remet : le lien qu'il touche (ordinateur, app iPhone) ou la feuille de partage (téléphone). */
const spy = (p, how) => p.evaluate((how) => { window.__out = []; const keep = async (name, blob, by) => window.__out.push({ name, by, type: blob.type, bytes: [...new Uint8Array(await blob.arrayBuffer())] }); const blobs = new Map(), mk = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { const u = mk(b); blobs.set(u, b); return u; }; HTMLAnchorElement.prototype.click = function () { if (this.download) keep(this.download, blobs.get(this.href), 'lien'); }; if (how === 'app') HTMLAnchorElement.prototype.__kiwiShareArmed = true; navigator.share = async (d) => { window.__asked = (window.__asked || 0) + 1; if (how === 'later' && window.__asked === 1) throw new DOMException('non', 'NotAllowedError'); await keep(d.files[0].name, d.files[0], 'partage'); }; }, how);
const press = async (p, sel = '.files .btn') => { await p.in((root, app, s) => { const l = [...root.querySelectorAll(s)]; l[l.length - 1].click(); }, sel); }, done = async (p, re) => { let t = ''; for (let i = 0; i < 150; i++) { t = await p.in((root) => [...root.querySelectorAll('.files .act')].map((e) => e.innerText).join(' ').replace(/[\u202f\u00a0\s]+/g, ' ')); if (re.test(t)) return t; await nap(60); } throw new Error(`« ${re} » n'arrive pas : ${t} ${p.errors}`); };
try {
  await test('un doigt sur « Excel » ou « PDF » : le fichier est enregistré, et l’écran dit ce que le papier laisse en blanc', async () => {
    const p = await V.page({ view: 'desktop' }); await spy(p); await p.run('file', { kind: 'vat', period: '2026-11' }, 'TVA'); await press(p); const t = await done(p, /Fichier enregistré/); assert.match(t, /TVA-2026-11-Cafe-Atlas\.xlsx · \d+ Ko/); assert.match(t, /Il manque l’ICE de la boutique et l’identifiant fiscal \(IF\)/);
    const [f] = await p.evaluate(() => window.__out); assert.equal(f.by, 'lien'); assert.match(f.type, /spreadsheetml/); assert.ok(unzip(Uint8Array.from(f.bytes)).has('xl/workbook.xml')); await p.in((root) => root.querySelector('.files .btn').click()); await done(p, /\.pdf · \d+ Ko/); const g = (await p.evaluate(() => window.__out))[1]; assert.equal(String.fromCharCode(...g.bytes.slice(0, 5)), '%PDF-'); assert.deepEqual(p.errors, []); await p.close();
  });
  await test('sur un téléphone : la feuille de partage ; si le téléphone veut un doigt de plus, « Envoyer » ; dans l’app iPhone, le lien', async () => {
    const p = await V.page({ lang: 'ar' }); await spy(p, 'later'); await p.run('file', { kind: 'accountant', period: '2026-11' }, 'ملف'); await press(p); await done(p, /الملف جاهز/); assert.equal((await p.evaluate(() => window.__out)).length, 0); await p.in((root) => root.querySelector('.files .undo').click()); await done(p, /تمت المشاركة/);
    const [f] = await p.evaluate(() => window.__out), Z = unzip(Uint8Array.from(f.bytes)); assert.equal(f.by, 'partage'); assert.deepEqual([...Z.keys()].map((k) => k.split('.').pop()).sort(), ['pdf', 'xlsx']); assert.deepEqual(p.errors, []); await p.close();
    const a = await V.page({}); await spy(a, 'app'); await a.run('file', { kind: 'payslip', period: '2026-11' }, 'Bulletins'); await press(a); assert.match(await done(a, /Le fichier est prêt/), /Prime d’ancienneté : la loi prévoit 5 % pour/); assert.equal((await a.evaluate(() => window.__out))[0].by, 'lien'); assert.deepEqual(a.errors, []); await a.close();
  });
  await test('le numéro CNSS et la famille se complètent sur le bulletin : gardés, et l’impôt retenu baisse', async () => {
    const who = (await atlas.team()).members[0], p = await V.page({ view: 'desktop' }); await p.run('file', { kind: 'payslip', period: '2026-11', person: who.name }, 'Bulletin'); const sub = () => p.in((root) => root.querySelector('.card.file .row small').innerText.replace(/[\u202f\u00a0]/g, ' ')), was = await sub();
    const set = (sel, v) => p.in((root, app, [s, v]) => { const e = root.querySelector('.card.file ' + s); e.value = v; e.dispatchEvent(new Event('change')); }, [sel, v]), hint = () => p.in((root) => root.querySelector('.card.file .hint').innerText); await set('input', '12'); assert.match(await hint(), /9 chiffres/); await set('input', '123 456 789'); for (let i = 0; i < 60 && !/Noté/.test(await hint()); i++) await nap(60);
    const memo = () => JSON.parse(V.L.db.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'kiwiai'").get(V.L.shops.atlas.merchant).data).people[who.id]; assert.equal(memo().cnss, '123456789'); await set('select', '3'); for (let i = 0; i < 60 && (await sub()) === was; i++) await nap(60); assert.equal(memo().family, 3); assert.equal(memo().cnss, '123456789', 'l’un n’efface pas l’autre'); assert.notEqual(await sub(), was); assert.match(await sub(), /^7 500 MAD net/); assert.deepEqual(p.errors, []); await p.close();
  });
  await test('la page des impôts : le dossier du mois, du trimestre ou de l’année ; le réseau coupé se dit', async () => {
    const p = await V.page({ start: 'tax', view: 'desktop' }); await spy(p); assert.deepEqual(await p.in((root) => [...root.querySelectorAll('.books [role=tab]')].map((b) => b.innerText)), ['Novembre', '3e trimestre', '2026']); await p.in((root) => root.querySelectorAll('.books [role=tab]')[1].click()); await press(p, '.books .files .btn'); await done(p, /Comptable-2026-T3-Cafe-Atlas\.zip/);
    await p.setOfflineMode(true); await p.in((root) => root.querySelectorAll('.books [role=tab]')[0].click()); await press(p, '.books .files .btn'); const t = await done(p, /réseau|connexion|internet|hors ligne/i); assert.ok(t); await p.close();
  });
  await test('juste après une mise en ligne : un ancien fichier du cache est redemandé, jamais utilisé', async () => {
    V.aged(1); const p = await V.page({ view: 'desktop' }); await spy(p); await p.run('file', { kind: 'sales', period: '2026-11' }, 'Ventes'); await press(p); await done(p, /Ventes-2026-11-Cafe-Atlas\.xlsx/); assert.deepEqual(p.errors, []); await p.close();
    V.aged(2); const q = await V.page({ view: 'desktop' }); await spy(q); await q.run('file', { kind: 'sales', period: '2026-11' }, 'Ventes'); await press(q); await done(q, /Le fichier n’a pas pu/); await press(q); await done(q, /Ventes-2026-11-Cafe-Atlas\.xlsx/); await q.close();
  });
} finally { await V.stop(); }
console.log(`${n} groupes, tout passe`); process.exit(0);
