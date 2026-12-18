/* Rapports · Cuisine (assets/pages-pro/reports-hub.js, onglet « Cuisine »).
 *
 * Ce que Jihad (Blue Tacos, 18 déc. 2026) a demandé : le temps de préparation
 * par heure, l'attente des livreurs par canal, et de quoi mener le service.
 * Les chiffres viennent de /api/reports?report=kitchen ; l'objectif en minutes
 * se change ici sans relire le serveur (il envoie le compte par minute).
 *
 * Chargé avant le hub et la démo (assets/pages-pro.js › LAZY_SECTIONS).
 * Publie window.KiwiReportKitchen. */
(() => {
  'use strict';
  /* GENERATED SHARED KiwiKitchenReport BEGIN */
  /* Copy of functions/api/_rules-kitchen-report.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
  var KiwiKitchenReport = (function () {
    // Rapport « Cuisine » (functions/api/reports.js › report=kitchen) : le calcul.
    // Combien de temps un plat met à sortir, à quelle heure ça ralentit, combien
    // de temps une commande prête attend son livreur ou son client, par canal.
    //
    // Pur : des lignes déjà regroupées par D1 (_reports-kitchen.js) entrent, le
    // rapport sort. Le tableau de bord garde une copie de ce fichier
    // (tools/build-shared-rules.mjs) : la démo passe par le même calcul.
    //
    // Ce qui est mesuré, sur les heures que la cuisine et la caisse enregistrent :
    //   · préparation  = envoyée en cuisine → marquée prête ;
    //   · attente      = marquée prête → remise (au client, au livreur, à table) ;
    //   · total        = envoyée → remise.
    // Une durée de plus de deux heures est un bon oublié à l'écran, pas un plat :
    // elle est comptée à part (`stale`), jamais dans une moyenne.
    // Une commande que personne n'a marquée prête n'a pas de temps de
    // préparation : le rapport dit sur combien de commandes il est mesuré.

    const KITCHEN_CAP_MS = 2 * 3600000;
    const KITCHEN_TARGETS = [10, 15, 20, 30];
    const LANGS3 = ['fr', 'en', 'ar'];
    const each3 = (fn) => Object.fromEntries(LANGS3.map((l) => [l, fn(l)]));
    const num = (v) => Number(v) || 0;
    const secs = (ms, n) => (n > 0 ? Math.round(ms / n / 1000) : null);

    /* « 45 s », « 4,5 min », « 14 min ». Sous dix minutes, la demi-minute compte. */
    function kitchenTime(s, lang) {
      if (s == null) return '–';
      if (s < 60) return Math.round(s) + (lang === 'ar' ? ' ثانية' : ' s');
      const v = kitchenMinutes(s, lang);
      if (lang !== 'ar') return v + ' min';
      if (v === '1') return 'دقيقة واحدة';
      if (v === '2') return 'دقيقتين';
      return v + (/^([3-9]|10)$/.test(v) ? ' دقائق' : ' دقيقة');
    }
    function kitchenMinutes(s, lang) {
      const m = s / 60;
      if (m >= 9.75) return String(Math.round(m));
      return String(Math.round(m * 2) / 2).replace('.', lang === 'fr' ? ',' : '.');
    }

    /* La durée sous laquelle tombent `q` commandes sur cent, lue dans un compte
       par minute. À la minute près : la fin de la minute où l'on passe le seuil. */
    function kitchenQuantile(hist, q) {
      const total = hist.reduce((a, b) => a + b, 0);
      if (!total) return null;
      let seen = 0;
      for (let m = 0; m < hist.length; m++) {
        const before = seen;
        seen += hist[m];
        if (hist[m] && seen >= total * q) return Math.round((m + (total * q - before) / hist[m]) * 60);
      }
      return hist.length * 60;
    }

    /* La part des commandes prêtes en `target` minutes au plus. */
    function kitchenOnTime(hist, target) {
      const total = hist.reduce((a, b) => a + b, 0);
      if (!total) return null;
      return Math.round((hist.slice(0, target).reduce((a, b) => a + b, 0) / total) * 1000) / 10;
    }

    const WD3 = { fr: ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'],
      en: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
      ar: ['الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'] };
    const hourName = (h, l) => (l === 'en' ? String(h).padStart(2, '0') + ':00' : l === 'ar' ? 'الساعة ' + h : h + ' h');

    /* rows : { hours, prep, wait, channels, items, slow }, voir _reports-kitchen.js.
       clock(site, h) → { day, hour, weekday } pour une heure UTC ; label(canal) →
       { fr, en, ar } ; cutoff : l'heure où la journée commence. */
    function buildKitchen(rows, clock, label, cutoff) {
      const blank = () => ({ orders: 0, n: 0, sum: 0, waitN: 0, waitSum: 0, hist: Array(120).fill(0), waitHist: Array(120).fill(0), totalN: 0, totalSum: 0, stale: 0 });
      const T = { c: blank(), p: blank() };
      const H = Array.from({ length: 24 }, () => ({ c: blank(), p: blank() }));
      const grid = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => ({ orders: 0, n: 0, sum: 0 })));
      const days = new Set();
      for (const r of rows.hours || []) {
        const at = clock(num(r.site), num(r.h));
        const k = r.pd === 'p' ? 'p' : 'c';
        for (const t of [T[k], H[at.hour][k]]) { t.orders += num(r.n); t.n += num(r.np); t.sum += num(r.sp); }
        if (k === 'c') {
          days.add(at.day);
          const g = grid[at.weekday][at.hour];
          g.orders += num(r.n); g.n += num(r.np); g.sum += num(r.sp);
        }
      }
      const C = new Map();
      const ch = (code) => { if (!C.has(code)) C.set(code, { c: blank(), p: blank() }); return C.get(code); };
      for (const r of rows.channels || []) {
        const k = r.pd === 'p' ? 'p' : 'c';
        const x = ch(String(r.ch))[k];
        x.orders += num(r.n); x.totalN += num(r.nt); x.totalSum += num(r.st);
        T[k].totalN += num(r.nt); T[k].totalSum += num(r.st); T[k].stale += num(r.stale);
      }
      for (const r of rows.prep || []) {
        const k = r.pd === 'p' ? 'p' : 'c', m = Math.max(0, Math.min(119, num(r.m)));
        const x = ch(String(r.ch))[k];
        x.n += num(r.n); x.sum += num(r.s); T[k].hist[m] += num(r.n);
      }
      for (const r of rows.wait || []) {
        const k = r.pd === 'p' ? 'p' : 'c', m = Math.max(0, Math.min(119, num(r.m)));
        const x = ch(String(r.ch))[k];
        for (const t of [x, T[k]]) { t.waitN += num(r.n); t.waitSum += num(r.s); t.waitHist[m] += num(r.n); }
      }
      const totalsOf = (t) => ({ orders: t.orders, measured: t.n, coverage: t.orders ? Math.round((t.n / t.orders) * 1000) / 10 : null, avg: secs(t.sum, t.n),
        median: kitchenQuantile(t.hist, 0.5), p90: t.n >= 10 ? kitchenQuantile(t.hist, 0.9) : null, wait: secs(t.waitSum, t.waitN), waitN: t.waitN,
        total: secs(t.totalSum, t.totalN), totalN: t.totalN, stale: t.stale, hist: t.hist });
      const totals = { cur: totalsOf(T.c), prev: totalsOf(T.p) };

      const order = Array.from({ length: 24 }, (_, i) => (num(cutoff) + i) % 24);
      const nd = Math.max(1, days.size);
      let hours = order.map((h) => ({ hour: h, orders: H[h].c.orders, perDay: Math.round((H[h].c.orders / nd) * 10) / 10, n: H[h].c.n, avg: secs(H[h].c.sum, H[h].c.n), prev: secs(H[h].p.sum, H[h].p.n) }));
      const first = hours.findIndex((x) => x.orders), last = hours.length - 1 - hours.slice().reverse().findIndex((x) => x.orders);
      hours = first < 0 ? [] : hours.slice(first, last + 1);

      const channels = [...C.entries()].map(([code, x]) => ({ channel: code, label: label(code), orders: x.c.orders, prep: secs(x.c.sum, x.c.n), prepN: x.c.n,
        wait: secs(x.c.waitSum, x.c.waitN), waitN: x.c.waitN, waitMax: x.c.waitN >= 10 ? kitchenQuantile(x.c.waitHist, 0.9) : null, total: secs(x.c.totalSum, x.c.totalN), totalN: x.c.totalN,
        prevPrep: secs(x.p.sum, x.p.n), prevWait: secs(x.p.waitSum, x.p.waitN) }))
        .filter((x) => x.orders > 0).sort((a, b) => (b.wait || 0) - (a.wait || 0) || b.orders - a.orders);

      /* Un plat compte à partir de trois commandes mesurées et de 1 % du total :
         un plat vendu une fois un soir de panne n'est pas « lent ». */
      const floor = Math.max(3, Math.ceil(T.c.n / 100));
      const items = (rows.items || []).map((r) => ({ name: String(r.name || ''), orders: num(r.n), avg: secs(num(r.s), num(r.n)) }))
        .filter((r) => r.name && r.orders >= floor).map((r) => ({ ...r, over: totals.cur.avg == null ? null : r.avg - totals.cur.avg }))
        .sort((a, b) => b.avg - a.avg || b.orders - a.orders).slice(0, 8);

      const slow = (rows.slow || []).map((r) => {
        let lines;
        try { lines = JSON.parse(r.lines || '[]'); } catch (_) { lines = []; }
        const at = clock(num(r.site), Math.floor(num(r.sent) / 3600000));
        return { number: num(r.number), day: at.day, time: String(at.hour).padStart(2, '0') + ':' + String(Math.floor(num(r.sent) / 60000) % 60).padStart(2, '0'),
          channel: String(r.ch), label: label(String(r.ch)), table: String(r.tb || ''), prep: Math.round(num(r.prep) / 1000),
          items: (Array.isArray(lines) ? lines : []).filter((x) => x && x.name).slice(0, 6).map((x) => ({ name: String(x.name).slice(0, 80), qty: num(x.qty) || 1 })) };
      });

      const cells = grid.map((row) => row.map((g) => ({ orders: g.orders, n: g.n, avg: secs(g.sum, g.n) })));
      const data = { totals, hours, channels, items, slow, grid: cells, days: days.size, targets: KITCHEN_TARGETS };
      data.tips = kitchenTips(data);
      data.headline = kitchenSentence(data);
      return data;
    }

    /* L'heure la plus lente : au moins trois commandes mesurées, et vraiment plus
       lente que la moyenne (un cinquième et une minute), sinon pas de pic. */
    function slowestHour(d) {
      const avg = d.totals.cur.avg;
      const list = d.hours.filter((h) => h.n >= 3 && h.avg >= avg * 1.2 && h.avg - avg >= 60);
      return list.sort((a, b) => b.avg - a.avg)[0] || null;
    }

    /* Ce qu'il y a à faire, au plus quatre phrases. Chacune porte son chiffre :
       rien ne s'affiche sans un écart net et assez de commandes derrière. */
    function kitchenTips(d) {
      const t = d.totals.cur, out = [];
      if (t.orders >= 5 && (t.coverage || 0) < 60) {
        const c = Math.round(t.coverage || 0);
        out.push({ kind: 'coverage', text: {
          fr: `Seulement ${c} % des commandes ont été marquées prêtes. Plus la cuisine touche « Marquer prêt », plus ce rapport est juste.`,
          en: `Only ${c}% of orders were marked ready. The more the kitchen taps Mark ready, the more accurate this report gets.`,
          ar: `${c}% فقط من الطلبات سُجّلت جاهزة. كلما ضغط المطبخ «علّم كجاهز»، صار التقرير أدق.` } });
      }
      if (t.avg == null) return out;
      let slot = null;
      if (d.days >= 7) {
        d.grid.forEach((row, wd) => row.forEach((g, hour) => {
          if (g.n >= 5 && g.avg >= t.avg * 1.3 && g.avg - t.avg >= 120 && (!slot || g.avg > slot.avg)) slot = { wd, hour, avg: g.avg, orders: g.orders };
        }));
      }
      const peak = slowestHour(d);
      if (slot) {
        out.push({ kind: 'rush', text: each3((l) => {
          const v = kitchenTime(slot.avg, l), a = kitchenTime(t.avg, l), w = WD3[l][slot.wd], h = hourName(slot.hour, l);
          if (l === 'en') return `${w} at ${h} is the hardest hour: ${v} per order, against ${a} on average. Prep ahead or add a pair of hands there.`;
          if (l === 'ar') return `أصعب وقت هو ${w} ${h}: ‏${v} للطلب مقابل ${a} في المعدل. حضّر مسبقا أو زد شخصا في هذا الوقت.`;
          return `Le ${w} à ${h} est l’heure la plus dure : ${v} par commande, contre ${a} en moyenne. Avancez la mise en place ou ajoutez quelqu’un à ce moment.`;
        }) });
      } else if (peak) {
        out.push({ kind: 'rush', text: each3((l) => {
          const v = kitchenTime(peak.avg, l), a = kitchenTime(t.avg, l), h = hourName(peak.hour, l);
          if (l === 'en') return `The kitchen slows down at ${h}: ${v} per order, against ${a} on average. Prep ahead or add a pair of hands there.`;
          if (l === 'ar') return `يتباطأ المطبخ على ${h}: ‏${v} للطلب مقابل ${a} في المعدل. حضّر مسبقا أو زد شخصا في هذا الوقت.`;
          return `La cuisine ralentit à ${h} : ${v} par commande, contre ${a} en moyenne. Avancez la mise en place ou ajoutez quelqu’un à ce moment.`;
        }) });
      }
      const late = d.channels.filter((c) => c.channel !== 'surplace' && c.waitN >= 5 && c.wait >= 300)[0];
      if (late) {
        out.push({ kind: 'pickup', text: each3((l) => {
          const v = kitchenTime(late.wait, l), n = late.label[l];
          if (l === 'en') return `${n}: a ready order waits ${v} before it is picked up. The food cools down, so start these later or ask for earlier pickups.`;
          if (l === 'ar') return `${n}: الطلب الجاهز ينتظر ${v} قبل أن يُستلم. الأكل يبرد، فابدأ تحضيره لاحقا أو اطلب استلاما أبكر.`;
          return `${n} : une commande prête attend ${v} avant d’être récupérée. Le plat refroidit : lancez-la plus tard, ou demandez un retrait plus tôt.`;
        }) });
      }
      const dish = d.items.filter((i) => i.over >= 120 && i.orders >= 5)[0];
      if (dish) {
        out.push({ kind: 'dish', text: each3((l) => {
          const v = kitchenTime(dish.over, l);
          if (l === 'en') return `Orders with ${dish.name} take ${v} longer than average. Worth a look at how it is prepped.`;
          if (l === 'ar') return `الطلبات التي فيها ${dish.name} تأخذ ${v} أكثر من المعدل. راجع طريقة تحضيره.`;
          return `Les commandes avec ${dish.name} prennent ${v} de plus que la moyenne. Sa préparation mérite un coup d’œil.`;
        }) });
      }
      return out.slice(0, 4);
    }

    function kitchenSentence(d) {
      const t = d.totals.cur, p = d.totals.prev;
      if (!t.orders) return { fr: 'Aucune commande envoyée en cuisine sur cette période.', en: 'No order was sent to the kitchen in this period.', ar: 'لم يُرسل أي طلب إلى المطبخ في هذه الفترة.' };
      if (t.avg == null) {
        return { fr: 'Des commandes sont parties en cuisine, mais aucune n’a été marquée prête : le temps de préparation ne peut pas être mesuré.',
          en: 'Orders went to the kitchen, but none was marked ready, so prep time cannot be measured.',
          ar: 'أُرسلت طلبات إلى المطبخ لكن لم يُسجَّل أي واحد منها جاهزا، فلا يمكن قياس وقت التحضير.' };
      }
      const peak = slowestHour(d);
      const diff = p.measured >= 5 && p.avg != null ? t.avg - p.avg : null;
      return each3((l) => {
        const v = kitchenTime(t.avg, l);
        const move = diff == null ? '' : Math.abs(diff) < 30 ? { fr: ', comme la période d’avant', en: ', same as the period before', ar: '، مثل الفترة السابقة' }[l]
          : { fr: `, ${kitchenTime(Math.abs(diff), l)} de ${diff > 0 ? 'plus' : 'moins'} qu’avant`, en: `, ${kitchenTime(Math.abs(diff), l)} ${diff > 0 ? 'slower' : 'faster'} than before`,
            ar: `، ${diff > 0 ? 'أبطأ' : 'أسرع'} من قبل بفارق ${kitchenTime(Math.abs(diff), l)}` }[l];
        const hot = !peak ? '' : { fr: ` L’heure la plus lente est ${peak.hour} h, à ${kitchenTime(peak.avg, l)}.`, en: ` The slowest hour is ${hourName(peak.hour, l)}, at ${kitchenTime(peak.avg, l)}.`,
          ar: ` أبطأ ساعة هي ${peak.hour}، بمعدل ${kitchenTime(peak.avg, l)}.` }[l];
        return { fr: `Une commande sort de cuisine en ${v} en moyenne${move}.${hot}`, en: `An order leaves the kitchen in ${v} on average${move}.${hot}`, ar: `يخرج الطلب من المطبخ في ${v} في المعدل${move}.${hot}` }[l];
      });
    }

    /* Le CSV : [en-têtes, lignes]. Les durées en minutes, virgule décimale. */
    function kitchenCsv(d, lang) {
      const i = Math.max(0, LANGS3.indexOf(lang)), l = LANGS3[i];
      const w = (...t) => t[i];
      const min = (s) => (s == null ? null : { n: (Math.round(s / 6) / 10).toFixed(1).replace('.', ',') });
      const int = (v) => ({ n: String(v || 0) });
      const head = [w('Rubrique', 'Section', 'القسم'), w('Détail', 'Detail', 'التفصيل'), w('Commandes', 'Orders', 'الطلبات'), w('Commandes mesurées', 'Measured orders', 'الطلبات المقيسة'),
        w('Préparation (min)', 'Prep (min)', 'التحضير (دقيقة)'), w('Préparation, période d’avant (min)', 'Prep, previous period (min)', 'التحضير، الفترة السابقة (دقيقة)'),
        w('Attente avant remise (min)', 'Wait before pickup (min)', 'الانتظار قبل الاستلام (دقيقة)'), w('Attente, période d’avant (min)', 'Wait, previous period (min)', 'الانتظار، الفترة السابقة (دقيقة)'), w('Total (min)', 'Total (min)', 'المجموع (دقيقة)')];
      const t = d.totals.cur, p = d.totals.prev;
      const out = [[w('Ensemble', 'Overall', 'الإجمالي'), '', int(t.orders), int(t.measured), min(t.avg), min(p.avg), min(t.wait), min(p.wait), min(t.total)]];
      for (const h of d.hours) out.push([w('Heure', 'Hour', 'الساعة'), String(h.hour).padStart(2, '0') + ':00', int(h.orders), int(h.n), min(h.avg), min(h.prev), null, null, null]);
      for (const c of d.channels) out.push([w('Canal', 'Channel', 'القناة'), c.label[l], int(c.orders), int(c.prepN), min(c.prep), min(c.prevPrep), min(c.wait), min(c.prevWait), min(c.total)]);
      for (const x of d.items) out.push([w('Plat', 'Dish', 'الطبق'), x.name, int(x.orders), int(x.orders), min(x.avg), null, null, null, null]);
      for (const s of d.slow) out.push([w('Commande lente', 'Slow order', 'طلب بطيء'), '#' + s.number + ' · ' + s.day + ' ' + s.time + ' · ' + s.label[l], int(1), int(1), min(s.prep), null, null, null, null]);
      return [head, out];
    }
    return { KITCHEN_CAP_MS, KITCHEN_TARGETS, kitchenTime, kitchenMinutes, kitchenQuantile, kitchenOnTime, buildKitchen, slowestHour, kitchenCsv };
  })();
  /* GENERATED SHARED KiwiKitchenReport END */
  const R = KiwiKitchenReport;
  const V = window.KiwiReportViews;
  const { L, esc, ic, lang, dayTxt } = V;
  const time = (s) => R.kitchenTime(s, lang());
  const mins = (s) => (s == null ? '' : R.kitchenMinutes(s, lang()));
  const int = (n) => window.KiwiNumber?.format(n, { maximumFractionDigits: 0 }) ?? String(Math.round(n || 0));
  const orders = (n) => { const t = int(n); return L(`${t} commande${n >= 2 ? 's' : ''}`, `${t} order${n === 1 ? '' : 's'}`, n === 1 ? 'طلب واحد' : n === 2 ? 'طلبان' : n >= 3 && n <= 10 ? `${t} طلبات` : `${t} طلب`); };
  const KEY = 'kiwiKitchenTarget';
  let target = 15;
  try { const v = Number(localStorage.getItem(KEY)); if (R.KITCHEN_TARGETS.includes(v)) target = v; } catch (_) { /* 15 minutes */ }
  function setTarget(v) {
    if (!R.KITCHEN_TARGETS.includes(Number(v))) return;
    target = Number(v);
    try { localStorage.setItem(KEY, String(target)); } catch (_) { /* vaut pour cette page */ }
  }

  const CSS = `
.kt{display:grid;gap:16px;--kt-prep:var(--atlas,#0B6E4F);--kt-wait:rgba(11,110,79,.34)}
html[data-theme=dark] .kt,body[data-vexel-mode=dark] .kt{--kt-wait:rgba(125,242,176,.38)}
.kt .rp-kpis{grid-template-columns:repeat(auto-fit,minmax(150px,1fr))}.kt .rp-kpi.hero{grid-column:1/-1}.kt .rp-kpi small{display:flex;flex-wrap:wrap;align-items:center;gap:0 4px}
@media(min-width:1100px){.kt .rp-kpis{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr)}.kt .rp-kpi.hero{grid-column:span 2}}
.kt-head{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:10px 18px;margin-bottom:18px}
.kt-head h3{margin:0;font-size:16px;letter-spacing:-.01em}
.kt-head p{margin:3px 0 0;font-size:12.5px;line-height:1.45;color:var(--n-500,#6F6C65);max-width:80ch}
.kt-goal{display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--n-500,#6F6C65)}
.kt-tips{display:grid;gap:0;margin:0;padding:0;list-style:none}
.kt-tips li{display:grid;grid-template-columns:auto minmax(0,1fr);gap:12px;align-items:start;padding:12px 0;border-top:1px solid var(--n-100,rgba(10,15,13,.07));font-size:14px;line-height:1.5}
.kt-tips li:first-child{border-top:0;padding-top:0}.kt-tips li:last-child{padding-bottom:0}
.kt-tips .rp-i{width:20px;height:20px;margin-top:1px;color:var(--atlas,#0B6E4F)}
.kt-plot{position:relative;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:4px;height:190px;padding-top:20px;border-bottom:1px solid var(--n-200,rgba(10,15,13,.14))}
.kt-col{position:relative;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;min-width:0;height:100%}
.kt-col i{display:block;flex:none;width:min(100%,34px);border-radius:4px 4px 0 0;background:var(--kt-prep);min-height:2px}
.kt-col.over i{background:var(--rp-down,#B3261E)}
.kt-col b{position:relative;z-index:2;padding:0 3px;border-radius:4px;background:var(--surface,#FFFDFA);font-size:12px;font-weight:600;line-height:18px;font-variant-numeric:tabular-nums;color:var(--ink,#0A0F0D)}
.kt-col.none b{color:var(--n-500,#6F6C65);font-weight:400}
.kt-line{position:absolute;inset-inline:0;border-top:1.5px dashed var(--n-500,#6F6C65);opacity:.75;pointer-events:none;z-index:1}
.kt-axis{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:4px;margin-top:6px;text-align:center;font-size:11px;color:var(--n-500,#6F6C65);font-variant-numeric:tabular-nums}
.kt-sub{margin:16px 0 4px;font-size:12px;color:var(--n-500,#6F6C65)}
.kt-load .kt-col b{background:none}
html[data-theme=dark] .kt-col b,body[data-vexel-mode=dark] .kt-col b{background:none;text-shadow:0 0 3px #0E0E0E,0 0 3px #0E0E0E,0 0 3px #0E0E0E}
.kt-plot.kt-load{height:54px;padding-top:0;border-bottom:0}
.kt-load .kt-col i{background:var(--n-200,rgba(10,15,13,.16));border-radius:3px}
.kt-load .kt-col b{font-size:11px;font-weight:500;line-height:16px;color:var(--n-500,#6F6C65)}
.kt-key{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:14px;font-size:12px;color:var(--n-500,#6F6C65)}
.kt-key i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-inline-end:6px;vertical-align:-1px}
.kt-key i.ln{height:0;width:16px;border-radius:0;border-top:1.5px dashed currentColor;vertical-align:3px}
.kt-ch{display:grid;grid-template-columns:minmax(96px,150px) minmax(0,1fr) minmax(84px,auto);gap:6px 18px;align-items:center;padding:14px 0;border-top:1px solid var(--n-100,rgba(10,15,13,.07))}
.kt-head+.kt-ch{border-top:0;padding-top:0}
.kt-ch b{display:block;font-size:14.5px;font-weight:600}
.kt-ch small{display:block;font-size:12px;line-height:1.45;color:var(--n-500,#6F6C65)}
.kt-ch .tl{display:grid;gap:6px;min-width:0}
.kt-ch .bar{display:flex;gap:2px;height:14px}
.kt-ch .bar i{display:block;height:100%;min-width:3px;border-radius:4px}
.kt-ch .bar .p{background:var(--kt-prep)}.kt-ch .bar .w{background:var(--kt-wait)}
.kt-ch .val{text-align:end}
.kt-ch .val b{font-size:20px;letter-spacing:-.01em;font-variant-numeric:tabular-nums}
.kt-ch .val b.na{font-size:13px;font-weight:500;color:var(--n-500,#6F6C65);letter-spacing:0}
.kt-grid{display:grid;gap:3px;align-items:center;font-size:11px;font-variant-numeric:tabular-nums;text-align:center;color:var(--n-500,#6F6C65)}
.kt-grid .wd{text-align:start;padding-inline-end:8px;white-space:nowrap;font-size:12px}
.kt-grid i{font-style:normal;display:grid;place-items:center;height:30px;border-radius:6px;background:var(--n-100,rgba(10,15,13,.05));color:var(--ink,#0A0F0D)}
.kt-grid i.hi{color:#F7F5F0}
.kt-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:16px;align-items:start}
.kt-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 14px;padding:11px 0;border-top:1px solid var(--n-100,rgba(10,15,13,.07));font-size:13.5px}
.kt-head+.kt-row{border-top:0;padding-top:0}
.kt-row b{text-align:end;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.kt-row .nm{font-weight:500;overflow-wrap:anywhere}
.kt-row small{font-size:12px;line-height:1.45;color:var(--n-500,#6F6C65)}
.kt-row small.r{text-align:end;white-space:nowrap}
.kt details{margin-top:14px;font-size:13px}
.kt summary{cursor:pointer;color:var(--atlas,#0B6E4F);font-weight:500;min-height:32px;display:inline-flex;align-items:center}
.kt-how{display:grid;gap:8px;justify-items:start;padding:24px}
.kt-how b{font-size:16px;font-weight:600}
.kt-how p{margin:0;max-width:62ch;font-size:14px;line-height:1.55;color:var(--n-700,#3a4440)}
@media(max-width:640px){.kt-plot{gap:3px;height:170px}.kt-axis{gap:3px}.kt-col b{font-size:11px}.kt-axis.many span:nth-child(even){visibility:hidden}
.kt-ch{grid-template-columns:minmax(0,1fr) auto}.kt-ch .tl{grid-column:1/-1;grid-row:2}}
/* Sur papier, une grille coupée entre deux pages superpose ses blocs : on empile. */
@media print{.kt details,.kt-goal{display:none}.kt,.kt-two{display:block}.kt>*+*,.kt-two>*+*{margin-top:16px}.rp-page:has(.kt){display:block}.rp-page:has(.kt)>*+*{margin-top:16px}}
`;

  /* L'écart en minutes, pas en pour cent : « +2 min » se comprend en cuisine.
     Moins d'une demi-minute n'est pas un changement. */
  const steady = (cur, prev) => Math.abs(cur - prev) < 30;
  function gap(cur, prev) {
    if (steady(cur, prev)) return `<span class="rp-d flat">${esc(L('comme avant', 'same as before', 'مثل السابق'))}</span>`;
    const up = cur > prev;
    return `<span class="rp-d ${up ? 'down' : 'up'}">${ic(up ? 'trending_up' : 'trending_down')}<bdi>${up ? '+' : '\u2212'}${esc(time(Math.abs(cur - prev)))}</bdi></span>`;
  }
  function tile(label, cur, prev, opts) {
    const o = opts || {};
    return `<div class="rp-kpi${o.hero ? ' hero' : ''}"><span>${esc(label)}</span><b>${esc(o.text != null ? o.text : time(cur))}</b>
      <small>${cur != null && prev != null ? gap(cur, prev) + (steady(cur, prev) ? '' : ' · ' + esc(L('avant', 'before', 'قبل')) + ' ' + esc(time(prev))) : esc(o.note || '')}</small></div>`;
  }

  function kpis(d) {
    const c = d.totals.cur, p = d.totals.prev;
    const on = R.kitchenOnTime(c.hist, target), onBefore = R.kitchenOnTime(p.hist, target);
    return `<div class="rp-kpis">
      ${tile(L('Préparation, en moyenne', 'Prep time, average', 'وقت التحضير، المعدل'), c.avg, p.avg, { hero: 1, note: L('de l’envoi en cuisine à « prêt »', 'from sent to the kitchen to ready', 'من الإرسال إلى المطبخ حتى «جاهز»') })}
      ${tile(L(`Prêtes en ${target} min`, `Ready within ${target} min`, `جاهزة خلال ${target} دقيقة`), null, null, { text: V.pctTxt(on), note: onBefore == null ? '' : L('avant', 'before', 'قبل') + ' ' + V.pctTxt(onBefore) })}
      ${tile(L('Attente avant remise', 'Wait before pickup', 'الانتظار قبل الاستلام'), c.wait, p.wait, { note: c.wait == null ? L('pas encore mesurée', 'not measured yet', 'لم يُقس بعد') : '' })}
      ${c.p90 == null ? '' : tile(L('9 commandes sur 10 en moins de', '9 orders out of 10 under', '9 طلبات من 10 في أقل من'), c.p90, p.p90)}
      ${tile(L('Commandes en cuisine', 'Kitchen orders', 'طلبات المطبخ'), null, null, { text: int(c.orders), note: L(`temps mesuré sur ${V.pctTxt(c.coverage)}`, `timed on ${V.pctTxt(c.coverage)}`, `قيس الوقت في ${V.pctTxt(c.coverage)} منها`) })}
    </div>`;
  }

  const TIP = { coverage: 'lightbulb', rush: 'schedule', pickup: 'two_wheeler', dish: 'lunch_dining' };
  function tips(d) {
    if (!d.tips.length) return '';
    return `<section class="rp-card"><div class="kt-head"><h3>${esc(L('À regarder en premier', 'Look at this first', 'ابدأ من هنا'))}</h3></div>
      <ul class="kt-tips">${d.tips.map((t) => `<li>${ic(TIP[t.kind] || 'lightbulb')}<span>${esc(t.text[lang()] || t.text.fr)}</span></li>`).join('')}</ul></section>`;
  }

  const hourTxt = (h) => (lang() === 'fr' ? h + ' h' : String(h).padStart(2, '0') + ':00');
  function hours(d) {
    const list = d.hours;
    const max = Math.max(target * 60 * 1.25, ...list.map((h) => h.avg || 0));
    const load = Math.max(0.1, ...list.map((h) => h.perDay));
    const one = d.period.days === 1;
    const goal = `<div class="kt-goal"><span>${esc(L('Objectif', 'Target', 'الهدف'))}</span><div class="rp-seg" data-lens-demo role="group" aria-label="${esc(L('Objectif de préparation en minutes', 'Prep target in minutes', 'هدف التحضير بالدقائق'))}">
      ${R.KITCHEN_TARGETS.map((m) => `<button type="button" data-lens-item class="${m === target ? 'on' : ''}" data-action="rp-kt" data-arg="${m}" aria-pressed="${m === target}">${esc(L(`${m} min`, `${m} min`, `${m} د`))}</button>`).join('')}</div></div>`;
    const cols = list.map((h) => {
      const tip = `${hourTxt(h.hour)} · ${h.avg == null ? L('non mesuré', 'not timed', 'غير مقيس') : time(h.avg)} · ${orders(h.orders)}`;
      return h.avg == null ? `<div class="kt-col none" title="${esc(tip)}"><b>·</b></div>`
        : `<div class="kt-col${Math.round(h.avg / 60) > target ? ' over' : ''}" title="${esc(tip)}"><b>${esc(mins(h.avg))}</b><i style="height:calc((100% - 18px) * ${(h.avg / max).toFixed(4)})"></i></div>`;
    }).join('');
    const num = (v) => (v >= 10 || Number.isInteger(v) ? int(v) : L(v.toFixed(1).replace('.', ','), v.toFixed(1), v.toFixed(1)));
    const bars = list.map((h) => `<div class="kt-col" title="${esc(hourTxt(h.hour) + ' · ' + orders(h.orders))}"><b>${h.orders ? esc(list.length > 12 ? int(Math.max(1, Math.round(h.perDay))) : num(h.perDay)) : ''}</b><i style="height:calc((100% - 16px) * ${(h.perDay / load).toFixed(4)})"></i></div>`).join('');
    const th = (t, n) => `<th${n ? ' class="n"' : ''}>${esc(t)}</th>`;
    const rows = list.map((h) => `<tr><td>${esc(hourTxt(h.hour))}</td><td class="n">${esc(int(h.orders))}</td><td class="n">${esc(time(h.avg))}</td><td class="n">${esc(time(h.prev))}</td></tr>`).join('');
    return `<section class="rp-card"><div class="kt-head"><div><h3>${esc(L('Temps de préparation par heure', 'Prep time by hour', 'وقت التحضير حسب الساعة'))}</h3>
        <p>${esc(L('En minutes, à l’heure où la commande part en cuisine.', 'In minutes, at the hour the order goes to the kitchen.', 'بالدقائق، حسب ساعة إرسال الطلب إلى المطبخ.'))}</p></div>${goal}</div>
      <div role="img" aria-label="${esc(L('Temps de préparation moyen par heure', 'Average prep time by hour', 'معدل وقت التحضير حسب الساعة'))}"><div class="kt-plot">${cols}<span class="kt-line" style="bottom:calc((100% - 38px) * ${((target * 60) / max).toFixed(4)})"></span></div></div>
      <div class="kt-axis${list.length > 12 ? ' many' : ''}" aria-hidden="true">${list.map((h) => `<span>${h.hour}${lang() === 'fr' && list.length <= 12 ? ' h' : ''}</span>`).join('')}</div>
      <p class="kt-sub">${esc(one ? L('Commandes envoyées chaque heure', 'Orders sent each hour', 'الطلبات المرسلة في كل ساعة') : L('Commandes par heure, en moyenne par jour', 'Orders per hour, daily average', 'الطلبات في الساعة، المعدل اليومي'))}</p>
      <div class="kt-plot kt-load" aria-hidden="true">${bars}</div>
      <div class="kt-key"><span><i style="background:var(--kt-prep)"></i>${esc(L('Dans l’objectif', 'On target', 'ضمن الهدف'))}</span><span><i style="background:var(--rp-down)"></i>${esc(L('Au-dessus', 'Over target', 'فوق الهدف'))}</span><span><i class="ln"></i>${esc(L(`Objectif ${target} min`, `${target} min target`, `الهدف ${target} دقيقة`))}</span></div>
      <details><summary>${esc(L('Voir les chiffres', 'See the numbers', 'عرض الأرقام'))}</summary><div class="rp-scroll"><table class="rp-table"><thead><tr>${th(L('Heure', 'Hour', 'الساعة'))}${th(L('Commandes', 'Orders', 'الطلبات'), 1)}${th(L('Préparation', 'Prep', 'التحضير'), 1)}${th(L('Avant', 'Before', 'قبل'), 1)}</tr></thead><tbody>${rows}</tbody></table></div></details></section>`;
  }

  function channels(d) {
    const list = d.channels;
    const max = Math.max(1, ...list.map((c) => (c.prep || 0) + (c.wait || 0)));
    const row = (c) => {
      const pr = c.prep == null ? '' : L(`prête en ${time(c.prep)}`, `ready in ${time(c.prep)}`, `جاهز في ${time(c.prep)}`);
      const most = c.waitMax == null ? '' : L(`9 sur 10 en moins de ${time(c.waitMax)}`, `9 in 10 under ${time(c.waitMax)}`, `9 من 10 في أقل من ${time(c.waitMax)}`);
      return `<div class="kt-ch"><div><b>${esc(c.label[lang()] || c.label.fr)}</b><small>${esc(orders(c.orders))}</small></div>
        <div class="tl"><div class="bar" aria-hidden="true">${c.prep ? `<i class="p" style="width:${((c.prep / max) * 100).toFixed(1)}%"></i>` : ''}${c.wait ? `<i class="w" style="width:${((c.wait / max) * 100).toFixed(1)}%"></i>` : ''}</div>
          <small>${esc([pr, most && L('attente : ', 'wait: ', 'الانتظار: ') + most].filter(Boolean).join(' · '))}</small></div>
        <div class="val">${c.wait == null ? `<b class="na">${esc(L('non mesurée', 'not timed', 'غير مقيس'))}</b>` : `<b>${esc(time(c.wait))}</b><small>${c.prevWait == null ? esc(L('d’attente', 'wait', 'انتظار')) : gap(c.wait, c.prevWait)}</small>`}</div></div>`;
    };
    return `<section class="rp-card"><div class="kt-head"><div><h3>${esc(L('Attente avant remise, par canal', 'Wait before pickup, by channel', 'الانتظار قبل الاستلام، حسب القناة'))}</h3>
        <p>${esc(L('Combien de temps une commande prête attend son livreur, son client ou son serveur.', 'How long a ready order waits for its rider, its customer or its waiter.', 'كم ينتظر الطلب الجاهز السائق أو الزبون أو النادل.'))}</p></div></div>
      ${list.map(row).join('')}
      <div class="kt-key"><span><i style="background:var(--kt-prep)"></i>${esc(L('Préparation', 'Prep', 'التحضير'))}</span><span><i style="background:var(--kt-wait)"></i>${esc(L('Attente', 'Wait', 'الانتظار'))}</span></div></section>`;
  }

  const WD = () => L('lun.,mar.,mer.,jeu.,ven.,sam.,dim.', 'Mon,Tue,Wed,Thu,Fri,Sat,Sun', 'الاثنين,الثلاثاء,الأربعاء,الخميس,الجمعة,السبت,الأحد').split(',');
  function week(d) {
    if (d.days < 5) return '';
    const hs = d.hours.map((h) => h.hour);
    const all = d.grid.flatMap((r) => hs.map((h) => r[h].avg)).filter((v) => v != null);
    if (!all.length) return '';
    const lo = Math.min(...all), hi = Math.max(...all);
    const cell = (c, wd, h) => {
      if (c.avg == null) return '<i></i>';
      const a = 0.1 + 0.9 * ((c.avg - lo) / Math.max(1, hi - lo));
      return `<i class="${a > 0.85 ? 'hi' : ''}" style="background:rgba(11,110,79,${a.toFixed(2)})" title="${esc(WD()[wd] + ' ' + hourTxt(h) + ' · ' + time(c.avg) + ' · ' + orders(c.orders))}">${esc(mins(c.avg))}</i>`;
    };
    return `<section class="rp-card"><div class="kt-head"><div><h3>${esc(L('La semaine de la cuisine', 'The kitchen’s week', 'أسبوع المطبخ'))}</h3>
        <p>${esc(L('Minutes de préparation par jour et par heure. Plus la couleur est forte, plus c’est lent : c’est là qu’il faut du monde.', 'Prep minutes by day and hour. The stronger the colour, the slower: that is where you need people.', 'دقائق التحضير حسب اليوم والساعة. كلما كان اللون أقوى كان المطبخ أبطأ: هناك تحتاج إلى فريق أكبر.'))}</p></div></div>
      <div class="rp-scroll"><div class="kt-grid" style="grid-template-columns:auto repeat(${hs.length},minmax(26px,1fr));min-width:${60 + hs.length * 29}px"><span></span>${hs.map((h) => `<span>${h}</span>`).join('')}
        ${d.grid.map((r, wd) => `<span class="wd">${esc(WD()[wd])}</span>${hs.map((h) => cell(r[h], wd, h)).join('')}`).join('')}</div></div></section>`;
  }

  function details(d) {
    const dish = (x) => `<div class="kt-row"><span class="nm">${esc(x.name)}</span><b>${esc(time(x.avg))}</b><small>${esc(orders(x.orders))}</small><small class="r">${Math.abs(x.over) < 30 ? esc(L('dans la moyenne', 'about average', 'في المعدل')) : `<bdi dir="ltr">${x.over > 0 ? '+' : '\u2212'}${esc(time(Math.abs(x.over)))}</bdi>`}</small></div>`;
    const slow = (s) => `<div class="kt-row"><span class="nm">#${s.number} · ${esc(s.table ? L('table ', 'table ', 'طاولة ') + s.table : s.label[lang()] || s.label.fr)}</span><b>${esc(time(s.prep))}</b>
      <small>${esc(s.items.map((i) => (i.qty > 1 ? i.qty + ' × ' : '') + i.name).join(', '))}</small><small class="r">${esc(dayTxt(s.day))} ${esc(s.time)}</small></div>`;
    const card = (title, sub, body) => `<section class="rp-card"><div class="kt-head"><div><h3>${esc(title)}</h3><p>${esc(sub)}</p></div></div>${body}</section>`;
    return `<div class="kt-two">${d.items.length ? card(L('Les plats qui prennent du temps', 'Dishes that take time', 'الأطباق التي تأخذ وقتا'),
      L('Temps moyen des commandes où le plat figure, face à la moyenne.', 'Average time of the orders that include the dish, against the overall average.', 'معدل وقت الطلبات التي فيها الطبق، مقارنة بالمعدل العام.'), d.items.map(dish).join('')) : ''}
      ${d.slow.length ? card(L('Les commandes les plus longues', 'The longest orders', 'أطول الطلبات'), L('Pour retrouver ce qui a coincé.', 'To find out what got stuck.', 'لمعرفة أين وقع التأخير.'), d.slow.map(slow).join('')) : ''}</div>`;
  }

  function render(d) {
    const t = d.totals.cur;
    const style = `<style>${CSS}</style>`;
    if (!t.orders) {
      return `<div class="kt">${style}<section class="rp-card kt-how"><b>${esc(L('Rien à mesurer pour l’instant', 'Nothing to time yet', 'لا شيء لقياسه حاليا'))}</b>
        <p>${esc(L('Ce rapport se remplit tout seul dès que la caisse ou le serveur envoie des commandes en cuisine. Essayez une autre période.', 'This report fills itself as soon as the till or the waiter sends orders to the kitchen. Try another period.', 'يمتلئ هذا التقرير وحده بمجرد إرسال الطلبات من الصندوق أو النادل إلى المطبخ. جرّب فترة أخرى.'))}</p></section></div>`;
    }
    if (!t.measured) {
      return `<div class="kt">${style}<section class="rp-card kt-how"><b>${esc(L(`${orders(t.orders)} en cuisine, aucune marquée prête`, `${orders(t.orders)} sent to the kitchen, none marked ready`, `${orders(t.orders)} في المطبخ ولم يُسجَّل أي واحد منها جاهزا`))}</b>
        <p>${esc(L('Quand un plat sort, touchez « Marquer prêt » sur l’écran cuisine ou sur la commande à la caisse. Le temps de préparation par heure apparaît ici dès la première commande.', 'When a dish goes out, tap Mark ready on the kitchen screen or on the order at the till. Prep time by hour shows up here from the first order.', 'عند خروج الطبق، اضغط «علّم كجاهز» على شاشة المطبخ أو على الطلب في الصندوق. يظهر وقت التحضير حسب الساعة هنا منذ أول طلب.'))}</p>
        ${t.total == null ? '' : `<p>${esc(L(`En attendant : de l’envoi à la remise, une commande prend ${time(t.total)} en moyenne.`, `Meanwhile: from sent to handed over, an order takes ${time(t.total)} on average.`, `في انتظار ذلك: من الإرسال إلى التسليم يأخذ الطلب ${time(t.total)} في المعدل.`))}</p>`}</section></div>`;
    }
    const stale = t.stale ? ' ' + L(`${orders(t.stale)} restée${t.stale >= 2 ? 's' : ''} ouverte${t.stale >= 2 ? 's' : ''} plus de 2 h à l’écran ${t.stale >= 2 ? 'ne comptent' : 'ne compte'} pas.`, `${orders(t.stale)} left open on screen for over 2 h ${t.stale === 1 ? 'is' : 'are'} left out.`, `لا تُحتسب الطلبات التي بقيت مفتوحة على الشاشة أكثر من ساعتين (${int(t.stale)}).`) : '';
    return `<div class="kt">${style}${kpis(d)}${tips(d)}${hours(d)}${channels(d)}${week(d)}${details(d)}
      <p class="rp-note">${esc(L('Préparation : de l’envoi en cuisine au bouton « Marquer prêt ». Attente : de là à la remise, notée par la caisse, ou par Glovo quand le coursier passe.', 'Prep: from sent to the kitchen to the Mark ready button. Wait: from there to handover, recorded by the till, or by Glovo when the rider comes.', 'التحضير: من الإرسال إلى المطبخ حتى زر «علّم كجاهز». الانتظار: من تلك اللحظة حتى التسليم، كما يسجله الصندوق، أو Glovo عند مرور السائق.') + stale)}</p></div>`;
  }

  /* La démo : des commandes tirées des heures de vente de la démo, regroupées
     comme D1 les regroupe, puis le même calcul que le serveur. */
  const MIX = [['surplace', 0.46, 70], ['emporter', 0.2, 190], ['glovo', 0.22, 480], ['yassir', 0.12, 330]];
  function demo(cells, dishes, rnd, label, cutoff) {
    const rows = { hours: [], prep: [], wait: [], channels: [], items: [], slow: [] };
    const slots = [], by = { prep: new Map(), wait: new Map(), channels: new Map(), items: new Map() };
    const bump = (map, key, seed, add) => { const r = map.get(key) || seed; for (const k of Object.keys(add)) r[k] = (r[k] || 0) + add[k]; map.set(key, r); };
    let number = 100;
    for (const pd of ['c', 'p']) {
      for (const c of cells[pd]) {
        const h = slots.push({ day: c.day, hour: c.hour, weekday: c.wd }) - 1;
        const hr = { pd, site: 0, h, n: 0, np: 0, sp: 0 };
        for (let i = 0; i < c.tickets; i++) {
          const key = pd + c.day + c.hour + '-' + i, a = rnd(key), b = rnd(key + 'p'), w = rnd(key + 'w');
          let x = a; const mix = MIX.find((m) => (x -= m[1]) < 0) || MIX[0], code = mix[0];
          const picks = dishes.filter((_, j) => rnd(key + 'd' + j) < 0.28).slice(0, 3);
          if (!picks.length) picks.push(dishes[Math.floor(b * dishes.length)]);
          const heavy = Math.max(...picks.map((q) => q[1]));
          hr.n += 1;
          bump(by.channels, pd + code, { pd, ch: code }, { n: 1 });
          if (rnd(key + 'r') < 0.07) continue;
          const prep = Math.round((200 + heavy * 60 + Math.max(0, c.tickets - 6) * 48 + (c.wd === 5 ? 90 : 0) + b * b * 420 + (pd === 'p' ? 70 : 0)) * 1000);
          const wait = Math.round(mix[2] * (0.4 + 1.2 * w) * 1000);
          hr.np += 1; hr.sp += prep;
          const pm = Math.min(119, Math.floor(prep / 60000)), wm = Math.floor(wait / 60000);
          bump(by.prep, pd + code + pm, { pd, ch: code, m: pm }, { n: 1, s: prep });
          bump(by.wait, pd + code + wm, { pd, ch: code, m: wm }, { n: 1, s: wait });
          bump(by.channels, pd + code, { pd, ch: code }, { nt: 1, st: prep + wait });
          if (pd === 'c') {
            picks.forEach((q) => bump(by.items, q[0], { name: q[0] }, { n: 1, s: prep }));
            rows.slow.push({ site: 0, number: number++, tb: code === 'surplace' ? String(1 + Math.floor(w * 18)) : '', ch: code, sent: h * 3600000 + Math.floor(a * 60) * 60000, prep, lines: JSON.stringify(picks.map((q) => ({ name: q[0], qty: 1 }))) });
          }
        }
        rows.hours.push(hr);
      }
    }
    for (const k of Object.keys(by)) rows[k] = [...by[k].values()];
    rows.slow = rows.slow.sort((x, y) => y.prep - x.prep).slice(0, 8);
    return R.buildKitchen(rows, (_, h) => slots[h], label, cutoff);
  }

  /* L'onglet n'existe que là où il y a une cuisine : les restaurants, et la
     démo Café Atlas (seule démo avec des commandes envoyées en cuisine). */
  const available = (demoVenue) => {
    if (demoVenue) return demoVenue === 'cafeAtlas';
    try { return !!window.KiwiRestaurantMenuWorkspace?.isRestaurant?.(); } catch (_) { return false; }
  };
  window.KiwiReportKitchen = { render, demo, setTarget, available, csv: R.kitchenCsv };
})();
