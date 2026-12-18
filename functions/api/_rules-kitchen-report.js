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

export const KITCHEN_CAP_MS = 2 * 3600000;
export const KITCHEN_TARGETS = [10, 15, 20, 30];
const LANGS3 = ['fr', 'en', 'ar'];
const each3 = (fn) => Object.fromEntries(LANGS3.map((l) => [l, fn(l)]));
const num = (v) => Number(v) || 0;
const secs = (ms, n) => (n > 0 ? Math.round(ms / n / 1000) : null);

/* « 45 s », « 4,5 min », « 14 min ». Sous dix minutes, la demi-minute compte. */
export function kitchenTime(s, lang) {
  if (s == null) return '–';
  if (s < 60) return Math.round(s) + (lang === 'ar' ? ' ثانية' : ' s');
  const v = kitchenMinutes(s, lang);
  if (lang !== 'ar') return v + ' min';
  if (v === '1') return 'دقيقة واحدة';
  if (v === '2') return 'دقيقتين';
  return v + (/^([3-9]|10)$/.test(v) ? ' دقائق' : ' دقيقة');
}
export function kitchenMinutes(s, lang) {
  const m = s / 60;
  if (m >= 9.75) return String(Math.round(m));
  return String(Math.round(m * 2) / 2).replace('.', lang === 'fr' ? ',' : '.');
}

/* La durée sous laquelle tombent `q` commandes sur cent, lue dans un compte
   par minute. À la minute près : la fin de la minute où l'on passe le seuil. */
export function kitchenQuantile(hist, q) {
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
export function kitchenOnTime(hist, target) {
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
export function buildKitchen(rows, clock, label, cutoff) {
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
export function slowestHour(d) {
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
export function kitchenCsv(d, lang) {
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
