/* Kiwi AI · ce qu'il dit de ce que la boutique doit (core/owed.mjs), de ses chèques et de « assez pour payer ? » (core/cash.mjs),
 * dans les cinq écritures. Même contrat que say/fr.mjs, avec en plus `first` : la première phrase d'une question précise (lead.mjs). */

/* Un sigle garde ses capitales ; le nom d'une maison aussi, on ne le touche jamais. */
const low = (t) => (/^\p{Lu}{2,}/u.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));
const label = (u, x, soft) => { const k = x.key || x.what, a = u.name('due', k), b = u.name('cat', k), t = a !== k ? a : b !== k ? b : null; return t ? (soft ? low(t) : t) : String(x.what); };
/* Ce qui pèse le plus : « , surtout salaires, TVA et loyer ». Les montants, un par un, sont sur la fiche. */
const most = (u, f, word) => { const L = (f.by_kind || []).map((x) => label(u, x, true)); return !L.length ? '' : L.length < 4 ? ` (${u.list(L)})` : `, ${word} ${u.list(L.slice(0, 3))}`; };
/* « que dois-je payer avant le 31 ? » : les plus gros avec leur montant, le reste en un chiffre, puis ce qui est en retard. */
const heavy = (u, f, others) => { const L = f.by_kind || [], rest = L.slice(5).reduce((t, x) => t + x.amount, 0); return u.list([...L.slice(0, 5).map((x) => `${label(u, x, true)} ${u.m(Math.round(x.amount))}`), ...(rest ? [others(u.m(Math.round(rest)))] : [])]); };
/* Ce qui tombe quelques jours après la date demandée ne doit pas surprendre : « fin janvier » et l'impôt du 1er février. */
const soon = (u, f, word) => { const A = f.just_after_that || []; return A.length ? ` ${word} ${u.list(A.map((x) => `${label(u, x, true)} ${u.m(Math.round(x.amount))} (${u.d(x.date)})`))}.` : ''; };
const lateOne = (f) => (f.to_pay || []).filter((x) => x.late > 0).sort((a, b) => b.late - a.late)[0];
const known = (f) => typeof f.sales_expected_until_then === 'number', chq = (f) => f.customer_cheques_to_cash_until_then || 0, spread = (f) => f.left_from_those_sales + chq(f) >= f.total_to_pay;
const NODAY = 'no date given', NOBODY = 'nobody named';

