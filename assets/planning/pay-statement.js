/* Internal payroll documents reuse the selected period and the payroll view's
 * calculator. Advances and statements live on the server (/api/pay-statements,
 * ruling 5 of 4 Nov 2026): advances are stored per staff member and period, and
 * printing issues a numbered, immutable statement (RP-YYYY-NNNN). A reprint shows
 * the stored number and amounts; changed amounts issue a correction that names
 * the statement it replaces. An advance above the gross is refused before
 * issuing. The device copy of the advances is only a cache for when the server
 * is unreachable: nothing can be issued or printed then. No tax, contribution
 * or payment is posted here. */
import { createArchive, requestIdFor, rowFromStatement } from './pay-statement-archive.js?v=8';
const COPY = {
  fr: { incomplete:'Liste incomplète : la période compte plus de relevés que ce qui a pu être lu. Vérifiez l’historique avant de réémettre.', partial:'Relevés émis : {done}. Pas encore émis : {pending}. Relancez l’impression : les relevés déjà émis ne sont pas refaits.', tillNote:'Avances données à la caisse : {a} MAD · {n}', times:n=>n + ' fois', tillUse:'Déduire ce montant', tillLines:n=>n === 1 ? 'Voir la ligne de la caisse' : `Voir les ${n} lignes de la caisse`, tillGap:'Écart avec la caisse : {d} MAD', batchTitle:'Impression interrompue', batchDone:'émis', batchPending:'pas encore émis', batchRetry:'Relancer les manquants', batchHide:'Masquer', title:'Relevé de paie', notice:'Relevé de paie · document interne, ne remplace pas le bulletin de paie officiel', accountant:'CNSS, AMO et IR : à établir par le comptable. Net avant ces retenues.', period:'Période', hours:'Heures réalisées', rate:'Taux horaire', base:'Salaire de base proratisé', gross:'Brut calculé', advances:'Avances', net:'Net à payer avant retenues', input:'Avances déjà versées, à déduire (MAD)', span:'Du {a} au {b}', print:'Imprimer / PDF', close:'Fermer', missing:'Taux non renseigné', unavailable:'Les données de paie ne sont pas disponibles.', all:'Tous les salariés', ref:'Référence', ice:'ICE employeur', tooHigh:'Les avances de {} dépassent le brut calculé : corrigez avant d\'imprimer.', issued:'Relevés déjà émis pour cette période', reprint:'Réimprimer', replaces:'Remplace le relevé', corrected:'corrigé par', save:'Enregistrer les avances', saved:'Avances enregistrées.', noServer:'Le serveur ne répond pas : rien n\'est émis ni imprimé. Réessayez.', uncertain:'Réponse du serveur illisible : vérifiez la liste des relevés émis avant de réessayer.', refused:'Relevé refusé par le serveur ({}).', cached:'Avances affichées depuis cet appareil, le serveur ne répond pas.', commission:'Commission sur ventes', commissionsOff:'Les commissions de la période ne se lisent pas : rien n’est émis. Réessayez.', sign:'Reçu par le salarié le ....................   Signature :', histOpen:'Historique et récapitulatif de l’année', histTitle:'Récapitulatif des relevés de paie', histYear:'Année', histPerson:'Salarié', histNone:'Aucun relevé émis cette année.', histTotal:'Total', histCount:'relevés', histPrint:'Imprimer le récapitulatif', histLoading:'Lecture de l’historique…', histIncomplete:'Historique incomplet : l’archive compte plus de relevés que ce qui a été lu. Les totaux peuvent être en dessous de la réalité.', histMore:'Lire la suite de l’historique', histNote:'Relevés en vigueur uniquement : un relevé corrigé compte une fois. Document interne, ne remplace pas les déclarations CNSS et IR.' },
  en: { incomplete:'Incomplete list: this period has more statements than could be read. Check the history before issuing again.', partial:'Statements issued: {done}. Not issued yet: {pending}. Print again: statements already issued are not redone.', tillNote:'Advances given at the till: {a} MAD · {n}', times:n=>n === 1 ? 'once' : n === 2 ? 'twice' : n + ' times', tillUse:'Deduct this amount', tillLines:n=>n === 1 ? 'See the till line' : `See the ${n} till lines`, tillGap:'Gap with the till: {d} MAD', batchTitle:'Printing interrupted', batchDone:'issued', batchPending:'not issued yet', batchRetry:'Retry the missing ones', batchHide:'Hide', title:'Pay statement', notice:'Pay statement · internal document, does not replace the official payslip', accountant:'CNSS, AMO and IR: to be prepared by the accountant. Net before these deductions.', period:'Period', hours:'Hours worked', rate:'Hourly rate', base:'Prorated base salary', gross:'Calculated gross', advances:'Advances', net:'Net to pay before deductions', input:'Advances already paid, to deduct (MAD)', span:'{a} to {b}', print:'Print / PDF', close:'Close', missing:'Rate not entered', unavailable:'Payroll data is unavailable.', all:'All employees', ref:'Reference', ice:'Employer ICE', tooHigh:'Advances for {} exceed the calculated gross: correct them before printing.', issued:'Statements already issued for this period', reprint:'Reprint', replaces:'Replaces statement', corrected:'corrected by', save:'Save advances', saved:'Advances saved.', noServer:'The server is not responding: nothing is issued or printed. Try again.', uncertain:'The server reply was unreadable: check the list of issued statements before trying again.', refused:'Statement refused by the server ({}).', cached:'Advances shown from this device, the server is not responding.', commission:'Sales commission', commissionsOff:'This period’s commissions could not be read: nothing is issued. Try again.', sign:'Received by the employee on ....................   Signature:', histOpen:'History and yearly summary', histTitle:'Pay statements summary', histYear:'Year', histPerson:'Employee', histNone:'No statement issued this year.', histTotal:'Total', histCount:'statements', histPrint:'Print the summary', histLoading:'Reading the history…', histIncomplete:'Incomplete history: the archive holds more statements than were read. The totals may be lower than the real ones.', histMore:'Read more of the history', histNote:'Statements in force only: a corrected statement counts once. Internal document, does not replace the CNSS and IR returns.' },
  ar: { incomplete:'قائمة غير كاملة: في هذه الفترة كشوف أكثر مما أمكن قراءته. راجع السجل قبل إعادة الإصدار.', partial:'الكشوف الصادرة: {done}. لم تصدر بعد: {pending}. أعد الطباعة: الكشوف الصادرة لا تُعاد.', tillNote:'تسبيقات من الصندوق: {a} درهم · {n}', times:n=>n === 1 ? 'مرة واحدة' : n === 2 ? 'مرتان' : n <= 10 ? n + ' مرات' : n + ' مرة', tillUse:'اخصم هذا المبلغ', tillLines:n=>n === 1 ? 'عرض عملية الصندوق' : n === 2 ? 'عرض عمليتي الصندوق' : n <= 10 ? `عرض ${n} عمليات من الصندوق` : `عرض ${n} عملية من الصندوق`, tillGap:'الفرق مع الصندوق: {d} درهم', batchTitle:'توقفت الطباعة', batchDone:'صدر', batchPending:'لم يصدر بعد', batchRetry:'أعد إصدار الباقي', batchHide:'إخفاء', title:'كشف الأجر', notice:'كشف الأجر · وثيقة داخلية لا تعوض بيان الأجر الرسمي', accountant:'CNSS وAMO وIR: يعدها المحاسب. الصافي قبل هذه الاقتطاعات.', period:'الفترة', hours:'ساعات العمل الفعلية', rate:'أجر الساعة', base:'الأجر الأساسي النسبي', gross:'الإجمالي المحسوب', advances:'التسبيقات', net:'الصافي للدفع قبل الاقتطاعات', input:'تسبيقات دُفعت، تُخصم من الأجر (درهم)', span:'من {a} إلى {b}', print:'طباعة / PDF', close:'إغلاق', missing:'أجر الساعة غير محدد', unavailable:'بيانات الأجور غير متاحة.', all:'جميع الموظفين', ref:'المرجع', ice:'ICE المشغل', tooHigh:'تسبيقات {} تتجاوز الإجمالي المحسوب: صححها قبل الطباعة.', issued:'الكشوف الصادرة لهذه الفترة', reprint:'إعادة الطباعة', replaces:'يحل محل الكشف', corrected:'صُحح بواسطة', save:'حفظ التسبيقات', saved:'تم حفظ التسبيقات.', noServer:'الخادم لا يستجيب: لم يصدر أو يطبع شيء. حاول مرة أخرى.', uncertain:'رد الخادم غير مقروء: تحقق من قائمة الكشوف الصادرة قبل المحاولة مجددا.', refused:'رفض الخادم الكشف ({}).', cached:'التسبيقات معروضة من هذا الجهاز، الخادم لا يستجيب.', commission:'عمولة المبيعات', commissionsOff:'تعذرت قراءة عمولات هذه الفترة: لم يصدر شيء. حاول مرة أخرى.', sign:'توصل به الأجير في ....................   التوقيع:', histOpen:'السجل والحصيلة السنوية', histTitle:'حصيلة كشوف الأجر', histYear:'السنة', histPerson:'الأجير', histNone:'لا كشف صادر هذه السنة.', histTotal:'المجموع', histCount:'كشوف', histPrint:'طباعة الحصيلة', histLoading:'قراءة السجل…', histIncomplete:'سجل غير كامل: في الأرشيف كشوف أكثر مما تمت قراءته. قد تكون المجاميع أقل من الحقيقة.', histMore:'قراءة المزيد من السجل', histNote:'الكشوف السارية فقط: الكشف المصحح يحسب مرة واحدة. وثيقة داخلية لا تعوض تصاريح CNSS وIR.' }
};
const copy = core => COPY[core?.trLang()] || COPY.fr;
const tillDay = (lang, at) => new Date(+at).toLocaleDateString(lang === 'en' ? 'en-GB' : lang === 'ar' ? 'ar-MA-u-nu-latn' : 'fr-FR', { day: 'numeric', month: 'short' });

