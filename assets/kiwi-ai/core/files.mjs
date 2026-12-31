/* Kiwi AI · les fichiers. Un seul document sert au PDF et à Excel : ses chiffres sont ceux des fiches, pris au
 * même endroit, jamais recalculés à côté.
 *
 *   fileData(shop, { kind, from, to, person }, lang)
 *     → { kind, lang, file, title, period, shop, made, hero, figures, pairs, tables, notes, photos, missing, simpl, slips }
 *
 * Les impôts, la paie et le dossier du comptable sont en français, la langue des portails ; les listes (ventes,
 * dépenses, stock, clients : files-lists.mjs) suivent l'écran. Tout est en dirhams, arrondi au centime.
 * Un champ vide reste vide : le fichier le laisse à compléter, il n'invente rien. */
import { monthEnd, monthName, dayName, list, addMonth, quarterOf } from './period.mjs';
import { mad, Ask, roll } from './sales.mjs';
import { wages, result } from './money.mjs';
import { stock } from './items.mjs';
import { vatReturn, aeReturn, payroll, refOf, whatOf, span } from './tax.mjs';
import { profileOf } from './tax-who.mjs';
import { journal } from './journal.mjs';
import { nameOf } from './names.mjs';
import { rule } from './tax-ma.mjs';
import { everyone, payOn } from './crew.mjs';
import { col, table, ascii, clean, Up, journalTable, costTable, slug, wayTable } from './sheet.mjs';
import { LISTS } from './files-lists.mjs';

const long = (d) => dayName(d, 'fr', { year: true });

/* Qui émet le document : la fiche légale de l'établissement (Réglages › Reçu), celle des factures. */
export async function identity(shop) {
  const b = (await shop.doc('business')) || {}, l = b.legal && typeof b.legal === 'object' ? b.legal : {}, ice = String(l.ice || '').replace(/\D/g, '');
  return { name: clean(b.name || b.tradeName || shop.name), legalName: clean(l.legalName), address: [clean(l.address), clean(l.city || shop.city, 60)].filter(Boolean).join(', '), street: clean(l.address), ice: ice.length === 15 ? ice : '', if: clean(l.fiscal ?? l.if ?? l.ifNum, 20), rc: clean(l.rc, 40), patente: clean(l.patente, 40), cnss: clean(l.cnss, 20), phone: clean(l.phone, 40) };
}

/* Ce qu'un comptable vérifierait, dit en une ligne. Les mêmes contrôles que sur la fiche. */
const SAY = {
  rate: () => 'Le taux de TVA de la boutique n’est pas connu : ce montant n’est pas utilisable.', finished: (c) => `La période court encore, jusqu’au ${long(c.day)}.`, since: (c) => `Kiwi n’a que les ventes depuis le ${long(c.day)} : ajoutez celles d’avant.`,
  days: (c) => `Aucune vente enregistrée : ${c.days.map((d) => dayName(d, 'fr', { week: false })).join(', ')}${c.n > c.days.length ? '…' : ''}. À vérifier.`, bills: (c) => `${c.refused} facture${c.refused > 1 ? 's ne sont pas comptées' : ' n’est pas comptée'} : voir le tableau.`, credit: () => 'Le crédit de TVA de la dernière déclaration n’est pas connu.',
  moved: (c) => `Déposé : ${money(c.was)}${c.wasCredit ? ' de crédit' : ''}. Avec les chiffres d’aujourd’hui : ${money(c.now)}${c.credit ? ' de crédit' : ''}. Une vente ou une facture a changé depuis.`,
  ice: (c) => `ICE à revoir, un chiffre semble faux : ${c.names.join(', ')}.`,
  cap: (c) => `Le chiffre d’affaires dépasse le plafond de ${c.cap.toLocaleString('fr-FR')} MAD.`, nopay: (c) => `Aucun salaire noté pour ${c.names.join(', ')}.`, nohours: (c) => `Aucune heure pointée pour ${c.names.join(', ')}.`,
};
const warnings = (checks) => (checks || []).filter((c) => !c.ok && SAY[c.id]).map((c) => SAY[c.id](c));
const ROUNDED = 'La base et la TVA déclarées sont arrondies comme la loi le demande (art. 167 du CGI) : elles peuvent dépasser de quelques dirhams le total des ventes.';
const FILES_ALONE = 'Montants préparés par Kiwi à partir de la caisse et des factures saisies. Vous les vérifiez, vous déposez et vous payez.';