const fr = (u) => {
  const { m, mx, n, d, list } = u, s = (k, one, many) => `${n(k)} ${k > 1 ? many : one}`, days = (k) => s(k, 'jour', 'jours'), WAY = { cash: ' en espèces', card: ' par carte', transfer: ' par virement', cheque: ' par chèque' };
  const one = (x) => (x.late ? `${m(x.late)} en retard de ${days(x.late_days)}` : x.due ? `${m(x.owes)} à payer au plus tard le ${d(x.due)}` : `${m(x.owes)}, depuis le ${d(x.since)}`), brief = (x) => `${x.name} (${m(x.owes)}${x.late ? ', en retard' : x.due ? `, avant le ${d(x.due)}` : ''})`;
  const wait = (f) => (f.deliveries_waiting_for_your_ok ? ` ${f.deliveries_waiting_for_your_ok > 1 ? `**${n(f.deliveries_waiting_for_your_ok)} livraisons** attendent` : 'Une livraison attend'} encore votre accord dans Stock.` : '');
  const cheque = (x) => `${m(x.amount)} ${x.name ? `à ${x.name}` : ''}`.trim();
  return {
    say: {
      owed(f) {
        if (f.supplier) {
          if (f.owes_you) return `C’est **${f.supplier}** qui vous doit **${m(f.owes_you)}**, à déduire de sa prochaine facture.`;
          if (!f.you_owe) return `Vous ne devez rien à **${f.supplier}**, d’après ce qui est noté dans Kiwi.`;
          const k = (f.open || []).length, all = f.late >= f.you_owe;
          return `Vous devez **${m(f.you_owe)}** à **${f.supplier}**${k > 1 ? `, sur ${s(k, 'facture', 'factures')}` : ''}.${f.late ? (all ? ` C’est en retard de ${days(f.late_days)}.` : ` **${m(f.late)}** sont en retard de ${days(f.late_days)}.`) : ''}${f.next_due ? ` ${f.late ? 'Le reste est' : 'C’est'} à payer au plus tard le **${d(f.next_due)}**.` : f.late ? '' : ` ${k > 1 ? 'La plus ancienne date' : 'Cela date'} du ${d(f.since)}, sans date de paiement convenue.`}`;
        }
        const L = f.list || [], back = f.suppliers_owe_you ? ` De son côté, ${list(f.suppliers_owe_you.slice(0, 2).map((x) => `${x.name} vous doit ${m(x.amount)}`))}.` : '';
        if (!f.total_owed) return `Kiwi ne voit rien à payer à vos fournisseurs. Il ne connaît que les livraisons reçues dans Stock et les factures gardées « pas encore payées ».${wait(f)}${back}`;
        if (f.until) return f.to_pay_by_then ? `D’ici au ${d(f.until)}, vous avez **${m(f.to_pay_by_then)}** à payer aux fournisseurs : ${list(L.slice(0, 4).map(brief))}.${f.without_agreed_date ? ` ${m(f.without_agreed_date)} de plus n’ont pas de date convenue.` : ''}` : `Rien ne tombe d’ici au ${d(f.until)}. Vous devez **${m(f.total_owed)}** en tout à vos fournisseurs, ${f.without_agreed_date >= f.total_owed ? 'sans date convenue' : 'à payer plus tard'}.`;
        if (L.length === 1) return `Vous devez **${m(f.total_owed)}** à **${L[0].name}**${L[0].late ? (L[0].late >= L[0].owes ? `, en retard de ${days(L[0].late_days)}` : `, dont ${m(L[0].late)} en retard de ${days(L[0].late_days)}`) : L[0].due ? `, à payer au plus tard le ${d(L[0].due)}` : `, depuis le ${d(L[0].since)}`}.${wait(f)}${back}`;
        return `Vous devez **${m(f.total_owed)}** à ${s(f.suppliers, 'fournisseur', 'fournisseurs')}. ${L[0].late || L[0].due ? 'Le plus pressé' : 'Le plus gros montant'} : **${L[0].name}**, ${one(L[0])}. Ensuite ${u.some(L.slice(1).map(brief), 3, (k) => s(k, 'autre', 'autres'), f.suppliers - L.length)}.${wait(f)}${back}`;
      },
      cheques(f) {
        const G = f.given_not_debited_yet, R = f.received_to_cash, B = f.came_back_unpaid, out = [], g = G && G.list[0], r = R && R.list[0];
        if (g) out.push(`${G.count > 1 ? `**${n(G.count)} chèques** donnés ne sont pas encore débités, pour **${m(G.total)}**. Le prochain` : 'Un chèque donné n’est pas encore débité'} : ${cheque(g)}${g.date_passed ? ', il peut passer à tout moment' : `, le **${d(g.date)}**`}.`);
        if (r) out.push(`À encaisser : **${m(R.total)}**${R.count > 1 ? `, ${n(R.count)} chèques` : r.name ? `, de ${r.name}` : ''}${r.at_the_bank ? ', déjà déposé à la banque' : r.date_passed ? ', à déposer dès maintenant' : `, à partir du ${d(r.date)}`}.`);
        if (!g && !r && B && f.until) out.push(`Aucun chèque ${G && !R ? 'donné' : R && !G ? 'reçu' : ''} en attente d’ici au ${d(f.until)}.`.replace('  ', ' '));
        if (B) out.push(`Attention : ${B.count > 1 ? `**${n(B.count)} chèques** sont revenus impayés, pour **${m(B.total)}**` : `un chèque de **${m(B.total)}** est revenu impayé`}${B.list[0].name ? ` (${list(B.list.slice(0, 3).map((x) => x.name))})` : ''}.`);
        return out.join(' ') || `Aucun chèque ${G && !R ? 'donné' : R && !G ? 'reçu' : ''} en attente${f.until ? ` d’ici au ${d(f.until)}` : ''}.`;
      },
      cash_ahead(f) {
        if (!f.total_to_pay) return `Kiwi ne voit rien à payer d’ici au ${d(f.until)}.`; const A = `D’ici au ${d(f.until)}, vous avez **${m(f.total_to_pay)}** à payer${most(u, f, 'surtout')}.`, need = f.cash_needed_today_to_be_safe;
        if (f.enough == null && !known(f)) return `${A} Je n’ai pas encore de ventes pour prévoir ce qui va rentrer : gardez au moins **${m(need)}** de côté.`;
        if (f.enough == null) return `${A} Vos ventes devraient laisser **${m(f.left_from_those_sales)}** une fois la marchandise rachetée${chq(f) ? `, et ${m(chq(f))} de chèques clients doivent rentrer` : ''}. ${need ? `${spread(f) ? 'C’est assez au total, mais beaucoup tombe d’un coup : il vous faut environ' : 'Il vous faut donc environ'} **${m(need)}** dès aujourd’hui${f.needed_for && f.needed_for !== f.until ? `, pour passer le ${d(f.needed_for)}` : ''}. Combien avez-vous, banque et caisse ?` : 'Elles suffisent à tout payer à temps, même en partant de zéro.'}`;
        if (f.enough) return `${A} Avec ${m(f.cash_now)} aujourd’hui, ça passe : il vous resterait **${m(f.cash_left_after_everything)}**.${f.tightest_day ? ` Le jour le plus juste est le **${d(f.tightest_day)}**, avec ${m(f.left_that_day)}.` : ''}`;
        return `${A} Avec ${m(f.cash_now)} aujourd’hui, il vous manquera **${m(f.short_by)}** le **${d(f.short_on)}**. Touchez sur la fiche ce qui est déjà payé ou peut attendre : je recalcule.`;
      },
    },
    change(x, f) {
      if (x.pay) return `Paiement de **${mx(x.amount)}** à **${x.pay}**${WAY[x.paid_by] || ''}${x.cheque_dated ? ` daté du **${d(x.cheque_dated)}**` : ''}. ${x.more_than_owed ? `C’est ${mx(x.more_than_owed)} de plus que ce que vous lui devez : Kiwi le garde comme une avance.` : x.left_after ? `Il restera **${mx(x.left_after)}** à lui payer.` : 'Vous ne lui devrez plus rien.'}${x.vat_recovered ? ` Vous pourrez récupérer ${mx(x.vat_recovered)} de TVA.` : ''} Vérifiez, puis enregistrez.`;
      const due = x.pay_before && x.pay_before !== NODAY; return `Facture de **${mx(x.bill_to_pay_later)}**${x.to === NOBODY ? '' : ` chez **${x.to}**`}${x.for ? ` (${x.for})` : ''}, ${due ? `à payer au plus tard le **${d(x.pay_before)}**` : 'pas encore payée'}. ${f.warning ? 'Attention, vous devez déjà ce montant à ce fournisseur : est-ce une deuxième facture ?' : `Je la garde dans ce que vous devez${due ? ' et je vous préviens avant la date' : ''}. Vérifiez, puis enregistrez.`}`;
    },
    ask: {
      'no-cheques': (i) => (i.asked ? `Aucun chèque au nom de **${i.asked}** dans Kiwi.` : 'Aucun chèque n’est noté dans Kiwi. Entrez-les dans la page Chèques : je surveille leurs dates.'),
      'expense-unknown': (i) => `Je ne trouve aucune dépense pour « ${i.asked} », ni chez un fournisseur, ni dans vos notes.${(i.suppliers || []).length ? ` Vouliez-vous dire ${list(i.suppliers, 'ou')} ?` : ''}`,
      'supplier-unknown': (i) => `${i.asked ? `Je ne trouve pas **${i.asked}** parmi vos fournisseurs.` : 'Je ne trouve pas ce fournisseur.'}${(i.suppliers || []).length ? ` Les vôtres : ${list(i.suppliers.slice(0, 8))}.` : ' Vous n’en avez pas encore dans Kiwi.'}`,
      'which-supplier': (i) => ((i.suppliers || []).length ? `Quel fournisseur ? ${list(i.suppliers.slice(0, 8), 'ou')}.` : 'À quel fournisseur ? Donnez-moi son nom.'),
    },
    signal: { owed: (x) => (x.late ? [`${m(x.amount)} en retard chez ${x.first}`, `depuis ${days(x.late)}${x.more ? `, et ${s(x.more, 'autre fournisseur attend', 'autres fournisseurs attendent')}` : ''}`, 'Voir'] : [`${m(x.amount)} à payer à ${x.first}`, x.days <= 0 ? 'c’est aujourd’hui' : x.days === 1 ? 'c’est demain' : `au plus tard le ${d(x.due)}`, 'Voir']),
      cheque: (x) => (x.given ? [`Chèque de ${m(x.amount)} à ${x.first}`, `il peut être débité ${x.days <= 0 ? 'dès aujourd’hui' : x.days === 1 ? 'dès demain' : `dès le ${d(x.due)}`} : l’argent doit être à la banque`, 'Voir'] : [`Chèque de ${m(x.amount)} de ${x.first}`, `sa date est arrivée, déposez-le à la banque${x.more ? `, avec ${s(x.more, 'autre', 'autres')}` : ''}`, 'Voir']) },
    first: { cash_ahead: { bills: (f) => { if (!f.total_to_pay) return ''; const L = lateOne(f); return `D’ici au ${d(f.until)}, vous avez **${m(f.total_to_pay)}** à payer : ${heavy(u, f, (x) => `${x} d’autres frais`)}.${L ? ` Le plus pressé : **${L.what}**, ${m(L.amount)}, en retard de ${days(L.late)}.` : ''}${soon(u, f, 'Juste après :')}`; } }, owed: { late: (f) => (f.late ? '' : f.total_owed ? { before: 'Rien n’est en retard.' } : '') }, cheques: { bounced: (f) => (f.came_back_unpaid ? '' : { before: 'Aucun chèque n’est revenu impayé.' }) } },
  };
};