/* « Du 21 décembre au 27 décembre 2026 » : la période telle qu'on la dit, à l'écran comme sur le papier. */
const periodText = (core, from, to) => {
  const lang = core.trLang(), day = (iso, year) => new Date(iso + 'T00:00:00Z').toLocaleDateString(lang === 'en' ? 'en-GB' : lang === 'ar' ? 'ar-MA-u-nu-latn' : 'fr-FR', { day:'numeric', month:'long', timeZone:'UTC', ...(year ? { year:'numeric' } : {}) }).replace(/^1 /, lang === 'fr' || !lang ? '1er ' : '1 ');
  return copy(core).span.replace('{a}', day(from, String(from).slice(0, 4) !== String(to).slice(0, 4))).replace('{b}', day(to, true));
};

const advanceKey = (core, venue, period) => 'kiwiPayAdvances:' + core.teamKey(venue) + ':' + String(period.days[0]);
export function savedAdvances(core, venue, period, storage = globalThis.localStorage) {
  try {
    const parsed = JSON.parse(storage.getItem(advanceKey(core, venue, period)) || '{}');
    const clean = {};
    for (const [id, cents] of Object.entries(parsed || {})) if (Number.isSafeInteger(cents) && cents > 0) clean[id] = cents;
    return clean;
  } catch (_) { return {}; }
}
export function saveAdvances(core, venue, period, advances, storage = globalThis.localStorage) {
  try { storage.setItem(advanceKey(core, venue, period), JSON.stringify(advances)); return true; } catch (_) { return false; }
}