/* ── la TVA ── */
/* L'ordre et les titres de l'annexe officielle (relevé des déductions, ADC082B-24I). Kiwi n'a pas l'IF des fournisseurs. */
const DEDUCTIONS = [col.n('N° d’ordre'), col.c('N° facture', 13), col.d('Date facture'), col.t('Fournisseur', 24), { ...col.c('IF fournisseur', 13), paper: false }, col.c('ICE', 17), col.t('Désignation', 26), col.m('Montant hors taxe'), col.p('Taux'), col.m('Montant TVA'), { ...col.p('Prorata'), paper: false }, { ...col.m('TVA après prorata'), paper: false }, { ...col.m('Amende 15 %'), paper: false }, col.m('Montant TTC'), col.t('Mode de paiement', 12), col.d('Date de paiement')];
const deductions = (bills) => table('deductions', 'Relevé des déductions', DEDUCTIONS, bills.map((b, i) => [i + 1, b.ref, b.date, b.supplier, '', String(b.ice || '').replace(/\s/g, ''), b.label, mad(b.htCents), b.rate / 100, mad(b.vatCents), 100, mad(b.afterCents), 0, mad(b.ttcCents), nameOf('pay', b.method || '?', 'fr'), b.paidOn]), { wide: true });
const refusedTable = (refused) => table('refused', 'Factures non comptées', [col.d('Date'), col.t('Fournisseur', 24), col.c('N° facture', 13), col.t('Pourquoi', 44), col.m('Montant TTC'), col.m('TVA perdue')], refused.map((b) => [b.date, b.supplier, b.ref, Up(b.why.map((w) => nameOf('refused', w, 'fr')).join(', ')) + (b.fix ? '. Peut encore être réparée' : ''), mad(b.ttcCents), mad(b.vatCents)]));
const boxes = (lines) => table('form', 'Déclaration', [col.c('Ligne', 8), col.t('Intitulé', 46), col.m('Base hors taxe', false), col.m('TVA', false)], lines.map((l) => [l.code, nameOf('tva', l.code, 'fr'), l.baseCents != null ? mad(l.baseCents) : null, l.taxCents != null ? mad(l.taxCents) : null]), { note: 'Dans l’ordre du formulaire ADC080B-26I, sur SIMPL-TVA.', strong: ['130', '190', '200', '201'] });
/* De quoi écrire le fichier que SIMPL-TVA importe pour le relevé des déductions (files/simpl.mjs). */
const MODE = { cash: 1, cheque: 2, transfer: 4, card: 7, tap: 7 };
const simplOf = (me, from, to, bills) => (me.if && bills.length ? { if: me.if, year: +to.slice(0, 4), period: from.slice(0, 7) === to.slice(0, 7) ? +to.slice(5, 7) : quarterOf(to)[1], regime: from.slice(0, 7) === to.slice(0, 7) ? 1 : 2, rows: bills.map((b, i) => ({ ord: i + 1, num: b.ref, des: b.label, ht: mad(b.htCents), vat: mad(b.vatCents), ttc: mad(b.ttcCents), name: b.supplier, ice: String(b.ice || '').replace(/\s/g, ''), rate: b.rate / 100, mode: MODE[b.method] || 7, paid: b.paidOn, date: b.date })) } : null);
async function vat(shop, a, me) {
  const r = await vatReturn(shop, { period: a.from + '..' + a.to }, 'fr'), c = r.card, R = r.full; if (!R) throw new Ask('no-vat-here'); const credit = c.credit > 0;
  return {
    title: 'Déclaration de TVA', period: Up(c.title), file: 'TVA-' + c.id.slice(4),
    hero: credit ? { label: 'Crédit de TVA à reporter', value: c.credit, note: `Rien à payer. À déposer avant le ${long(c.date)}` } : { label: 'TVA à payer', value: c.due, note: `À déposer et à payer avant le ${long(c.date)}` },
    figures: [['TVA sur les ventes', c.out], ['TVA à déduire sur les factures', -c.in], ...(c.carried ? [['Crédit de la période d’avant', -c.carried]] : []), [credit ? 'Crédit à reporter' : 'TVA à payer, arrondie au dirham', credit ? c.credit : c.due, 'total']],
    tables: [boxes(R.lines), ...(R.bills.length ? [deductions(R.bills)] : []), ...(R.refused.length ? [refusedTable(R.refused)] : [])], alerts: warnings(c.checks), notes: [...(c.older ? [`Dont ${c.older.n} facture${c.older.n > 1 ? 's' : ''} d’un mois déjà déposé, entrée${c.older.n > 1 ? 's' : ''} après son dépôt : ${money(c.older.vat)} de TVA (art. 101-3° du CGI, un an pour déduire).`] : []), ...(c.pastVat > 0 ? [`À compléter dans les mois déjà déposés : ${money(c.pastVat)} de TVA encore à récupérer.`] : []), ROUNDED, FILES_ALONE], missing: ['ice', 'if'], simpl: simplOf(me, c.from, c.to, R.bills),
  };
}