const en = (u) => {
  const { m, mx, n, d, list } = u, s = (k, one, many) => `${n(k)} ${k === 1 ? one : many}`, days = (k) => s(k, 'day', 'days'), WAY = { cash: ' in cash', card: ' by card', transfer: ' by transfer', cheque: ' by cheque' };
  const one = (x) => (x.late ? `${m(x.late)}, ${days(x.late_days)} late` : x.due ? `${m(x.owes)} to pay by ${d(x.due)}` : `${m(x.owes)}, since ${d(x.since)}`), brief = (x) => `${x.name} (${m(x.owes)}${x.late ? ', late' : x.due ? `, by ${d(x.due)}` : ''})`;
  const wait = (f) => (f.deliveries_waiting_for_your_ok ? ` ${f.deliveries_waiting_for_your_ok > 1 ? `**${n(f.deliveries_waiting_for_your_ok)} deliveries** are` : 'One delivery is'} still waiting for your OK in Stock.` : '');
  return {
    say: {
      owed(f) {
        if (f.supplier) {
          if (f.owes_you) return `It is **${f.supplier}** who owes you **${m(f.owes_you)}**, to take off their next bill.`;
          if (!f.you_owe) return `You owe **${f.supplier}** nothing, going by what is noted in Kiwi.`;
          const k = (f.open || []).length, all = f.late >= f.you_owe;
          return `You owe **${f.supplier}** **${m(f.you_owe)}**${k > 1 ? `, across ${s(k, 'bill', 'bills')}` : ''}.${f.late ? (all ? ` It is ${days(f.late_days)} late.` : ` Of that, **${m(f.late)}** is ${days(f.late_days)} late.`) : ''}${f.next_due ? ` ${f.late ? 'The rest is' : 'It is'} due by **${d(f.next_due)}**.` : f.late ? '' : ` ${k > 1 ? 'The oldest goes back to' : 'It goes back to'} ${d(f.since)}, with no agreed date.`}`;
        }
        const L = f.list || [], back = f.suppliers_owe_you ? ` On the other side, ${list(f.suppliers_owe_you.slice(0, 2).map((x) => `${x.name} owes you ${m(x.amount)}`))}.` : '';
        if (!f.total_owed) return `Kiwi sees nothing to pay to your suppliers. It only knows deliveries received in Stock and bills kept as “not paid yet”.${wait(f)}${back}`;
        if (f.until) return f.to_pay_by_then ? `By ${d(f.until)}, you have **${m(f.to_pay_by_then)}** to pay suppliers: ${list(L.slice(0, 4).map(brief))}.${f.without_agreed_date ? ` Another ${m(f.without_agreed_date)} has no agreed date.` : ''}` : `Nothing is due by ${d(f.until)}. You owe your suppliers **${m(f.total_owed)}** in all, ${f.without_agreed_date >= f.total_owed ? 'with no agreed date' : 'to pay later'}.`;
        if (L.length === 1) return `You owe **${m(f.total_owed)}** to **${L[0].name}**${L[0].late ? (L[0].late >= L[0].owes ? `, ${days(L[0].late_days)} late` : `, ${m(L[0].late)} of it ${days(L[0].late_days)} late`) : L[0].due ? `, due by ${d(L[0].due)}` : `, since ${d(L[0].since)}`}.${wait(f)}${back}`;
        return `You owe **${m(f.total_owed)}** to ${s(f.suppliers, 'supplier', 'suppliers')}. ${L[0].late || L[0].due ? 'Most urgent' : 'The largest'}: **${L[0].name}**, ${one(L[0])}. Then ${u.some(L.slice(1).map(brief), 3, (k) => s(k, 'other', 'others'), f.suppliers - L.length)}.${wait(f)}${back}`;
      },
      cheques(f) {
        const G = f.given_not_debited_yet, R = f.received_to_cash, B = f.came_back_unpaid, out = [], g = G && G.list[0], r = R && R.list[0];
        if (g) out.push(`${G.count > 1 ? `**${n(G.count)} cheques** you gave have not been debited yet, **${m(G.total)}** in all. The next one` : 'One cheque you gave has not been debited yet'}: ${m(g.amount)}${g.name ? ` to ${g.name}` : ''}${g.date_passed ? ', it can clear any day' : `, on **${d(g.date)}**`}.`);
        if (r) out.push(`To cash: **${m(R.total)}**${R.count > 1 ? `, ${n(R.count)} cheques` : r.name ? `, from ${r.name}` : ''}${r.at_the_bank ? ', already at the bank' : r.date_passed ? ', you can deposit it now' : `, from ${d(r.date)}`}.`);
        if (!g && !r && B && f.until) out.push(`No cheque ${G && !R ? 'given' : R && !G ? 'received' : ''} is pending by ${d(f.until)}.`.replace('  ', ' '));
        if (B) out.push(`Careful: ${B.count > 1 ? `**${n(B.count)} cheques** came back unpaid, **${m(B.total)}** in all` : `a cheque of **${m(B.total)}** came back unpaid`}${B.list[0].name ? ` (${list(B.list.slice(0, 3).map((x) => x.name))})` : ''}.`);
        return out.join(' ') || `No cheque ${G && !R ? 'given' : R && !G ? 'received' : ''} is pending${f.until ? ` by ${d(f.until)}` : ''}.`;
      },
      cash_ahead(f) {
        if (!f.total_to_pay) return `Kiwi sees nothing to pay by ${d(f.until)}.`; const A = `By ${d(f.until)}, you have **${m(f.total_to_pay)}** to pay${most(u, f, 'mostly')}.`, need = f.cash_needed_today_to_be_safe;
        if (f.enough == null && !known(f)) return `${A} I have no sales yet to tell what will come in: keep at least **${m(need)}** aside.`;
        if (f.enough == null) return `${A} Your sales should leave **${m(f.left_from_those_sales)}** once you have bought your goods again${chq(f) ? `, and ${m(chq(f))} of customer cheques should come in` : ''}. ${need ? `${spread(f) ? 'That is enough overall, but a lot falls at once: you need about' : 'So you need about'} **${m(need)}** today${f.needed_for && f.needed_for !== f.until ? `, to get past ${d(f.needed_for)}` : ''}. How much do you have, bank and till?` : 'That is enough to pay everything on time, even starting from zero.'}`;
        if (f.enough) return `${A} With ${m(f.cash_now)} today, you will make it: **${m(f.cash_left_after_everything)}** would be left.${f.tightest_day ? ` The tightest day is **${d(f.tightest_day)}**, with ${m(f.left_that_day)}.` : ''}`;
        return `${A} With ${m(f.cash_now)} today, you will be short of **${m(f.short_by)}** on **${d(f.short_on)}**. On the card, tap what is already paid or can wait: I work it out again.`;
      },
    },
    change(x, f) {
      if (x.pay) return `Payment of **${mx(x.amount)}** to **${x.pay}**${WAY[x.paid_by] || ''}${x.cheque_dated ? ` dated **${d(x.cheque_dated)}**` : ''}. ${x.more_than_owed ? `That is ${mx(x.more_than_owed)} more than you owe them: Kiwi keeps it as an advance.` : x.left_after ? `**${mx(x.left_after)}** will be left to pay them.` : 'You will owe them nothing more.'}${x.vat_recovered ? ` You can then recover ${mx(x.vat_recovered)} of VAT.` : ''} Check it, then save.`;
      const due = x.pay_before && x.pay_before !== NODAY; return `Bill of **${mx(x.bill_to_pay_later)}**${x.to === NOBODY ? '' : ` from **${x.to}**`}${x.for ? ` (${x.for})` : ''}, ${due ? `to pay by **${d(x.pay_before)}**` : 'not paid yet'}. ${f.warning ? 'Careful, you already owe this supplier the same amount: is it a second bill?' : `I keep it in what you owe${due ? ' and warn you before the date' : ''}. Check it, then save.`}`;
    },
    ask: {
      'no-cheques': (i) => (i.asked ? `No cheque in the name of **${i.asked}** in Kiwi.` : 'No cheque is noted in Kiwi. Enter them on the Cheques page and I watch their dates.'),
      'expense-unknown': (i) => `I find no expense for “${i.asked}”, neither at a supplier nor in your notes.${(i.suppliers || []).length ? ` Did you mean ${list(i.suppliers, 'or')}?` : ''}`,
      'supplier-unknown': (i) => `${i.asked ? `I cannot find **${i.asked}** among your suppliers.` : 'I cannot find this supplier.'}${(i.suppliers || []).length ? ` Yours: ${list(i.suppliers.slice(0, 8))}.` : ' You have none in Kiwi yet.'}`,
      'which-supplier': (i) => ((i.suppliers || []).length ? `Which supplier? ${list(i.suppliers.slice(0, 8), 'or')}.` : 'Which supplier? Give me the name.'),
    },
    signal: { owed: (x) => (x.late ? [`${m(x.amount)} late with ${x.first}`, `for ${days(x.late)}${x.more ? `, and ${s(x.more, 'other supplier is waiting', 'other suppliers are waiting')}` : ''}`, 'See'] : [`${m(x.amount)} to pay ${x.first}`, x.days <= 0 ? 'due today' : x.days === 1 ? 'due tomorrow' : `by ${d(x.due)}`, 'See']),
      cheque: (x) => (x.given ? [`Cheque of ${m(x.amount)} to ${x.first}`, `it can be cashed ${x.days <= 0 ? 'from today' : x.days === 1 ? 'from tomorrow' : `from ${d(x.due)}`}: the money must be in the bank`, 'See'] : [`Cheque of ${m(x.amount)} from ${x.first}`, `its date has come, take it to the bank${x.more ? `, with ${s(x.more, 'other', 'others')}` : ''}`, 'See']) },
    first: { cash_ahead: { bills: (f) => { if (!f.total_to_pay) return ''; const L = lateOne(f); return `By ${d(f.until)}, you have **${m(f.total_to_pay)}** to pay: ${heavy(u, f, (x) => `${x} of other costs`)}.${L ? ` Most urgent: **${L.what}**, ${m(L.amount)}, ${days(L.late)} late.` : ''}${soon(u, f, 'Right after that:')}`; } }, owed: { late: (f) => (f.late ? '' : f.total_owed ? { before: 'Nothing is late.' } : '') }, cheques: { bounced: (f) => (f.came_back_unpaid ? '' : { before: 'No cheque came back unpaid.' }) } },
  };
};

