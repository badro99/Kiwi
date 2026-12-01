/* Kiwi · account-plan.js · l'abonnement d'un vrai compte, tel que le serveur
 * le tient (Fable, 30 nov. 2026).
 *
 * « Mon Kiwi » nommait la formule et rien d'autre : ni prix, ni cycle, ni date
 * de la prochaine échéance, et la carte apparaissait d'un coup, vide puis
 * remplie, pendant que la configuration arrivait. Ici :
 *   - card()     la carte « Abonnement » d'un compte réel : formule, montant
 *                par mois (le prix convenu quand God Mode en a posé un, sinon
 *                le tarif public du palier), cycle, prochaine échéance ou fin
 *                d'essai, date de début ; un squelette tant que la
 *                configuration n'est pas là, remplacé sur place à son arrivée ;
 *   - schedule() l'échéancier que le contrat implique (périodes passées et
 *                prochaine échéance) sur la page Facturation. Ce n'est pas une
 *                liste de factures : Kiwi n'en garde pas dans D1, l'écran le
 *                dit et renvoie au support pour une copie ;
 *   - compare()  sous chaque formule de « Changer de formule », l'écart de prix
 *                avec la formule actuelle et ce qu'on gagne ou ce qu'on perd.
 * Le contrat vient de GET /api/config (`contract`, propriétaire seulement,
 * functions/api/_subscription-contract.js), copié dans KiwiConfig.contract. */