/* ── l'auto-entrepreneur ── */
async function ae(shop, a) {
  const c = (await aeReturn(shop, { period: a.to }, 'fr')).card; if (c.type !== 'ae') throw new Ask('no-ae-here'); const D = await journal(shop, c.from, c.to), rows = byMonth(D);
  return {
    title: 'Déclaration d’auto-entrepreneur', period: Up(c.title), file: 'Auto-entrepreneur-' + c.id.slice(3), hero: { label: 'À payer', value: c.due, note: `À déclarer et à payer avant le ${long(c.date)}` },
    figures: [['Chiffre d’affaires encaissé', c.turnover, 'base'], [`Impôt, ${String(c.rate).replace('.', ',')} % du chiffre d’affaires`, c.tax], ['Couverture santé', c.duty], ['À payer', c.due, 'total']],
    tables: [table('months', 'Encaissements, mois par mois', [col.t('Mois', 20), col.n('Tickets', true), col.m('Ventes'), col.m('Remboursements'), col.m('Encaissé')], rows.map((m) => [Up(monthName(m.month)), m.n, mad(m.pos), mad(m.neg), mad(m.net)]))],
    alerts: warnings(c.checks), notes: [`Depuis le 1er janvier : ${money(c.year)} encaissés, sur un plafond de ${money(c.cap)}.`, 'Couverture santé : lue dans la tranche de l’année, à confirmer sur le portail.', FILES_ALONE], missing: ['if'],
  };
}
const money = (v) => v.toLocaleString('fr-FR', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }).replace(/\u202f/g, '\u00a0') + ' MAD';
const byMonth = (D) => [...roll(D, (d) => d.day.slice(0, 7))].map(([month, t]) => ({ month, n: t.n, pos: t.pos, neg: t.neg, net: t.pos - t.neg }));