const ar = (u) => {
  const { m, mx, n, d, list } = u, s = (k, a, b, few, many) => (k === 1 ? a : k === 2 ? b : `${n(k)} ${k % 100 >= 3 && k % 100 <= 10 ? few : many}`), days = (k) => s(k, 'يوم واحد', 'يومين', 'أيام', 'يوما'), bills = (k) => s(k, 'فاتورة واحدة', 'فاتورتين', 'فواتير', 'فاتورة'), WAY = { cash: ' نقدا', card: ' بالبطاقة', transfer: ' بتحويل', cheque: ' بشيك' };
  const to = (k) => (k === 1 ? 'لمورد واحد' : k === 2 ? 'لموردين اثنين' : `لـ${s(k, '', '', 'موردين', 'موردا')}`), one = (x) => (x.late ? `${m(x.late)} متأخرة منذ ${days(x.late_days)}` : x.due ? `${m(x.owes)} قبل ${d(x.due)}` : `${m(x.owes)} منذ ${d(x.since)}`), brief = (x) => `${x.name} (${m(x.owes)}${x.late ? '، متأخرة' : x.due ? `، قبل ${d(x.due)}` : ''})`;
  const wait = (f) => (f.deliveries_waiting_for_your_ok ? ` ${s(f.deliveries_waiting_for_your_ok, 'توصيلة واحدة تنتظر', 'توصيلتان تنتظران', 'توصيلات تنتظر', 'توصيلة تنتظر')} موافقتك في المخزون.` : '');
  return {
    say: {
      owed(f) {
        if (f.supplier) {
          if (f.owes_you) return `**${f.supplier}** هو من عليه لك **${m(f.owes_you)}**، تخصمها من فاتورته القادمة.`;
          if (!f.you_owe) return `ليس عليك شيء لـ **${f.supplier}** حسب ما هو مسجل في Kiwi.`;
          const k = (f.open || []).length, all = f.late >= f.you_owe;
          return `عليك **${m(f.you_owe)}** لـ **${f.supplier}**${k > 1 ? `، في ${bills(k)}` : ''}.${f.late ? (all ? ` وقد تأخرت ${days(f.late_days)}.` : ` منها **${m(f.late)}** متأخرة منذ ${days(f.late_days)}.`) : ''}${f.next_due ? ` ${f.late ? 'وآخر أجل للباقي' : 'آخر أجل'} **${d(f.next_due)}**.` : f.late ? '' : ` ${k > 1 ? 'أقدمها منذ' : 'منذ'} ${d(f.since)}، دون أجل متفق عليه.`}`;
        }
        const L = f.list || [], back = f.suppliers_owe_you ? ` وبالمقابل، ${list(f.suppliers_owe_you.slice(0, 2).map((x) => `لك عند ${x.name} ${m(x.amount)}`))}.` : '';
        if (!f.total_owed) return `لا يرى Kiwi أي مبلغ عليك للموردين. لا يعرف إلا السلع التي استلمتها في المخزون والفواتير التي سجلتها «لم تؤد بعد».${wait(f)}${back}`;
        if (f.until) return f.to_pay_by_then ? `إلى غاية ${d(f.until)}، عليك أداء **${m(f.to_pay_by_then)}** للموردين: ${list(L.slice(0, 4).map(brief))}.${f.without_agreed_date ? ` وهناك ${m(f.without_agreed_date)} أخرى دون أجل متفق عليه.` : ''}` : `لا شيء يحل أجله إلى غاية ${d(f.until)}. عليك للموردين **${m(f.total_owed)}** في المجموع، ${f.without_agreed_date >= f.total_owed ? 'دون أجل متفق عليه' : 'تؤديها لاحقا'}.`;
        if (L.length === 1) return `عليك **${m(f.total_owed)}** لـ **${L[0].name}**${L[0].late ? (L[0].late >= L[0].owes ? `، متأخرة منذ ${days(L[0].late_days)}` : `، منها ${m(L[0].late)} متأخرة منذ ${days(L[0].late_days)}`) : L[0].due ? `، وآخر أجل ${d(L[0].due)}` : `، منذ ${d(L[0].since)}`}.${wait(f)}${back}`;
        return `عليك **${m(f.total_owed)}** ${to(f.suppliers)}. ${L[0].late || L[0].due ? 'الأكثر استعجالا' : 'أكبر مبلغ'}: **${L[0].name}**، ${one(L[0])}. ثم ${u.some(L.slice(1).map(brief), 3, (k) => s(k, 'مورد آخر', 'موردان آخران', 'موردين آخرين', 'موردا آخر'), f.suppliers - L.length)}.${wait(f)}${back}`;
      },
      cheques(f) {
        const G = f.given_not_debited_yet, R = f.received_to_cash, B = f.came_back_unpaid, out = [], g = G && G.list[0], r = R && R.list[0], C = (k) => s(k, 'شيك واحد', 'شيكان', 'شيكات', 'شيكا');
        if (g) out.push(`${G.count > 1 ? `**${C(G.count)}** ${G.count === 2 ? 'سلمتهما ولم يخصما' : 'سلمتها ولم تخصم'} بعد، بمجموع **${m(G.total)}**. ${G.count === 2 ? 'أقربهما' : 'أقربها'}` : 'شيك واحد سلمته ولم يخصم بعد'}: ${m(g.amount)}${g.name ? ` لـ ${g.name}` : ''}${g.date_passed ? '، وقد يخصم في أي وقت' : `، يوم **${d(g.date)}**`}.`);
        if (r) out.push(`للاستخلاص: **${m(R.total)}**${R.count > 1 ? `، ${C(R.count)}` : r.name ? `، من ${r.name}` : ''}${r.at_the_bank ? '، وهو الآن في البنك' : r.date_passed ? '، يمكنك إيداعه الآن' : `، ابتداء من ${d(r.date)}`}.`);
        if (!g && !r && B && f.until) out.push(`لا يوجد أي شيك ${G && !R ? 'سلمته' : R && !G ? 'استلمته' : ''} في الانتظار إلى غاية ${d(f.until)}.`.replace('  ', ' '));
        if (B) out.push(`انتبه: ${B.count > 1 ? `**${C(B.count)}** ${B.count === 2 ? 'رجعا' : 'رجعت'} دون أداء، بمجموع **${m(B.total)}**` : `شيك بمبلغ **${m(B.total)}** رجع دون أداء`}${B.list[0].name ? ` (${list(B.list.slice(0, 3).map((x) => x.name))})` : ''}.`);
        return out.join(' ') || `لا يوجد أي شيك ${G && !R ? 'سلمته' : R && !G ? 'استلمته' : ''} في الانتظار${f.until ? ` إلى غاية ${d(f.until)}` : ''}.`;
      },
      cash_ahead(f) {
        if (!f.total_to_pay) return `لا يرى Kiwi أي أداء إلى غاية ${d(f.until)}.`; const A = `إلى غاية ${d(f.until)}، عليك أداء **${m(f.total_to_pay)}**${most(u, f, 'أهمها')}.`, need = f.cash_needed_today_to_be_safe;
        if (f.enough == null && !known(f)) return `${A} لا توجد مبيعات بعد لأتوقع ما سيدخل: احتفظ بـ **${m(need)}** على الأقل.`;
        if (f.enough == null) return `${A} ستترك لك المبيعات تقريبا **${m(f.left_from_those_sales)}** بعد شراء السلع من جديد${chq(f) ? `، ويفترض أن تدخل ${m(chq(f))} من شيكات الزبناء` : ''}. ${need ? `${spread(f) ? 'وهذا يكفي في المجموع، لكن أداءات كثيرة تحل دفعة واحدة: تحتاج اليوم حوالي' : 'تحتاج إذن اليوم حوالي'} **${m(need)}**${f.needed_for && f.needed_for !== f.until ? ` لتمر من يوم ${d(f.needed_for)} بأمان` : ''}. كم لديك الآن، في البنك والصندوق؟` : 'وهذا يكفي لأداء كل شيء في وقته، حتى لو بدأت من الصفر.'}`;
        if (f.enough) return `${A} بـ ${m(f.cash_now)} اليوم، المبلغ كاف: يبقى لك **${m(f.cash_left_after_everything)}**.${f.tightest_day ? ` أضيق يوم هو **${d(f.tightest_day)}**، يبقى لك فيه ${m(f.left_that_day)}.` : ''}`;
        return `${A} بـ ${m(f.cash_now)} اليوم، سينقصك **${m(f.short_by)}** يوم **${d(f.short_on)}**. المس في البطاقة ما أديته أو ما يمكن تأجيله وأعيد الحساب.`;
      },
    },
    change(x, f) {
      if (x.pay) return `أداء **${mx(x.amount)}** لـ **${x.pay}**${WAY[x.paid_by] || ''}${x.cheque_dated ? ` مؤرخ في **${d(x.cheque_dated)}**` : ''}. ${x.more_than_owed ? `هذا أكثر مما عليك بـ ${mx(x.more_than_owed)}: يحتفظ به Kiwi كتسبيق.` : x.left_after ? `يبقى عليك له **${mx(x.left_after)}**.` : 'لن يبقى عليك له شيء.'}${x.vat_recovered ? ` ويمكنك استرجاع ${mx(x.vat_recovered)} من الضريبة على القيمة المضافة.` : ''} تحقق ثم سجّله.`;
      const due = x.pay_before && x.pay_before !== NODAY; return `فاتورة بمبلغ **${mx(x.bill_to_pay_later)}**${x.to === NOBODY ? '' : ` من **${x.to}**`}${x.for ? ` (${x.for})` : ''}، ${due ? `آخر أجل لأدائها **${d(x.pay_before)}**` : 'لم تؤد بعد'}. ${f.warning ? 'انتبه، عليك نفس المبلغ لهذا المورد: هل هي فاتورة ثانية؟' : `أحتفظ بها ضمن ما عليك${due ? ' وأنبهك قبل الأجل' : ''}. تحقق ثم سجّلها.`}`;
    },
    ask: {
      'no-cheques': (i) => (i.asked ? `لا يوجد في Kiwi أي شيك باسم **${i.asked}**.` : 'لا يوجد أي شيك مسجل في Kiwi. أدخلها في صفحة الشيكات وأراقب تواريخها.'),
      'expense-unknown': (i) => `لا أجد أي مصروف على «${i.asked}»، لا عند مورد ولا في ملاحظاتك.${(i.suppliers || []).length ? ` هل تقصد ${list(i.suppliers, 'ou')}؟` : ''}`,
      'supplier-unknown': (i) => `${i.asked ? `لا أجد **${i.asked}** بين مورديك.` : 'لا أجد هذا المورد.'}${(i.suppliers || []).length ? ` موردوك: ${list(i.suppliers.slice(0, 8))}.` : ' لا يوجد أي مورد في Kiwi بعد.'}`,
      'which-supplier': (i) => ((i.suppliers || []).length ? `أي مورد؟ ${list(i.suppliers.slice(0, 8), 'ou')}.` : 'أي مورد؟ أعطني اسمه.'),
    },
    signal: { owed: (x) => (x.late ? [`${m(x.amount)} متأخرة عند ${x.first}`, `منذ ${days(x.late)}${x.more ? `، و${s(x.more, 'مورد آخر ينتظر', 'موردان آخران ينتظران', 'موردين آخرين ينتظرون', 'موردا آخر ينتظرون')}` : ''}`, 'عرض'] : [`${m(x.amount)} تؤديها لـ ${x.first}`, x.days <= 0 ? 'أجلها اليوم' : x.days === 1 ? 'أجلها غدا' : `آخر أجل ${d(x.due)}`, 'عرض']),
      cheque: (x) => (x.given ? [`شيك بمبلغ ${m(x.amount)} لـ ${x.first}`, `يمكن سحبه ${x.days <= 0 ? 'ابتداء من اليوم' : x.days === 1 ? 'ابتداء من الغد' : `ابتداء من ${d(x.due)}`}، فليكن المال في البنك`, 'عرض'] : [`شيك بمبلغ ${m(x.amount)} من ${x.first}`, `حان تاريخه، أودعه في البنك${x.more ? `، ومعه ${s(x.more, 'شيك آخر', 'شيكان آخران', 'شيكات أخرى', 'شيكا آخر')}` : ''}`, 'عرض']) },
    first: { cash_ahead: { bills: (f) => { if (!f.total_to_pay) return ''; const L = lateOne(f); return `إلى غاية ${d(f.until)}، عليك أداء **${m(f.total_to_pay)}**: ${heavy(u, f, (x) => `${x} لمصاريف أخرى`)}.${L ? ` الأكثر استعجالا: **${L.what}**، ${m(L.amount)}، متأخرة بـ ${days(L.late)}.` : ''}${soon(u, f, 'وبعد ذلك مباشرة:')}`; } }, owed: { late: (f) => (f.late ? '' : f.total_owed ? { before: 'لا شيء متأخر.' } : '') }, cheques: { bounced: (f) => (f.came_back_unpaid ? '' : { before: 'لم يرجع أي شيك دون أداء.' }) } },
  };
};