/* The server value wins, zero included: an advance reset to nothing must leave
 * the device copy too, or the old amount comes back during a later outage. */
export function mergeAdvances(cache, fresh) {
  const out = { ...cache };
  for (const [id, cents] of Object.entries(fresh || {})) { if (cents > 0) out[id] = cents; else delete out[id]; }
  return out;
}

/* `commissions` : la commission de la période par salarié, en centimes (Équipe ›
 * Commissions, /api/commissions). Elle entre dans le brut ; un remboursement
 * au-delà des ventes ne la rend jamais négative. */
export function statementRows(core, venue, period, members, advances = {}, commissions = {}) {
  const key = core.teamKey(venue), end = period.days.at(-1);
  return members.map(member => {
    const f = core.payrollFigures([member], key, period);
    const pay = core.payAt(member, (member.lastDay && member.lastDay < end ? member.lastDay : end).slice(0, 7));   // le taux de CETTE période, pas celui d'aujourd'hui
    const raw = commissions[member.id], commission = Number.isSafeInteger(raw) && raw > 0 ? raw : 0;
    const base = core.payCents(f.baseDue), gross = base + core.payCents(f.variablePay) + commission;
    const advance = advances[member.id] || 0;
    if (!Number.isSafeInteger(advance) || advance < 0) throw new Error('invalid-advance');
    const rated = f.rated || f.salaried || (commission > 0 ? 1 : f.rated);
    if (rated && advance > gross) throw Object.assign(new Error('advance-exceeds-gross'), { memberId:member.id, memberName:core.memberFullName(member) });
    return { id:member.id, name:core.memberFullName(member), hours:f.totalHours,
      ref:'RP-' + String(period.days[0]).replace(/\D/g, '') + '-' + String(member.id).replace(/[^A-Za-z0-9]/g, '').slice(0, 24),
      rate: +pay.hourlyRate > 0 ? core.payCents(pay.hourlyRate) : null,
      base, commission, gross, advance, net:gross - advance, rated };
  });
}

export function statementHtml(core, venue, period, rows) {
  const c = copy(core), esc = core.esc, lang = core.trLang();
  const money = n => esc(core.fmtPay(n / 100)) + (lang === 'ar' ? ' درهم' : ' MAD');
  const ice = /\d/.test(String(venue.ice || '')) ? String(venue.ice) : '';
  const field = (label, value) => `<tr><th>${esc(label)}</th><td>${value}</td></tr>`;
  return `<!doctype html><html lang="${esc(lang)}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><meta charset="utf-8"><title>${esc(c.title)}</title><link rel="stylesheet" href="/assets/tokens.css"><link rel="stylesheet" href="/assets/fonts/legacy-faces.css?v=5"><style>body{background:var(--paper);color:var(--ink);font-family:var(--sans);margin:24px}article{break-after:page}article:last-child{break-after:auto}table{width:100%;border-collapse:collapse}th,td{padding:10px;text-align:start;border-bottom:1px solid var(--line)}td{text-align:end}p{line-height:1.6}h2,p,th,td{overflow-wrap:anywhere}@page{size:A4;margin:18mm}</style><body>${rows.map(r => `<article><h1>${esc(c.title)}</h1><p>${esc(c.notice)}</p><h2>${esc(venue.name || '')} · ${esc(r.name)}</h2><p>${esc(c.ref)} : ${esc(r.ref || '')}${r.replaces ? ' · ' + esc(c.replaces) + ' ' + esc(r.replaces) : ''}${ice ? ' · ' + esc(c.ice) + ' : ' + esc(ice) : ''}</p><p>${esc(c.period)} : ${esc(periodText(core, period.days[0], period.days.at(-1)))}</p><table>${field(c.hours, esc(core.fmtHours(r.hours)))}${field(c.rate, r.rate === null ? esc(c.missing) : money(r.rate))}${field(c.base, money(r.base))}${r.commission > 0 ? field(c.commission, money(r.commission)) : ''}${field(c.gross, r.rated ? money(r.gross) : esc(c.missing))}${field(c.advances, money(r.advance))}${(r.advanceLines || []).map(x => `<tr data-pay-advance-line><th style="padding-inline-start:26px;font-weight:400;font-size:12px">${esc(tillDay(lang, x.at))}${x.reason ? ' · ' + esc(x.reason) : ''}</th><td style="font-size:12px">${money(+x.amountCents || 0)}</td></tr>`).join('')}${field(c.net, r.rated ? money(r.net) : esc(c.missing))}</table><p>${esc(c.accountant)}</p><p data-pay-sign style="margin-top:36px">${esc(c.sign)}</p></article>`).join('')}</body></html>`;
}