/* ── la paie ── */
const PAY = [col.t('Nom', 24), col.t('Poste', 16), col.n('Jours payés'), col.m('Brut'), col.m('CNSS'), col.m('AMO'), { ...col.m('Frais professionnels'), paper: false }, col.m('Net imposable'), col.m('Impôt retenu'), col.m('Net à payer'), { ...col.m('CNSS employeur'), paper: false }, { ...col.m('Allocations familiales'), paper: false }, { ...col.m('AMO employeur'), paper: false }, { ...col.m('Formation'), paper: false }, col.m('Part employeur'), col.m('À verser à la CNSS'), col.m('Coût total')];
/* Vingt-six jours ouvrables pour un mois entier ; un contrat entamé, sa part. */
const WORK_DAYS = 26, paidDays = (r) => (r.days ? Math.round(WORK_DAYS * r.days / r.of) : WORK_DAYS);
const payRow = (r) => [r.name, r.job, paidDays(r), mad(r.grossCents), mad(r.cnssCents), mad(r.amoCents), mad(r.costsCents), mad(r.taxableCents), mad(r.irCents), mad(r.netCents), mad(r.employer.cnss), mad(r.employer.famille), mad(r.employer.amo), mad(r.employer.formation), mad(r.employerCents), mad(r.toCnssCents), mad(r.totalCostCents)];
const payTable = (rows, title = 'Salariés') => table('staff', title, PAY, rows.map(payRow), { wide: true });
async function paySheet(shop, a) {
  const m = a.to.slice(0, 7), c = (await payroll(shop, { period: m }, 'fr')).card, w = await wages(shop, m), kind = w.kind === 'net' ? 'nets' : 'bruts';
  return {
    title: 'Paie du mois', period: Up(c.title), file: 'Paie-' + m, hero: { label: 'À verser à la CNSS', value: c.hero, note: `Avant le ${long(c.date)}` },
    figures: [['Retenu sur les salaires', c.employee], ['Part de l’employeur', c.employer], ['À verser à la CNSS', c.hero, 'total'], ...(c.ir ? [[`Impôt retenu, à verser avant le ${long(c.irDate)}`, c.ir, 'base']] : []), ['Net versé à l’équipe', mad(w.netCents), 'base'], ['Coût total pour la boutique', mad(w.costCents), 'base']],
    tables: [payTable(w.rows)], alerts: warnings(c.checks), notes: [`Les salaires saisis dans Équipe sont comptés comme des salaires ${kind}. Les primes et les heures supplémentaires non saisies n’y sont pas.`, FILES_ALONE], missing: ['cnss'],
  };
}