const darija = (az) => (u) => {
  const { m, mx, n, d, cap, list } = u, t = (a, b) => (az ? b : a), few = (k, one, two, some, many) => (k === 1 ? one : k === 2 ? two : `${n(k)} ${k <= 10 ? some : many}`), days = (k) => few(k, t('نهار واحد', 'nhar wa7ed'), t('يومين', 'youmayn'), t('أيام', 'iyam'), t('يوم', 'youm')), F = (k) => few(k, t('فورنيسور واحد', 'fournisseur wa7ed'), t('جوج فورنيسورات', 'jouj fournisseurs'), t('د الفورنيسورات', 'd les fournisseurs'), t('فورنيسور', 'fournisseur')), bills = (k) => few(k, t('فاكتورة وحدة', 'facture we7da'), t('جوج فاكتورات', 'jouj factures'), t('د الفاكتورات', 'd les factures'), t('فاكتورة', 'facture'));
  const WAY = { cash: t(' كاش', ' cash'), card: t(' بالكارط', ' b la carte'), transfer: t(' بالفيرمون', ' b virement'), cheque: t(' بالشيك', ' b chèque') }, late = t('معطلة', 'm3ettla'), before = t('قبل', '9bel');
  const one = (x) => (x.late ? `${m(x.late)} ${late} ${days(x.late_days)}` : x.due ? `${m(x.owes)} ${before} ${d(x.due)}` : `${m(x.owes)} ${t('من', 'men')} ${d(x.since)}`), brief = (x) => `${x.name} (${m(x.owes)}${x.late ? `, ${late}` : x.due ? `, ${before} ${d(x.due)}` : ''})`;
  const wait = (f) => (f.deliveries_waiting_for_your_ok ? ` ${t('كاين', 'Kayn')} ${few(f.deliveries_waiting_for_your_ok, t('ليفريزون وحدة كتسنى', 'livraison we7da katsenna'), t('جوج ليفريزونات كيتسناو', 'jouj livraisons kaytsennaw'), t('د الليفريزونات كيتسناو', 'd les livraisons kaytsennaw'), t('ليفريزون كيتسناو', 'livraison kaytsennaw'))} ${t('الموافقة ديالك ف السطوك', 'lmouwaf9a dyalek f stock')}.` : '');
  return {
    say: {
      owed(f) {
        if (f.supplier) {
          if (f.owes_you) return `**${f.supplier}** ${t('هو اللي كتسالو', 'howa li katsalou')} **${m(f.owes_you)}**, ${t('حيدها من الفاكتورة الجاية', '7eyyedha men la facture jaya')}.`;
          if (!f.you_owe) return `${t('ما كيسالك والو', 'Ma kaysalek walou')} **${f.supplier}**, ${t('على حساب داكشي اللي مقيد ف Kiwi', '3la 7sab dakchi li m9eyyed f Kiwi')}.`;
          const k = (f.open || []).length, all = f.late >= f.you_owe;
          return `**${f.supplier}** ${t('كيسالك', 'kaysalek')} **${m(f.you_owe)}**${k > 1 ? `, ${t('ف', 'f')} ${bills(k)}` : ''}.${f.late ? (all ? ` ${t('تعطلتي عليها', 'T3ettelti 3liha')} ${days(f.late_days)}.` : ` ${t('فيها', 'Fiha')} **${m(f.late)}** ${late} ${days(f.late_days)}.`) : ''}${f.next_due ? ` ${f.late ? t('والباقي خاصو يتخلص قبل', 'W lba9i khassou ytkhelles 9bel') : t('خاصها تخلص قبل', 'Khassha tkhelles 9bel')} **${d(f.next_due)}**.` : f.late ? '' : ` ${t('من', 'Men')} ${d(f.since)}, ${t('بلا ما تتفقو على نهار', 'bla ma tettaf9ou 3la nhar')}.`}`;
        }
        const L = f.list || [], back = f.suppliers_owe_you ? ` ${t('ومن الجهة الأخرى', 'W men jiha khra')}, ${list(f.suppliers_owe_you.slice(0, 2).map((x) => `${t('كتسال', 'katsal')} ${x.name} ${m(x.amount)}`))}.` : '';
        if (!f.total_owed) return `${t('Kiwi ما كيشوف والو خاصو يتخلص للفورنيسورات. كيعرف غير السلعة اللي دخلات ف السطوك والفاكتورات اللي قيدتي «باقي ما تخلصات»', 'Kiwi ma kaychouf walou khassou ytkhelles l les fournisseurs. Kay3ref ghir sel3a li dekhlat f stock w les factures li 9eyyedti « ba9i ma tkhelsat »')}.${wait(f)}${back}`;
        if (f.until) return f.to_pay_by_then ? `${t('حتى لـ', '7ta l')} ${d(f.until)}, ${t('خاصك تخلص', 'khassek tkhelles')} **${m(f.to_pay_by_then)}** ${t('للفورنيسورات', 'l les fournisseurs')}: ${list(L.slice(0, 4).map(brief))}.${f.without_agreed_date ? ` ${t('وكاين', 'W kayn')} ${m(f.without_agreed_date)} ${t('أخرى بلا نهار متفق عليه', 'khra bla nhar mettafe9 3lih')}.` : ''}` : `${t('ما كاين والو حتى لـ', 'Ma kayn walou 7ta l')} ${d(f.until)}. ${t('كيسالوك ف المجموع', 'Kaysalouk f lmejmou3')} **${m(f.total_owed)}**, ${f.without_agreed_date >= f.total_owed ? t('بلا نهار متفق عليه', 'bla nhar mettafe9 3lih') : t('تخلصها من بعد', 'tkhellesha men be3d')}.`;
        if (L.length === 1) return `**${L[0].name}** ${t('كيسالك', 'kaysalek')} **${m(f.total_owed)}**${L[0].late ? (L[0].late >= L[0].owes ? `, ${late} ${days(L[0].late_days)}` : `, ${t('فيها', 'fiha')} ${m(L[0].late)} ${late} ${days(L[0].late_days)}`) : L[0].due ? `, ${t('خاصها تخلص قبل', 'khassha tkhelles 9bel')} ${d(L[0].due)}` : `, ${t('من', 'men')} ${d(L[0].since)}`}.${wait(f)}${back}`;
        return `${t('كيسالوك', 'Kaysalouk')} **${m(f.total_owed)}**: ${F(f.suppliers)}. ${L[0].late || L[0].due ? t('اللي مزروب', 'Li mezroub') : t('اللي كيسالك كتر', 'Li kaysalek kter')}: **${L[0].name}**, ${one(L[0])}. ${t('ومن بعد', 'W men be3d')} ${u.some(L.slice(1).map(brief), 3, (k) => few(k, t('واحد آخر', 'wa7ed akhor'), t('جوج آخرين', 'jouj khrin'), t('آخرين', 'khrin'), t('آخرين', 'khrin')), f.suppliers - L.length)}.${wait(f)}${back}`;
      },
      cheques(f) {
        const G = f.given_not_debited_yet, R = f.received_to_cash, B = f.came_back_unpaid, out = [], g = G && G.list[0], r = R && R.list[0], C = (k) => few(k, t('شيك واحد', 'chèque wa7ed'), t('جوج شيكات', 'jouj chèques'), t('د الشيكات', 'd les chèques'), t('شيك', 'chèque'));
        if (g) out.push(`${G.count > 1 ? `**${C(G.count)}** ${t('عطيتيهم وباقي ما دازو', '3titihom w ba9i ma dazou')}, **${m(G.total)}** ${t('ف المجموع. اللول', 'f lmejmou3. Lewel')}` : t('شيك واحد عطيتيه وباقي ما داز', 'Chèque wa7ed 3titih w ba9i ma daz')}: ${m(g.amount)}${g.name ? ` ${t('لـ', 'l')} ${g.name}` : ''}${g.date_passed ? t('، يقدر يدوز ف أي وقت', ', y9der ydouz f ay we9t') : `, ${t('نهار', 'nhar')} **${d(g.date)}**`}.`);
        if (r) out.push(`${t('خاصهم يتصرفو', 'Khasshom ytserfou')}: **${m(R.total)}**${R.count > 1 ? `, ${C(R.count)}` : r.name ? `, ${t('من عند', 'men 3end')} ${r.name}` : ''}${r.at_the_bank ? t('، راه ف البنكة', ', rah f lbanka') : r.date_passed ? t('، تقدر تحطو دابا', ', t9der t7ettou daba') : `, ${t('من', 'men')} ${d(r.date)}`}.`);
        if (!g && !r && B && f.until) out.push(`${t('ما كاين حتى شيك كيتسنى', 'Ma kayn 7ta chèque kaytsenna')} ${t('حتى لـ', '7ta l')} ${d(f.until)}.`);
        if (B) out.push(`${t('رد البال', 'Red lbal')}: ${B.count > 1 ? `**${C(B.count)}** ${t('رجعو بلا خلاص', 'rej3ou bla khlas')}, **${m(B.total)}**` : `${t('شيك ديال', 'chèque dyal')} **${m(B.total)}** ${t('رجع بلا خلاص', 'rje3 bla khlas')}`}${B.list[0].name ? ` (${list(B.list.slice(0, 3).map((x) => x.name))})` : ''}.`);
        return out.map(cap).join(' ') || `${t('ما كاين حتى شيك كيتسنى', 'Ma kayn 7ta chèque kaytsenna')}${f.until ? ` ${t('حتى لـ', '7ta l')} ${d(f.until)}` : ''}.`;
      },
      cash_ahead(f) {
        if (!f.total_to_pay) return `${t('Kiwi ما كيشوف والو خاصو يتخلص حتى لـ', 'Kiwi ma kaychouf walou khassou ytkhelles 7ta l')} ${d(f.until)}.`; const A = `${t('حتى لـ', '7ta l')} ${d(f.until)}, ${t('خاصك تخلص', 'khassek tkhelles')} **${m(f.total_to_pay)}**${most(u, f, t('خصوصا', 'khoussoussan'))}.`, need = f.cash_needed_today_to_be_safe, W = `${t('بـ', 'B')} ${m(f.cash_now)} ${t('اليوم', 'lyouma')}`;
        if (f.enough == null && !known(f)) return cap(`${A} ${t('باقي ما كاين بيع باش نعرف شنو غادي يدخل: خلي على جنب على الأقل', 'Ba9i ma kayn bi3 bach n3ref chno ghadi ydkhel: khelli 3la jenb 3la l2a9al')} **${m(need)}**.`);
        if (f.enough == null) return cap(`${A} ${t('البيع غادي يخلي ليك تقريبا', 'Lbi3 ghadi ykhelli lik ta9riban')} **${m(f.left_from_those_sales)}** ${t('من بعد ما تشري السلعة', 'men be3d ma techri sel3a')}${chq(f) ? `, ${t('وخاص يدخلو', 'w khass ydkhlou')} ${m(chq(f))} ${t('ديال شيكات الكليان', 'dyal les chèques dyal les clients')}` : ''}. ${need ? `${spread(f) ? t('هادشي كيكفي ف المجموع، ولكن بزاف كيطيح ف دقة وحدة: خاصك اليوم شي', 'Hadchi kaykfi f lmejmou3, walakin bezzaf kayti7 f de99a we7da: khassek lyouma chi') : t('إيوا خاصك اليوم شي', 'Iwa khassek lyouma chi')} **${m(need)}**${f.needed_for && f.needed_for !== f.until ? ` ${t('باش تدوز نهار', 'bach tdouz nhar')} ${d(f.needed_for)}` : ''}. ${t('شحال عندك دابا، ف البنكة والصندوق؟', 'Ch7al 3endek daba, f lbanka w lcaisse?')}` : t('هادشي كيكفي باش تخلص كلشي ف الوقت، واخا تبدا من الزيرو.', 'Hadchi kaykfi bach tkhelles kolchi f lwe9t, wakha tebda men zéro.')}`);
        if (f.enough) return cap(`${A} ${W}, ${t('كافي: غادي يبقى ليك', 'kafi: ghadi yb9a lik')} **${m(f.cash_left_after_everything)}**.${f.tightest_day ? ` ${t('النهار المزير هو', 'Nhar lmzeyyer howa')} **${d(f.tightest_day)}**, ${t('كيبقى ليك فيه', 'kayb9a lik fih')} ${m(f.left_that_day)}.` : ''}`);
        return cap(`${A} ${W}, ${t('غادي ينقصك', 'ghadi yne9sek')} **${m(f.short_by)}** ${t('نهار', 'nhar')} **${d(f.short_on)}**. ${t('كليكي ف الفيش على اللي خلصتيه ولا اللي يقدر يتسنى، ونعاود الحساب', 'Cliki f la fiche 3la li khelsstih wla li y9der ytsenna, w n3awed l7sab')}.`);
      },
    },
    change(x, f) {
      if (x.pay) return `${t('خلاص ديال', 'Khlas dyal')} **${mx(x.amount)}** ${t('لـ', 'l')} **${x.pay}**${WAY[x.paid_by] || ''}${x.cheque_dated ? ` ${t('ديال نهار', 'dyal nhar')} **${d(x.cheque_dated)}**` : ''}. ${x.more_than_owed ? `${t('هادا كتر من اللي كيسالك بـ', 'Hada kter men li kaysalek b')} ${mx(x.more_than_owed)}: ${t('كيبقى تسبيق', 'kayb9a tesbi9')}.` : x.left_after ? `${t('غادي يبقى كيسالك', 'Ghadi yb9a kaysalek')} **${mx(x.left_after)}**.` : t('ما غادي يبقى كيسالك والو.', 'Ma ghadi yb9a kaysalek walou.')}${x.vat_recovered ? ` ${t('وتقدر ترجع', 'W t9der trejje3')} ${mx(x.vat_recovered)} ${t('ديال TVA', 'dyal TVA')}.` : ''} ${t('شوفو واش مزيان وسجلو.', 'Choufou wach mezyan w sejjlou.')}`;
      const due = x.pay_before && x.pay_before !== NODAY; return `${t('فاكتورة ديال', 'Facture dyal')} **${mx(x.bill_to_pay_later)}**${x.to === NOBODY ? '' : ` ${t('من عند', 'men 3end')} **${x.to}**`}${x.for ? ` (${x.for})` : ''}, ${due ? `${t('خاصها تخلص قبل', 'khassha tkhelles 9bel')} **${d(x.pay_before)}**` : t('باقي ما تخلصات', 'ba9i ma tkhelsat')}. ${f.warning ? t('رد البال، هاد المورد ديجا كيسالك نفس المبلغ: واش فاكتورة ثانية؟', 'Red lbal, had fournisseur déjà kaysalek nefs lmeblegh: wach facture tanya?') : `${t('غادي نخليها ف اللي كيسالوك', 'Ghadi nkhelliha f li kaysalouk')}${due ? t(' ونعلمك قبل النهار', ' w n3elmek 9bel nhar') : ''}. ${t('شوفها وسجلها.', 'Choufha w sejjelha.')}`}`;
    },
    ask: {
      'no-cheques': (i) => (i.asked ? `${t('ما كاين حتى شيك باسم', 'Ma kayn 7ta chèque b smiyt')} **${i.asked}** ${t('ف Kiwi', 'f Kiwi')}.` : t('ما كاين حتى شيك مقيد ف Kiwi. دخلهم ف صفحة الشيكات ونبقى حاضي التواريخ ديالهم.', 'Ma kayn 7ta chèque m9eyyed f Kiwi. Dekhelhom f la page Chèques w nb9a 7adi les dates dyalhom.')),
      'expense-unknown': (i) => `${t('ما لقيت حتى مصروف على', 'Ma l9it 7ta mesrouf 3la')} « ${i.asked} »${t('، ', ', ')}${t('لا عند شي فورنيسور ولا ف النوتات ديالك', 'la 3end chi fournisseur la f les notes dyalek')}.${(i.suppliers || []).length ? ` ${t('واش كتقصد', 'Wach bghiti')} ${list(i.suppliers, 'ou')}${t('؟', '?')}` : ''}`,
      'supplier-unknown': (i) => `${i.asked ? `${t('ما لقيتش', 'Ma l9itch')} **${i.asked}** ${t('عند الفورنيسورات ديالك', '3end les fournisseurs dyalek')}.` : t('ما لقيتش هاد المورد.', 'Ma l9itch had fournisseur.')}${(i.suppliers || []).length ? ` ${t('عندك', '3endek')} ${list(i.suppliers.slice(0, 8))}.` : t(' باقي ما عندك حتى واحد ف Kiwi.', ' Ba9i ma 3endek 7ta wa7ed f Kiwi.')}`,
      'which-supplier': (i) => ((i.suppliers || []).length ? `${t('شمن مورد؟', 'Chmen fournisseur?')} ${list(i.suppliers.slice(0, 8), 'ou')}.` : t('شمن مورد؟ عطيني سميتو.', 'Chmen fournisseur? 3tini smiytou.')),
    },
    row: { owed: (x) => (x.late ? `**${m(x.amount)} ${late} ${t('عند', '3end')} ${x.first}**: ${days(x.late)}${x.more ? `, ${t('وكاين', 'w kayn')} ${F(x.more)} ${t('كيتسنى', 'kaytsenna')}` : ''}` : `**${t('خلص', 'Khelles')} ${m(x.amount)} ${t('لـ', 'l')} ${x.first}**: ${x.days <= 0 ? t('الأجل اليوم', 'délai lyouma') : x.days === 1 ? t('الأجل غدا', 'délai ghedda') : `${before} ${d(x.due)}`}`),
      cheque: (x) => (x.given ? `**${t('شيك ديال', 'Chèque dyal')} ${m(x.amount)} ${t('لـ', 'l')} ${x.first}**: ${t('يقدر يدوز', 'y9der ydouz')} ${x.days <= 0 ? t('من اليوم', 'men lyouma') : x.days === 1 ? t('من غدا', 'men ghedda') : `${t('من', 'men')} ${d(x.due)}`}، ${t('خاص الفلوس يكونو فالبنك', 'khass lflous ykounou f lbanka')}` : `**${t('شيك ديال', 'Chèque dyal')} ${m(x.amount)} ${t('من عند', 'mn 3end')} ${x.first}**: ${t('وصل النهار ديالو، حطو فالبنك', 'wsel nharou, 7ettou f lbanka')}`) },
    first: { cash_ahead: { bills: (f) => { if (!f.total_to_pay) return ''; const L = lateOne(f); return cap(`${t('حتى لـ', '7ta l')} ${d(f.until)}, ${t('خاصك تخلص', 'khassek tkhelles')} **${m(f.total_to_pay)}**: ${heavy(u, f, (x) => `${x} ${t('ديال مصاريف خرين', 'dyal masarif khrin')}`)}.${L ? ` ${t('اللي مزروب', 'Li mezroub')}: **${L.what}**, ${m(L.amount)}, ${t('معطلة بـ', 'm3etla b')} ${days(L.late)}.` : ''}${soon(u, f, t('ومن وراها نيشان:', 'W men wraha nichan:'))}`); } }, owed: { late: (f) => (f.late ? '' : f.total_owed ? { before: t('ما كاين والو معطل.', 'Ma kayn walou m3ettel.') } : '') }, cheques: { bounced: (f) => (f.came_back_unpaid ? '' : { before: t('ما رجع حتى شيك بلا خلاص.', 'Ma rje3 7ta chèque bla khlas.') }) } },
  };
};
export const OWED = { fr, en, ar, dj: darija(false), az: darija(true) };
