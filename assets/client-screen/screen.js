/* Écran client · la fenêtre tournée vers le client (kiwi-ecran-client.html).
 * Elle n'ouvre aucune connexion : elle écoute la caisse du même ordinateur
 * (client-screen/till.js) et dessine ce qu'elle reçoit. */
(function () {
  'use strict';
  var T = {
    fr: { hi: 'Bienvenue', total: 'Total', cut: 'Remises', thanks: 'Merci', bye: 'À bientôt', change: 'Votre monnaie', paid: 'Payé', due: 'À payer', full: 'Plein écran', wait: 'En attente de la caisse', items: 'Votre ticket' },
    en: { hi: 'Welcome', total: 'Total', cut: 'Discounts', thanks: 'Thank you', bye: 'See you soon', change: 'Your change', paid: 'Paid', due: 'To pay', full: 'Full screen', wait: 'Waiting for the till', items: 'Your ticket' },
    ar: { hi: 'مرحبا بكم', total: 'المجموع', cut: 'التخفيضات', thanks: 'شكرا لكم', bye: 'إلى اللقاء', change: 'الباقي لكم', paid: 'تم الأداء', due: 'المبلغ المطلوب', full: 'ملء الشاشة', wait: 'في انتظار الصندوق', items: 'مشترياتكم' }
  };
  var root = document.getElementById('screen'), full = document.getElementById('full'), state = null, t = T.fr, before = {};
  var chan = window.BroadcastChannel ? new BroadcastChannel('kiwi-client-screen') : null;

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  /* « 1 234,50 MAD » : le nombre porte le poids, l'unité reste petite. En arabe « درهم » aussi, à gauche du nombre :
     non reconnue, elle s'écrivait aussi grand que le total et coupait son premier chiffre. */
  function amount(cls, s) {
    var m = /^(.*?)[\s\u00a0\u202f]*(MAD|درهم)$/.exec(String(s || '')), n = el('span', 'amt ' + (cls || '')), b = el('b', '', m ? m[1] : s);
    n.dir = m && m[2] !== 'MAD' ? 'rtl' : 'ltr'; b.dir = 'ltr';
    n.appendChild(b); if (m) n.appendChild(el('i', '', m[2]));
    return n;
  }
  function brand() {
    var s = state && state.shop || {}, box = el('div', 'brand');
    if (/^data:image\//.test(s.logo || '')) { var img = el('img'); img.src = s.logo; img.alt = s.name || ''; box.appendChild(img); }
    else if (s.name) { var b = el('bdi', '', s.name); box.appendChild(b); }
    else { var k = el('img', 'kiwi'); k.src = '/images/kiwi-logo.svg'; k.alt = 'Kiwi'; box.appendChild(k); }
    return box;
  }
  function idle(msg) {
    var box = el('section', 'idle');
    box.appendChild(brand());
    box.appendChild(el('h1', '', msg || t.hi));
    return box;
  }
  function line(l, key) {
    var li = el('li', before[key] === undefined || before[key] !== l.q + l.w + l.p ? 'new' : ''), mid = el('span', 'mid'), right = el('span', 'right');
    li.appendChild(el('span', 'qty', l.w || l.q + ' ×'));
    mid.appendChild(el('bdi', 'name', l.n)); if (l.s) mid.appendChild(el('bdi', 'sub', l.s));
    if (l.was) { var w = amount('was', l.was); right.appendChild(w); }
    right.appendChild(amount('', l.p));
    li.appendChild(mid); li.appendChild(right);
    return li;
  }
  function cart(c) {
    var box = el('section', 'cart'), list = el('div', 'list'), ul = el('ol'), side = el('aside'), seen = {};
    if (c.lines.length) {
      list.appendChild(el('h2', '', t.items));
      c.lines.forEach(function (l, i) { var k = l.n + '|' + l.s + '|' + i; ul.appendChild(line(l, k)); seen[k] = l.q + l.w + l.p; });
      list.appendChild(ul); box.appendChild(list);
    } else box.classList.add('only');
    before = seen;
    side.appendChild(brand());
    var sum = el('div', 'sum');
    if (c.cut) { var cut = el('p', 'cut'); cut.appendChild(el('span', '', t.cut)); cut.appendChild(amount('', '−' + c.cut)); sum.appendChild(cut); }
    sum.appendChild(el('p', 'lab', c.due ? t.due : t.total));
    var tot = amount('total', c.total); tot.setAttribute('aria-live', 'polite'); sum.appendChild(tot);
    side.appendChild(sum); box.appendChild(side);
    return box;
  }
  function paid(p) {
    var box = el('section', 'paid'), ok = el('span', 'ok');
    ok.setAttribute('aria-hidden', 'true'); box.appendChild(ok);
    box.appendChild(el('h1', '', t.thanks));
    if (p.change) { box.appendChild(el('p', 'lab', t.change)); box.appendChild(amount('total', p.change)); }
    if (p.total) { var s = el('p', 'was-paid'); s.appendChild(el('span', '', t.paid)); s.appendChild(amount('', p.total)); box.appendChild(s); }
    if (!p.change) box.appendChild(el('p', 'soon', t.bye));
    return box;
  }
  function paint() {
    var l = state && T[state.lang] ? state.lang : 'fr';
    t = T[l]; document.documentElement.lang = l; document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr';
    full.querySelector('span').textContent = t.full;
    var view = state ? state.view : 'wait';
    if (view !== 'cart') before = {};
    root.replaceChildren(!state ? idle(t.wait) : view === 'cart' ? cart(state.cart) : view === 'paid' ? paid(state.paid) : idle());
    document.body.dataset.view = view;
    var ul = root.querySelector('ol'); if (ul) ul.scrollTop = ul.scrollHeight;
  }
  if (chan) {
    chan.onmessage = function (e) {
      var d = e.data || {};
      if (d.t === 'state') { state = d; paint(); }
      if (d.t === 'bye') { state = null; paint(); setTimeout(hello, 1500); }
    };
  }
  function hello() { if (chan) chan.postMessage({ t: 'hello' }); }
  function toggle() { var d = document; if (d.fullscreenElement) d.exitFullscreen(); else if (d.documentElement.requestFullscreen) d.documentElement.requestFullscreen().catch(function () {}); }
  full.addEventListener('click', toggle);
  document.addEventListener('fullscreenchange', function () { full.hidden = !!document.fullscreenElement; });
  /* L'écran du client ne s'éteint pas pendant le service. */
  function awake() { if (navigator.wakeLock && document.visibilityState === 'visible') navigator.wakeLock.request('screen').catch(function () {}); }
  document.addEventListener('visibilitychange', awake); awake();
  paint(); hello();
  /* La caisse s'est peut-être rouverte après cette fenêtre. */
  setInterval(function () { if (!state) hello(); }, 4000);
})();