/* ── le bulletin de paie : les douze mentions de l'arrêté 346-05 (art. 370 du Code du travail) ── */
const AGE = [[25, 25], [20, 20], [12, 15], [5, 10], [2, 5]];   // prime d'ancienneté, art. 350 : [années, %]
/* Une personne, ou toute l'équipe : un seul PDF, une feuille chacun. */
async function slip(shop, a, me) {
  const m = a.to.slice(0, 7), T = await shop.team(), R = (await wages(shop, m)).rows, people = (await shop.memo()).people || {}, all = everyone(T).map((x) => payOn(x, m)), who = a.person ? all.find((x) => x.id === a.person) : null;
  if (a.person) { if (!who) throw new Ask('person-unknown'); const r = R.find((x) => x.id === who.id); if (!r) throw new Ask('no-salary-entered', { person: who.name }); return oneSlip(shop, m, me, who, r, people[who.id] || {}); }
  const slips = R.map((r) => oneSlip(shop, m, me, all.find((x) => x.id === r.id), r, people[r.id] || {})); if (!slips.length) throw new Ask('no-salaries-entered');
  return { title: 'Bulletins de paie', period: Up(monthName(m)), file: 'Bulletins-' + m, slips, missing: [...new Set(slips.flatMap((s) => s.missing))] };
}
function oneSlip(shop, m, me, who, r, more) {
  const day = monthEnd(m), share_ = r.days ? r.days / r.of : 1, hourly = !(who.pay > 0), hours = hourly ? r.hours : Math.round(who.week * 52 / 12 * share_), days = hourly ? r.worked : paidDays(r), capped = Math.min(r.grossCents, rule('cnss.plafond', day).value), pc = (id) => rule(id, day).value / 100;
  const years = who.from ? Math.floor((Date.parse(day) - Date.parse(who.from)) / (365.25 * 864e5)) : 0, bonus = (AGE.find(([y]) => years >= y) || [0, 0])[1], first = m + '-01' < (who.from || '') ? who.from : m + '-01', last = who.until && who.until < day ? who.until : day;
  return {
    title: 'Bulletin de paie', period: Up(monthName(m)), file: ['Bulletin', m, ascii(who.name)].join('-'), hero: { label: 'Net à payer', value: mad(r.netCents), note: who.name },
    pairs: [
      ['Employeur', [['Raison sociale', me.legalName || me.name], ['Adresse', me.address], ['Affiliation CNSS', me.cnss], ...(me.ice ? [['ICE', me.ice]] : [])]],
      ['Salarié', [['Nom', who.name], ['Immatriculation CNSS', clean(more.cnss, 20)], ['Emploi', who.job], ['Date d’embauche', who.from ? long(who.from).replace(/^\S+ /, '') : '']]],
      ['Période', [['Du', long(first).replace(/^\S+ /, '')], ['Au', long(last).replace(/^\S+ /, '')], ['Jours payés', String(days)], ['Heures payées', String(hours).replace('.', ',')]]],
    ],
    figures: [], tables: [table('slip', 'Détail', [col.t('Rubrique', 40), col.m('Base', false), col.p('Taux'), col.m('Gain'), col.m('Retenue')], [
      [hourly ? 'Salaire, heures pointées' : 'Salaire brut du mois', null, null, mad(r.grossCents), null], ['CNSS', mad(capped), pc('cnss.salarie'), null, mad(r.cnssCents)], ['AMO, assurance maladie', mad(r.grossCents), pc('amo.salarie'), null, mad(r.amoCents)],
      [`Impôt sur le revenu${r.dependents ? `, ${r.dependents} personne${r.dependents > 1 ? 's' : ''} à charge` : ''}`, mad(r.taxableCents), null, null, mad(r.irCents)],
    ])],
    signed: { made: long(shop.today).replace(/^\S+ /, ''), left: 'Date de délivrance', right: 'Signature et cachet de l’employeur' }, small: `Part de l’employeur, en plus du brut : ${money(mad(r.employerCents))}. Base de l’impôt : brut, moins les cotisations et les frais professionnels.`,
    /* La prime d'ancienneté que la loi prévoit : Kiwi ne sait pas si le salaire saisi la contient, l'écran le demande. */
    bonus: bonus ? { name: who.first || who.name, pct: bonus } : null, missing: ['street', 'cnss', ...(more.cnss ? [] : ['personCnss'])], people: [{ id: who.id, name: who.name, cnss: clean(more.cnss, 20), family: r.dependents }],
  };
}