/* L'année des relevés (scorecard 673) : les relevés EN VIGUEUR (un relevé corrigé compte une fois, par sa
 * correction) dont la période commence dans l'année, pour tous ou une personne, rangés par période, et un
 * total brut, avances et net par salarié. */
export function yearHistory(statements, year, memberId = '*') {
  const rows = (statements || []).filter(s => s && !s.replacedById && String(s.periodStart || '').slice(0, 4) === String(year) && (memberId === '*' || s.memberId === memberId))
    .sort((a, b) => String(a.periodStart).localeCompare(String(b.periodStart)) || String(a.memberName || '').localeCompare(String(b.memberName || '')));
  const by = new Map();
  for (const s of rows) {
    const t = by.get(s.memberId) || { memberId: s.memberId, name: String(s.memberName || ''), count: 0, gross: 0, advance: 0, net: 0 };
    t.count++; t.gross += +s.grossCents || 0; t.advance += +s.advanceCents || 0; t.net += +s.netCents || 0;
    by.set(s.memberId, t);
  }
  const members = [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
  const total = members.reduce((a, m) => ({ gross: a.gross + m.gross, advance: a.advance + m.advance, net: a.net + m.net }), { gross: 0, advance: 0, net: 0 });
  return { rows, members, total };
}
export function historyHtml(core, venue, year, h, incomplete) {
  const c = copy(core), esc = core.esc, lang = core.trLang();
  const money = n => esc(core.fmtPay(n / 100)) + (lang === 'ar' ? ' درهم' : ' MAD');
  const row = (cells, attr = '') => `<tr${attr}>${cells.map((x, i) => i ? `<td>${x}</td>` : `<th>${x}</th>`).join('')}</tr>`;
  return `<!doctype html><html lang="${esc(lang)}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><meta charset="utf-8"><title>${esc(c.histTitle)} · ${esc(year)}</title><link rel="stylesheet" href="/assets/tokens.css"><link rel="stylesheet" href="/assets/fonts/legacy-faces.css?v=5"><style>body{background:var(--paper);color:var(--ink);font-family:var(--sans);margin:24px}table{width:100%;border-collapse:collapse;margin:12px 0 24px}th,td{padding:8px;text-align:start;border-bottom:1px solid var(--line);font-size:13px}td{text-align:end}tr[data-pay-history-sum] th,tr[data-pay-history-sum] td{font-weight:700}@page{size:A4;margin:18mm}</style><body><h1>${esc(c.histTitle)} · ${esc(year)}</h1><h2>${esc(venue.name || '')}</h2><p>${esc(c.histNote)}</p>${incomplete ? `<p role="note" data-pay-history-incomplete><strong>${esc(c.histIncomplete)}</strong></p>` : ''}`
    + `<table>${row([esc(c.histPerson), esc(c.histCount), esc(c.gross), esc(c.advances), esc(c.net)])}${h.members.map(m => row([esc(m.name), String(m.count), money(m.gross), money(m.advance), money(m.net)], ' data-pay-history-total')).join('')}${row([esc(c.histTotal), String(h.rows.length), money(h.total.gross), money(h.total.advance), money(h.total.net)], ' data-pay-history-sum')}</table>`
    + `<table>${row([esc(c.ref), esc(c.period), esc(c.histPerson), esc(c.gross), esc(c.advances), esc(c.net)])}${h.rows.map(s => row([esc(s.number || ''), esc(s.periodEnd ? periodText(core, s.periodStart, s.periodEnd) : s.periodStart), esc(s.memberName || ''), money(+s.grossCents || 0), money(+s.advanceCents || 0), money(+s.netCents || 0)])).join('')}</table>`
    + `<p>${esc(c.accountant)}</p></body></html>`;
}

export function openPayStatement(core, selected, archiveOverride) {
  const c = copy(core);
  if (!core || core.hours.payrollAccess() !== 'full') return;
  const venue = window.KiwiVenue?.getCurrentVenueData?.();
  if (!venue) return core.toast(c.unavailable, { type:'warning' });
  const period = core.buildPeriod(window.__kiwiTeamV2.periodKind || 'week');
  const members = core.paidMembers(core.teamKey(venue), period.days);
  if (!members.length || !period.days.length) return core.toast(c.unavailable, { type:'warning' });
  const esc = core.esc;
  const archive = archiveOverride || createArchive(core.teamSlug?.() || window.Kiwi?.__teamProfileCore?.teamSlug?.());
  const cached = savedAdvances(core, venue, period);
  const mdl = core.modal({ title:c.title, width:760,
    desc:esc(periodText(core, period.days[0], period.days.at(-1))),
    body:`<div class="pay-w"><label class="pay-who">${esc(c.histPerson)}<select data-pay-member><option value="*">${esc(c.all)}</option>${members.map(m => `<option value="${esc(m.id)}"${selected === m.id ? ' selected' : ''}>${esc(core.memberFullName(m))}</option>`).join('')}</select></label><h3>${esc(c.input)}</h3><div class="pay-advs">${members.map(m => `<div class="pay-adv" data-pay-row="${esc(m.id)}"><label for="pay-adv-${esc(m.id)}">${esc(core.memberFullName(m))}</label><input id="pay-adv-${esc(m.id)}" data-pay-advance="${esc(m.id)}" type="number" min="0" step="0.01" value="${cached[m.id] ? (cached[m.id] / 100).toFixed(2) : '0'}" inputmode="decimal"></div>`).join('')}</div><div data-pay-issued></div><div data-pay-history><button type="button" class="kb ghost" data-pay-history-open>${esc(c.histOpen)}</button></div><p class="pay-note">${esc(c.notice)}<br>${esc(c.accountant)}</p></div>`,
    foot:`<button class="kb ghost" data-pay-close>${esc(c.close)}</button><button class="kb ghost" data-pay-save>${esc(c.save)}</button><button class="kb atlas" data-pay-print>${esc(c.print)}</button>` });
  const q = selector => mdl.el.querySelector(selector);
  let issued = [], issuedIncomplete = false;
  const typed = new Map([...mdl.el.querySelectorAll('[data-pay-advance]')].map(input => [input, input.value]));
  let history = [], historyMore = null;   /* the archive's cursor when the page budget ran out: the history is NOT complete (r22 planning#A2) */
  const numberOf = id => (issued.find(s => s.id === id) || history.find(s => s.id === id))?.number || '';
  const renderIssued = () => {
    const box = q('[data-pay-issued]');
    if (!box) return;
    box.innerHTML = (issuedIncomplete ? `<p class="pay-incomplete" role="status">${esc(c.incomplete)}</p>` : '') + (issued.length ? `<h3>${esc(c.issued)}</h3><ul>${issued.map(s => `<li>${esc(s.number)} · ${esc(s.memberName)} · ${esc(core.fmtPay(s.netCents / 100))} MAD${s.replacedById ? ' · ' + esc(c.corrected) + ' ' + esc(numberOf(s.replacedById)) : ''} <button class="kb ghost" data-pay-reprint="${esc(s.id)}">${esc(c.reprint)}</button></li>`).join('')}</ul>` : '');
  };
  const failure = error => {
    const reason = error?.code === 'uncertain' ? c.uncertain : (error?.code === 'offline' || !error?.code) ? c.noServer : c.refused.replace('{}', String(error.code));
    const names = list => list.slice(0, 5).join(', ') + (list.length > 5 ? ' …' : '');
    const batch = error?.batch;
    core.toast(batch && batch.done.length && batch.pending.length ? [c.partial.replace('{done}', names(batch.done)).replace('{pending}', names(batch.pending)), reason].join(' ') : reason, { type:'warning' });
    /* A partial batch stays on screen, one line per person, until printed again or hidden:
     * a toast that fades leaves the owner guessing who still has no statement. */
    if (!(batch && batch.done.length && batch.pending.length)) return;
    let box = q('[data-pay-batch]');
    const anchor = q('[data-pay-issued]') || q('[data-pay-member]');
    if (!box && typeof anchor?.insertAdjacentElement !== 'function') return; // the toast above already said it
    if (!box) {
      box = document.createElement('div');
      box.setAttribute('data-pay-batch', '');
      box.setAttribute('role', 'status');
      box.style.cssText = 'margin:12px 0;padding:12px 14px;border-radius:12px;border:1px solid var(--n-200,#e4e1da);background:var(--surface,#fbfaf7)';
      anchor.insertAdjacentElement('beforebegin', box);
    }
    const chip = (state, text) => `<span style="display:inline-block;margin-inline-start:6px;padding:1px 8px;border-radius:999px;font-size:12px;${state === 'done' ? 'background:color-mix(in srgb,var(--atlas,#0b6e4f) 14%,transparent);color:var(--riad,#053b2c)' : 'background:var(--warn-soft,#fff4dd);color:var(--warn-ink,#8a6210)'}">${esc(text)}</span>`;
    box.innerHTML = `<b>${esc(c.batchTitle)}</b><p style="margin:4px 0 8px">${esc(reason)}</p><ul style="margin:0 0 10px;padding-inline-start:18px">`
      + batch.done.map(n => `<li data-state="done">${esc(n)}${chip('done', c.batchDone)}</li>`).join('')
      + batch.pending.map(n => `<li data-state="pending">${esc(n)}${chip('pending', c.batchPending)}</li>`).join('')
      + `</ul><button type="button" class="kb atlas" data-pay-batch-retry>${esc(c.batchRetry)}</button> <button type="button" class="kb ghost" data-pay-batch-hide>${esc(c.batchHide)}</button>`;
    box.querySelector('[data-pay-batch-retry]').onclick = () => q('[data-pay-print]').click();
    box.querySelector('[data-pay-batch-hide]').onclick = () => box.remove();
  };
  const readPeriod = () => archive.forPeriod(period).then(data => {
    issued = Array.isArray(data.statements) ? data.statements : []; issuedIncomplete = data.incomplete === true;
    const stored = {};
    for (const input of mdl.el.querySelectorAll('[data-pay-advance]')) {
      const id = input.getAttribute('data-pay-advance');
      if (Number.isSafeInteger(data.advances?.[id])) { stored[id] = data.advances[id]; if (input.value === typed.get(input)) input.value = data.advances[id] ? (data.advances[id] / 100).toFixed(2) : '0'; }
    }
    saveAdvances(core, venue, period, mergeAdvances(cached, stored));
    tillAdvances(data.tillAdvances, stored);
    renderIssued();
  });
  let reading = archive ? readPeriod() : null;
  reading?.catch(() => { if (Object.keys(cached).length) core.toast(c.cached, { type:'info' }); });
  /* Saving or printing waits for that read, once more if it failed (25 Dec 2026): before it, the window knows neither the
   * statements already issued nor the advances kept on the server. It gave a period a second number that named no
   * replacement, or left an advance out. False when the window was closed meanwhile. */
  const periodRead = async button => {
    button.disabled = true;
    try { await reading.catch(() => (reading = readPeriod())); } finally { button.disabled = false; }
    return mdl.el.isConnected !== false;
  };

  /* Advances handed out at the till this period (Personnel et avances, the
   * cashier named the person): an empty or zero advance takes their total; a
   * different amount typed or saved here keeps it and offers the till's. */
  /* The till lines per person, printed under « Avances » when the amount deducted is exactly theirs (scorecard 668). */
  const seen = {};
  const withLines = r => { const v = seen[r.id]; return v && r.advance === v.cents && v.lines.reduce((a, x) => a + (+x.amountCents || 0), 0) === v.cents ? { ...r, advanceLines: v.lines } : r; };
  const tillAdvances = (till, stored) => {
    for (const input of mdl.el.querySelectorAll('[data-pay-advance]')) {
      const id = input.getAttribute('data-pay-advance');
      /* A name typed at the till before the person had a card (« Pas dans la
         liste ») is filed under that name: the same name here finds it. */
      const member = members.find(m => m.id === id);
      const key = String(member ? core.memberFullName(member) : '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
      const t = till && (till[id] || (key && till['name:' + key]));
      input.parentElement?.querySelector('[data-pay-till]')?.remove();
      if (!t || !Number.isSafeInteger(t.cents) || t.cents <= 0) continue;
      /* Always an offer, never filled in: a till entry is only checked after
       * the fact (an unauthorised sortie is flagged to the owner), so the
       * owner reads the lines and takes the amount with one tap. */
      const note = document.createElement('div');
      note.setAttribute('data-pay-till', id);
      note.style.cssText = 'display:flex;align-items:center;gap:8px 14px;flex-wrap:wrap;font-size:13px;color:var(--atlas)';
      note.textContent = c.tillNote.replace('{a}', core.fmtPay(t.cents / 100)).replace('{n}', c.times(t.count || 1));
      /* The dated lines, readable with a tap (a hover title never shows on a
       * tablet), in the dashboard's language. */
      const lang = core.trLang(), unit = lang === 'ar' ? 'درهم' : 'MAD';
      const lines = (t.lines || []).filter(x => x && Number.isFinite(+x.at));
      seen[id] = { cents: t.cents, lines };
      if (lines.length) {
        const more = document.createElement('details');
        more.style.cssText = 'flex-basis:100%;order:1;color:var(--n-700,#444)';
        more.innerHTML = '<summary style="cursor:pointer;color:var(--atlas)">' + core.esc(c.tillLines(lines.length)) + '</summary><ul style="margin:4px 0 0;padding-inline-start:18px">'
          + lines.map(x => '<li data-pay-till-line>' + core.esc(tillDay(lang, x.at) + ' · ' + core.fmtPay((+x.amountCents || 0) / 100) + ' ' + unit + (x.reason ? ' · ' + x.reason : '')) + '</li>').join('') + '</ul>';
        note.appendChild(more);
      }
      if (core.payCents(input.value) !== t.cents) {
        /* An amount the owner saved that is not the till's: name the gap. */
        const gap = core.payCents(input.value) > 0 ? document.createElement('span') : null;
        if (gap) { gap.textContent = c.tillGap.replace('{d}', core.fmtPay(Math.abs(t.cents - core.payCents(input.value)) / 100)); note.appendChild(gap); }
        const use = document.createElement('button');
        use.type = 'button';
        use.className = 'kb ghost';
        use.textContent = c.tillUse;
        use.onclick = () => { input.value = (t.cents / 100).toFixed(2); use.remove(); gap?.remove(); };
        note.appendChild(use);
      }
      input.insertAdjacentElement('afterend', note);
    }
  };
  const show = (rows, forVenue, html) => {
    const frame = document.createElement('iframe');
    frame.title = c.title;
    frame.style.cssText = 'width:100%;height:50vh;border:0';
    frame.setAttribute('sandbox', 'allow-same-origin allow-modals');
    frame.onload = async () => { await frame.contentDocument.fonts?.ready; frame.contentWindow.focus(); frame.contentWindow.print(); };
    q('[data-pay-preview]')?.remove();
    frame.setAttribute('data-pay-preview', '');
    frame.srcdoc = html || statementHtml(core, forVenue, period, rows);
    q('.kiwi-modal-body').appendChild(frame);
  };
  /* One employee chosen: only their line. A hidden amount still counts, and shows again if it is not valid. */
  const who = q('[data-pay-member]');
  const onlyChosen = () => { for (const row of mdl.el.querySelectorAll('[data-pay-row]')) row.hidden = who.value !== '*' && row.getAttribute('data-pay-row') !== who.value; };
  who.addEventListener?.('change', onlyChosen);
  onlyChosen();
  mdl.el.addEventListener?.('focusin', event => { if (event.target?.matches?.('[data-pay-advance]')) event.target.select(); });
  const readAdvances = () => {
    const advances = {};
    for (const input of mdl.el.querySelectorAll('[data-pay-advance]')) {
      if (input.validity?.valid === false) input.parentElement.hidden = false;
      if (!input.reportValidity()) return null;
      advances[input.getAttribute('data-pay-advance')] = core.payCents(input.value);
    }
    return advances;
  };
  const payload = r => ({ memberId:r.id, memberName:r.name, hours:r.hours, rateCents:r.rate, baseCents:r.base, grossCents:r.gross, advanceCents:r.advance, netCents:r.net, rated:r.rated ? 1 : 0, commissionCents:r.commission || 0 });
  /* Same document only when everything printed on it is the same: hours, rate,
   * base and name as well as the totals (a corrected breakdown can land on the
   * same gross). */
  const sameAmounts = (s, r) => {
    const x = s.snapshot || {};
    return s.grossCents === r.gross && s.advanceCents === r.advance && s.netCents === r.net && !!s.rated === !!r.rated
      && Number(x.hours) === Number(r.hours) && (x.rateCents == null ? null : x.rateCents) === (r.rate == null ? null : r.rate)
      && Number(x.baseCents) === r.base && (Number(x.commissionCents) || 0) === (r.commission || 0) && String(s.memberName || '') === String(r.name || '').slice(0, 120);
  };
  /* One numbered statement per person. Unchanged amounts reuse the stored
   * statement (same number); changed amounts issue a correction naming it. */
  async function issueAll(rows) {
    const live = new Map(issued.filter(s => !s.replacedById).map(s => [s.memberId, s]));
    const out = new Map(), fresh = [], fixes = [];
    for (const r of rows) {
      const cur = live.get(r.id);
      if (!cur) fresh.push(r);
      else if (sameAmounts(cur, r)) out.set(r.id, rowFromStatement(cur, numberOf(cur.replacesId)));
      else fixes.push([r, cur]);
    }
    const info = { name:venue.name || '', ice:/\d/.test(String(venue.ice || '')) ? String(venue.ice).replace(/\D/g, '') : '' };
    try {
      if (fresh.length) {
        const items = fresh.map(payload);
        const res = await archive.issue(period, items, { requestId:requestIdFor(period, items), venue:info });
        for (const s of res.statements) { issued.push(s); out.set(s.memberId, rowFromStatement(s)); }
      }
      for (const [r, cur] of fixes) {
        const items = [payload(r)];
        const res = await archive.issue(period, items, { requestId:requestIdFor(period, items, cur.id), replacesId:cur.id, venue:info });
        const s = res.statements[0];
        cur.replacedById = s.id; issued.push(s); out.set(r.id, rowFromStatement(s, cur.number));
      }
    } catch (error) {
      /* Issued statements stay issued (immutable, numbered): say who is done and who is not. A retry reuses the
       * stored ones and sends only the missing requests, under the same request ids. */
      renderIssued();
      error.batch = { done:rows.filter(r => out.has(r.id)).map(r => r.name), pending:rows.filter(r => !out.has(r.id)).map(r => r.name) };
      throw error;
    }
    renderIssued();
    return rows.map(r => out.get(r.id));
  }

  q('[data-pay-close]').onclick = () => mdl.close();
  q('[data-pay-save]').onclick = async () => {
    if (!archive) return core.toast(c.noServer, { type:'warning' });
    let advances;
    try {
      if (!await periodRead(q('[data-pay-save]')) || !(advances = readAdvances())) return;
      await archive.saveAdvances(period, advances);
    } catch (error) { return failure(error); }
    saveAdvances(core, venue, period, mergeAdvances({}, advances));
    core.toast(c.saved, { type:'success' });
  };
  q('[data-pay-print]').onclick = async () => {
    q('[data-pay-batch]')?.remove();
    if (archive) { try { if (!await periodRead(q('[data-pay-print]'))) return; } catch (error) { return failure(error); } }
    const advances = readAdvances();
    if (!advances) return;
    const id = q('[data-pay-member]').value;
    /* La commission due fait partie du brut : sans elle, rien n'est émis (un relevé
     * numéroté est immuable). Commerce sans l'option : aucune commission. */
    let commissions = {};
    if (archive) { try { commissions = await archive.commissions(period); } catch (_) { return core.toast(c.commissionsOff, { type:'warning' }); } }
    let rows;
    try { rows = statementRows(core, venue, period, members.filter(m => id === '*' || m.id === id), advances, commissions); }
    catch (error) {
      if (error.message !== 'advance-exceeds-gross') throw error;
      return core.toast(c.tooHigh.replace('{}', error.memberName), { type:'warning' });
    }
    if (!archive) return core.toast(c.noServer, { type:'warning' });
    let numbered;
    try { numbered = await issueAll(rows); }
    catch (error) { return failure(error); }
    saveAdvances(core, venue, period, mergeAdvances(savedAdvances(core, venue, period), Object.fromEntries(Object.entries(advances).filter(([key]) => id === '*' || key === id))));
    show(numbered.map(withLines), venue);
  };
  /* L'historique (scorecard 673) : toutes les pages de l'archive, une fois, puis année et salarié au choix. */
  const renderHistory = () => {
    const box = q('[data-pay-history]');
    const years = [...new Set(history.map(s => String(s.periodStart || '').slice(0, 4)).filter(y => /^\d{4}$/.test(y)))].sort().reverse();
    const year = q('[data-pay-history-year]')?.value || years[0] || String(period.days[0]).slice(0, 4), who = q('[data-pay-history-person]')?.value || '*';
    const h = yearHistory(history, year, who), money = n => esc(core.fmtPay(n / 100)) + ' MAD';
    box.innerHTML = `<h3>${esc(c.histOpen)}</h3><label>${esc(c.histYear)} <select data-pay-history-year>${(years.length ? years : [year]).map(y => `<option${y === year ? ' selected' : ''}>${esc(y)}</option>`).join('')}</select></label> <label>${esc(c.histPerson)} <select data-pay-history-person><option value="*">${esc(c.all)}</option>${yearHistory(history, year).members.map(m => `<option value="${esc(m.memberId)}"${m.memberId === who ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>`
      + (historyMore ? `<p class="pay-incomplete" role="status" data-pay-history-incomplete>${esc(c.histIncomplete)}</p><button type="button" class="kb ghost" data-pay-history-more>${esc(c.histMore)}</button>` : '')
      + (h.rows.length ? `<ul>${h.members.map(m => `<li data-pay-history-member>${esc(m.name)} · ${m.count} ${esc(c.histCount)} · ${esc(c.gross)} ${money(m.gross)} · ${esc(c.advances)} ${money(m.advance)} · ${esc(c.net)} ${money(m.net)}</li>`).join('')}</ul><ul>${h.rows.map(s => `<li>${esc(s.number)} · ${esc(s.periodStart)} · ${esc(s.memberName)} · ${money(s.netCents)} <button type="button" class="kb ghost" data-pay-reprint="${esc(s.id)}">${esc(c.reprint)}</button></li>`).join('')}</ul><button type="button" class="kb atlas" data-pay-history-print>${esc(c.histPrint)}</button>` : `<p>${esc(c.histNone)}</p>`);
    box.querySelector('[data-pay-history-year]').onchange = () => { box.querySelector('[data-pay-history-person]').value = '*'; renderHistory(); };
    box.querySelector('[data-pay-history-person]').onchange = renderHistory;
    const print = box.querySelector('[data-pay-history-print]');
    if (print) print.onclick = () => show([], venue, historyHtml(core, venue, year, h, !!historyMore));
    const more = box.querySelector('[data-pay-history-more]');
    if (more) more.onclick = () => readHistory(historyMore, history);
  };
  /* Up to 50 pages per read; past that the cursor is kept and the screen and the printed summary say the history is incomplete. */
  const readHistory = async (from, before) => {
    if (!archive) return core.toast(c.noServer, { type:'warning' });
    q('[data-pay-history]').textContent = c.histLoading;
    try {
      let data = await archive.list(from || undefined), all = before.concat(data.statements || []);
      for (let pages = 1; data.nextCursor && pages < 50; pages++) { data = await archive.list(data.nextCursor); all = all.concat(data.statements || []); }
      history = all; historyMore = data.nextCursor || null;
    } catch (error) { q('[data-pay-history]').innerHTML = `<button type="button" class="kb ghost" data-pay-history-open>${esc(c.histOpen)}</button>`; q('[data-pay-history-open]').onclick = openHistory; return failure(error); }
    renderHistory();
  };
  const openHistory = () => readHistory(null, []);
  const historyOpen = q('[data-pay-history-open]');
  if (historyOpen) historyOpen.onclick = openHistory;
  mdl.el.addEventListener?.('click', async event => {
    const button = event.target?.closest?.('[data-pay-reprint]');
    if (!button || !archive) return;
    try {
      const s = await archive.get(button.getAttribute('data-pay-reprint'));
      const here = s.periodStart === period.days[0] && s.periodEnd === period.days.at(-1), row = rowFromStatement(s, numberOf(s.replacesId));
      show([here ? withLines(row) : row], { name:s.snapshot?.venueName || '', ice:s.snapshot?.ice || '' });
    } catch (error) { failure(error); }
  });
}
