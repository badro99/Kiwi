/* kiwi-os.com/status · les états lus en direct sur /api/status à chaque visite,
 * puis toutes les 60 secondes tant que la page est ouverte.
 *   · chaque ligne [data-status-key] prend l'état mesuré par le serveur ;
 *   · le bandeau dit l'état d'ensemble et l'heure réelle de la mesure ;
 *   · si /api/status ne répond pas depuis ce navigateur, la page le dit, et
 *     rappelle que la caisse continue hors ligne ;
 *   · les incidents viennent de functions/api/_status-incidents.js.
 * Le support (des personnes) n'est jamais présenté comme mesuré. */
(function (root) {
  'use strict';
  var T = {
    fr: {
      operational: 'Opérationnel', degraded: 'Ralenti', down: 'Indisponible', offline: 'Mode hors ligne', queued: 'En attente', unknown: 'Non mesuré',
      partial: 'Mesure partielle', allOk: 'Le serveur et la base de données Kiwi répondent.', someSlow: 'Certains services sont ralentis.', someDown: 'Le serveur Kiwi rencontre un incident.',
      noReach: 'Kiwi ne répond pas depuis votre connexion.', noReachMeta: 'Vérifiez votre réseau. La caisse continue d’encaisser hors ligne.',
      checking: 'Vérification en cours…', measured: 'Mesuré à {time} · base de données {ms} ms', measuredNoMs: 'Mesuré à {time}',
      offlineNote: 'Les ventes restent sur la caisse et remontent au retour du serveur.',
      noIncident: 'Aucun incident déclaré. Les états ci-dessus sont mesurés en direct à chaque visite : le serveur Kiwi et sa base de données répondent-ils ? Si un service vous semble indisponible, écrivez-nous sur WhatsApp.',
      resolved: 'Résolu', ongoing: 'En cours',
      page: {},
    },
    en: {
      operational: 'Operational', degraded: 'Slow', down: 'Unavailable', offline: 'Offline mode', queued: 'Queued', unknown: 'Not measured',
      partial: 'Partial check', allOk: 'The Kiwi server and database are responding.', someSlow: 'Some services are slow.', someDown: 'The Kiwi server has an incident.',
      noReach: 'Kiwi does not answer from your connection.', noReachMeta: 'Check your network. The till keeps selling offline.',
      checking: 'Checking…', measured: 'Measured at {time} · database {ms} ms', measuredNoMs: 'Measured at {time}',
      offlineNote: 'Sales stay on the till and sync when the server is back.',
      noIncident: 'No incident reported. The states above are measured live on every visit: do the Kiwi server and its database answer? If a service looks unavailable to you, message us on WhatsApp.',
      resolved: 'Resolved', ongoing: 'Ongoing',
      page: {
        scope: 'Estimated service status. This check does not test your equipment or local network.', printerHelp: 'Troubleshoot printing', printerHref: '/support?lang=en#printer-en', title: 'Service status.', checking: 'Checking…', live: 'Live check of the Kiwi server and its database', pending: 'Checking',
        dashboard: 'Dashboard', dashboardDesc: 'Management, sales, stock, team · web and mobile',
        caisse: 'Till', caisseDesc: 'Payments and receipts · works offline',
        serveur: 'Waiter ordering', serveurDesc: 'Table orders from the waiter’s phone',
        livelink: 'Live Link sync', livelinkDesc: 'Till and waiter sales sent up to the dashboard',
        print: 'Print bridge', printDesc: 'Relay to the thermal printers on the local network',
        people: 'Support', peopleDesc: 'WhatsApp · French, Arabic (Darija or Modern Standard), English', peopleTag: 'On WhatsApp',
        incidents: 'Incidents', incidentsIntro: 'The states above are measured live on every visit. If a service looks unavailable to you, message us on WhatsApp: we answer during support hours.',
        support: 'Support', supportHref: '/support?lang=en',
      },
    },
    ar: {
      operational: 'يعمل', degraded: 'بطيء', down: 'غير متاح', offline: 'وضع دون اتصال', queued: 'في الانتظار', unknown: 'لم يُقَس بعد',
      partial: 'الفحص غير مكتمل', allOk: 'خادم Kiwi وقاعدة البيانات يستجيبان.', someSlow: 'بعض الخدمات بطيئة.', someDown: 'هناك عطل في خادم Kiwi.',
      noReach: 'تعذّر الوصول إلى Kiwi من شبكتك.', noReachMeta: 'تحقّق من اتصالك بالإنترنت. الصندوق يواصل البيع دون اتصال.',
      checking: 'جارٍ التحقق…', measured: 'آخر فحص {time} · قاعدة البيانات {ms} ملّي ثانية', measuredNoMs: 'آخر فحص {time}',
      offlineNote: 'تُحفظ المبيعات في الصندوق وتُرسَل عند عودة الخادم.',
      noIncident: 'لا يوجد أي عطل مُعلن. الحالات أعلاه تُقاس مباشرة عند كل زيارة: هل يجيب خادم Kiwi وقاعدة بياناته؟ إذا بدت لك خدمة غير متاحة، راسلنا على واتساب.',
      resolved: 'تمّ الإصلاح', ongoing: 'قيد المعالجة',
      page: {
        scope: 'حالة الخدمات تقديرية. لا يشمل الفحص أجهزتك أو شبكتك المحلية.', printerHelp: 'حل مشاكل الطابعة', printerHref: '/support?lang=ar#printer-ar', title: 'حالة الخدمات', checking: 'جارٍ التحقق…', live: 'فحص مباشر لخادم Kiwi وقاعدة بياناته', pending: 'جارٍ الفحص',
        dashboard: 'لوحة التحكم', dashboardDesc: 'الإدارة والمبيعات والمخزون والفريق · على الويب والهاتف',
        caisse: 'الصندوق', caisseDesc: 'التحصيل والتذاكر · يعمل دون اتصال',
        serveur: 'طلبات النادل', serveurDesc: 'تسجيل طلبات الطاولات من هاتف النادل',
        livelink: 'مزامنة Live Link', livelinkDesc: 'وصول مبيعات الصندوق والنادل إلى لوحة التحكم',
        print: 'جسر الطباعة', printDesc: 'الربط مع الطابعات الحرارية في الشبكة المحلية',
        people: 'الدعم', peopleDesc: 'واتساب · العربية (الدارجة أو الفصحى) والفرنسية والإنجليزية', peopleTag: 'على واتساب',
        incidents: 'الأعطال', incidentsIntro: 'الحالات أعلاه تُقاس مباشرة عند كل زيارة. إذا بدت لك خدمة غير متاحة، راسلنا على واتساب: نردّ عليك خلال ساعات الدعم.',
        support: 'المساعدة', supportHref: '/support?lang=ar',
      },
    },
  };
  /* Non mesuré : une pastille grise, ni verte ni orange. On ne sait pas. */
  var ROW = { operational: '', degraded: 'warn', queued: 'warn', offline: 'warn', down: 'down', unknown: 'pending' };
  var KEYS = ['dashboard', 'caisse', 'serveur', 'livelink', 'print'];

  /* pure: what the page shows for one /api/status body (or null when unreachable).
     Unreachable never leaves a row on « Opérationnel » : every row reads « Non
     mesuré », and so does a row the server did not report. */
  function view(body, lang) {
    var s = T[lang] || T.fr;
    var unknown = { state: 'unknown', cls: ROW.unknown, tag: s.unknown };
    if (!body || !body.ok || !body.components) {
      var none = {}; KEYS.forEach(function (k) { none[k] = unknown; });
      return { hero: 'down', text: s.noReach, meta: s.noReachMeta, rows: none, fallback: unknown };
    }
    var rows = {}, worst = 'operational';
    var partial = false;
    KEYS.forEach(function (k) {
      var st = body.components[k]; if (!Object.prototype.hasOwnProperty.call(ROW, st)) st = 'unknown';
      if (st === 'unknown') partial = true;
      rows[k] = { state: st, cls: ROW[st] || '', tag: s[st] };
      if (st === 'down' || st === 'offline' || st === 'queued') worst = 'down';
      else if (st !== 'operational' && worst === 'operational') worst = 'warn';
    });
    var time = '';
    try { time = new Date(body.at).toLocaleTimeString(lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' }); } catch (_) {}
    var meta = body.dbMs == null ? s.measuredNoMs.replace('{time}', time) : s.measured.replace('{time}', time).replace('{ms}', String(body.dbMs));
    return { hero: worst, text: worst === 'operational' ? s.allOk : worst === 'warn' ? (partial ? s.partial : s.someSlow) : s.someDown, meta: meta, rows: rows, fallback: unknown };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { view: view, T: T, KEYS: KEYS }; return; }

  var doc = root.document;
  var lang = (doc.documentElement.getAttribute('lang') || 'fr').slice(0, 2);
  if (!T[lang]) lang = 'fr';
  var S = T[lang];

  /* The page is written in French; English and Arabic come from here
     (the language is the one the page's chooser put on <html>). */
  var P = S.page || {};
  doc.querySelectorAll('[data-st]').forEach(function (el) { var t = P[el.getAttribute('data-st')]; if (t) el.textContent = t; });
  doc.querySelectorAll('[data-st-href]').forEach(function (el) { var t = P[el.getAttribute('data-st-href')]; if (t) el.setAttribute('href', t); });

  function paint(v, body) {
    var hero = doc.querySelector('[data-status-hero]');
    if (hero) {
      hero.classList.remove('warn', 'down', 'pending'); if (v.hero !== 'operational') hero.classList.add(v.hero);
      hero.querySelector('[data-status-text]').textContent = v.text;
      hero.querySelector('[data-status-meta]').textContent = v.meta;
    }
    doc.querySelectorAll('[data-status-key]').forEach(function (row) {
      var r = v.rows[row.getAttribute('data-status-key')] || v.fallback;
      if (!r) return;
      row.classList.remove('warn', 'down', 'pending'); if (r.cls) row.classList.add(r.cls);
      var tag = row.querySelector('.status-tag'); if (tag) tag.textContent = r.tag;
      var note = row.querySelector('[data-status-note]');
      if (note) note.textContent = r.state === 'offline' || r.state === 'queued' ? S.offlineNote : '';
    });
    var list = doc.querySelector('[data-status-incidents]');
    if (list && body) {
      var items = Array.isArray(body.incidents) ? body.incidents : [];
      list.textContent = '';
      if (!items.length) { var empty = doc.createElement('div'); empty.className = 'incident'; var p = doc.createElement('div'); p.className = 'incident-body'; p.textContent = S.noIncident; empty.appendChild(p); list.appendChild(empty); }
      items.forEach(function (it) {
        var box = doc.createElement('div'); box.className = 'incident';
        var h = doc.createElement('div'); h.className = 'incident-title';
        h.textContent = (it.date || '') + ' · ' + ((it.title && (it.title[lang] || it.title.fr)) || '') + ' · ' + (it.resolved ? S.resolved : S.ongoing);
        var b = doc.createElement('div'); b.className = 'incident-body';
        b.textContent = (it.body && (it.body[lang] || it.body.fr)) || '';
        box.appendChild(h); box.appendChild(b); list.appendChild(box);
      });
    }
  }
  function check() {
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 8000);
    root.fetch('/api/status', { cache: 'no-store', signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; })
      .then(function (body) { clearTimeout(timer); paint(view(body, lang), body); });
  }
  check();
  setInterval(function () { if (!doc.hidden) check(); }, 60000);
})(typeof window !== 'undefined' ? window : globalThis);