/* ── le dossier du comptable : tout ce qu'il redemande chaque mois ── */
/* Un an de factures photographiées pèse trop pour un seul envoi : les dernières d'abord. */
const PHOTOS = 200;
async function dossier(shop, a, me) {
  const { from } = a, to = a.to > shop.today ? shop.today : a.to, P = await profileOf(shop), D = await journal(shop, from, to), R = await result(shop, from, to), spent = await shop.spent(from, to), ice = new Map((await shop.suppliers()).map((s) => [clean(s.name).toLowerCase(), s.ice || '']));
  const months = [...new Set(list(from, to).map((d) => d.slice(0, 7)))], many = months.length > 2, K = costTable(spent, 'fr', { ice, refOf, whatOf, photos: true }), W = []; for (const m of months) { const w = await wages(shop, m); if (w.rows.length) W.push({ m, w }); }
  /* Un mois sans déclaration possible n'arrête pas le dossier : il le dit. */
  const missed = new Set(), soft = (job) => job.catch((e) => { if (!(e instanceof Ask)) throw e; missed.add(e.code); return null; });
  const alerts = a.to > shop.today ? [`La période court encore, jusqu’au ${long(a.to)} : les charges et la paie du mois en cours comptent pour les jours passés.`] : [], tables = [], rates = P.takesVat, single = from.slice(8) === '01' && a.to === monthEnd(from) || !many; let simpl = null, due = null;
  if (many) tables.push(journalTable(D, 'fr', { months: true, vat: rates, title: 'Ventes, mois par mois', id: 'months' })); tables.push(journalTable(D, 'fr', { vat: rates, ...(many ? { only: 'xlsx' } : {}) }));
  if (rates) {
    /* Un mois ou un trimestre : la déclaration entière. Une période plus longue : une ligne par déclaration. */
    const seen = [], q = P.vat === 'quarter'; for (const m of months) { const r = await soft(vatReturn(shop, { period: m }, 'fr')); if (!r || !r.full || seen.some((s) => s.card.id === r.card.id)) continue; seen.push(r); }
    if (seen.length === 1 || (single && !q && seen.length)) { const r = seen[seen.length - 1], F = r.full; due = r.card; tables.push(boxes(F.lines)); if (F.bills.length) tables.push(deductions(F.bills)); if (F.refused.length) tables.push(refusedTable(F.refused)); simpl = simplOf(me, r.card.from, r.card.to, F.bills); alerts.push(...warnings(r.card.checks.filter((c) => c.id !== 'finished'))); }
    else if (seen.length) { tables.push(table('vat', 'TVA, période par période', [col.t('Période', 20), col.m('TVA sur les ventes'), col.m('TVA à déduire'), col.m('Crédit reçu', false), col.m('À payer'), col.m('Crédit à reporter', false), col.d('À payer avant le'), col.t('Déposée', 12)], seen.map(({ card: c }) => [Up(c.title), c.out, c.in, c.carried, c.due, c.credit, c.date, c.filed ? 'Oui' : '']))); const all = seen.flatMap((s) => s.full.bills), no = seen.flatMap((s) => s.full.refused); if (all.length) tables.push(deductions(all)); if (no.length) tables.push(refusedTable(no)); }
  }
  if (P.regime === 'ae' && months.length <= 3) { const c = ((await soft(aeReturn(shop, { period: a.to }, 'fr'))) || {}).card; if (c && c.type === 'ae' && c.from >= from && c.to <= a.to) { due = c; alerts.push(...warnings(c.checks.filter((k) => k.id !== 'finished'))); } }
  if (missed.has('before-rules')) alerts.push('Les déclarations d’avant 2026 ne sont pas calculées : Kiwi connaît les règles d’impôt à partir de janvier 2026.'); if (missed.has('before-first-sale')) alerts.push('Les mois d’avant votre première vente dans Kiwi n’ont pas de déclaration ici.');
  tables.push(K.table);
  if (W.length === 1) tables.push(payTable(W[0].w.rows, 'Paie')); else if (W.length) tables.push(table('staff', 'Paie, mois par mois', [col.t('Mois', 18), ...PAY], W.flatMap(({ m, w }) => w.rows.map((r) => [Up(monthName(m)), ...payRow(r)])), { wide: true }));
  const fixed = R.other.filter((x) => x.cents > 0); if (fixed.length) tables.push(table('fixed', 'Charges de la période', [col.t('Charge', 34), col.m('Montant')], fixed.map((x) => [nameOf('cat', x.cat, 'fr'), mad(x.cents)])));
  const debts = await shop.debtors(); if (debts.length) tables.push(table('debts', `Ce que les clients doivent, au ${dayName(shop.today, 'fr', { week: false, year: true })}`, [col.t('Client', 28), col.d('Depuis'), col.m('Montant')], debts.slice(0, 300).map((x) => [x.name || 'Sans nom', x.since || '', mad(x.owedCents)])));
  let /** @type {any} */ shelf = null; try { shelf = (await stock(shop, { what: 'value' }, 'fr')).facts; } catch (_) { /* aucun stock saisi */ }
  const ways = wayTable(D, 'fr'); if (ways) tables.splice(1, 0, ways);
  if (R.known < 0.95 && R.ttc) alerts.push(`Le coût d’achat n’est connu que pour ${Math.round(R.known * 100)} % des ventes : le reste est estimé.`); if (K.photos.length > PHOTOS) alerts.push(`${K.photos.length} photos de factures : seules les ${PHOTOS} dernières sont jointes.`);
  /* Les ventes hors taxe viennent du journal, jour par jour : le résumé et le tableau tombent sur le même total. */
  const staff = R.staff + R.extra, /** @type {any} */ days = tables.find((x) => x.id === 'days'), cut = (head) => days.rows.reduce((t, r) => t + Math.round(days.columns.reduce((x, c, i) => x + (c.label.startsWith(head) ? r[i] : 0), 0) * 100), 0), inside = rates ? cut('TVA') : 0, ht = R.ttc - inside, stockAt = shelf && (shelf.stock_value_at_cost ?? shelf.stock_value);
  return {
    title: 'Dossier du comptable', period: Up(span({ from, to: a.to }, shop, 'fr')), file: 'Comptable-' + slug(from, a.to), hero: { label: 'Ventes encaissées, remboursements déduits', value: mad(R.ttc), note: due ? (due.credit ? `Crédit de TVA : ${money(due.credit)}` : `${due.type === 'ae' ? 'Auto-entrepreneur' : 'TVA à payer'} : ${money(due.due)}, avant le ${long(due.date)}`) : '' },
    figures: [...(rates ? [['Ventes TTC', mad(R.ttc), 'base'], ['TVA dans les ventes', -mad(inside)]] : []), [rates ? 'Ventes hors taxe' : 'Ventes', mad(ht), 'base'], ['Marchandise vendue, au prix d’achat', -mad(R.cogs)], ...R.fees.list.map((x) => [nameOf('cat', x.cat, 'fr'), -mad(x.cents)]), ['Équipe, charges comprises', -mad(staff)], ['Autres charges', -mad(R.total - staff)], ['Résultat estimé, avant impôt', mad(ht - R.cogs - R.fees.total - R.total), 'total'], ...(stockAt != null ? [['Stock aujourd’hui, au prix d’achat', stockAt, 'base']] : [])],
    tables, alerts, notes: ['Journées de caisse, de 5 h à 5 h. Le résultat est une estimation de gestion, pas un bilan.', ...(rates ? [ROUNDED] : []), FILES_ALONE], photos: K.photos.slice(-PHOTOS), simpl, missing: rates ? ['ice', 'if'] : [],
  };
}