(function () {
  'use strict';
  const COPY = {
    fr: {
      subscription: 'Abonnement', plan: 'Formule', amount: 'Montant', cycle: 'Facturation', monthly: 'Mensuelle', annual: 'Annuelle',
      renews: 'Prochaine échéance', ends: 'Fin du contrat', trialUntil: 'Essai gratuit jusqu’au', trialLeft: (n) => (n === 1 ? 'dernier jour' : `${n} jours restants`), trialOver: 'terminé', agreed: 'tarif convenu', perYear: '/an', yourPrice: 'Votre tarif : ', askCopy: 'Une copie de facture', byWhatsapp: 'WhatsApp', byMail: 'E-mail', amountNow: 'Montant', since: 'Client depuis', perMo: '/mois',
      annualPaid: (total) => `payé à l’année, soit ${total}`, annualAgreed: 'Tarif annuel convenu avec Kiwi',
      noContract: 'Le cycle et les dates de votre contrat ne sont pas encore renseignés. L’équipe Kiwi les complète à l’activation.',
      loading: 'Chargement de votre abonnement',
      schedTitle: 'Échéancier de votre abonnement', schedSub: 'Calculé d’après votre contrat. Les factures Kiwi vous sont envoyées par l’équipe Kiwi : pour une copie, écrivez au support.',
      period: 'Période', due: 'Montant', state: 'État', current: 'En cours', past: 'Passée', next: 'Prochaine échéance', schedEmpty: 'Aucune période à afficher tant que le début du contrat et son cycle ne sont pas renseignés.',
      more: (n) => `+${n} MAD/mois de plus`, less: (n) => `${n} MAD/mois de moins`, gain: (n) => (n === 1 ? '1 fonction en plus' : `${n} fonctions en plus`), lose: 'Vous perdez :', andMore: (n) => `et ${n} autres`, samePrice: 'Même prix',
      onAnnual: (p) => `En annuel : ${p}/mois`, monthlyOnly: (p) => `${p}/mois, sans formule annuelle`, moreBy: (m) => `soit ${m} de plus`, lessBy: (m) => `soit ${m} de moins`, sameBy: 'même prix',
      rowAsk: 'Demander la facture', rowAskLabel: (p) => `Demander la facture de la période ${p}`, rowAskText: (p) => `Bonjour, pouvez-vous m’envoyer la facture Kiwi de la période ${p} ? Merci.`,
    },
    en: {
      subscription: 'Subscription', plan: 'Plan', amount: 'Amount', cycle: 'Billing', monthly: 'Monthly', annual: 'Yearly',
      renews: 'Next renewal', ends: 'Contract ends', trialUntil: 'Free trial until', trialLeft: (n) => (n === 1 ? 'last day' : `${n} days left`), trialOver: 'over', agreed: 'agreed price', perYear: '/yr', yourPrice: 'Your price: ', askCopy: 'A copy of an invoice', byWhatsapp: 'WhatsApp', byMail: 'Email', amountNow: 'Amount', since: 'Customer since', perMo: '/mo',
      annualPaid: (total) => `paid yearly, ${total} in all`, annualAgreed: 'Yearly price agreed with Kiwi',
      noContract: 'Your contract’s billing cycle and dates are not set yet. The Kiwi team fills them in when your account is activated.',
      loading: 'Loading your subscription',
      schedTitle: 'Your subscription schedule', schedSub: 'Worked out from your contract. Kiwi invoices are sent to you by the Kiwi team: for a copy, write to support.',
      period: 'Period', due: 'Amount', state: 'Status', current: 'Current', past: 'Past', next: 'Next renewal', schedEmpty: 'No period to show until the contract’s start date and billing cycle are set.',
      more: (n) => `+${n} MAD/mo more`, less: (n) => `${n} MAD/mo less`, gain: (n) => (n === 1 ? '1 more feature' : `${n} more features`), lose: 'You lose:', andMore: (n) => `and ${n} more`, samePrice: 'Same price',
      onAnnual: (p) => `On the yearly plan: ${p}/mo`, monthlyOnly: (p) => `${p}/mo, no yearly plan`, moreBy: (m) => `${m} more`, lessBy: (m) => `${m} less`, sameBy: 'same price',
      rowAsk: 'Ask for the invoice', rowAskLabel: (p) => `Ask for the invoice for ${p}`, rowAskText: (p) => `Hello, could you send me the Kiwi invoice for the period ${p}? Thank you.`,
    },
    ar: {
      subscription: 'الاشتراك', plan: 'الباقة', amount: 'المبلغ', cycle: 'الفوترة', monthly: 'شهرية', annual: 'سنوية',
      renews: 'الاستحقاق القادم', ends: 'نهاية العقد', trialUntil: 'تجربة مجانية حتى', trialLeft: (n) => (n === 1 ? 'آخر يوم' : n <= 10 ? `${n} أيام متبقية` : `${n} يومًا متبقيًا`), trialOver: 'انتهت', agreed: 'سعر متفق عليه', perYear: '/سنة', yourPrice: 'سعرك: ', askCopy: 'نسخة من فاتورة', byWhatsapp: 'واتساب', byMail: 'البريد الإلكتروني', amountNow: 'المبلغ', since: 'عميل منذ', perMo: '/شهر',
      annualPaid: (total) => `تُدفع سنويا، أي ${total}`, annualAgreed: 'سعر سنوي متفق عليه مع Kiwi',
      noContract: 'لم تُسجَّل بعد دورة الفوترة وتواريخ عقدك. يكملها فريق Kiwi عند تفعيل الحساب.',
      loading: 'جارٍ تحميل اشتراكك',
      schedTitle: 'جدول استحقاقات اشتراكك', schedSub: 'محسوب من عقدك. يرسل لك فريق Kiwi فواتيره، ولنسخة منها راسل الدعم.',
      period: 'الفترة', due: 'المبلغ', state: 'الحالة', current: 'جارية', past: 'منتهية', next: 'الاستحقاق القادم', schedEmpty: 'لا توجد فترات لعرضها ما دام تاريخ بدء العقد ودورته غير مسجلين.',
      more: (n) => `+${n} درهم/شهر زيادة`, less: (n) => `${n} درهم/شهر أقل`, gain: (n) => (n === 1 ? 'ميزة إضافية واحدة' : n === 2 ? 'ميزتان إضافيتان' : n % 100 >= 3 && n % 100 <= 10 ? `${n} ميزات إضافية` : `${n} ميزة إضافية`), lose: 'ستفقد:', andMore: (n) => `و${n} أخرى`, samePrice: 'نفس السعر',
      onAnnual: (p) => `بالاشتراك السنوي: ${p}/شهر`, monthlyOnly: (p) => `${p}/شهر، دون اشتراك سنوي`, moreBy: (m) => `أي بزيادة ${m}`, lessBy: (m) => `أي أقل بـ${m}`, sameBy: 'بالسعر نفسه',
      rowAsk: 'طلب الفاتورة', rowAskLabel: (p) => `طلب فاتورة الفترة ${p}`, rowAskText: (p) => `مرحبا، هل يمكنكم إرسال فاتورة Kiwi عن الفترة ${p}؟ شكرا.`,
    },
  };
  const copyFor = (lang) => COPY[lang] || COPY.fr;
  const LOCALE = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA-u-nu-latn' };
  const dateFmt = {}, numFmt = {};
  const fmtDate = (iso, lang) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return '';
    const key = LOCALE[lang] ? lang : 'fr';
    if (!dateFmt[key]) dateFmt[key] = new Intl.DateTimeFormat(LOCALE[key], { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    return dateFmt[key].format(new Date(iso + 'T12:00:00Z'));
  };
  /* Les cartes de formules écrivent « 1 499 » dans les trois langues : un seul
     groupement partout (ar-MA donnait « 1.219 », qu'on lit un virgule deux). */
  const fmtNum = (n) => {
    if (!numFmt.fr) numFmt.fr = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
    return numFmt.fr.format(n).replace(/\u202f/g, '\u00a0');
  };
  /* « 300 MAD » → 300 ; « Sur devis » → null. */
  const priceNum = (s) => { const d = String(s || '').replace(/[^\d]/g, ''); return d ? Number(d) : null; };
  const currencyOf = (s, lang) => String(s || '').replace(/[\d\s  .,]/g, '').trim() || (lang === 'ar' ? 'درهم' : 'MAD');
  const money = (n, lang, sample) => `${fmtNum(n, lang)} ${currencyOf(sample, lang)}`;
  /* Un montant ou une date reste d'un bloc dans la phrase : <bdi> prend le sens
     de son premier mot, donc « 1 دجنبر 2026 » se lit de droite à gauche en arabe
     et « 1 décembre 2026 » de gauche à droite ailleurs (forcer ltr inversait les
     mois arabes). Les chiffres restent latins (ar-MA-u-nu-latn). */
  const iso = (html) => `<bdi>${html}</bdi>`;
  const config = () => window.KiwiConfig || null;
  /* Styles du module, posés une fois (le squelette s'arrête quand le mouvement est réduit). */
  (function style() {
    if (document.getElementById('kap-style')) return;
    const el = document.createElement('style'); el.id = 'kap-style';
    el.textContent = '.kap-sk{height:12px;border-radius:6px;margin:12px 0;background:linear-gradient(90deg,var(--n-100) 25%,var(--n-50) 50%,var(--n-100) 75%);background-size:200% 100%;animation:kap-shimmer 1.4s ease-in-out infinite}'
      + '.kap-sk-l{width:55%;height:16px}.kap-sk-s{width:35%}@keyframes kap-shimmer{from{background-position:200% 0}to{background-position:-200% 0}}@media (prefers-reduced-motion:reduce){.kap-sk{animation:none}}'
      + '.kap-note{margin:10px 0 0;font-size:12px;line-height:1.45;color:var(--n-500)}.kap-card .acc-plan-btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}'
      + '.kap-sched{border:1px solid var(--n-200);border-radius:14px;background:var(--surface);padding:4px 16px 8px}.kap-next{display:flex;justify-content:space-between;gap:12px;padding:12px 0;border-bottom:1px solid var(--n-200);font-size:13px}.kap-next b{font-weight:600}'
      + '.kap-table{width:100%;border-collapse:collapse;font-size:13px}.kap-table th{font-size:11px;font-weight:600;color:var(--n-500);text-align:start;padding:10px 8px 6px 0}.kap-table td{padding:10px 8px 10px 0;border-top:1px solid var(--n-100);vertical-align:top}.kap-table .kap-num{text-align:end;font-variant-numeric:tabular-nums;white-space:nowrap}.kap-table tr.is-current td{font-weight:600}.kap-state{display:block}.kap-row-ask{margin-top:4px;padding:0;border:0;background:none;color:var(--atlas);font:inherit;font-size:12px;font-weight:600;cursor:pointer;text-align:start;text-decoration:underline;text-underline-offset:2px;text-decoration-color:color-mix(in srgb,currentColor 35%,transparent)}.kap-row-ask:hover{text-decoration-color:currentColor}.kap-ask{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 0 6px;border-top:1px solid var(--n-200);font-size:12.5px;color:var(--n-600)}.kap-ask span{margin-inline-end:auto}'
      + '.kup-diff{display:flex;flex-direction:column;gap:2px;margin:-6px 0 12px;font-size:11.5px;line-height:1.35;color:var(--n-600)}.kup-diff b{font-weight:600;color:var(--ink)}.kup-diff.is-down b{color:#b43b2c}.kup-card.is-reco .kup-diff,.kup-card.is-reco .kup-diff b{color:rgba(255,255,255,0.88)}html[data-theme=dark] .kup-diff.is-down b{color:#f0a89e}';
    (document.head || document.documentElement).appendChild(el);
  })();

  /* ── La carte « Abonnement » ── */
  /* Ce qui attend la configuration : un rendu par emplacement, refait sur place à son arrivée. */
  const pending = new Map();
  function card(opts) {
    const { lang, esc, planName, tierPrice, acts } = opts;
    const T = copyFor(lang);
    const cfg = opts.cfg !== undefined ? opts.cfg : config();
    if (!cfg || !cfg.loaded) {
      pending.set('[data-kap]', () => card(Object.assign({}, opts, { cfg: undefined })));
      return `<div class="acc-card span2 kap-card" data-kap aria-busy="true" aria-label="${esc(T.loading)}">
        <div class="kap-sk kap-sk-l"></div><div class="kap-sk"></div><div class="kap-sk kap-sk-s"></div>
        <div class="acc-plan-btns">${acts || ''}</div>
      </div>`;
    }
    const c = cfg.contract || null;
    const row = (k, v) => `<div class="acc-row"><span>${esc(k)}</span><b>${v}</b></div>`;
    const rows = [row(T.plan, esc(planName || '·'))];
    const tierN = priceNum(tierPrice);
    /* Le serveur donne le mois et, en annuel, le total de l'année (convenu ou tarif annuel public). */
    const monthly = c && c.monthly != null ? c.monthly : (c && c.cycle === 'annual' ? null : tierN);
    if (monthly != null) {
      let line = iso(esc(money(monthly, lang, tierPrice))) + esc(T.perMo);
      if (c && c.cycle === 'annual' && c.yearly) line += ' · ' + esc(T.annualPaid('')) + iso(esc(money(c.yearly, lang, tierPrice)));
      if (c && c.negotiated) line += ' · ' + esc(T.agreed);
      rows.push(row(T.amount, line));
    } else if (c && c.cycle === 'annual') {
      rows.push(row(T.amount, esc(T.annualAgreed)));
    } else if (tierPrice) {
      rows.push(row(T.amount, esc(tierPrice)));
    }
    if (c && c.cycleSet && c.kind !== 'trial') rows.push(row(T.cycle, esc(c.cycle === 'annual' ? T.annual : T.monthly)));
    /* L'essai de 15 jours de l'inscription (functions/api/_trial.js) dit aussi combien de jours il reste. */
    const st = cfg.subscription && cfg.subscription.trial;
    const left = st ? ' · ' + esc(st.expired ? T.trialOver : T.trialLeft(st.daysLeft)) : '';
    if (c && c.kind === 'trial' && c.trialEnd) rows.push(row(T.trialUntil, iso(esc(fmtDate(c.trialEnd, lang))) + left));
    else if (st && st.end) rows.push(row(T.trialUntil, iso(esc(fmtDate(st.end, lang))) + left));
    else if (c && c.renews) rows.push(row(c.renewsKind === 'end' ? T.ends : T.renews, iso(esc(fmtDate(c.renews, lang)))));
    if (c && c.start) rows.push(row(T.since, iso(esc(fmtDate(c.start, lang)))));
    const note = (!c || (!c.cycleSet && !c.renews && !c.start)) ? `<p class="kap-note">${esc(T.noContract)}</p>` : '';
    return `<div class="acc-card span2 kap-card" data-kap>
      ${rows.join('')}${note}
      <div class="acc-plan-btns">${acts || ''}</div>
    </div>`;
  }
  /* La configuration arrive : chaque squelette se remplit à sa place, sans
     redessiner la page (le défilement et le focus restent où ils sont). */
  document.addEventListener('kiwi-config', () => {
    pending.forEach((render, sel) => {
      const el = document.querySelector(sel + '[aria-busy="true"]');
      if (!el) return;
      const tpl = document.createElement('template'); tpl.innerHTML = render().trim();
      if (tpl.content.firstElementChild) el.replaceWith(tpl.content.firstElementChild);
    });
    pending.clear();
  });

  /* ── L'échéancier (page Facturation) ── */
  function schedule(opts) {
    const { lang, esc, tierPrice } = opts;
    const T = copyFor(lang);
    const cfg = opts.cfg !== undefined ? opts.cfg : config();
    const c = cfg && cfg.contract;
    const head = `<div class="acc-section-head"><div><h3>${esc(T.schedTitle)}</h3><div class="ct">${esc(T.schedSub)}</div></div></div>`;
    if (!cfg || !cfg.loaded) {
      pending.set('[data-kap-sched]', () => schedule(Object.assign({}, opts, { cfg: undefined })));
      return `<div data-kap-sched aria-busy="true">${head}<div class="kap-sched" style="margin-bottom:24px;"><div class="kap-sk kap-sk-l"></div><div class="kap-sk"></div><div class="kap-sk"></div></div></div>`;
    }
    if (!c || !Array.isArray(c.periods) || !c.periods.length) {
      return `<div data-kap-sched>${head}<div class="acc-meter-item kap-sched-empty" style="margin-bottom:24px;"><div class="acc-meter-desc" style="margin:0;">${esc(T.schedEmpty)}</div></div></div>`;
    }
    /* Le montant ne se répète pas sur les périodes passées : Kiwi ne garde pas
       le prix de chacune, seulement celui du contrat aujourd'hui. */
    const annual = c.cycle === 'annual';
    const amount = annual ? c.yearly : (c.monthly != null ? c.monthly : priceNum(tierPrice));
    const per = amount == null ? '' : iso(esc(money(amount, lang, tierPrice))) + esc(annual ? T.perYear : T.perMo);
    const minusDay = (d) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10); };
    /* Chaque période passée a sa demande de facture : le message part déjà
       rempli avec ses dates (Kiwi ne garde pas ici les paiements de chacune). */
    const rows = c.periods.map((p, i) => {
      const span = fmtDate(p.from, lang) + (lang === 'ar' ? ' ← ' : ' → ') + fmtDate(minusDay(p.to), lang);
      const ask = i === 0 ? '' : `<button class="kap-row-ask" type="button" data-action="account-help-mail" data-arg="${esc(T.rowAskText(span))}" aria-label="${esc(T.rowAskLabel(span))}">${esc(T.rowAsk)}</button>`;
      return `<tr${i === 0 ? ' class="is-current"' : ''}>
        <td>${iso(esc(span))}</td>
        <td><span class="kap-state">${esc(i === 0 ? T.current : T.past)}</span>${ask}</td>
      </tr>`;
    }).join('');
    const line = (k, v) => `<div class="kap-next"><span>${esc(k)}</span><b>${v}</b></div>`;
    const next = c.renews ? line(c.renewsKind === 'end' ? T.ends : T.next, iso(esc(fmtDate(c.renews, lang)))) : '';
    const now = per ? line(T.amountNow, per + (c.negotiated ? ' · ' + esc(T.agreed) : '')) : '';
    const ask = `<div class="kap-ask"><span>${esc(T.askCopy)}</span><button class="acc-cta ghost" type="button" data-action="account-help-phone">${esc(T.byWhatsapp)}</button><button class="acc-cta ghost" type="button" data-action="account-help-mail">${esc(T.byMail)}</button></div>`;
    return `<div data-kap-sched>${head}<div class="kap-sched" style="margin-bottom:24px;">
      ${next}${now}
      <table class="kap-table"><thead><tr><th>${esc(T.period)}</th><th>${esc(T.state)}</th></tr></thead><tbody>${rows}</tbody></table>
      ${ask}
    </div></div>`;
  }

  /* ── « Changer de formule » : l'écart avec la formule actuelle ── */
  const LADDER = ['basic', 'plus', 'pro', 'ultra'];
  const ownFeats = (C, id) => {
    const f = (C.tiers[id] && C.tiers[id].feats) || [];
    return id === 'basic' ? f.slice() : f.slice(1);
  };
  function compare(C, current, id, h, lang) {
    const a = LADDER.indexOf(current), b = LADDER.indexOf(id);
    if (a < 0 || b < 0) return '';
    const T = copyFor(lang);
    /* Le contrat d'abord : le prix convenu pour la formule actuelle, et chaque
       palier au prix de son cycle (en annuel, 249 pour Plus, pas 300). */
    const cfg = config(), c = cfg && cfg.contract;
    const sample = C.tiers[current].price;
    const listA = priceNum(sample), listB = priceNum(C.tiers[id].price);
    const pa = c && c.monthly != null ? c.monthly : listA;
    const pb = c && c.prices && c.prices[id] != null ? c.prices[id] : listB;
    if (a === b) {
      if (!c || c.monthly == null || (!c.negotiated && c.cycle !== 'annual')) return '';
      const sub = c.cycle === 'annual' && c.yearly ? T.annualPaid('') + money(c.yearly, lang, sample) : (c.negotiated ? T.agreed : '');
      return `<div class="kup-diff is-current"><b>${h(T.yourPrice + money(c.monthly, lang, sample) + T.perMo)}</b>${sub ? `<span>${h(sub)}</span>` : ''}</div>`;
    }
    const diff = pa != null && pb != null ? Math.round(pb - pa) : null;
    const delta = diff == null ? '' : diff === 0 ? T.samePrice : diff > 0 ? T.more(fmtNum(diff, lang)) : T.less(fmtNum(-diff, lang));
    /* En annuel, les cartes affichent le prix mensuel public (300, 399) : la
       ligne dit sur quelle base l'écart se compte (249 → 349 en annuel), et
       qu'Ultra n'a pas de formule annuelle. */
    const annual = c && c.cycle === 'annual' && pb != null;
    const base = !annual ? '' : (c.prices && c.prices[id] != null ? T.onAnnual(money(pb, lang, sample)) : T.monthlyOnly(money(pb, lang, sample)));
    const by = diff == null ? '' : diff === 0 ? T.sameBy : diff > 0 ? T.moreBy(money(diff, lang, sample)) : T.lessBy(money(-diff, lang, sample));
    const price = base && by ? base + (lang === 'ar' ? '، ' : ', ') + by : delta;
    if (b > a) {
      const gained = LADDER.slice(a + 1, b + 1).reduce((n, t) => n + ownFeats(C, t).length, 0);
      return `<div class="kup-diff is-up"><b>${h(price)}</b><span>${h(T.gain(gained))}</span></div>`;
    }
    const lost = LADDER.slice(b + 1, a + 1).flatMap((t) => ownFeats(C, t));
    const shown = lost.slice(0, 3).join(', ');
    const rest = lost.length > 3 ? ' ' + T.andMore(lost.length - 3) : '';
    return `<div class="kup-diff is-down"><b>${h(price)}</b><span>${h(T.lose)} ${h(shown + rest)}</span></div>`;
  }

  /* ── Le compte à rebours de l'essai, dans la barre latérale ──
   * /api/config porte subscription.trial {end, daysLeft, expired} dès qu'un
   * magasin est à l'essai (functions/api/_trial.js). Une ligne au-dessus du bloc
   * propriétaire : « Essai gratuit · 12 jours restants », « dernier jour »,
   * puis « Essai terminé · lecture seule » (entitlements-v2.js tient la lecture
   * seule ; la caisse vend toujours). Elle ouvre Mon profil, où sont la formule
   * et les boutons. Rien sans essai, rien sur la démo.
   * tools/trial-countdown-ui-test.mjs */
  var TRIAL_COPY = {
    fr: { left: function (n) { return 'Essai gratuit · ' + n + ' jours restants'; }, last: 'Essai gratuit · dernier jour', choose: 'Choisir une formule', ended: 'Essai terminé · lecture seule', activate: 'Activer Kiwi' },
    en: { left: function (n) { return 'Free trial · ' + n + ' days left'; }, last: 'Free trial · last day', choose: 'Choose a plan', ended: 'Trial over · read only', activate: 'Activate Kiwi' },
    ar: { left: function (n) { return 'تجربة مجانية · ' + (n <= 10 ? n + ' أيام متبقية' : n + ' يومًا متبقيًا'); }, last: 'تجربة مجانية · آخر يوم', choose: 'اختر باقتك', ended: 'انتهت التجربة · للقراءة فقط', activate: 'فعّل كيوي' },
  };
  var TRIAL_CSS = '.kiwi-trial-line{display:flex;flex-direction:column;align-items:flex-start;gap:2px;margin:0 0 10px;padding:10px 12px;border-radius:12px;'
    + 'border:1px solid color-mix(in srgb,currentColor 14%,transparent);background:color-mix(in srgb,var(--atlas,#0B6E4F) 8%,transparent);'
    + 'color:inherit;font:inherit;text-align:start;cursor:pointer}'
    + '.kiwi-trial-line b{font-weight:600;font-size:13px;line-height:1.3}.kiwi-trial-line span{font-size:12px;opacity:.72}'
    + '.kiwi-trial-line.is-soon{border-color:color-mix(in srgb,var(--atlas,#0B6E4F) 55%,transparent)}'
    + '.kiwi-trial-line.is-ended{background:color-mix(in srgb,currentColor 6%,transparent)}'
    + '.kiwi-trial-line:focus-visible{outline:2px solid var(--atlas,#0B6E4F);outline-offset:2px}';
  var trialStyled = false;

  function trialLang() {
    var l = String(document.documentElement.getAttribute('lang') || 'fr').slice(0, 2);
    return TRIAL_COPY[l] ? l : 'fr';
  }
  function trialReal() { try { return !!(window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()); } catch (_) { return false; } }
  function trial() {
    var s = window.KiwiConfig && window.KiwiConfig.subscription;
    var t = s && s.trial;
    return t && typeof t === 'object' ? t : null;
  }
  function trialStyle() {
    if (trialStyled || !document.head) return;
    trialStyled = true;
    var st = document.createElement('style');
    st.setAttribute('data-trial-style', '');
    st.textContent = TRIAL_CSS;
    document.head.append(st);
  }

  function renderTrialLine() {
    var old = document.querySelector('[data-trial-line]');
    if (old) old.remove();
    var t = trial();
    if (!t || !trialReal()) return;
    var anchor = document.querySelector('.sidebar .merchant');
    var bar = document.querySelector('.sidebar');
    if (!anchor || !bar) return;
    trialStyle();
    var C = TRIAL_COPY[trialLang()];
    var n = Math.max(0, Number(t.daysLeft) || 0);
    var ended = !!t.expired || n <= 0;
    var line = document.createElement('button');
    line.setAttribute('type', 'button');
    line.setAttribute('data-trial-line', '');
    line.setAttribute('data-action', 'account-profile');
    line.className = 'kiwi-trial-line';
    line.classList.toggle('is-ended', ended);
    line.classList.toggle('is-soon', !ended && n <= 3);
    var b = document.createElement('b');
    b.textContent = ended ? C.ended : n === 1 ? C.last : C.left(n);
    var sub = document.createElement('span');
    sub.textContent = ended ? C.activate : C.choose;
    line.append(b, sub);
    bar.insertBefore(line, anchor);
  }

  document.addEventListener('kiwi-config', renderTrialLine);
  try {
    new MutationObserver(function () { if (document.querySelector('[data-trial-line]')) renderTrialLine(); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  } catch (_) {}
  if (window.KiwiConfig && window.KiwiConfig.loaded) renderTrialLine();

  const api = Object.freeze({ card, schedule, compare, fmtDate });
  window.KiwiAccountPlan = api;
  /* account.js et le sélecteur de formules (interactive/handlers.js) lisent
     déjà Kiwi : ils passent par Kiwi.accountPlan, sans global de plus
     (tools/coupling-ratchet-test.mjs). */
  if (window.Kiwi) window.Kiwi.accountPlan = api;
})();