/* ── la porte ── */
const FRENCH = { vat, auto_entrepreneur: ae, payroll: paySheet, payslip: slip, accountant: dossier }, DAY = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/;
export async function fileData(shop, a = {}, lang = 'fr') {
  const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null), kind = String(a.kind || ''), fr = own(FRENCH, kind), make = fr || own(LISTS, kind); if (!make) throw new Ask('no-file');
  /* Une période demandée en dates, sinon le mois dernier ; jamais à l'envers. */
  const last = addMonth(shop.today.slice(0, 7), -1), ok = DAY.test(a.from) && DAY.test(a.to) && a.from <= a.to, p = { from: ok ? a.from : last + '-01', to: ok ? a.to : monthEnd(last), person: String(a.person || '').slice(0, 80) };
  const me = await identity(shop), L = fr ? 'fr' : lang === 'dj' ? 'ar' : lang === 'az' ? 'fr' : ['fr', 'en', 'ar'].includes(lang) ? lang : 'fr', d = await make(shop, p, fr ? me : L);
  const whole = (x) => ({ figures: [], tables: [], notes: [], alerts: [], photos: [], ...x, kind, lang: L, made: shop.today, shop: me, file: [x.file, ascii(me.name) || ascii(shop.merchant)].filter(Boolean).join('-'), missing: (x.missing || []).filter((k) => k === 'personCnss' || !me[k]) });
  return { ...whole(d), ...(d.slips ? { slips: d.slips.map(whole) } : {}) };
}
